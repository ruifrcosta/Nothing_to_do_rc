package expo.modules.ponto

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/**
 * Entrada do FDAIE como assistente do telefone. O Android abre esta actividade invisível ao manter
 * premido o botão de início, com o gesto do assistente (ACTION_ASSIST) ou com o botão dos auscultadores
 * (VOICE_COMMAND), quando a pessoa escolhe o NOTHING como app de assistente digital nas definições.
 * Abre o NOTHING no modo de voz do FDAIE e fecha-se logo.
 */
class AssistActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val i = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/assistant/voice"))
            .setPackage(packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { startActivity(i) } catch (e: Exception) {
            try { packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } } catch (e2: Exception) {}
        }
        finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }
}
