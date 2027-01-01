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
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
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
import expo.modules.ponto.keyboard.GlideLayout
import expo.modules.ponto.keyboard.GlidePath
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
import expo.modules.ponto.keyboard.Punct
import expo.modules.ponto.keyboard.TextRules
import java.text.BreakIterator

/**
 * Teclado do NOTHING, nativo: uma só vista desenhada em Canvas (KeyboardView), sem React Native, para abrir logo
 * e gastar pouca memória. Português (Portugal e Angola) com acentos por toque longo, símbolos, teclado numérico
 * e de telefone, variantes para email e endereços, sugestões, correcção com desfazer, aprendizagem local,
 * emojis, área de transferência opcional, voz e modo de uma mão, escrita por deslize, pontuação inteligente,
 * teclas de cursor e barra de ferramentas. Não usa a rede e não regista o que se escreve.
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
    /** Disposição para o deslize (só nas letras). */
    private var glideLayout: GlideLayout? = null
    /** A palavra em composição veio de um deslize: não é corrigida e o apagar tira-a inteira. */
    private var glided = false
    /** O deslize pôs um espaço antes da palavra (sai com ela ao apagar). */
    private var glideSpace = false
    /** Depois de , ; ! ? a letra seguinte leva espaço antes (pontuação inteligente). */
    private var spaceNext = false
    /** Teclas de cursor: as setas seleccionam. */
    private var editSelect = false
    /** Último texto copiado já colado pela pastilha da faixa (não volta a aparecer). */
    private var clipUsed: String? = null
    private var systemHaptics = true
    private var audio: AudioManager? = null
    private var vibrator: Vibrator? = null
    private var tickEffect: VibrationEffect? = null
    /** Pesquisa de emojis em curso (null: fora da pesquisa). As letras vão para aqui e não para o campo. */
    private var emojiQuery: StringBuilder? = null
    private var emojiResults: List<String> = emptyList()
    private var clickEffect: VibrationEffect? = null

    // ---------- ciclo de vida ----------

    override fun onCreate() {
        super.onCreate()
        settings = KbSettings.read(this)
        palette = Palette.resolve(this, settings)
        KeyboardStore.warmUp(this, settings.lang)
        try { (getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager)?.addPrimaryClipChangedListener(clipListener) } catch (e: Exception) {}
        audio = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        vibrator = try {
            if (Build.VERSION.SDK_INT >= 31) (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            else @Suppress("DEPRECATION") (getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)
        } catch (e: Exception) { null }
        // Efeitos curtos criados uma vez: nenhum objecto novo por tecla.
        if (Build.VERSION.SDK_INT >= 29) try {
            tickEffect = VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
            clickEffect = VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
        } catch (e: Exception) {}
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
        // Vista nova (por exemplo, depois de rodar o ecrã): fica logo com a disposição e as sugestões actuais.
        applyLayout()
        updateShift()
        updateSuggestions()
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
        glided = false; glideSpace = false; spaceNext = false; editSelect = false
        emojiQuery = null; emojiResults = emptyList(); kb?.setEmojiSearch(null, emptyList())
        systemHaptics = try { Settings.System.getInt(contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) != 0 } catch (e: Exception) { true }
        KeyboardStore.engine.emojiSuggestions = settings.emojiSuggest
        kb?.setEditMode(false)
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
        if (emojiQuery != null) { emojiQuery = null; emojiResults = emptyList(); kb?.setEmojiSearch(null, emptyList()) }
        stopRepeat()
        stopVoice()
        if (composing.isNotEmpty()) {
            currentInputConnection?.finishComposingText()
            composing.setLength(0)
        }
        glided = false; spaceNext = false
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
            glided = false
            currentInputConnection?.finishComposingText()
            external()
            return
        }
        if (SystemClock.uptimeMillis() - lastEdit > 250) external()
    }

    /** O texto ou o cursor mudaram fora do teclado: esquece o desfazer e refaz maiúsculas e sugestões. */
    private fun external() {
        undo = null; autoSpace = false; spaceNext = false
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
        glideLayout = if (layout.letters) GlideLayout(layout) else null
        kb?.configure(layout, palette, settings, enterLabel(profile), barVisible())
        kb?.setTools(tools())
    }

    /** Barra de ferramentas aberta: ligada nas definições, não fechada no teclado e o campo não é só de números. */
    private fun barVisible(): Boolean = settings.toolbar && !settings.toolbarCollapsed &&
        profile.kind != FieldKind.NUMBER && profile.kind != FieldKind.PHONE && profile.kind != FieldKind.DATETIME

    /**
     * Enter key text in the chosen language. The field's own label stays as the app wrote it; the standard actions
     * (Go, Search, Send...) come from res/values or res/values-en (docs/I18N.md).
     */
    private fun enterLabel(p: EditorProfile): String? {
        val label = p.actionLabel ?: return null
        if (label != EditorProfile.actionLabel(p.action)) return label
        val id = when (p.action) {
            Ime.ACTION_GO -> R.string.kb_accao_ir
            Ime.ACTION_SEARCH -> R.string.kb_accao_pesquisar
            Ime.ACTION_SEND -> R.string.kb_accao_enviar
            Ime.ACTION_NEXT -> R.string.kb_accao_seguinte
            Ime.ACTION_DONE -> R.string.kb_accao_concluido
            Ime.ACTION_PREVIOUS -> R.string.kb_accao_anterior
            else -> return label
        }
        return Lingua.s(this, id)
    }

    private fun tools(): List<KeyboardView.Tool> {
        val t = ArrayList<KeyboardView.Tool>()
        if (!profile.password && profile.kind != FieldKind.NUMBER && profile.kind != FieldKind.PHONE) t += KeyboardView.Tool.EMOJI
        if (settings.clipboard && !profile.password) t += KeyboardView.Tool.CLIPBOARD
        if (profile.kind == FieldKind.TEXT || profile.kind == FieldKind.EMAIL || profile.kind == FieldKind.URL) t += KeyboardView.Tool.CURSOR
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
        if (emojiQuery != null && searchKey(key, choice)) return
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

    // ---------- pesquisa de emojis ----------

    /** Tecla durante a pesquisa de emojis. Devolve falso para as teclas que funcionam como sempre (páginas, mudar de teclado). */
    private fun searchKey(key: KeyDef, choice: String?): Boolean {
        val q = emojiQuery ?: return false
        when (key.code) {
            KeyCode.CHAR, KeyCode.TEXT -> {
                if (choice == POPUP_EMOJI) { exitEmojiSearch(toPanel = true); return true }
                val t = (choice ?: key.text)
                if (q.length < 40) q.append(t.lowercase())
            }
            KeyCode.SPACE -> if (q.isNotEmpty() && q[q.length - 1] != ' ') q.append(' ')
            KeyCode.ENTER -> { if (emojiResults.isNotEmpty()) onEmojiSearchPick(0) else exitEmojiSearch(toPanel = false); return true }
            KeyCode.EMOJI -> { exitEmojiSearch(toPanel = true); return true }
            KeyCode.SHIFT, KeyCode.DELETE -> return true
            else -> return false
        }
        refreshEmojiSearch()
        return true
    }

    private fun refreshEmojiSearch() {
        val q = emojiQuery ?: return
        emojiResults = if (q.isBlank()) KeyboardStore.recentEmoji(this).filter { KeyboardStore.canDraw(it) }.take(16)
        else KeyboardStore.searchEmoji(q)
        kb?.setEmojiSearch(q.toString(), emojiResults)
    }

    private fun searchDelete() {
        val q = emojiQuery ?: return
        if (q.isEmpty()) return
        q.setLength(q.length - 1)
        refreshEmojiSearch()
    }

    private fun exitEmojiSearch(toPanel: Boolean) {
        emojiQuery = null; emojiResults = emptyList()
        kb?.setEmojiSearch(null, emptyList())
        if (toPanel) openEmoji() else { updateShift(); updateSuggestions() }
    }

    override fun onPanelSearch() {
        closePanel()
        if (composing.isNotEmpty()) { currentInputConnection?.finishComposingText(); composing.setLength(0) }
        emojiQuery = StringBuilder()
        if (page != Page.LETTERS) { page = Page.LETTERS; applyLayout() }
        kb?.setShift(KeyboardView.Shift.OFF)
        refreshEmojiSearch()
    }

    override fun onEmojiSearchExit() = exitEmojiSearch(toPanel = true)

    override fun onEmojiSearchPick(index: Int) {
        val e = emojiResults.getOrNull(index) ?: return
        feedback(TAP_KEY)
        onPanelText(e, true)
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
        haptic(light = false)
        if (settings.sound) try {
            val am = audio ?: return
            if (am.ringerMode == AudioManager.RINGER_MODE_NORMAL) {
                val fx = when (key.code) {
                    KeyCode.DELETE -> AudioManager.FX_KEYPRESS_DELETE
                    KeyCode.ENTER -> AudioManager.FX_KEYPRESS_RETURN
                    KeyCode.SPACE -> AudioManager.FX_KEYPRESS_SPACEBAR
                    else -> AudioManager.FX_KEYPRESS_STANDARD
                }
                am.playSoundEffect(fx, settings.soundLevel)
            }
        } catch (e: Exception) {}
    }

    /**
     * Vibração curta. Leve: o tique mais curto do telefone; média: o toque de teclado do Android; forte: um clique.
     * light: passos de cursor e deslize (sempre o mais curto). Sem autorização de vibrar, usa as vibrações da vista.
     */
    private fun haptic(light: Boolean) {
        if (!settings.haptic || !systemHaptics) return
        val v = kb ?: return
        val strength = if (light) "leve" else settings.hapticStrength
        val vib = vibrator
        val effect = when (strength) { "leve" -> tickEffect; "forte" -> clickEffect; else -> null }
        if (effect != null && vib != null && Build.VERSION.SDK_INT >= 29 &&
            checkSelfPermission(Manifest.permission.VIBRATE) == PackageManager.PERMISSION_GRANTED) {
            try { vib.vibrate(effect); return } catch (e: Exception) {}
        }
        val constant = when (strength) {
            "leve" -> HapticFeedbackConstants.CLOCK_TICK
            "forte" -> HapticFeedbackConstants.VIRTUAL_KEY
            else -> HapticFeedbackConstants.KEYBOARD_TAP
        }
        try { v.performHapticFeedback(constant) } catch (e: Exception) {}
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
        val ch = if (t.length == 1) t[0] else '\u0000'
        // Letras a seguir a uma palavra deslizada continuam essa palavra, como uma palavra escrita.
        if (glided && page == Page.LETTERS && isWordChar(t)) glided = false
        if (page == Page.LETTERS && composeAllowed() && isWordChar(t)) {
            if (composing.isEmpty() && spaceNext && Punct.needsSpaceBefore(ch)) ic.commitText(" ", 1)
            spaceNext = false
            autoSpace = false
            composing.append(t)
            ic.setComposingText(composing, 1)
            afterChar(); updateSuggestions()
            return
        }
        val separator = isSeparator(t)
        val smartField = profile.kind == FieldKind.TEXT && !profile.password
        // Na página de símbolos, o texto antes do espaço decide se volta às letras.
        val beforeSymbols = if (page != Page.LETTERS && profile.kind == FieldKind.TEXT) before(2) else null
        ic.beginBatchEdit()
        try {
            if (composing.isNotEmpty()) finishWord(if (separator) t else null)
            val correctedNow = undo != null
            if (spaceNext && Punct.needsSpaceBefore(ch)) ic.commitText(" ", 1)
            spaceNext = false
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
            } else if (smartField && t.length == 1 && PUNCT.indexOf(ch) >= 0) {
                // Pontuação inteligente: sem espaço antes de , . ! ? ; : e espaço depois; pares de aspas e parênteses.
                val e = Punct.edit(before(64), after(1), ch, autoSpace, settings.smartPunct, settings.autoPairs)
                if (e.skipAfter) {
                    sendDownUpKeyEvents(KeyEvent.KEYCODE_DPAD_RIGHT)
                } else {
                    if (e.deleteBefore > 0) ic.deleteSurroundingText(e.deleteBefore, 0)
                    if (e.cursorBack > 0 && e.text.length > e.cursorBack) {
                        val split = e.text.length - e.cursorBack
                        ic.commitText(e.text.substring(0, split), 1)
                        // Valor 0: o cursor fica antes do texto escrito, isto é, entre o par.
                        ic.commitText(e.text.substring(split), 0)
                    } else ic.commitText(e.text, 1)
                }
                autoSpace = e.autoSpace
                spaceNext = e.spaceNext
            } else if (autoSpace && t.length == 1 && ".,!?;:)…".indexOf(ch) >= 0) {
                // Campos sem pontuação inteligente: "palavra " seguida de "." fica "palavra. "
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
        if (beforeSymbols != null && Punct.backToLetters(beforeSymbols, ch)) { page = Page.LETTERS; applyLayout() }
        afterChar()
        updateSuggestions()
    }

    private fun after(n: Int): CharSequence = try { currentInputConnection?.getTextAfterCursor(n, 0) ?: "" } catch (e: Exception) { "" }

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
        val wasGlided = glided
        glided = false; glideSpace = false
        if (!wasGlided && separator != null && settings.autoCorrect && profile.autoCorrect && typed !in keepAsTyped) {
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
        if (prev != null && settings.learnPairs) u.learnPair(prev, word)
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
        val b = before(64)
        // Depois de ! ou ? com espaço ainda por pôr, conta como se o espaço já lá estivesse.
        val mode = TextRules.capsMode(if (spaceNext) "$b " else b, profile.capsFlags)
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
            if (emojiQuery != null) searchDelete()
            else if (repeatCount > TextRules.WORDS_AFTER && composing.isEmpty()) deleteWord() else deleteOne()
            handler.postDelayed(this, TextRules.repeatDelay(repeatCount))
        }
    }

    private fun stopRepeat() { handler.removeCallbacks(repeat) }

    private fun deletePressed() {
        if (emojiQuery != null) { searchDelete(); return }
        val u = undo
        val ic = currentInputConnection
        if (glided && composing.isNotEmpty() && ic != null) {
            // Apagar logo a seguir a um deslize tira a palavra inteira (e o espaço que o deslize pôs antes).
            edited()
            ic.beginBatchEdit()
            composing.setLength(0)
            ic.commitText("", 1)
            if (glideSpace) { val b = before(1); if (b.isNotEmpty() && b[b.length - 1] == ' ') ic.deleteSurroundingText(1, 0) }
            ic.endBatchEdit()
            glided = false; glideSpace = false; undo = null; autoSpace = false
            updateShift(); updateSuggestions()
            return
        }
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
        undo = null; autoSpace = false; spaceNext = false; glided = false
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
        if (emojiQuery != null) { if (done && words > 0) { emojiQuery?.setLength(0); refreshEmojiSearch() }; return }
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
        if (!done) haptic(light = true)
        if (done) {
            swipeActive = false; swipeBase = -1; swipeChars = 0; swipeText = ""; undo = null; autoSpace = false
            updateShift(); updateSuggestions()
        }
    }

    /** Deslizar no espaço move o cursor, uma letra por passo. */
    override fun onSpaceSwipe(steps: Int) {
        if (emojiQuery != null) return
        val ic = currentInputConnection ?: return
        edited()
        if (composing.isNotEmpty()) { ic.finishComposingText(); composing.setLength(0) }
        val code = if (steps < 0) KeyEvent.KEYCODE_DPAD_LEFT else KeyEvent.KEYCODE_DPAD_RIGHT
        repeat(kotlin.math.abs(steps)) { sendDownUpKeyEvents(code) }
        haptic(light = true)
        undo = null; autoSpace = false
        handler.postDelayed({ updateShift(); updateSuggestions() }, 60)
    }

    // ---------- sugestões ----------

    private fun updateSuggestions() {
        val v = kb ?: return
        if (emojiQuery != null) return
        if (!profile.suggest || !settings.suggestions || profile.password) {
            items = emptyList(); v.setSuggestions(emptyList(), false); v.setClipChip(null); return
        }
        val engine = KeyboardStore.engine
        if (composing.isNotEmpty()) {
            if (glided) {
                // Deslize: as alternativas ficam na faixa até a pessoa continuar.
                v.setSuggestions(items, false)
                return
            }
            val typed = composing.toString()
            val prev = TextRules.previousWord(before(64), true)
            val r = engine.suggest(typed, prev)
            val autoOn = settings.autoCorrect && profile.autoCorrect && r.autoCorrect != null && typed !in keepAsTyped
            var list = r.items
            if (!autoOn && r.autoCorrect != null) list = listOf(typed) + list.filter { it != typed }
            items = list.take(3)
            v.setSuggestions(items, autoOn, drawable(r.emoji))
        } else {
            val b = before(64)
            val prev = if (b.isNotEmpty() && b[b.length - 1] == ' ') TextRules.previousWord(b, false) else null
            val start = TextRules.capsMode(if (spaceNext) "$b " else b, Ime.TEXT_FLAG_CAP_SENTENCES) != TextRules.CAPS_NONE
            val caps = kb?.shift == KeyboardView.Shift.LOCKED
            items = engine.predict(prev, start && settings.autoCaps && profile.capsFlags != 0, allCaps = caps)
            v.setSuggestions(items, false, drawable(engine.predictEmoji(prev)))
        }
        v.setClipChip(recentClip())
    }

    private val emojiProbe = android.graphics.Paint()
    private val emojiOk = HashMap<String, Boolean>()

    /** O emoji só vai para a faixa se a letra do telefone o souber desenhar. */
    private fun drawable(e: String?): String? {
        if (e == null) return null
        val ok = emojiOk.getOrPut(e) { try { emojiProbe.hasGlyph(e) } catch (x: Exception) { false } }
        return if (ok) e else null
    }

    /** Texto copiado no último minuto e meio, para a pastilha da faixa (só com o histórico ligado). */
    private fun recentClip(): String? {
        if (!settings.clipboard || profile.password) return null
        val c = KeyboardStore.clips().firstOrNull() ?: return null
        if (SystemClock.elapsedRealtime() - c.time > 90_000L || c.text == clipUsed) return null
        return c.text
    }

    override fun onSuggestion(index: Int) {
        val ic = currentInputConnection ?: return
        val word = items.getOrNull(index) ?: return
        feedback(TAP_KEY)
        edited()
        val wasGlided = glided
        glided = false; glideSpace = false; spaceNext = false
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
                // Escolher a palavra tal como foi escrita é recusar a correcção (no deslize é só escolher outra proposta).
                if (word == typed && !wasGlided) keepAsTyped += typed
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

    override fun onToolsToggled() {
        // Com a barra fechada, os três pontos voltam a abri-la.
        if (settings.toolbar && settings.toolbarCollapsed) onToolbarCollapsed(false)
    }

    override fun onToolbarCollapsed(collapsed: Boolean) {
        haptic(light = true)
        KbSettings.setToolbarCollapsed(this, collapsed)
        settings = KbSettings.read(this)
        applyLayout()
        updateSuggestions()
    }

    override fun onEmojiSuggestion() {
        val ic = currentInputConnection ?: return
        val e = (if (composing.isNotEmpty() && !glided) KeyboardStore.engine.suggest(composing.toString(), null).emoji else null)
            ?: KeyboardStore.engine.predictEmoji(if (composing.isNotEmpty()) composing.toString() else TextRules.previousWord(before(64), false)) ?: return
        haptic(light = false)
        edited()
        ic.beginBatchEdit()
        try {
            if (composing.isNotEmpty()) { ic.finishComposingText(); composing.setLength(0); glided = false; ic.commitText(" ", 1) }
            else { val b = before(1); if (b.isNotEmpty() && !b[b.length - 1].isWhitespace()) ic.commitText(" ", 1) }
            ic.commitText("$e ", 1)
        } finally { ic.endBatchEdit() }
        KeyboardStore.pushEmoji(this, e)
        autoSpace = true; undo = null; spaceNext = false
        updateShift(); updateSuggestions()
    }

    override fun onClipSuggestion() {
        val ic = currentInputConnection ?: return
        val c = recentClip() ?: return
        haptic(light = false)
        edited()
        if (composing.isNotEmpty()) { ic.finishComposingText(); composing.setLength(0) }
        ic.commitText(c, 1)
        clipUsed = c
        undo = null; autoSpace = false; spaceNext = false; glided = false
        updateShift(); updateSuggestions()
    }

    override fun glideEnabled(): Boolean = emojiQuery == null && settings.glide && glideLayout != null && composeAllowed() && page == Page.LETTERS &&
        profile.kind == FieldKind.TEXT && KeyboardStore.engine.glideIndex != null

    override fun onGlideStart() { haptic(light = true) }

    /** Fim de um deslize: escolhe a palavra, põe um espaço antes se for preciso e mostra as alternativas na faixa. */
    override fun onGlide(path: GlidePath): Boolean {
        val ic = currentInputConnection ?: return false
        val layout = glideLayout ?: return false
        edited()
        var ok = false
        ic.beginBatchEdit()
        try {
            // A palavra anterior (escrita ou deslizada) fecha como está.
            if (composing.isNotEmpty()) finishWord(null)
            val b = before(64)
            val prev = TextRules.previousWord(b, false)
            val found = KeyboardStore.decoder.decode(path, layout, prev, 5)
            if (found.isNotEmpty()) {
                val shiftNow = kb?.shift ?: KeyboardView.Shift.OFF
                val words = found.map { c ->
                    when (shiftNow) {
                        KeyboardView.Shift.LOCKED -> c.word.uppercase()
                        KeyboardView.Shift.ON -> TextRules.capitalize(c.word)
                        else -> c.word
                    }
                }.distinct()
                val last = if (b.isNotEmpty()) b[b.length - 1] else ' '
                glideSpace = false
                if (b.isNotEmpty() && !last.isWhitespace() && NO_SPACE_AFTER.indexOf(last) < 0) { ic.commitText(" ", 1); glideSpace = true }
                spaceNext = false; autoSpace = false; undo = null
                composing.append(words[0])
                ic.setComposingText(composing, 1)
                glided = true
                items = words.take(3)
                ok = true
            }
        } finally { ic.endBatchEdit() }
        if (!ok) return false
        afterChar()
        kb?.setSuggestions(items, false)
        return true
    }

    override fun onEdit(action: KeyboardView.EditAction) {
        val ic = currentInputConnection ?: return
        haptic(light = true)
        edited()
        if (composing.isNotEmpty()) { ic.finishComposingText(); composing.setLength(0) }
        glided = false; undo = null; autoSpace = false; spaceNext = false
        when (action) {
            KeyboardView.EditAction.LEFT -> moveKey(KeyEvent.KEYCODE_DPAD_LEFT, 1)
            KeyboardView.EditAction.RIGHT -> moveKey(KeyEvent.KEYCODE_DPAD_RIGHT, 1)
            KeyboardView.EditAction.UP -> moveKey(KeyEvent.KEYCODE_DPAD_UP, 1)
            KeyboardView.EditAction.DOWN -> moveKey(KeyEvent.KEYCODE_DPAD_DOWN, 1)
            KeyboardView.EditAction.HOME -> moveKey(KeyEvent.KEYCODE_MOVE_HOME, 1)
            KeyboardView.EditAction.END -> moveKey(KeyEvent.KEYCODE_MOVE_END, 1)
            KeyboardView.EditAction.WORD_LEFT -> moveKey(KeyEvent.KEYCODE_DPAD_LEFT, TextRules.charsForWords(before(64), 1).coerceAtLeast(1))
            KeyboardView.EditAction.WORD_RIGHT -> moveKey(KeyEvent.KEYCODE_DPAD_RIGHT, TextRules.charsToNextWordEnd(after(64)).coerceAtLeast(1))
            KeyboardView.EditAction.SELECT -> { editSelect = !editSelect; kb?.setEditSelect(editSelect) }
            KeyboardView.EditAction.SELECT_ALL -> ic.performContextMenuAction(android.R.id.selectAll)
            KeyboardView.EditAction.COPY -> ic.performContextMenuAction(android.R.id.copy)
            KeyboardView.EditAction.CUT -> ic.performContextMenuAction(android.R.id.cut)
            KeyboardView.EditAction.PASTE -> ic.performContextMenuAction(android.R.id.paste)
            KeyboardView.EditAction.DELETE -> deleteOne()
            KeyboardView.EditAction.BACK -> { editSelect = false; kb?.setEditMode(false); updateShift(); updateSuggestions() }
        }
    }

    /** Envia a tecla de cursor 'n' vezes; com Seleccionar ligado, leva Shift (estende a selecção). */
    private fun moveKey(code: Int, n: Int) {
        val ic = currentInputConnection ?: return
        val meta = if (editSelect) KeyEvent.META_SHIFT_ON or KeyEvent.META_SHIFT_LEFT_ON else 0
        val t = SystemClock.uptimeMillis()
        for (i in 0 until n.coerceAtMost(64)) {
            ic.sendKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0, meta))
            ic.sendKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_UP, code, 0, meta))
        }
    }

    override fun onMessageTap() {
        if (recognizer != null) stopVoice() else kb?.setMessage(null)
        updateSuggestions()
    }

    // ---------- ferramentas ----------

    override fun onTool(tool: KeyboardView.Tool) {
        haptic(light = false)
        when (tool) {
            KeyboardView.Tool.EMOJI -> openEmoji()
            KeyboardView.Tool.CLIPBOARD -> openClips()
            KeyboardView.Tool.CURSOR -> {
                val v = kb ?: return
                if (composing.isNotEmpty()) { currentInputConnection?.finishComposingText(); composing.setLength(0); glided = false }
                editSelect = false
                v.setEditMode(!v.inEditMode)
                updateSuggestions()
            }
            KeyboardView.Tool.VOICE -> if (recognizer != null) { stopVoice(); updateSuggestions() } else startVoice()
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
            kb?.setVoice(true)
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
        kb?.setVoice(false)
    }

    private fun flash(text: String) {
        kb?.setMessage(text)
        handler.postDelayed({ if (recognizer == null) { kb?.setMessage(null); updateSuggestions() } }, 4000)
    }

    private val voiceListener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        // Linha de cima cresce com o som (rmsdB anda entre cerca de -2 e 10).
        override fun onRmsChanged(rmsdB: Float) { if (recognizer != null) kb?.setVoice(true, (rmsdB + 2f) / 12f) }
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() { kb?.setMessage("A escrever."); kb?.setVoice(false) }
        override fun onError(error: Int) {
            recognizer?.let { try { it.destroy() } catch (e: Exception) {} }
            recognizer = null
            kb?.setVoice(false)
            flash(if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) "Não percebi. Toque no microfone para tentar outra vez." else "A voz não está disponível agora.")
        }
        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            recognizer?.let { try { it.destroy() } catch (e: Exception) {} }
            recognizer = null
            kb?.setMessage(null)
            kb?.setVoice(false)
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
        private val TAP_KEY = KeyDef(KeyCode.CHAR)
        /** Sinais tratados pela pontuação inteligente. */
        private const val PUNCT = ",.!?;:…()[]{}\""
        /** Depois destes caracteres, uma palavra deslizada não leva espaço antes. */
        private const val NO_SPACE_AFTER = "([{\"'¿¡\u00AB“‘/@#-\n"
    }
}
