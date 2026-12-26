package expo.modules.ponto

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Ponte do teclado do NOTHING: guarda o tema escolhido na app (lido por KeyboardService),
 * abre a definição de teclados do Android e diz se o teclado está activo ou escolhido.
 */
class KeyboardModule : Module() {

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

    private fun imm(): InputMethodManager? = ctx.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager

    private fun enabled(): Boolean = try {
        val list = imm()?.enabledInputMethodList ?: emptyList()
        list.any { it.packageName == ctx.packageName && it.serviceName == KeyboardService::class.java.name }
    } catch (e: Exception) { false }

    private fun selected(): Boolean = try {
        val id = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD) ?: ""
        id.startsWith(ctx.packageName + "/") && id.endsWith("KeyboardService")
    } catch (e: Exception) { false }

    override fun definition() = ModuleDefinition {
        Name("PontoKeyboard")

        Function("setKeyboardTheme") { json: String ->
            Ponto.prefs(ctx).edit().putString("teclado", json).apply()
            true
        }

        Function("openKeyboardSettings") {
            start(Intent(Settings.ACTION_INPUT_METHOD_SETTINGS))
        }

        Function("isKeyboardEnabled") { enabled() }

        Function("isKeyboardSelected") { selected() }

        Function("showKeyboardPicker") {
            try {
                imm()?.showInputMethodPicker()
                true
            } catch (e: Exception) {
                false
            }
        }
    }
}
