package expo.modules.ponto

import android.content.Context
import android.os.Build
import android.util.Base64
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.AdvertisingOptions
import com.google.android.gms.nearby.connection.ConnectionInfo
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback
import com.google.android.gms.nearby.connection.ConnectionResolution
import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo
import com.google.android.gms.nearby.connection.DiscoveryOptions
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import com.google.android.gms.nearby.connection.Strategy
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap

/**
 * Perto de mim (Conversas): mensagens entre telefones próximos, sem internet, pelo Nearby Connections
 * dos serviços Google Play (Bluetooth e Wi-Fi, estratégia P2P_CLUSTER, várias pessoas ao mesmo tempo).
 *
 * O módulo só transporta bytes: o JavaScript cifra cada mensagem ponta a ponta antes de a entregar aqui.
 * Cada ligação precisa da confirmação das duas pessoas, que comparam os algarismos de autenticação
 * mostrados nos dois telefones. Também dá bytes aleatórios do SecureRandom para as chaves e os nonces.
 *
 * Sem serviços Google Play (Huawei P40 Pro, Mate 30 e seguintes), ou quando a pessoa escolhe o modo
 * Bluetooth para falar com esses telefones, cada função passa para NearbyFallback.kt, com os mesmos
 * acontecimentos: o JavaScript (apps/chat/perto.tsx) não muda.
 */
class NearbyModule : Module() {

    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    private val random = SecureRandom()
    private val connected: MutableSet<String> = ConcurrentHashMap.newKeySet()
    private val pending: MutableSet<String> = ConcurrentHashMap.newKeySet()

    private fun client(): ConnectionsClient = Nearby.getConnectionsClient(ctx)

    /** true: usar sempre o Bluetooth do Android, mesmo com serviços Google (para falar com telefones Huawei). */
    @Volatile private var forceBluetooth = false
    @Volatile private var fallbackInstance: NearbyFallback? = null

    private fun gms(): Boolean = Capabilities.hasGms(ctx)

    /** O transporte alternativo, quando é ele que serve; null quando serve o Nearby da Google. */
    private fun fallback(): NearbyFallback? {
        if (!forceBluetooth && gms()) return null
        if (!NearbyFallback.supported(ctx)) return null
        return fallbackInstance ?: synchronized(this) {
            fallbackInstance ?: NearbyFallback(ctx, { name, body -> sendEvent(name, body) }, { appContext.currentActivity }).also { fallbackInstance = it }
        }
    }

    private fun transport(): String = when {
        !forceBluetooth && gms() -> "google"
        NearbyFallback.supported(ctx) -> "bluetooth"
        else -> "none"
    }

    private fun strategy(): Strategy = Strategy.P2P_CLUSTER

    private fun message(e: Exception): String {
        val code = (e as? ApiException)?.statusCode ?: -1
        return when {
            code == ConnectionsStatusCodes.STATUS_BLUETOOTH_ERROR -> "O Bluetooth falhou. Desligue e volte a ligar o Bluetooth e tente de novo."
            code == ConnectionsStatusCodes.STATUS_ENDPOINT_UNKNOWN -> "Esse telefone já não está por perto."
            code == ConnectionsStatusCodes.STATUS_CONNECTION_REJECTED -> "A outra pessoa recusou a ligação."
            code == ConnectionsStatusCodes.STATUS_NOT_CONNECTED_TO_ENDPOINT -> "A ligação com esse telefone terminou."
            // 8030 a 8039: falta uma autorização (Bluetooth, localização, dispositivos Wi-Fi próximos).
            code in 8030..8039 -> "Falta autorizar o Bluetooth e os dispositivos próximos nas definições do Android."
            else -> "Não foi possível usar o Perto de mim. Ligue o Bluetooth e o Wi-Fi e tente de novo."
        }
    }

    private fun already(e: Exception, vararg codes: Int): Boolean {
        val code = (e as? ApiException)?.statusCode ?: return false
        return codes.contains(code)
    }

    private val payloads = object : PayloadCallback() {
        override fun onPayloadReceived(endpointId: String, payload: Payload) {
            if (payload.type != Payload.Type.BYTES) return
            val bytes = payload.asBytes() ?: return
            if (bytes.isEmpty() || bytes.size > MAX_BYTES) return
            sendEvent("onMessage", mapOf("endpointId" to endpointId, "data" to Base64.encodeToString(bytes, Base64.NO_WRAP)))
        }

        override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {}
    }

    private val lifecycle = object : ConnectionLifecycleCallback() {
        override fun onConnectionInitiated(endpointId: String, info: ConnectionInfo) {
            pending.add(endpointId)
            sendEvent(
                "onConnectionRequest",
                mapOf(
                    "endpointId" to endpointId,
                    "name" to info.endpointName,
                    "digits" to info.authenticationDigits,
                    "incoming" to info.isIncomingConnection
                )
            )
        }

        override fun onConnectionResult(endpointId: String, result: ConnectionResolution) {
            pending.remove(endpointId)
            val ok = result.status.isSuccess
            if (ok) connected.add(endpointId)
            sendEvent("onConnectionResult", mapOf("endpointId" to endpointId, "ok" to ok, "status" to result.status.statusCode))
        }

        override fun onDisconnected(endpointId: String) {
            connected.remove(endpointId)
            pending.remove(endpointId)
            sendEvent("onDisconnected", mapOf("endpointId" to endpointId))
        }
    }

    private val discovery = object : EndpointDiscoveryCallback() {
        override fun onEndpointFound(endpointId: String, info: DiscoveredEndpointInfo) {
            if (info.serviceId != SERVICE_ID) return
            sendEvent("onFound", mapOf("endpointId" to endpointId, "name" to info.endpointName))
        }

        override fun onEndpointLost(endpointId: String) {
            sendEvent("onLost", mapOf("endpointId" to endpointId))
        }
    }

    private fun stopAll(): Boolean {
        try { fallbackInstance?.stopAll() } catch (e: Throwable) {}
        return try { if (gms()) stopGoogle() else true } catch (e: Throwable) { false }
    }

    private fun stopGoogle(): Boolean = try {
        val c = client()
        c.stopAdvertising()
        c.stopDiscovery()
        c.stopAllEndpoints()
        connected.clear()
        pending.clear()
        true
    } catch (e: Exception) {
        false
    }

    private fun cleanName(name: String): String = name.trim().take(40).ifEmpty { "Pessoa NOTHING" }

    override fun definition() = ModuleDefinition {
        Name("PontoNearby")

        Events("onFound", "onLost", "onConnectionRequest", "onConnectionResult", "onDisconnected", "onMessage")

        Function("available") {
            val google = try {
                GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx) == ConnectionResult.SUCCESS
            } catch (e: Throwable) {
                false
            }
            google || NearbyFallback.supported(ctx)
        }

        /** "google" (Nearby Connections), "bluetooth" (NearbyFallback.kt) ou "none". */
        Function("transport") { transport() }

        /** "auto" usa o Nearby da Google quando existe; "bluetooth" usa sempre o Bluetooth do Android. Fecha tudo antes. */
        Function("setTransport") { mode: String ->
            stopAll()
            forceBluetooth = mode == "bluetooth"
            transport()
        }

        Function("sdk") { Build.VERSION.SDK_INT }

        Function("randomBytes") { n: Int ->
            val size = n.coerceIn(1, 4096)
            val bytes = ByteArray(size)
            random.nextBytes(bytes)
            Base64.encodeToString(bytes, Base64.NO_WRAP)
        }

        AsyncFunction("startAdvertising") { name: String, promise: Promise ->
            fallback()?.let { it.startAdvertising(name, promise); return@AsyncFunction }
            val options = AdvertisingOptions.Builder().setStrategy(strategy()).build()
            client().startAdvertising(cleanName(name), SERVICE_ID, lifecycle, options)
                .addOnSuccessListener { promise.resolve(true) }
                .addOnFailureListener { e ->
                    if (already(e, ConnectionsStatusCodes.STATUS_ALREADY_ADVERTISING)) promise.resolve(true)
                    else promise.reject("PERTO", message(e), null)
                }
        }

        AsyncFunction("startDiscovery") { promise: Promise ->
            fallback()?.let { it.startDiscovery(promise); return@AsyncFunction }
            val options = DiscoveryOptions.Builder().setStrategy(strategy()).build()
            client().startDiscovery(SERVICE_ID, discovery, options)
                .addOnSuccessListener { promise.resolve(true) }
                .addOnFailureListener { e ->
                    if (already(e, ConnectionsStatusCodes.STATUS_ALREADY_DISCOVERING)) promise.resolve(true)
                    else promise.reject("PERTO", message(e), null)
                }
        }

        Function("stopAll") { stopAll() }

        AsyncFunction("requestConnection") { name: String, endpointId: String, promise: Promise ->
            fallback()?.let { it.requestConnection(name, endpointId, promise); return@AsyncFunction }
            client().requestConnection(cleanName(name), endpointId, lifecycle)
                .addOnSuccessListener { promise.resolve(true) }
                .addOnFailureListener { e ->
                    if (already(e, ConnectionsStatusCodes.STATUS_ALREADY_CONNECTED_TO_ENDPOINT)) promise.resolve(true)
                    else promise.reject("PERTO", message(e), null)
                }
        }

        AsyncFunction("acceptConnection") { endpointId: String, promise: Promise ->
            fallback()?.let { it.acceptConnection(endpointId, promise); return@AsyncFunction }
            client().acceptConnection(endpointId, payloads)
                .addOnSuccessListener { promise.resolve(true) }
                .addOnFailureListener { e -> promise.reject("PERTO", message(e), null) }
        }

        AsyncFunction("rejectConnection") { endpointId: String, promise: Promise ->
            fallback()?.let { it.rejectConnection(endpointId, promise); return@AsyncFunction }
            pending.remove(endpointId)
            client().rejectConnection(endpointId)
                .addOnSuccessListener { promise.resolve(true) }
                .addOnFailureListener { promise.resolve(false) }
        }

        AsyncFunction("send") { endpointId: String, data: String, promise: Promise ->
            fallback()?.let { it.send(endpointId, data, promise); return@AsyncFunction }
            val bytes = try { Base64.decode(data, Base64.NO_WRAP) } catch (e: IllegalArgumentException) { null }
            if (bytes == null || bytes.isEmpty() || bytes.size > MAX_BYTES) {
                promise.reject("PERTO", "A mensagem é grande demais para enviar por perto.", null)
            } else if (!connected.contains(endpointId)) {
                promise.reject("PERTO", "A ligação com esse telefone terminou.", null)
            } else {
                client().sendPayload(endpointId, Payload.fromBytes(bytes))
                    .addOnSuccessListener { promise.resolve(true) }
                    .addOnFailureListener { e -> promise.reject("PERTO", message(e), null) }
            }
        }

        Function("disconnect") { endpointId: String ->
            fallback()?.let { return@Function it.disconnect(endpointId) }
            try {
                client().disconnectFromEndpoint(endpointId)
                connected.remove(endpointId)
                true
            } catch (e: Exception) {
                false
            }
        }

        OnDestroy { stopAll() }
    }

    companion object {
        /** Igual no launcher e na app autónoma das Conversas, para se encontrarem. */
        const val SERVICE_ID = "com.osam.nothing.conversas.perto"
        /** Limite do Nearby para um Payload de bytes (ConnectionsClient.MAX_BYTES_DATA_SIZE). */
        const val MAX_BYTES = 32768
    }
}
