package expo.modules.ponto

import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import android.os.Parcelable
import android.util.Base64
import expo.modules.kotlin.Promise
import java.io.IOException
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Perto de mim sem serviços Google: o mesmo contrato de NearbyModule.kt (os mesmos acontecimentos e funções),
 * sobre Bluetooth clássico do próprio Android (RFCOMM sem emparelhamento). Serve os Huawei sem serviços
 * Google Play, como o P40 Pro, e os telefones com serviços Google que escolham falar com eles.
 *
 * Como funciona:
 *  anunciar: abre um canal RFCOMM com o UUID do NOTHING e pede ao Android para tornar o telefone visível
 *    durante 5 minutos (o Android mostra a pergunta);
 *  procurar: a pesquisa Bluetooth do Android encontra aparelhos; no fim de cada ronda pergunta a cada um,
 *    pelo SDP, se tem o UUID do NOTHING; os que têm aparecem como onFound, com o nome Bluetooth do telefone;
 *  ligar: abre o canal, faz a apresentação de NearbyWire (compromisso e revelação) e mostra 6 algarismos;
 *    só com as duas aceitações passam mensagens.
 *
 * O canal Bluetooth não é cifrado por nós: as mensagens chegam já cifradas ponta a ponta pelo JavaScript.
 * Só fala com outros telefones neste modo; não fala com o Nearby Connections da Google.
 */
class NearbyFallback(
    private val ctx: Context,
    private val emit: (String, Map<String, Any?>) -> Unit,
    private val activity: () -> Activity?
) {
    companion object {
        /** Igual no launcher e na app autónoma das Conversas. */
        val SERVICE_UUID: UUID = UUID.fromString("6f3a2d1c-7b4e-4c58-9a10-4e4f5448494e")
        const val SERVICE_NAME = "NOTHING Perto de mim"
        private const val DISCOVERABLE_SECONDS = 300
        private const val ROUND_PAUSE_MS = 8_000L
        private const val LOST_AFTER_MS = 90_000L
        private const val DECIDE_TIMEOUT_MS = 90_000L
        private const val STATUS_OK = 0
        private const val STATUS_ERROR = 13
        private const val STATUS_REJECTED = 8004

        fun adapter(ctx: Context): BluetoothAdapter? = try {
            (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
        } catch (e: Throwable) {
            null
        }

        fun supported(ctx: Context): Boolean = adapter(ctx) != null
    }

    private val random = SecureRandom()
    private val io = Executors.newCachedThreadPool()
    private val main = Handler(Looper.getMainLooper())
    private val links = ConcurrentHashMap<String, Link>()
    private val devices = ConcurrentHashMap<String, BluetoothDevice>()
    private val idByAddress = ConcurrentHashMap<String, String>()
    private val lastSeen = ConcurrentHashMap<String, Long>()
    private val announced: MutableSet<String> = ConcurrentHashMap.newKeySet()
    private val candidates = ConcurrentHashMap<String, BluetoothDevice>()
    @Volatile private var server: BluetoothServerSocket? = null
    @Volatile private var searching = false
    @Volatile private var receiverOn = false
    @Volatile private var myName = "Pessoa NOTHING"

    private fun bt(): BluetoothAdapter = adapter(ctx) ?: throw IllegalStateException("Este telefone não tem Bluetooth.")

    private fun newId(): String {
        val abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        while (true) {
            val id = (1..4).map { abc[random.nextInt(abc.length)] }.joinToString("")
            if (!links.containsKey(id) && !devices.containsKey(id)) return id
        }
    }

    private fun idFor(address: String): String = idByAddress.getOrPut(address) { newId() }

    private fun requireOn(a: BluetoothAdapter) {
        val on = try { a.isEnabled } catch (e: SecurityException) { throw IllegalStateException("Falta autorizar o Bluetooth e os dispositivos próximos nas definições do Android.") }
        if (!on) throw IllegalStateException("Ligue o Bluetooth e tente de novo.")
    }

    // ------------------------------------------------------------------ anunciar

    @SuppressLint("MissingPermission")
    fun startAdvertising(name: String, promise: Promise) {
        try {
            val a = bt()
            requireOn(a)
            myName = NearbyWire.cleanName(name)
            if (server == null) {
                val s = a.listenUsingInsecureRfcommWithServiceRecord(SERVICE_NAME, SERVICE_UUID)
                server = s
                io.execute { acceptLoop(s) }
            }
            if (a.scanMode != BluetoothAdapter.SCAN_MODE_CONNECTABLE_DISCOVERABLE) {
                val i = Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE)
                    .putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, DISCOVERABLE_SECONDS)
                val act = activity()
                if (act != null) act.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            promise.resolve(true)
        } catch (e: SecurityException) {
            promise.reject("PERTO", "Falta autorizar o Bluetooth e os dispositivos próximos nas definições do Android.", null)
        } catch (e: IllegalStateException) {
            promise.reject("PERTO", e.message ?: "Ligue o Bluetooth e tente de novo.", null)
        } catch (e: Throwable) {
            promise.reject("PERTO", "Não foi possível usar o Perto de mim. Ligue o Bluetooth e tente de novo.", null)
        }
    }

    private fun acceptLoop(s: BluetoothServerSocket) {
        while (server === s) {
            val socket = try { s.accept() } catch (e: IOException) { null } ?: break
            @SuppressLint("MissingPermission")
            val address = try { socket.remoteDevice.address } catch (e: Throwable) { null }
            val id = if (address != null) idFor(address) else newId()
            if (links.containsKey(id)) { try { socket.close() } catch (e: IOException) {}; continue }
            try { open(id, socket, incoming = true) } catch (e: IOException) { try { socket.close() } catch (x: IOException) {} }
        }
    }

    // ------------------------------------------------------------------ procurar

    private val receiver = object : BroadcastReceiver() {
        @SuppressLint("MissingPermission")
        override fun onReceive(c: Context, intent: Intent) {
            try {
                when (intent.action) {
                    BluetoothDevice.ACTION_FOUND -> {
                        val d = device(intent) ?: return
                        candidates[d.address] = d
                        idByAddress[d.address]?.let { if (announced.contains(it)) lastSeen[it] = System.currentTimeMillis() }
                    }
                    BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> roundFinished()
                    BluetoothDevice.ACTION_UUID -> {
                        val d = device(intent) ?: return
                        @Suppress("DEPRECATION")
                        val raw: Array<Parcelable>? = intent.getParcelableArrayExtra(BluetoothDevice.EXTRA_UUID)
                        val ours = raw?.any { p -> (p as? ParcelUuid)?.uuid?.let { NearbyWire.sameService(it, SERVICE_UUID) } == true } == true
                        if (ours) found(d)
                    }
                }
            } catch (e: SecurityException) {
                // Autorização retirada a meio: pára a procura em silêncio.
                searching = false
            }
        }
    }

    private fun device(intent: Intent): BluetoothDevice? =
        @Suppress("DEPRECATION") (intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE) as? BluetoothDevice)

    @SuppressLint("MissingPermission")
    private fun found(d: BluetoothDevice) {
        val id = idFor(d.address)
        devices[id] = d
        lastSeen[id] = System.currentTimeMillis()
        if (announced.add(id) && !links.containsKey(id)) {
            val name = try { d.name } catch (e: SecurityException) { null }
            emit("onFound", mapOf("endpointId" to id, "name" to NearbyWire.cleanName(name ?: "Telefone próximo")))
        }
    }

    @SuppressLint("MissingPermission")
    private fun roundFinished() {
        if (!searching) return
        // SDP depois da pesquisa: as duas ao mesmo tempo atrapalham-se no rádio.
        val batch = candidates.values.toList()
        candidates.clear()
        for (d in batch) try { d.fetchUuidsWithSdp() } catch (e: Throwable) {}
        for (id in NearbyWire.stale(lastSeen, links.keys, System.currentTimeMillis(), LOST_AFTER_MS)) {
            lastSeen.remove(id)
            devices.remove(id)
            if (announced.remove(id)) emit("onLost", mapOf("endpointId" to id))
        }
        main.postDelayed({ nextRound() }, ROUND_PAUSE_MS)
    }

    @SuppressLint("MissingPermission")
    private fun nextRound() {
        if (!searching) return
        // Durante a apresentação de uma ligação não se pesquisa: a pesquisa abranda o canal aberto.
        if (links.values.any { it.session.phase == NearbyWire.Phase.STARTING }) { main.postDelayed({ nextRound() }, ROUND_PAUSE_MS); return }
        try { bt().startDiscovery() } catch (e: Throwable) {}
    }

    private fun locationOn(): Boolean {
        if (Build.VERSION.SDK_INT >= 31) return true
        val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return true
        return try { if (Build.VERSION.SDK_INT >= 28) lm.isLocationEnabled else true } catch (e: Throwable) { true }
    }

    @SuppressLint("MissingPermission")
    fun startDiscovery(promise: Promise) {
        try {
            val a = bt()
            requireOn(a)
            // No Android 10 e 11, a pesquisa Bluetooth só devolve aparelhos com a localização ligada.
            if (!locationOn()) throw IllegalStateException("Ligue a localização do telefone: o Android só procura aparelhos Bluetooth com ela ligada. O NOTHING não guarda a sua localização.")
            if (!receiverOn) {
                val f = IntentFilter().apply {
                    addAction(BluetoothDevice.ACTION_FOUND)
                    addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED)
                    addAction(BluetoothDevice.ACTION_UUID)
                }
                if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(receiver, f, Context.RECEIVER_NOT_EXPORTED) else ctx.registerReceiver(receiver, f)
                receiverOn = true
            }
            searching = true
            if (!a.isDiscovering && !a.startDiscovery()) throw IllegalStateException("O Android não deixou procurar aparelhos Bluetooth. Confirme as autorizações e a localização.")
            promise.resolve(true)
        } catch (e: SecurityException) {
            promise.reject("PERTO", "Falta autorizar o Bluetooth e os dispositivos próximos nas definições do Android.", null)
        } catch (e: IllegalStateException) {
            promise.reject("PERTO", e.message ?: "Ligue o Bluetooth e tente de novo.", null)
        } catch (e: Throwable) {
            promise.reject("PERTO", "Não foi possível usar o Perto de mim. Ligue o Bluetooth e tente de novo.", null)
        }
    }

    // ------------------------------------------------------------------ ligações

    private inner class Link(val id: String, val socket: BluetoothSocket, incoming: Boolean) {
        val session: NearbyWire.Session
        private val out = socket.outputStream
        @Volatile var gone = false

        init {
            val nonce = ByteArray(NearbyWire.NONCE_BYTES).also { random.nextBytes(it) }
            session = NearbyWire.Session(incoming, nonce, myName)
        }

        fun write(bytes: ByteArray) {
            synchronized(out) { out.write(bytes); out.flush() }
        }

        fun close() {
            gone = true
            try { socket.close() } catch (e: IOException) {}
        }
    }

    @Throws(IOException::class)
    private fun open(id: String, socket: BluetoothSocket, incoming: Boolean) {
        val link = Link(id, socket, incoming)
        links[id] = link
        io.execute { readLoop(link) }
        handle(link, link.session.start())
        main.postDelayed({
            if (links[id] === link && link.session.phase != NearbyWire.Phase.CONNECTED) {
                handle(link, link.session.reject())
            }
        }, DECIDE_TIMEOUT_MS)
    }

    private fun readLoop(link: Link) {
        val reader = NearbyWire.Reader()
        val buf = ByteArray(4096)
        try {
            val input = link.socket.inputStream
            while (!link.gone) {
                val n = input.read(buf)
                if (n < 0) break
                for (f in reader.feed(buf, n)) {
                    handle(link, link.session.receive(f))
                    if (link.gone) break
                }
            }
        } catch (e: Throwable) {
            // IOException ao fechar, ou bytes que não são do NOTHING: fecha a ligação abaixo.
        }
        drop(link, wasConnected = link.session.phase == NearbyWire.Phase.CONNECTED || link.session.phase == NearbyWire.Phase.CLOSED)
    }

    /** Fecha e avisa o JavaScript uma vez: desligado se já estava ligado, ligação falhada se não. */
    private fun drop(link: Link, wasConnected: Boolean) {
        if (!links.remove(link.id, link)) return
        link.close()
        announced.remove(link.id)
        if (wasConnected) emit("onDisconnected", mapOf("endpointId" to link.id))
        else emit("onConnectionResult", mapOf("endpointId" to link.id, "ok" to false, "status" to STATUS_ERROR))
    }

    private fun handle(link: Link, step: NearbyWire.Step) {
        try {
            for (b in step.send) link.write(b)
        } catch (e: IOException) {
            drop(link, link.session.phase == NearbyWire.Phase.CONNECTED)
            return
        }
        if (step.request) {
            emit("onConnectionRequest", mapOf(
                "endpointId" to link.id,
                "name" to link.session.peerName,
                "digits" to link.session.digits,
                "incoming" to link.session.incoming
            ))
        }
        if (step.connected) emit("onConnectionResult", mapOf("endpointId" to link.id, "ok" to true, "status" to STATUS_OK))
        step.data?.let { emit("onMessage", mapOf("endpointId" to link.id, "data" to Base64.encodeToString(it, Base64.NO_WRAP))) }
        if (step.rejected) {
            if (links.remove(link.id, link)) {
                emit("onConnectionResult", mapOf("endpointId" to link.id, "ok" to false, "status" to STATUS_REJECTED))
                announced.remove(link.id)
                // Deixa a trama de recusa sair antes de fechar.
                main.postDelayed({ link.close() }, 300)
            }
        }
        if (step.closed) drop(link, wasConnected = true)
        if (step.failed) drop(link, wasConnected = false)
    }

    @SuppressLint("MissingPermission")
    fun requestConnection(name: String, endpointId: String, promise: Promise) {
        myName = NearbyWire.cleanName(name)
        if (links.containsKey(endpointId)) { promise.resolve(true); return }
        val d = devices[endpointId]
        if (d == null) { promise.reject("PERTO", "Esse telefone já não está por perto.", null); return }
        try { bt().cancelDiscovery() } catch (e: Throwable) {}
        io.execute {
            try {
                val socket = d.createInsecureRfcommSocketToServiceRecord(SERVICE_UUID)
                socket.connect()
                open(endpointId, socket, incoming = false)
                promise.resolve(true)
            } catch (e: SecurityException) {
                promise.reject("PERTO", "Falta autorizar o Bluetooth e os dispositivos próximos nas definições do Android.", null)
            } catch (e: IOException) {
                promise.reject("PERTO", "Não foi possível ligar a esse telefone. Confirme que o Perto de mim está aberto nos dois e tente de novo.", null)
            } finally {
                if (searching) main.postDelayed({ nextRound() }, ROUND_PAUSE_MS)
            }
        }
    }

    fun acceptConnection(endpointId: String, promise: Promise) {
        val link = links[endpointId]
        if (link == null) { promise.reject("PERTO", "Esse telefone já não está por perto.", null); return }
        handle(link, link.session.accept())
        promise.resolve(true)
    }

    fun rejectConnection(endpointId: String, promise: Promise) {
        val link = links[endpointId]
        if (link == null) { promise.resolve(false); return }
        handle(link, link.session.reject())
        promise.resolve(true)
    }

    fun send(endpointId: String, data: String, promise: Promise) {
        val bytes = try { Base64.decode(data, Base64.NO_WRAP) } catch (e: IllegalArgumentException) { null }
        val link = links[endpointId]
        when {
            bytes == null || bytes.isEmpty() || bytes.size > NearbyWire.MAX_DATA ->
                promise.reject("PERTO", "A mensagem é grande demais para enviar por perto.", null)
            link == null || link.session.phase != NearbyWire.Phase.CONNECTED ->
                promise.reject("PERTO", "A ligação com esse telefone terminou.", null)
            else -> io.execute {
                try {
                    link.write(link.session.data(bytes))
                    promise.resolve(true)
                } catch (e: Throwable) {
                    drop(link, wasConnected = true)
                    promise.reject("PERTO", "A ligação com esse telefone terminou.", null)
                }
            }
        }
    }

    /** Como o Nearby: fecha sem avisar o próprio JavaScript (o outro lado recebe onDisconnected). */
    fun disconnect(endpointId: String): Boolean {
        val link = links.remove(endpointId) ?: return false
        io.execute {
            try { link.session.bye()?.let { link.write(it) } } catch (e: Throwable) {}
            link.close()
        }
        announced.remove(endpointId)
        return true
    }

    @SuppressLint("MissingPermission")
    fun stopAll(): Boolean {
        searching = false
        main.removeCallbacksAndMessages(null)
        try { adapter(ctx)?.cancelDiscovery() } catch (e: Throwable) {}
        if (receiverOn) { try { ctx.unregisterReceiver(receiver) } catch (e: Throwable) {}; receiverOn = false }
        val s = server
        server = null
        try { s?.close() } catch (e: IOException) {}
        for (id in links.keys.toList()) disconnect(id)
        devices.clear(); idByAddress.clear(); lastSeen.clear(); announced.clear(); candidates.clear()
        return true
    }
}
