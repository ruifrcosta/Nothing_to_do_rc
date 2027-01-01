package expo.modules.ponto

import android.app.WallpaperManager
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Ponte entre o ecrã Tema Ponto (JavaScript) e o Android: verifica apps, aplica fundos,
 * abre os ecrãs onde o Android exige confirmação e adiciona os widgets próprios.
 * Nunca instala nada: para isso abre a Play Store ou a página oficial.
 */
class PontoModule : Module() {

    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    private val widgets: Map<String, Class<out PontoWidget>> = mapOf(
        "clock" to ClockWidget::class.java,
        "player" to PlayerWidget::class.java,
        "week" to WeekWidget::class.java,
        "battery" to BatteryWidget::class.java,
        "search" to SearchWidget::class.java
    )

    private fun start(i: Intent): Boolean {
        val act = appContext.currentActivity
        return try {
            if (act != null) act.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: ActivityNotFoundException) {
            false
        } catch (e: SecurityException) {
            false
        }
    }

    @Suppress("DEPRECATION")
    private fun has(pkg: String): Boolean = try {
        ctx.packageManager.getPackageInfo(pkg, 0); true
    } catch (e: PackageManager.NameNotFoundException) {
        false
    }

    override fun definition() = ModuleDefinition {
        Name("Ponto")

        Events("onHome")

        // Botão de início com o NOTHING aberto: volta à página inicial, como um ecrã inicial deve fazer.
        OnNewIntent { intent ->
            // Como numa actividade singleTask normal: o intent novo passa a ser o actual, para a ligação ou o ícone
            // próprio de uma app do NOTHING (ModuleIcons.kt) se lerem quando o NOTHING já estava aberto.
            try { appContext.currentActivity?.intent = intent } catch (e: Exception) {}
            if (intent.action == Intent.ACTION_MAIN && intent.hasCategory(Intent.CATEGORY_HOME)) sendEvent("onHome", mapOf("at" to System.currentTimeMillis().toDouble()))
        }

        // A lista de apps só é relida quando o Android avisa que uma app foi instalada, removida ou actualizada.
        OnCreate {
            Packages.register(ctx)
            Crash.install(ctx)
            try { Sound.restore(ctx) } catch (e: Throwable) {}
        }
        OnDestroy { Packages.unregister(ctx) }
        Function("appsChanged") { Packages.consume() }

        // Voz do FDAIE (Voice.kt): ouvir, falar e entradas de assistente do telefone.
        Function("voiceAvailable") { Voice.available(ctx) }
        AsyncFunction("listen") { lang: String, silenceMs: Int, promise: expo.modules.kotlin.Promise -> Voice.listen(ctx, lang, silenceMs, promise) }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
        Function("stopListening") { Voice.stop(); true }
        Function("cancelListening") { Voice.cancel(); true }
        Function("voiceState") { Voice.state() }
        Function("voiceInfo") { Voice.info(ctx) }
        AsyncFunction("voicePrepare") { lang: String, promise: expo.modules.kotlin.Promise -> Voice.prepare(ctx, lang, promise) }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
        Function("speak") { text: String, lang: String -> Voice.speak(ctx, text, lang); true }
        AsyncFunction("speakAsync") { text: String, lang: String, rate: Double, flush: Boolean, promise: expo.modules.kotlin.Promise -> Voice.speakAsync(ctx, text, lang, rate, flush, promise) }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
        Function("silence") { Voice.silence(); true }
        Function("isAssistantApp") { Voice.isAssistant(ctx) }
        Function("openAssistantSettings") { Voice.assistantSettingsIntents().any { start(it) } }
        Function("publishVoiceShortcut") { Voice.publishShortcut(ctx) }

        // Fundo inteligente: análise local da imagem e aplicação como fundo do Android.
        AsyncFunction("analyzeImage") { uri: String -> Wallpaper.analyze(ctx, Uri.parse(uri)) }
        AsyncFunction("applyWallpaperImage") { uri: String, target: String, dim: Double, blur: Boolean -> Wallpaper.apply(ctx, Uri.parse(uri), target, dim, blur) }
        Function("systemWallpaperColors") { Wallpaper.systemColors(ctx) }

        Function("openBackgroundSettings") {
            val huawei = Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")
            start(huawei) || start(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) ||
                start(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}")))
        }

        Function("ignoresBatteryOptimizations") {
            val pmgr = ctx.getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
            pmgr?.isIgnoringBatteryOptimizations(ctx.packageName) ?: false
        }

        Function("openNotificationAccess") {
            start(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"))
        }

        Function("openAppNotifications") {
            if (Build.VERSION.SDK_INT >= 26) start(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
            else start(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}")))
        }

        Function("openOwnAppInfo") {
            start(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}")))
        }

        /** Pede ao Android para juntar um atalho do NOTHING às Definições rápidas (Android 13 ou superior). */
        Function("requestTile") { kind: String -> Tiles.request(ctx, kind) }
        Function("canRequestTile") { Build.VERSION.SDK_INT >= 33 }

        Function("clearIconCache") {
            java.io.File(ctx.cacheDir, "icones").deleteRecursively()
            Packages.markDirty()
            true
        }

        // Ícones temáticos das apps instaladas e pacotes de ícones (IconPacks.kt). Correm na fila de fundo.
        AsyncFunction("iconPacks") { IconPacks.listPacks(ctx) }
        AsyncFunction("themedIcons") { packages: List<String>, activities: List<String>, mono: List<Boolean>, pack: String? ->
            IconPacks.icons(ctx, packages, activities, mono, pack)
        }
        Function("clearThemedIcons") { IconPacks.clear(ctx) }

        Function("storageInfo") {
            fun size(f: java.io.File): Long = if (f.isDirectory) (f.listFiles()?.sumOf { size(it) } ?: 0L) else f.length()
            mapOf("cache" to size(ctx.cacheDir).toDouble(), "data" to size(ctx.filesDir).toDouble())
        }

        Function("isInstalled") { pkg: String -> has(pkg) }

        Function("firstInstalled") { pkgs: List<String> -> pkgs.firstOrNull { has(it) } }

        Function("defaultHome") {
            val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            ctx.packageManager.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
        }

        /**
         * Pedido oficial para ser o ecrã inicial (RoleManager, Android 10 ou superior): o Android mostra
         * a sua própria janela de escolha. Devolve "held" se o NOTHING já é o ecrã inicial.
         */
        Function("requestHomeRole") {
            if (Build.VERSION.SDK_INT < 29) return@Function "unsupported"
            val rm = ctx.getSystemService(android.app.role.RoleManager::class.java) ?: return@Function "unsupported"
            if (!rm.isRoleAvailable(android.app.role.RoleManager.ROLE_HOME)) return@Function "unavailable"
            if (rm.isRoleHeld(android.app.role.RoleManager.ROLE_HOME)) return@Function "held"
            val act = appContext.currentActivity ?: return@Function "no-activity"
            try {
                act.startActivityForResult(rm.createRequestRoleIntent(android.app.role.RoleManager.ROLE_HOME), 7301)
                "requested"
            } catch (e: Exception) { "failed" }
        }

        /** Sem ecrã inicial predefinido, o Android mostra a lista de ecrãs iniciais ao carregar em início. */
        Function("showHomeChooser") {
            start(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }

        Function("openDefaultAppsSettings") {
            val huawei = Intent().setClassName("com.android.settings", "com.android.settings.Settings\$PreferredSettingsActivity")
            start(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) || start(huawei) || start(Intent(Settings.ACTION_HOME_SETTINGS)) || start(Intent(Settings.ACTION_SETTINGS))
        }

        /** Que app é hoje o ecrã inicial predefinido (pacote), para o diagnóstico. */
        Function("currentHomePackage") {
            val ri = ctx.packageManager.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY)
            ri?.activityInfo?.packageName
        }

        Function("openHomeSettings") {
            start(Intent(Settings.ACTION_HOME_SETTINGS)) || start(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) || start(Intent(Settings.ACTION_SETTINGS))
        }

        Function("openApp") { pkg: String ->
            val i = ctx.packageManager.getLaunchIntentForPackage(pkg)
            if (i == null) false else start(i)
        }

        Function("openStore") { id: String ->
            start(Launcher.storeIntent(ctx, id)) ||
                start(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$id")))
        }

        // ---- NOTHING como ecrã inicial

        Function("isDefaultLauncher") {
            val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            ctx.packageManager.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName == ctx.packageName
        }

        AsyncFunction("listApps") { mono: Boolean -> Launcher.listApps(ctx, mono) }

        Function("launchApp") { pkg: String, activity: String? ->
            val i = Launcher.launch(ctx, pkg, activity)
            if (i == null) false else start(i)
        }

        Function("openAppInfo") { pkg: String -> start(Launcher.appInfo(pkg)) }

        Function("uninstallApp") { pkg: String -> start(Launcher.uninstall(pkg)) }

        Function("defaultApps") { Launcher.defaultApps(ctx) }

        Function("openRole") { role: String ->
            val i = Launcher.roleLaunch(role)
            if (i == null) false else start(i)
        }

        Function("device") { Launcher.device(ctx) }

        Function("lastLocation") { Launcher.lastLocation(ctx) }

        // Language resolved on the JavaScript side ("pt" or "en"), for text written from Kotlin (Lingua, docs/I18N.md).
        Function("setAppLanguage") { lang: String ->
            Lingua.set(ctx, lang)
            true
        }

        Function("setWidgetTheme") { dark: Boolean ->
            Ponto.setDark(ctx, dark)
            Ponto.refreshAll(ctx)
            true
        }

        Function("canPinWidgets") {
            Build.VERSION.SDK_INT >= 26 && (ctx.getSystemService(AppWidgetManager::class.java)?.isRequestPinAppWidgetSupported ?: false)
        }

        Function("pinWidget") { name: String ->
            val cls = widgets[name]
            if (cls == null || Build.VERSION.SDK_INT < 26) {
                false
            } else {
                val m = ctx.getSystemService(AppWidgetManager::class.java)
                if (m == null || !m.isRequestPinAppWidgetSupported) false
                else m.requestPinAppWidget(ComponentName(ctx, cls), null, null)
            }
        }

        Function("hasMediaAccess") { MediaState.hasAccess(ctx) }

        Function("openMediaAccess") {
            start(MediaState.accessIntent(ctx)) || start(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        Function("saveWhatsappWallpaper") { dark: Boolean ->
            if (Build.VERSION.SDK_INT < 29) {
                false
            } else {
                val name = "ponto-conversa-${if (dark) "escuro" else "claro"}.png"
                try {
                    val values = ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME, name)
                        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                        put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Ponto")
                    }
                    val uri = ctx.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                    if (uri == null) false else {
                        ctx.contentResolver.openOutputStream(uri)?.use { out -> ctx.assets.open("fundos/$name").use { it.copyTo(out) } }
                        true
                    }
                } catch (e: Exception) {
                    false
                }
            }
        }

    }
}
