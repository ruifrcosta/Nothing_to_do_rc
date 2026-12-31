package expo.modules.ponto.familia

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONObject

/**
 * Depois de reiniciar o telefone ou actualizar a app: se a partilha estava ligada, volta a ligá-la. A localização
 * em segundo plano só arranca sozinha com a autorização "Permitir sempre"; sem ela, o Android não deixa, e a pessoa
 * recebe uma notificação para tocar e retomar (nunca fica a partilhar sem saber).
 */
class FamiliaArranque : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val p = FamiliaFila.prefs(ctx)
        if (!p.getBoolean("ligado", false)) return
        val config = p.getString("config", "{}") ?: "{}"
        val querLocal = try { JSONObject(config).optBoolean("localizacao") } catch (e: Exception) { false }
        val sempre = Build.VERSION.SDK_INT < 29 || ctx.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (querLocal && !sempre) { FamiliaServico.avisarRetomar(ctx); return }
        if (!FamiliaServico.iniciar(ctx, config)) FamiliaServico.avisarRetomar(ctx)
    }
}
