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

        // ---- central de notificações e central de controlo

        Function("notifications") { Central.notifications(ctx) }
        Function("openNotification") { key: String -> Central.open(ctx, key) }
        Function("dismissNotification") { key: String -> Central.dismiss(key) }
        Function("dismissAllNotifications") { Central.dismissAll() }
        Function("media") { Central.media() }
        Function("mediaAction") { action: String -> Central.mediaAction(ctx, action); true }
        Function("controlState") { Central.state(ctx) }
        Function("setTorch") { on: Boolean -> Central.torch(ctx, on) }
        Function("setVolume") { v: Int -> Central.setVolume(ctx, v); true }
        Function("setBrightness") { v: Int -> Central.setBrightness(ctx, v) }
        Function("openWriteSettings") { start(Central.writeSettingsIntent(ctx)) }
        Function("setDnd") { on: Boolean -> Central.setDnd(ctx, on) }
        Function("openDndAccess") { start(Central.dndAccessIntent()) }
        Function("setRinger") { mode: String -> Central.setRinger(ctx, mode) }
        Function("openPanel") { kind: String -> start(Central.panel(kind)) || start(Intent(Settings.ACTION_SETTINGS)) }
        Function("openEmail") { start(Central.emailIntent()) }
        // Central (ronda 3): versão das notificações, acções, resposta, adiar, histórico, posição da música e mosaicos.
        Function("notificationsVersion") { Central.version.toDouble() }
        Function("notificationAction") { key: String, index: Int -> Central.action(ctx, key, index) }
        Function("replyNotification") { key: String, index: Int, text: String -> Central.reply(ctx, key, index, text) }
        Function("snoozeNotification") { key: String, ms: Double -> Central.snooze(key, ms.toLong()) }
        Function("notificationHistory") { Central.history(ctx) }
        Function("clearNotificationHistory") { Central.clearHistory(ctx) }
        Function("mediaSeek") { ms: Double -> Central.mediaSeek(ms.toLong()) }
        Function("setAutoRotate") { on: Boolean -> Central.setAutoRotate(ctx, on) }
        Function("setAutoBrightness") { on: Boolean -> Central.setAutoBrightness(ctx, on) }
        Function("openTileSettings") { kind: String -> Central.settingsIntents(ctx, kind).any { start(it) } }

        /** Ecrã de bloqueio dinâmico: imagem com a informação do dia, só no bloqueio (FLAG_LOCK). */
        AsyncFunction("setLockScreen") { dark: Boolean, labels: List<String>, texts: List<String>, day: Int ->
            LockScreen.apply(ctx, dark, labels.zip(texts).map { LockScreen.Item(it.first, it.second) }, day)
        }

        /** Alarme na app de relógio do telefone, sem abrir a interface (pede a permissão normal SET_ALARM). */
        Function("setAlarm") { hour: Int, minute: Int, label: String ->
            try {
                val i = android.content.Intent(android.provider.AlarmClock.ACTION_SET_ALARM)
                    .putExtra(android.provider.AlarmClock.EXTRA_HOUR, hour)
                    .putExtra(android.provider.AlarmClock.EXTRA_MINUTES, minute)
                    .putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label)
                    .putExtra(android.provider.AlarmClock.EXTRA_SKIP_UI, true)
                    .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                ctx.startActivity(i); true
            } catch (e: Exception) { false }
        }

        Function("setTimer") { seconds: Int, label: String ->
            try {
                val i = android.content.Intent(android.provider.AlarmClock.ACTION_SET_TIMER)
                    .putExtra(android.provider.AlarmClock.EXTRA_LENGTH, seconds)
                    .putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label)
                    .putExtra(android.provider.AlarmClock.EXTRA_SKIP_UI, true)
                    .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                ctx.startActivity(i); true
            } catch (e: Exception) { false }
        }

        Function("showAlarms") {
            try { ctx.startActivity(android.content.Intent(android.provider.AlarmClock.ACTION_SHOW_ALARMS).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (e: Exception) { false }
        }

        /** Abre o marcador com o número escrito; a chamada só começa quando a pessoa toca em ligar. */
        Function("dial") { number: String ->
            try { ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_DIAL, android.net.Uri.parse("tel:" + android.net.Uri.encode(number))).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (e: Exception) { false }
        }

        /** Bloqueio com tema: estilo, modo, cor de destaque (#RRGGBB) e fotografia opcional. */
        AsyncFunction("setLockTheme") { style: String, dark: Boolean, accent: String, photo: String?, labels: List<String>, texts: List<String>, day: Int ->
            val look = LockScreen.Look(style, dark, android.graphics.Color.parseColor(accent), photo)
            LockScreen.apply(ctx, look, labels.zip(texts).map { LockScreen.Item(it.first, it.second) }, day)
        }

        AsyncFunction("lockPreview") { style: String, dark: Boolean, accent: String, photo: String?, labels: List<String>, texts: List<String>, day: Int ->
            val look = LockScreen.Look(style, dark, android.graphics.Color.parseColor(accent), photo)
            LockScreen.preview(ctx, look, labels.zip(texts).map { LockScreen.Item(it.first, it.second) }, day)
        }

        /** Abre a escolha do fundo animado do NOTHING; o Android pergunta onde o aplicar. */
        Function("openLiveWallpaper") {
            val comp = ComponentName(ctx, PontoWallpaper::class.java)
            start(Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER).putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, comp)) ||
                start(Intent(WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER))
        }

        Function("isLiveWallpaperActive") {
            WallpaperManager.getInstance(ctx).wallpaperInfo?.serviceName == PontoWallpaper::class.java.name
        }

        Function("appVersion") { mapOf("name" to Updater.versionName(ctx), "code" to Updater.versionCode(ctx).toDouble()) }
        Function("canInstallUpdates") { Updater.canInstall(ctx) }
        Function("openInstallPermission") {
            if (Build.VERSION.SDK_INT >= 26) start(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))) else false
        }
        Function("startUpdate") { url: String -> Updater.start(ctx, url); true }
        Function("updateState") { mapOf("state" to Updater.state, "progress" to Updater.progress, "error" to Updater.error) }

        /** Telefones ficam na vertical; tablets rodam com o aparelho. */
        Function("fitOrientation") {
            val act = appContext.currentActivity ?: return@Function false
            act.requestedOrientation = if (Launcher.isTablet(ctx)) android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_USER
            else android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            true
        }

        AsyncFunction("applyWallpapers") { dark: Boolean, style: String ->
            val t = if (dark) "escuro" else "claro"
            val home = if (style == "horizonte") "ponto-horizonte-$t.png" else "ponto-grelha-inicio-$t.png"
            val lock = if (style == "horizonte") "ponto-horizonte-$t.png" else "ponto-grelha-bloqueio-$t.png"
            try {
                val wm = WallpaperManager.getInstance(ctx)
                ctx.assets.open("fundos/$home").use { wm.setStream(it, null, true, WallpaperManager.FLAG_SYSTEM) }
                ctx.assets.open("fundos/$lock").use { wm.setStream(it, null, true, WallpaperManager.FLAG_LOCK) }
                true
            } catch (e: Exception) {
                false
            }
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

        // ---- controlo do telefone pelo FDAIE (serviço de acessibilidade, ligado pela pessoa)

        Function("isControlEnabled") { PontoAccessibility.enabled(ctx) }
        Function("isControlRunning") { PontoAccessibility.instance != null }
        Function("openControlSettings") {
            start(PontoAccessibility.settingsIntent(ctx)) || start(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
        Function("controlForeground") { PontoAccessibility.foreground() }
        Function("controlPreviousApp") { PontoAccessibility.previousApp(ctx) }
        Function("globalAction") { name: String -> PontoAccessibility.global(ctx, name) }
        AsyncFunction("readScreen") { PontoAccessibility.readScreen(ctx) }
        AsyncFunction("tapText") { text: String -> PontoAccessibility.tapText(ctx, text, false) }
        AsyncFunction("longPressText") { text: String -> PontoAccessibility.tapText(ctx, text, true) }
        AsyncFunction("tapAt") { x: Double, y: Double -> PontoAccessibility.tapAt(ctx, x.toFloat(), y.toFloat(), false) }
        AsyncFunction("scroll") { direction: String -> PontoAccessibility.scroll(ctx, direction) }
        AsyncFunction("typeText") { text: String -> PontoAccessibility.typeText(ctx, text) }
        Function("controlDenyList") { mapOf("builtIn" to PontoAccessibility.builtInDeny(), "user" to PontoAccessibility.userDeny(ctx)) }
        Function("setControlDenyList") { list: List<String> -> PontoAccessibility.setUserDeny(ctx, list); true }
        Function("isPackageBlocked") { pkg: String -> PontoAccessibility.isDenied(ctx, pkg) }
        /** Aviso curto por cima de qualquer app, para mostrar o passo que o FDAIE está a fazer. */
        Function("toast") { text: String ->
            android.os.Handler(android.os.Looper.getMainLooper()).post {
                try { android.widget.Toast.makeText(ctx, text.take(160), android.widget.Toast.LENGTH_SHORT).show() } catch (e: Exception) {}
            }
            true
        }
        /** Traz o NOTHING para a frente (para pedir uma confirmação no chat durante uma tarefa). */
        Function("bringToFront") {
            val i = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
            if (i == null) false else start(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
        }

        // ---- centro de som (android.media.audiofx)

        Function("soundInfo") { Sound.info(ctx) }
        Function("soundEnable") { on: Boolean -> Sound.setEnabled(ctx, on) }
        Function("soundBand") { index: Int, level: Int -> Sound.setBand(ctx, index, level) }
        Function("soundSystemPreset") { index: Int -> Sound.useSystemPreset(ctx, index) }
        Function("soundBass") { v: Int -> Sound.setBass(ctx, v) }
        Function("soundVirtualizer") { v: Int -> Sound.setVirtualizer(ctx, v) }
        Function("soundLoudness") { v: Int -> Sound.setLoudness(ctx, v) }
        Function("soundSession") { id: Int -> Sound.setSession(ctx, id) }
        Function("soundReset") { Sound.reset(ctx) }

        // ---- PDF escrito no telefone

        AsyncFunction("writePdf") { title: String, text: String, fileName: String -> Pdf.write(ctx, title, text, fileName) }
        Function("listPdfs") { Pdf.list(ctx) }
        Function("deletePdf") { uri: String -> Pdf.delete(ctx, uri) }
        Function("openPdf") { uri: String -> Pdf.viewIntent(ctx, uri)?.let { start(it) } ?: false }
        Function("sharePdf") { uri: String -> Pdf.shareIntent(ctx, uri)?.let { start(it) } ?: false }

        // ---- último erro nativo (fica no telefone)

        Function("lastNativeCrash") { Crash.last(ctx) }
        Function("clearNativeCrash") { Crash.clear(ctx) }
        // Diagnóstico (telemetry.ts): tempo desde o arranque do processo e saídas anteriores (ANR, erro nativo, memória).
        Function("processUptimeMs") { Crash.uptimeMs() }
        Function("exitReasons") { sinceMs: Double -> Crash.exitReasons(ctx, sinceMs) }

        // ---- ficha do telefone para o gestor de modelos do FDAIE (DeviceSpecs.kt)

        Function("deviceSpecs") { DeviceSpecs.specs(ctx) }
        Function("thermalStatus") { DeviceSpecs.thermalStatus(ctx) }
        Function("memoryNow") { DeviceSpecs.memoryNow(ctx) }

        // ---- passos e confirmação do aparelho para a app Bem-estar (Steps.kt)

        Function("stepInfo") { Steps.info(ctx) }
        AsyncFunction("stepsToday") { promise: expo.modules.kotlin.Promise -> Steps.read(ctx, promise) }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
        Function("startStepDetector") { Steps.startDetector(ctx) }
        Function("stopStepDetector") { Steps.stopDetector(ctx); true }
        Function("deviceSecure") { DeviceCheck.secure(ctx) }
        AsyncFunction("confirmDevice") { title: String, text: String, promise: expo.modules.kotlin.Promise ->
            DeviceCheck.confirm(ctx, appContext.currentActivity, title, text, promise)
        }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
        OnActivityResult { _, payload ->
            DeviceCheck.onResult(payload.requestCode, payload.resultCode)
            Security.onResult(payload.requestCode, payload.resultCode)
            HealthConnect.onResult(appContext.reactContext, payload.requestCode)
        }

        // ---- Health Connect para a app Saúde: relógios e pulseiras, só leitura local (HealthConnect.kt)

        Function("healthStatus") { HealthConnect.status(ctx) }
        AsyncFunction("healthGranted") { promise: expo.modules.kotlin.Promise -> HealthConnect.granted(ctx, promise) }
        AsyncFunction("healthRequest") { keys: List<String>, promise: expo.modules.kotlin.Promise ->
            HealthConnect.request(ctx, appContext.currentActivity, keys, promise)
        }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
        Function("healthOpenSettings") { HealthConnect.openSettings(ctx, appContext.currentActivity) }
        Function("healthOpenInstall") { HealthConnect.openInstall(ctx, appContext.currentActivity) }
        AsyncFunction("healthDaily") { days: Int, promise: expo.modules.kotlin.Promise -> HealthConnect.daily(ctx, days, promise) }
        AsyncFunction("healthSessions") { days: Int, promise: expo.modules.kotlin.Promise -> HealthConnect.sessions(ctx, days, promise) }
        AsyncFunction("healthLatestHeartRate") { promise: expo.modules.kotlin.Promise -> HealthConnect.latestHeartRate(ctx, promise) }
        AsyncFunction("healthWriteHydration") { ml: Double, at: Double, promise: expo.modules.kotlin.Promise -> HealthConnect.writeHydration(ctx, ml, at, promise) }
        AsyncFunction("healthWriteWeight") { kg: Double, at: Double, promise: expo.modules.kotlin.Promise -> HealthConnect.writeWeight(ctx, kg, at, promise) }
        AsyncFunction("healthWriteExercise") { start: Double, end: Double, type: Int, title: String, promise: expo.modules.kotlin.Promise ->
            HealthConnect.writeExercise(ctx, start, end, type, title, promise)
        }

        // ---- segurança: biometria, PIN da app, janela protegida e cofre (Security.kt)

        Function("securityInfo") { Security.info(ctx) }
        AsyncFunction("authenticate") { title: String, subtitle: String, promise: expo.modules.kotlin.Promise ->
            Security.authenticate(ctx, appContext.currentActivity, title, subtitle, promise)
        }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
        AsyncFunction("pinCheck") { pin: String -> Security.pinCheck(ctx, pin) }
        AsyncFunction("pinSet") { pin: String, old: String? -> Security.pinSet(ctx, pin, old) }
        AsyncFunction("pinRemove") { old: String? -> Security.pinRemove(ctx, old) }
        Function("setSecure") { on: Boolean -> Security.setSecure(appContext.currentActivity, on) }
        Function("setRecentsHidden") { on: Boolean -> Security.setRecentsHidden(appContext.currentActivity, on) }
        Function("vaultAvailable") { Security.vaultAvailable() }
        AsyncFunction("vaultSet") { key: String, value: String -> Security.vaultSet(ctx, key, value) }
        AsyncFunction("vaultGet") { key: String -> Security.vaultGet(ctx, key) }
        AsyncFunction("vaultDelete") { key: String -> Security.vaultDelete(ctx, key) }

        Function("openDevOptions") {
            start(Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)) || start(Intent(Settings.ACTION_DEVICE_INFO_SETTINGS))
        }

        // ---- apps do NOTHING como apps normais: atalhos, ligações e voltar (AppShortcuts.kt)

        Function("setAppShortcuts") { ids: List<String>, labels: List<String>, glyphs: List<String>, accent: String? ->
            AppShortcuts.setDynamic(ctx, ids, labels, glyphs, accent)
        }
        Function("canPinShortcuts") { AppShortcuts.canPin(ctx) }
        Function("pinAppShortcut") { id: String, label: String, glyph: String, accent: String? ->
            AppShortcuts.pin(ctx, id, label, glyph, accent)
        }
        Function("reportShortcutUsed") { id: String -> AppShortcuts.reportUsed(ctx, id) }
        Function("consumeLaunchLink") { AppShortcuts.consumeLink(appContext.currentActivity) }
        Function("moveToBack") { AppShortcuts.moveToBack(appContext.currentActivity) }
        Function("expandStatusBar") { AppShortcuts.expandStatusBar(ctx) }

        // ---- NOTHING Store: índice F-Droid em fluxo, descarga verificada por SHA-256 e instalador do Android (Store.kt)

        AsyncFunction("storeRefresh") { repo: String, base: String, force: Boolean, promise: expo.modules.kotlin.Promise ->
            Store.refresh(ctx, repo, base, force, promise)
        }
        Function("storeRefreshState") { Store.refreshState() }
        Function("storeInfo") { repo: String -> Store.info(ctx, repo) }
        AsyncFunction("storeDetails") { repo: String, offset: Double, length: Int -> Store.details(ctx, repo, offset.toLong(), length) }
        AsyncFunction("storeInstalled") { packages: List<String> -> Store.installed(ctx, packages) }
        Function("storeInstall") { url: String, sha256: String, pkg: String -> Store.install(ctx, url, sha256, pkg) }
        Function("storeState") { Store.stateMap() }
        Function("storeCancel") { Store.cancel() }
        Function("storeResetState") { if (Store.state in setOf("done", "error", "permission", "idle")) { Store.state = "idle"; Store.error = null; Store.progress = -1 }; true }

        // ---- apps do NOTHING com ícone próprio no telefone (ModuleIcons.kt e plugins/withModuleIcons.js)

        Function("setModuleIconEnabled") { id: String, on: Boolean -> ModuleIcons.set(ctx, id, on) }
        Function("moduleIconStates") { ids: List<String> -> ModuleIcons.states(ctx, ids) }
        Function("getLaunchAlias") { ModuleIcons.peek(appContext.currentActivity) }
        Function("consumeLaunchAlias") { ModuleIcons.consume(appContext.currentActivity) }

        // ---- pega do painel do NOTHING por cima de qualquer app (Overlay.kt, precisa do serviço de acessibilidade)

        Function("panelHandleEnabled") { Overlay.enabled(ctx) }
        Function("panelHandleShowing") { Overlay.showing() }
        Function("setPanelHandle") { on: Boolean -> Overlay.setEnabled(ctx, on) }
    }
}
