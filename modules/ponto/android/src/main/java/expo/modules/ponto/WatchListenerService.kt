package expo.modules.ponto

import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService

/**
 * Recebe os pedidos do NOTHING Watch (água, jejum, música, actualizar), mesmo com a app fechada.
 * A Data Layer só entrega mensagens de apps com o mesmo nome de pacote e a mesma chave de assinatura.
 */
class WatchListenerService : WearableListenerService() {
    override fun onMessageReceived(messageEvent: MessageEvent) {
        if (messageEvent.path != WatchBridge.CMD_PATH) return
        val data = messageEvent.data ?: return
        if (data.size > 4096) return
        WatchBridge.receive(applicationContext, String(data, Charsets.UTF_8))
    }
}
