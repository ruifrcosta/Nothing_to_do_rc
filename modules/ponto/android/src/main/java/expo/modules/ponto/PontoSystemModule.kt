package expo.modules.ponto

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Terceiro módulo da ponte (PontoSystem): painel do sistema, cores dinâmicas e tema aplicado ao telefone
 * (SystemTheme.kt). Fica à parte porque o definition() de PontoModule e de PontoExtraModule está perto do
 * limite de 64 KB do Kotlin. Em JavaScript, modules/ponto/index.ts junta-o aos outros dois; numa versão
 * instalada sem este módulo, as funções simplesmente não existem e o NOTHING usa as alternativas.
 */
class PontoSystemModule : Module() {

    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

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

    override fun definition() = ModuleDefinition {
        Name("PontoSystem")

        Function("expandNotificationsPanel") { SystemTheme.expandNotifications(ctx) }
        Function("expandQuickSettingsPanel") { SystemTheme.expandQuickSettings(ctx) }
        Function("systemDynamicColors") { SystemTheme.dynamicColors(ctx) }
        Function("wallpaperBackupInfo") { SystemTheme.backupInfo(ctx) }
        AsyncFunction("applyThemeWallpaper") { bg: String, accent: String, ink: String, target: String, backup: Boolean ->
            SystemTheme.apply(ctx, bg, accent, ink, target, backup)
        }
        AsyncFunction("restoreWallpaper") { SystemTheme.restore(ctx) }
        Function("setLiveWallpaperColors") { bg: String, accent: String -> SystemTheme.setLiveColors(ctx, bg, accent) }
        Function("openDarkModeSettings") { start(SystemTheme.darkModeIntent(ctx)) }
        Function("samsungThemeApps") { SystemTheme.samsungApps(ctx) }
        Function("openSamsungThemeApp") { which: String ->
            val i = SystemTheme.samsungIntent(ctx, which)
            if (i == null) "indisponivel" else if (start(i)) "aberta" else "indisponivel"
        }

        // Capacidades do aparelho (Capabilities.kt): serviços Google, HMS, HarmonyOS, Bluetooth, sensores.
        Function("deviceCapabilities") { Capabilities.info(ctx) }
        // Posição pelo LocationManager do Android, sem serviços Google (PlatformLocation.kt).
        AsyncFunction("platformLocation") { timeoutMs: Int, promise: expo.modules.kotlin.Promise ->
            PlatformLocation.current(ctx, timeoutMs, promise)
        }

        // Configuração inicial e Estado das autorizações (SetupStatus.kt): estado real e ecrã exacto de cada passo.
        Function("setupStatus") { SetupStatus.status(ctx) }
        Function("openSetupScreen") { item: String -> SetupStatus.intents(ctx, item).any { start(it) } }
    }
}
