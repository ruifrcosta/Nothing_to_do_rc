package expo.modules.ponto

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.inputmethodservice.InputMethodService
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.LinearLayout
import android.widget.PopupWindow
import android.widget.TextView
import org.json.JSONObject

/**
 * Teclado do NOTHING: QWERTY português com acentos por toque longo, maiúsculas e bloqueio,
 * números e símbolos, apagar com repetição, Enter conforme o campo e temas escolhidos na app.
 * O tema chega da app como JSON nas preferências "ponto", chave "teclado" (ver KeyboardModule).
 */
class KeyboardService : InputMethodService() {

    private data class Look(
        val bg: Int, val key: Int, val keyText: Int, val special: Int, val specialText: Int,
        val accent: Int, val accentText: Int, val border: Int, val radius: Float, val outline: Boolean,
        val dotFont: Boolean, val haptic: Boolean, val numberRow: Boolean, val height: Float
    )

    private enum class Page { LETTERS, SYMBOLS, MORE }

    private val handler = Handler(Looper.getMainLooper())
    private var look: Look = parseLook(null)
    private var lookJson: String? = null
    private var page = Page.LETTERS
    private var shift = false
    private var caps = false
    private var lastShiftTap = 0L
    private var lastSpace = 0L
    private var root: LinearLayout? = null
    private var popup: PopupWindow? = null
    private var enterLabel = "\u21B5"

    private val accents: Map<Char, String> = mapOf(
        'a' to "áàâãä", 'e' to "éêèë", 'i' to "íìî", 'o' to "óôõò", 'u' to "úüù",
        'c' to "ç", 'n' to "ñ", 'y' to "ý", 's' to "ß", 'z' to "ž"
    )
    private val topDigits = "1234567890"

    private fun dp(v: Float): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)

    private fun color(o: JSONObject?, key: String, fallback: Int): Int {
        val s = o?.optString(key, "") ?: ""
        if (s.isEmpty()) return fallback
        return try { Color.parseColor(s) } catch (e: IllegalArgumentException) { fallback }
    }

    private fun parseLook(json: String?): Look {
        val o: JSONObject? = try { if (json.isNullOrEmpty()) null else JSONObject(json) } catch (e: Exception) { null }
        val shape = o?.optString("shape", "arredondado") ?: "arredondado"
        val radius = when (shape) {
            "quadrado" -> 4f
            "pilula" -> 100f
            "contorno" -> 12f
            else -> 10f
        }
        val heightName = o?.optString("height", "normal") ?: "normal"
        return Look(
            bg = color(o, "bg", 0xFF0A0A0A.toInt()),
            key = color(o, "key", 0xFF1E1E1E.toInt()),
            keyText = color(o, "keyText", 0xFFF2F2EF.toInt()),
            special = color(o, "special", 0xFF2C2C2C.toInt()),
            specialText = color(o, "specialText", 0xFFF2F2EF.toInt()),
            accent = color(o, "accent", Ponto.RED),
            accentText = color(o, "accentText", 0xFFFFFFFF.toInt()),
            border = color(o, "border", 0x00000000),
            radius = radius,
            outline = shape == "contorno",
            dotFont = o?.optString("font", "sistema") == "ponto",
            haptic = o?.optBoolean("haptic", true) ?: true,
            numberRow = o?.optBoolean("numberRow", false) ?: false,
            height = when (heightName) { "compacto" -> 40f; "alto" -> 54f; else -> 46f }
        )
    }

    private fun readJson(): String? = try {
        Ponto.prefs(this).getString("teclado", null)
    } catch (e: Exception) { null }

    override fun onCreateInputView(): View {
        lookJson = readJson()
        look = parseLook(lookJson)
        val r = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setOnApplyWindowInsetsListener { v, insets ->
                val bottom = navBottom(insets)
                v.setPadding(v.paddingLeft, v.paddingTop, v.paddingRight, dp(6f).toInt() + bottom)
                insets
            }
        }
        root = r
        render()
        return r
    }

    @Suppress("DEPRECATION")
    private fun navBottom(insets: WindowInsets): Int =
        if (Build.VERSION.SDK_INT >= 30) insets.getInsets(WindowInsets.Type.navigationBars()).bottom else insets.systemWindowInsetBottom

    override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        val json = readJson()
        if (json != lookJson) { lookJson = json; look = parseLook(json) }
        val cls = (info?.inputType ?: 0) and InputType.TYPE_MASK_CLASS
        page = if (cls == InputType.TYPE_CLASS_NUMBER || cls == InputType.TYPE_CLASS_PHONE || cls == InputType.TYPE_CLASS_DATETIME) Page.SYMBOLS else Page.LETTERS
        caps = false
        enterLabel = labelFor(info)
        updateShiftFromCursor()
        render()
    }

    override fun onFinishInputView(finishingInput: Boolean) {
        super.onFinishInputView(finishingInput)
        dismissPopup()
        handler.removeCallbacksAndMessages(null)
    }

    private fun labelFor(info: EditorInfo?): String {
        if (info == null) return "\u21B5"
        if (info.imeOptions and EditorInfo.IME_FLAG_NO_ENTER_ACTION != 0) return "\u21B5"
        return when (info.imeOptions and EditorInfo.IME_MASK_ACTION) {
            EditorInfo.IME_ACTION_GO -> "Ir"
            EditorInfo.IME_ACTION_SEARCH -> "Pesquisar"
            EditorInfo.IME_ACTION_SEND -> "Enviar"
            EditorInfo.IME_ACTION_NEXT -> "Seguinte"
            EditorInfo.IME_ACTION_DONE -> "Concluir"
            EditorInfo.IME_ACTION_PREVIOUS -> "Anterior"
            else -> "\u21B5"
        }
    }

    // ---------- desenho ----------

    private fun background(fill: Int, pressed: Boolean): GradientDrawable = GradientDrawable().apply {
        cornerRadius = dp(look.radius)
        if (look.outline) {
            setColor(if (pressed) look.special else Color.TRANSPARENT)
            setStroke(dp(1f).toInt().coerceAtLeast(1), if (look.border != 0) look.border else look.special)
        } else {
            setColor(if (pressed) blend(fill, look.keyText, 0.18f) else fill)
            if (look.border != 0) setStroke(dp(0.8f).toInt().coerceAtLeast(1), look.border)
        }
    }

    private fun blend(a: Int, b: Int, t: Float): Int {
        val r = (Color.red(a) + (Color.red(b) - Color.red(a)) * t).toInt()
        val g = (Color.green(a) + (Color.green(b) - Color.green(a)) * t).toInt()
        val bl = (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t).toInt()
        return Color.argb(255, r, g, bl)
    }

    private enum class Kind { CHAR, SHIFT, BACK, PAGE, MORE, SPACE, ENTER }

    private class KeySpec(val label: String, val kind: Kind, val weight: Float = 1f, val value: String = label)

    private fun rows(): List<List<KeySpec>> {
        val ch = { s: String -> s.map { KeySpec(it.toString(), Kind.CHAR) } }
        val bottom = listOf(
            KeySpec(if (page == Page.LETTERS) "?123" else "ABC", Kind.PAGE, 1.5f),
            KeySpec(",", Kind.CHAR),
            KeySpec("NOTHING", Kind.SPACE, 4.6f, " "),
            KeySpec(".", Kind.CHAR),
            KeySpec(enterLabel, Kind.ENTER, 1.9f)
        )
        return when (page) {
            Page.LETTERS -> {
                val list = mutableListOf<List<KeySpec>>()
                if (look.numberRow) list.add(ch("1234567890"))
                list.add(ch("qwertyuiop"))
                list.add(ch("asdfghjklç"))
                list.add(listOf(KeySpec("\u21E7", Kind.SHIFT, 1.5f)) + ch("zxcvbnm") + listOf(KeySpec("\u232B", Kind.BACK, 1.5f)))
                list.add(bottom)
                list
            }
            Page.SYMBOLS -> listOf(
                ch("1234567890"),
                ch("@#€%&-+()/"),
                listOf(KeySpec("=\\<", Kind.MORE, 1.5f)) + ch("*\"':;!?") + listOf(KeySpec("\u232B", Kind.BACK, 1.5f)),
                bottom
            )
            Page.MORE -> listOf(
                ch("~`|^_{}[]\\"),
                ch("\$£¥¢°©®§¶="),
                listOf(KeySpec("?123", Kind.MORE, 1.5f)) + ch("<>≤≥¿¡%") + listOf(KeySpec("\u232B", Kind.BACK, 1.5f)),
                bottom
            )
        }
    }

    private fun render() {
        val r = root ?: return
        r.removeAllViews()
        r.setBackgroundColor(look.bg)
        val pad = dp(4f).toInt()
        r.setPadding(pad, dp(8f).toInt(), pad, r.paddingBottom.coerceAtLeast(dp(6f).toInt()))
        val typeface: Typeface = if (look.dotFont) Ponto.font(this) else Typeface.DEFAULT
        for (row in rows()) {
            val line = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
            val full = row.size >= 10 || row.any { it.kind != Kind.CHAR }
            if (!full) {
                // Fila mais curta (por exemplo, sem ç): centra com meio espaço de cada lado.
                line.setPadding(dp(14f).toInt(), 0, dp(14f).toInt(), 0)
            }
            for (k in row) line.addView(makeKey(k, typeface))
            r.addView(line, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(look.height + 8f).toInt()))
        }
    }

    private fun upper(s: String): String = if (shift || caps) s.uppercase() else s

    private fun makeKey(k: KeySpec, typeface: Typeface): View {
        val tv = TextView(this)
        val special = k.kind != Kind.CHAR && k.kind != Kind.SPACE
        val fill = when (k.kind) {
            Kind.ENTER -> look.accent
            Kind.SHIFT -> if (caps || shift) look.keyText else look.special
            Kind.CHAR, Kind.SPACE -> look.key
            else -> look.special
        }
        val textColor = when (k.kind) {
            Kind.ENTER -> look.accentText
            Kind.SHIFT -> if (caps || shift) look.key else look.specialText
            Kind.CHAR -> look.keyText
            Kind.SPACE -> blend(look.key, look.keyText, 0.45f)
            else -> look.specialText
        }
        tv.text = when (k.kind) {
            Kind.CHAR -> upper(k.label)
            Kind.SHIFT -> if (caps) "\u21EA" else k.label
            else -> k.label
        }
        tv.gravity = Gravity.CENTER
        tv.setTextColor(textColor)
        tv.typeface = typeface
        tv.setAllCaps(false)
        val size = when {
            k.kind == Kind.SPACE -> 12f
            k.kind == Kind.ENTER && k.label.length > 6 -> 12f
            k.kind == Kind.ENTER && k.label.length > 2 -> 14f
            special && k.label.length > 2 -> 14f
            else -> 20f
        }
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        tv.background = background(fill, false)
        tv.isHapticFeedbackEnabled = true
        tv.contentDescription = when (k.kind) {
            Kind.SHIFT -> if (caps) "Maiúsculas fixas" else "Maiúsculas"
            Kind.BACK -> "Apagar"
            Kind.SPACE -> "Espaço"
            Kind.ENTER -> if (k.label == "\u21B5") "Mudar de linha" else k.label
            Kind.PAGE -> if (page == Page.LETTERS) "Números e símbolos" else "Letras"
            Kind.MORE -> "Mais símbolos"
            Kind.CHAR -> upper(k.label)
        }
        val m = dp(3f).toInt()
        tv.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, k.weight).apply { setMargins(m, m + 1, m, m + 1) }
        tv.setOnTouchListener(KeyTouch(k, fill))
        return tv
    }

    // ---------- toque ----------

    private inner class KeyTouch(val k: KeySpec, val fill: Int) : View.OnTouchListener {
        private var longFired = false
        private var longTask: Runnable? = null

        override fun onTouch(v: View, e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    longFired = false
                    v.background = background(fill, true)
                    tick(v)
                    when (k.kind) {
                        Kind.BACK -> { deleteOne(); startRepeat() }
                        Kind.CHAR -> {
                            val base = k.label.lowercase().firstOrNull()
                            val alts = longPressOptions(base)
                            if (alts.isNotEmpty()) {
                                val t = Runnable { longFired = true; showPopup(v, alts) }
                                longTask = t
                                handler.postDelayed(t, 380)
                            }
                        }
                        Kind.SPACE -> {
                            val t = Runnable { longFired = true; showPicker() }
                            longTask = t
                            handler.postDelayed(t, 600)
                        }
                        else -> {}
                    }
                    return true
                }
                MotionEvent.ACTION_UP -> {
                    v.background = background(fill, false)
                    longTask?.let { handler.removeCallbacks(it) }
                    stopRepeat()
                    if (!longFired) onKey(k)
                    return true
                }
                MotionEvent.ACTION_CANCEL -> {
                    v.background = background(fill, false)
                    longTask?.let { handler.removeCallbacks(it) }
                    stopRepeat()
                    return true
                }
            }
            return true
        }
    }

    private fun longPressOptions(base: Char?): String {
        if (base == null || page != Page.LETTERS) return ""
        val acc = accents[base] ?: ""
        val idx = "qwertyuiop".indexOf(base)
        val digit = if (idx >= 0 && !look.numberRow) topDigits[idx].toString() else ""
        return acc + digit
    }

    private fun tick(v: View) {
        if (!look.haptic) return
        try { v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) } catch (e: Exception) {}
    }

    private val repeat = object : Runnable {
        override fun run() {
            deleteOne()
            handler.postDelayed(this, 55)
        }
    }

    private fun startRepeat() { handler.postDelayed(repeat, 420) }
    private fun stopRepeat() { handler.removeCallbacks(repeat) }

    private fun deleteOne() {
        val ic = currentInputConnection ?: return
        val selected = ic.getSelectedText(0)
        if (!selected.isNullOrEmpty()) ic.commitText("", 1)
        else sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL)
        updateShiftFromCursor(rerender = true)
    }

    private fun onKey(k: KeySpec) {
        val ic = currentInputConnection
        when (k.kind) {
            Kind.CHAR -> commit(upper(k.value))
            Kind.SPACE -> {
                val now = SystemClock.uptimeMillis()
                val before = ic?.getTextBeforeCursor(2, 0)?.toString() ?: ""
                if (page == Page.LETTERS && now - lastSpace < 450 && before.length == 2 && before[1] == ' ' && before[0].isLetterOrDigit()) {
                    ic?.deleteSurroundingText(1, 0)
                    commit(". ")
                    lastSpace = 0L
                } else {
                    commit(" ")
                    lastSpace = now
                }
            }
            Kind.ENTER -> enter()
            Kind.SHIFT -> {
                val now = SystemClock.uptimeMillis()
                if (caps) { caps = false; shift = false }
                else if (shift && now - lastShiftTap < 320) { caps = true }
                else shift = !shift
                lastShiftTap = now
                render()
            }
            Kind.PAGE -> { page = if (page == Page.LETTERS) Page.SYMBOLS else Page.LETTERS; render() }
            Kind.MORE -> { page = if (page == Page.MORE) Page.SYMBOLS else Page.MORE; render() }
            Kind.BACK -> {}
        }
    }

    private fun commit(s: String) {
        val ic = currentInputConnection ?: return
        ic.commitText(s, 1)
        if (shift && !caps) shift = false
        updateShiftFromCursor(rerender = true)
    }

    private fun enter() {
        val ic = currentInputConnection ?: return
        val info = currentInputEditorInfo
        val multi = info != null && (info.inputType and InputType.TYPE_TEXT_FLAG_MULTI_LINE) != 0
        val action = (info?.imeOptions ?: 0) and EditorInfo.IME_MASK_ACTION
        val noAction = info == null || (info.imeOptions and EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0 ||
            action == EditorInfo.IME_ACTION_NONE || action == EditorInfo.IME_ACTION_UNSPECIFIED
        if (noAction || multi && action == EditorInfo.IME_ACTION_UNSPECIFIED) {
            sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER)
        } else {
            ic.performEditorAction(action)
        }
        updateShiftFromCursor(rerender = true)
    }

    /** Maiúscula automática no início de frase, conforme o campo pede. */
    private fun updateShiftFromCursor(rerender: Boolean = false) {
        if (caps || page != Page.LETTERS) return
        val ic = currentInputConnection ?: return
        val type = currentInputEditorInfo?.inputType ?: 0
        val want = type != 0 && ic.getCursorCapsMode(type) != 0
        if (want != shift) {
            shift = want
            if (rerender) render()
        }
    }

    // ---------- janela de acentos ----------

    private fun showPopup(anchor: View, options: String) {
        dismissPopup()
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            val pad = dp(4f).toInt()
            setPadding(pad, pad, pad, pad)
            background = GradientDrawable().apply {
                cornerRadius = dp(16f)
                setColor(look.special)
                setStroke(dp(0.8f).toInt().coerceAtLeast(1), blend(look.special, look.keyText, 0.25f))
            }
        }
        val w = dp(42f).toInt()
        val h = dp(look.height + 4f).toInt()
        for (c in options) {
            val label = upper(c.toString())
            val tv = TextView(this).apply {
                text = label
                gravity = Gravity.CENTER
                setTextColor(look.keyText)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
                contentDescription = label
                background = GradientDrawable().apply { cornerRadius = dp(12f); setColor(Color.TRANSPARENT) }
                setOnClickListener { v -> tick(v); dismissPopup(); commit(label) }
            }
            bar.addView(tv, LinearLayout.LayoutParams(w, h))
        }
        val pw = PopupWindow(bar, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, false).apply {
            isOutsideTouchable = true
            isTouchable = true
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            isClippingEnabled = false
        }
        val loc = IntArray(2)
        anchor.getLocationInWindow(loc)
        val total = w * options.length + dp(8f).toInt()
        val screenW = resources.displayMetrics.widthPixels
        val x = (loc[0] + anchor.width / 2 - total / 2).coerceIn(dp(4f).toInt(), (screenW - total - dp(4f).toInt()).coerceAtLeast(0))
        val y = loc[1] - h - dp(14f).toInt()
        try {
            pw.showAtLocation(anchor, Gravity.NO_GRAVITY, x, y)
            popup = pw
        } catch (e: Exception) {
            // Sem janela (por exemplo, a fechar o teclado): escreve a primeira opção.
            commit(upper(options.first().toString()))
        }
    }

    private fun dismissPopup() {
        try { popup?.dismiss() } catch (e: Exception) {}
        popup = null
    }

    private fun showPicker() {
        try {
            val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
            imm.showInputMethodPicker()
        } catch (e: Exception) {}
    }
}
