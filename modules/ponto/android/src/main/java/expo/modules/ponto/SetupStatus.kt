package expo.modules.ponto

import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.AlarmManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.Process
import android.provider.Settings

/**
 * Configuração inicial do NOTHING: o estado real de cada autorização que o Android dá fora da app
 * (ecrã inicial, acesso às notificações, acessibilidade, definições restritas, bateria, alarmes exactos,
 * instalar apps, autorizações de execução) e os ecrãs exactos das definições onde se mudam.
 * Tudo em try/catch: uma leitura que falha devolve um valor neutro em vez de fechar a app.
 * As decisões puras ficam em SetupRules.kt.
 */
object SetupStatus {

    private const val LISTENER = "expo.modules.ponto.MediaListener"
    private const val ACCESSIBILITY = "expo.modules.ponto.PontoAccessibility"
    private const val VPN = "expo.modules.ponto.AdBlockVpnService"
    private const val OP_RESTRICTED = "android:access_restricted_settings"

    private inline fun <T> safe(fallback: T, f: () -> T): T = try { f() } catch (e: Throwable) { fallback }

    private fun granted(ctx: Context, perm: String): Boolean =
        safe(false) { ctx.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED }

    private fun hasService(ctx: Context, cls: String): Boolean = safe(false) {
        @Suppress("DEPRECATION")
        ctx.packageManager.getServiceInfo(ComponentName(ctx.packageName, cls), 0)
        true
    }

    @Suppress("DEPRECATION")
    private fun requested(ctx: Context): Set<String> = safe(emptySet()) {
        ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions?.toSet() ?: emptySet()
    }

    private fun systemProperty(key: String): String? = safe(null) {
        val sp = Class.forName("android.os.SystemProperties")
        (sp.getMethod("get", String::class.java).invoke(null, key) as? String)?.takeIf { it.isNotBlank() }
    }

    /** Quem instalou o NOTHING: a app que pediu a instalação (gestor de ficheiros, navegador, loja). */
    fun installer(ctx: Context): String? = safe(null) {
        val pm = ctx.packageManager
        if (Build.VERSION.SDK_INT >= 30) {
            val info = pm.getInstallSourceInfo(ctx.packageName)
            info.initiatingPackageName ?: info.installingPackageName
        } else {
            @Suppress("DEPRECATION")
            pm.getInstallerPackageName(ctx.packageName)
        }
    }

    private fun label(ctx: Context, pkg: String?): String? = safe(null) {
        if (pkg == null) return@safe null
        val pm = ctx.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    }

    /**
     * Modo da operação das definições restritas (Android 13 e 14). A operação é interna: lê-se pelo nome com
     * unsafeCheckOpNoThrow, que lança IllegalArgumentException quando o nome não existe neste Android.
     */
    private fun restrictedMode(ctx: Context): Int? = safe(null) {
        if (Build.VERSION.SDK_INT < 33) return@safe null
        val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return@safe null
        ops.unsafeCheckOpNoThrow(OP_RESTRICTED, Process.myUid(), ctx.packageName)
    }

    private fun usageGranted(ctx: Context): Boolean = safe(false) {
        val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return@safe false
        val mode = if (Build.VERSION.SDK_INT >= 29) ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        else @Suppress("DEPRECATION") ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        mode == AppOpsManager.MODE_ALLOWED
    }

    private fun isHome(ctx: Context): Boolean = safe(false) {
        if (Build.VERSION.SDK_INT >= 29) {
            val rm = ctx.getSystemService(android.app.role.RoleManager::class.java)
            if (rm != null && rm.isRoleAvailable(android.app.role.RoleManager.ROLE_HOME)) return@safe rm.isRoleHeld(android.app.role.RoleManager.ROLE_HOME)
        }
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        ctx.packageManager.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName == ctx.packageName
    }

    private fun accessibilityOn(ctx: Context): Boolean = safe(false) {
        if (PontoAccessibility.instance != null) return@safe true
        val me = ComponentName(ctx.packageName, ACCESSIBILITY)
        SetupRules.listHasComponent(
            Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES),
            me.flattenToString(), me.flattenToShortString()
        )
    }

    private fun listenerOn(ctx: Context): Boolean = safe(false) {
        SetupRules.listHasPackage(Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners"), ctx.packageName)
    }

    private fun notificationsOn(ctx: Context): Boolean = safe(false) {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return@safe false
        val runtime = Build.VERSION.SDK_INT < 33 || granted(ctx, "android.permission.POST_NOTIFICATIONS")
        runtime && nm.areNotificationsEnabled()
    }

    private fun exactOn(ctx: Context): Boolean = safe(true) {
        if (Build.VERSION.SDK_INT < 31) return@safe true
        (ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager)?.canScheduleExactAlarms() ?: false
    }

    private fun locationServiceOn(ctx: Context): Boolean = safe(true) {
        val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return@safe true
        if (Build.VERSION.SDK_INT >= 28) lm.isLocationEnabled
        else lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    }

    private fun bluetoothOn(ctx: Context, sdk: Int): Boolean = if (sdk >= 31) {
        granted(ctx, "android.permission.BLUETOOTH_SCAN") && granted(ctx, "android.permission.BLUETOOTH_CONNECT") &&
            granted(ctx, "android.permission.BLUETOOTH_ADVERTISE")
    } else {
        granted(ctx, "android.permission.ACCESS_FINE_LOCATION")
    }

    /** Estado de todas as autorizações, numa só leitura (alguns milissegundos). */
    fun status(ctx: Context): Map<String, Any?> {
        val sdk = Build.VERSION.SDK_INT
        val manufacturer = Build.MANUFACTURER ?: ""
        val brand = Build.BRAND ?: ""
        val req = requested(ctx)
        val inst = installer(ctx)
        val pm = ctx.packageManager
        val feature = { f: String -> safe(false) { pm.hasSystemFeature(f) } }
        val battery = safe(false) { (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isIgnoringBatteryOptimizations(ctx.packageName) ?: false }
        return mapOf(
            "sdk" to sdk,
            "release" to (Build.VERSION.RELEASE ?: ""),
            "manufacturer" to manufacturer,
            "brand" to brand,
            "model" to (Build.MODEL ?: ""),
            "samsung" to SetupRules.isSamsung(manufacturer, brand),
            "huawei" to SetupRules.isHuawei(manufacturer, brand),
            "oneUi" to SetupRules.oneUi(systemProperty("ro.build.version.oneui")),
            "emui" to (systemProperty("ro.build.version.emui") ?: systemProperty("ro.build.version.magic")),
            "autoBlockerHint" to SetupRules.autoBlockerHint(manufacturer, sdk),
            "installer" to inst,
            "installerLabel" to label(ctx, inst),
            "sideloaded" to SetupRules.sideloaded(inst),
            "home" to isHome(ctx),
            "listenerComponent" to hasService(ctx, LISTENER),
            "listener" to listenerOn(ctx),
            "accessibilityComponent" to hasService(ctx, ACCESSIBILITY),
            "accessibility" to accessibilityOn(ctx),
            "accessibilityRunning" to (PontoAccessibility.instance != null),
            "restricted" to SetupRules.restrictedFromMode(restrictedMode(ctx), sdk),
            "battery" to battery,
            "batteryRequestDeclared" to ("android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" in req),
            "usageDeclared" to ("android.permission.PACKAGE_USAGE_STATS" in req),
            "usage" to usageGranted(ctx),
            "overlayDeclared" to ("android.permission.SYSTEM_ALERT_WINDOW" in req),
            "overlay" to safe(false) { Settings.canDrawOverlays(ctx) },
            "exactDeclared" to (sdk >= 31 && ("android.permission.SCHEDULE_EXACT_ALARM" in req || "android.permission.USE_EXACT_ALARM" in req)),
            "exact" to exactOn(ctx),
            "notifications" to notificationsOn(ctx),
            "installDeclared" to ("android.permission.REQUEST_INSTALL_PACKAGES" in req),
            "install" to safe(false) { pm.canRequestPackageInstalls() },
            "location" to (granted(ctx, "android.permission.ACCESS_FINE_LOCATION") || granted(ctx, "android.permission.ACCESS_COARSE_LOCATION")),
            "locationService" to locationServiceOn(ctx),
            "calendar" to (granted(ctx, "android.permission.READ_CALENDAR") && granted(ctx, "android.permission.WRITE_CALENDAR")),
            "activity" to (sdk < 29 || granted(ctx, "android.permission.ACTIVITY_RECOGNITION")),
            "bluetooth" to bluetoothOn(ctx, sdk),
            "bluetoothFeature" to feature(PackageManager.FEATURE_BLUETOOTH),
            "gps" to feature(PackageManager.FEATURE_LOCATION),
            "vpnComponent" to hasService(ctx, VPN),
            "vpn" to safe(false) { VpnService.prepare(ctx) == null }
        )
    }

    private fun pkgUri(ctx: Context) = Uri.parse("package:${ctx.packageName}")

    private fun appDetails(ctx: Context) = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkgUri(ctx))

    private fun component(ctx: Context, cls: String) = ComponentName(ctx.packageName, cls).flattenToString()

    /** Ecrãs a tentar, pela ordem, para cada passo. O primeiro que o Android aceitar é o que abre. */
    fun intents(ctx: Context, item: String): List<Intent> {
        val sdk = Build.VERSION.SDK_INT
        val list = mutableListOf<Intent>()
        when (item) {
            "app", "definicoes_restritas" -> list += appDetails(ctx)
            "notificacoes" -> {
                list += Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
                list += appDetails(ctx)
            }
            "acesso_notificacoes" -> {
                if (sdk >= 30) list += Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component(ctx, LISTENER))
                list += Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                list += appDetails(ctx)
            }
            "acessibilidade" -> {
                val comp = component(ctx, ACCESSIBILITY)
                // Android 12 ou superior: o ecrã do próprio serviço (só a app dona do serviço o pode abrir).
                if (sdk >= 31) list += Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
                    .putExtra(Intent.EXTRA_COMPONENT_NAME, comp)
                // Android 11 ou superior: a lista com o serviço do NOTHING realçado.
                list += Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                    if (sdk >= 30) {
                        putExtra(":settings:fragment_args_key", comp)
                        putExtra(":settings:show_fragment_args", Bundle().apply { putString(":settings:fragment_args_key", comp) })
                    }
                }
                list += Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            }
            "bateria" -> {
                if ("android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" in requested(ctx)) {
                    list += Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkgUri(ctx))
                }
                // Na Samsung, Bateria, Sem restrições fica nas informações da app.
                if (SetupRules.isSamsung(Build.MANUFACTURER, Build.BRAND)) list += appDetails(ctx)
                list += Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                list += appDetails(ctx)
            }
            "arranque" -> {
                list += Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")
                list += Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity")
                list += Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity")
                list += Intent().setClassName("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity")
                list += Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                list += appDetails(ctx)
            }
            "utilizacao" -> {
                list += Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, pkgUri(ctx))
                list += Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
            }
            "sobreposicao" -> {
                list += Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkgUri(ctx))
                list += Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)
            }
            "alarmes" -> {
                if (sdk >= 31) list += Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkgUri(ctx))
                list += appDetails(ctx)
            }
            "instalar_apps" -> {
                list += Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkgUri(ctx))
                list += Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
            }
            // Não há ecrã público para o Bloqueio automático: abre Segurança e privacidade, onde a Samsung o mostra.
            "bloqueio_automatico" -> {
                list += Intent(Settings.ACTION_SECURITY_SETTINGS)
                list += Intent(Settings.ACTION_SETTINGS)
            }
            "localizacao_sistema" -> list += Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            "bluetooth_sistema" -> list += Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
            "ecra_inicial" -> {
                list += Intent(Settings.ACTION_HOME_SETTINGS)
                list += Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)
            }
        }
        if (list.isEmpty()) list += appDetails(ctx)
        list += Intent(Settings.ACTION_SETTINGS)
        return list
    }
}
