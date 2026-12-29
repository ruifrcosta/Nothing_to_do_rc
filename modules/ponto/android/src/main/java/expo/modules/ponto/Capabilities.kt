package expo.modules.ponto

import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build

/**
 * O que este telefone tem, para o NOTHING esconder o que não funciona em vez de mostrar erros.
 * Pensado para os Huawei sem serviços Google (P40 Pro, Mate 30 e seguintes), mas serve qualquer Android.
 *
 * Os serviços Google Play são lidos por reflexão: o código continua a compilar e a correr mesmo que a
 * biblioteca play-services-base deixe de estar no módulo.
 */
object Capabilities {
    private const val GMS = "com.google.android.gms"
    @Volatile private var gmsCache: Pair<Long, Boolean>? = null

    private fun installed(pm: PackageManager, pkg: String): Boolean = try {
        @Suppress("DEPRECATION")
        pm.getPackageInfo(pkg, 0)
        true
    } catch (e: Throwable) {
        false
    }

    /** Serviços Google Play instalados e utilizáveis. Guardado 60 segundos (a leitura custa alguns milissegundos). */
    fun hasGms(ctx: Context): Boolean {
        val now = System.currentTimeMillis()
        gmsCache?.let { (at, v) -> if (now - at < 60_000) return v }
        val v = installed(ctx.packageManager, GMS) && gmsUsable(ctx)
        gmsCache = now to v
        return v
    }

    private fun gmsUsable(ctx: Context): Boolean = try {
        val cls = Class.forName("com.google.android.gms.common.GoogleApiAvailability")
        val inst = cls.getMethod("getInstance").invoke(null)
        val code = cls.getMethod("isGooglePlayServicesAvailable", Context::class.java).invoke(inst, ctx) as Int
        code == 0
    } catch (e: Throwable) {
        // Sem a biblioteca: basta o pacote estar instalado e activo.
        try { ctx.packageManager.getApplicationInfo(GMS, 0).enabled } catch (x: Throwable) { false }
    }

    private fun systemProperty(key: String): String? = try {
        val sp = Class.forName("android.os.SystemProperties")
        (sp.getMethod("get", String::class.java).invoke(null, key) as? String)?.takeIf { it.isNotBlank() }
    } catch (e: Throwable) {
        null
    }

    /** true no HarmonyOS 2 a 4 (que ainda instala APK). O HarmonyOS NEXT não corre este código. */
    private fun harmony(): Boolean = try {
        val cls = Class.forName("com.huawei.system.BuildEx")
        (cls.getMethod("getOsBrand").invoke(null) as? String).equals("harmony", ignoreCase = true)
    } catch (e: Throwable) {
        false
    }

    fun info(ctx: Context): Map<String, Any?> {
        val pm = ctx.packageManager
        val sensors = ctx.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        val feature = { f: String -> try { pm.hasSystemFeature(f) } catch (e: Throwable) { false } }
        val manufacturer = Build.MANUFACTURER ?: ""
        return mapOf(
            "sdk" to Build.VERSION.SDK_INT,
            "release" to (Build.VERSION.RELEASE ?: ""),
            "manufacturer" to manufacturer,
            "brand" to (Build.BRAND ?: ""),
            "model" to (Build.MODEL ?: ""),
            "hasGms" to hasGms(ctx),
            "gmsInstalled" to installed(pm, GMS),
            "hasPlayStore" to installed(pm, "com.android.vending"),
            "hasHms" to installed(pm, "com.huawei.hwid"),
            "hasAppGallery" to installed(pm, "com.huawei.appmarket"),
            "harmonyOs" to harmony(),
            "emui" to (systemProperty("ro.build.version.emui") ?: systemProperty("ro.build.version.magic")),
            "bluetooth" to feature(PackageManager.FEATURE_BLUETOOTH),
            "bluetoothLe" to feature(PackageManager.FEATURE_BLUETOOTH_LE),
            "wifiDirect" to feature(PackageManager.FEATURE_WIFI_DIRECT),
            "gps" to feature(PackageManager.FEATURE_LOCATION_GPS),
            "stepCounter" to (sensors?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null),
            "stepDetector" to (sensors?.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null),
            "healthConnect" to (Build.VERSION.SDK_INT >= 34 || installed(pm, "com.google.android.apps.healthdata"))
        )
    }
}
