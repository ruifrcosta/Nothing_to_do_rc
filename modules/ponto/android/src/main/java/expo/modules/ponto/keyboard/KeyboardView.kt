package expo.modules.ponto.keyboard

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Bundle
import android.text.TextPaint
import android.text.TextUtils
import android.util.TypedValue
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityNodeProvider
import expo.modules.ponto.Ponto
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Vista única do teclado: faixa de sugestões e ferramentas por cima, teclas por baixo, balão da tecla
 * premida e janela de acentos desenhados por cima. Tudo num Canvas, com Paint e geometria em cache,
 * sem criar objectos durante o toque. O serviço (KeyboardService) recebe as acções pela interface Host.
 */
@SuppressLint("ViewConstructor")
class KeyboardView(ctx: Context, private val host: Host) : View(ctx) {

    interface Host {
        fun onPress(key: KeyDef)
        fun onRelease(key: KeyDef)
        fun onKey(key: KeyDef, choice: String?)
        /** Toque longo sem janela de opções (espaço, Shift). Devolve verdadeiro se o tratou. */
        fun onLongPress(key: KeyDef): Boolean
        fun onSpaceSwipe(steps: Int)
        fun onDeleteSwipe(words: Int, done: Boolean)
        fun onSuggestion(index: Int)
        fun onTool(tool: Tool)
        fun onOneHanded(mode: String)
        fun onToolsToggled()
        fun onMessageTap()
        fun spaceSwipeEnabled(): Boolean
        fun deleteSwipeEnabled(): Boolean
    }

    enum class Tool(val label: String) {
        EMOJI("Emojis"), CLIPBOARD("Área de transferência"), VOICE("Escrever por voz"),
        ONE_HANDED("Teclado de uma mão"), SETTINGS("Definições do teclado")
    }

    enum class Shift { OFF, ON, LOCKED }

    private enum class Mode { NONE, KEY, POPUP, SPACE_SWIPE, DELETE_SWIPE, STRIP, SIDE, CONSUMED }

    // ---------- medidas ----------
    private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)
    private fun sp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, v, resources.displayMetrics)

    private val stripH = dp(44f)
    private val padX = dp(3f)
    private val padTop = dp(2f)
    private val padBottom = dp(4f)
    private val gapX = dp(6f)
    private val gapY = dp(9f)
    private val slop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat()
    private val swipeStep = dp(11f)
    private val deleteStep = dp(26f)

    // ---------- estado ----------
    private var layoutDef: LayoutDef = Layouts.build(LayoutOptions())
    private var palette: Palette = Palette(0xFF0A0A0A.toInt(), 0xFF1E1E1E.toInt(), 0xFFF2F2EF.toInt(), 0xFF2C2C2C.toInt(), 0xFFF2F2EF.toInt(), Ponto.RED, -1, 0, 9f, false)
    private var rowHeight = dp(54f)
    private var preview = true
    private var oneHanded = "off"
    private var grid: KeyGrid? = null
    var shift = Shift.OFF
        private set
    private var enterLabel: String? = null
    private var slots = arrayOfNulls<String>(3)
    private var slotText = arrayOfNulls<String>(3)
    private var slotAuto = false
    private var tools: List<Tool> = listOf(Tool.EMOJI, Tool.VOICE, Tool.ONE_HANDED, Tool.SETTINGS)
    private var showTools = true
    private var message: String? = null

    // Toque.
    private var mode = Mode.NONE
    private var pointerId = -1
    private var downX = 0f; private var downY = 0f
    private var keyIndex = -1
    private var downIndex = -1
    private var stripIndex = -1
    private var popupOptions: List<String> = emptyList()
    private var popupIndex = 0
    private val popupRect = RectF()
    private var popupCell = 0f
    private var swipeSent = 0
    private var deleteWords = 0
    private var pressedIndex = -1

    private val longPress = Runnable { onLongPressTimeout() }

    // ---------- desenho em cache ----------
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val icon = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val label = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; typeface = Typeface.DEFAULT }
    private val small = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val stripPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(16f) }
    private val stripBold = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(16f); typeface = Typeface.DEFAULT_BOLD }
    private val spacePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(13f) }
    private val rect = RectF()
    private val path = Path()
    private val boundsTmp = Rect()

    init {
        isHapticFeedbackEnabled = true
        isSoundEffectsEnabled = false
        contentDescription = "Teclado NOTHING"
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
        try { spacePaint.typeface = Ponto.font(ctx) } catch (e: Exception) {}
    }

    // ---------- configuração ----------

    fun configure(layout: LayoutDef, palette: Palette, settings: KbSettings, enterLabel: String?) {
        val oldHeight = preferredHeight()
        val oldOneHanded = oneHanded
        this.layoutDef = layout
        this.palette = palette
        this.enterLabel = enterLabel
        this.preview = settings.preview
        this.oneHanded = settings.oneHanded
        val land = resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val base = when (settings.height) { "compacto" -> 48f; "alto" -> 60f; else -> 54f } * (if (land) 0.76f else 1f)
        // Altura igual em letras e símbolos: as filas dividem a altura das letras (com ou sem fila de números).
        rowHeight = if (layout.numeric) dp(base * 1.12f) else dp(base) * (if (settings.numberRow) 5 else 4) / layout.rows.size
        applyColors()
        cancelTouch()
        rebuildGrid()
        if (preferredHeight() != oldHeight || oldOneHanded != oneHanded) requestLayout()
        invalidate()
    }

    fun setShift(s: Shift) {
        if (s == shift) return
        shift = s
        invalidate()
    }

    fun setEnterLabel(l: String?) { if (l != enterLabel) { enterLabel = l; invalidate() } }

    /** Sugestões: items[0] vai para o meio. auto: a do meio será aplicada ao escrever espaço. */
    fun setSuggestions(items: List<String>, auto: Boolean) {
        slots[0] = items.getOrNull(1); slots[1] = items.getOrNull(0); slots[2] = items.getOrNull(2)
        slotAuto = auto && items.isNotEmpty()
        showTools = items.isEmpty()
        message = null
        prepareSlots()
        invalidate()
    }

    fun setTools(list: List<Tool>) { tools = list; invalidate() }

    fun toggleTools() { showTools = !showTools || slots.all { it == null }; message = null; invalidate() }

    fun setMessage(text: String?) { message = text; invalidate() }

    private fun prepareSlots() {
        val w = cellWidth() - dp(8f)
        for (i in 0..2) {
            val s = slots[i]
            slotText[i] = if (s == null) null else TextUtils.ellipsize(s, if (i == 1 && slotAuto) stripBold else stripPaint, max(w, 1f), TextUtils.TruncateAt.END).toString()
        }
    }

    private fun applyColors() {
        label.color = palette.keyText
        small.color = palette.hint
        stripPaint.color = palette.keyText
        stripBold.color = palette.keyText
        spacePaint.color = Palette.blend(palette.key, palette.keyText, 0.45f)
    }

    private fun keysWidth(): Float = if (oneHanded == "off") width.toFloat() else width * 0.82f
    private fun keysOffset(): Float = if (oneHanded == "right") width * 0.18f else 0f

    private fun rebuildGrid() {
        val w = if (width > 0) width.toFloat() else resources.displayMetrics.widthPixels.toFloat()
        val kw = if (oneHanded == "off") w else w * 0.82f
        val off = if (oneHanded == "right") w * 0.18f else 0f
        grid = KeyGrid(layoutDef, kw, rowHeight, gapX, gapY, padX, stripH + padTop, off)
        prepareSlots()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec).let { if (it > 0) it else resources.displayMetrics.widthPixels }
        val h = (stripH + padTop + layoutDef.rows.size * rowHeight + padBottom).toInt()
        setMeasuredDimension(w, h)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        rebuildGrid()
    }

    fun preferredHeight(): Int = (stripH + padTop + layoutDef.rows.size * rowHeight + padBottom).toInt()

    // ---------- desenho ----------

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(palette.bg)
        drawStrip(canvas)
        val g = grid ?: return
        for (i in g.keys.indices) drawKey(canvas, g.keys[i], i == pressedIndex)
        if (oneHanded != "off") drawSide(canvas)
        if (mode == Mode.KEY && preview && pressedIndex >= 0) {
            val k = g.keys[pressedIndex]
            if (k.def.code == KeyCode.CHAR) drawPreview(canvas, k)
        }
        if (mode == Mode.POPUP) drawPopup(canvas)
    }

    private fun cellWidth(): Float = (max(width, 1).toFloat() - stripH) / 3f

    private fun drawStrip(canvas: Canvas) {
        val cy = stripH / 2f
        // Botão das ferramentas: três pontos.
        fill.color = if (showTools && slots.any { it != null }) palette.accent else palette.hint
        val r = dp(2.2f)
        val cx = stripH / 2f
        canvas.drawCircle(cx - dp(7f), cy, r, fill)
        canvas.drawCircle(cx, cy, r, fill)
        canvas.drawCircle(cx + dp(7f), cy, r, fill)
        val msg = message
        if (msg != null) {
            val t = TextUtils.ellipsize(msg, stripPaint, width - stripH * 1.5f, TextUtils.TruncateAt.END).toString()
            stripPaint.color = palette.keyText
            canvas.drawText(t, stripH + (width - stripH) / 2f, baseline(stripPaint, cy), stripPaint)
            return
        }
        if (showTools) {
            val n = tools.size
            if (n == 0) return
            val cw = (width - stripH) / n.toFloat()
            for ((i, t) in tools.withIndex()) {
                val x = stripH + cw * i + cw / 2f
                if (mode == Mode.STRIP && stripIndex == 10 + i) {
                    fill.color = palette.pressedKey
                    canvas.drawCircle(x, cy, dp(18f), fill)
                }
                drawTool(canvas, t, x, cy, dp(20f))
            }
            return
        }
        val cw = cellWidth()
        for (i in 0..2) {
            val text = slotText[i] ?: continue
            val x = stripH + cw * i + cw / 2f
            if (mode == Mode.STRIP && stripIndex == i) {
                fill.color = palette.pressedKey
                rect.set(x - cw / 2f + dp(3f), dp(5f), x + cw / 2f - dp(3f), stripH - dp(5f))
                canvas.drawRoundRect(rect, dp(10f), dp(10f), fill)
            }
            val p = if (i == 1 && slotAuto) stripBold else stripPaint
            p.color = palette.keyText
            canvas.drawText(text, x, baseline(p, cy), p)
            if (i == 1 && slotAuto) {
                fill.color = palette.accent
                canvas.drawCircle(x, stripH - dp(6f), dp(2f), fill)
            }
        }
        fill.color = palette.divider
        canvas.drawRect(stripH + cw - dp(0.5f), dp(14f), stripH + cw + dp(0.5f), stripH - dp(14f), fill)
        canvas.drawRect(stripH + 2 * cw - dp(0.5f), dp(14f), stripH + 2 * cw + dp(0.5f), stripH - dp(14f), fill)
    }

    private fun baseline(p: Paint, cy: Float): Float = cy - (p.descent() + p.ascent()) / 2f

    private var keyBg = 0
    private var keyFg = 0

    /** Cores da tecla em keyBg e keyFg (sem criar objectos ao desenhar). */
    private fun keyColors(k: KeyDef, pressed: Boolean) {
        when {
            k.code == KeyCode.ENTER -> { keyBg = if (pressed) Palette.blend(palette.accent, palette.accentText, 0.25f) else palette.accent; keyFg = palette.accentText }
            k.code == KeyCode.SHIFT && shift != Shift.OFF -> { keyBg = palette.keyText; keyFg = palette.key }
            k.special -> { keyBg = if (pressed) palette.pressedSpecial else palette.special; keyFg = palette.specialText }
            else -> { keyBg = if (pressed) palette.pressedKey else palette.key; keyFg = palette.keyText }
        }
    }

    private fun drawKey(canvas: Canvas, p: PlacedKey, pressed: Boolean) {
        val k = p.def
        keyColors(k, pressed)
        val bg = keyBg; val fg = keyFg
        rect.set(p.left, p.top, p.right, p.bottom)
        val radius = min(dp(palette.radiusDp), rect.height() / 2f)
        if (palette.outline && k.code != KeyCode.ENTER) {
            if (pressed) { fill.color = palette.special; canvas.drawRoundRect(rect, radius, radius, fill) }
            stroke.color = if (palette.border != 0) palette.border else palette.special
            stroke.strokeWidth = max(1f, dp(1f))
            canvas.drawRoundRect(rect, radius, radius, stroke)
        } else {
            fill.color = bg
            canvas.drawRoundRect(rect, radius, radius, fill)
            if (palette.border != 0) {
                stroke.color = palette.border; stroke.strokeWidth = max(1f, dp(0.8f))
                canvas.drawRoundRect(rect, radius, radius, stroke)
            }
        }
        val cx = p.centerX; val cy = p.centerY
        val upper = shift != Shift.OFF
        when (k.code) {
            KeyCode.CHAR -> {
                val t = if (upper && layoutDef.letters) k.upperLabel else k.label
                label.color = fg
                label.textSize = if (layoutDef.numeric) sp(24f) else if (t.length > 1) sp(17f) else sp(22f)
                label.typeface = Typeface.DEFAULT
                canvas.drawText(t, cx, baseline(label, if (k.hint != null && layoutDef.numeric) cy - dp(5f) else cy), label)
                val h = k.hint
                if (h != null) {
                    small.color = palette.hint
                    if (layoutDef.numeric) {
                        small.textSize = sp(10f)
                        canvas.drawText(h, cx, cy + dp(13f), small)
                    } else {
                        small.textSize = sp(10f)
                        canvas.drawText(h, p.right - dp(7f), p.top + dp(12f), small)
                    }
                } else if (k.popup.isNotEmpty() && !layoutDef.numeric && k.popup[0] == POPUP_EMOJI) {
                    drawSmiley(canvas, p.right - dp(8f), p.top + dp(9f), dp(7f), palette.hint)
                }
            }
            KeyCode.TEXT -> {
                label.color = fg; label.textSize = sp(15f); label.typeface = Typeface.DEFAULT
                canvas.drawText(k.label, cx, baseline(label, cy), label)
            }
            KeyCode.SPACE -> {
                if (!layoutDef.numeric) canvas.drawText("NOTHING", cx, baseline(spacePaint, cy), spacePaint)
                else drawSpaceBar(canvas, cx, cy, dp(14f), fg)
            }
            KeyCode.SHIFT -> drawShift(canvas, cx, cy, dp(18f), fg)
            KeyCode.DELETE -> drawDelete(canvas, cx, cy, dp(22f), fg)
            KeyCode.ENTER -> {
                val l = enterLabel
                if (l == null) drawEnter(canvas, cx, cy, dp(20f), fg)
                else {
                    label.color = fg; label.typeface = Typeface.DEFAULT_BOLD
                    label.textSize = sp(14f)
                    val max = p.width - dp(8f)
                    while (label.measureText(l) > max && label.textSize > sp(9f)) label.textSize -= sp(1f)
                    canvas.drawText(l, cx, baseline(label, cy), label)
                }
            }
            KeyCode.SWITCH_IME -> drawGlobe(canvas, cx, cy, dp(18f), fg)
            KeyCode.EMOJI -> drawSmiley(canvas, cx, cy, dp(18f), fg)
            else -> {
                label.color = fg; label.textSize = sp(15f); label.typeface = Typeface.DEFAULT
                canvas.drawText(k.label, cx, baseline(label, cy), label)
            }
        }
    }

    private fun drawPreview(canvas: Canvas, p: PlacedKey) {
        val w = max(p.width + dp(10f), dp(44f))
        val h = min(p.height * 1.25f, p.bottom - dp(2f))
        val bottom = p.top + p.height * 0.15f
        val top = max(dp(1f), bottom - h)
        rect.set(p.centerX - w / 2f, top, p.centerX + w / 2f, bottom)
        if (rect.left < dp(1f)) rect.offset(dp(1f) - rect.left, 0f)
        if (rect.right > width - dp(1f)) rect.offset(width - dp(1f) - rect.right, 0f)
        fill.color = palette.special
        canvas.drawRoundRect(rect, dp(12f), dp(12f), fill)
        val t = if (shift != Shift.OFF && layoutDef.letters) p.def.upperLabel else p.def.label
        label.color = palette.specialText; label.textSize = sp(28f); label.typeface = Typeface.DEFAULT
        canvas.drawText(t, rect.centerX(), baseline(label, rect.centerY()), label)
    }

    private fun drawPopup(canvas: Canvas) {
        fill.color = palette.special
        canvas.drawRoundRect(popupRect, dp(14f), dp(14f), fill)
        stroke.color = palette.divider; stroke.strokeWidth = max(1f, dp(0.8f))
        canvas.drawRoundRect(popupRect, dp(14f), dp(14f), stroke)
        val upper = shift != Shift.OFF
        for ((i, o) in popupOptions.withIndex()) {
            val l = popupRect.left + popupCell * i
            rect.set(l + dp(3f), popupRect.top + dp(3f), l + popupCell - dp(3f), popupRect.bottom - dp(3f))
            val sel = i == popupIndex
            if (sel) { fill.color = palette.accent; canvas.drawRoundRect(rect, dp(10f), dp(10f), fill) }
            val color = if (sel) palette.accentText else palette.specialText
            if (o == POPUP_EMOJI) { drawSmiley(canvas, rect.centerX(), rect.centerY(), dp(18f), color); continue }
            label.color = color
            label.textSize = if (o.length > 2) sp(15f) else sp(22f)
            label.typeface = Typeface.DEFAULT
            canvas.drawText(if (upper && layoutDef.letters) o.uppercase() else o, rect.centerX(), baseline(label, rect.centerY()), label)
        }
    }

    private fun sideRect(out: RectF) {
        val top = stripH + padTop
        val bottom = height - padBottom
        if (oneHanded == "left") out.set(width * 0.82f, top, width.toFloat(), bottom) else out.set(0f, top, width * 0.18f, bottom)
    }

    private fun drawSide(canvas: Canvas) {
        sideRect(rect)
        val cx = rect.centerX()
        val a = rect.top + rect.height() * 0.3f
        val b = rect.top + rect.height() * 0.7f
        val s = dp(18f)
        icon.color = palette.keyText; icon.strokeWidth = dp(1.8f)
        // Passar para o outro lado: seta.
        val dir = if (oneHanded == "left") 1f else -1f
        canvas.drawLine(cx - s / 2f * dir, a, cx + s / 2f * dir, a, icon)
        canvas.drawLine(cx + s / 2f * dir, a, cx + s / 4f * dir, a - s / 4f, icon)
        canvas.drawLine(cx + s / 2f * dir, a, cx + s / 4f * dir, a + s / 4f, icon)
        // Voltar ao teclado inteiro: rectângulo com setas para fora.
        rect.set(cx - s / 2f, b - s / 3f, cx + s / 2f, b + s / 3f)
        canvas.drawRoundRect(rect, dp(3f), dp(3f), icon)
        canvas.drawLine(cx - s / 4f, b, cx + s / 4f, b, icon)
    }

    // ---------- ícones (linhas simples, à maneira do NOTHING) ----------

    private fun drawShift(c: Canvas, cx: Float, cy: Float, s: Float, color: Int) {
        path.reset()
        val h = s / 2f
        path.moveTo(cx, cy - h)
        path.lineTo(cx + h, cy)
        path.lineTo(cx + h * 0.45f, cy)
        path.lineTo(cx + h * 0.45f, cy + h * 0.6f)
        path.lineTo(cx - h * 0.45f, cy + h * 0.6f)
        path.lineTo(cx - h * 0.45f, cy)
        path.lineTo(cx - h, cy)
        path.close()
        if (shift != Shift.OFF) { fill.color = color; c.drawPath(path, fill) }
        else { icon.color = color; icon.strokeWidth = dp(1.6f); c.drawPath(path, icon) }
        if (shift == Shift.LOCKED) {
            fill.color = color
            c.drawRect(cx - h * 0.45f, cy + h * 0.8f, cx + h * 0.45f, cy + h, fill)
        }
    }

    private fun drawDelete(c: Canvas, cx: Float, cy: Float, s: Float, color: Int) {
        val w = s / 2f; val h = s * 0.34f
        path.reset()
        path.moveTo(cx - w, cy)
        path.lineTo(cx - w * 0.45f, cy - h)
        path.lineTo(cx + w, cy - h)
        path.lineTo(cx + w, cy + h)
        path.lineTo(cx - w * 0.45f, cy + h)
        path.close()
        icon.color = color; icon.strokeWidth = dp(1.6f)
        c.drawPath(path, icon)
        val x0 = cx + w * 0.05f; val d = h * 0.45f
        c.drawLine(x0 - d, cy - d, x0 + d, cy + d, icon)
        c.drawLine(x0 - d, cy + d, x0 + d, cy - d, icon)
    }

    private fun drawEnter(c: Canvas, cx: Float, cy: Float, s: Float, color: Int) {
        val h = s / 2f
        icon.color = color; icon.strokeWidth = dp(1.8f)
        c.drawLine(cx + h, cy - h * 0.6f, cx + h, cy + h * 0.2f, icon)
        c.drawLine(cx + h, cy + h * 0.2f, cx - h, cy + h * 0.2f, icon)
        c.drawLine(cx - h, cy + h * 0.2f, cx - h * 0.5f, cy - h * 0.25f, icon)
        c.drawLine(cx - h, cy + h * 0.2f, cx - h * 0.5f, cy + h * 0.65f, icon)
    }

    private fun drawGlobe(c: Canvas, cx: Float, cy: Float, s: Float, color: Int) {
        val r = s / 2f
        icon.color = color; icon.strokeWidth = dp(1.5f)
        c.drawCircle(cx, cy, r, icon)
        c.drawLine(cx - r, cy, cx + r, cy, icon)
        rect.set(cx - r * 0.45f, cy - r, cx + r * 0.45f, cy + r)
        c.drawOval(rect, icon)
    }

    private fun drawSpaceBar(c: Canvas, cx: Float, cy: Float, s: Float, color: Int) {
        icon.color = color; icon.strokeWidth = dp(1.6f)
        c.drawLine(cx - s, cy - s * 0.1f, cx - s, cy + s * 0.3f, icon)
        c.drawLine(cx - s, cy + s * 0.3f, cx + s, cy + s * 0.3f, icon)
        c.drawLine(cx + s, cy + s * 0.3f, cx + s, cy - s * 0.1f, icon)
    }

    private fun drawSmiley(c: Canvas, cx: Float, cy: Float, s: Float, color: Int) {
        val r = s / 2f
        icon.color = color; icon.strokeWidth = max(1f, s / 12f)
        c.drawCircle(cx, cy, r, icon)
        fill.color = color
        c.drawCircle(cx - r * 0.35f, cy - r * 0.2f, max(1f, r * 0.11f), fill)
        c.drawCircle(cx + r * 0.35f, cy - r * 0.2f, max(1f, r * 0.11f), fill)
        rect.set(cx - r * 0.5f, cy - r * 0.2f, cx + r * 0.5f, cy + r * 0.55f)
        c.drawArc(rect, 20f, 140f, false, icon)
    }

    private fun drawTool(c: Canvas, t: Tool, cx: Float, cy: Float, s: Float) {
        val color = palette.keyText
        icon.color = color; icon.strokeWidth = dp(1.6f)
        val h = s / 2f
        when (t) {
            Tool.EMOJI -> drawSmiley(c, cx, cy, s, color)
            Tool.CLIPBOARD -> {
                rect.set(cx - h * 0.75f, cy - h * 0.8f, cx + h * 0.75f, cy + h)
                c.drawRoundRect(rect, dp(2.5f), dp(2.5f), icon)
                rect.set(cx - h * 0.35f, cy - h, cx + h * 0.35f, cy - h * 0.6f)
                c.drawRoundRect(rect, dp(1.5f), dp(1.5f), icon)
                c.drawLine(cx - h * 0.4f, cy - h * 0.1f, cx + h * 0.4f, cy - h * 0.1f, icon)
                c.drawLine(cx - h * 0.4f, cy + h * 0.35f, cx + h * 0.2f, cy + h * 0.35f, icon)
            }
            Tool.VOICE -> {
                rect.set(cx - h * 0.35f, cy - h, cx + h * 0.35f, cy + h * 0.25f)
                c.drawRoundRect(rect, h * 0.35f, h * 0.35f, icon)
                rect.set(cx - h * 0.7f, cy - h * 0.6f, cx + h * 0.7f, cy + h * 0.6f)
                c.drawArc(rect, 0f, 180f, false, icon)
                c.drawLine(cx, cy + h * 0.6f, cx, cy + h, icon)
            }
            Tool.ONE_HANDED -> {
                rect.set(cx - h * 0.55f, cy - h, cx + h * 0.55f, cy + h)
                c.drawRoundRect(rect, dp(3f), dp(3f), icon)
                rect.set(cx - h * 0.3f, cy, cx + h * 0.3f, cy + h * 0.6f)
                fill.color = color
                c.drawRoundRect(rect, dp(1.5f), dp(1.5f), fill)
            }
            Tool.SETTINGS -> {
                for (i in 0..2) {
                    val y = cy - h * 0.6f + i * h * 0.6f
                    c.drawLine(cx - h, y, cx + h, y, icon)
                    val kx = cx + (if (i == 1) -h * 0.35f else h * 0.35f)
                    fill.color = palette.bg
                    c.drawCircle(kx, y, h * 0.22f, fill)
                    c.drawCircle(kx, y, h * 0.22f, icon)
                }
            }
        }
    }

    // ---------- toque ----------

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> startPointer(e, 0)
            MotionEvent.ACTION_POINTER_DOWN -> {
                // Escrita rápida: o segundo dedo confirma a tecla do primeiro e começa a sua.
                if (mode == Mode.KEY) finishKey(commit = true)
                if (mode == Mode.NONE) startPointer(e, e.actionIndex)
            }
            MotionEvent.ACTION_MOVE -> {
                val i = e.findPointerIndex(pointerId)
                if (i >= 0) movePointer(e.getX(i), e.getY(i))
            }
            MotionEvent.ACTION_POINTER_UP -> if (e.getPointerId(e.actionIndex) == pointerId) endPointer(e.getX(e.actionIndex), e.getY(e.actionIndex))
            MotionEvent.ACTION_UP -> if (e.getPointerId(e.actionIndex) == pointerId) endPointer(e.x, e.y) else cancelTouch()
            MotionEvent.ACTION_CANCEL -> cancelTouch()
        }
        return true
    }

    private fun startPointer(e: MotionEvent, index: Int) {
        val x = e.getX(index); val y = e.getY(index)
        pointerId = e.getPointerId(index)
        downX = x; downY = y
        if (y < stripH) {
            mode = Mode.STRIP
            stripIndex = stripHit(x)
            invalidate()
            return
        }
        if (oneHanded != "off") {
            sideRect(rect)
            if (rect.contains(x, y)) { mode = Mode.SIDE; return }
        }
        val g = grid ?: return
        val idx = g.find(x, y)
        if (idx < 0) return
        mode = Mode.KEY
        keyIndex = idx; downIndex = idx; pressedIndex = idx
        val k = g.keys[idx].def
        host.onPress(k)
        val delay = when {
            k.code == KeyCode.SPACE -> 500L
            k.code == KeyCode.SHIFT -> 450L
            k.popup.isNotEmpty() -> 300L
            else -> -1L
        }
        if (delay > 0) postDelayed(longPress, delay)
        invalidate()
    }

    private fun stripHit(x: Float): Int {
        if (x < stripH) return 100
        if (message != null) return 101
        if (showTools) {
            val n = tools.size
            if (n == 0) return -1
            return 10 + ((x - stripH) / ((width - stripH) / n.toFloat())).toInt().coerceIn(0, n - 1)
        }
        return ((x - stripH) / cellWidth()).toInt().coerceIn(0, 2)
    }

    private fun movePointer(x: Float, y: Float) {
        val g = grid ?: return
        when (mode) {
            Mode.KEY -> {
                val k = g.keys[downIndex].def
                val dx = x - downX
                if (k.code == KeyCode.SPACE && abs(dx) > slop * 1.5f && host.spaceSwipeEnabled()) {
                    removeCallbacks(longPress)
                    mode = Mode.SPACE_SWIPE; swipeSent = 0; pressedIndex = downIndex
                    invalidate()
                    return
                }
                if (k.code == KeyCode.DELETE && dx < -slop * 2f && host.deleteSwipeEnabled()) {
                    removeCallbacks(longPress)
                    host.onRelease(k)
                    mode = Mode.DELETE_SWIPE; deleteWords = 0
                    movePointer(x, y)
                    return
                }
                if (abs(dx) > slop || abs(y - downY) > slop) {
                    val idx = g.find(x, max(y, stripH + padTop))
                    if (idx != keyIndex && g.keys[idx].def.code == KeyCode.CHAR && k.code == KeyCode.CHAR) {
                        removeCallbacks(longPress)
                        keyIndex = idx; pressedIndex = idx
                        if (g.keys[idx].def.popup.isNotEmpty()) postDelayed(longPress, 300L)
                        invalidate()
                    }
                }
            }
            Mode.POPUP -> {
                if (popupOptions.isEmpty()) return
                val i = ((x - popupRect.left) / popupCell).toInt().coerceIn(0, popupOptions.size - 1)
                if (i != popupIndex) { popupIndex = i; invalidate() }
            }
            Mode.SPACE_SWIPE -> {
                val steps = ((x - downX) / swipeStep).toInt()
                if (steps != swipeSent) { host.onSpaceSwipe(steps - swipeSent); swipeSent = steps }
            }
            Mode.DELETE_SWIPE -> {
                val dist = downX - x - slop * 2f
                val n = if (dist < 0) 0 else 1 + (dist / deleteStep).toInt()
                if (n != deleteWords) { deleteWords = n; host.onDeleteSwipe(n, false) }
            }
            else -> {}
        }
    }

    private fun endPointer(x: Float, y: Float) {
        removeCallbacks(longPress)
        val g = grid
        when (mode) {
            Mode.KEY -> finishKey(commit = true)
            Mode.POPUP -> {
                val k = g?.keys?.getOrNull(downIndex)?.def
                val choice = popupOptions.getOrNull(popupIndex)
                resetTouch()
                if (k != null && choice != null) host.onKey(k, choice)
                if (k != null) host.onRelease(k)
            }
            Mode.SPACE_SWIPE -> { val k = g?.keys?.getOrNull(downIndex)?.def; resetTouch(); if (k != null) host.onRelease(k) }
            Mode.DELETE_SWIPE -> { val n = deleteWords; resetTouch(); host.onDeleteSwipe(n, true) }
            Mode.STRIP -> {
                val hit = if (y < stripH + dp(12f)) stripHit(x) else -1
                val same = hit == stripIndex
                resetTouch()
                if (same) when {
                    hit == 100 -> { toggleTools(); host.onToolsToggled() }
                    hit == 101 -> host.onMessageTap()
                    hit in 10..19 -> tools.getOrNull(hit - 10)?.let { host.onTool(it) }
                    hit in 0..2 -> {
                        // Faixa: posição 1 é a sugestão principal (índice 0).
                        val idx = when (hit) { 1 -> 0; 0 -> 1; else -> 2 }
                        if (slots[hit] != null) host.onSuggestion(idx)
                    }
                }
            }
            Mode.SIDE -> {
                resetTouch()
                sideRect(rect)
                if (rect.contains(x, y)) {
                    val upper = y < rect.top + rect.height() / 2f
                    host.onOneHanded(if (!upper) "off" else if (oneHanded == "left") "right" else "left")
                }
            }
            Mode.CONSUMED -> { val k = g?.keys?.getOrNull(downIndex)?.def; resetTouch(); if (k != null) host.onRelease(k) }
            else -> resetTouch()
        }
    }

    private fun finishKey(commit: Boolean) {
        removeCallbacks(longPress)
        val g = grid ?: run { resetTouch(); return }
        val idx = keyIndex
        val k = g.keys.getOrNull(idx)?.def
        val down = g.keys.getOrNull(downIndex)?.def
        resetTouch()
        if (commit && k != null) host.onKey(k, null)
        if (down != null) host.onRelease(down)
    }

    private fun onLongPressTimeout() {
        val g = grid ?: return
        if (mode != Mode.KEY) return
        val p = g.keys.getOrNull(keyIndex) ?: return
        val k = p.def
        if (k.popup.isNotEmpty()) {
            openPopup(p)
            return
        }
        if (host.onLongPress(k)) { mode = Mode.CONSUMED; pressedIndex = -1; invalidate() }
    }

    private fun openPopup(p: PlacedKey) {
        popupOptions = p.def.popup
        popupIndex = 0
        popupCell = max(p.width, dp(36f)).coerceAtMost((width - dp(8f)) / popupOptions.size)
        val total = popupCell * popupOptions.size
        val h = min(p.height, dp(52f))
        var left = p.centerX - popupCell / 2f
        if (left + total > width - dp(4f)) left = width - dp(4f) - total
        if (left < dp(4f)) left = dp(4f)
        val top = max(dp(2f), p.top - h - dp(6f))
        popupRect.set(left, top, left + total, top + h)
        mode = Mode.POPUP
        pressedIndex = keyIndex
        performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
        invalidate()
    }

    private fun resetTouch() {
        mode = Mode.NONE
        pointerId = -1
        keyIndex = -1; downIndex = -1; pressedIndex = -1; stripIndex = -1
        popupOptions = emptyList()
        invalidate()
    }

    fun cancelTouch() {
        removeCallbacks(longPress)
        val g = grid
        val k = if (downIndex >= 0) g?.keys?.getOrNull(downIndex)?.def else null
        val wasDeleteSwipe = mode == Mode.DELETE_SWIPE
        resetTouch()
        if (wasDeleteSwipe) host.onDeleteSwipe(0, true)
        if (k != null) host.onRelease(k)
    }

    override fun onDetachedFromWindow() {
        cancelTouch()
        super.onDetachedFromWindow()
    }

    // ---------- acessibilidade: cada tecla é um botão virtual; com o TalkBack escreve ao levantar o dedo ----------

    private val a11y = object : AccessibilityNodeProvider() {
        @Suppress("DEPRECATION")
        override fun createAccessibilityNodeInfo(virtualViewId: Int): AccessibilityNodeInfo? {
            val g = grid
            if (virtualViewId == HOST_VIEW_ID) {
                val info = AccessibilityNodeInfo.obtain(this@KeyboardView)
                onInitializeAccessibilityNodeInfo(info)
                if (g != null) for (i in g.keys.indices) info.addChild(this@KeyboardView, i)
                for (i in 0..2) if (!showTools && slots[i] != null) info.addChild(this@KeyboardView, 1000 + i)
                return info
            }
            val info = AccessibilityNodeInfo.obtain(this@KeyboardView, virtualViewId)
            info.packageName = context.packageName
            info.className = "android.widget.Button"
            info.setParent(this@KeyboardView)
            info.setSource(this@KeyboardView, virtualViewId)
            info.isEnabled = true
            info.isClickable = true
            info.addAction(AccessibilityNodeInfo.ACTION_CLICK)
            if (a11yFocus == virtualViewId) {
                info.isAccessibilityFocused = true
                info.addAction(AccessibilityNodeInfo.ACTION_CLEAR_ACCESSIBILITY_FOCUS)
            } else {
                info.addAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS)
            }
            if (virtualViewId >= 1000) {
                val i = virtualViewId - 1000
                val cw = cellWidth()
                boundsTmp.set((stripH + cw * i).toInt(), 0, (stripH + cw * (i + 1)).toInt(), stripH.toInt())
                info.contentDescription = "Sugestão: " + (slots.getOrNull(i) ?: "")
            } else {
                val p = g?.keys?.getOrNull(virtualViewId) ?: return null
                boundsTmp.set(p.left.toInt(), p.top.toInt(), p.right.toInt(), p.bottom.toInt())
                info.contentDescription = describe(p.def)
            }
            info.setBoundsInParent(boundsTmp)
            val loc = IntArray(2)
            getLocationOnScreen(loc)
            boundsTmp.offset(loc[0], loc[1])
            info.setBoundsInScreen(boundsTmp)
            return info
        }

        override fun performAction(virtualViewId: Int, action: Int, arguments: Bundle?): Boolean {
            if (virtualViewId == HOST_VIEW_ID) return performAccessibilityAction(action, arguments)
            when (action) {
                AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS -> {
                    if (a11yFocus == virtualViewId) return false
                    a11yFocus = virtualViewId
                    sendA11y(virtualViewId, AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)
                    return true
                }
                AccessibilityNodeInfo.ACTION_CLEAR_ACCESSIBILITY_FOCUS -> {
                    if (a11yFocus != virtualViewId) return false
                    a11yFocus = Int.MIN_VALUE
                    sendA11y(virtualViewId, AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUS_CLEARED)
                    return true
                }
            }
            if (action != AccessibilityNodeInfo.ACTION_CLICK) return false
            if (virtualViewId >= 1000) {
                val i = virtualViewId - 1000
                host.onSuggestion(when (i) { 1 -> 0; 0 -> 1; else -> 2 })
                return true
            }
            val k = grid?.keys?.getOrNull(virtualViewId)?.def ?: return false
            host.onPress(k); host.onKey(k, null); host.onRelease(k)
            return true
        }
    }

    private var a11yFocus = Int.MIN_VALUE

    override fun getAccessibilityNodeProvider(): AccessibilityNodeProvider = a11y

    private var hoverIndex = -1

    override fun dispatchHoverEvent(event: MotionEvent): Boolean {
        val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        if (am == null || !am.isTouchExplorationEnabled) return super.dispatchHoverEvent(event)
        val g = grid ?: return true
        when (event.actionMasked) {
            MotionEvent.ACTION_HOVER_ENTER, MotionEvent.ACTION_HOVER_MOVE -> {
                val idx = if (event.y < stripH) -1 else g.find(event.x, event.y)
                if (idx != hoverIndex) {
                    if (hoverIndex >= 0) sendA11y(hoverIndex, AccessibilityEvent.TYPE_VIEW_HOVER_EXIT)
                    hoverIndex = idx
                    if (idx >= 0) sendA11y(idx, AccessibilityEvent.TYPE_VIEW_HOVER_ENTER)
                }
            }
            MotionEvent.ACTION_HOVER_EXIT -> {
                val idx = hoverIndex
                hoverIndex = -1
                if (idx >= 0) {
                    sendA11y(idx, AccessibilityEvent.TYPE_VIEW_HOVER_EXIT)
                    val k = g.keys.getOrNull(idx)?.def
                    if (k != null) { host.onPress(k); host.onKey(k, null); host.onRelease(k) }
                }
            }
        }
        return true
    }

    @Suppress("DEPRECATION")
    private fun sendA11y(virtualId: Int, type: Int) {
        val text = if (virtualId >= 1000) "Sugestão: " + (slots.getOrNull(virtualId - 1000) ?: "")
        else describe(grid?.keys?.getOrNull(virtualId)?.def ?: return)
        val ev = AccessibilityEvent.obtain(type)
        ev.packageName = context.packageName
        ev.className = "android.widget.Button"
        ev.contentDescription = text
        ev.setSource(this, virtualId)
        ev.isEnabled = true
        parent?.requestSendAccessibilityEvent(this, ev)
    }

    private fun describe(k: KeyDef): String = when (k.code) {
        KeyCode.CHAR -> if (shift != Shift.OFF && layoutDef.letters) k.upperLabel else k.label
        KeyCode.TEXT -> k.label
        KeyCode.SHIFT -> when (shift) { Shift.LOCKED -> "Maiúsculas fixas"; Shift.ON -> "Maiúscula ligada"; else -> "Maiúsculas" }
        KeyCode.DELETE -> "Apagar"
        KeyCode.ENTER -> enterLabel ?: "Mudar de linha"
        KeyCode.SPACE -> "Espaço"
        KeyCode.TO_SYMBOLS -> "Números e símbolos"
        KeyCode.TO_LETTERS -> "Letras"
        KeyCode.TO_MORE -> "Mais símbolos"
        KeyCode.EMOJI -> "Emojis"
        KeyCode.SWITCH_IME -> "Mudar de teclado"
    }
}
