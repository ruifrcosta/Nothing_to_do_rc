package expo.modules.ponto

import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.SocketTimeoutException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory
import java.util.concurrent.atomic.AtomicInteger

/*
 * Bloqueio de anúncios por DNS: a parte sem Android (corre e testa-se na JVM).
 * Lê pedidos DNS em pacotes IPv4 e IPv6 com UDP, responde aos nomes bloqueados e
 * reencaminha os restantes para o servidor DNS escolhido. Só usa java.net.
 */

/** Como responder a um nome bloqueado. */
enum class AdBlockMode { ZERO, NXDOMAIN }

/** Pedido DNS tirado de um pacote IP do túnel. */
class DnsQuery(
    val ipVersion: Int,
    val src: ByteArray,
    val dst: ByteArray,
    val srcPort: Int,
    val dstPort: Int,
    val dns: ByteArray,
    val name: String,
    val qtype: Int
)

object DnsPacket {
    const val TYPE_A = 1
    const val TYPE_AAAA = 28
    const val PROTO_UDP = 17
    const val BLOCK_TTL = 60
    private val ipId = AtomicInteger(1)

    private fun u8(b: ByteArray, i: Int) = b[i].toInt() and 0xFF
    private fun u16(b: ByteArray, i: Int) = (u8(b, i) shl 8) or u8(b, i + 1)
    private fun put16(b: ByteArray, i: Int, v: Int) { b[i] = (v ushr 8).toByte(); b[i + 1] = v.toByte() }

    /** Pedido DNS dentro de um pacote IP, ou null se o pacote não for um pedido UDP válido. */
    fun parse(p: ByteArray, len: Int): DnsQuery? {
        if (len < 28) return null
        val version = u8(p, 0) ushr 4
        val src: ByteArray
        val dst: ByteArray
        val udp: Int
        val end: Int
        if (version == 4) {
            val ihl = (u8(p, 0) and 0x0F) * 4
            val total = u16(p, 2)
            if (ihl < 20 || total > len || total < ihl + 8) return null
            if (u16(p, 6) and 0x3FFF != 0) return null // fragmento: os pedidos DNS cabem num pacote
            if (u8(p, 9) != PROTO_UDP) return null
            src = p.copyOfRange(12, 16)
            dst = p.copyOfRange(16, 20)
            udp = ihl
            end = total
        } else if (version == 6) {
            if (len < 48) return null
            val payload = u16(p, 4)
            if (u8(p, 6) != PROTO_UDP) return null // cabeçalhos de extensão não aparecem em pedidos DNS
            if (40 + payload > len || payload < 8) return null
            src = p.copyOfRange(8, 24)
            dst = p.copyOfRange(24, 40)
            udp = 40
            end = 40 + payload
        } else return null
        val udpLen = u16(p, udp + 4)
        if (udpLen < 8 + 12 || udp + udpLen > end) return null
        val dns = p.copyOfRange(udp + 8, udp + udpLen)
        val q = question(dns) ?: return null
        return DnsQuery(version, src, dst, u16(p, udp), u16(p, udp + 2), dns, q.first, q.second)
    }

    /** Nome (minúsculas, sem ponto final) e tipo da primeira pergunta. Só aceita pedidos normais com uma pergunta. */
    fun question(dns: ByteArray): Pair<String, Int>? {
        if (dns.size < 17) return null
        if (u8(dns, 2) and 0x80 != 0) return null // é uma resposta
        if (((u8(dns, 2) ushr 3) and 0x0F) != 0) return null // só QUERY
        if (u16(dns, 4) != 1) return null
        val sb = StringBuilder()
        var i = 12
        while (true) {
            if (i >= dns.size) return null
            val l = u8(dns, i)
            if (l == 0) { i++; break }
            if (l and 0xC0 != 0) return null // ponteiros não aparecem na pergunta de um pedido
            if (i + 1 + l > dns.size) return null
            if (sb.isNotEmpty()) sb.append('.')
            for (k in 1..l) {
                val c = u8(dns, i + k)
                sb.append(if (c in 65..90) (c + 32).toChar() else c.toChar())
            }
            if (sb.length > 253) return null
            i += 1 + l
        }
        if (i + 4 > dns.size) return null
        return Pair(sb.toString(), u16(dns, i))
    }

    /** Fim da pergunta (cabeçalho, nome, tipo e classe). */
    private fun questionEnd(dns: ByteArray): Int {
        var i = 12
        while (i < dns.size && u8(dns, i) != 0) i += 1 + u8(dns, i)
        return i + 5
    }

    private fun header(dns: ByteArray, rcode: Int, answers: Int): ByteArray {
        val qEnd = questionEnd(dns).coerceAtMost(dns.size)
        val out = dns.copyOfRange(0, qEnd)
        // QR=1, opcode e RD copiados, RA=1, Z=0.
        out[2] = (0x80 or (u8(dns, 2) and 0x79)).toByte()
        out[3] = (0x80 or (rcode and 0x0F)).toByte()
        put16(out, 4, 1)
        put16(out, 6, answers)
        put16(out, 8, 0)
        put16(out, 10, 0)
        return out
    }

    /** Resposta a um nome bloqueado: 0.0.0.0 ou :: para A e AAAA (modo ZERO), sem dados para os outros tipos, ou NXDOMAIN. */
    fun blocked(dns: ByteArray, qtype: Int, mode: AdBlockMode): ByteArray {
        if (mode == AdBlockMode.NXDOMAIN) return header(dns, 3, 0)
        val size = when (qtype) { TYPE_A -> 4; TYPE_AAAA -> 16; else -> 0 }
        if (size == 0) return header(dns, 0, 0)
        val h = header(dns, 0, 1)
        val out = h.copyOf(h.size + 12 + size)
        var i = h.size
        put16(out, i, 0xC00C); i += 2 // nome: ponteiro para a pergunta
        put16(out, i, qtype); i += 2
        put16(out, i, 1); i += 2 // IN
        out[i] = 0; out[i + 1] = 0; put16(out, i + 2, BLOCK_TTL); i += 4
        put16(out, i, size) // RDATA a zeros
        return out
    }

    /** SERVFAIL, quando o servidor DNS não responde: a app tenta de novo em vez de esperar. */
    fun servfail(dns: ByteArray): ByteArray = header(dns, 2, 0)

    /** Soma em complemento para um de 16 bits (RFC 1071), sem a inversão final. */
    fun sum(b: ByteArray, from: Int, len: Int, start: Long = 0): Long {
        var s = start
        var i = from
        val end = from + len
        while (i + 1 < end) { s += ((b[i].toInt() and 0xFF) shl 8 or (b[i + 1].toInt() and 0xFF)).toLong(); i += 2 }
        if (i < end) s += ((b[i].toInt() and 0xFF) shl 8).toLong()
        return s
    }

    fun fold(s0: Long): Int {
        var s = s0
        while (s ushr 16 != 0L) s = (s and 0xFFFF) + (s ushr 16)
        return (s.toInt().inv()) and 0xFFFF
    }

    /** Pacote de resposta para o túnel: troca origem e destino do pedido e calcula as somas de controlo IP e UDP. */
    fun wrap(q: DnsQuery, payload: ByteArray): ByteArray {
        val udpLen = 8 + payload.size
        val ipLen = if (q.ipVersion == 4) 20 else 40
        val out = ByteArray(ipLen + udpLen)
        if (q.ipVersion == 4) {
            out[0] = 0x45
            put16(out, 2, out.size)
            put16(out, 4, ipId.getAndIncrement() and 0xFFFF)
            put16(out, 6, 0x4000) // não fragmentar
            out[8] = 64
            out[9] = PROTO_UDP.toByte()
            System.arraycopy(q.dst, 0, out, 12, 4)
            System.arraycopy(q.src, 0, out, 16, 4)
            put16(out, 10, fold(sum(out, 0, 20)))
        } else {
            out[0] = 0x60
            put16(out, 4, udpLen)
            out[6] = PROTO_UDP.toByte()
            out[7] = 64
            System.arraycopy(q.dst, 0, out, 8, 16)
            System.arraycopy(q.src, 0, out, 24, 16)
        }
        val u = ipLen
        put16(out, u, q.dstPort)
        put16(out, u + 2, q.srcPort)
        put16(out, u + 4, udpLen)
        System.arraycopy(payload, 0, out, u + 8, payload.size)
        // Pseudo-cabeçalho: endereços, protocolo e comprimento UDP.
        val addrFrom = if (q.ipVersion == 4) 12 else 8
        val addrLen = if (q.ipVersion == 4) 8 else 32
        var s = sum(out, addrFrom, addrLen)
        s += PROTO_UDP + udpLen
        s = sum(out, u, udpLen, s)
        val c = fold(s)
        put16(out, u + 6, if (c == 0) 0xFFFF else c)
        return out
    }
}

/**
 * Conjunto de domínios guardado como hashes FNV-1a de 64 bits ordenados: cerca de 8 bytes por domínio
 * (uma lista de 250 000 domínios ocupa 2 MB), procura binária, sem objectos por domínio.
 * contains(host) também verifica os domínios pai: ads.exemplo.com fica bloqueado se exemplo.com estiver na lista.
 */
class DomainSet private constructor(private val hashes: LongArray) {
    val size: Int get() = hashes.size

    fun containsExact(host: String): Boolean = hashes.isNotEmpty() && java.util.Arrays.binarySearch(hashes, hash(host, 0)) >= 0

    /** O nome ou um dos seus pais está no conjunto. O domínio de topo sozinho (com, ao) nunca conta. */
    fun contains(host: String): Boolean {
        if (hashes.isEmpty() || host.isEmpty()) return false
        var start = 0
        while (true) {
            val dot = host.indexOf('.', start)
            if (dot < 0) return start == 0 && java.util.Arrays.binarySearch(hashes, hash(host, 0)) >= 0
            if (java.util.Arrays.binarySearch(hashes, hash(host, start)) >= 0) return true
            start = dot + 1
        }
    }

    class Builder {
        private var data = LongArray(1024)
        private var n = 0
        fun add(domain: String): Builder {
            val d = DomainSet.clean(domain) ?: return this
            if (n == data.size) data = data.copyOf(data.size * 2)
            data[n++] = hash(d, 0)
            return this
        }
        fun addAll(domains: Iterable<String>): Builder { for (d in domains) add(d); return this }
        /** Uma linha por domínio; ignora linhas vazias e comentários (o que vem depois de #). */
        fun addLines(text: CharSequence): Builder {
            var i = 0
            val len = text.length
            while (i < len) {
                var j = i
                while (j < len && text[j] != '\n') j++
                val line = text.subSequence(i, j).toString().substringBefore('#').trim()
                if (line.isNotEmpty()) add(line)
                i = j + 1
            }
            return this
        }
        fun build(): DomainSet {
            val a = data.copyOf(n)
            a.sort()
            var w = 0
            for (r in a.indices) if (r == 0 || a[r] != a[r - 1]) a[w++] = a[r]
            return DomainSet(a.copyOf(w))
        }
    }

    companion object {
        val EMPTY = DomainSet(LongArray(0))

        /** FNV-1a de 64 bits do sufixo de s a partir de start, com letras ASCII em minúsculas. */
        fun hash(s: String, start: Int): Long {
            var h = -0x340d631b7bdddcdbL // 0xcbf29ce484222325
            for (i in start until s.length) {
                var c = s[i].code
                if (c in 65..90) c += 32
                h = h xor c.toLong()
                h *= 0x100000001b3L
            }
            return h
        }

        /** Domínio normalizado ou null se não parecer um nome válido. */
        fun clean(raw: String): String? {
            var d = raw.trim().lowercase()
            if (d.endsWith('.')) d = d.dropLast(1)
            if (d.startsWith("*.")) d = d.drop(2)
            if (d.isEmpty() || d.length > 253 || d.startsWith('.') || d.contains("..")) return null
            for (c in d) if (!(c in 'a'..'z' || c in '0'..'9' || c == '-' || c == '.' || c == '_')) return null
            return d
        }
    }
}

/** Decide o destino de cada nome: a lista de permitidos ganha sempre à de bloqueio. */
class AdBlockFilter(@Volatile var block: DomainSet = DomainSet.EMPTY, @Volatile var allow: DomainSet = DomainSet.EMPTY) {
    fun blocks(name: String): Boolean = !allow.contains(name) && block.contains(name)
}

/**
 * Trata os pedidos lidos do túnel: responde já aos bloqueados e envia os outros ao servidor DNS por um
 * socket protegido (protect impede que o pedido volte a entrar no túnel). Cada pedido usa um socket próprio,
 * num conjunto pequeno de threads, e a resposta volta ao túnel pela função write.
 */
class DnsRelay(
    private val filter: AdBlockFilter,
    private val upstreams: () -> List<InetAddress>,
    private val protect: (DatagramSocket) -> Boolean,
    private val write: (ByteArray) -> Unit,
    private val events: Listener,
    @Volatile var mode: AdBlockMode = AdBlockMode.ZERO,
    private val port: Int = 53,
    private val timeoutMs: Int = 4000
) {
    interface Listener {
        fun onQuery(name: String, blocked: Boolean)
    }

    private val pending = AtomicInteger(0)
    private val pool: ExecutorService = Executors.newFixedThreadPool(8, ThreadFactory { r ->
        Thread(r, "nothing-dns").apply { isDaemon = true }
    })

    /** Trata um pacote do túnel. Devolve false se não for um pedido DNS (o pacote é ignorado). */
    fun handle(packet: ByteArray, len: Int): Boolean {
        val q = DnsPacket.parse(packet, len) ?: return false
        if (q.dstPort != 53) return false
        val blocked = filter.blocks(q.name)
        events.onQuery(q.name, blocked)
        if (blocked) {
            write(DnsPacket.wrap(q, DnsPacket.blocked(q.dns, q.qtype, mode)))
            return true
        }
        // Protecção contra inundação: com demasiados pedidos à espera, falha logo em vez de acumular threads.
        if (pending.get() > 256) { write(DnsPacket.wrap(q, DnsPacket.servfail(q.dns))); return true }
        pending.incrementAndGet()
        try {
            pool.execute {
                try { write(DnsPacket.wrap(q, forward(q.dns) ?: DnsPacket.servfail(q.dns))) } catch (e: Exception) {} finally { pending.decrementAndGet() }
            }
        } catch (e: Exception) { pending.decrementAndGet() }
        return true
    }

    /** Envia o pedido ao primeiro servidor que responder; tenta o seguinte se um falhar. */
    fun forward(dns: ByteArray): ByteArray? {
        for (server in upstreams().take(3)) {
            var sock: DatagramSocket? = null
            try {
                sock = DatagramSocket()
                if (!protect(sock)) continue
                sock.soTimeout = timeoutMs
                sock.send(DatagramPacket(dns, dns.size, InetSocketAddress(server, port)))
                val buf = ByteArray(4096)
                val resp = DatagramPacket(buf, buf.size)
                while (true) {
                    sock.receive(resp)
                    // Só aceita a resposta com o mesmo identificador do pedido.
                    if (resp.length >= 12 && buf[0] == dns[0] && buf[1] == dns[1]) return buf.copyOf(resp.length)
                }
            } catch (e: SocketTimeoutException) {
            } catch (e: Exception) {
            } finally {
                try { sock?.close() } catch (e: Exception) {}
            }
        }
        return null
    }

    fun shutdown() { pool.shutdownNow() }
}
