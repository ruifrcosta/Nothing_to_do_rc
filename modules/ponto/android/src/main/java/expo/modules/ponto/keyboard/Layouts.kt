package expo.modules.ponto.keyboard

import kotlin.math.abs
import kotlin.math.floor

/** Opção da janela de toque longo que abre o painel de emojis em vez de escrever. */
const val POPUP_EMOJI = "[emoji]"

/** Tipos de tecla. */
enum class KeyCode { CHAR, TEXT, SHIFT, DELETE, ENTER, SPACE, TO_SYMBOLS, TO_LETTERS, TO_MORE, EMOJI, SWITCH_IME }

/**
 * Uma tecla: o que escreve (text), o que mostra (label), a largura em unidades de tecla,
 * as opções do toque longo (popup, a primeira é a escolhida por defeito) e uma dica pequena no canto.
 */
class KeyDef(
    val code: KeyCode,
    val text: String = "",
    val label: String = text,
    val width: Float = 1f,
    val popup: List<String> = emptyList(),
    val hint: String? = null,
) {
    /** Etiqueta em maiúsculas, calculada uma vez para não criar texto ao desenhar. */
    val upperLabel: String = label.uppercase()
    /** Opções do toque longo em maiúsculas, também calculadas uma vez. */
    val popupUpper: List<String> = if (popup.isEmpty()) popup else popup.map { if (it == POPUP_EMOJI) it else it.uppercase() }
    val isChar: Boolean get() = code == KeyCode.CHAR
    /** Tecla com fundo de tecla especial (Shift, apagar, páginas). */
    val special: Boolean get() = code != KeyCode.CHAR && code != KeyCode.TEXT && code != KeyCode.SPACE && code != KeyCode.ENTER
}

class RowDef(val keys: List<KeyDef>)

enum class Page { LETTERS, SYMBOLS, MORE }

class LayoutDef(val id: String, val rows: List<RowDef>, val letters: Boolean, val numeric: Boolean)

class LayoutOptions(
    val lang: String = "pt",
    val numberRow: Boolean = false,
    val field: FieldKind = FieldKind.TEXT,
    val page: Page = Page.LETTERS,
    val showSwitch: Boolean = false,
    val signed: Boolean = true,
    val decimal: Boolean = true,
)

/** Disposições do teclado: letras (português ou inglês), símbolos, teclado numérico e de telefone. */
object Layouts {
    private const val DIGITS = "1234567890"

    /** Acentos e variantes por toque longo. A primeira opção é a escolhida se a pessoa largar sem mexer. */
    val ACCENTS: Map<Char, List<String>> = mapOf(
        'a' to listOf("á", "à", "â", "ã", "ä", "ª"),
        'e' to listOf("é", "ê", "è", "ë", "€"),
        'i' to listOf("í", "ì", "î", "ï"),
        'o' to listOf("ó", "ô", "õ", "ò", "ö", "º"),
        'u' to listOf("ú", "ü", "ù", "û"),
        'c' to listOf("ç", "ć", "č"),
        'n' to listOf("ñ", "ń"),
        's' to listOf("ß", "š"),
        'y' to listOf("ý", "ÿ"),
        'z' to listOf("ž"),
        'l' to listOf("ł"),
    )

    private val PERIOD_POPUP = listOf("?", "!", ",", ";", ":", "…", "'", "\"", "-", "(", ")")
    private val COMMA_POPUP = listOf(POPUP_EMOJI, ";", ":")
    private val DOMAINS = listOf(".com", ".pt", ".ao", ".co.ao", ".net", ".org")

    private fun ch(c: String, popup: List<String> = emptyList(), hint: String? = null, width: Float = 1f) =
        KeyDef(KeyCode.CHAR, c, c, width, popup, hint)

    private fun letterRow(letters: String, digitsOnTop: Boolean, row: Int): RowDef = RowDef(letters.mapIndexed { i, c ->
        val digit = if (digitsOnTop && row == 0 && i < DIGITS.length) DIGITS[i].toString() else null
        val acc = ACCENTS[c] ?: emptyList()
        val popup = if (digit != null) listOf(digit) + acc else acc
        ch(c.toString(), popup, hint = digit)
    })

    private fun shift() = KeyDef(KeyCode.SHIFT, label = "shift", width = 1.5f)
    private fun delete() = KeyDef(KeyCode.DELETE, label = "apagar", width = 1.5f)
    private fun enter(width: Float = 1.5f) = KeyDef(KeyCode.ENTER, "\n", "enter", width)

    private fun bottomRow(o: LayoutOptions, letters: Boolean): RowDef {
        val page = KeyDef(if (letters) KeyCode.TO_SYMBOLS else KeyCode.TO_LETTERS, label = if (letters) "?123" else "ABC", width = 1.5f)
        val keys = mutableListOf(page)
        val switch = o.showSwitch
        when (o.field) {
            FieldKind.EMAIL -> {
                keys += ch("@")
                if (switch) keys += KeyDef(KeyCode.SWITCH_IME, label = "teclados")
                keys += KeyDef(KeyCode.SPACE, " ", "espaço", if (switch) 3f else 4f)
                keys += ch(".", PERIOD_POPUP)
                keys += KeyDef(KeyCode.TEXT, ".com", ".com", 1f, DOMAINS)
            }
            FieldKind.URL -> {
                keys += ch("/")
                if (switch) keys += KeyDef(KeyCode.SWITCH_IME, label = "teclados")
                keys += KeyDef(KeyCode.SPACE, " ", "espaço", if (switch) 3f else 4f)
                keys += ch(".", PERIOD_POPUP)
                keys += KeyDef(KeyCode.TEXT, ".com", ".com", 1f, DOMAINS)
            }
            else -> {
                keys += KeyDef(KeyCode.CHAR, ",", ",", 1f, COMMA_POPUP, hint = null)
                if (switch) keys += KeyDef(KeyCode.SWITCH_IME, label = "teclados")
                keys += KeyDef(KeyCode.SPACE, " ", "espaço", if (switch) 4f else 5f)
                keys += ch(".", PERIOD_POPUP)
            }
        }
        keys += enter()
        return RowDef(keys)
    }

    fun build(o: LayoutOptions): LayoutDef = when (o.field) {
        FieldKind.NUMBER -> numberPad(o)
        FieldKind.PHONE -> phonePad(o)
        FieldKind.DATETIME -> dateTimePad(o)
        else -> when (o.page) {
            Page.LETTERS -> letters(o)
            Page.SYMBOLS -> symbols(o)
            Page.MORE -> moreSymbols(o)
        }
    }

    private fun letters(o: LayoutOptions): LayoutDef {
        val rows = mutableListOf<RowDef>()
        if (o.numberRow) rows += RowDef(DIGITS.map { ch(it.toString()) })
        val digitsOnTop = !o.numberRow
        val pt = o.lang != "en"
        rows += letterRow("qwertyuiop", digitsOnTop, 0)
        rows += letterRow(if (pt) "asdfghjklç" else "asdfghjkl", digitsOnTop, 1)
        rows += RowDef(listOf(shift()) + letterRow("zxcvbnm", digitsOnTop, 2).keys + listOf(delete()))
        rows += bottomRow(o, true)
        return LayoutDef("letras-${o.lang}", rows, letters = true, numeric = false)
    }

    private fun symbols(o: LayoutOptions): LayoutDef = LayoutDef("simbolos", listOf(
        RowDef(DIGITS.map { d ->
            when (d) {
                '1' -> ch("1", listOf("¹", "½", "⅓", "¼"))
                '2' -> ch("2", listOf("²", "⅔"))
                '3' -> ch("3", listOf("³", "¾"))
                '0' -> ch("0", listOf("ⁿ", "∅"))
                else -> ch(d.toString())
            }
        }),
        RowDef(listOf(
            ch("@"), ch("#"), ch("€", listOf("Kz", "\$", "£", "¥", "¢")), ch("_"), ch("&"),
            ch("-", listOf("\u2013", "\u2014")), ch("+", listOf("±")), ch("(", listOf("<", "{", "[")), ch(")", listOf(">", "}", "]")), ch("/", listOf("\\"))
        )),
        RowDef(listOf(KeyDef(KeyCode.TO_MORE, label = "=\\<", width = 1.5f), ch("*", listOf("†", "★")), ch("\"", listOf("“", "”", "\u00AB", "\u00BB")),
            ch("'", listOf("‘", "’")), ch(":"), ch(";"), ch("!", listOf("¡")), ch("?", listOf("¿")), delete())),
        bottomRow(LayoutOptions(o.lang, o.numberRow, FieldKind.TEXT, o.page, o.showSwitch), false),
    ), letters = false, numeric = false)

    private fun moreSymbols(o: LayoutOptions): LayoutDef = LayoutDef("mais-simbolos", listOf(
        RowDef("~`|•√π÷×§∆".map { ch(it.toString()) }),
        RowDef(listOf(ch("£"), ch("¥"), ch("\$"), ch("¢"), ch("^"), ch("°"), ch("="), ch("{"), ch("}"), ch("\\"))),
        RowDef(listOf(KeyDef(KeyCode.TO_SYMBOLS, label = "?123", width = 1.5f), ch("%", listOf("‰")), ch("©"), ch("®"), ch("™"), ch("✓"), ch("["), ch("]"), delete())),
        bottomRow(LayoutOptions(o.lang, o.numberRow, FieldKind.TEXT, o.page, o.showSwitch), false).let { r ->
            RowDef(r.keys.map { k -> if (k.code == KeyCode.CHAR && k.text == ",") ch("<") else if (k.code == KeyCode.CHAR && k.text == ".") ch(">") else k })
        },
    ), letters = false, numeric = false)

    private fun numberPad(o: LayoutOptions): LayoutDef = LayoutDef("numeros", listOf(
        RowDef(listOf(ch("1"), ch("2"), ch("3"), ch("-", listOf("+")))),
        RowDef(listOf(ch("4"), ch("5"), ch("6"), KeyDef(KeyCode.SPACE, " ", "espaço"))),
        RowDef(listOf(ch("7"), ch("8"), ch("9"), KeyDef(KeyCode.DELETE, label = "apagar"))),
        RowDef(listOf(ch(",", listOf(".")), ch("0"), ch(".", listOf(",")), enter(1f))),
    ), letters = false, numeric = true)

    private fun phonePad(o: LayoutOptions): LayoutDef = LayoutDef("telefone", listOf(
        RowDef(listOf(ch("1"), ch("2", hint = "ABC"), ch("3", hint = "DEF"), ch("-"))),
        RowDef(listOf(ch("4", hint = "GHI"), ch("5", hint = "JKL"), ch("6", hint = "MNO"), KeyDef(KeyCode.SPACE, " ", "espaço"))),
        RowDef(listOf(ch("7", hint = "PQRS"), ch("8", hint = "TUV"), ch("9", hint = "WXYZ"), KeyDef(KeyCode.DELETE, label = "apagar"))),
        RowDef(listOf(ch("+", listOf("*")), ch("0", listOf("+")), ch("#", listOf("(", ")", "/", ",", ";", ".")), enter(1f))),
    ), letters = false, numeric = true)

    private fun dateTimePad(o: LayoutOptions): LayoutDef = LayoutDef("data", listOf(
        RowDef(listOf(ch("1"), ch("2"), ch("3"), ch("-"))),
        RowDef(listOf(ch("4"), ch("5"), ch("6"), KeyDef(KeyCode.SPACE, " ", "espaço"))),
        RowDef(listOf(ch("7"), ch("8"), ch("9"), KeyDef(KeyCode.DELETE, label = "apagar"))),
        RowDef(listOf(ch("/", listOf(".", ",")), ch("0"), ch(":"), enter(1f))),
    ), letters = false, numeric = true)
}

/** Tecla colocada no ecrã: rectângulo visível e rectângulo de toque (sem buracos entre teclas). */
class PlacedKey(val def: KeyDef, val row: Int) {
    var left = 0f; var top = 0f; var right = 0f; var bottom = 0f
    var hitLeft = 0f; var hitRight = 0f
    val centerX: Float get() = (left + right) / 2f
    val centerY: Float get() = (top + bottom) / 2f
    val width: Float get() = right - left
    val height: Float get() = bottom - top
}

/**
 * Geometria de uma disposição para uma largura e altura de fila. O toque usa faixas contínuas:
 * cada fila ocupa toda a sua altura e cada tecla vai até meio do espaço para as vizinhas; as teclas
 * das pontas vão até à margem. Assim um toque fora de uma tecla vai para a tecla mais próxima.
 */
class KeyGrid(val layout: LayoutDef, val width: Float, val rowHeight: Float, val gapX: Float, val gapY: Float,
              val padX: Float, val padTop: Float, val offsetX: Float = 0f) {
    val keys: Array<PlacedKey>
    private val rowStart: IntArray
    val rows: Int = layout.rows.size
    val unit: Float
    val height: Float get() = padTop + rows * rowHeight

    init {
        val maxUnits = layout.rows.maxOf { r -> r.keys.sumOf { it.width.toDouble() }.toFloat() }
        unit = (width - 2 * padX) / maxUnits
        val list = ArrayList<PlacedKey>()
        rowStart = IntArray(rows + 1)
        for ((r, row) in layout.rows.withIndex()) {
            rowStart[r] = list.size
            val units = row.keys.sumOf { it.width.toDouble() }.toFloat()
            var x = offsetX + padX + (maxUnits - units) * unit / 2f
            val top = padTop + r * rowHeight
            for ((i, k) in row.keys.withIndex()) {
                val p = PlacedKey(k, r)
                val w = k.width * unit
                p.left = x + gapX / 2f; p.right = x + w - gapX / 2f
                p.top = top + gapY / 2f; p.bottom = top + rowHeight - gapY / 2f
                p.hitLeft = if (i == 0) offsetX - 10_000f else x
                p.hitRight = if (i == row.keys.size - 1) offsetX + width + 10_000f else x + w
                list += p
                x += w
            }
        }
        rowStart[rows] = list.size
        keys = list.toTypedArray()
    }

    /** Índice da tecla para um toque. Nunca devolve -1 se houver teclas: fora da grelha conta a mais próxima. */
    fun find(x: Float, y: Float): Int {
        if (keys.isEmpty()) return -1
        val r = floor((y - padTop) / rowHeight).toInt().coerceIn(0, rows - 1)
        val from = rowStart[r]; val to = rowStart[r + 1]
        for (i in from until to) {
            val k = keys[i]
            if (x >= k.hitLeft && x < k.hitRight) return i
        }
        var best = from; var bestD = Float.MAX_VALUE
        for (i in from until to) {
            val d = abs(keys[i].centerX - x)
            if (d < bestD) { bestD = d; best = i }
        }
        return best
    }

    fun rowOf(index: Int): Int = keys[index].row

    /** Posição horizontal no espaço normalizado do deslize (uma tecla tem largura 1). Ver GlideLayout. */
    fun canonX(x: Float): Float = (x - offsetX - padX) / unit

    /** Posição vertical no espaço normalizado do deslize, em filas. */
    fun canonY(y: Float): Float = (y - padTop) / rowHeight

    fun firstOf(code: KeyCode): PlacedKey? = keys.firstOrNull { it.def.code == code }
}

/** Vizinhança das letras no teclado, para a correcção perceber toques ao lado. */
object Proximity {
    private val cache = HashMap<String, Map<Char, String>>()

    fun forLang(lang: String): Map<Char, String> = synchronized(cache) {
        cache.getOrPut(lang) { build(Layouts.build(LayoutOptions(lang = lang, numberRow = true))) }
    }

    fun build(layout: LayoutDef): Map<Char, String> {
        // Geometria nominal: tecla de 1 por 1. Vizinhas: ao lado e nas diagonais da fila de cima e de baixo.
        val grid = KeyGrid(layout, 10f, 1f, 0f, 0f, 0f, 0f)
        val letters = grid.keys.filter { it.def.isChar && it.def.text.length == 1 && it.def.text[0].isLetter() }
        val out = HashMap<Char, String>()
        for (a in letters) {
            val sb = StringBuilder()
            for (b in letters) {
                if (a === b) continue
                val dx = abs(a.centerX - b.centerX); val dy = abs(a.centerY - b.centerY)
                val sameRow = dy < 0.5f && dx <= 1.05f
                val nextRow = dy in 0.5f..1.5f && dx <= 1.55f
                if (sameRow || nextRow) sb.append(b.def.text[0])
            }
            out[a.def.text[0]] = sb.toString()
        }
        return out
    }
}
