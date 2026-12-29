package expo.modules.ponto.keyboard

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sqrt

/**
 * Escrita por deslize: o dedo passa pelas letras sem levantar e o teclado procura a palavra.
 *
 * Coordenadas: tudo é feito num espaço normalizado em que uma tecla tem largura 1 e uma fila tem altura
 * GlideLayout.Y_SCALE. KeyGrid.canonX e KeyGrid.canonY passam um toque do ecrã para este espaço, por isso a
 * descodificação não depende da largura do ecrã, da altura das teclas nem do modo de uma mão.
 *
 * Teclas: a a z e ç (27). As vogais com acento contam como a vogal da tecla (ã é a, é é e); o ç tem tecla
 * própria em português e conta como c em inglês. Hífens e apóstrofos não são teclas (fim-de-semana desliza-se
 * como fimdesemana). Letras repetidas seguidas contam uma vez (isso desliza-se como iso).
 */
object GlideKeys {
    const val COUNT = 27
    const val CEDILLA = 26
    private const val SKIP = -2
    private const val INVALID = -1

    /** Índice da tecla de um carácter, SKIP para hífen e apóstrofo, INVALID para o resto. */
    fun of(c: Char): Int {
        val l = c.lowercaseChar()
        if (l == 'ç') return CEDILLA
        if (l == '-' || l == '\'' || l == '’') return SKIP
        val f = Fold.char(l)
        return if (f in 'a'..'z') f - 'a' else INVALID
    }

    /**
     * Sequência de teclas da palavra, sem repetições seguidas, em 'out'. Devolve o tamanho, ou -1 se a palavra
     * tiver caracteres que não são letras do teclado.
     */
    fun sequence(word: CharSequence, out: ByteArray): Int {
        var n = 0
        var last = -1
        for (c in word) {
            val k = of(c)
            if (k == SKIP) continue
            if (k == INVALID) return -1
            if (k == last) continue
            if (n >= out.size) return -1
            out[n++] = k.toByte()
            last = k
        }
        return n
    }

    fun first(word: CharSequence): Int { for (c in word) { val k = of(c); if (k >= 0) return k; if (k == INVALID) return -1 }; return -1 }
    fun last(word: CharSequence): Int { for (i in word.indices.reversed()) { val k = of(word[i]); if (k >= 0) return k; if (k == INVALID) return -1 }; return -1 }
}

/** Centros das teclas de letras no espaço normalizado, tirados da disposição (sem depender do ecrã). */
class GlideLayout(layout: LayoutDef) {
    val x = FloatArray(GlideKeys.COUNT)
    val y = FloatArray(GlideKeys.COUNT)
    val present = BooleanArray(GlideKeys.COUNT)
    /** Teclas de letras presentes, para procurar as mais próximas de um ponto. */
    val keys: IntArray

    init {
        val maxUnits = layout.rows.maxOf { r -> r.keys.sumOf { it.width.toDouble() }.toFloat() }
        val g = KeyGrid(layout, maxUnits, 1f, 0f, 0f, 0f, 0f)
        for (p in g.keys) {
            if (p.def.code != KeyCode.CHAR || p.def.text.length != 1) continue
            val k = GlideKeys.of(p.def.text[0])
            if (k < 0 || present[k]) continue
            present[k] = true
            x[k] = p.centerX; y[k] = p.centerY * Y_SCALE
        }
        // Sem tecla própria (inglês): o ç fica no c.
        val c = 'c' - 'a'
        if (!present[GlideKeys.CEDILLA] && present[c]) { x[GlideKeys.CEDILLA] = x[c]; y[GlideKeys.CEDILLA] = y[c] }
        keys = (0 until GlideKeys.COUNT).filter { present[it] }.toIntArray()
    }

    /** Há letras suficientes para deslizar (disposição de letras). */
    val usable: Boolean get() = keys.size >= 20

    companion object {
        /** Uma fila é mais alta do que uma tecla é larga; o espaço normalizado mantém essa proporção. */
        const val Y_SCALE = 1.25f
    }
}

/**
 * Traço do dedo no espaço normalizado, com memória fixa: não cria objectos enquanto o dedo se move.
 * Pontos muito juntos são ignorados; se a memória enche, fica um ponto em cada dois.
 */
class GlidePath(capacity: Int = 512) {
    val x = FloatArray(capacity)
    val y = FloatArray(capacity)
    var count = 0
        private set
    /**
     * Comprimento percorrido, em larguras de tecla, medido entre pontos afastados pelo menos ANCHOR,
     * para o tremor do dedo não o aumentar.
     */
    var length = 0f
        private set
    private var anchorX = 0f
    private var anchorY = 0f

    fun reset() { count = 0; length = 0f }

    /** Acrescenta um ponto em coordenadas normalizadas (x em teclas, y em filas). */
    fun add(cx: Float, cyRows: Float) {
        val cy = cyRows * GlideLayout.Y_SCALE
        if (count > 0) {
            val dx = cx - x[count - 1]; val dy = cy - y[count - 1]
            if (dx * dx + dy * dy < MIN_STEP * MIN_STEP) return
            val ax = cx - anchorX; val ay = cy - anchorY
            val a = sqrt(ax * ax + ay * ay)
            if (a >= ANCHOR) { length += a; anchorX = cx; anchorY = cy }
        } else { anchorX = cx; anchorY = cy }
        if (count == x.size) {
            var j = 0
            for (i in 0 until count step 2) { x[j] = x[i]; y[j] = y[i]; j++ }
            count = j
        }
        x[count] = cx; y[count] = cy; count++
    }

    fun copyFrom(o: GlidePath) {
        count = minOf(o.count, x.size)
        System.arraycopy(o.x, 0, x, 0, count); System.arraycopy(o.y, 0, y, 0, count)
        length = o.length; anchorX = o.anchorX; anchorY = o.anchorY
    }

    /** Comprimento com o último bocado, entre o último ponto de medida e o fim do traço. */
    fun totalLength(): Float {
        if (count == 0) return 0f
        val dx = x[count - 1] - anchorX; val dy = y[count - 1] - anchorY
        return length + sqrt(dx * dx + dy * dy)
    }

    companion object {
        const val MIN_STEP = 0.04f
        const val ANCHOR = 0.3f
    }
}

/**
 * Índice das palavras da lista para o deslize: sequência de teclas de cada palavra (um byte por tecla)
 * e grupos por primeira e última tecla, para só comparar o traço com as palavras que começam e acabam
 * perto do início e do fim do dedo.
 */
class GlideIndex private constructor(
    /** Lista de onde o índice foi feito: o descodificador usa sempre as duas juntas. */
    val dict: WordList,
    private val seq: ByteArray,
    private val seqStart: IntArray,
    /** Grupo (primeira * 27 + última) para a lista de ordens de frequência. */
    private val bucketStart: IntArray,
    private val bucketRanks: IntArray,
    private val rankToEntry: IntArray,
) {
    val size: Int get() = seqStart.size - 1

    fun bucketFrom(first: Int, last: Int): Int = bucketStart[first * GlideKeys.COUNT + last]
    fun bucketTo(first: Int, last: Int): Int = bucketStart[first * GlideKeys.COUNT + last + 1]
    fun rankAt(i: Int): Int = bucketRanks[i]

    /** Sequência de teclas da palavra de ordem 'rank' em 'out'; devolve o tamanho (0 se a palavra não desliza). */
    fun sequenceOf(rank: Int, out: ByteArray): Int {
        val e = rankToEntry[rank]
        if (e < 0) return 0
        val s = seqStart[e]; val n = seqStart[e + 1] - s
        System.arraycopy(seq, s, out, 0, n)
        return n
    }

    companion object {
        private const val MAX = 40

        fun build(dict: WordList): GlideIndex {
            val n = dict.size
            val tmp = ByteArray(MAX)
            val lens = IntArray(n)
            val buckets = IntArray(n) { -1 }
            val counts = IntArray(GlideKeys.COUNT * GlideKeys.COUNT + 1)
            var total = 0
            var entries = 0
            for (r in 0 until n) {
                val len = GlideKeys.sequence(dict.word(r), tmp)
                if (len < 2) continue
                lens[r] = len; total += len; entries++
                val b = tmp[0] * GlideKeys.COUNT + tmp[len - 1]
                buckets[r] = b; counts[b]++
            }
            val bucketStart = IntArray(GlideKeys.COUNT * GlideKeys.COUNT + 1)
            for (b in 0 until GlideKeys.COUNT * GlideKeys.COUNT) bucketStart[b + 1] = bucketStart[b] + counts[b]
            val fill = bucketStart.copyOf()
            val bucketRanks = IntArray(entries)
            val seq = ByteArray(total)
            val seqStart = IntArray(entries + 1)
            val rankToEntry = IntArray(n) { -1 }
            var e = 0; var pos = 0
            for (r in 0 until n) {
                if (buckets[r] < 0) continue
                val len = GlideKeys.sequence(dict.word(r), tmp)
                System.arraycopy(tmp, 0, seq, pos, len)
                seqStart[e] = pos; rankToEntry[r] = e
                pos += len; e++
                bucketRanks[fill[buckets[r]]++] = r
            }
            seqStart[entries] = pos
            return GlideIndex(dict, seq, seqStart, bucketStart, bucketRanks, rankToEntry)
        }
    }
}

/** Palavra proposta pelo deslize e a sua pontuação (maior é melhor). */
class GlideCandidate(val word: String, val score: Double)

/**
 * Descodificador do deslize. Compara o traço com o caminho esperado de cada palavra candidata:
 * 1. reamostra o traço em N pontos à mesma distância;
 * 2. escolhe as teclas perto do início e do fim e só olha para as palavras desses grupos (GlideIndex);
 * 3. corta as palavras cujo caminho é muito mais curto ou mais comprido do que o traço;
 * 4. primeira passagem: distância média ponto a ponto entre o traço e o caminho da palavra (barata);
 * 5. segunda passagem, só para as melhores: alinhamento elástico (DTW com banda), que aceita velocidades
 *    diferentes ao longo do traço, e verificação de que o dedo passou perto de cada letra, pela ordem;
 * 6. junta a semelhança com a frequência da palavra e a palavra anterior (SuggestionEngine).
 * Usa só memória reservada à partida, salvo as listas do resultado. Não é para várias linhas ao mesmo tempo.
 */
class GlideDecoder(private val engine: SuggestionEngine) {
    private val inX = FloatArray(N); private val inY = FloatArray(N)
    private val tX = FloatArray(N); private val tY = FloatArray(N)
    private val vx = FloatArray(MAX_SEQ); private val vy = FloatArray(MAX_SEQ)
    private val seq = ByteArray(MAX_SEQ)
    private val row0 = FloatArray(N + 1); private val row1 = FloatArray(N + 1)
    private val startKeys = IntArray(4); private val endKeys = IntArray(4)
    private val keyDist = FloatArray(GlideKeys.COUNT)
    // Melhores da primeira passagem: ordem de frequência (ou -1 - índice nas palavras aprendidas) e pontuação.
    private val topId = IntArray(TOP); private val topScore = DoubleArray(TOP)
    private var topCount = 0
    private var userWords: List<Pair<String, Int>> = emptyList()

    /** Tempo da última descodificação, em microssegundos (para as verificações e para afinar). */
    var lastMicros = 0L
        private set
    /** Palavras comparadas na última descodificação (depois do corte por grupos). */
    var lastCompared = 0
        private set

    /**
     * Palavras para o traço 'path' com a disposição 'layout', da melhor para a pior. 'prev' é a palavra anterior
     * no texto, para dar vantagem às sequências habituais. Devolve uma lista vazia se o traço for curto demais.
     */
    fun decode(path: GlidePath, layout: GlideLayout, prev: String?, limit: Int = 5): List<GlideCandidate> {
        val t0 = System.nanoTime()
        lastCompared = 0
        if (path.count < 2 || path.totalLength() < MIN_LENGTH || !layout.usable) return emptyList()
        resample(path.x, path.y, path.count, inX, inY, N)
        val pathLen = path.totalLength()
        val ns = nearestKeys(layout, path.x[0], path.y[0], startKeys)
        val ne = nearestKeys(layout, path.x[path.count - 1], path.y[path.count - 1], endKeys)
        topCount = 0
        val index = engine.glideIndex
        val dict = index?.dict
        if (index != null) {
            for (a in 0 until ns) for (b in 0 until ne) {
                val from = index.bucketFrom(startKeys[a], endKeys[b]); val to = index.bucketTo(startKeys[a], endKeys[b])
                for (i in from until to) {
                    val rank = index.rankAt(i)
                    val n = index.sequenceOf(rank, seq)
                    firstPass(rank, n, layout, pathLen, engine.prior(rank))
                }
            }
        }
        // Palavras aprendidas com a pessoa (nomes, palavras novas).
        userWords = engine.user.knownWords()
        for ((ui, pair) in userWords.withIndex()) {
            val w = pair.first
            val f = GlideKeys.first(w); val l = GlideKeys.last(w)
            if (f < 0 || l < 0 || !inList(startKeys, ns, f) || !inList(endKeys, ne, l)) continue
            if (dict != null && dict.contains(w)) continue
            val n = GlideKeys.sequence(w, seq)
            if (n < 2) continue
            firstPass(-1 - ui, n, layout, pathLen, engine.userPrior(pair.second))
        }
        // Segunda passagem.
        val out = ArrayList<GlideCandidate>(topCount)
        for (j in 0 until topCount) {
            val id = topId[j]
            val word: String
            val n: Int
            val prior: Double
            if (id >= 0) {
                word = dict!!.word(id); n = index!!.sequenceOf(id, seq); prior = engine.prior(id)
            } else {
                val p = userWords[-1 - id]
                word = engine.user.shape(p.first.lowercase()); n = GlideKeys.sequence(p.first, seq); prior = engine.userPrior(p.second)
            }
            template(n, layout)
            val d = dtw()
            val miss = keyMiss(n)
            val spatial = -(d * d) / (2.0 * SIGMA * SIGMA) - MISS_WEIGHT * miss
            val score = spatial + PRIOR_WEIGHT * prior + CONTEXT_WEIGHT * engine.contextBonus(prev, word)
            out += GlideCandidate(word, score)
        }
        out.sortByDescending { it.score }
        val result = ArrayList<GlideCandidate>(limit)
        for (c in out) {
            if (result.size >= limit) break
            if (result.none { it.word.equals(c.word, ignoreCase = true) }) result += c
        }
        lastMicros = (System.nanoTime() - t0) / 1000
        return result
    }

    /** Medidas de uma palavra contra o traço (distância ponto a ponto, DTW, falhas nas letras), para afinar. */
    fun measure(path: GlidePath, layout: GlideLayout, word: String): DoubleArray {
        resample(path.x, path.y, path.count, inX, inY, N)
        val n = GlideKeys.sequence(word, seq)
        template(n, layout)
        var sum = 0f
        for (k in 0 until N) { val dx = inX[k] - tX[k]; val dy = inY[k] - tY[k]; sum += sqrt(dx * dx + dy * dy) }
        return doubleArrayOf((sum / N).toDouble(), dtw(), keyMiss(n), templateLength(n, layout).toDouble(), path.totalLength().toDouble())
    }

    private fun inList(a: IntArray, n: Int, k: Int): Boolean { for (i in 0 until n) if (a[i] == k) return true; return false }

    /** Teclas mais próximas do ponto (até 4, dentro de NEAR), em 'out'; devolve quantas. */
    private fun nearestKeys(layout: GlideLayout, px: Float, py: Float, out: IntArray): Int {
        var n = 0
        for (k in layout.keys) {
            val dx = layout.x[k] - px; val dy = layout.y[k] - py
            val d = sqrt(dx * dx + dy * dy)
            keyDist[k] = d
            if (d > NEAR) continue
            // Inserção ordenada.
            var i = minOf(n, out.size - 1)
            if (n == out.size && d >= keyDist[out[out.size - 1]]) continue
            while (i > 0 && keyDist[out[i - 1]] > d) { out[i] = out[i - 1]; i-- }
            out[i] = k
            if (n < out.size) n++
        }
        if (n == 0) {
            // Fora das teclas: a mais próxima.
            var best = layout.keys[0]
            for (k in layout.keys) if (keyDist[k] < keyDist[best]) best = k
            out[0] = best; n = 1
        }
        return n
    }

    /** Caminho da palavra (centros das teclas) em vx, vy e reamostrado em tX, tY. Devolve o comprimento. */
    private fun template(n: Int, layout: GlideLayout): Float {
        for (i in 0 until n) { val k = seq[i].toInt(); vx[i] = layout.x[k]; vy[i] = layout.y[k] }
        return resample(vx, vy, n, tX, tY, N)
    }

    private fun templateLength(n: Int, layout: GlideLayout): Float {
        var len = 0f
        for (i in 1 until n) {
            val a = seq[i - 1].toInt(); val b = seq[i].toInt()
            val dx = layout.x[a] - layout.x[b]; val dy = layout.y[a] - layout.y[b]
            len += sqrt(dx * dx + dy * dy)
        }
        return len
    }

    private fun firstPass(id: Int, n: Int, layout: GlideLayout, pathLen: Float, prior: Double) {
        if (n < 2) return
        val tl = templateLength(n, layout)
        if (tl > pathLen * 1.45f + 1.2f || tl < pathLen * 0.6f - 1.2f) return
        lastCompared++
        template(n, layout)
        var sum = 0f
        for (k in 0 until N) { val dx = inX[k] - tX[k]; val dy = inY[k] - tY[k]; sum += sqrt(dx * dx + dy * dy) }
        val d = sum / N
        val score = -(d * d) / (2.0 * SIGMA1 * SIGMA1) + PRIOR_WEIGHT * prior
        if (topCount == TOP && score <= topScore[TOP - 1]) return
        var i = if (topCount < TOP) topCount++ else TOP - 1
        while (i > 0 && topScore[i - 1] < score) { topScore[i] = topScore[i - 1]; topId[i] = topId[i - 1]; i-- }
        topScore[i] = score; topId[i] = id
    }

    /** Distância média do alinhamento elástico entre o traço (inX, inY) e o caminho (tX, tY), com banda. */
    private fun dtw(): Double {
        val inf = Float.MAX_VALUE / 4
        var prev = row0; var cur = row1
        java.util.Arrays.fill(prev, inf)
        prev[0] = 0f
        for (i in 1..N) {
            java.util.Arrays.fill(cur, inf)
            val lo = maxOf(1, i - BAND); val hi = minOf(N, i + BAND)
            val ax = inX[i - 1]; val ay = inY[i - 1]
            for (j in lo..hi) {
                val dx = ax - tX[j - 1]; val dy = ay - tY[j - 1]
                val c = sqrt(dx * dx + dy * dy)
                var m = prev[j - 1]
                if (prev[j] < m) m = prev[j]
                if (cur[j - 1] < m) m = cur[j - 1]
                cur[j] = c + m
            }
            val t = prev; prev = cur; cur = t
        }
        return (prev[N] / N).toDouble()
    }

    /**
     * Quanto o dedo falhou as letras da palavra, pela ordem: cada letra é ligada a um ponto do traço, sem voltar
     * atrás, de forma a somar o mínimo (programação dinâmica com mínimo acumulado). Por letra conta o quadrado
     * do que a distância passa da tolerância.
     */
    private fun keyMiss(n: Int): Double {
        var prev = row0; var cur = row1
        for (j in 0 until n) {
            val kx = vx[j]; val ky = vy[j]
            var best = Float.MAX_VALUE
            for (k in 0 until N) {
                if (j > 0 && prev[k] < best) best = prev[k]
                val dx = inX[k] - kx; val dy = inY[k] - ky
                val over = sqrt(dx * dx + dy * dy) - TOLERANCE
                val c = if (over > 0) over * over else 0f
                cur[k] = c + (if (j == 0) 0f else best)
            }
            val t = prev; prev = cur; cur = t
        }
        var m = Float.MAX_VALUE
        for (k in 0 until N) if (prev[k] < m) m = prev[k]
        return m.toDouble()
    }

    companion object {
        const val N = 48
        private const val MAX_SEQ = 40
        private const val TOP = 40
        private const val BAND = 9
        private const val NEAR = 1.35f
        private const val MIN_LENGTH = 0.9f
        private const val SIGMA1 = 0.30
        private const val SIGMA = 0.22
        private const val TOLERANCE = 0.5f
        private const val MISS_WEIGHT = 1.5
        private const val PRIOR_WEIGHT = 0.6
        private const val CONTEXT_WEIGHT = 1.0

        /**
         * Reamostra a linha (xs, ys) com m vértices em n pontos à mesma distância uns dos outros, em (ox, oy).
         * Devolve o comprimento da linha. Com comprimento nulo repete o primeiro ponto.
         */
        fun resample(xs: FloatArray, ys: FloatArray, m: Int, ox: FloatArray, oy: FloatArray, n: Int): Float {
            var total = 0f
            for (i in 1 until m) { val dx = xs[i] - xs[i - 1]; val dy = ys[i] - ys[i - 1]; total += sqrt(dx * dx + dy * dy) }
            if (total <= 1e-6f || m < 2) { for (k in 0 until n) { ox[k] = xs[0]; oy[k] = ys[0] }; return total }
            val step = total / (n - 1)
            var seg = 1
            var segStart = 0f
            var segLen = run { val dx = xs[1] - xs[0]; val dy = ys[1] - ys[0]; sqrt(dx * dx + dy * dy) }
            for (k in 0 until n) {
                val target = if (k == n - 1) total else step * k
                while (seg < m - 1 && segStart + segLen < target) {
                    segStart += segLen; seg++
                    val dx = xs[seg] - xs[seg - 1]; val dy = ys[seg] - ys[seg - 1]
                    segLen = sqrt(dx * dx + dy * dy)
                }
                val t = if (segLen <= 1e-6f) 0f else ((target - segStart) / segLen).coerceIn(0f, 1f)
                ox[k] = xs[seg - 1] + (xs[seg] - xs[seg - 1]) * t
                oy[k] = ys[seg - 1] + (ys[seg] - ys[seg - 1]) * t
            }
            return total
        }

        /** Confiança relativa da primeira proposta sobre a segunda (0 a 1), para decidir se se mostra a alternativa. */
        fun confidence(c: List<GlideCandidate>): Double = when {
            c.isEmpty() -> 0.0
            c.size == 1 -> 1.0
            else -> 1.0 - exp(-abs(c[0].score - c[1].score))
        }
    }
}
