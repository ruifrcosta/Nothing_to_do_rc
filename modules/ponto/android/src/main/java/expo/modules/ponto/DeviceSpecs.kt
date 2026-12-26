package expo.modules.ponto

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.os.StatFs
import java.io.File

/**
 * Ficha do telefone para o gestor de modelos do FDAIE: memória, processador, armazenamento,
 * temperatura e bateria. Só lê ficheiros e serviços do sistema; não pede permissões.
 * Cada leitura tem o seu próprio try: um valor que falha volta vazio e o resto continua.
 */
object DeviceSpecs {

    /** Estado térmico do Android (API 29+): 0 normal, 1 ligeiro, 2 moderado, 3 grave, 4 crítico, 5 emergência, 6 a desligar. -1 se não se pode ler. */
    fun thermalStatus(ctx: Context): Int = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.currentThermalStatus ?: -1
        } else -1
    } catch (e: Throwable) { -1 }

    /** Memória disponível agora, em bytes, e o aviso de memória baixa do Android. */
    fun memoryNow(ctx: Context): Map<String, Any?> = try {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mi = ActivityManager.MemoryInfo()
        am.getMemoryInfo(mi)
        mapOf("availRam" to mi.availMem.toDouble(), "lowMemory" to mi.lowMemory, "threshold" to mi.threshold.toDouble())
    } catch (e: Throwable) {
        mapOf("availRam" to null, "lowMemory" to false, "threshold" to null)
    }

    private fun readText(path: String): String? = try {
        val f = File(path)
        if (f.canRead()) f.readText().trim() else null
    } catch (e: Throwable) { null }

    /** Frequência máxima de cada núcleo, em kHz (0 quando o ficheiro não se pode ler). */
    private fun maxFreqs(cores: Int): List<Int> = (0 until cores).map { i ->
        readText("/sys/devices/system/cpu/cpu$i/cpufreq/cpuinfo_max_freq")?.toIntOrNull() ?: 0
    }

    /** Extensões do processador lidas de /proc/cpuinfo (linha Features). */
    private fun cpuFeatures(): Set<String> = try {
        val txt = readText("/proc/cpuinfo") ?: ""
        txt.lineSequence()
            .filter { it.startsWith("Features", ignoreCase = true) || it.startsWith("flags", ignoreCase = true) }
            .flatMap { it.substringAfter(':').trim().split(Regex("\\s+")).asSequence() }
            .filter { it.isNotBlank() }
            .toSet()
    } catch (e: Throwable) { emptySet() }

    private fun hardwareName(): String? = try {
        (readText("/proc/cpuinfo") ?: "").lineSequence()
            .firstOrNull { it.startsWith("Hardware", ignoreCase = true) }
            ?.substringAfter(':')?.trim()?.takeIf { it.isNotEmpty() }
    } catch (e: Throwable) { null }

    fun specs(ctx: Context): Map<String, Any?> {
        val out = HashMap<String, Any?>()
        try {
            val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am.getMemoryInfo(mi)
            out["totalRam"] = mi.totalMem.toDouble()
            out["availRam"] = mi.availMem.toDouble()
            out["lowMemory"] = mi.lowMemory
            out["lowRamDevice"] = am.isLowRamDevice
            out["memoryClassMb"] = am.largeMemoryClass
        } catch (e: Throwable) {
            out["totalRam"] = null; out["availRam"] = null; out["lowMemory"] = false; out["lowRamDevice"] = false
        }
        try {
            val cores = Runtime.getRuntime().availableProcessors()
            val freqs = maxFreqs(cores)
            val known = freqs.filter { it > 0 }
            // Núcleos grandes: os que não pertencem ao grupo de frequência mais baixa (big.LITTLE).
            val big = if (known.size < 2) 0 else {
                val low = known.minOrNull() ?: 0
                val n = known.count { it > low }
                if (n == 0) known.size else n
            }
            out["cores"] = cores
            out["maxFreqsKhz"] = freqs
            out["bigCores"] = big
            out["topFreqKhz"] = known.maxOrNull() ?: 0
        } catch (e: Throwable) {
            out["cores"] = Runtime.getRuntime().availableProcessors(); out["maxFreqsKhz"] = emptyList<Int>(); out["bigCores"] = 0; out["topFreqKhz"] = 0
        }
        try {
            val f = cpuFeatures()
            out["abis"] = Build.SUPPORTED_ABIS.toList()
            out["dotprod"] = f.contains("asimddp")
            out["i8mm"] = f.contains("i8mm")
            out["fp16"] = f.contains("asimdhp") || f.contains("fphp")
            out["sve"] = f.contains("sve")
        } catch (e: Throwable) {
            out["abis"] = emptyList<String>(); out["dotprod"] = false; out["i8mm"] = false; out["fp16"] = false; out["sve"] = false
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                out["socManufacturer"] = Build.SOC_MANUFACTURER.takeIf { it.isNotBlank() && it != Build.UNKNOWN }
                out["socModel"] = Build.SOC_MODEL.takeIf { it.isNotBlank() && it != Build.UNKNOWN }
            } else {
                out["socManufacturer"] = null
                out["socModel"] = null
            }
            out["hardware"] = hardwareName() ?: Build.HARDWARE
        } catch (e: Throwable) { out["socManufacturer"] = null; out["socModel"] = null; out["hardware"] = null }
        try {
            val st = StatFs(ctx.filesDir.absolutePath)
            out["freeStorage"] = st.availableBytes.toDouble()
            out["totalStorage"] = st.totalBytes.toDouble()
        } catch (e: Throwable) { out["freeStorage"] = null; out["totalStorage"] = null }
        out["thermalStatus"] = thermalStatus(ctx)
        try {
            val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            out["battery"] = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            val sticky = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val status = sticky?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            out["charging"] = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
            // Temperatura da bateria em décimas de grau.
            val t = sticky?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
            out["batteryTempC"] = if (t == Int.MIN_VALUE) null else t / 10.0
        } catch (e: Throwable) { out["battery"] = -1; out["charging"] = false; out["batteryTempC"] = null }
        try {
            out["powerSave"] = (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isPowerSaveMode ?: false
        } catch (e: Throwable) { out["powerSave"] = false }
        out["sdk"] = Build.VERSION.SDK_INT
        out["model"] = Build.MODEL
        out["manufacturer"] = Build.MANUFACTURER
        return out
    }
}
