package expo.modules.ponto.keyboard

/** Regras de texto do teclado sem Android: maiúsculas automáticas, ponto com dois espaços, palavras e repetição. */
object TextRules {
    const val CAPS_NONE = 0
    const val CAPS_WORD = 1
    const val CAPS_SENTENCE = 2
    const val CAPS_ALL = 3

    private const val OPENERS = "\"'([{\u00AB“‘¿¡"
    private const val ENDERS = ".!?…"

    /** Abreviaturas que terminam em ponto sem fechar a frase. */
    private val ABBREVIATIONS = setOf(
        "sr", "sra", "srs", "sras", "dr", "dra", "drs", "eng", "enga", "prof", "profa", "arq", "av", "nº", "n", "pág", "pag",
        "p", "pp", "ex", "exma", "exmo", "vs", "v", "cf", "tel", "telm", "dto", "esq", "lda", "s.a", "etc"
    )

    /**
     * Maiúscula pedida na posição do cursor, com o texto antes dele e as bandeiras de maiúsculas do campo
     * (as de EditorProfile.capsFlags). Segue a lógica de TextUtils.getCapsMode, com abreviaturas portuguesas.
     */
    fun capsMode(before: CharSequence, capsFlags: Int): Int {
        if (capsFlags and Ime.TEXT_FLAG_CAP_CHARACTERS != 0) return CAPS_ALL
        val wantWords = capsFlags and Ime.TEXT_FLAG_CAP_WORDS != 0
        val wantSentences = capsFlags and Ime.TEXT_FLAG_CAP_SENTENCES != 0
        if (!wantWords && !wantSentences) return CAPS_NONE
        var i = before.length
        // Salta aberturas de aspas e parênteses logo antes do cursor.
        while (i > 0 && OPENERS.indexOf(before[i - 1]) >= 0) i--
        if (i == 0) return if (wantSentences) CAPS_SENTENCE else CAPS_WORD
        val prev = before[i - 1]
        if (!prev.isWhitespace()) return CAPS_NONE
        if (wantWords) return CAPS_WORD
        // Frases: volta atrás nos espaços e vê se a frase anterior terminou.
        var j = i
        while (j > 0 && before[j - 1].isWhitespace()) {
            if (before[j - 1] == '\n') return CAPS_SENTENCE
            j--
        }
        if (j == 0) return CAPS_SENTENCE
        // Fechos de aspas e parênteses depois do ponto final: "Fim." ou (Fim.)
        var k = j
        while (k > 0 && "\"')]}\u00BB”’".indexOf(before[k - 1]) >= 0) k--
        if (k == 0) return CAPS_NONE
        val end = before[k - 1]
        if (ENDERS.indexOf(end) < 0) return CAPS_NONE
        if (end == '.') {
            val word = lastWord(before.subSequence(0, k - 1)).lowercase()
            if (word in ABBREVIATIONS) return CAPS_NONE
            // Iniciais e números: "J. Silva", "3.", mas não "fim."
            if (word.length == 1 && word[0].isLetter() && k - 1 > 0) return CAPS_NONE
        }
        return CAPS_SENTENCE
    }

    /** Dois espaços seguidos depois de uma palavra viram ponto final e espaço. */
    fun doubleSpaceToPeriod(before: CharSequence): Boolean {
        val n = before.length
        if (n < 2 || before[n - 1] != ' ') return false
        val c = before[n - 2]
        return c.isLetterOrDigit() || "\"')]}\u00BB”’".indexOf(c) >= 0
    }

    fun isWordChar(c: Char): Boolean = c.isLetterOrDigit() || c == '-' || c == '\'' || c == '’'

    /** Palavra que acaba exactamente no fim do texto (a que está a ser escrita). */
    fun lastWord(text: CharSequence): String {
        var i = text.length
        while (i > 0 && isWordChar(text[i - 1])) i--
        // Hífen ou apóstrofo no início não fazem parte da palavra.
        while (i < text.length && (text[i] == '-' || text[i] == '\'' || text[i] == '’')) i++
        return text.subSequence(i, text.length).toString()
    }

    /** Palavra anterior completa, antes do cursor, ignorando espaços e a palavra em curso. Null se houver fim de frase pelo meio. */
    fun previousWord(before: CharSequence, skipCurrent: Boolean): String? {
        var i = before.length
        if (skipCurrent) while (i > 0 && isWordChar(before[i - 1])) i--
        var sawSpace = false
        while (i > 0 && before[i - 1] == ' ') { i--; sawSpace = true }
        if (!sawSpace && skipCurrent && i < before.length) return null
        if (i == 0) return null
        if (!isWordChar(before[i - 1])) return null
        val end = i
        while (i > 0 && isWordChar(before[i - 1])) i--
        val w = before.subSequence(i, end).toString()
        return w.ifEmpty { null }
    }

    /** Quantos caracteres apagar para levar as n palavras antes do cursor (com os espaços que as seguem). */
    fun charsForWords(before: CharSequence, n: Int): Int {
        var i = before.length
        repeat(n) {
            while (i > 0 && before[i - 1].isWhitespace()) i--
            if (i > 0 && !isWordChar(before[i - 1])) {
                while (i > 0 && !isWordChar(before[i - 1]) && !before[i - 1].isWhitespace()) i--
            } else {
                while (i > 0 && isWordChar(before[i - 1])) i--
            }
            if (i == 0) return before.length
        }
        return before.length - i
    }

    /** Quantos caracteres andar para a direita até ao fim da palavra seguinte (salta espaços e pontuação antes dela). */
    fun charsToNextWordEnd(after: CharSequence): Int {
        var i = 0
        while (i < after.length && !isWordChar(after[i])) i++
        while (i < after.length && isWordChar(after[i])) i++
        return i
    }

    /** Aplica a forma de maiúsculas de 'like' a 'word': Tudo, Primeira ou nada. */
    fun matchCase(word: String, like: String): String {
        if (like.isEmpty() || word.isEmpty()) return word
        val letters = like.filter { it.isLetter() }
        if (letters.length >= 2 && letters.all { it.isUpperCase() }) return word.uppercase()
        if (like[0].isUpperCase()) return word.substring(0, 1).uppercase() + word.substring(1)
        return word
    }

    fun capitalize(word: String): String = if (word.isEmpty()) word else word.substring(0, 1).uppercase() + word.substring(1)

    /** Intervalo da repetição do apagar: começa devagar e acelera. Depois de 'wordsAfter' repetições passa a apagar palavras. */
    fun repeatDelay(count: Int): Long = when {
        count <= 0 -> 400L
        count < 6 -> 70L
        count < 14 -> 50L
        else -> 35L
    }

    const val WORDS_AFTER = 22
}
