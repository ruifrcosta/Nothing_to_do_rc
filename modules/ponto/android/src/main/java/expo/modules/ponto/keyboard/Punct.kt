package expo.modules.ponto.keyboard

/**
 * Pontuação inteligente, sem Android: sem espaço antes de , . ! ? ; : e com espaço depois, pares de aspas
 * e parênteses (opcional) e regresso às letras depois de um espaço na página de símbolos.
 */
object Punct {
    /** Pontuação que se cola à palavra anterior. */
    const val CLOSING = ",.!?;:…"
    /** Depois destes sinais, a letra seguinte leva um espaço antes, posto pelo teclado. */
    const val SPACE_AFTER = ",;!?"
    private const val USER_SPACE_DROP = ",.!?"
    private const val OPEN_BRACKETS = "([{"
    private const val CLOSE_BRACKETS = ")]}"
    private const val CLOSE_QUOTES = "\"')]}\u00BB”’"

    /**
     * O que escrever para um sinal. deleteBefore: caracteres a apagar antes do cursor; text: o que escrever;
     * cursorBack: quantas posições recuar o cursor depois (para ficar entre o par); skipAfter: em vez de escrever,
     * passar por cima do mesmo sinal que já está a seguir ao cursor; spaceNext: a letra seguinte leva espaço antes;
     * autoSpace: o espaço escrito no fim foi posto pelo teclado (desaparece se vier outra pontuação).
     */
    class Edit(
        val deleteBefore: Int = 0,
        val text: String = "",
        val cursorBack: Int = 0,
        val skipAfter: Boolean = false,
        val spaceNext: Boolean = false,
        val autoSpace: Boolean = false,
    )

    /**
     * Sinal 'ch' escrito com 'before' antes do cursor e 'after' depois. autoSpace: o espaço antes do cursor foi
     * posto pelo teclado (depois de uma sugestão ou de outra pontuação). smart: pontuação inteligente ligada.
     * pairs: fechar aspas e parênteses sozinho.
     */
    fun edit(before: CharSequence, after: CharSequence, ch: Char, autoSpace: Boolean, smart: Boolean, pairs: Boolean): Edit {
        val n = before.length
        val endsWithSpace = n > 0 && before[n - 1] == ' '
        val beforeSpace = if (n >= 2) before[n - 2] else ' '
        val glued = beforeSpace.isLetterOrDigit() || CLOSE_QUOTES.indexOf(beforeSpace) >= 0
        val nextChar = if (after.isNotEmpty()) after[0] else ' '

        // Passar por cima do fecho que o teclado já pôs: "(texto|)" e escrever ")" fica "(texto)|".
        if (pairs && (CLOSE_BRACKETS.indexOf(ch) >= 0 || ch == '"') && nextChar == ch) {
            val isClosingQuote = ch != '"' || (n > 0 && !before[n - 1].isWhitespace())
            if (isClosingQuote) return Edit(skipAfter = true)
        }

        if (CLOSING.indexOf(ch) >= 0) {
            // Sem espaço antes: o do teclado sai sempre; o da pessoa sai com a pontuação inteligente, a seguir a uma palavra,
            // só para , . ! ? (dois pontos e ponto e vírgula depois de um espaço podem ser o início de :) ou ;)).
            val drop = endsWithSpace && glued && (autoSpace || (smart && USER_SPACE_DROP.indexOf(ch) >= 0))
            if (autoSpace && drop) return Edit(deleteBefore = 1, text = "$ch ", autoSpace = true)
            return Edit(deleteBefore = if (drop) 1 else 0, text = ch.toString(), spaceNext = smart && SPACE_AFTER.indexOf(ch) >= 0)
        }
        if (pairs && OPEN_BRACKETS.indexOf(ch) >= 0) {
            val close = CLOSE_BRACKETS[OPEN_BRACKETS.indexOf(ch)]
            // Só fecha sozinho se não estiver colado a uma palavra a seguir.
            if (!nextChar.isLetterOrDigit()) return Edit(text = "$ch$close", cursorBack = 1)
        }
        if (pairs && ch == '"') {
            val opening = n == 0 || before[n - 1].isWhitespace() || OPEN_BRACKETS.indexOf(before[n - 1]) >= 0
            if (opening && !nextChar.isLetterOrDigit()) return Edit(text = "\"\"", cursorBack = 1)
        }
        if (ch == ')' || ch == '"') {
            // Fecho colado à palavra: o espaço do teclado sai, e fica um espaço depois.
            val closing = ch == ')' || openQuotes(before)
            if (closing && autoSpace && endsWithSpace && glued) return Edit(deleteBefore = 1, text = "$ch ", autoSpace = true)
        }
        return Edit(text = ch.toString())
    }

    /** Há aspas abertas por fechar no texto antes do cursor (número ímpar de aspas direitas). */
    fun openQuotes(before: CharSequence): Boolean {
        var c = 0
        for (x in before) if (x == '"') c++
        return c % 2 == 1
    }

    /** A letra 'next' a seguir a um sinal que pediu espaço leva espaço antes (números não: 3,5 e 10:30 ficam iguais). */
    fun needsSpaceBefore(next: Char): Boolean = next.isLetter()

    /**
     * Na página de símbolos, depois de um espaço, volta às letras se o espaço veio a seguir a um sinal
     * (fica nos números para escrever 923 000 000). Apóstrofo também volta às letras.
     */
    fun backToLetters(beforeSpace: CharSequence, typed: Char): Boolean {
        if (typed == '\'') return true
        if (typed != ' ' && typed != '\n') return false
        val n = beforeSpace.length
        if (n == 0) return false
        val c = beforeSpace[n - 1]
        return !c.isDigit() && !c.isWhitespace()
    }
}
