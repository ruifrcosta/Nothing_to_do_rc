package expo.modules.ponto

import android.content.Context
import android.os.Build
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
}
