package expo.modules.ponto

/**
 * Lê o relatório de erro nativo do Android 12 ou superior (tombstone em protobuf) sem bibliotecas extra
 * e devolve só o que interessa para corrigir: o sinal, o endereço da falha, a causa, a mensagem de abortar
 * e a pilha da thread que falhou (função e biblioteca de cada passo).
 * Campos segundo system/core/debuggerd/proto/tombstone.proto do AOSP.
 */
object Tombstone {
    private class Reader(val b: ByteArray, var p: Int = 0, val end: Int = b.size) {
        fun more() = p < end
        fun varint(): Long {
            var shift = 0; var r = 0L
            while (p < end) {
                val c = b[p++].toInt() and 0xFF
                r = r or ((c and 0x7F).toLong() shl shift)
                if (c and 0x80 == 0) return r
                shift += 7
                if (shift > 63) break
            }
            return r
        }
        fun bytes(): Reader { val n = varint().toInt(); val s = p; p = minOf(end, p + n); return Reader(b, s, p) }
        fun string(): String { val n = varint().toInt(); val s = p; p = minOf(end, p + n); return String(b, s, p - s, Charsets.UTF_8) }
        fun skip(wire: Int) {
            when (wire) {
                0 -> varint()
                1 -> p += 8
                2 -> { val n = varint().toInt(); p += n }
                5 -> p += 4
                else -> p = end
            }
        }
    }

    private class Frame(var fn: String = "", var off: Long = 0, var file: String = "", var relPc: Long = 0)
    private class Th(var id: Int = 0, var name: String = "", val frames: MutableList<Frame> = mutableListOf())

    fun summary(bytes: ByteArray, max: Int = 6000): String? = try {
        val r = Reader(bytes)
        var tid = 0
        var sig = ""; var sigCode = ""; var fault: Long? = null
        var abort = ""
        val causes = mutableListOf<String>()
        val threads = mutableListOf<Th>()
        while (r.more()) {
            val key = r.varint(); val field = (key ushr 3).toInt(); val wire = (key and 7).toInt()
            when {
                field == 6 && wire == 0 -> tid = r.varint().toInt()
                field == 10 && wire == 2 -> {
                    val s = r.bytes(); var hasFault = false; var addr = 0L
                    while (s.more()) {
                        val k = s.varint(); val f = (k ushr 3).toInt(); val w = (k and 7).toInt()
                        when {
                            f == 2 && w == 2 -> sig = s.string()
                            f == 4 && w == 2 -> sigCode = s.string()
                            f == 8 && w == 0 -> hasFault = s.varint() != 0L
                            f == 9 && w == 0 -> addr = s.varint()
                            else -> s.skip(w)
                        }
                    }
                    if (hasFault) fault = addr
                }
                field == 14 && wire == 2 -> abort = r.string()
                field == 15 && wire == 2 -> {
                    val c = r.bytes()
                    while (c.more()) {
                        val k = c.varint(); val f = (k ushr 3).toInt(); val w = (k and 7).toInt()
                        if (f == 1 && w == 2) causes.add(c.string()) else c.skip(w)
                    }
                }
                field == 16 && wire == 2 -> {
                    val entry = r.bytes()
                    while (entry.more()) {
                        val k = entry.varint(); val f = (k ushr 3).toInt(); val w = (k and 7).toInt()
                        if (f == 2 && w == 2) threads.add(thread(entry.bytes())) else entry.skip(w)
                    }
                }
                else -> r.skip(wire)
            }
        }
        val crashed = threads.firstOrNull { it.id == tid } ?: threads.firstOrNull()
        val out = StringBuilder()
        out.append(sig.ifEmpty { "Sinal desconhecido" })
        if (sigCode.isNotEmpty()) out.append(" (").append(sigCode).append(')')
        fault?.let { out.append(" endereço 0x").append(java.lang.Long.toHexString(it)) }
        out.append('\n')
        causes.take(3).forEach { out.append("Causa: ").append(it.take(300)).append('\n') }
        if (abort.isNotEmpty()) out.append("Abortar: ").append(abort.take(600)).append('\n')
        if (crashed != null) {
            out.append("Thread ").append(crashed.name.ifEmpty { "?" }).append(" (").append(crashed.id).append(")\n")
            crashed.frames.take(48).forEachIndexed { i, fr ->
                val lib = fr.file.substringAfterLast('/').substringAfterLast('!')
                val fn = if (fr.fn.isNotEmpty()) "${fr.fn.take(160)}+${fr.off}" else "pc 0x${java.lang.Long.toHexString(fr.relPc)}"
                out.append('#').append(i.toString().padStart(2, '0')).append(' ').append(fn).append(" (").append(lib).append(")\n")
                if (out.length > max) return@forEachIndexed
            }
        }
        val names = threads.filter { it !== crashed }.map { it.name }.filter { it.isNotEmpty() }.distinct().take(40)
        if (names.isNotEmpty()) out.append("Outras threads: ").append(names.joinToString(", ")).append('\n')
        out.toString().take(max)
    } catch (e: Throwable) { null }

    private fun thread(t: Reader): Th {
        val th = Th()
        while (t.more()) {
            val k = t.varint(); val f = (k ushr 3).toInt(); val w = (k and 7).toInt()
            when {
                f == 1 && w == 0 -> th.id = t.varint().toInt()
                f == 2 && w == 2 -> th.name = t.string()
                f == 4 && w == 2 -> {
                    val fr = Frame(); val s = t.bytes()
                    while (s.more()) {
                        val k2 = s.varint(); val f2 = (k2 ushr 3).toInt(); val w2 = (k2 and 7).toInt()
                        when {
                            f2 == 1 && w2 == 0 -> fr.relPc = s.varint()
                            f2 == 4 && w2 == 2 -> fr.fn = s.string()
                            f2 == 5 && w2 == 0 -> fr.off = s.varint()
                            f2 == 6 && w2 == 2 -> fr.file = s.string()
                            else -> s.skip(w2)
                        }
                    }
                    th.frames.add(fr)
                }
                else -> t.skip(w)
            }
        }
        return th
    }
}
