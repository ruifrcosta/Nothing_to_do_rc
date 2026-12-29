package expo.modules.ponto

import android.app.Activity
import android.app.ActivityManager
import android.app.ActivityOptions
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import java.lang.ref.WeakReference
import java.util.concurrent.ConcurrentHashMap

/**
 * Apps do NOTHING como apps verdadeiras do Android (docs/APPS-REAIS.md).
 *
 * plugins/withAppTasks.js gera, no launcher, uma actividade por app (com.osam.nothingapp.apps.App<Nome>, subclasse da
 * AppTaskActivity gerada), cada uma com taskAffinity própria e launchMode singleTask: uma entrada própria nos Recentes,
 * com o nome, o ícone e a cor da app. Todas mostram uma superfície React (NothingApp) do mesmo ReactHost, por isso o
 * JavaScript e a memória são partilhados. Os metadados de cada actividade (nothing.app, nothing.modules,
 * nothing.standalone) são a tabela: este objecto lê-a do manifesto, sem listas escritas à mão.
 *
 * Numa app autónoma não há actividades destas e tudo aqui fica sem efeito.
 */
object AppTasks {
    data class Entry(val app: String, val modules: List<String>, val standalone: String, val activity: String, val label: String)

    private const val META_APP = "nothing.app"
    private const val META_MODULES = "nothing.modules"
    private const val META_STANDALONE = "nothing.standalone"
    private const val SCHEME = "nothingapp://"
    private val RESERVED = setOf("m", "central", "api", "home")
    private val MODULE = Regex("^[a-z][a-z0-9-]{0,31}$")

    @Volatile private var cache: List<Entry>? = null

    /** App da tarefa que está à frente (actividade retomada), ou null quando é o launcher ou nenhuma. */
    @Volatile var front: String? = null
        private set

    /** Ligações recebidas por uma tarefa já aberta, à espera de o JavaScript as ler. */
    private val pending = ConcurrentHashMap<String, String>()
    private val live = ConcurrentHashMap<String, WeakReference<Activity>>()

    /**
     * Superfícies React vivas ao mesmo tempo, além do launcher. O processo é o do ecrã inicial: com muitas apps
     * montadas, o Android podia fechá-lo todo. Passando deste número, a app usada há mais tempo fecha a actividade
     * (fica nos Recentes; ao voltar, reabre onde estava, pelas pilhas guardadas). As apps marcadas com keep (a que
     * está a tocar áudio) nunca fecham assim.
     */
    const val MAX_LIVE = 6
    private val lastUsed = ConcurrentHashMap<String, Long>()
    private val keep = ConcurrentHashMap.newKeySet<String>()

    /** Aviso ao módulo JavaScript (AppTasksModule) de que chegou uma ligação para uma tarefa. */
    @Volatile var emitter: ((String) -> Unit)? = null

    @Suppress("DEPRECATION")
    private fun packageInfo(ctx: Context): PackageInfo? = try {
        val flags = PackageManager.GET_ACTIVITIES or PackageManager.GET_META_DATA
        if (Build.VERSION.SDK_INT >= 33) ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
        else ctx.packageManager.getPackageInfo(ctx.packageName, flags)
    } catch (e: Exception) {
        null
    }

    /** Apps com tarefa própria declaradas no manifesto (lidas uma vez por processo). */
    fun table(ctx: Context): List<Entry> {
        cache?.let { return it }
        val out = ArrayList<Entry>()
        val acts = packageInfo(ctx)?.activities ?: emptyArray()
        for (a in acts) {
            val meta = a.metaData ?: continue
            val app = meta.getString(META_APP) ?: continue
            val modules = (meta.getString(META_MODULES) ?: "").split(',').map { it.trim() }.filter { MODULE.matches(it) }
            if (modules.isEmpty()) continue
            val label = try { a.loadLabel(ctx.packageManager).toString() } catch (e: Exception) { app }
            out.add(Entry(app, modules, meta.getString(META_STANDALONE) ?: "", a.name, label))
        }
        cache = out
        return out
    }

    fun entry(ctx: Context, app: String): Entry? = table(ctx).firstOrNull { it.app == app }
    fun entryForModule(ctx: Context, module: String): Entry? = table(ctx).firstOrNull { module in it.modules }
    fun isTaskActivity(act: Activity): Boolean = table(act).any { it.activity == act.javaClass.name }
    fun appOf(act: Activity): String? = table(act).firstOrNull { it.activity == act.javaClass.name }?.app

    // ---------- ligações

    /** Módulo de uma ligação nothingapp://m/<módulo>/... ou nothingapp://<módulo>/... (null se não for de um módulo). */
    fun moduleOfLink(link: String?): String? {
        if (link == null || !link.startsWith(SCHEME)) return null
        val rest = link.removePrefix(SCHEME).substringBefore('?').substringBefore('#')
        val parts = rest.split('/').filter { it.isNotEmpty() }
        val host = parts.firstOrNull()?.lowercase() ?: return null
        val id = if (host == "m") parts.getOrNull(1)?.lowercase() else if (host in RESERVED) null else host
        return id?.takeIf { MODULE.matches(it) }
    }

    /**
     * Lê a ligação com que a tarefa foi aberta (dados nothingapp:// ou o ícone .m.<módulo> que a abriu) e limpa o
     * intent, para nenhuma outra superfície (o launcher, por exemplo) a ler outra vez.
     */
    fun takeLink(act: Activity, intent: Intent?): String? {
        if (intent == null) return null
        var link: String? = intent.dataString?.takeIf { it.startsWith(SCHEME) }
        val cls = intent.component?.className
        val aliasPrefix = act.packageName + ".m."
        if (cls != null && cls.startsWith(aliasPrefix)) {
            val id = cls.removePrefix(aliasPrefix).filter { it in 'a'..'z' || it in '0'..'9' }
            if (link == null && id.isNotEmpty()) link = SCHEME + "m/" + id
            try { intent.component = ComponentName(act, act.javaClass) } catch (e: Exception) {}
        }
        if (intent.data != null) try { intent.data = null } catch (e: Exception) {}
        return link
    }

    fun deliver(app: String, link: String?) {
        if (link == null || app.isEmpty()) return
        pending[app] = link
        try { emitter?.invoke(app) } catch (e: Exception) {}
    }

    fun consumeLink(app: String): String? = pending.remove(app)

    // ---------- ciclo de vida das actividades

    fun created(act: Activity, app: String) {
        if (app.isEmpty()) return
        live[app] = WeakReference(act)
        lastUsed[app] = System.currentTimeMillis()
        describe(app, null, null)
        trim(app)
    }

    fun resumed(app: String) {
        if (app.isEmpty()) return
        front = app
        lastUsed[app] = System.currentTimeMillis()
    }

    fun keep(app: String, on: Boolean): Boolean {
        if (on) keep.add(app) else keep.remove(app)
        return true
    }

    /** Fecha as actividades usadas há mais tempo quando há mais de MAX_LIVE (nunca a da frente nem as marcadas). */
    private fun trim(except: String) {
        val alive = live.entries.filter { it.value.get()?.isFinishing == false }.map { it.key }
        if (alive.size <= MAX_LIVE) return
        val victims = alive.filter { it != except && it != front && it !in keep }.sortedBy { lastUsed[it] ?: 0L }
        for (app in victims.take(alive.size - MAX_LIVE)) {
            val a = live[app]?.get() ?: continue
            a.runOnUiThread { try { a.finish() } catch (e: Exception) {} }
        }
    }
    fun paused(app: String) { if (front == app) front = null }
    fun destroyed(act: Activity, app: String) {
        if (live[app]?.get() === act) live.remove(app)
        if (front == app) front = null
    }

    private fun activityOf(app: String): Activity? = live[app]?.get()?.takeIf { !it.isFinishing }

    /** Nome, ícone e cor da tarefa nos Recentes. Sem nome, o da app; sem cor, a do sistema. */
    @Suppress("DEPRECATION")
    fun describe(app: String, label: String?, colour: String?): Boolean {
        val act = activityOf(app) ?: return false
        val e = entry(act, app)
        val name = label?.takeIf { it.isNotBlank() }?.take(40) ?: e?.label ?: return false
        val color = try { colour?.let { Color.parseColor(it) or (0xFF shl 24) } ?: 0 } catch (x: Exception) { 0 }
        act.runOnUiThread {
            try {
                val icon = act.packageManager.getActivityInfo(ComponentName(act, act.javaClass), 0).iconResource
                val desc = when {
                    Build.VERSION.SDK_INT >= 33 -> ActivityManager.TaskDescription.Builder().setLabel(name).apply {
                        if (icon != 0) setIcon(icon)
                        if (color != 0) setPrimaryColor(color)
                    }.build()
                    Build.VERSION.SDK_INT >= 28 -> ActivityManager.TaskDescription(name, icon, color)
                    else -> ActivityManager.TaskDescription(name, null, color)
                }
                act.setTaskDescription(desc)
            } catch (x: Exception) {}
        }
        return true
    }

    fun moveToBack(app: String): Boolean {
        val act = activityOf(app) ?: return false
        act.runOnUiThread { try { act.moveTaskToBack(true) } catch (e: Exception) {} }
        return true
    }

    // ---------- abrir

    private fun launchIntentOf(ctx: Context, pkg: String): Intent? =
        if (pkg.isEmpty() || pkg == ctx.packageName) null else try { ctx.packageManager.getLaunchIntentForPackage(pkg) } catch (e: Exception) { null }

    /** Apps com a versão autónoma instalada (com.osam.nothing.<nome>). */
    fun standaloneInstalled(ctx: Context): List<String> = table(ctx).filter { launchIntentOf(ctx, it.standalone) != null }.map { it.app }

    private fun start(ctx: Context, from: Activity?, intent: Intent, x: Double, y: Double): Boolean = try {
        val opts = if (from != null && x >= 0 && y >= 0) {
            val d = from.resources.displayMetrics.density
            val view = from.window?.decorView
            if (view != null) ActivityOptions.makeScaleUpAnimation(view, (x * d).toInt(), (y * d).toInt(), 0, 0).toBundle() else null
        } else null
        if (from != null) from.startActivity(intent, opts)
        else ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), opts)
        true
    } catch (e: ActivityNotFoundException) {
        false
    } catch (e: SecurityException) {
        false
    } catch (e: Exception) {
        false
    }

    /**
     * Abre a app: a versão autónoma, se estiver instalada (nunca há duas cópias abertas), senão a tarefa dela.
     * Devolve "standalone", "task" ou "" se não abriu. x e y em dp (o toque no ícone), ou negativos.
     */
    fun open(ctx: Context, from: Activity?, app: String, link: String?, x: Double, y: Double): String {
        val e = entry(ctx, app) ?: return ""
        val uri = link?.takeIf { it.startsWith(SCHEME) }?.let { Uri.parse(it) }
        launchIntentOf(ctx, e.standalone)?.let { li ->
            li.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (uri != null) li.data = uri
            if (start(ctx, from, li, x, y)) return "standalone"
        }
        val i = Intent(Intent.ACTION_VIEW).setClassName(ctx.packageName, e.activity).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (uri != null) i.data = uri
        return if (start(ctx, from, i, x, y)) "task" else ""
    }

    /** Traz o launcher (MainActivity) para a frente, com uma ligação nothingapp:// opcional. */
    fun openLauncher(ctx: Context, from: Activity?, link: String?): Boolean {
        val i = Intent(Intent.ACTION_VIEW).setClassName(ctx.packageName, ctx.packageName + ".MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        link?.takeIf { it.startsWith(SCHEME) }?.let { i.data = Uri.parse(it) }
        if (start(ctx, from, i, -1.0, -1.0)) return true
        val fallback = try { ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) } catch (e: Exception) { null } ?: return false
        link?.takeIf { it.startsWith(SCHEME) }?.let { fallback.data = Uri.parse(it) }
        return start(ctx, from, fallback, -1.0, -1.0)
    }

    /**
     * Ligação que chegou ao launcher (atalho, mosaico, widget, outra app) para um módulo de uma app com tarefa
     * própria: abre logo essa tarefa e limpa a ligação, sem esperar pelo JavaScript do launcher.
     */
    fun redirect(act: Activity, intent: Intent?): Boolean {
        val link = intent?.dataString ?: return false
        val module = moduleOfLink(link) ?: return false
        val e = entryForModule(act, module) ?: return false
        if (open(act, act, e.app, link, -1.0, -1.0).isEmpty()) return false
        try { intent.data = null } catch (x: Exception) {}
        return true
    }
}
