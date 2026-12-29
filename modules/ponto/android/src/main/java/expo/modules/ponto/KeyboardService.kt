package expo.modules.ponto

import android.Manifest
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.inputmethodservice.InputMethodService
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import expo.modules.ponto.keyboard.ClipPanel
import expo.modules.ponto.keyboard.EditorProfile
import expo.modules.ponto.keyboard.EmojiPanel
import expo.modules.ponto.keyboard.FieldKind
import expo.modules.ponto.keyboard.Ime
import expo.modules.ponto.keyboard.KbSettings
import expo.modules.ponto.keyboard.KeyCode
import expo.modules.ponto.keyboard.KeyDef
import expo.modules.ponto.keyboard.KeyboardStore
import expo.modules.ponto.keyboard.KeyboardView
import expo.modules.ponto.keyboard.LayoutOptions
import expo.modules.ponto.keyboard.Layouts
import expo.modules.ponto.keyboard.POPUP_EMOJI
import expo.modules.ponto.keyboard.Page
import expo.modules.ponto.keyboard.Palette
import expo.modules.ponto.keyboard.PanelHost
import expo.modules.ponto.keyboard.TextRules
import java.text.BreakIterator

/**
 * Teclado do NOTHING, nativo: uma só vista desenhada em Canvas (KeyboardView), sem React Native, para abrir logo
 * e gastar pouca memória. Português (Portugal e Angola) com acentos por toque longo, símbolos, teclado numérico
 * e de telefone, variantes para email e endereços, sugestões, correcção com desfazer, aprendizagem local,
 * emojis, área de transferência opcional, voz e modo de uma mão. Não usa a rede e não regista o que se escreve.
 */
class KeyboardService : InputMethodService(), KeyboardView.Host, PanelHost {

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var settings: KbSettings
    private lateinit var palette: Palette
    private var profile: EditorProfile = EditorProfile.from(Ime.TYPE_CLASS_TEXT, 0)
    private var root: FrameLayout? = null
    private var kb: KeyboardView? = null
    private var panel: View? = null

    private var page = Page.LETTERS
    private var lastShiftTap = 0L
    private var manualShift = false
    private val composing = StringBuilder()
    private var items: List<String> = emptyList()
    private var selStart = -1
    private var selEnd = -1
    private var lastEdit = 0L
    private var lastSpace = 0L
    /** Espaço posto pelo teclado depois de uma sugestão: some se a seguir vier pontuação. */
    private var autoSpace = false
    /** Última correcção automática (escrita, corrigida, separador), para a desfazer com um toque no apagar. */
    private var undo: Triple<String, String, String>? = null
    /** Palavras que a pessoa já recusou corrigir neste campo. */
    private val keepAsTyped = HashSet<String>()
    private var repeatCount = 0
    private var swipeActive = false
    private var swipeBase = -1
    private var swipeText: CharSequence = ""
    private var swipeChars = 0
    private var recognizer: SpeechRecognizer? = null

    // ---------- ciclo de vida ----------

    override fun onCreate() {
        super.onCreate()
        settings = KbSettings.read(this)
        palette = Palette.resolve(this, settings)
        KeyboardStore.warmUp(this, settings.lang)
        try { (getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager)?.addPrimaryClipChangedListener(clipListener) } catch (e: Exception) {}
    }

    override fun onDestroy() {
        try { (getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager)?.removePrimaryClipChangedListener(clipListener) } catch (e: Exception) {}
        stopVoice()
        KeyboardStore.saveSoon(this)
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    override fun onEvaluateFullscreenMode(): Boolean = false

    override fun onCreateInputView(): View {
        val r = FrameLayout(this)
        r.setOnApplyWindowInsetsListener { v, insets ->
            v.setPadding(0, 0, 0, navBottom(insets))
            insets
        }
        val view = KeyboardView(this, this)
        r.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        root = r; kb = view; panel = null
        r.setBackgroundColor(palette.bg)
        return r
    }

    @Suppress("DEPRECATION")
    private fun navBottom(insets: WindowInsets): Int =
        if (Build.VERSION.SDK_INT >= 30) insets.getInsets(WindowInsets.Type.navigationBars()).bottom else insets.systemWindowInsetBottom

    override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        settings = KbSettings.read(this)
        palette = Palette.resolve(this, settings)
        KeyboardStore.warmUp(this, settings.lang)
        profile = EditorProfile.from(info?.inputType ?: 0, info?.imeOptions ?: 0, info?.actionLabel?.toString())
        if (!restarting) keepAsTyped.clear()
        page = Page.LETTERS
        composing.setLength(0)
        items = emptyList(); undo = null; autoSpace = false; manualShift = false; swipeActive = false
        selStart = info?.initialSelStart ?: -1
        selEnd = info?.initialSelEnd ?: -1
        stopVoice()
        closePanel()
        root?.setBackgroundColor(palette.bg)
        kb?.setShift(KeyboardView.Shift.OFF)
        applyLayout()
        updateShift()
        updateSuggestions()
    }

    override fun onFinishInputView(finishingInput: Boolean) {
        kb?.cancelTouch()
        stopRepeat()
        stopVoice()
        if (composing.isNotEmpty()) {
            currentInputConnection?.finishComposingText()
            composing.setLength(0)
        }
        KeyboardStore.saveSoon(this)
        super.onFinishInputView(finishingInput)
    }

    override fun onUpdateSelection(oldSelStart: Int, oldSelEnd: Int, newSelStart: Int, newSelEnd: Int, candidatesStart: Int, candidatesEnd: Int) {
        super.onUpdateSelection(oldSelStart, oldSelEnd, newSelStart, newSelEnd, candidatesStart, candidatesEnd)
        selStart = newSelStart; selEnd = newSelEnd
        if (swipeActive) return
        if (composing.isNotEmpty() && (newSelStart != candidatesEnd || newSelEnd != candidatesEnd)) {
            // A pessoa mudou o cursor de sítio: a palavra em composição fica como está.
            composing.setLength(0)
            currentInputConnection?.finishComposingText()
            external()
            return
        }
        if (SystemClock.uptimeMillis() - lastEdit > 250) external()
    }

    /** O texto ou o cursor mudaram fora do teclado: esquece o desfazer e refaz maiúsculas e sugestões. */
    private fun external() {
        undo = null; autoSpace = false
        updateShift()
        updateSuggestions()
    }

    // ---------- disposição ----------

    private fun showSwitchKey(): Boolean = try {
        if (Build.VERSION.SDK_INT >= 28) shouldOfferSwitchingToNextInputMethod() else false
    } catch (e: Exception) { false }

    private fun applyLayout() {
        val layout = Layouts.build(LayoutOptions(
            lang = settings.lang, numberRow = settings.numberRow, field = profile.kind, page = page,
            showSwitch = showSwitchKey(), signed = profile.signed, decimal = profile.decimal,
        ))
        kb?.configure(layout, palette, settings, profile.actionLabel)
        kb?.setTools(tools())
    }

    private fun tools(): List<KeyboardView.Tool> {
        val t = ArrayList<KeyboardView.Tool>()
        if (!profile.password && profile.kind != FieldKind.NUMBER && profile.kind != FieldKind.PHONE) t += KeyboardView.Tool.EMOJI
        if (settings.clipboard && !profile.password) t += KeyboardView.Tool.CLIPBOARD
        if (!profile.password) t += KeyboardView.Tool.VOICE
        t += KeyboardView.Tool.ONE_HANDED
        t += KeyboardView.Tool.SETTINGS
        return t
    }

    private fun composeAllowed(): Boolean = profile.suggest && settings.suggestions && !profile.password && !profile.raw

    // ---------- Host: teclas ----------

    override fun onPress(key: KeyDef) {
        feedback(key)
        if (key.code == KeyCode.DELETE) {
            deletePressed()
            repeatCount = 0
            handler.removeCallbacks(repeat)
            handler.postDelayed(repeat, TextRules.repeatDelay(0))
        }
    }

    override fun onRelease(key: KeyDef) {
        if (key.code == KeyCode.DELETE) stopRepeat()
    }

    override fun onKey(key: KeyDef, choice: String?) {
        when (key.code) {
            KeyCode.CHAR, KeyCode.TEXT -> {
                if (choice == POPUP_EMOJI) { openEmoji(); return }
                var t = choice ?: key.text
                if (key.code == KeyCode.CHAR && kb?.shift != KeyboardView.Shift.OFF && page == Page.LETTERS && profile.kind != FieldKind.NUMBER) t = t.uppercase()
                typeText(t)
            }
            KeyCode.SPACE -> typeText(" ")
            KeyCode.ENTER -> enter()
            KeyCode.SHIFT -> shiftTap()
            KeyCode.DELETE -> {}
            KeyCode.TO_SYMBOLS -> { page = Page.SYMBOLS; applyLayout(); updateShift() }
            KeyCode.TO_LETTERS -> { page = Page.LETTERS; applyLayout(); updateShift() }
            KeyCode.TO_MORE -> { page = Page.MORE; applyLayout() }
            KeyCode.EMOJI -> openEmoji()
            KeyCode.SWITCH_IME -> switchNext()
        }
    }

    override fun onLongPress(key: KeyDef): Boolean = when (key.code) {
        KeyCode.SPACE -> { showPicker(); true }
        KeyCode.SHIFT -> { kb?.setShift(KeyboardView.Shift.LOCKED); manualShift = false; true }
        else -> false
    }

    override fun spaceSwipeEnabled(): Boolean = settings.spaceCursor
    override fun deleteSwipeEnabled(): Boolean = settings.deleteSwipe

    /** Vibração (segue a definição de toque do Android) e som de tecla (só com o telefone em modo normal). */
    private fun feedback(key: KeyDef) {
        val v = kb ?: return
        if (settings.haptic) try { v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) } catch (e: Exception) {}
        if (settings.sound) try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            if (am.ringerMode == AudioManager.RINGER_MODE_NORMAL) {
                val fx = when (key.code) {
                    KeyCode.DELETE -> AudioManager.FX_KEYPRESS_DELETE
                    KeyCode.ENTER -> AudioManager.FX_KEYPRESS_RETURN
                    KeyCode.SPACE -> AudioManager.FX_KEYPRESS_SPACEBAR
                    else -> AudioManager.FX_KEYPRESS_STANDARD
                }
                am.playSoundEffect(fx, -1f)
            }
        } catch (e: Exception) {}
    }

    private fun edited() { lastEdit = SystemClock.uptimeMillis() }

    private fun before(n: Int = 64): CharSequence = try { currentInputConnection?.getTextBeforeCursor(n, 0) ?: "" } catch (e: Exception) { "" }

    private fun isWordChar(t: String): Boolean = t.length == 1 && (t[0].isLetter() ||
        (composing.isNotEmpty() && (t[0] == '\'' || t[0] == '-' || t[0] == '’' || t[0].isDigit())))

    private fun isSeparator(t: String): Boolean = t.length == 1 && SEPARATORS.indexOf(t[0]) >= 0

    private fun typeText(t: String) {
        val ic = currentInputConnection ?: return
        edited()
        undo = null
        if (profile.raw && t.length == 1) {
            sendKeyChar(t[0])
            afterChar(); return
        }
        if (page == Page.LETTERS && composeAllowed() && isWordChar(t)) {
            autoSpace = false
            composing.append(t)
            ic.setComposingText(composing, 1)
            afterChar(); updateSuggestions()
            return
        }
        val separator = isSeparator(t)
        ic.beginBatchEdit()
        try {
            if (composing.isNotEmpty()) finishWord(if (separator) t else null)
            val correctedNow = undo != null
            if (t == " " && autoSpace) {
                // Já há um espaço posto pelo teclado depois da sugestão: este não se repete, mas conta para o ponto com dois espaços.
                autoSpace = false
                lastSpace = SystemClock.uptimeMillis()
            } else if (t == " ") {
                val now = SystemClock.uptimeMillis()
                if (!correctedNow && settings.doubleSpace && profile.kind == FieldKind.TEXT && !profile.password &&
                    now - lastSpace < 650 && TextRules.doubleSpaceToPeriod(before(3))) {
                    ic.deleteSurroundingText(1, 0)
                    ic.commitText(". ", 1)
                    lastSpace = 0L
                } else {
                    ic.commitText(" ", 1)
                    lastSpace = now
                }
                autoSpace = false
            } else if (autoSpace && t.length == 1 && ".,!?;:)…".indexOf(t[0]) >= 0) {
                // "palavra " seguida de "." fica "palavra. "
                val b = before(1)
                if (b.isNotEmpty() && b[b.length - 1] == ' ') ic.deleteSurroundingText(1, 0)
                ic.commitText(t, 1)
                if (t != ")") ic.commitText(" ", 1)
                autoSpace = t != ")"
            } else {
                ic.commitText(t, 1)
                autoSpace = false
            }
        } finally { ic.endBatchEdit() }
        afterChar()
        updateSuggestions()
    }

    /**
     * Fecha a palavra em composição. Com 'separator' (espaço ou pontuação) pode corrigir sozinho;
     * guarda o que é preciso para desfazer e aprende a palavra, se o campo e as definições o permitirem.
     */
    private fun finishWord(separator: String?) {
        val ic = currentInputConnection ?: return
        val typed = composing.toString()
        composing.setLength(0)
        var final = typed
        val b = before(64)
        val prev = TextRules.previousWord(b, true)
        if (separator != null && settings.autoCorrect && profile.autoCorrect && typed !in keepAsTyped) {
            val corr = KeyboardStore.engine.suggest(typed, prev).autoCorrect
            if (corr != null && corr != typed) {
                ic.setComposingText(corr, 1)
                final = corr
            }
        }
        ic.finishComposingText()
        undo = if (final != typed && separator != null) Triple(typed, final, separator) else null
        val start = b.length >= typed.length && TextRules.capsMode(b.subSequence(0, b.length - typed.length), Ime.TEXT_FLAG_CAP_SENTENCES) != TextRules.CAPS_NONE
        learn(final, prev, start, false)
    }

    private fun learn(word: String, prev: String?, sentenceStart: Boolean, accepted: Boolean) {
        if (!profile.learn || !settings.learn || profile.password) return
        val u = KeyboardStore.user
        u.learn(word, accepted, sentenceStart)
        if (prev != null) u.learnPair(prev, word)
        KeyboardStore.saveSoon(this)
    }

    private fun afterChar() {
        if (kb?.shift == KeyboardView.Shift.ON) kb?.setShift(KeyboardView.Shift.OFF)
        manualShift = false
        updateShift()
    }

    /** Um toque liga a maiúscula para uma letra; dois toques seguidos fixam; mais um desliga. */
    private fun shiftTap() {
        val now = SystemClock.uptimeMillis()
        val v = kb ?: return
        when (v.shift) {
            KeyboardView.Shift.LOCKED -> { v.setShift(KeyboardView.Shift.OFF); manualShift = true }
            KeyboardView.Shift.ON -> {
                if (now - lastShiftTap < 350) v.setShift(KeyboardView.Shift.LOCKED) else v.setShift(KeyboardView.Shift.OFF)
                manualShift = true
            }
            KeyboardView.Shift.OFF -> { v.setShift(KeyboardView.Shift.ON); manualShift = true }
        }
        lastShiftTap = now
    }

    /** Maiúscula automática no início de frase, conforme as bandeiras do campo e a definição. */
    private fun updateShift() {
        val v = kb ?: return
        if (v.shift == KeyboardView.Shift.LOCKED || page != Page.LETTERS || manualShift) return
        // Campo só de maiúsculas (matrículas, códigos): todas as letras em maiúscula.
        if (settings.autoCaps && (profile.capsFlags and Ime.TEXT_FLAG_CAP_CHARACTERS) != 0) { v.setShift(KeyboardView.Shift.ON); return }
        if (!settings.autoCaps || profile.capsFlags == 0 || composing.isNotEmpty()) {
            if (v.shift == KeyboardView.Shift.ON) v.setShift(KeyboardView.Shift.OFF)
            return
        }
        val mode = TextRules.capsMode(before(64), profile.capsFlags)
        v.setShift(if (mode != TextRules.CAPS_NONE) KeyboardView.Shift.ON else KeyboardView.Shift.OFF)
    }

    private fun enter() {
        val ic = currentInputConnection ?: return
        edited()
        if (profile.enterNewLine) {
            if (composing.isNotEmpty()) { ic.beginBatchEdit(); finishWord("\n"); ic.endBatchEdit() }
            undo = null
            if (profile.raw || !profile.multiLine) sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER)
            else ic.commitText("\n", 1)
        } else {
            if (composing.isNotEmpty()) { ic.beginBatchEdit(); finishWord(null); ic.endBatchEdit() }
            undo = null
            ic.performEditorAction(profile.action)
        }
        autoSpace = false
        updateShift()
        updateSuggestions()
    }

    // ---------- apagar ----------

    private val repeat = object : Runnable {
        override fun run() {
            repeatCount++
            if (repeatCount > TextRules.WORDS_AFTER && composing.isEmpty()) deleteWord() else deleteOne()
            handler.postDelayed(this, TextRules.repeatDelay(repeatCount))
        }
    }

    private fun stopRepeat() { handler.removeCallbacks(repeat) }

    private fun deletePressed() {
        val u = undo
        val ic = currentInputConnection
        if (u != null && ic != null && composing.isEmpty()) {
            val (typed, corrected, sep) = u
            val b = before(corrected.length + sep.length)
            if (b.toString() == corrected + sep) {
                // Desfaz a correcção: volta a palavra escrita e não a corrige outra vez neste campo.
                edited()
                ic.beginBatchEdit()
                ic.deleteSurroundingText(corrected.length + sep.length, 0)
                ic.commitText(typed + sep, 1)
                ic.endBatchEdit()
                keepAsTyped += typed
                undo = null
                if (profile.learn && settings.learn) { KeyboardStore.user.learn(typed, accepted = true); KeyboardStore.saveSoon(this) }
                updateShift(); updateSuggestions()
                return
            }
        }
        deleteOne()
    }

    private fun deleteOne() {
        val ic = currentInputConnection ?: return
        edited()
        undo = null; autoSpace = false
        if (composing.isNotEmpty()) {
            composing.setLength(composing.length - 1)
            if (composing.isEmpty()) ic.commitText("", 1) else ic.setComposingText(composing, 1)
            updateShift(); updateSuggestions()
            return
        }
        if (profile.raw) { sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL); return }
        if (selEnd > selStart && selStart >= 0) { ic.commitText("", 1); updateShift(); updateSuggestions(); return }
        val b = before(16)
        if (b.isEmpty()) { sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL); return }
        ic.deleteSurroundingText(lastGraphemeLength(b), 0)
        updateShift(); updateSuggestions()
    }

    /** Tamanho do último carácter visível (emojis com vários pontos de código contam como um). */
    private fun lastGraphemeLength(s: CharSequence): Int = try {
        val it = BreakIterator.getCharacterInstance()
        it.setText(s.toString())
        val end = it.last()
        val start = it.previous()
        if (start == BreakIterator.DONE) 1 else (end - start).coerceAtLeast(1)
    } catch (e: Exception) { 1 }

    private fun deleteWord() {
        val ic = currentInputConnection ?: return
        edited()
        val n = TextRules.charsForWords(before(64), 1)
        if (n > 0) ic.deleteSurroundingText(n, 0) else sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL)
        updateShift(); updateSuggestions()
    }

    /** Deslizar para a esquerda no apagar: marca palavras inteiras e apaga-as ao largar. Voltar à direita cancela. */
    override fun onDeleteSwipe(words: Int, done: Boolean) {
        val ic = currentInputConnection ?: return
        edited()
        if (!swipeActive) {
            stopRepeat()
            if (composing.isNotEmpty()) { ic.finishComposingText(); composing.setLength(0) }
            swipeActive = true
            swipeBase = if (selStart >= 0 && selStart == selEnd) selStart else -1
            swipeText = before(800)
        }
        swipeChars = if (words <= 0) 0 else TextRules.charsForWords(swipeText, words)
        if (swipeBase >= 0) {
            if (done) {
                ic.setSelection(swipeBase, swipeBase)
                if (swipeChars > 0) ic.deleteSurroundingText(swipeChars, 0)
            } else {
                ic.setSelection(swipeBase - swipeChars, swipeBase)
            }
        } else if (done && swipeChars > 0) {
            ic.deleteSurroundingText(swipeChars, 0)
        }
        if (!done) kb?.let { if (settings.haptic) it.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) }
        if (done) {
            swipeActive = false; swipeBase = -1; swipeChars = 0; swipeText = ""; undo = null; autoSpace = false
            updateShift(); updateSuggestions()
        }
    }

    /** Deslizar no espaço move o cursor, uma letra por passo. */
    override fun onSpaceSwipe(steps: Int) {
        val ic = currentInputConnection ?: return
        edited()
        if (composing.isNotEmpty()) { ic.finishComposingText(); composing.setLength(0) }
        val code = if (steps < 0) KeyEvent.KEYCODE_DPAD_LEFT else KeyEvent.KEYCODE_DPAD_RIGHT
        repeat(kotlin.math.abs(steps)) { sendDownUpKeyEvents(code) }
        kb?.let { if (settings.haptic) it.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) }
        undo = null; autoSpace = false
        handler.postDelayed({ updateShift(); updateSuggestions() }, 60)
    }

    // ---------- sugestões ----------

    private fun updateSuggestions() {
        val v = kb ?: return
        if (!profile.suggest || !settings.suggestions || profile.password) { items = emptyList(); v.setSuggestions(emptyList(), false); return }
        val engine = KeyboardStore.engine
        if (composing.isNotEmpty()) {
            val typed = composing.toString()
            val prev = TextRules.previousWord(before(64), true)
            val r = engine.suggest(typed, prev)
            val autoOn = settings.autoCorrect && profile.autoCorrect && r.autoCorrect != null && typed !in keepAsTyped
            var list = r.items
            if (!autoOn && r.autoCorrect != null) list = listOf(typed) + list.filter { it != typed }
            items = list.take(3)
            v.setSuggestions(items, autoOn)
        } else {
            val b = before(64)
            val prev = if (b.isNotEmpty() && b[b.length - 1] == ' ') TextRules.previousWord(b, false) else null
            val start = TextRules.capsMode(b, Ime.TEXT_FLAG_CAP_SENTENCES) != TextRules.CAPS_NONE
            items = engine.predict(prev, start && settings.autoCaps && profile.capsFlags != 0)
            v.setSuggestions(items, false)
        }
    }

    override fun onSuggestion(index: Int) {
        val ic = currentInputConnection ?: return
        val word = items.getOrNull(index) ?: return
        feedback(KeyDef(KeyCode.CHAR))
        edited()
        ic.beginBatchEdit()
        try {
            val b = before(64)
            if (composing.isNotEmpty()) {
                val typed = composing.toString()
                val prev = TextRules.previousWord(b, true)
                val sentence = TextRules.capsMode(b.subSequence(0, (b.length - typed.length).coerceAtLeast(0)), Ime.TEXT_FLAG_CAP_SENTENCES) != TextRules.CAPS_NONE
                composing.setLength(0)
                ic.setComposingText(word, 1)
                ic.finishComposingText()
                // Escolher a palavra tal como foi escrita é recusar a correcção.
                if (word == typed) keepAsTyped += typed
                learn(word, prev, sentence, accepted = true)
            } else {
                val prev = if (b.isNotEmpty() && b[b.length - 1] == ' ') TextRules.previousWord(b, false) else null
                if (b.isNotEmpty() && !b[b.length - 1].isWhitespace()) ic.commitText(" ", 1)
                ic.commitText(word, 1)
                learn(word, prev, false, accepted = false)
            }
            ic.commitText(" ", 1)
        } finally { ic.endBatchEdit() }
        autoSpace = true; undo = null; lastSpace = 0L
        afterChar()
        updateSuggestions()
    }

    override fun onToolsToggled() {}

    override fun onMessageTap() {
        if (recognizer != null) stopVoice() else kb?.setMessage(null)
        updateSuggestions()
    }

    // ---------- ferramentas ----------

    override fun onTool(tool: KeyboardView.Tool) {
        kb?.let { if (settings.haptic) it.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) }
        when (tool) {
            KeyboardView.Tool.EMOJI -> openEmoji()
            KeyboardView.Tool.CLIPBOARD -> openClips()
            KeyboardView.Tool.VOICE -> startVoice()
            KeyboardView.Tool.ONE_HANDED -> onOneHanded(if (settings.oneHanded == "off") "right" else "off")
            KeyboardView.Tool.SETTINGS -> openSettings()
        }
    }

    override fun onOneHanded(mode: String) {
        KbSettings.setOneHanded(this, mode)
        settings = KbSettings.read(this)
        applyLayout()
        updateSuggestions()
    }

    /** Abre as definições do teclado no NOTHING (Temas, Teclado). */
    private fun openSettings() {
        try {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/ponto/teclado")).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(i)
        } catch (e: Exception) {
            try { packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } } catch (e2: Exception) {}
        }
    }

    private fun panelHeight(): Int = kb?.let { if (it.height > 0) it.height else it.preferredHeight() } ?: 0

    private fun showPanel(v: View) {
        val r = root ?: return
        val h = panelHeight()
        if (composing.isNotEmpty()) { currentInputConnection?.finishComposingText(); composing.setLength(0) }
        closePanel()
        kb?.visibility = View.GONE
        r.addView(v, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, h))
        panel = v
    }

    private fun closePanel() {
        val p = panel ?: return
        root?.removeView(p)
        panel = null
        kb?.visibility = View.VISIBLE
    }

    private fun openEmoji() {
        if (profile.password) return
        showPanel(EmojiPanel(this, palette, this) { KeyboardStore.recentEmoji(this) })
    }

    private fun openClips() {
        if (profile.password) return
        showPanel(ClipPanel(this, palette, this, settings.clipboard))
    }

    override fun onPanelText(text: String, emoji: Boolean) {
        val ic = currentInputConnection ?: return
        edited()
        ic.commitText(text, 1)
        if (emoji) KeyboardStore.pushEmoji(this, text)
        undo = null; autoSpace = false
    }

    override fun onPanelDelete() {
        val ic = currentInputConnection ?: return
        edited()
        val b = before(16)
        if (b.isEmpty()) sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL) else ic.deleteSurroundingText(lastGraphemeLength(b), 0)
    }

    override fun onPanelBack() {
        closePanel()
        updateShift(); updateSuggestions()
    }

    override fun onPanelHaptic(v: View) {
        if (settings.haptic) try { v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) } catch (e: Exception) {}
    }

    // ---------- mudar de teclado ----------

    private fun imm(): InputMethodManager? = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager

    private fun showPicker() { try { imm()?.showInputMethodPicker() } catch (e: Exception) {} }

    @Suppress("DEPRECATION")
    private fun switchNext() {
        try {
            if (Build.VERSION.SDK_INT >= 28) { if (!switchToNextInputMethod(false)) showPicker() }
            else {
                val token = window?.window?.attributes?.token
                if (token == null || imm()?.switchToNextInputMethod(token, false) != true) showPicker()
            }
        } catch (e: Exception) { showPicker() }
    }

    // ---------- voz ----------

    /** Primeiro um teclado de voz activo no Android; sem ele, o reconhecimento de voz do Android aqui mesmo. */
    @Suppress("DEPRECATION")
    private fun startVoice() {
        val m = imm()
        if (m != null) try {
            for (imi in m.enabledInputMethodList) {
                if (imi.packageName == packageName) continue
                val subtype = m.getEnabledInputMethodSubtypeList(imi, true).firstOrNull { it.mode == "voice" } ?: continue
                if (Build.VERSION.SDK_INT >= 28) switchInputMethod(imi.id, subtype)
                else window?.window?.attributes?.token?.let { m.setInputMethodAndSubtype(it, imi.id, subtype) }
                return
            }
        } catch (e: Exception) {}
        val granted = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val onDevice = Build.VERSION.SDK_INT >= 31 && try { SpeechRecognizer.isOnDeviceRecognitionAvailable(this) } catch (e: Exception) { false }
        val available = onDevice || try { SpeechRecognizer.isRecognitionAvailable(this) } catch (e: Exception) { false }
        if (!available) { flash("Este telefone não tem reconhecimento de voz. Active um teclado de voz nas definições do Android."); return }
        if (!granted) { flash("Para escrever por voz, dê acesso ao microfone ao NOTHING: Definições do Android, Apps, NOTHING, Autorizações."); return }
        stopVoice()
        try {
            val r = if (onDevice && Build.VERSION.SDK_INT >= 31) SpeechRecognizer.createOnDeviceSpeechRecognizer(this) else SpeechRecognizer.createSpeechRecognizer(this)
            recognizer = r
            r.setRecognitionListener(voiceListener)
            val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (settings.lang == "en") "en-US" else "pt-PT")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            r.startListening(i)
            kb?.setMessage("A ouvir. Toque aqui para parar.")
        } catch (e: Exception) {
            stopVoice()
            flash("Não consegui ligar o microfone.")
        }
    }

    private fun stopVoice() {
        val r = recognizer ?: return
        recognizer = null
        try { r.cancel() } catch (e: Exception) {}
        try { r.destroy() } catch (e: Exception) {}
        kb?.setMessage(null)
    }

    private fun flash(text: String) {
        kb?.setMessage(text)
        handler.postDelayed({ if (recognizer == null) { kb?.setMessage(null); updateSuggestions() } }, 4000)
    }

    private val voiceListener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() { kb?.setMessage("A escrever.") }
        override fun onError(error: Int) {
            recognizer?.let { try { it.destroy() } catch (e: Exception) {} }
            recognizer = null
            flash(if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) "Não percebi. Toque no microfone para tentar outra vez." else "A voz não está disponível agora.")
        }
        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            recognizer?.let { try { it.destroy() } catch (e: Exception) {} }
            recognizer = null
            kb?.setMessage(null)
            if (!text.isNullOrBlank()) commitSpoken(text)
            updateSuggestions()
        }
        override fun onPartialResults(partialResults: Bundle?) {
            val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            if (!text.isNullOrBlank()) kb?.setMessage(text)
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }

    private fun commitSpoken(text: String) {
        val ic = currentInputConnection ?: return
        edited()
        val b = before(64)
        var t = text.trim()
        if (TextRules.capsMode(b, profile.capsFlags) != TextRules.CAPS_NONE) t = TextRules.capitalize(t)
        if (b.isNotEmpty() && !b[b.length - 1].isWhitespace()) t = " $t"
        ic.commitText("$t ", 1)
        autoSpace = true
        updateShift()
    }

    // ---------- área de transferência (só com o histórico ligado) ----------

    private val clipListener = ClipboardManager.OnPrimaryClipChangedListener {
        try {
            if (!settings.clipboard || profile.password) return@OnPrimaryClipChangedListener
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return@OnPrimaryClipChangedListener
            val clip = cm.primaryClip ?: return@OnPrimaryClipChangedListener
            val desc: ClipDescription? = clip.description
            // Textos marcados como sensíveis (por exemplo, palavras-passe copiadas de gestores) nunca entram no histórico.
            if (desc?.extras?.getBoolean("android.content.extra.IS_SENSITIVE", false) == true) return@OnPrimaryClipChangedListener
            if (desc != null && !desc.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN) && !desc.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML)) return@OnPrimaryClipChangedListener
            if (clip.itemCount == 0) return@OnPrimaryClipChangedListener
            val text = clip.getItemAt(0).text?.toString() ?: return@OnPrimaryClipChangedListener
            KeyboardStore.addClip(text)
            (panel as? ClipPanel)?.reload()
        } catch (e: Exception) {}
    }

    companion object {
        /** Teclas que fecham uma palavra e podem disparar a correcção automática. */
        private const val SEPARATORS = " .,!?;:)\"\u00BB…\n"
    }
}
