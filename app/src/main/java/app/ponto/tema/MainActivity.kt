package app.ponto.tema

import android.app.Activity
import android.app.AlertDialog
import android.app.WallpaperManager
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * Instalador do tema Ponto. "Aplicar tudo" faz sozinho o que o Android deixa (os fundos)
 * e leva-te, um passo de cada vez, aos ecrãs onde o Android exige o teu toque.
 */
class MainActivity : Activity() {

    /** Uma app de que o tema precisa. */
    data class Need(
        val name: String,
        val pkgs: List<String>,
        val role: String,
        val playId: String,
        val official: String,
        val required: Boolean
    )

    private val needs = listOf(
        Need("Lawnchair", listOf("app.lawnchair.play", "app.lawnchair"),
            "ecrã inicial, ícones e fundo vivo", "app.lawnchair.play", "https://lawnchair.app", true),
        Need("Arcticons", listOf("com.donnnno.arcticons", "com.donnnno.arcticons.light", "com.donnnno.arcticons.daynight"),
            "ícones lineares para as tuas apps", "com.donnnno.arcticons",
            "https://f-droid.org/packages/com.donnnno.arcticons/", true),
        Need("KLWP", listOf("org.kustom.wallpaper"),
            "fundo vivo com animações (opcional)", "org.kustom.wallpaper", "https://kustom.rocks", false)
    )

    private val widgets: List<Pair<Class<out PontoWidget>, String>> = listOf(
        ClockWidget::class.java to "relógio",
        PlayerWidget::class.java to "leitor",
        WeekWidget::class.java to "semana",
        BatteryWidget::class.java to "bateria",
        SearchWidget::class.java to "pesquisa"
    )

    private lateinit var col: LinearLayout
    private lateinit var appsBox: LinearLayout
    private lateinit var status: TextView
    private lateinit var cont: Button
    private lateinit var bEscuro: Button
    private lateinit var bClaro: Button
    private lateinit var bGrelha: Button
    private lateinit var bHorizonte: Button

    private val queue = ArrayDeque<() -> Unit>()
    private var waiting = false
    private var leftApp = false
    private val done = mutableListOf<String>()

    private val ink = 0xFFF2F2EF.toInt()
    private val mute = 0xFF8A8A8A.toInt()
    private val line = 0xFF222222.toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val scroll = ScrollView(this).apply { setBackgroundColor(0xFF000000.toInt()); isFillViewport = true }
        col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(36), dp(22), dp(48))
        }
        scroll.addView(col)
        setContentView(scroll)
        build()
    }

    override fun onPause() {
        super.onPause()
        if (waiting) leftApp = true
    }

    override fun onResume() {
        super.onResume()
        refreshApps()
        if (waiting && leftApp) {
            waiting = false
            leftApp = false
            cont.visibility = View.GONE
            next()
        }
    }

    // ---------- interface ----------

    private fun build() {
        val head = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        head.addView(text("Ponto", 46f, ink, Ponto.font(this)))
        head.addView(View(this).apply {
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(Ponto.RED) }
            layoutParams = LinearLayout.LayoutParams(dp(12), dp(12)).apply { marginStart = dp(10) }
        })
        col.addView(head)
        col.addView(text("Tema monocromático para o teu Samsung. Um toque aplica o que o Android deixa; nos ecrãs em que ele pede confirmação, levo-te lá e só tens de tocar.", 15f, mute).apply { pad(top = 10) })

        col.addView(label("versão"))
        val row1 = row()
        bEscuro = pill("Escuro") { applyTheme(true) }
        bClaro = pill("Claro") { applyTheme(false) }
        row1.addView(bEscuro); row1.addView(bClaro)
        col.addView(row1)

        col.addView(label("fundo"))
        val row2 = row()
        bGrelha = pill("Grelha") { setStyle("grelha") }
        bHorizonte = pill("Horizonte") { setStyle("horizonte") }
        row2.addView(bGrelha); row2.addView(bHorizonte)
        col.addView(row2)
        paintToggles()

        val go = pill("Aplicar tudo", main = true) { startAll() }
        go.layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56)).apply { topMargin = dp(26) }
        col.addView(go)
        status = text("", 14f, mute).apply { pad(top = 12) }
        col.addView(status)
        cont = pill("Continuar") { waiting = false; leftApp = false; cont.visibility = View.GONE; next() }
        cont.visibility = View.GONE
        col.addView(cont)

        col.addView(label("apps necessárias"))
        appsBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        col.addView(appsBox)
        refreshApps()

        col.addView(label("um passo de cada vez"))
        col.addView(action("Aplicar fundos de ecrã", "bloqueio e início, sem confirmação") { stepWallpaper { toast(it) } })
        col.addView(action("Escolher o ecrã inicial", "o Android pede que escolhas o Lawnchair") { stepLauncher(single = true) })
        col.addView(action("Aplicar os ícones", "abre o Arcticons para escolheres o Lawnchair") { stepIcons(single = true) })
        for ((cls, name) in widgets) {
            col.addView(action("Adicionar widget: $name", "o launcher pede para confirmar") { pin(cls) })
        }
        col.addView(action("Ligar o leitor de música", "dá acesso para mostrar título e capa") { stepMedia(single = true) })
        col.addView(action("Fundo do WhatsApp", "guarda na Galeria e abre o WhatsApp") { whatsapp() })
        col.addView(action("Animações mais rápidas", "opções de programador, escalas em 0,5x") { devOptions() })

        col.addView(label("o que o Android pede para confirmares"))
        col.addView(text(
            "1. Ecrã inicial: só tu podes escolher o Lawnchair como predefinido.\n" +
            "2. Ícones: o pacote aplica-se dentro do Lawnchair ou do Arcticons.\n" +
            "3. Widgets: o launcher mostra uma janela para cada um, com Adicionar.\n" +
            "4. Leitor: o acesso às notificações é dado por ti nas definições.\n" +
            "5. Instalar apps: a Play Store abre e tocas em Instalar. A Ponto nunca instala nada sozinha.\n" +
            "Os fundos de ecrã aplicam-se sem confirmação.", 14f, mute))
        col.addView(text("Fonte Doto, The Doto Project Authors, licença SIL OFL 1.1. Tema original, sem recursos da Nothing.", 12f, 0xFF555555.toInt()).apply { pad(top = 24) })

        for (i in 0 until col.childCount) enter(col.getChildAt(i), i)
    }

    private fun refreshApps() {
        if (!::appsBox.isInitialized) return
        appsBox.removeAllViews()
        for (n in needs) {
            val ok = installed(n) != null
            val r = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(12), 0, dp(12))
            }
            val left = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            left.addView(text(n.name, 17f, ink))
            left.addView(text(n.role, 13f, mute))
            r.addView(left, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            if (ok) {
                r.addView(text("instalada", 13f, ink))
            } else {
                r.addView(pill(if (n.required) "Instalar" else "Opcional") { askInstall(n, null) })
            }
            appsBox.addView(r)
            appsBox.addView(View(this).apply { setBackgroundColor(line) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
        }
    }

    // ---------- passos ----------

    private fun startAll() {
        if (waiting) return
        queue.clear(); done.clear()
        val missing = needs.filter { it.required && installed(it) == null }
        if (missing.isNotEmpty()) {
            askInstall(missing.first()) { buildQueue() }
            return
        }
        buildQueue()
    }

    private fun buildQueue() {
        queue.clear()
        queue.add { stepWallpaper { msg -> say(msg); next() } }
        if (installed(needs[0]) != null) queue.add { stepLauncher(single = false) }
        if (installed(needs[1]) != null) queue.add { stepIcons(single = false) }
        queue.add { stepWidgets() }
        if (!MediaState.hasAccess(this)) queue.add { stepMedia(single = false) }
        next()
    }

    private fun next() {
        val s = queue.removeFirstOrNull()
        if (s == null) {
            if (done.isNotEmpty()) finishAll()
            return
        }
        s()
    }

    private fun finishAll() {
        Ponto.refreshAll(this)
        say("Tema aplicado.")
        dialog("Tema Ponto aplicado", done.joinToString("\n") { "- $it" }, "Fechar", null, null)
    }

    private fun stepWallpaper(after: (String) -> Unit) {
        say("A aplicar os fundos…")
        val t = if (Ponto.dark(this)) "escuro" else "claro"
        val style = Ponto.prefs(this).getString("fundo", "grelha")
        val home = if (style == "horizonte") "ponto-horizonte-$t.png" else "ponto-grelha-inicio-$t.png"
        val lock = if (style == "horizonte") "ponto-horizonte-$t.png" else "ponto-grelha-bloqueio-$t.png"
        Thread {
            val ok = try {
                val wm = WallpaperManager.getInstance(this)
                assets.open("fundos/$home").use { wm.setStream(it, null, true, WallpaperManager.FLAG_SYSTEM) }
                assets.open("fundos/$lock").use { wm.setStream(it, null, true, WallpaperManager.FLAG_LOCK) }
                true
            } catch (e: Exception) {
                false
            }
            runOnUiThread {
                if (ok) done.add("Fundos de bloqueio e início aplicados")
                after(if (ok) "Fundos aplicados." else "Não consegui aplicar os fundos.")
            }
        }.start()
    }

    private fun stepLauncher(single: Boolean) {
        val lc = installed(needs[0])
        if (lc == null) { askInstall(needs[0]) { if (!single) next() }; return }
        if (defaultHome() == lc) {
            done.add("Lawnchair já é o ecrã inicial")
            if (!single) next() else toast("O Lawnchair já é o teu ecrã inicial.")
            return
        }
        dialog("Escolhe o Lawnchair",
            "O Android não deixa nenhuma app mudar o ecrã inicial por ti. Vou abrir a definição: escolhe Lawnchair e volta aqui.",
            "Abrir", {
                done.add("Ecrã inicial: Lawnchair")
                go(single) { open(Intent(Settings.ACTION_HOME_SETTINGS)) || open(Intent(Settings.ACTION_SETTINGS)) }
            }, if (single) null else ({ next() }))
    }

    private fun stepIcons(single: Boolean) {
        val pkg = installed(needs[1])
        if (pkg == null) { askInstall(needs[1]) { if (!single) next() }; return }
        val variant = if (Ponto.dark(this)) "Arcticons" else "Arcticons Black, se a tiveres"
        dialog("Aplica os ícones",
            "Vou abrir o $variant. Toca em Aplicar e escolhe o Lawnchair. Se não vires esse botão, nas definições do Lawnchair escolhe o pacote de ícones Arcticons e desliga as etiquetas das apps.",
            "Abrir", {
                done.add("Ícones Arcticons")
                go(single) { packageManager.getLaunchIntentForPackage(pkg)?.let { open(it) } ?: false }
            }, if (single) null else ({ next() }))
    }

    private fun stepWidgets() {
        val m = getSystemService(AppWidgetManager::class.java)
        if (m == null || !m.isRequestPinAppWidgetSupported) {
            say("Este ecrã inicial não deixa adicionar widgets a partir de uma app. Toca sem largar no ecrã inicial > Widgets > Ponto.")
            next()
            return
        }
        dialog("Adicionar 5 widgets",
            "Relógio, leitor, semana, bateria e pesquisa. O ecrã inicial vai mostrar uma janela para cada um: toca em Adicionar.",
            "Começar", {
                val steps = widgets.map { (cls, name) -> { done.add("Widget $name"); go(false) { pin(cls) } } }
                for (st in steps.reversed()) queue.addFirst(st)
                next()
            }, { next() })
    }

    private fun stepMedia(single: Boolean) {
        dialog("Ligar o leitor de música",
            "Para o widget mostrar o título, o artista e a capa, o Android pede que dês à Ponto acesso às notificações. A Ponto só lê a música que está a tocar. Sem acesso, os botões continuam a funcionar.",
            "Abrir definição", {
                done.add("Acesso do leitor de música")
                go(single) { open(MediaState.accessIntent(this)) || open(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
            }, if (single) null else ({ next() }))
    }

    /** Abre um ecrã do sistema e continua a fila quando voltares. */
    private fun go(single: Boolean, launch: () -> Boolean) {
        if (single) { launch(); return }
        waiting = true
        leftApp = false
        cont.visibility = View.VISIBLE
        if (!launch()) {
            waiting = false
            cont.visibility = View.GONE
            next()
        }
    }

    private fun pin(cls: Class<out PontoWidget>): Boolean {
        val m = getSystemService(AppWidgetManager::class.java) ?: return false
        if (!m.isRequestPinAppWidgetSupported) {
            toast("Este ecrã inicial não aceita. Toca sem largar no ecrã inicial > Widgets > Ponto.")
            return false
        }
        return m.requestPinAppWidget(ComponentName(this, cls), null, null)
    }

    private fun whatsapp() {
        if (Build.VERSION.SDK_INT < 29) { toast("Precisa de Android 10 ou mais recente."); return }
        val t = if (Ponto.dark(this)) "escuro" else "claro"
        val name = "ponto-conversa-$t.png"
        val ok = try {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Ponto")
            }
            val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            if (uri == null) false else {
                contentResolver.openOutputStream(uri)?.use { out -> assets.open("fundos/$name").use { it.copyTo(out) } }
                true
            }
        } catch (e: Exception) {
            false
        }
        if (!ok) { toast("Não consegui guardar o fundo."); return }
        val wa = packageManager.getLaunchIntentForPackage("com.whatsapp")
        dialog("Fundo guardado na Galeria",
            "Está em Imagens > Ponto. No WhatsApp: Definições > Conversas > Tema: Escuro. Depois Fundo da conversa > Alterar > As minhas fotos > Ponto. O WhatsApp não deixa outra app mudar o fundo por ti.",
            if (wa != null) "Abrir o WhatsApp" else "Fechar", { if (wa != null) open(wa) }, null)
    }

    private fun devOptions() {
        dialog("Animações mais rápidas",
            "Se ainda não tens as Opções de programador: Definições > Acerca do telefone > Informações do software > toca 7 vezes em Número de compilação. Depois põe Escala de animação de janelas, de transição e Escala de duração do animador em 0,5x.",
            "Abrir", {
                if (!open(Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS))) open(Intent(Settings.ACTION_DEVICE_INFO_SETTINGS))
            }, null)
    }

    // ---------- apps em falta ----------

    private fun askInstall(n: Need, after: (() -> Unit)?) {
        val b = AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
            .setTitle("${n.name} não está instalado")
            .setMessage("A Ponto usa o ${n.name} para ${n.role}. Instala-o e volta aqui. A Ponto não instala nada sozinha.")
            .setPositiveButton("Instalar na Play Store") { _, _ -> openStore(n.playId) }
            .setNeutralButton("Página oficial") { _, _ -> open(Intent(Intent.ACTION_VIEW, Uri.parse(n.official))) }
        if (after != null) b.setNegativeButton("Continuar sem ele") { _, _ -> after() }
        else b.setNegativeButton("Agora não", null)
        b.show()
    }

    private fun openStore(id: String) {
        if (!open(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$id")))) {
            open(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$id")))
        }
    }

    private fun installed(n: Need): String? = n.pkgs.firstOrNull { has(it) }

    @Suppress("DEPRECATION")
    private fun has(pkg: String): Boolean = try {
        packageManager.getPackageInfo(pkg, 0); true
    } catch (e: PackageManager.NameNotFoundException) {
        false
    }

    private fun defaultHome(): String? {
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        return packageManager.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
    }

    // ---------- tema ----------

    private fun applyTheme(dark: Boolean) {
        Ponto.setDark(this, dark)
        paintToggles()
        Ponto.refreshAll(this)
    }

    private fun setStyle(s: String) {
        Ponto.prefs(this).edit().putString("fundo", s).apply()
        paintToggles()
    }

    private fun paintToggles() {
        val d = Ponto.dark(this)
        val g = Ponto.prefs(this).getString("fundo", "grelha") == "grelha"
        sel(bEscuro, d); sel(bClaro, !d); sel(bGrelha, g); sel(bHorizonte, !g)
    }

    private fun sel(b: Button, on: Boolean) {
        b.background = round(if (on) ink else 0, if (on) ink else 0xFF3A3A3A.toInt())
        b.setTextColor(if (on) 0xFF000000.toInt() else ink)
    }

    // ---------- utilitários de interface ----------

    private fun open(i: Intent): Boolean = try {
        startActivity(i); true
    } catch (e: ActivityNotFoundException) {
        false
    } catch (e: SecurityException) {
        false
    }

    private fun say(s: String) { status.text = s }
    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()

    private fun dialog(title: String, body: String, ok: String, onOk: (() -> Unit)?, onSkip: (() -> Unit)?) {
        val b = AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
            .setTitle(title).setMessage(body)
            .setPositiveButton(ok) { _, _ -> onOk?.invoke() }
        if (onSkip != null) b.setNegativeButton("Saltar") { _, _ -> onSkip() }
        b.setCancelable(onSkip == null)
        b.show()
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun text(s: String, sp: Float, color: Int, tf: Typeface? = null) = TextView(this).apply {
        text = s
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        if (tf != null) typeface = tf
        setLineSpacing(0f, 1.2f)
    }

    private fun label(s: String) = text(s, 13f, mute).apply { pad(top = 30, bottom = 8) }

    private fun TextView.pad(top: Int = 0, bottom: Int = 0) = setPadding(0, dp(top), 0, dp(bottom))

    private fun row() = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }

    private fun round(fill: Int, stroke: Int) = GradientDrawable().apply {
        cornerRadius = dp(28).toFloat()
        setColor(fill)
        setStroke(dp(1), stroke)
    }

    private fun pill(s: String, main: Boolean = false, onClick: () -> Unit) = Button(this).apply {
        text = s
        isAllCaps = false
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        stateListAnimator = null
        minHeight = dp(44)
        minimumHeight = dp(44)
        setPadding(dp(18), 0, dp(18), 0)
        background = if (main) round(Ponto.RED, Ponto.RED) else round(0, 0xFF3A3A3A.toInt())
        setTextColor(if (main) 0xFFFFFFFF.toInt() else ink)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)).apply { marginEnd = dp(8) }
        press(this)
        setOnClickListener { onClick() }
    }

    private fun action(title: String, sub: String, onClick: () -> Unit): View {
        val v = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(12), 0, dp(12))
            isClickable = true
            isFocusable = true
            setOnClickListener { onClick() }
        }
        v.addView(text(title, 16f, ink))
        v.addView(text(sub, 13f, mute))
        press(v)
        return v
    }

    /** Resposta ao toque: encolhe 3% e volta, em 120 ms. */
    private fun press(v: View) {
        v.setOnTouchListener { view, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> view.animate().scaleX(.97f).scaleY(.97f).setDuration(120).start()
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> view.animate().scaleX(1f).scaleY(1f).setDuration(160).start()
            }
            false
        }
    }

    /** Entrada suave, de baixo para cima, em cascata. */
    private fun enter(v: View, i: Int) {
        v.alpha = 0f
        v.translationY = dp(10).toFloat()
        v.animate().alpha(1f).translationY(0f).setStartDelay(i * 28L).setDuration(260)
            .setInterpolator(DecelerateInterpolator(2f)).start()
    }
}
