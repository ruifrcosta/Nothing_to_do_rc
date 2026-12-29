package expo.modules.ponto

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Ponte da Câmara do NOTHING (NothingCamara): abre o ecrã próprio da câmara (CamaraActivity, CameraX, na pasta
 * src/camerax) e devolve a fotografia ou o vídeo. Não abre a app de câmara do telefone.
 * A actividade é procurada pelo nome: sem as bibliotecas do CameraX no build.gradle, ou sem a entrada no manifesto,
 * available() devolve false e o JavaScript avisa.
 */
class CamaraModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    private companion object {
        const val REQ = 0x4361
        const val ACTIVITY = "expo.modules.ponto.camara.CamaraActivity"
    }

    private var pending: Promise? = null

    private fun intent(): Intent = Intent().setClassName(ctx.packageName, ACTIVITY)

    private fun available(): Boolean =
        ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY) && ctx.packageManager.resolveActivity(intent(), 0) != null

    override fun definition() = ModuleDefinition {
        Name("NothingCamara")

        Function("available") { available() }

        AsyncFunction("capture") { options: Map<String, Any?>, promise: Promise ->
            val act = appContext.currentActivity
            if (act == null || !available()) { promise.reject("sem-camara", "A câmara do NOTHING não está disponível", null); return@AsyncFunction }
            pending?.resolve(null)
            pending = promise
            val i = intent()
                .putExtra("mode", (options["mode"] as? String) ?: "foto")
                .putExtra("facing", (options["facing"] as? String) ?: "tras")
                .putExtra("grid", (options["grid"] as? Boolean) ?: false)
                .putExtra("allowVideo", (options["allowVideo"] as? Boolean) ?: false)
                .putExtra("maxSide", ((options["maxSide"] as? Number)?.toInt()) ?: 0)
                .putExtra("quality", ((options["quality"] as? Number)?.toInt()) ?: 88)
            try { act.startActivityForResult(i, REQ) } catch (e: Exception) {
                pending = null
                promise.reject("sem-camara", e.message ?: "Não abriu", e)
            }
        }.runOnQueue(Queues.MAIN)

        OnActivityResult { _, payload ->
            if (payload.requestCode != REQ) return@OnActivityResult
            val p = pending ?: return@OnActivityResult
            pending = null
            val data = payload.data
            if (payload.resultCode != Activity.RESULT_OK || data == null) {
                val err = data?.getStringExtra("error")
                if (err != null) p.reject(err, if (err == "sem-autorizacao") "Sem autorização para a câmara" else "A câmara não abriu", null) else p.resolve(null)
                return@OnActivityResult
            }
            p.resolve(mapOf(
                "uri" to data.getStringExtra("uri"),
                "kind" to (data.getStringExtra("kind") ?: "foto"),
                "width" to data.getIntExtra("width", 0),
                "height" to data.getIntExtra("height", 0),
                "duration" to data.getLongExtra("duration", 0L).toDouble(),
            ))
        }
    }
}
