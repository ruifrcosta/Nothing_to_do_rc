package expo.modules.ponto

import java.io.ByteArrayOutputStream
import java.security.MessageDigest

/*
 * Perto de mim sem serviços Google (NearbyFallback.kt): protocolo do canal Bluetooth entre dois telefones.
 * Este ficheiro só usa Kotlin e java.security, para se poder testar no JVM sem Android
 * (scripts/kotlin/NearbyWireCheck.kt).
 *
 * Cada trama: 'N' (0x4E), versão (1), tipo (1 byte), tamanho (4 bytes, big endian), conteúdo.
 *
 * Apresentação com compromisso e revelação, para os algarismos de confirmação não poderem ser escolhidos
 * por um intermediário:
 *  1. quem liga envia COMMIT: SHA-256 do seu número aleatório (32 bytes) e o nome;
 *  2. quem recebe responde NONCE: o seu número aleatório (32 bytes) e o nome;
 *  3. quem liga revela o número (REVEAL); quem recebe confirma que corresponde ao compromisso;
 *  4. os dois mostram 6 algarismos tirados de SHA-256(rótulo, número de quem liga, número de quem recebe);
 *  5. cada pessoa aceita (ACCEPT) ou recusa (REJECT); só com as duas aceitações passam mensagens (DATA).
 * O conteúdo das mensagens já vem cifrado ponta a ponta pelo JavaScript (apps/chat/crypto.ts).
 */
object NearbyWire {
    const val MAGIC: Byte = 0x4E
    const val VERSION: Byte = 1
    const val HEADER = 7
    const val NONCE_BYTES = 32
    /** Igual ao limite do Nearby Connections, para o JavaScript não ter de distinguir os dois transportes. */
    const val MAX_DATA = 32768
    /** Folga para o nome nas tramas de apresentação. */
    const val MAX_FRAME = MAX_DATA + 256
    const val NAME_MAX = 40
    const val DIGITS = 6
    private val LABEL = "NOTHING-PERTO-v1".toByteArray(Charsets.UTF_8)

    const val COMMIT: Byte = 1
    const val NONCE: Byte = 2
    const val REVEAL: Byte = 3
    const val ACCEPT: Byte = 4
    const val REJECT: Byte = 5
    const val DATA: Byte = 6
    const val BYE: Byte = 7

    class Frame(val type: Byte, val payload: ByteArray)

    fun sha256(vararg parts: ByteArray): ByteArray {
        val md = MessageDigest.getInstance("SHA-256")
        for (p in parts) md.update(p)
        return md.digest()
    }

    fun encode(type: Byte, payload: ByteArray = ByteArray(0)): ByteArray {
        require(payload.size <= MAX_FRAME) { "trama grande demais" }
        val out = ByteArray(HEADER + payload.size)
        out[0] = MAGIC
        out[1] = VERSION
        out[2] = type
        val n = payload.size
        out[3] = (n ushr 24).toByte()
        out[4] = (n ushr 16).toByte()
        out[5] = (n ushr 8).toByte()
        out[6] = n.toByte()
        System.arraycopy(payload, 0, out, HEADER, n)
        return out
    }

    fun cleanName(name: String): String = name.trim().take(NAME_MAX).ifEmpty { "Pessoa NOTHING" }

    private fun withName(fixed: ByteArray, name: String): ByteArray =
        fixed + cleanName(name).toByteArray(Charsets.UTF_8)

    private fun nameOf(payload: ByteArray): String =
        cleanName(String(payload, NONCE_BYTES, payload.size - NONCE_BYTES, Charsets.UTF_8))

    /** 6 algarismos iguais nos dois telefones; diferentes se alguém se meteu no meio. */
    fun digits(initiatorNonce: ByteArray, responderNonce: ByteArray): String {
        val h = sha256(LABEL, initiatorNonce, responderNonce)
        val v = ((h[0].toLong() and 0xFF) shl 24) or ((h[1].toLong() and 0xFF) shl 16) or
            ((h[2].toLong() and 0xFF) shl 8) or (h[3].toLong() and 0xFF)
        return (v % 1_000_000L).toString().padStart(DIGITS, '0')
    }

    /**
     * Lê tramas de um fluxo de bytes que chega aos bocados. Devolve as tramas completas;
     * lança IllegalStateException se os bytes não forem do NOTHING ou a trama for grande demais.
     */
    class Reader {
        private val buf = ByteArrayOutputStream()
        private var pending = ByteArray(0)

        fun feed(bytes: ByteArray, len: Int = bytes.size): List<Frame> {
            buf.reset()
            buf.write(pending, 0, pending.size)
            buf.write(bytes, 0, len)
            val all = buf.toByteArray()
            val out = mutableListOf<Frame>()
            var i = 0
            while (all.size - i >= HEADER) {
                check(all[i] == MAGIC && all[i + 1] == VERSION) { "trama desconhecida" }
                val n = ((all[i + 3].toInt() and 0xFF) shl 24) or ((all[i + 4].toInt() and 0xFF) shl 16) or
                    ((all[i + 5].toInt() and 0xFF) shl 8) or (all[i + 6].toInt() and 0xFF)
                check(n in 0..MAX_FRAME) { "trama grande demais" }
                if (all.size - i - HEADER < n) break
                out.add(Frame(all[i + 2], all.copyOfRange(i + HEADER, i + HEADER + n)))
                i += HEADER + n
            }
            pending = all.copyOfRange(i, all.size)
            return out
        }
    }

    enum class Phase { STARTING, DECIDING, CONNECTED, REJECTED, FAILED, CLOSED }

    /** O que a ligação deve fazer depois de cada passo: tramas para enviar e acontecimentos para o JavaScript. */
    class Step(
        val send: List<ByteArray> = emptyList(),
        /** Os algarismos ficaram prontos: mostrar o pedido de ligação. */
        val request: Boolean = false,
        val connected: Boolean = false,
        val rejected: Boolean = false,
        val failed: Boolean = false,
        val closed: Boolean = false,
        val data: ByteArray? = null
    )

    /**
     * Máquina de estados de uma ligação. Não toca no Bluetooth: recebe tramas e devolve o que enviar.
     * nonce: 32 bytes do SecureRandom, um por ligação.
     */
    class Session(val incoming: Boolean, private val nonce: ByteArray, private val myName: String) {
        init { require(nonce.size == NONCE_BYTES) }

        var phase = Phase.STARTING
            private set
        var peerName = ""
            private set
        var digits = ""
            private set
        private var commit: ByteArray? = null
        private var localAccepted = false
        private var remoteAccepted = false

        /** Primeira trama de quem liga. Quem recebe não envia nada até chegar o COMMIT. */
        fun start(): Step =
            if (incoming) Step() else Step(send = listOf(encode(COMMIT, withName(sha256(nonce), myName))))

        private fun fail() = Step(failed = true).also { phase = Phase.FAILED }

        fun receive(f: Frame): Step {
            if (phase == Phase.FAILED || phase == Phase.REJECTED || phase == Phase.CLOSED) return Step()
            return when (f.type) {
                COMMIT -> {
                    if (!incoming || phase != Phase.STARTING || commit != null || f.payload.size < NONCE_BYTES) return fail()
                    commit = f.payload.copyOfRange(0, NONCE_BYTES)
                    peerName = nameOf(f.payload)
                    Step(send = listOf(encode(NONCE, withName(nonce, myName))))
                }
                NONCE -> {
                    if (incoming || phase != Phase.STARTING || f.payload.size < NONCE_BYTES) return fail()
                    val theirs = f.payload.copyOfRange(0, NONCE_BYTES)
                    peerName = nameOf(f.payload)
                    digits = digits(nonce, theirs)
                    phase = Phase.DECIDING
                    Step(send = listOf(encode(REVEAL, nonce)), request = true)
                }
                REVEAL -> {
                    val c = commit
                    if (!incoming || phase != Phase.STARTING || c == null || f.payload.size != NONCE_BYTES) return fail()
                    if (!MessageDigest.isEqual(sha256(f.payload), c)) return fail()
                    digits = digits(f.payload, nonce)
                    phase = Phase.DECIDING
                    Step(request = true)
                }
                ACCEPT -> {
                    if (phase != Phase.DECIDING || f.payload.isNotEmpty()) return fail()
                    remoteAccepted = true
                    if (localAccepted) { phase = Phase.CONNECTED; Step(connected = true) } else Step()
                }
                REJECT -> { phase = Phase.REJECTED; Step(rejected = true) }
                DATA -> {
                    if (phase != Phase.CONNECTED || f.payload.isEmpty() || f.payload.size > MAX_DATA) return fail()
                    Step(data = f.payload)
                }
                BYE -> { phase = Phase.CLOSED; Step(closed = true) }
                else -> fail()
            }
        }

        fun accept(): Step {
            if (phase != Phase.DECIDING || localAccepted) return Step()
            localAccepted = true
            val frames = listOf(encode(ACCEPT))
            return if (remoteAccepted) { phase = Phase.CONNECTED; Step(send = frames, connected = true) } else Step(send = frames)
        }

        fun reject(): Step {
            if (phase != Phase.STARTING && phase != Phase.DECIDING) return Step()
            phase = Phase.REJECTED
            return Step(send = listOf(encode(REJECT)), rejected = true)
        }

        fun data(bytes: ByteArray): ByteArray {
            check(phase == Phase.CONNECTED) { "ligação por confirmar" }
            require(bytes.isNotEmpty() && bytes.size <= MAX_DATA) { "mensagem grande demais" }
            return encode(DATA, bytes)
        }

        fun bye(): ByteArray? = if (phase == Phase.CONNECTED || phase == Phase.DECIDING) encode(BYE).also { phase = Phase.CLOSED } else null
    }

    /** Telefones que deixaram de aparecer: vistos há mais de maxAgeMs e sem ligação aberta. */
    fun stale(lastSeen: Map<String, Long>, linked: Set<String>, now: Long, maxAgeMs: Long): List<String> =
        lastSeen.filter { (id, at) -> id !in linked && now - at > maxAgeMs }.keys.sorted()

    /** O mesmo UUID com os 16 bytes por ordem inversa. */
    fun reversed(u: java.util.UUID): java.util.UUID {
        val b = ByteArray(16)
        for (i in 0 until 8) b[i] = (u.mostSignificantBits ushr (56 - 8 * i)).toByte()
        for (i in 0 until 8) b[8 + i] = (u.leastSignificantBits ushr (56 - 8 * i)).toByte()
        b.reverse()
        var hi = 0L
        var lo = 0L
        for (i in 0 until 8) hi = (hi shl 8) or (b[i].toLong() and 0xFF)
        for (i in 8 until 16) lo = (lo shl 8) or (b[i].toLong() and 0xFF)
        return java.util.UUID(hi, lo)
    }

    /** Alguns Android devolvem os UUID do SDP com os bytes trocados. Aceita as duas formas. */
    fun sameService(found: java.util.UUID, ours: java.util.UUID): Boolean = found == ours || reversed(found) == ours
}
