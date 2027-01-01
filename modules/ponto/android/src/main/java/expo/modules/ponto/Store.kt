package expo.modules.ponto

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import android.util.JsonReader
import android.util.JsonToken
import android.util.JsonWriter
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.GZIPInputStream

/**
 * NOTHING Store: apps livres dos repositórios F-Droid (o principal e, se a pessoa o ligar, o IzzyOnDroid).
 *
 * - O índice index-v2.json tem dezenas de MB: lê-se em fluxo, directamente da rede, com o JsonReader do Android,
 *   e guarda-se só uma lista leve (list.json) e um ficheiro de descrições (details.jsonl) lido por posição.
 *   O JavaScript nunca carrega o índice inteiro.
 * - Instalar: descarrega o APK por https, calcula o SHA-256 durante a descarga e só o entrega ao instalador
 *   do Android (PackageInstaller) se for igual ao do índice. O Android pede sempre a confirmação da pessoa
 *   na primeira instalação e verifica a assinatura nas actualizações.
 * - Nada corre na fila das funções do Expo: cada tarefa longa tem a sua linha de execução.
 */
object Store {
    private val INDEX_HOSTS = setOf("f-droid.org", "apt.izzysoft.de")
    private const val PREFS = "ponto_store"
    private const val MAX_TEXT = 12000

    // ---- estado da actualização do índice
    @Volatile var refreshRepo: String = ""
    @Volatile var refreshBytes: Long = 0
    @Volatile var refreshApps: Int = 0
    @Volatile var refreshing: Boolean = false

    // ---- estado da instalação (uma de cada vez)
    @Volatile var state: String = "idle"   // idle, downloading, verifying, confirm, installing, done, error, permission
    @Volatile var progress: Int = -1
    @Volatile var error: String? = null
    @Volatile var pkg: String = ""
    @Volatile private var cancelled = false

    private fun cleanId(repo: String) = repo.filter { it.isLetterOrDigit() }.take(24).ifEmpty { "fdroid" }

    fun dir(ctx: Context, repo: String): File = File(ctx.filesDir, "store/${cleanId(repo)}")

    private fun indexAllowed(url: String): Boolean = try {
        val u = URL(url)
        u.protocol == "https" && u.host in INDEX_HOSTS
    } catch (e: Exception) { false }

    /** Instalações: os repositórios do índice e os lançamentos das apps NOTHING no GitHub do projecto. */
    private fun installAllowed(url: String): Boolean = indexAllowed(url) || try {
        val u = URL(url)
        u.protocol == "https" && u.host == "github.com" && Updater.SOURCES.any { u.path.startsWith("/$it/releases/download/") } && !u.path.contains("..")
    } catch (e: Exception) { false }

    /** Ecrã de confirmação do Android guardado, para abrir a partir da Store quando o sistema não o abre sozinho. */
    @Volatile var pendingConfirm: Intent? = null

    fun confirm(ctx: Context, act: android.app.Activity?): Boolean {
        val i = pendingConfirm ?: return false
        return try {
            if (act != null) act.startActivity(i) else ctx.startActivity(Intent(i).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: Exception) { error = "confirmacao"; false }
    }

    fun listPath(ctx: Context, repo: String): String? {
        val f = File(dir(ctx, repo), "list.json")
        return if (f.exists() && f.length() > 2) f.absolutePath else null
    }

    fun info(ctx: Context, repo: String): Map<String, Any?> {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val id = cleanId(repo)
        return mapOf(
            "path" to listPath(ctx, repo),
            "updatedAt" to p.getLong("at_$id", 0L).toDouble(),
            "count" to p.getInt("count_$id", 0),
            "repoTimestamp" to p.getLong("ts_$id", 0L).toDouble()
        )
    }

    fun refreshState(): Map<String, Any?> = mapOf(
        "repo" to refreshRepo, "bytes" to refreshBytes.toDouble(), "apps" to refreshApps, "running" to refreshing
    )

    // =====================================================================================
    // Índice

    /** Lê o índice do repositório em segundo plano e resolve com info(); rejeita com um código curto. */
    fun refresh(ctx: Context, repo: String, base: String, force: Boolean, promise: expo.modules.kotlin.Promise) {
        val url = base.trimEnd('/') + "/index-v2.json"
        if (!indexAllowed(url)) { promise.reject("origem", "Repositório não permitido", null); return }
        if (refreshing) { promise.reject("ocupado", "Já está a actualizar", null); return }
        refreshing = true; refreshRepo = cleanId(repo); refreshBytes = 0; refreshApps = 0
        Thread {
            try {
                refreshNow(ctx.applicationContext, repo, url, force)
                promise.resolve(info(ctx, repo))
            } catch (e: Exception) {
                promise.reject("falha", e.message ?: "falha", null)
            } finally {
                refreshing = false
            }
        }.start()
    }

    private fun open(url: String, etag: String?): HttpURLConnection {
        var current = url
        var hops = 0
        while (true) {
            val c = URL(current).openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false
            c.connectTimeout = 20000; c.readTimeout = 60000
            c.setRequestProperty("Accept-Encoding", "gzip")
            c.setRequestProperty("User-Agent", "NOTHING-Store")
            if (!etag.isNullOrEmpty()) c.setRequestProperty("If-None-Match", etag)
            val code = c.responseCode
            if (code in 300..399 && code != 304 && hops < 5) {
                val next = c.getHeaderField("Location") ?: return c
                val abs = URL(URL(current), next).toString()
                c.disconnect()
                if (!abs.startsWith("https://")) throw Exception("redireccao")
                current = abs; hops++
                continue
            }
            return c
        }
    }

    private class Counting(inp: InputStream) : java.io.FilterInputStream(inp) {
        override fun read(): Int { val r = super.read(); if (r >= 0) Store.refreshBytes++; return r }
        override fun read(b: ByteArray, off: Int, len: Int): Int { val n = super.read(b, off, len); if (n > 0) Store.refreshBytes += n; return n }
    }

    private fun refreshNow(ctx: Context, repo: String, url: String, force: Boolean) {
        val id = cleanId(repo)
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val folder = dir(ctx, repo)
        val haveList = listPath(ctx, repo) != null
        val conn = open(url, if (force || !haveList) null else prefs.getString("etag_$id", null))
        try {
            if (conn.responseCode == 304) {
                prefs.edit().putLong("at_$id", System.currentTimeMillis()).apply()
                return
            }
            if (conn.responseCode != 200) throw Exception("http ${conn.responseCode}")
            val gz = (conn.contentEncoding ?: "").contains("gzip", true)
            val raw: InputStream = Counting(BufferedInputStream(conn.inputStream, 64 * 1024))
            val input = if (gz) GZIPInputStream(raw, 64 * 1024) else raw
            val tmp = File(ctx.filesDir, "store/.tmp_$id").apply { deleteRecursively(); mkdirs() }
            val result = JsonReader(InputStreamReader(input, Charsets.UTF_8)).use { r -> parse(r, tmp) }
            if (result.count == 0) { tmp.deleteRecursively(); throw Exception("vazio") }
            folder.deleteRecursively()
            folder.parentFile?.mkdirs()
            if (!tmp.renameTo(folder)) { tmp.copyRecursively(folder, true); tmp.deleteRecursively() }
            prefs.edit()
                .putString("etag_$id", conn.getHeaderField("ETag"))
                .putLong("at_$id", System.currentTimeMillis())
                .putInt("count_$id", result.count)
                .putLong("ts_$id", result.timestamp)
                .apply()
        } finally {
            conn.disconnect()
        }
    }

    private class ParseResult(val count: Int, val timestamp: Long)

    private class Version(
        val name: String, val code: Long, val apk: String, val sha: String, val size: Long, val minSdk: Int,
        val signer: String, val abis: List<String>, val anti: Map<String, String>, val beta: Boolean, val added: Long,
        val whatsNew: Map<String, String>
    )

    private val LOCALES = listOf("pt-PT", "pt", "pt-BR", "pt_PT", "pt_BR", "en-US", "en", "en_US", "en-GB")

    /** Escolhe a língua: português primeiro, depois inglês, depois a primeira que houver. */
    private fun pick(m: Map<String, String>): Pair<String, String>? {
        if (m.isEmpty()) return null
        for (l in LOCALES) m[l]?.let { if (it.isNotBlank()) return l to it }
        val e = m.entries.firstOrNull { it.value.isNotBlank() } ?: return null
        return e.key to e.value
    }

    private fun str(r: JsonReader): String? = when (r.peek()) {
        JsonToken.NULL -> { r.nextNull(); null }
        JsonToken.STRING, JsonToken.NUMBER -> r.nextString()
        JsonToken.BOOLEAN -> r.nextBoolean().toString()
        else -> { r.skipValue(); null }
    }

    private fun long(r: JsonReader): Long = when (r.peek()) {
        JsonToken.NUMBER -> try { r.nextLong() } catch (e: NumberFormatException) { r.nextDouble().toLong() }
        JsonToken.STRING -> r.nextString().toLongOrNull() ?: 0L
        else -> { r.skipValue(); 0L }
    }

    private fun strings(r: JsonReader): List<String> {
        if (r.peek() != JsonToken.BEGIN_ARRAY) { r.skipValue(); return emptyList() }
        val out = ArrayList<String>()
        r.beginArray(); while (r.hasNext()) str(r)?.let { out.add(it) }; r.endArray()
        return out
    }

    /** { "pt-PT": "texto", "en-US": "text" } */
    private fun localized(r: JsonReader): Map<String, String> {
        if (r.peek() == JsonToken.STRING) return mapOf("en-US" to r.nextString())
        if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); return emptyMap() }
        val out = HashMap<String, String>()
        r.beginObject(); while (r.hasNext()) { val k = r.nextName(); str(r)?.let { out[k] = it } }; r.endObject()
        return out
    }

    /** { "name": "/pacote/icon.png", "sha256": ..., "size": ... } */
    private fun fileName(r: JsonReader): String? {
        if (r.peek() == JsonToken.STRING) return r.nextString()
        if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); return null }
        var name: String? = null
        r.beginObject(); while (r.hasNext()) { if (r.nextName() == "name") name = str(r) else r.skipValue() }; r.endObject()
        return name
    }

    /** { "en-US": { "name": ... } } */
    private fun localizedFile(r: JsonReader): Map<String, String> {
        if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); return emptyMap() }
        val out = HashMap<String, String>()
        r.beginObject(); while (r.hasNext()) { val k = r.nextName(); fileName(r)?.let { out[k] = it } }; r.endObject()
        return out
    }

    /** { "phone": { "en-US": [ { "name": ... } ] } }: só as capturas do telefone. */
    private fun screenshots(r: JsonReader): Map<String, List<String>> {
        if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); return emptyMap() }
        val out = HashMap<String, List<String>>()
        r.beginObject()
        while (r.hasNext()) {
            if (r.nextName() != "phone" || r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
            r.beginObject()
            while (r.hasNext()) {
                val loc = r.nextName()
                if (r.peek() != JsonToken.BEGIN_ARRAY) { r.skipValue(); continue }
                val list = ArrayList<String>()
                r.beginArray(); while (r.hasNext()) fileName(r)?.let { if (list.size < 8) list.add(it) }; r.endArray()
                out[loc] = list
            }
            r.endObject()
        }
        r.endObject()
        return out
    }

    /** { "Ads": { "en-US": "motivo" } } ou ["Ads"] */
    private fun antiFeatures(r: JsonReader): Map<String, String> {
        val out = HashMap<String, String>()
        when (r.peek()) {
            JsonToken.BEGIN_ARRAY -> strings(r).forEach { out[it] = "" }
            JsonToken.BEGIN_OBJECT -> {
                r.beginObject()
                while (r.hasNext()) {
                    val k = r.nextName()
                    out[k] = if (r.peek() == JsonToken.BEGIN_OBJECT) (pick(localized(r))?.second ?: "") else { r.skipValue(); "" }
                }
                r.endObject()
            }
            else -> r.skipValue()
        }
        return out
    }

    private fun version(r: JsonReader): Version? {
        if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); return null }
        var name = ""; var code = 0L; var apk = ""; var sha = ""; var size = 0L; var minSdk = 1; var signer = ""
        var abis: List<String> = emptyList(); var anti: Map<String, String> = emptyMap(); var beta = false; var added = 0L
        var whatsNew: Map<String, String> = emptyMap()
        r.beginObject()
        while (r.hasNext()) {
            when (r.nextName()) {
                "added" -> added = long(r)
                "file" -> {
                    if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
                    r.beginObject()
                    while (r.hasNext()) when (r.nextName()) {
                        "name" -> apk = str(r) ?: ""
                        "sha256" -> sha = (str(r) ?: "").lowercase()
                        "size" -> size = long(r)
                        else -> r.skipValue()
                    }
                    r.endObject()
                }
                "manifest" -> {
                    if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
                    r.beginObject()
                    while (r.hasNext()) when (r.nextName()) {
                        "versionName" -> name = str(r) ?: ""
                        "versionCode" -> code = long(r)
                        "nativecode" -> abis = strings(r)
                        "usesSdk" -> {
                            if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
                            r.beginObject()
                            while (r.hasNext()) { if (r.nextName() == "minSdkVersion") minSdk = long(r).toInt() else r.skipValue() }
                            r.endObject()
                        }
                        "signer" -> {
                            if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
                            r.beginObject()
                            while (r.hasNext()) { if (r.nextName() == "sha256") signer = strings(r).firstOrNull()?.lowercase() ?: "" else r.skipValue() }
                            r.endObject()
                        }
                        else -> r.skipValue()
                    }
                    r.endObject()
                }
                "antiFeatures" -> anti = antiFeatures(r)
                "releaseChannels" -> beta = strings(r).isNotEmpty()
                "whatsNew" -> whatsNew = localized(r)
                else -> r.skipValue()
            }
        }
        r.endObject()
        if (apk.isEmpty() || sha.length != 64) return null
        return Version(name, code, apk, sha, size, minSdk, signer, abis, anti, beta, added, whatsNew)
    }

    private fun compatible(v: Version): Boolean {
        if (v.minSdk > Build.VERSION.SDK_INT) return false
        if (v.abis.isEmpty()) return true
        val dev = Build.SUPPORTED_ABIS.toSet()
        return v.abis.any { it in dev }
    }

    /** Versão estável mais recente que corre neste telefone; sem nenhuma, a mais recente (marcada incompatível). */
    private fun best(versions: List<Version>): Pair<Version, Boolean>? {
        if (versions.isEmpty()) return null
        val sorted = versions.sortedByDescending { it.code }
        sorted.firstOrNull { !it.beta && compatible(it) }?.let { return it to true }
        sorted.firstOrNull { compatible(it) }?.let { return it to true }
        return sorted.first() to false
    }

    private fun parse(r: JsonReader, out: File): ParseResult {
        var count = 0
        var timestamp = 0L
        val details = File(out, "details.jsonl")
        val listFile = File(out, "list.json")
        val detailsOut = RandomAccessFile(details, "rw")
        val listWriter = JsonWriter(OutputStreamWriter(BufferedOutputStream(FileOutputStream(listFile), 64 * 1024), Charsets.UTF_8))
        try {
            listWriter.beginObject()
            listWriter.name("apps").beginArray()
            r.beginObject()
            while (r.hasNext()) {
                when (r.nextName()) {
                    "repo" -> {
                        if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
                        r.beginObject()
                        while (r.hasNext()) { if (r.nextName() == "timestamp") timestamp = long(r) else r.skipValue() }
                        r.endObject()
                    }
                    "packages" -> {
                        r.beginObject()
                        while (r.hasNext()) {
                            val id = r.nextName()
                            if (packageEntry(r, id, listWriter, detailsOut)) { count++; refreshApps = count }
                        }
                        r.endObject()
                    }
                    else -> r.skipValue()
                }
            }
            r.endObject()
            listWriter.endArray()
            listWriter.name("timestamp").value(timestamp)
            listWriter.endObject()
        } finally {
            try { listWriter.close() } catch (e: Exception) {}
            try { detailsOut.close() } catch (e: Exception) {}
        }
        return ParseResult(count, timestamp)
    }

    private fun packageEntry(r: JsonReader, id: String, list: JsonWriter, details: RandomAccessFile): Boolean {
        if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); return false }
        var names: Map<String, String> = emptyMap(); var summaries: Map<String, String> = emptyMap()
        var descriptions: Map<String, String> = emptyMap(); var icons: Map<String, String> = emptyMap()
        var shots: Map<String, List<String>> = emptyMap(); var categories: List<String> = emptyList()
        var license = ""; var added = 0L; var updated = 0L; var author = ""; var web = ""; var source = ""; var issues = ""
        var metaAnti: Map<String, String> = emptyMap()
        val versions = ArrayList<Version>()
        r.beginObject()
        while (r.hasNext()) {
            when (r.nextName()) {
                "metadata" -> {
                    if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
                    r.beginObject()
                    while (r.hasNext()) when (r.nextName()) {
                        "name" -> names = localized(r)
                        "summary" -> summaries = localized(r)
                        "description" -> descriptions = localized(r)
                        "icon" -> icons = localizedFile(r)
                        "screenshots" -> shots = screenshots(r)
                        "categories" -> categories = strings(r)
                        "license" -> license = str(r) ?: ""
                        "added" -> added = long(r)
                        "lastUpdated" -> updated = long(r)
                        "authorName" -> author = str(r) ?: ""
                        "webSite" -> web = str(r) ?: ""
                        "sourceCode" -> source = str(r) ?: ""
                        "issueTracker" -> issues = str(r) ?: ""
                        "antiFeatures" -> metaAnti = antiFeatures(r)
                        else -> r.skipValue()
                    }
                    r.endObject()
                }
                "versions" -> {
                    if (r.peek() != JsonToken.BEGIN_OBJECT) { r.skipValue(); continue }
                    r.beginObject()
                    while (r.hasNext()) { r.nextName(); version(r)?.let { versions.add(it) } }
                    r.endObject()
                }
                else -> r.skipValue()
            }
        }
        r.endObject()
        val (v, ok) = best(versions) ?: return false
        val name = pick(names)?.second ?: id
        val summary = pick(summaries)
        val desc = pick(descriptions)
        val anti = HashMap<String, String>(metaAnti).apply { putAll(v.anti) }
        val shotPick = LOCALES.firstNotNullOfOrNull { l -> shots[l]?.takeIf { it.isNotEmpty() } } ?: shots.values.firstOrNull { it.isNotEmpty() } ?: emptyList()

        // Descrição, capturas e ligações: uma linha JSON por app, lida pela posição quando a pessoa abre a app.
        val buf = java.io.StringWriter()
        JsonWriter(buf).use { w ->
            w.beginObject()
            w.name("d").value((desc?.second ?: "").take(MAX_TEXT))
            w.name("dl").value(desc?.first ?: "")
            w.name("sh").beginArray(); shotPick.forEach { w.value(it) }; w.endArray()
            w.name("au").value(author)
            w.name("w").value(web)
            w.name("src").value(source)
            w.name("it").value(issues)
            w.name("ar").beginObject(); anti.forEach { (k, reason) -> w.name(k).value(reason.take(600)) }; w.endObject()
            w.name("wn").value((pick(v.whatsNew)?.second ?: "").take(2000))
            w.endObject()
        }
        val bytes = (buf.toString() + "\n").toByteArray(Charsets.UTF_8)
        val offset = details.filePointer
        details.write(bytes)

        list.beginObject()
        list.name("p").value(id)
        list.name("n").value(name.take(80))
        list.name("s").value((summary?.second ?: "").take(160))
        list.name("sl").value(summary?.first ?: "")
        list.name("i").value(pick(icons)?.second ?: "")
        list.name("c").beginArray(); categories.take(4).forEach { list.value(it) }; list.endArray()
        list.name("l").value(license.take(60))
        list.name("a").value(added)
        list.name("u").value(if (updated > 0) updated else v.added)
        list.name("v").value(v.name.take(40))
        list.name("vc").value(v.code)
        list.name("z").value(v.size)
        list.name("h").value(v.sha)
        list.name("f").value(v.apk)
        list.name("g").value(v.signer)
        list.name("m").value(v.minSdk.toLong())
        list.name("x").beginArray(); anti.keys.sorted().forEach { list.value(it) }; list.endArray()
        list.name("ok").value(ok)
        list.name("o").value(offset)
        list.name("ol").value(bytes.size.toLong())
        list.endObject()
        return true
    }

    /** Lê a linha de detalhes de uma app (descrição, capturas, motivos). */
    fun details(ctx: Context, repo: String, offset: Long, length: Int): String? {
        if (offset < 0 || length <= 0 || length > 64 * 1024) return null
        val f = File(dir(ctx, repo), "details.jsonl")
        if (!f.exists() || offset + length > f.length()) return null
        return try {
            RandomAccessFile(f, "r").use { raf ->
                val b = ByteArray(length)
                raf.seek(offset)
                raf.readFully(b)
                String(b, Charsets.UTF_8).trim()
            }
        } catch (e: Exception) { null }
    }

    // =====================================================================================
    // Apps instaladas: versão e assinatura, para as actualizações

    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    @Suppress("DEPRECATION")
    private fun signers(pi: PackageInfo): List<String> {
        val md = MessageDigest.getInstance("SHA-256")
        val sigs = if (Build.VERSION.SDK_INT >= 28) {
            val si = pi.signingInfo ?: return emptyList()
            if (si.hasMultipleSigners()) si.apkContentsSigners else si.signingCertificateHistory
        } else pi.signatures
        return sigs?.map { hex(md.digest(it.toByteArray())) } ?: emptyList()
    }

    @Suppress("DEPRECATION")
    fun installed(ctx: Context, packages: List<String>): Map<String, Any?> {
        val pm = ctx.packageManager
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val out = HashMap<String, Any?>()
        for (p in packages.take(3000)) {
            try {
                val pi = pm.getPackageInfo(p, flags)
                val code = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
                val installer = try {
                    if (Build.VERSION.SDK_INT >= 30) pm.getInstallSourceInfo(p).installingPackageName else pm.getInstallerPackageName(p)
                } catch (e: Exception) { null }
                out[p] = mapOf(
                    "vc" to code.toDouble(),
                    "v" to (pi.versionName ?: ""),
                    "signers" to signers(pi),
                    "installer" to installer
                )
            } catch (e: PackageManager.NameNotFoundException) {
            } catch (e: Exception) {}
        }
        return out
    }

    // =====================================================================================
    // Descarga verificada e instalação

    fun stateMap(): Map<String, Any?> = mapOf("state" to state, "progress" to progress, "error" to error, "package" to pkg)

    fun cancel(): Boolean {
        if (state == "downloading") { cancelled = true; return true }
        return false
    }

    fun canInstall(ctx: Context): Boolean = Build.VERSION.SDK_INT < 26 || ctx.packageManager.canRequestPackageInstalls()

    /** Começa a descarga; devolve false se já há uma instalação a correr ou os dados não são válidos. */
    fun install(ctx: Context, url: String, sha256: String, packageName: String): Boolean {
        val expected = sha256.lowercase()
        if (!url.startsWith("https://") || !installAllowed(url)) { state = "error"; error = "origem"; pkg = packageName; return false }
        if (expected.length != 64 || !expected.all { it in '0'..'9' || it in 'a'..'f' }) { state = "error"; error = "assinatura"; pkg = packageName; return false }
        if (state == "downloading" || state == "verifying" || state == "installing") return false
        pkg = packageName; error = null; progress = 0; cancelled = false
        if (!canInstall(ctx)) { state = "permission"; progress = -1; return false }
        state = "downloading"
        val app = ctx.applicationContext
        Thread {
            val folder = File(app.cacheDir, "store").apply { mkdirs() }
            val apk = File(folder, packageName.filter { it.isLetterOrDigit() || it == '.' || it == '_' } + ".apk")
            try {
                val conn = open(url, null)
                if (conn.responseCode != 200) throw Exception("http ${conn.responseCode}")
                val total = conn.contentLengthLong
                val md = MessageDigest.getInstance("SHA-256")
                conn.inputStream.use { inp ->
                    FileOutputStream(apk).use { out ->
                        val buf = ByteArray(64 * 1024)
                        var done = 0L
                        while (true) {
                            if (cancelled) throw Exception("cancelado")
                            val n = inp.read(buf)
                            if (n < 0) break
                            out.write(buf, 0, n)
                            md.update(buf, 0, n)
                            done += n
                            if (total > 0) progress = ((done * 100) / total).toInt().coerceIn(0, 100)
                        }
                    }
                }
                conn.disconnect()
                state = "verifying"
                if (hex(md.digest()) != expected) throw Exception("verificacao")
                state = "installing"
                commit(app, apk, packageName)
            } catch (e: Exception) {
                apk.delete()
                state = if (e.message == "cancelado") "idle" else "error"
                error = e.message ?: "falha"
                progress = -1
            }
        }.start()
        return true
    }

    private fun commit(ctx: Context, apk: File, packageName: String) {
        val pi = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(packageName)
        params.setSize(apk.length())
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        if (Build.VERSION.SDK_INT >= 33) params.setPackageSource(PackageInstaller.PACKAGE_SOURCE_STORE)
        val id = pi.createSession(params)
        pi.openSession(id).use { session ->
            session.openWrite("base.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out, 64 * 1024) }
                session.fsync(out)
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val intent = Intent(ctx, StoreReceiver::class.java).setPackage(ctx.packageName).putExtra("apk", apk.absolutePath)
            val pending = PendingIntent.getBroadcast(ctx, 7000 + (id and 0xfff), intent, flags)
            session.commit(pending.intentSender)
        }
    }
}

/** Estado das instalações da NOTHING Store; quando o Android pede confirmação, abre o ecrã dele. */
class StoreReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        val apk = intent.getStringExtra("apk")
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                Store.state = "confirm"
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                Store.pendingConfirm = confirm
                // O Android 10 ou superior pode recusar em silêncio; a Store mostra então Confirmar instalação.
                try { if (confirm != null) ctx.startActivity(Intent(confirm).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (e: Exception) {}
                return
            }
            PackageInstaller.STATUS_SUCCESS -> { Store.state = "done"; Store.progress = 100; Store.error = null; Store.pendingConfirm = null }
            PackageInstaller.STATUS_FAILURE_ABORTED -> { Store.state = "idle"; Store.error = "cancelado"; Store.progress = -1 }
            PackageInstaller.STATUS_FAILURE_CONFLICT -> { Store.state = "error"; Store.error = "conflito"; Store.progress = -1 }
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> { Store.state = "error"; Store.error = "incompativel"; Store.progress = -1 }
            PackageInstaller.STATUS_FAILURE_STORAGE -> { Store.state = "error"; Store.error = "espaco"; Store.progress = -1 }
            else -> { Store.state = "error"; Store.error = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "instalacao"; Store.progress = -1 }
        }
        if (apk != null) try { File(apk).delete() } catch (e: Exception) {}
    }
}
