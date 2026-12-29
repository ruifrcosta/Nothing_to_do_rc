package expo.modules.ponto.pdfnativo

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * PDF nativo do NOTHING: contas puras (sem Android) para desenhar páginas com o PdfRenderer do Android,
 * testadas na JVM (scripts/kotlin/PdfCheck.kt): tamanho de cada página em píxeis com limite de memória,
 * larguras arredondadas para a cache servir várias ampliações, mosaicos para ampliações grandes e a
 * cache de páginas desenhadas (a menos usada sai primeiro, com limite de bytes).
 */
object PdfMath {
    /** Uma página desenhada nunca passa deste número de píxeis (8 MP, cerca de 32 MB em ARGB). */
    const val MAX_PIXELS = 8_000_000L
    const val BUCKET = 128
    const val TILE = 512

    /** Largura arredondada para cima ao múltiplo de BUCKET (a cache reaproveita a mesma imagem para larguras próximas). */
    fun bucketWidth(w: Int): Int = max(BUCKET, ((w + BUCKET - 1) / BUCKET) * BUCKET).coerceAtMost(8192)

    /**
     * Tamanho em píxeis para desenhar uma página de pw x ph pontos com a largura pedida. Se passar de maxPixels,
     * reduz mantendo a proporção (a imagem fica um pouco ampliada no ecrã; os mosaicos dão o detalhe).
     */
    fun fitSize(pw: Double, ph: Double, targetW: Int, maxPixels: Long = MAX_PIXELS): IntArray {
        if (pw <= 0 || ph <= 0 || targetW <= 0) return intArrayOf(1, 1)
        var w = targetW.toDouble()
        var h = w * ph / pw
        val px = w * h
        if (px > maxPixels) {
            val k = sqrt(maxPixels / px)
            w *= k
            h *= k
        }
        return intArrayOf(max(1, floor(w).toInt()), max(1, floor(h).toInt()))
    }

    /** Escala (píxeis por ponto) de um desenho com largura w para uma página de pw pontos. */
    fun scaleOf(pw: Double, w: Int): Double = if (pw <= 0) 1.0 else w / pw

    data class Tile(val x: Int, val y: Int, val w: Int, val h: Int)

    /**
     * Mosaicos (em píxeis da página à escala dada) que cobrem a parte visível [vx, vy, vw, vh], também em píxeis
     * à mesma escala. Só os que tocam a parte visível; limitados à página.
     */
    fun tiles(pageW: Int, pageH: Int, vx: Int, vy: Int, vw: Int, vh: Int, tile: Int = TILE): List<Tile> {
        if (pageW <= 0 || pageH <= 0 || vw <= 0 || vh <= 0) return emptyList()
        val x0 = max(0, vx) / tile
        val y0 = max(0, vy) / tile
        val x1 = (min(pageW, vx + vw) - 1).coerceAtLeast(0) / tile
        val y1 = (min(pageH, vy + vh) - 1).coerceAtLeast(0) / tile
        if (vx >= pageW || vy >= pageH || vx + vw <= 0 || vy + vh <= 0) return emptyList()
        val out = mutableListOf<Tile>()
        for (ty in y0..y1) for (tx in x0..x1) {
            val x = tx * tile
            val y = ty * tile
            out.add(Tile(x, y, min(tile, pageW - x), min(tile, pageH - y)))
        }
        return out
    }

    /** Páginas a manter desenhadas à volta das visíveis (first..last), com margem, dentro de 1..total. */
    fun window(first: Int, last: Int, total: Int, margin: Int = 2): IntRange {
        if (total <= 0) return IntRange.EMPTY
        val a = (min(first, last) - margin).coerceIn(1, total)
        val b = (max(first, last) + margin).coerceIn(1, total)
        return a..b
    }

    /** Bytes de um mapa de bits ARGB de w x h. */
    fun bytesOf(w: Int, h: Int): Long = w.toLong() * h.toLong() * 4L

    /** Pontos para milímetros (para mostrar o tamanho da folha). */
    fun mm(points: Double): Int = (points / 72.0 * 25.4).roundToInt()

    /** Tamanho de folha conhecido (A4, A5, Carta), com tolerância de 2 mm, ou null. */
    fun paperName(pw: Double, ph: Double): String? {
        val a = min(mm(pw), mm(ph))
        val b = max(mm(pw), mm(ph))
        val known = listOf("A3" to (297 to 420), "A4" to (210 to 297), "A5" to (148 to 210), "Carta" to (216 to 279), "Ofício" to (216 to 356))
        return known.firstOrNull { (_, s) -> kotlin.math.abs(s.first - a) <= 2 && kotlin.math.abs(s.second - b) <= 2 }?.first
    }

    fun ceilDiv(a: Int, b: Int): Int = ceil(a.toDouble() / b).toInt()
}

/**
 * Cache das páginas desenhadas (ficheiros de imagem na cache da app), com limite de bytes: ao juntar uma página,
 * saem as menos usadas e a função devolve as chaves que saíram, para apagar os ficheiros.
 */
class PageCache(private val maxBytes: Long, private val maxEntries: Int = 64) {
    private val map = LinkedHashMap<String, Long>(16, 0.75f, true)
    private var total = 0L

    @Synchronized fun get(key: String): Boolean = map[key] != null

    @Synchronized fun put(key: String, bytes: Long): List<String> {
        map.remove(key)?.let { total -= it }
        map[key] = bytes
        total += bytes
        val out = mutableListOf<String>()
        val it = map.entries.iterator()
        while ((total > maxBytes || map.size > maxEntries) && it.hasNext()) {
            val e = it.next()
            if (e.key == key) continue
            total -= e.value
            out.add(e.key)
            it.remove()
        }
        return out
    }

    @Synchronized fun remove(key: String) { map.remove(key)?.let { total -= it } }

    /** Tira todas as entradas que começam pelo prefixo (por exemplo, um documento fechado). */
    @Synchronized fun removePrefix(prefix: String): List<String> {
        val gone = map.keys.filter { it.startsWith(prefix) }
        gone.forEach { k -> map.remove(k)?.let { total -= it } }
        return gone
    }

    @Synchronized fun bytes(): Long = total
    @Synchronized fun size(): Int = map.size
    @Synchronized fun keys(): List<String> = map.keys.toList()

    companion object {
        fun key(doc: String, page: Int, width: Int) = "$doc/p${page}_w$width"
        fun tileKey(doc: String, page: Int, scaleMilli: Int, x: Int, y: Int) = "$doc/t${page}_s${scaleMilli}_${x}_$y"
    }
}
