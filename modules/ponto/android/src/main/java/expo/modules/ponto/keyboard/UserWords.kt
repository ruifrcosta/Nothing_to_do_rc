package expo.modules.ponto.keyboard

/**
 * Palavras aprendidas com a pessoa, guardadas só no telefone (ficheiro privado da app, ver KeyboardStore).
 * Uma palavra nova passa a ser conhecida (deixa de ser corrigida) depois de escrita duas vezes, ou logo
 * que a pessoa a escolhe nas sugestões ou desfaz uma correcção. Também guarda pares de palavras seguidas
 * para sugerir a próxima palavra. Tem limites de tamanho e esquece primeiro o que foi menos usado.
 */
class UserWords(private val maxWords: Int = 4000, private val maxPairs: Int = 8000) {
    private val words = HashMap<String, Int>()
    /** Forma como a pessoa escreve a palavra (por exemplo, nomes com maiúscula). */
    private val shapes = HashMap<String, String>()
    private val pairs = HashMap<String, HashMap<String, Int>>()
    private var pairCount = 0
    var changed = false
        private set

    val wordCount: Int get() = words.size
    val pairTotal: Int get() = pairCount

    @Synchronized fun count(word: String): Int = words[word.lowercase()] ?: 0

    @Synchronized fun isKnown(word: String): Boolean = count(word) >= KNOWN

    @Synchronized fun shape(lower: String): String = shapes[lower] ?: lower

    /**
     * Regista uma palavra escrita. accepted: a pessoa confirmou a palavra (sugestão escolhida ou correcção desfeita).
     * sentenceStart: a palavra estava no início de uma frase, por isso a maiúscula inicial não diz nada sobre ela.
     */
    @Synchronized fun learn(word: String, accepted: Boolean = false, sentenceStart: Boolean = false) {
        if (!worthLearning(word)) return
        val key = word.lowercase()
        val now = words[key] ?: 0
        words[key] = if (accepted) maxOf(now + 1, KNOWN) else now + 1
        val onlyFirstUpper = word[0].isUpperCase() && word.substring(1) == key.substring(1)
        when {
            word == key -> shapes.remove(key)
            onlyFirstUpper && sentenceStart -> {}
            else -> shapes[key] = word
        }
        changed = true
        if (now + 1 == KNOWN || accepted) known = null
        if (words.size > maxWords) trimWords()
    }

    /** Regista que 'next' veio a seguir a 'prev'. */
    @Synchronized fun learnPair(prev: String, next: String) {
        if (!worthLearning(prev) || !worthLearning(next)) return
        val p = prev.lowercase(); val n = next.lowercase()
        val map = pairs.getOrPut(p) { HashMap() }
        val before = map[n]
        map[n] = (before ?: 0) + 1
        if (before == null) pairCount++
        changed = true
        if (pairCount > maxPairs) trimPairs()
    }

    /** Esquece uma palavra (por exemplo, quando a pessoa a apaga logo a seguir a escolhê-la). */
    @Synchronized fun forget(word: String) {
        val key = word.lowercase()
        if (words.remove(key) != null) changed = true
        shapes.remove(key)
        known = null
    }

    /** Palavras seguintes aprendidas depois de 'prev', da mais usada para a menos usada. */
    @Synchronized fun nextAfter(prev: String, limit: Int): List<Pair<String, Int>> {
        val map = pairs[prev.lowercase()] ?: return emptyList()
        return map.entries.sortedByDescending { it.value }.take(limit).map { shape(it.key) to it.value }
    }

    @Synchronized fun pairCount(prev: String, next: String): Int = pairs[prev.lowercase()]?.get(next.lowercase()) ?: 0

    /** Palavras aprendidas e conhecidas que começam pelo prefixo sem acentos. */
    @Synchronized fun completions(foldedPrefix: String, limit: Int): List<Pair<String, Int>> {
        if (foldedPrefix.isEmpty()) return emptyList()
        val out = ArrayList<Pair<String, Int>>()
        for ((w, c) in words) {
            if (c < KNOWN) continue
            if (Fold.word(w).startsWith(foldedPrefix)) out += shape(w) to c
        }
        out.sortByDescending { it.second }
        return if (out.size > limit) out.subList(0, limit) else out
    }

    @Synchronized fun clear() {
        words.clear(); shapes.clear(); pairs.clear(); pairCount = 0; changed = true; known = null
    }

    private var known: List<Pair<String, Int>>? = null

    /** Palavras conhecidas (escritas pelo menos duas vezes ou aceites), com a contagem. Guardada até a lista mudar. */
    @Synchronized fun knownWords(): List<Pair<String, Int>> {
        known?.let { return it }
        val out = ArrayList<Pair<String, Int>>()
        for ((w, c) in words) if (c >= KNOWN) out += w to c
        known = out
        return out
    }

    @Synchronized fun markSaved() { changed = false }

    private fun trimWords() {
        val drop = words.entries.sortedBy { it.value }.take(words.size - maxWords * 9 / 10).map { it.key }
        for (k in drop) { words.remove(k); shapes.remove(k) }
        known = null
    }

    private fun trimPairs() {
        val all = ArrayList<Triple<String, String, Int>>()
        for ((p, m) in pairs) for ((n, c) in m) all += Triple(p, n, c)
        all.sortBy { it.third }
        val drop = all.size - maxPairs * 9 / 10
        for (i in 0 until drop) {
            val (p, n, _) = all[i]
            pairs[p]?.remove(n)
            if (pairs[p]?.isEmpty() == true) pairs.remove(p)
        }
        pairCount = pairs.values.sumOf { it.size }
    }

    /** Texto para guardar: linhas "p\tpalavra\tcontagem\tforma" e "b\tanterior\tseguinte\tcontagem". */
    @Synchronized fun serialize(): String {
        val sb = StringBuilder()
        sb.append("# teclado NOTHING v1\n")
        for ((w, c) in words) sb.append("p\t").append(w).append('\t').append(c).append('\t').append(shapes[w] ?: "").append('\n')
        for ((p, m) in pairs) for ((n, c) in m) sb.append("b\t").append(p).append('\t').append(n).append('\t').append(c).append('\n')
        return sb.toString()
    }

    @Synchronized fun load(text: String) {
        words.clear(); shapes.clear(); pairs.clear(); pairCount = 0; known = null
        for (line in text.lineSequence()) {
            val f = line.split('\t')
            when {
                f.size >= 3 && f[0] == "p" -> {
                    val c = f[2].toIntOrNull() ?: continue
                    if (!worthLearning(f[1])) continue
                    words[f[1]] = c
                    if (f.size >= 4 && f[3].isNotEmpty()) shapes[f[1]] = f[3]
                }
                f.size >= 4 && f[0] == "b" -> {
                    val c = f[3].toIntOrNull() ?: continue
                    if (pairs.getOrPut(f[1]) { HashMap() }.put(f[2], c) == null) pairCount++
                }
            }
        }
        changed = false
    }

    companion object {
        const val KNOWN = 2

        /** Só palavras com letras, entre 2 e 30 caracteres, sem números, endereços nem símbolos. */
        fun worthLearning(word: String): Boolean {
            if (word.length < 2 || word.length > 30) return false
            if (!word[0].isLetter()) return false
            var letters = 0
            for (c in word) {
                if (c.isLetter()) letters++
                else if (c != '-' && c != '\'' && c != '’') return false
            }
            return letters >= 2
        }
    }
}
