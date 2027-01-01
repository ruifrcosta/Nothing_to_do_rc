package expo.modules.ponto.keyboard

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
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
import android.view.animation.AnimationUtils
import expo.modules.ponto.Lingua
import expo.modules.ponto.Ponto
import expo.modules.ponto.R
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Vista única do teclado: barra de ferramentas (opcional, pode ser fechada), faixa de sugestões, teclas,
 * balão da tecla premida, janela de acentos, teclas de cursor, rasto do deslize e a linha fina de cima
 * (deslize e voz). Tudo num Canvas, com Paint, geometria e textos em cache, sem criar objectos durante o toque.
 * O serviço (KeyboardService) recebe as acções pela interface Host.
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
        fun onEmojiSuggestion()
        fun onClipSuggestion()
        fun onTool(tool: Tool)
        fun onOneHanded(mode: String)
        fun onToolsToggled()
        fun onToolbarCollapsed(collapsed: Boolean)
        fun onMessageTap()
        /** O dedo começou a deslizar pelas letras. */
        fun onGlideStart()
        /** O dedo levantou no fim de um deslize. Devolve falso se não houve palavra (o teclado escreve a tecla). */
        fun onGlide(path: GlidePath): Boolean
        fun onEdit(action: EditAction)
        fun spaceSwipeEnabled(): Boolean
        fun deleteSwipeEnabled(): Boolean
        fun glideEnabled(): Boolean
        /** Pesquisa de emojis: a seta da faixa sai da pesquisa. */
        fun onEmojiSearchExit() {}
        /** Pesquisa de emojis: escolheu o resultado index. */
        fun onEmojiSearchPick(index: Int) {}
    }

    /** res: the name read aloud, from res/values (Portuguese) or res/values-en, docs/I18N.md. */
    enum class Tool(val res: Int) {
        EMOJI(R.string.kb_tool_emoji), CLIPBOARD(R.string.kb_tool_clipboard), CURSOR(R.string.kb_tool_cursor), VOICE(R.string.kb_tool_voice),
        ONE_HANDED(R.string.kb_tool_one_handed), SETTINGS(R.string.kb_tool_settings)
    }

    /** Acções das teclas de cursor. repeat: repete enquanto o dedo fica em cima. */
    enum class EditAction(val res: Int, val repeat: Boolean = false) {
        HOME(R.string.kb_edit_home), UP(R.string.kb_edit_up, true), END(R.string.kb_edit_end), SELECT_ALL(R.string.kb_edit_select_all),
        LEFT(R.string.kb_edit_left, true), SELECT(R.string.kb_edit_select), RIGHT(R.string.kb_edit_right, true), COPY(R.string.kb_edit_copy),
        WORD_LEFT(R.string.kb_edit_word_left, true), DOWN(R.string.kb_edit_down, true), WORD_RIGHT(R.string.kb_edit_word_right, true), PASTE(R.string.kb_edit_paste),
        BACK(0), CUT(R.string.kb_edit_cut), DELETE(R.string.kb_edit_delete, true)
    }

    /** Text in the chosen language (Lingua, docs/I18N.md). */
    private fun str(id: Int, vararg args: Any): String = Lingua.s(context, id, *args)

    private fun labelOf(a: EditAction): String = if (a == EditAction.BACK) "ABC" else str(a.res)

    enum class Shift { OFF, ON, LOCKED }

    private enum class Mode { NONE, KEY, POPUP, SPACE_SWIPE, DELETE_SWIPE, STRIP, BAR, SIDE, CONSUMED, GLIDE, EDIT }

    // ---------- medidas ----------
    private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)
    private fun sp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, v, resources.displayMetrics)

    private val stripH = dp(44f)
    private val toolbarH = dp(40f)
    private val padX = dp(4f)
    private val padTop = dp(2f)
    private val padBottom = dp(5f)
    private val gapX = dp(6f)
    private val gapY = dp(8f)
    private val slop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat()
    private val swipeStep = dp(11f)
    private val deleteStep = dp(26f)

    // ---------- estado ----------
    private var layoutDef: LayoutDef = Layouts.build(LayoutOptions())
    private var palette: Palette = Palette(0xFF0A0A0A.toInt(), 0xFF1E1E1E.toInt(), 0xFFF2F2EF.toInt(), 0xFF2C2C2C.toInt(), 0xFFF2F2EF.toInt(), Ponto.RED, -1, 0, 9f, false)
    private var rowHeight = dp(54f)
    private var preview = true
    private var oneHanded = "off"
    private var trailOn = true
    private var dotMatrix = true
    private var barOn = false
    private var grid: KeyGrid? = null
    var shift = Shift.OFF
        private set
    private var enterLabel: String? = null
    private var enterSize = 0f
    private val slots = arrayOfNulls<String>(3)
    private val slotText = arrayOfNulls<String>(3)
    private var slotAuto = false
    private var emojiSlot: String? = null
    private var clipChip: String? = null
    private var clipChipText: String? = null
    private var clipChipWidth = 0f
    private var tools: List<Tool> = listOf(Tool.EMOJI, Tool.VOICE, Tool.ONE_HANDED, Tool.SETTINGS)
    private var showTools = true
    private var message: String? = null
    private var messageText: String? = null
    private var editMode = false
    private var editSelect = false

    // Toque.
    private var mode = Mode.NONE
    private var pointerId = -1
    private var downX = 0f; private var downY = 0f
    private var keyIndex = -1
    private var downIndex = -1
    private var stripIndex = -1
    private var popupOptions: List<String> = emptyList()
    private var popupUpper: List<String> = emptyList()
    private var popupIndex = 0
    private val popupRect = RectF()
    private var popupCell = 0f
    private var swipeSent = 0
    private var deleteWords = 0
    private var pressedIndex = -1
    private var editIndex = -1

    // Animação ao largar uma tecla: a cor de premida desvanece.
    private var fadeIndex = -1
    private var fadeStart = 0L

    // Deslize: traço normalizado para o descodificador e rasto em píxeis para desenhar.
    private val glidePath = GlidePath()
    private val trailX = FloatArray(TRAIL)
    private val trailY = FloatArray(TRAIL)
    private var trailHead = 0
    private var trailCount = 0
    private var trailFadeStart = 0L
    private var glideStartDist = dp(40f)

    // Linha fina de cima: deslize (segue o dedo) e voz (cresce com o som).
    private var voiceOn = false
    private var voiceLevel = 0f
    private var lineX = 0f

    private val longPress = Runnable { onLongPressTimeout() }
    private val editRepeat = object : Runnable {
        override fun run() {
            val a = EDIT_CELLS.getOrNull(editIndex) ?: return
            if (mode != Mode.EDIT || !a.repeat) return
            host.onEdit(a)
            postDelayed(this, 55L)
        }
    }

    // ---------- desenho em cache ----------
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val icon = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val trailPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val label = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; typeface = Typeface.DEFAULT }
    private val small = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val editPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(14f) }
    private val stripPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(16f) }
    private val stripBold = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(16f); typeface = Typeface.DEFAULT_BOLD }
    private val emojiPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(22f) }
    private val spacePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = sp(13f) }
    private val doto: Typeface? = try { Ponto.font(ctx) } catch (e: Exception) { null }
    private val rect = RectF()
    private val path = Path()
    private val boundsTmp = Rect()
    private val editRects = FloatArray(EDIT_CELLS.size * 4)

    init {
        isHapticFeedbackEnabled = true
        isSoundEffectsEnabled = false
        contentDescription = str(R.string.kb_teclado)
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    }

    // ---------- configuração ----------

    /** Aplica disposição, cores e definições. barVisible: a barra de ferramentas está aberta. */
    fun configure(layout: LayoutDef, palette: Palette, settings: KbSettings, enterLabel: String?, barVisible: Boolean = false) {
        val oldHeight = preferredHeight()
        val oldOneHanded = oneHanded
        this.layoutDef = layout
        this.palette = palette
        this.enterLabel = enterLabel
        this.preview = settings.preview
        this.oneHanded = settings.oneHanded
        this.trailOn = settings.glideTrail
        this.barOn = barVisible
        this.dotMatrix = settings.dotMatrix
        val land = resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val base = settings.rowDp * KeySizing.rowScale(resources.configuration.smallestScreenWidthDp, land)
        // Altura igual em letras e símbolos: as filas dividem a altura das letras (com ou sem fila de números).
        rowHeight = if (layout.numeric) dp(base * 1.12f) else dp(base) * (if (settings.numberRow) 5 else 4) / layout.rows.size
        if (layout.numeric) editMode = false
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

    fun setEnterLabel(l: String?) { if (l != enterLabel) { enterLabel = l; computeEnterSize(); invalidate() } }

    /** Sugestões: items[0] vai para o meio. auto: a do meio será aplicada ao escrever espaço. emoji: vai para a direita. */
    fun setSuggestions(items: List<String>, auto: Boolean, emoji: String? = null) {
        slots[0] = items.getOrNull(1); slots[1] = items.getOrNull(0); slots[2] = items.getOrNull(2)
        emojiSlot = emoji
        slotAuto = auto && items.isNotEmpty()
        showTools = items.isEmpty() && emoji == null
        message = null; messageText = null
        prepareSlots()
        invalidate()
    }

    /** Texto copiado há pouco, mostrado na faixa para colar com um toque (null para tirar). */
    fun setClipChip(text: String?) {
        if (text == clipChip) return
        clipChip = text
        prepareSlots()
        invalidate()
    }

    fun setTools(list: List<Tool>) { tools = list; invalidate() }

    fun toggleTools() { showTools = !showTools || (slots.all { it == null } && emojiSlot == null); message = null; messageText = null; invalidate() }

    fun setMessage(text: String?) { message = text; prepareMessage(); invalidate() }

    // Pesquisa de emojis: a faixa mostra a pesquisa (com o Cursor) e os emojis que batem; null fora da pesquisa.
    private var searchQuery: String? = null
    private var searchResults: List<String> = emptyList()
    private var searchShown: String = ""

    /** Entra, actualiza ou sai (query null) da pesquisa de emojis. */
    fun setEmojiSearch(query: String?, results: List<String>) {
        searchQuery = query
        searchResults = results
        searchShown = if (query == null) "" else TextUtils.ellipsize(if (query.isEmpty()) str(R.string.kb_procurar_emoji) else query, stripPaint, width * 0.32f, TextUtils.TruncateAt.START).toString()
        invalidate()
    }

    val inEmojiSearch: Boolean get() = searchQuery != null

    private fun searchQueryWidth(): Float = min(width * 0.36f, stripPaint.measureText(searchShown) + dp(22f))
    private fun searchCell(): Float = dp(46f)
    private fun searchFirstX(): Float = stripH + searchQueryWidth() + dp(4f)

    /** Teclas de cursor no lugar das letras. */
    fun setEditMode(on: Boolean) {
        if (on == editMode) return
        cancelTouch()
        editMode = on
        if (!on) editSelect = false
        invalidate()
    }

    val inEditMode: Boolean get() = editMode

    fun setEditSelect(on: Boolean) { if (on != editSelect) { editSelect = on; invalidate() } }

    /** Voz: liga a linha fina de cima; level de 0 a 1 faz a linha crescer com o som. */
    fun setVoice(on: Boolean, level: Float = 0f) {
        voiceOn = on
        voiceLevel = level.coerceIn(0f, 1f)
        invalidate()
    }

    private fun prepareSlots() {
        val w = cellWidth() - dp(8f)
        for (i in 0..2) {
            val s = slots[i]
            slotText[i] = if (s == null) null else TextUtils.ellipsize(s, if (i == 1 && slotAuto) stripBold else stripPaint, max(w, 1f), TextUtils.TruncateAt.END).toString()
        }
        val c = clipChip
        clipChipText = if (c == null) null else TextUtils.ellipsize(c.replace('\n', ' '), stripPaint, max(width * 0.6f, 1f), TextUtils.TruncateAt.END).toString()
        clipChipWidth = clipChipText?.let { stripPaint.measureText(it) } ?: 0f
    }

    private fun prepareMessage() {
        val m = message
        messageText = if (m == null) null else TextUtils.ellipsize(m, stripPaint, max(width - stripLeft() * 1.5f, 1f), TextUtils.TruncateAt.END).toString()
    }

    private fun applyColors() {
        label.color = palette.keyText
        small.color = palette.hint
        stripPaint.color = palette.keyText
        stripBold.color = palette.keyText
        editPaint.color = palette.keyText
        spacePaint.color = Palette.blend(palette.key, palette.keyText, 0.45f)
        val face = if (dotMatrix && doto != null) doto else null
        spacePaint.typeface = face ?: Typeface.DEFAULT
        spacePaint.textSize = if (face != null) sp(14f) else sp(12f)
        spacePaint.letterSpacing = if (face != null) 0.08f else 0.2f
        stripPaint.typeface = face ?: Typeface.DEFAULT
        stripBold.typeface = if (face != null) Typeface.create(face, Typeface.BOLD) else Typeface.DEFAULT_BOLD
        stripPaint.textSize = if (face != null) sp(17f) else sp(16f)
        stripBold.textSize = stripPaint.textSize
    }

    private fun barH(): Float = if (barOn) toolbarH else 0f
    private fun stripTop(): Float = barH()
    private fun stripBottom(): Float = barH() + stripH
    private fun stripLeft(): Float = if (barOn) 0f else stripH
    private fun keysTop(): Float = stripBottom() + padTop

    private fun rebuildGrid() {
        val w = if (width > 0) width.toFloat() else resources.displayMetrics.widthPixels.toFloat()
        // Ecrãs largos: área das teclas ao centro (KeySizing); os toques nas margens contam para as teclas das pontas.
        val margin = if (oneHanded == "off") KeySizing.marginPx(w, resources.displayMetrics.density) else 0f
        val kw = if (oneHanded == "off") w - 2f * margin else w * 0.82f
        val off = if (oneHanded == "right") w * 0.18f else margin
        val g = KeyGrid(layoutDef, kw, rowHeight, gapX, gapY, padX, keysTop(), off)
        grid = g
        glideStartDist = g.unit * 0.9f
        // Teclas de cursor: grelha de 4 por 4 na área das teclas.
        val left = off + padX; val right = off + kw - padX
        val top = keysTop(); val bottom = top + layoutDef.rows.size * rowHeight
        val cw = (right - left) / 4f; val ch = (bottom - top) / 4f
        for (i in EDIT_CELLS.indices) {
            val col = EDIT_COL[i]; val row = EDIT_ROW[i]; val span = EDIT_SPAN[i]
            editRects[i * 4] = left + col * cw + gapX / 2f
            editRects[i * 4 + 1] = top + row * ch + gapY / 2f
            editRects[i * 4 + 2] = left + (col + span) * cw - gapX / 2f
            editRects[i * 4 + 3] = top + (row + 1) * ch - gapY / 2f
        }
        computeEnterSize()
        prepareSlots()
        prepareMessage()
    }

    /** Tamanho da letra do Enter para caber na tecla, calculado ao configurar e não ao desenhar. */
    private fun computeEnterSize() {
        val l = enterLabel ?: return
        val k = grid?.firstOf(KeyCode.ENTER) ?: return
        label.typeface = Typeface.DEFAULT_BOLD
        var size = sp(14f)
        label.textSize = size
        val max = k.width - dp(8f)
        while (label.measureText(l) > max && size > sp(9f)) { size -= sp(1f); label.textSize = size }
        enterSize = size
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec).let { if (it > 0) it else resources.displayMetrics.widthPixels }
        setMeasuredDimension(w, preferredHeight())
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        rebuildGrid()
    }

    /** Altura da vista: igual em todas as páginas do mesmo campo, para a janela do teclado não saltar. */
    fun preferredHeight(): Int = (barH() + stripH + padTop + layoutDef.rows.size * rowHeight + padBottom).toInt()

    // ---------- desenho ----------

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(palette.bg)
        val now = AnimationUtils.currentAnimationTimeMillis()
        var animating = false
        if (barOn) drawBar(canvas)
        drawStrip(canvas)
        val g = grid ?: return
        if (editMode) drawEdit(canvas)
        else {
            val fadeT = if (fadeIndex >= 0) ((now - fadeStart).toFloat() / FADE_MS).coerceIn(0f, 1f) else 1f
            if (fadeT >= 1f) fadeIndex = -1 else animating = true
            for (i in g.keys.indices) drawKey(canvas, g.keys[i], i == pressedIndex, if (i == fadeIndex) 1f - fadeT else 0f)
        }
        if (oneHanded != "off") drawSide(canvas)
        if (mode == Mode.KEY && preview && pressedIndex >= 0 && !editMode) {
            val k = g.keys[pressedIndex]
            if (k.def.code == KeyCode.CHAR) drawPreview(canvas, k)
        }
        if (mode == Mode.POPUP) drawPopup(canvas)
        if (trailCount > 1 && trailOn) animating = drawTrail(canvas, now) || animating
        if (mode == Mode.GLIDE || voiceOn) { drawLine(canvas, now); animating = animating || voiceOn }
        if (animating) postInvalidateOnAnimation()
    }

    private fun cellWidth(): Float = (max(width, 1).toFloat() - stripLeft()) / 3f

    /** Linha fina de cima, à maneira das luzes Glyph: fraca em toda a largura e um troço forte que segue o dedo ou a voz. */
    private fun drawLine(canvas: Canvas, now: Long) {
        val h = dp(2f)
        val c = palette.line
        fill.color = Color.argb(70, Color.red(c), Color.green(c), Color.blue(c))
        canvas.drawRect(0f, 0f, width.toFloat(), h, fill)
        fill.color = c
        if (mode == Mode.GLIDE) {
            val half = dp(36f)
            canvas.drawRect(max(0f, lineX - half), 0f, min(width.toFloat(), lineX + half), h, fill)
        } else {
            // Voz: largura com o som e um pulsar lento enquanto está calado.
            val pulse = 0.06f + 0.04f * kotlin.math.sin(now / 260.0).toFloat()
            val half = width * max(pulse, voiceLevel) / 2f
            canvas.drawRect(width / 2f - half, 0f, width / 2f + half, h, fill)
        }
    }

    private fun drawTrail(canvas: Canvas, now: Long): Boolean {
        var alphaMul = 1f
        if (mode != Mode.GLIDE) {
            alphaMul = 1f - (now - trailFadeStart).toFloat() / TRAIL_FADE_MS
            if (alphaMul <= 0f) { trailCount = 0; return false }
        }
        val c = palette.line
        val n = trailCount
        for (i in 1 until n) {
            val a = (trailHead - n + i - 1 + TRAIL) % TRAIL
            val b = (trailHead - n + i + TRAIL) % TRAIL
            val f = i.toFloat() / n
            trailPaint.strokeWidth = dp(1.5f) + dp(3.5f) * f
            trailPaint.color = Color.argb((210 * f * alphaMul).toInt().coerceIn(0, 255), Color.red(c), Color.green(c), Color.blue(c))
            canvas.drawLine(trailX[a], trailY[a], trailX[b], trailY[b], trailPaint)
        }
        return mode != Mode.GLIDE
    }

    private fun drawBar(canvas: Canvas) {
        val n = tools.size + 1
        val cw = width / n.toFloat()
        val cy = toolbarH / 2f
        for (i in 0 until n) {
            val x = cw * i + cw / 2f
            if (mode == Mode.BAR && stripIndex == i) {
                fill.color = palette.pressedKey
                canvas.drawCircle(x, cy, dp(17f), fill)
            }
            if (i < tools.size) {
                val t = tools[i]
                val active = (t == Tool.CURSOR && editMode) || (t == Tool.ONE_HANDED && oneHanded != "off")
                if (active) { fill.color = palette.accent; canvas.drawCircle(x, toolbarH - dp(5f), dp(2f), fill) }
                drawTool(canvas, t, x, cy, dp(19f))
            } else drawChevron(canvas, x, cy, dp(14f), palette.hint, up = true)
        }
        fill.color = palette.divider
        canvas.drawRect(dp(12f), toolbarH - dp(0.5f), width - dp(12f), toolbarH + dp(0.5f), fill)
    }

    private fun drawStrip(canvas: Canvas) {
        val top = stripTop()
        val cy = top + stripH / 2f
        val left = stripLeft()
        if (searchQuery != null) { drawSearchStrip(canvas, top, cy); return }
        if (!barOn) {
            // Botão das ferramentas: três pontos.
            fill.color = if (showTools && (slots.any { it != null } || emojiSlot != null)) palette.accent else palette.hint
            val r = dp(2.2f)
            val cx = stripH / 2f
            canvas.drawCircle(cx - dp(7f), cy, r, fill)
            canvas.drawCircle(cx, cy, r, fill)
            canvas.drawCircle(cx + dp(7f), cy, r, fill)
        }
        val msg = messageText
        if (msg != null) {
            stripPaint.color = palette.keyText
            canvas.drawText(msg, left + (width - left) / 2f, baseline(stripPaint, cy), stripPaint)
            return
        }
        val hasSuggestions = slots.any { it != null } || emojiSlot != null
        if (showTools && !barOn) {
            val n = tools.size
            if (n == 0) return
            val cw = (width - left) / n.toFloat()
            for (i in tools.indices) {
                val t = tools[i]
                val x = left + cw * i + cw / 2f
                if (mode == Mode.STRIP && stripIndex == 10 + i) {
                    fill.color = palette.pressedKey
                    canvas.drawCircle(x, cy, dp(18f), fill)
                }
                drawTool(canvas, t, x, cy, dp(20f))
            }
            return
        }
        if (!hasSuggestions) {
            val clip = clipChipText ?: return
            // Texto copiado há pouco: pastilha para colar.
            val w = min(width - dp(24f), clipChipWidth + dp(48f))
            rect.set(width / 2f - w / 2f, top + dp(7f), width / 2f + w / 2f, top + stripH - dp(7f))
            fill.color = if (mode == Mode.STRIP && stripIndex == 200) palette.pressedKey else palette.key
            canvas.drawRoundRect(rect, rect.height() / 2f, rect.height() / 2f, fill)
            drawClipIcon(canvas, rect.left + dp(18f), cy, dp(14f), palette.hint)
            stripPaint.color = palette.keyText
            canvas.drawText(clip, rect.centerX() + dp(10f), baseline(stripPaint, cy), stripPaint)
            return
        }
        val cw = cellWidth()
        for (i in 0..2) {
            val x = left + cw * i + cw / 2f
            val emoji = if (i == 2) emojiSlot else null
            val text = slotText[i]
            if (emoji == null && text == null) continue
            if (mode == Mode.STRIP && stripIndex == i) {
                fill.color = palette.pressedKey
                rect.set(x - cw / 2f + dp(3f), top + dp(5f), x + cw / 2f - dp(3f), top + stripH - dp(5f))
                canvas.drawRoundRect(rect, dp(10f), dp(10f), fill)
            }
            if (emoji != null) { canvas.drawText(emoji, x, baseline(emojiPaint, cy), emojiPaint); continue }
            val p = if (i == 1 && slotAuto) stripBold else stripPaint
            p.color = palette.keyText
            canvas.drawText(text!!, x, baseline(p, cy), p)
            if (i == 1 && slotAuto) {
                fill.color = palette.accent
                canvas.drawCircle(x, top + stripH - dp(6f), dp(2f), fill)
            }
        }
        fill.color = palette.divider
        canvas.drawRect(left + cw - dp(0.5f), top + dp(14f), left + cw + dp(0.5f), top + stripH - dp(14f), fill)
        canvas.drawRect(left + 2 * cw - dp(0.5f), top + dp(14f), left + 2 * cw + dp(0.5f), top + stripH - dp(14f), fill)
    }

    private fun baseline(p: Paint, cy: Float): Float = cy - (p.descent() + p.ascent()) / 2f

    /** Faixa da pesquisa de emojis: seta para sair, o texto com o Cursor na cor de destaque e os emojis encontrados. */
    private fun drawSearchStrip(canvas: Canvas, top: Float, cy: Float) {
        if (mode == Mode.STRIP && stripIndex == 300) { fill.color = palette.pressedKey; canvas.drawCircle(stripH / 2f, cy, dp(17f), fill) }
        drawArrow(canvas, stripH / 2f, cy, dp(14f), palette.keyText, -1f, 0f, false)
        val qx = stripH
        val qw = searchQueryWidth()
        rect.set(qx, top + dp(7f), qx + qw, top + stripH - dp(7f))
        fill.color = palette.key
        canvas.drawRoundRect(rect, rect.height() / 2f, rect.height() / 2f, fill)
        val empty = searchQuery.isNullOrEmpty()
        stripPaint.color = if (empty) palette.hint else palette.keyText
        val tw = stripPaint.measureText(searchShown)
        val tx = rect.left + dp(10f) + tw / 2f
        canvas.drawText(searchShown, tx, baseline(stripPaint, cy), stripPaint)
        // O Cursor do FDAIE marca onde se escreve.
        fill.color = palette.accent
        val cxCur = if (empty) rect.left + dp(8f) else rect.left + dp(10f) + tw + dp(3f)
        val ch = rect.height() * 0.5f
        canvas.drawRoundRect(cxCur - dp(1f), cy - ch / 2f, cxCur + dp(1f), cy + ch / 2f, dp(1f), dp(1f), fill)
        val cw = searchCell()
        var x = searchFirstX()
        for ((i, e) in searchResults.withIndex()) {
            if (x + cw > width) break
            if (mode == Mode.STRIP && stripIndex == 400 + i) {
                fill.color = palette.pressedKey
                rect.set(x + dp(2f), top + dp(5f), x + cw - dp(2f), top + stripH - dp(5f))
                canvas.drawRoundRect(rect, dp(10f), dp(10f), fill)
            }
            canvas.drawText(e, x + cw / 2f, baseline(emojiPaint, cy), emojiPaint)
            x += cw
        }
        if (searchResults.isEmpty() && !empty) {
            small.color = palette.hint
            canvas.drawText(str(R.string.kb_sem_emojis), searchFirstX() + dp(4f), baseline(small, cy), small.apply { textAlign = Paint.Align.LEFT })
            small.textAlign = Paint.Align.CENTER
        }
    }

    private var keyBg = 0
    private var keyFg = 0

    /** Cores da tecla em keyBg e keyFg (sem criar objectos ao desenhar). fade: resto da cor de premida (0 a 1). */
    private fun keyColors(k: KeyDef, pressed: Boolean, fade: Float) {
        when {
            k.code == KeyCode.ENTER -> { keyBg = if (pressed) Palette.blend(palette.accent, palette.accentText, 0.25f) else palette.accent; keyFg = palette.accentText }
            k.code == KeyCode.SHIFT && shift != Shift.OFF -> { keyBg = palette.keyText; keyFg = palette.key }
            k.special -> {
                keyBg = if (pressed) palette.pressedSpecial else if (fade > 0f) Palette.blend(palette.special, palette.pressedSpecial, fade) else palette.special
                keyFg = palette.specialText
            }
            else -> {
                keyBg = if (pressed) palette.pressedKey else if (fade > 0f) Palette.blend(palette.key, palette.pressedKey, fade) else palette.key
                keyFg = palette.keyText
            }
        }
    }

    private fun drawKey(canvas: Canvas, p: PlacedKey, pressed: Boolean, fade: Float) {
        val k = p.def
        keyColors(k, pressed, fade)
        val bg = keyBg; val fg = keyFg
        // Tecla premida encolhe um pouco: resposta visível sem animação pesada.
        val inset = if (pressed) dp(1.2f) else 0f
        rect.set(p.left + inset, p.top + inset, p.right - inset, p.bottom - inset)
        val radius = min(dp(palette.radiusDp), rect.height() / 2f)
        if (palette.outline && k.code != KeyCode.ENTER) {
            if (pressed || fade > 0f) { fill.color = if (pressed) palette.special else Palette.blend(palette.bg, palette.special, fade); canvas.drawRoundRect(rect, radius, radius, fill) }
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
                    small.textSize = sp(10f)
                    if (layoutDef.numeric) canvas.drawText(h, cx, cy + dp(13f), small)
                    else canvas.drawText(h, p.right - dp(7f), p.top + dp(12f), small)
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
                    label.textSize = if (enterSize > 0f) enterSize else sp(14f)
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

    private fun drawEdit(canvas: Canvas) {
        val radius = dp(palette.radiusDp)
        for (i in EDIT_CELLS.indices) {
            val a = EDIT_CELLS[i]
            rect.set(editRects[i * 4], editRects[i * 4 + 1], editRects[i * 4 + 2], editRects[i * 4 + 3])
            val pressed = mode == Mode.EDIT && editIndex == i
            val on = a == EditAction.SELECT && editSelect
            fill.color = when {
                on -> palette.accent
                pressed -> palette.pressedSpecial
                a == EditAction.BACK || a == EditAction.DELETE -> palette.special
                else -> palette.key
            }
            val r = min(radius, rect.height() / 2f)
            canvas.drawRoundRect(rect, r, r, fill)
            val fg = if (on) palette.accentText else palette.keyText
            val cx = rect.centerX(); val cy = rect.centerY(); val s = dp(16f)
            when (a) {
                EditAction.UP -> drawArrow(canvas, cx, cy, s, fg, 0f, -1f, false)
                EditAction.DOWN -> drawArrow(canvas, cx, cy, s, fg, 0f, 1f, false)
                EditAction.LEFT -> drawArrow(canvas, cx, cy, s, fg, -1f, 0f, false)
                EditAction.RIGHT -> drawArrow(canvas, cx, cy, s, fg, 1f, 0f, false)
                EditAction.WORD_LEFT -> drawArrow(canvas, cx, cy, s, fg, -1f, 0f, true)
                EditAction.WORD_RIGHT -> drawArrow(canvas, cx, cy, s, fg, 1f, 0f, true)
                EditAction.DELETE -> drawDelete(canvas, cx, cy, dp(22f), fg)
                else -> {
                    editPaint.color = fg
                    editPaint.typeface = if (a == EditAction.BACK) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
                    canvas.drawText(labelOf(a), cx, baseline(editPaint, cy), editPaint)
                }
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
        val upper = shift != Shift.OFF && layoutDef.letters
        val list = if (upper) popupUpper else popupOptions
        for (i in list.indices) {
            val o = list[i]
            val l = popupRect.left + popupCell * i
            rect.set(l + dp(3f), popupRect.top + dp(3f), l + popupCell - dp(3f), popupRect.bottom - dp(3f))
            val sel = i == popupIndex
            if (sel) { fill.color = palette.accent; canvas.drawRoundRect(rect, dp(10f), dp(10f), fill) }
            val color = if (sel) palette.accentText else palette.specialText
            if (popupOptions[i] == POPUP_EMOJI) { drawSmiley(canvas, rect.centerX(), rect.centerY(), dp(18f), color); continue }
            label.color = color
            label.textSize = if (o.length > 2) sp(15f) else sp(22f)
            label.typeface = Typeface.DEFAULT
            canvas.drawText(o, rect.centerX(), baseline(label, rect.centerY()), label)
        }
    }

    private fun sideRect(out: RectF) {
        val top = keysTop()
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

    private fun drawChevron(c: Canvas, cx: Float, cy: Float, s: Float, color: Int, up: Boolean) {
        icon.color = color; icon.strokeWidth = dp(1.6f)
        val h = s / 2f; val d = if (up) -1f else 1f
        c.drawLine(cx - h, cy - d * h * 0.4f, cx, cy + d * h * 0.4f, icon)
        c.drawLine(cx, cy + d * h * 0.4f, cx + h, cy - d * h * 0.4f, icon)
    }

    /** Seta na direcção (dx, dy); double: duas pontas sem haste (palavra inteira). */
    private fun drawArrow(c: Canvas, cx: Float, cy: Float, s: Float, color: Int, dx: Float, dy: Float, double: Boolean) {
        icon.color = color; icon.strokeWidth = dp(1.8f)
        val h = s / 2f
        if (double) {
            arrowHead(c, cx - dx * h * 0.35f, cy - dy * h * 0.35f, h, dx, dy)
            arrowHead(c, cx + dx * h * 0.35f, cy + dy * h * 0.35f, h, dx, dy)
        } else {
            c.drawLine(cx - dx * h, cy - dy * h, cx + dx * h * 0.5f, cy + dy * h * 0.5f, icon)
            arrowHead(c, cx, cy, h, dx, dy)
        }
    }

    private fun arrowHead(c: Canvas, ox: Float, oy: Float, h: Float, dx: Float, dy: Float) {
        val tx = ox + dx * h * 0.5f; val ty = oy + dy * h * 0.5f
        val b = h * 0.6f
        c.drawLine(tx, ty, tx - dx * b - dy * b, ty - dy * b - dx * b, icon)
        c.drawLine(tx, ty, tx - dx * b + dy * b, ty - dy * b + dx * b, icon)
    }

    private fun drawClipIcon(c: Canvas, cx: Float, cy: Float, s: Float, color: Int) {
        val h = s / 2f
        icon.color = color; icon.strokeWidth = dp(1.4f)
        rect.set(cx - h * 0.75f, cy - h * 0.8f, cx + h * 0.75f, cy + h)
        c.drawRoundRect(rect, dp(2f), dp(2f), icon)
        rect.set(cx - h * 0.35f, cy - h, cx + h * 0.35f, cy - h * 0.6f)
        c.drawRoundRect(rect, dp(1f), dp(1f), icon)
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
            Tool.CURSOR -> {
                // Cruz de setas.
                val a = h * 0.9f; val k = h * 0.35f
                c.drawLine(cx - a, cy, cx + a, cy, icon); c.drawLine(cx, cy - a, cx, cy + a, icon)
                c.drawLine(cx - a, cy, cx - a + k, cy - k, icon); c.drawLine(cx - a, cy, cx - a + k, cy + k, icon)
                c.drawLine(cx + a, cy, cx + a - k, cy - k, icon); c.drawLine(cx + a, cy, cx + a - k, cy + k, icon)
                c.drawLine(cx, cy - a, cx - k, cy - a + k, icon); c.drawLine(cx, cy - a, cx + k, cy - a + k, icon)
                c.drawLine(cx, cy + a, cx - k, cy + a - k, icon); c.drawLine(cx, cy + a, cx + k, cy + a - k, icon)
            }
            Tool.VOICE -> {
                rect.set(cx - h * 0.35f, cy - h, cx + h * 0.35f, cy + h * 0.25f)
                c.drawRoundRect(rect, h * 0.35f, h * 0.35f, icon)
                rect.set(cx - h * 0.7f, cy - h * 0.6f, cx + h * 0.7f, cy + h * 0.6f)
                c.drawArc(rect, 0f, 180f, false, icon)
                c.drawLine(cx, cy + h * 0.6f, cx, cy + h, icon)
                if (voiceOn) { fill.color = palette.accent; c.drawCircle(cx + h, cy - h, dp(2.5f), fill) }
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
                // Escrita rápida: o segundo dedo confirma a tecla do primeiro e começa a sua. Durante o deslize é ignorado.
                if (mode == Mode.KEY) finishKey(commit = true)
                if (mode == Mode.NONE) startPointer(e, e.actionIndex)
            }
            MotionEvent.ACTION_MOVE -> {
                val i = e.findPointerIndex(pointerId)
                if (i >= 0) {
                    if (mode == Mode.GLIDE) {
                        // Pontos intermédios que o Android junta num só evento: o traço fica fiel sem criar objectos.
                        for (h in 0 until e.historySize) addGlidePoint(e.getHistoricalX(i, h), e.getHistoricalY(i, h))
                    }
                    movePointer(e.getX(i), e.getY(i))
                }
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
        if (barOn && y < toolbarH) {
            mode = Mode.BAR
            stripIndex = barHit(x)
            invalidate()
            return
        }
        if (y < stripBottom()) {
            mode = Mode.STRIP
            stripIndex = stripHit(x)
            invalidate()
            return
        }
        if (oneHanded != "off") {
            sideRect(rect)
            if (rect.contains(x, y)) { mode = Mode.SIDE; return }
        }
        if (editMode) {
            val i = editHit(x, y)
            if (i < 0) return
            mode = Mode.EDIT; editIndex = i
            val a = EDIT_CELLS[i]
            host.onEdit(a)
            if (a.repeat) postDelayed(editRepeat, 400L)
            invalidate()
            return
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

    private fun barHit(x: Float): Int = (x / (width / (tools.size + 1f))).toInt().coerceIn(0, tools.size)

    private fun editHit(x: Float, y: Float): Int {
        var best = -1; var bestD = Float.MAX_VALUE
        for (i in EDIT_CELLS.indices) {
            val l = editRects[i * 4]; val t = editRects[i * 4 + 1]; val r = editRects[i * 4 + 2]; val b = editRects[i * 4 + 3]
            if (x >= l - gapX / 2f && x <= r + gapX / 2f && y >= t - gapY / 2f && y <= b + gapY / 2f) return i
            val dx = (l + r) / 2f - x; val dy = (t + b) / 2f - y
            val d = dx * dx + dy * dy
            if (d < bestD) { bestD = d; best = i }
        }
        return best
    }

    private fun stripHit(x: Float): Int {
        if (searchQuery != null) {
            if (x < stripH) return 300
            val first = searchFirstX()
            if (x < first) return 301
            val i = ((x - first) / searchCell()).toInt()
            return if (i in searchResults.indices && first + (i + 1) * searchCell() <= width) 400 + i else -1
        }
        if (!barOn && x < stripH) return 100
        if (message != null) return 101
        val left = stripLeft()
        val hasSuggestions = slots.any { it != null } || emojiSlot != null
        if (showTools && !barOn) {
            val n = tools.size
            if (n == 0) return -1
            return 10 + ((x - left) / ((width - left) / n.toFloat())).toInt().coerceIn(0, n - 1)
        }
        if (!hasSuggestions) return if (clipChip != null) 200 else -1
        return ((x - left) / cellWidth()).toInt().coerceIn(0, 2)
    }

    private fun isGlideKey(k: KeyDef): Boolean = k.code == KeyCode.CHAR && k.text.length == 1 && k.text[0].isLetter()

    private fun movePointer(x: Float, y: Float) {
        val g = grid ?: return
        when (mode) {
            Mode.KEY -> {
                val k = g.keys[downIndex].def
                val dx = x - downX
                val dy = y - downY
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
                // Deslize: o dedo andou quase uma tecla a partir de uma letra.
                if (layoutDef.letters && isGlideKey(k) && dx * dx + dy * dy > glideStartDist * glideStartDist && host.glideEnabled()) {
                    beginGlide(x, y)
                    return
                }
                if (abs(dx) > slop || abs(dy) > slop) {
                    val idx = g.find(x, max(y, keysTop()))
                    if (idx != keyIndex && g.keys[idx].def.code == KeyCode.CHAR && k.code == KeyCode.CHAR) {
                        removeCallbacks(longPress)
                        keyIndex = idx; pressedIndex = idx
                        if (g.keys[idx].def.popup.isNotEmpty()) postDelayed(longPress, 300L)
                        invalidate()
                    }
                }
            }
            Mode.GLIDE -> addGlidePoint(x, y)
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
            Mode.EDIT -> {
                // Arrastar para outra seta muda a acção repetida.
                val i = editHit(x, y)
                if (i != editIndex && i >= 0 && editIndex >= 0 && EDIT_CELLS[i].repeat && EDIT_CELLS[editIndex].repeat) {
                    editIndex = i
                    invalidate()
                }
            }
            else -> {}
        }
    }

    private fun beginGlide(x: Float, y: Float) {
        val g = grid ?: return
        removeCallbacks(longPress)
        mode = Mode.GLIDE
        pressedIndex = -1
        glidePath.reset()
        glidePath.add(g.canonX(downX), g.canonY(downY))
        trailHead = 0; trailCount = 0
        pushTrail(downX, downY)
        addGlidePoint(x, y)
        host.onGlideStart()
    }

    private fun addGlidePoint(x: Float, y: Float) {
        val g = grid ?: return
        if (mode != Mode.GLIDE) return
        glidePath.add(g.canonX(x), g.canonY(max(y, keysTop())))
        pushTrail(x, y)
        lineX = x
        invalidate()
    }

    private fun pushTrail(x: Float, y: Float) {
        if (trailCount > 0) {
            val last = (trailHead - 1 + TRAIL) % TRAIL
            val dx = trailX[last] - x; val dy = trailY[last] - y
            if (dx * dx + dy * dy < TRAIL_STEP2) return
        }
        trailX[trailHead] = x; trailY[trailHead] = y
        trailHead = (trailHead + 1) % TRAIL
        if (trailCount < TRAIL) trailCount++
    }

    private val TRAIL_STEP2 = dp(3f) * dp(3f)

    private fun endPointer(x: Float, y: Float) {
        removeCallbacks(longPress)
        removeCallbacks(editRepeat)
        val g = grid
        when (mode) {
            Mode.KEY -> finishKey(commit = true)
            Mode.GLIDE -> {
                addGlidePoint(x, y)
                val down = g?.keys?.getOrNull(downIndex)?.def
                val end = g?.let { it.keys.getOrNull(it.find(x, max(y, keysTop()))) }?.def
                trailFadeStart = AnimationUtils.currentAnimationTimeMillis()
                resetTouch()
                val ok = host.onGlide(glidePath)
                if (!ok && end != null && end.code == KeyCode.CHAR) host.onKey(end, null)
                if (down != null) host.onRelease(down)
            }
            Mode.POPUP -> {
                val k = g?.keys?.getOrNull(downIndex)?.def
                val choice = popupOptions.getOrNull(popupIndex)
                resetTouch()
                if (k != null && choice != null) host.onKey(k, choice)
                if (k != null) host.onRelease(k)
            }
            Mode.SPACE_SWIPE -> { val k = g?.keys?.getOrNull(downIndex)?.def; resetTouch(); if (k != null) host.onRelease(k) }
            Mode.DELETE_SWIPE -> { val n = deleteWords; resetTouch(); host.onDeleteSwipe(n, true) }
            Mode.BAR -> {
                val hit = if (y < toolbarH + dp(12f)) barHit(x) else -1
                val same = hit == stripIndex
                resetTouch()
                if (same) {
                    if (hit == tools.size) host.onToolbarCollapsed(true) else tools.getOrNull(hit)?.let { host.onTool(it) }
                }
            }
            Mode.STRIP -> {
                val hit = if (y < stripBottom() + dp(12f) && y > stripTop() - dp(12f)) stripHit(x) else -1
                val same = hit == stripIndex
                resetTouch()
                if (same) when {
                    hit == 300 -> host.onEmojiSearchExit()
                    hit >= 400 -> host.onEmojiSearchPick(hit - 400)
                    hit == 301 -> {}
                    hit == 100 -> { toggleTools(); host.onToolsToggled() }
                    hit == 101 -> host.onMessageTap()
                    hit == 200 -> host.onClipSuggestion()
                    hit in 10..19 -> tools.getOrNull(hit - 10)?.let { host.onTool(it) }
                    hit == 2 && emojiSlot != null -> host.onEmojiSuggestion()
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
        if (idx >= 0) { fadeIndex = idx; fadeStart = AnimationUtils.currentAnimationTimeMillis() }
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
        popupUpper = p.def.popupUpper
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
        keyIndex = -1; downIndex = -1; pressedIndex = -1; stripIndex = -1; editIndex = -1
        popupOptions = emptyList(); popupUpper = emptyList()
        invalidate()
    }

    fun cancelTouch() {
        removeCallbacks(longPress)
        removeCallbacks(editRepeat)
        val g = grid
        val k = if (downIndex >= 0) g?.keys?.getOrNull(downIndex)?.def else null
        val wasDeleteSwipe = mode == Mode.DELETE_SWIPE
        if (mode == Mode.GLIDE) trailCount = 0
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
                if (barOn) for (i in 0..tools.size) info.addChild(this@KeyboardView, A11Y_BAR + i)
                for (i in 0..2) if ((!showTools || barOn) && (slots[i] != null || (i == 2 && emojiSlot != null))) info.addChild(this@KeyboardView, A11Y_STRIP + i)
                if (editMode) for (i in EDIT_CELLS.indices) info.addChild(this@KeyboardView, A11Y_EDIT + i)
                else if (g != null) for (i in g.keys.indices) info.addChild(this@KeyboardView, i)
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
            if (!boundsOf(virtualViewId, boundsTmp)) return null
            info.contentDescription = describeVirtual(virtualViewId)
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
            return clickVirtual(virtualViewId)
        }
    }

    private fun boundsOf(id: Int, out: Rect): Boolean {
        when {
            id >= A11Y_EDIT -> {
                val i = id - A11Y_EDIT
                if (i !in EDIT_CELLS.indices) return false
                out.set(editRects[i * 4].toInt(), editRects[i * 4 + 1].toInt(), editRects[i * 4 + 2].toInt(), editRects[i * 4 + 3].toInt())
            }
            id >= A11Y_BAR -> {
                val i = id - A11Y_BAR
                val cw = width / (tools.size + 1f)
                out.set((cw * i).toInt(), 0, (cw * (i + 1)).toInt(), toolbarH.toInt())
            }
            id >= A11Y_STRIP -> {
                val i = id - A11Y_STRIP
                val cw = cellWidth(); val left = stripLeft()
                out.set((left + cw * i).toInt(), stripTop().toInt(), (left + cw * (i + 1)).toInt(), stripBottom().toInt())
            }
            else -> {
                val p = grid?.keys?.getOrNull(id) ?: return false
                out.set(p.left.toInt(), p.top.toInt(), p.right.toInt(), p.bottom.toInt())
            }
        }
        return true
    }

    private fun describeVirtual(id: Int): String = when {
        id >= A11Y_EDIT -> EDIT_CELLS.getOrNull(id - A11Y_EDIT)?.let { if (it == EditAction.SELECT && editSelect) str(R.string.kb_seleccionar_ligado) else labelOf(it) } ?: ""
        id >= A11Y_BAR -> tools.getOrNull(id - A11Y_BAR)?.let { str(it.res) } ?: str(R.string.kb_fechar_barra)
        id >= A11Y_STRIP -> {
            val i = id - A11Y_STRIP
            if (i == 2 && emojiSlot != null) str(R.string.kb_emoji_sugerido) else str(R.string.kb_sugestao, slots.getOrNull(i) ?: "")
        }
        else -> grid?.keys?.getOrNull(id)?.def?.let { describe(it) } ?: ""
    }

    private fun clickVirtual(id: Int): Boolean {
        when {
            id >= A11Y_EDIT -> EDIT_CELLS.getOrNull(id - A11Y_EDIT)?.let { host.onEdit(it) } ?: return false
            id >= A11Y_BAR -> {
                val i = id - A11Y_BAR
                if (i == tools.size) host.onToolbarCollapsed(true) else tools.getOrNull(i)?.let { host.onTool(it) } ?: return false
            }
            id >= A11Y_STRIP -> {
                val i = id - A11Y_STRIP
                if (i == 2 && emojiSlot != null) host.onEmojiSuggestion() else host.onSuggestion(when (i) { 1 -> 0; 0 -> 1; else -> 2 })
            }
            else -> {
                val k = grid?.keys?.getOrNull(id)?.def ?: return false
                host.onPress(k); host.onKey(k, null); host.onRelease(k)
            }
        }
        return true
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
                val idx = when {
                    event.y < stripBottom() -> -1
                    editMode -> A11Y_EDIT + editHit(event.x, event.y)
                    else -> g.find(event.x, event.y)
                }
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
                    clickVirtual(idx)
                }
            }
        }
        return true
    }

    @Suppress("DEPRECATION")
    private fun sendA11y(virtualId: Int, type: Int) {
        val text = describeVirtual(virtualId)
        if (text.isEmpty()) return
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
        KeyCode.SHIFT -> when (shift) { Shift.LOCKED -> str(R.string.kb_maiusculas_fixas); Shift.ON -> str(R.string.kb_maiuscula_ligada); else -> str(R.string.kb_maiusculas) }
        KeyCode.DELETE -> str(R.string.kb_apagar)
        KeyCode.ENTER -> enterLabel ?: str(R.string.kb_mudar_linha)
        KeyCode.SPACE -> str(R.string.kb_espaco)
        KeyCode.TO_SYMBOLS -> str(R.string.kb_numeros_simbolos)
        KeyCode.TO_LETTERS -> str(R.string.kb_letras)
        KeyCode.TO_MORE -> str(R.string.kb_mais_simbolos)
        KeyCode.EMOJI -> str(R.string.kb_emojis)
        KeyCode.SWITCH_IME -> str(R.string.kb_mudar_teclado)
    }

    companion object {
        private const val TRAIL = 64
        private const val TRAIL_FADE_MS = 220f
        private const val FADE_MS = 110f
        private const val A11Y_STRIP = 1000
        private const val A11Y_BAR = 2000
        private const val A11Y_EDIT = 3000

        /** Teclas de cursor: 4 colunas por 4 filas. */
        val EDIT_CELLS = arrayOf(
            EditAction.HOME, EditAction.UP, EditAction.END, EditAction.SELECT_ALL,
            EditAction.LEFT, EditAction.SELECT, EditAction.RIGHT, EditAction.COPY,
            EditAction.WORD_LEFT, EditAction.DOWN, EditAction.WORD_RIGHT, EditAction.PASTE,
            EditAction.BACK, EditAction.CUT, EditAction.DELETE,
        )
        private val EDIT_COL = intArrayOf(0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 2, 3)
        private val EDIT_ROW = intArrayOf(0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3)
        private val EDIT_SPAN = intArrayOf(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1)
    }
}
