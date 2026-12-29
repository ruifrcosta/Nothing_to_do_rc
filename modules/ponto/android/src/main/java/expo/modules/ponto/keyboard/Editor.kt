package expo.modules.ponto.keyboard

/**
 * O que o campo de texto pede ao teclado, calculado a partir de EditorInfo.inputType e imeOptions.
 * Sem dependências do Android para poder ser testado na JVM: as constantes têm os valores públicos
 * de android.text.InputType e android.view.inputmethod.EditorInfo, que não mudam entre versões.
 */
object Ime {
    const val TYPE_MASK_CLASS = 0x0000000f
    const val TYPE_MASK_VARIATION = 0x00000ff0
    const val TYPE_CLASS_TEXT = 1
    const val TYPE_CLASS_NUMBER = 2
    const val TYPE_CLASS_PHONE = 3
    const val TYPE_CLASS_DATETIME = 4

    const val TEXT_FLAG_CAP_CHARACTERS = 0x00001000
    const val TEXT_FLAG_CAP_WORDS = 0x00002000
    const val TEXT_FLAG_CAP_SENTENCES = 0x00004000
    const val TEXT_FLAG_AUTO_CORRECT = 0x00008000
    const val TEXT_FLAG_AUTO_COMPLETE = 0x00010000
    const val TEXT_FLAG_MULTI_LINE = 0x00020000
    const val TEXT_FLAG_NO_SUGGESTIONS = 0x00080000

    const val TEXT_VARIATION_URI = 0x10
    const val TEXT_VARIATION_EMAIL_ADDRESS = 0x20
    const val TEXT_VARIATION_PERSON_NAME = 0x60
    const val TEXT_VARIATION_PASSWORD = 0x80
    const val TEXT_VARIATION_VISIBLE_PASSWORD = 0x90
    const val TEXT_VARIATION_WEB_EDIT_TEXT = 0xa0
    const val TEXT_VARIATION_FILTER = 0xb0
    const val TEXT_VARIATION_WEB_EMAIL_ADDRESS = 0xd0
    const val TEXT_VARIATION_WEB_PASSWORD = 0xe0
    const val NUMBER_VARIATION_PASSWORD = 0x10
    const val NUMBER_FLAG_SIGNED = 0x1000
    const val NUMBER_FLAG_DECIMAL = 0x2000

    const val IME_MASK_ACTION = 0xff
    const val ACTION_UNSPECIFIED = 0
    const val ACTION_NONE = 1
    const val ACTION_GO = 2
    const val ACTION_SEARCH = 3
    const val ACTION_SEND = 4
    const val ACTION_NEXT = 5
    const val ACTION_DONE = 6
    const val ACTION_PREVIOUS = 7
    const val FLAG_NO_PERSONALIZED_LEARNING = 0x1000000
    const val FLAG_NO_ENTER_ACTION = 0x40000000
}

enum class FieldKind { TEXT, EMAIL, URL, NUMBER, PHONE, DATETIME }

/** Regras do campo actual. */
class EditorProfile(
    val kind: FieldKind,
    /** Campo de palavra-passe: sem sugestões, sem aprendizagem, sem área de transferência, sem texto em composição. */
    val password: Boolean,
    /** Pode guardar palavras novas e pares de palavras. */
    val learn: Boolean,
    /** Mostra sugestões e completa palavras. */
    val suggest: Boolean,
    /** Pode corrigir sozinho ao escrever espaço ou pontuação. */
    val autoCorrect: Boolean,
    /** Bandeiras de maiúsculas pedidas pelo campo (TEXT_FLAG_CAP_*). */
    val capsFlags: Int,
    /** Enter muda de linha em vez de executar a acção. */
    val enterNewLine: Boolean,
    /** Acção do Enter (Ime.ACTION_*), quando enterNewLine é falso. */
    val action: Int,
    /** Texto da tecla Enter, ou null para a seta de mudar de linha. */
    val actionLabel: String?,
    val signed: Boolean,
    val decimal: Boolean,
    /** Campo sem tipo (TYPE_NULL): só eventos de tecla, sem composição. */
    val raw: Boolean,
    /** Campo de várias linhas. */
    val multiLine: Boolean = false,
) {
    companion object {
        fun from(inputType: Int, imeOptions: Int, customLabel: String? = null): EditorProfile {
            val cls = inputType and Ime.TYPE_MASK_CLASS
            val variation = inputType and Ime.TYPE_MASK_VARIATION
            val raw = inputType == 0
            val kind = when (cls) {
                Ime.TYPE_CLASS_NUMBER -> FieldKind.NUMBER
                Ime.TYPE_CLASS_PHONE -> FieldKind.PHONE
                Ime.TYPE_CLASS_DATETIME -> FieldKind.DATETIME
                else -> when (variation) {
                    Ime.TEXT_VARIATION_EMAIL_ADDRESS, Ime.TEXT_VARIATION_WEB_EMAIL_ADDRESS -> FieldKind.EMAIL
                    Ime.TEXT_VARIATION_URI -> FieldKind.URL
                    else -> FieldKind.TEXT
                }
            }
            val password = when (cls) {
                Ime.TYPE_CLASS_TEXT -> variation == Ime.TEXT_VARIATION_PASSWORD ||
                    variation == Ime.TEXT_VARIATION_VISIBLE_PASSWORD || variation == Ime.TEXT_VARIATION_WEB_PASSWORD
                Ime.TYPE_CLASS_NUMBER -> variation == Ime.NUMBER_VARIATION_PASSWORD
                else -> false
            }
            val text = cls == Ime.TYPE_CLASS_TEXT
            val noSuggest = (inputType and Ime.TEXT_FLAG_NO_SUGGESTIONS) != 0
            val noLearn = (imeOptions and Ime.FLAG_NO_PERSONALIZED_LEARNING) != 0
            val wordsField = text && !password && (kind == FieldKind.TEXT || kind == FieldKind.EMAIL || kind == FieldKind.URL)
            val suggest = wordsField && !noSuggest && kind == FieldKind.TEXT
            // Nomes, filtros e campos da web sem bandeira de correcção: completa, mas não corrige sozinho.
            val autoCorrect = suggest && variation != Ime.TEXT_VARIATION_PERSON_NAME && variation != Ime.TEXT_VARIATION_FILTER
            val learn = wordsField && !noLearn && !noSuggest && kind == FieldKind.TEXT
            val action = imeOptions and Ime.IME_MASK_ACTION
            val noEnterAction = (imeOptions and Ime.FLAG_NO_ENTER_ACTION) != 0
            // Sem acção definida, o Enter vai como tecla: muda de linha num campo de várias linhas e submete nos outros.
            val enterNewLine = raw || noEnterAction || action == Ime.ACTION_NONE || action == Ime.ACTION_UNSPECIFIED
            val label = if (enterNewLine) null else customLabel?.takeIf { it.isNotBlank() && it.length <= 12 } ?: actionLabel(action)
            return EditorProfile(
                kind = kind, password = password, learn = learn, suggest = suggest, autoCorrect = autoCorrect,
                capsFlags = if (text && !password) inputType and (Ime.TEXT_FLAG_CAP_CHARACTERS or Ime.TEXT_FLAG_CAP_WORDS or Ime.TEXT_FLAG_CAP_SENTENCES) else 0,
                enterNewLine = enterNewLine, action = action, actionLabel = label,
                signed = (inputType and Ime.NUMBER_FLAG_SIGNED) != 0, decimal = (inputType and Ime.NUMBER_FLAG_DECIMAL) != 0,
                raw = raw, multiLine = (inputType and Ime.TEXT_FLAG_MULTI_LINE) != 0,
            )
        }

        fun actionLabel(action: Int): String? = when (action) {
            Ime.ACTION_GO -> "Ir"
            Ime.ACTION_SEARCH -> "Pesquisar"
            Ime.ACTION_SEND -> "Enviar"
            Ime.ACTION_NEXT -> "Seguinte"
            Ime.ACTION_DONE -> "Concluído"
            Ime.ACTION_PREVIOUS -> "Anterior"
            else -> null
        }
    }
}
