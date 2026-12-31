package expo.modules.ponto.keyboard

import android.content.Context
import android.os.SystemClock
import expo.modules.ponto.Ponto
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Dados do teclado partilhados pelo serviço (KeyboardService) e pela ponte da app (KeyboardModule), no mesmo processo:
 * lista de palavras (lida uma vez, numa linha de fundo), palavras aprendidas (ficheiro privado, fora das cópias de segurança),
 * emojis recentes e histórico da área de transferência (só em memória, só se a pessoa o ligar).
 * Nada sai do telefone: o teclado não usa a rede.
 */
object KeyboardStore {
    private val io = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "teclado-dados").apply { isDaemon = true; priority = Thread.NORM_PRIORITY - 1 } }
    private var pendingSave: ScheduledFuture<*>? = null
    @Volatile private var dictLang: String? = null
    @Volatile private var userLoaded = false

    val user = UserWords()
    val engine = SuggestionEngine(null, user)
    /** Descodificador do deslize. Só é usado na linha principal (o serviço do teclado). */
    val decoder = GlideDecoder(engine)

    private fun learnedFile(ctx: Context): File = File(File(ctx.noBackupFilesDir, "teclado"), "aprendidas.txt")

    /** Prepara a lista de palavras e as palavras aprendidas, sem bloquear o teclado. */
    fun warmUp(ctx: Context, lang: String) {
        val app = ctx.applicationContext
        if (dictLang != lang) {
            dictLang = lang
            engine.proximity = Proximity.forLang(lang)
            engine.lang = lang
            io.execute {
                // Só há lista para português; em inglês o teclado usa só as palavras aprendidas.
                val d = if (lang == "pt") loadDict(app) else null
                engine.glideIndex = null
                engine.dict = d
                // Índice do deslize: cerca de 30 ms e 600 KB, feito depois da lista para as sugestões chegarem primeiro.
                engine.glideIndex = if (d == null) null else try { GlideIndex.build(d) } catch (e: OutOfMemoryError) { null }
            }
        }
        if (!userLoaded) io.execute { ensureUser(app) }
        // Emojis que a letra do telefone desenha: medidos uma vez numa linha de fundo. Antes, cada abertura do painel
        // perguntava à letra por mais de mil emojis na linha principal (cerca de 30 a 60 ms de pausa).
        if (emojiGroups == null) io.execute { prepareEmoji() }
    }

    // ---------- emojis que a letra desenha ----------

    @Volatile private var emojiGroups: List<Emoji.Group>? = null
    private val glyphOk = java.util.concurrent.ConcurrentHashMap<String, Boolean>()
    private val probe = android.graphics.Paint()

    /** A letra do telefone sabe desenhar este emoji (resposta guardada). */
    fun canDraw(e: String): Boolean = glyphOk.getOrPut(e) { try { synchronized(probe) { probe.hasGlyph(e) } } catch (x: Exception) { true } }

    private fun prepareEmoji() {
        if (emojiGroups != null) return
        val groups = Emoji.GROUPS.map { g -> Emoji.Group(g.name, g.icon, g.items.filter { canDraw(it) }) }
        for (e in EmojiSearch.emojis()) canDraw(e)
        emojiGroups = groups
    }

    /** Grupos do painel só com emojis desenháveis (calcula-os aqui se a linha de fundo ainda não acabou). */
    fun drawableGroups(): List<Emoji.Group> = emojiGroups ?: run { prepareEmoji(); emojiGroups!! }

    /** Pesquisa de emojis em português, só com os que a letra desenha. */
    fun searchEmoji(query: CharSequence, limit: Int = 24): List<String> = EmojiSearch.find(query, limit) { canDraw(it) }

    /** Lê as palavras aprendidas, se ainda não foram lidas (ficheiro pequeno, no máximo umas centenas de KB). */
    @Synchronized fun ensureUser(ctx: Context) {
        if (userLoaded) return
        userLoaded = true
        try {
            val f = learnedFile(ctx.applicationContext)
            if (f.exists()) user.load(f.readText(Charsets.UTF_8))
        } catch (e: Exception) {}
    }

    private fun loadDict(ctx: Context): WordList? = try {
        ctx.assets.open("teclado/pt.txt").bufferedReader(Charsets.UTF_8).useLines { WordList.parse(it) }
    } catch (e: Exception) { null } catch (e: OutOfMemoryError) { null }

    /** Guarda as palavras aprendidas uns segundos depois da última mudança (escrita atómica). */
    fun saveSoon(ctx: Context) {
        if (!user.changed) return
        val app = ctx.applicationContext
        synchronized(this) {
            pendingSave?.cancel(false)
            pendingSave = io.schedule({ saveNow(app) }, 4, TimeUnit.SECONDS)
        }
    }

    fun saveNow(ctx: Context) {
        if (!user.changed) return
        try {
            val f = learnedFile(ctx)
            f.parentFile?.mkdirs()
            val tmp = File(f.parentFile, "aprendidas.tmp")
            tmp.writeText(user.serialize(), Charsets.UTF_8)
            if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
            user.markSaved()
        } catch (e: Exception) {}
    }

    /** Apaga as palavras aprendidas da memória e do disco. */
    fun clearLearned(ctx: Context) {
        userLoaded = true
        user.clear()
        val app = ctx.applicationContext
        synchronized(this) { pendingSave?.cancel(false) }
        io.execute {
            try { learnedFile(app).delete() } catch (e: Exception) {}
            user.markSaved()
        }
    }

    fun learnedCount(): Int = user.wordCount

    // ---------- emojis recentes ----------

    fun recentEmoji(ctx: Context): List<String> = try {
        (Ponto.prefs(ctx).getString("teclado_emojis", "") ?: "").split(' ').filter { it.isNotEmpty() }
    } catch (e: Exception) { emptyList() }

    fun pushEmoji(ctx: Context, e: String) {
        val list = (listOf(e) + recentEmoji(ctx).filter { it != e }).take(32)
        Ponto.prefs(ctx).edit().putString("teclado_emojis", list.joinToString(" ")).apply()
    }

    // ---------- área de transferência ----------

    class Clip(val text: String, val time: Long)

    private val clips = ArrayList<Clip>()
    private const val CLIP_MAX = 20
    private const val CLIP_TTL = 60L * 60L * 1000L

    @Synchronized fun addClip(text: String) {
        val t = text.trim()
        if (t.isEmpty() || t.length > 5000) return
        clips.removeAll { it.text == t }
        clips.add(0, Clip(t, SystemClock.elapsedRealtime()))
        while (clips.size > CLIP_MAX) clips.removeAt(clips.size - 1)
    }

    /** Textos copiados na última hora, do mais recente para o mais antigo. */
    @Synchronized fun clips(): List<Clip> {
        val now = SystemClock.elapsedRealtime()
        clips.removeAll { now - it.time > CLIP_TTL }
        return ArrayList(clips)
    }

    @Synchronized fun removeClip(text: String) { clips.removeAll { it.text == text } }

    @Synchronized fun clearClips() { clips.clear() }
}
