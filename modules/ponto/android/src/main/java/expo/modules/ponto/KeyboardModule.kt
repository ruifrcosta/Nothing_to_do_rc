package expo.modules.ponto

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ponto.keyboard.KbSettings
import expo.modules.ponto.keyboard.KeyboardStore

/**
 * Ponte do teclado do NOTHING: guarda as definições escolhidas na app (lidas por KeyboardService a cada campo),
 * abre a definição de teclados do Android, mostra a lista de teclados, diz se o teclado está activo ou escolhido
 * e apaga as palavras aprendidas e o histórico da área de transferência.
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

        /** Definições e tema do teclado em JSON (ver modules/ponto/keyboard.ts, keyboardPayload). */
        Function("setKeyboardTheme") { json: String ->
            Ponto.prefs(ctx).edit().putString(KbSettings.KEY, json).apply()
            true
        }

        Function("openKeyboardSettings") { start(Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)) }

        Function("isKeyboardEnabled") { enabled() }

        Function("isKeyboardSelected") { selected() }

        Function("showKeyboardPicker") {
            try { imm()?.showInputMethodPicker(); true } catch (e: Exception) { false }
        }

        /** Estado para o ecrã de definições: palavras aprendidas, textos guardados, modo de uma mão e cores do sistema. */
        Function("getKeyboardState") {
            KeyboardStore.ensureUser(ctx)
            mapOf(
                "enabled" to enabled(),
                "selected" to selected(),
                "learnedWords" to KeyboardStore.learnedCount(),
                "clips" to KeyboardStore.clips().size,
                "oneHanded" to KbSettings.read(ctx).oneHanded,
                "materialYou" to (Build.VERSION.SDK_INT >= 31),
                "learnedPairs" to KeyboardStore.user.pairTotal,
                "glideReady" to (KeyboardStore.engine.glideIndex != null),
            )
        }

        Function("clearLearnedWords") {
            KeyboardStore.clearLearned(ctx)
            true
        }

        Function("clearClipboardHistory") {
            KeyboardStore.clearClips()
            true
        }

        Function("setOneHanded") { mode: String ->
            KbSettings.setOneHanded(ctx, mode)
            true
        }
    }
}
