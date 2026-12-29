package expo.modules.ponto.keyboard

/** Letras sem acentos e em minúsculas, para comparar "nao" com "não" ou "accao" com "acção". */
object Fold {
    private const val FROM = "áàâãäåçéèêëíìîïóòôõöúùûüñýÿšžćčłń"
    private const val TO = "aaaaaaceeeeiiiiooooouuuunyyszccln"

    fun char(c: Char): Char {
        val l = c.lowercaseChar()
        val i = FROM.indexOf(l)
        return if (i >= 0) TO[i] else l
    }

    fun word(s: CharSequence): String {
        val sb = StringBuilder(s.length)
        for (c in s) sb.append(char(c))
        return sb.toString()
    }
}

/**
 * Palavras guardadas numa só tabela de caracteres, sem um objecto por palavra: cerca de 1 MB para 42 mil palavras.
 * get(i) cria a String só quando é preciso mostrar a palavra.
 */
class Packed(words: List<String>) {
    private val chars: CharArray
    private val start: IntArray
    val size: Int = words.size

    init {
        start = IntArray(words.size + 1)
        var total = 0
        for ((i, w) in words.withIndex()) { start[i] = total; total += w.length }
        start[words.size] = total
        chars = CharArray(total)
        for ((i, w) in words.withIndex()) w.toCharArray(chars, start[i])
    }

    fun length(i: Int): Int = start[i + 1] - start[i]
    fun get(i: Int): String = String(chars, start[i], length(i))

    /** Compara a palavra i com q (ordem de caracteres). */
    fun compare(i: Int, q: CharSequence): Int {
        val s = start[i]; val n = length(i); val m = q.length
        val lim = if (n < m) n else m
        for (k in 0 until lim) {
            val d = chars[s + k] - q[k]
            if (d != 0) return d
        }
        return n - m
    }

    fun startsWith(i: Int, prefix: CharSequence): Boolean {
        if (length(i) < prefix.length) return false
        val s = start[i]
        for (k in prefix.indices) if (chars[s + k] != prefix[k]) return false
        return true
    }

    fun equalsAt(i: Int, q: CharSequence): Boolean = length(i) == q.length && startsWith(i, q)
}

/**
 * Lista de palavras do teclado. A posição de cada palavra na lista é a sua ordem de frequência (0 é a mais usada).
 * Procura exacta, sem acentos e por prefixo com pesquisa binária numa ordem alfabética das formas sem acentos.
 */
class WordList private constructor(
    private val byRank: Packed,
    private val folded: Packed,
    private val foldedRank: IntArray,
    val next: Map<String, List<String>>,
) {
    val size: Int get() = byRank.size

    fun word(rank: Int): String = byRank.get(rank)

    /** Primeira posição na ordem alfabética em que a forma sem acentos é >= q. */
    private fun lowerBound(q: CharSequence): Int {
        var lo = 0; var hi = folded.size
        while (lo < hi) {
            val mid = (lo + hi) ushr 1
            if (folded.compare(mid, q) < 0) lo = mid + 1 else hi = mid
        }
        return lo
    }

    /** Ordens de frequência das palavras cuja forma sem acentos é igual a foldedWord (por exemplo "esta" e "está"). */
    fun variants(foldedWord: String, out: MutableList<Int>) {
        var i = lowerBound(foldedWord)
        while (i < folded.size && folded.equalsAt(i, foldedWord)) { out += foldedRank[i]; i++ }
    }

    fun hasFolded(foldedWord: String): Boolean {
        val i = lowerBound(foldedWord)
        return i < folded.size && folded.equalsAt(i, foldedWord)
    }

    /** Ordem de frequência da palavra exacta (sem distinguir maiúsculas), ou -1. */
    fun rankOf(word: String): Int {
        val lower = word.lowercase()
        val f = Fold.word(lower)
        var i = lowerBound(f)
        while (i < folded.size && folded.equalsAt(i, f)) {
            val r = foldedRank[i]
            if (byRank.equalsAt(r, lower)) return r
            i++
        }
        return -1
    }

    fun contains(word: String): Boolean = rankOf(word) >= 0

    /**
     * As 'limit' palavras mais frequentes que começam por foldedPrefix (sem acentos).
     * Percorre no máximo 'scan' entradas para os prefixos curtos não custarem tempo.
     */
    fun completions(foldedPrefix: String, limit: Int, out: MutableList<Int>, scan: Int = 6000) {
        if (foldedPrefix.isEmpty()) return
        var i = lowerBound(foldedPrefix)
        val best = IntArray(limit) { Int.MAX_VALUE }
        var seen = 0
        while (i < folded.size && seen < scan && folded.startsWith(i, foldedPrefix)) {
            val r = foldedRank[i]
            if (r < best[limit - 1]) {
                var k = limit - 1
                while (k > 0 && best[k - 1] > r) { best[k] = best[k - 1]; k-- }
                best[k] = r
            }
            i++; seen++
        }
        for (r in best) if (r != Int.MAX_VALUE) out += r
    }

    companion object {
        /** Lê o formato de scripts/teclado-palavras.py: # comentário, = palavras seguintes, uma palavra por linha. */
        fun parse(lines: Sequence<String>): WordList {
            val words = ArrayList<String>(45000)
            val seen = HashSet<String>(60000)
            val next = HashMap<String, List<String>>()
            for (raw in lines) {
                val line = raw.trim()
                if (line.isEmpty() || line[0] == '#') continue
                if (line[0] == '=') {
                    val parts = line.substring(1).split(' ').filter { it.isNotEmpty() }
                    if (parts.size >= 2) {
                        val key = parts[0].lowercase()
                        next[key] = (next[key] ?: emptyList()) + parts.drop(1).filter { n -> n !in (next[key] ?: emptyList()) }
                    }
                    continue
                }
                val w = line.lowercase()
                if (seen.add(w)) words += w
            }
            return of(words, next)
        }

        fun of(words: List<String>, next: Map<String, List<String>> = emptyMap()): WordList {
            val foldedWords = words.map { Fold.word(it) }
            val order = words.indices.sortedWith(Comparator { a, b ->
                val c = foldedWords[a].compareTo(foldedWords[b])
                if (c != 0) c else a - b
            })
            val folded = Packed(order.map { foldedWords[it] })
            return WordList(Packed(words), folded, order.toIntArray(), next)
        }
    }
}
