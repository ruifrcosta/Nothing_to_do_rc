package expo.modules.ponto.keyboard

import kotlin.math.ln

/** Resultado das sugestões para a palavra em curso. items[0] é a principal (vai para o meio da faixa). */
class SuggestResult(
    val items: List<String>,
    /** Correcção a aplicar ao escrever espaço ou pontuação, ou null. */
    val autoCorrect: String?,
    /** A palavra escrita existe na lista ou foi aprendida. */
    val typedValid: Boolean,
    /** Emoji sugerido para a palavra (vai para a direita da faixa), ou null. */
    val emoji: String? = null,
) {
    companion object { val EMPTY = SuggestResult(emptyList(), null, false) }
}

/**
 * Motor de sugestões: completa a palavra, corrige erros de uma tecla (troca por vizinha, letra a mais,
 * letra a menos, duas letras trocadas) e acentos em falta, e prevê a palavra seguinte.
 * Usa a lista de palavras (WordList), as palavras aprendidas (UserWords) e a vizinhança das teclas.
 */
class SuggestionEngine(
    @Volatile var dict: WordList?,
    val user: UserWords,
    @Volatile var proximity: Map<Char, String> = Proximity.forLang("pt"),
) {
    /** Índice para a escrita por deslize, feito numa linha de fundo depois de a lista ser lida. */
    @Volatile var glideIndex: GlideIndex? = null
    /** Língua das tabelas de abreviaturas e contracções ("pt" ou "en"). */
    @Volatile var lang: String = "pt"
    /** Sugerir emojis para algumas palavras. */
    @Volatile var emojiSuggestions: Boolean = true

    private class Cand(val word: String, val score: Double, val cost: Double, val completion: Boolean)

    private fun freq(rank: Int): Double = -ln(rank + 20.0)
    private fun userFreq(count: Int): Double = -ln(maxOf(20.0, 3000.0 / count.coerceAtLeast(1)))

    /** Pontuação de frequência de uma palavra da lista (para o deslize). */
    fun prior(rank: Int): Double = freq(rank)

    /** Pontuação de frequência de uma palavra aprendida (para o deslize). */
    fun userPrior(count: Int): Double = userFreq(count)

    /** Bónus por 'word' costumar vir a seguir a 'prev' (tabela do NOTHING e pares aprendidos). */
    fun contextBonus(prev: String?, word: String): Double = context(prev, word)

    private fun near(a: Char, b: Char): Boolean = proximity[a]?.indexOf(b)?.let { it >= 0 } ?: false

    /** Bónus por a palavra costumar vir a seguir à anterior. */
    private fun context(prev: String?, word: String): Double {
        if (prev == null) return 0.0
        var b = 0.0
        val list = dict?.next?.get(prev.lowercase())
        if (list != null) {
            val i = list.indexOf(word.lowercase())
            if (i >= 0) b += 1.6 - i * 0.2
        }
        val c = user.pairCount(prev, word)
        if (c > 0) b += ln(1.0 + c) * 1.2 + 0.5
        return b
    }

    fun isValid(word: String): Boolean {
        if (word.isEmpty()) return false
        if (!word.any { it.isLetter() }) return true
        return dict?.contains(word) == true || user.isKnown(word)
    }

    /** Sugestões para a palavra em curso 'typed', com a palavra anterior 'prev' (pode ser null). */
    fun suggest(typed: String, prev: String?, allowCorrection: Boolean = true, limit: Int = 3): SuggestResult {
        if (typed.isEmpty()) return SuggestResult.EMPTY
        val letters = typed.all { it.isLetter() || it == '-' || it == '\'' }
        if (!letters) return SuggestResult(listOf(typed), null, true)
        val f = Fold.word(typed)
        val valid = isValid(typed)
        val cands = HashMap<String, Cand>()
        fun add(word: String, score: Double, cost: Double, completion: Boolean = false) {
            val key = word.lowercase()
            val old = cands[key]
            if (old == null || old.score < score) cands[key] = Cand(word, score, cost, completion)
        }
        val d = dict
        val ranks = ArrayList<Int>(16)
        // 1. Formas iguais sem acentos (não, você, acção) e completações.
        if (d != null) {
            d.variants(f, ranks)
            for (r in ranks) {
                val w = d.word(r)
                add(w, freq(r) + context(prev, w) - (if (w == typed.lowercase()) 0.0 else 0.15), if (w == typed.lowercase()) 0.0 else 0.05)
            }
            ranks.clear()
            d.completions(f, 8, ranks)
            for (r in ranks) {
                val w = d.word(r)
                if (w.length == typed.length) continue
                add(w, freq(r) + context(prev, w) - 0.6 - 0.12 * (w.length - typed.length), 0.3, completion = true)
            }
        }
        for ((w, c) in user.completions(f, 5)) {
            val exact = Fold.word(w) == f
            add(w, userFreq(c) + context(prev, w) - (if (exact) 0.0 else 0.6 + 0.12 * (w.length - typed.length)), if (exact) 0.0 else 0.3, completion = !exact)
        }
        // 2. Erros de uma tecla.
        if (allowCorrection && f.length >= 2 && d != null) {
            edits(f) { cand, cost ->
                ranks.clear()
                d.variants(cand, ranks)
                for (r in ranks) {
                    val w = d.word(r)
                    add(w, freq(r) + context(prev, w) - 2.2 * cost, cost)
                }
            }
            for ((w, c) in user.completions(f.take(1), 200)) {
                val cost = oneEditCost(f, Fold.word(w)) ?: continue
                add(w, userFreq(c) + context(prev, w) - 2.2 * cost, cost)
            }
        }
        // 3. Contracções: ligote fica ligo-te, dont fica don't. Contam como correcção segura.
        val contraction = if (valid) Phrases.CONTRACTIONS_PT[f]?.takeIf { lang != "en" } else contraction(f)
        if (contraction != null) add(contraction, 10.0, 0.2)
        val sorted = cands.values.sortedByDescending { it.score }
        val typedLower = typed.lowercase()
        var auto: String? = null
        if (contraction != null && allowCorrection) auto = contraction
        else if (allowCorrection && !valid && f.length >= 2 && expansion(f) == null) {
            val best = sorted.firstOrNull { it.word.lowercase() != typedLower && it.cost <= 1.0 && !it.completion }
            if (best != null) {
                // Acentos em falta ou consoante da grafia anterior ao Acordo: corrige sem pedir margem.
                val accentOnly = Fold.word(best.word) == f || best.cost <= 0.3
                val second = sorted.firstOrNull { it !== best && !it.completion && it.word.lowercase() != typedLower }
                val margin = if (second == null) 99.0 else best.score - second.score
                val common = best.score + 2.2 * best.cost >= freq(20000)
                val okShort = f.length >= 4 || best.cost <= 0.7 || accentOnly
                if (accentOnly || (common && okShort && (f.length > 4 || margin >= 0.5))) auto = best.word
            }
        }
        val out = ArrayList<String>(limit)
        fun push(w: String) {
            val shaped = shape(w, typed)
            if (out.none { it.equals(shaped, ignoreCase = true) } && out.size < limit) out += shaped
        }
        val exp = expansion(f)
        if (auto != null) {
            push(auto); out += typed
        } else if (exp != null) {
            // Abreviatura: a forma inteira fica no meio, mas não é aplicada sozinha.
            out += TextRules.matchCase(exp, typed); out += typed
        } else if (valid) {
            out += typed
        } else {
            val best = sorted.firstOrNull { it.word.lowercase() != typedLower }
            if (best != null) push(best.word)
            if (out.none { it.equals(typed, ignoreCase = true) }) out += typed
        }
        for (c in sorted) { if (out.size >= limit) break; push(c.word) }
        val emoji = if (emojiSuggestions) Phrases.emojiFor(auto ?: typed) ?: Phrases.emojiFor(out.firstOrNull()) else null
        return SuggestResult(out, auto?.let { if (contraction != null) TextRules.matchCase(it, typed) else shape(it, typed) }, valid, emoji)
    }

    /** Forma inteira de uma abreviatura de mensagens (vc fica você), ou null. */
    fun expansion(folded: String): String? = (if (lang == "en") Phrases.ABBREVIATIONS_EN else Phrases.ABBREVIATIONS_PT)[folded]

    /** Forma com hífen ou apóstrofo (contracção) para a palavra escrita sem eles, ou null. */
    fun contraction(folded: String): String? {
        if (lang == "en") return Phrases.CONTRACTIONS_EN[folded]
        val d = dict ?: return Phrases.CONTRACTIONS_PT[folded]
        return Phrases.clitic(folded) { stem ->
            val r = d.rankOf(stem)
            if (r in 0 until 15000) stem else null
        }
    }

    /** Forma final: maiúsculas da palavra escrita, ou a forma aprendida (nomes). */
    private fun shape(word: String, typed: String): String {
        val learned = user.shape(word.lowercase())
        val base = if (learned != word.lowercase()) learned else word
        return if (base != word.lowercase()) {
            if (typed.length >= 2 && typed.all { !it.isLetter() || it.isUpperCase() }) base.uppercase() else base
        } else TextRules.matchCase(base, typed)
    }

    /** Palavras prováveis a seguir a 'prev'. */
    fun predict(prev: String?, sentenceStart: Boolean, limit: Int = 3, allCaps: Boolean = false): List<String> {
        if (prev == null) return emptyList()
        val scores = HashMap<String, Double>()
        dict?.next?.get(prev.lowercase())?.forEachIndexed { i, w -> scores[w] = (scores[w] ?: 0.0) + 1.0 - i * 0.1 }
        // Pares aprendidos: crescem com o uso e passam à frente da tabela depois de umas vezes.
        for ((w, c) in user.nextAfter(prev, 6)) {
            val k = w.lowercase()
            scores[k] = (scores[k] ?: 0.0) + ln(1.0 + c) * 1.5 + 0.3
        }
        return scores.entries.sortedWith(compareByDescending<Map.Entry<String, Double>> { it.value }.thenBy { it.key }).take(limit).map {
            val w = user.shape(it.key)
            when {
                allCaps -> w.uppercase()
                sentenceStart -> TextRules.capitalize(w)
                else -> w
            }
        }
    }

    /** Emoji para pôr na faixa depois de uma palavra completa, ou null. */
    fun predictEmoji(prev: String?): String? = if (emojiSuggestions) Phrases.emojiFor(prev) else null

    /** Custo de uma edição entre a (escrito) e b (palavra), ou null se for mais do que uma. */
    fun oneEditCost(a: String, b: String): Double? {
        if (a == b) return null
        val la = a.length; val lb = b.length
        if (la == lb) {
            var first = -1; var diffs = 0
            for (i in 0 until la) if (a[i] != b[i]) { if (first < 0) first = i; diffs++ }
            if (diffs == 1) return if (near(a[first], b[first])) 0.55 else 1.4
            if (diffs == 2 && first + 1 < la && a[first] == b[first + 1] && a[first + 1] == b[first]) return 0.7
            return null
        }
        if (la == lb + 1) {
            // Letra a mais em a.
            var i = 0
            while (i < lb && a[i] == b[i]) i++
            if (a.substring(i + 1) != b.substring(i)) return null
            return extraCost(a, i)
        }
        if (lb == la + 1) {
            var i = 0
            while (i < la && a[i] == b[i]) i++
            if (a.substring(i) != b.substring(i + 1)) return null
            return 1.0
        }
        return null
    }

    private fun extraCost(a: String, i: Int): Double {
        val c = a[i]
        if (i > 0 && a[i - 1] == c) return 0.6
        if ((i > 0 && near(a[i - 1], c)) || (i + 1 < a.length && near(a[i + 1], c))) return 0.7
        return 1.0
    }

    /** Gera as palavras a uma edição de 'w' (sem acentos) com o custo de cada uma. */
    fun edits(w: String, visit: (String, Double) -> Unit) {
        val sb = StringBuilder(w.length + 1)
        val n = w.length
        // Letra a mais.
        for (i in 0 until n) {
            sb.setLength(0); sb.append(w, 0, i).append(w, i + 1, n)
            if (sb.isNotEmpty()) visit(sb.toString(), extraCost(w, i))
        }
        // Duas letras trocadas.
        for (i in 0 until n - 1) {
            if (w[i] == w[i + 1]) continue
            sb.setLength(0); sb.append(w, 0, i).append(w[i + 1]).append(w[i]).append(w, i + 2, n)
            visit(sb.toString(), 0.7)
        }
        // Tecla errada.
        for (i in 0 until n) {
            val orig = w[i]
            for (c in ALPHABET) {
                if (c == orig) continue
                sb.setLength(0); sb.append(w, 0, i).append(c).append(w, i + 1, n)
                visit(sb.toString(), if (near(orig, c)) 0.55 else 1.4)
            }
        }
        // Letra em falta. C ou P antes de C ou T custa pouco: a grafia anterior ao Acordo de 1990
        // (acção, óptimo, direcção), usada em Angola, ganha à forma sem a consoante.
        for (i in 0..n) {
            val nextChar = if (i < n) w[i] else ' '
            for (c in ALPHABET) {
                sb.setLength(0); sb.append(w, 0, i).append(c).append(w, i, n)
                val silent = (c == 'c' || c == 'p') && (nextChar == 'c' || nextChar == 't') && i > 0
                visit(sb.toString(), if (silent) 0.3 else 1.0)
            }
        }
    }

    companion object {
        private const val ALPHABET = "abcdefghijklmnopqrstuvwxyz"
    }
}
