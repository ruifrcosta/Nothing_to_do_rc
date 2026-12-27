package expo.modules.ponto

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import android.os.Process
import android.os.SystemClock
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

/**
 * Guarda o último erro nativo que fechou a app, para as Definições o mostrarem depois.
 * Não envia nada para fora do telefone. O tratamento anterior (o do React Native ou do sistema)
 * continua a correr a seguir, por isso o comportamento do Android não muda.
 */
object Crash {
    @Volatile private var installed = false
    private const val FILE = "ultimo-erro-nativo.txt"
    private const val MAX = 16000

    private fun file(ctx: Context) = File(ctx.filesDir, FILE)

    fun install(ctx: Context) {
        if (installed) return
        installed = true
        val app = ctx.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                val sw = StringWriter()
                error.printStackTrace(PrintWriter(sw))
                val head = "Quando: ${System.currentTimeMillis()}\nFio: ${thread.name}\nAndroid: ${Build.VERSION.SDK_INT}, ${Build.MANUFACTURER} ${Build.MODEL}\n\n"
                file(app).writeText((head + sw.toString()).take(MAX))
            } catch (e: Throwable) {}
            if (previous != null) previous.uncaughtException(thread, error)
            else {
                android.os.Process.killProcess(android.os.Process.myPid())
                System.exit(10)
            }
        }
    }

    fun last(ctx: Context): Map<String, Any?>? {
        val f = file(ctx)
        if (!f.exists()) return null
        return try {
            val text = f.readText()
            val at = Regex("^Quando: (\\d+)").find(text)?.groupValues?.get(1)?.toDoubleOrNull() ?: f.lastModified().toDouble()
            mapOf("at" to at, "text" to text)
        } catch (e: Exception) { null }
    }

    fun clear(ctx: Context): Boolean = try { file(ctx).delete() || !file(ctx).exists() } catch (e: Exception) { false }

    /** Milissegundos desde que o processo arrancou (para medir o arranque da app). */
    fun uptimeMs(): Double = try {
        (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()).toDouble()
    } catch (e: Throwable) { -1.0 }

    /**
     * Saídas anteriores do processo registadas pelo Android 11 ou superior, mais recentes que sinceMs:
     * ANR (app sem responder), erro nativo (C/C++), falta de memória e outras. Para ANR junta o início
     * do relatório de fios do sistema, cortado. Em versões mais antigas devolve uma lista vazia.
     */
    fun exitReasons(ctx: Context, sinceMs: Double): List<Map<String, Any?>> {
        if (Build.VERSION.SDK_INT < 30) return emptyList()
        return try {
            val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            am.getHistoricalProcessExitReasons(ctx.packageName, 0, 8)
                .filter { it.timestamp > sinceMs.toLong() }
                .map { info ->
                    val reason = when (info.reason) {
                        ApplicationExitInfo.REASON_ANR -> "anr"
                        ApplicationExitInfo.REASON_CRASH_NATIVE -> "crash_native"
                        ApplicationExitInfo.REASON_CRASH -> "crash"
                        ApplicationExitInfo.REASON_LOW_MEMORY -> "low_memory"
                        ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "excessive_resource_usage"
                        ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "initialization_failure"
                        ApplicationExitInfo.REASON_SIGNALED -> "signaled"
                        ApplicationExitInfo.REASON_USER_REQUESTED -> "user_requested"
                        ApplicationExitInfo.REASON_EXIT_SELF -> "exit_self"
                        else -> "other"
                    }
                    var trace: String? = null
                    if (info.reason == ApplicationExitInfo.REASON_ANR) {
                        trace = try {
                            info.traceInputStream?.bufferedReader()?.use { r ->
                                val sb = StringBuilder()
                                var line = r.readLine()
                                while (line != null && sb.length < 6000) { sb.append(line).append('\n'); line = r.readLine() }
                                sb.toString()
                            }
                        } catch (e: Throwable) { null }
                    }
                    mapOf(
                        "reason" to reason,
                        "at" to info.timestamp.toDouble(),
                        "description" to (info.description ?: "").take(300),
                        "importance" to info.importance,
                        "pssKb" to info.pss.toDouble(),
                        "rssKb" to info.rss.toDouble(),
                        "trace" to trace,
                    )
                }
        } catch (e: Throwable) { emptyList() }
    }
}
