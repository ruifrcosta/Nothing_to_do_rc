package expo.modules.ponto

import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import expo.modules.kotlin.Promise
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Voz do FDAIE.
 * Ouvir: SpeechRecognizer do Android, primeiro o reconhecimento no próprio telefone (Android 12 ou superior,
 * quando existe), depois o serviço predefinido com preferência pelo modo sem rede, depois com rede.
 * O nível do microfone (RMS) e o texto parcial ficam em [state] para o ecrã de voz os ler.
 * Falar: TextToSpeech com voz de Portugal quando existe, senão do Brasil; cada frase resolve quando acaba.
 * Todas as chamadas ao SpeechRecognizer correm na linha principal, como o Android exige.
 */
object Voice {
    private val main = Handler(Looper.getMainLooper())

    // ---------------------------------------------------------------- reconhecimento

    private var recognizer: SpeechRecognizer? = null
    private var session = 0
    private var finishCurrent: ((String?, String?) -> Unit)? = null

    @Volatile private var rms = 0f
    @Volatile private var partial = ""
    @Volatile private var phase = "idle"
    @Volatile private var engine = ""

    /** Línguas que o reconhecimento no telefone ou o modo sem rede recusaram enquanto a app está aberta. */
    private val onDeviceBroken = mutableSetOf<String>()
    private val offlineBroken = mutableSetOf<String>()

    private data class Attempt(val onDevice: Boolean, val lang: String, val offline: Boolean)

    fun available(ctx: Context): Boolean =
        SpeechRecognizer.isRecognitionAvailable(ctx) || onDeviceAvailable(ctx)

    private fun onDeviceAvailable(ctx: Context): Boolean =
        Build.VERSION.SDK_INT >= 31 && try { SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx) } catch (e: Exception) { false }

    fun state(): Map<String, Any> = mapOf(
        "rms" to rms.toDouble(),
        "partial" to partial,
        "phase" to phase,
        "speaking" to speaking,
        "engine" to engine
    )

    fun info(ctx: Context): Map<String, Any?> = mapOf(
        "recognition" to SpeechRecognizer.isRecognitionAvailable(ctx),
        "onDevice" to onDeviceAvailable(ctx),
        "ttsLanguage" to chosen,
        "ttsReady" to (ttsState == 2),
        "sdk" to Build.VERSION.SDK_INT
    )

    /**
     * Ouve uma frase. Resolve com o texto, ou rejeita com o código:
     * empty, permission, network, audio, busy, unavailable, cancelled, error.
     * Tem de correr na linha principal.
     */
    fun listen(ctx: Context, lang: String, silenceMs: Int, promise: Promise) {
        cancelInternal()
        val app = ctx.applicationContext ?: ctx
        val id = ++session
        partial = ""; rms = 0f; phase = "starting"; engine = ""
        val plan = mutableListOf<Attempt>()
        if (onDeviceAvailable(app) && lang !in onDeviceBroken) plan.add(Attempt(true, lang, true))
        if (SpeechRecognizer.isRecognitionAvailable(app)) {
            if (lang !in offlineBroken) plan.add(Attempt(false, lang, true))
            plan.add(Attempt(false, lang, false))
            if (lang.startsWith("pt") && lang != "pt-BR") plan.add(Attempt(false, "pt-BR", false))
        }
        if (plan.isEmpty()) {
            phase = "idle"
            promise.reject("unavailable", message("unavailable"), null)
            return
        }
        var settled = false
        val finish: (String?, String?) -> Unit = { text, code ->
            if (!settled) {
                settled = true
                if (id == session) { finishCurrent = null; phase = "idle"; rms = 0f }
                if (text != null) promise.resolve(text)
                else promise.reject(code ?: "error", message(code), null)
            }
        }
        finishCurrent = finish
        // Segurança: nenhuma escuta fica aberta mais de 25 segundos.
        main.postDelayed({
            if (id == session && !settled) {
                val p = partial
                destroyRecognizer(true)
                if (p.isNotBlank()) finish(p, null) else finish(null, "empty")
            }
        }, 25000)
        attempt(app, plan, 0, id, silenceMs.coerceIn(600, 4000), false, finish)
    }

    private fun message(code: String?): String = when (code) {
        "empty" -> "Não ouvi nada."
        "permission" -> "Sem autorização para usar o microfone."
        "network" -> "O reconhecimento de fala precisa de internet neste telefone."
        "audio" -> "O microfone está ocupado por outra app."
        "busy" -> "O reconhecimento de fala está ocupado. Tente de novo."
        "unavailable" -> "Este telefone não tem reconhecimento de fala."
        "cancelled" -> "Escuta cancelada."
        else -> "Falha no reconhecimento de fala."
    }

    private fun attempt(ctx: Context, plan: List<Attempt>, index: Int, id: Int, silenceMs: Int, retried: Boolean, finish: (String?, String?) -> Unit) {
        if (id != session) return
        val a = plan[index]
        val r = try {
            if (a.onDevice && Build.VERSION.SDK_INT >= 31) SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
            else SpeechRecognizer.createSpeechRecognizer(ctx)
        } catch (e: Exception) {
            null
        }
        if (r == null) {
            if (index + 1 < plan.size) attempt(ctx, plan, index + 1, id, silenceMs, false, finish) else finish(null, "unavailable")
            return
        }
        recognizer = r
        engine = if (a.onDevice) "telefone" else if (a.offline) "sem-rede" else "servico"
        var heard = false
        var done = false
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { if (id == session) phase = "ready" }
            override fun onBeginningOfSpeech() { if (id == session) { phase = "speech"; heard = true } }
            override fun onRmsChanged(rmsdB: Float) { if (id == session) rms = rmsdB }
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() { if (id == session) phase = "processing" }
            override fun onEvent(eventType: Int, params: Bundle?) {}
            override fun onPartialResults(partialResults: Bundle?) {
                if (id != session) return
                val t = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (!t.isNullOrBlank()) { partial = t; heard = true }
            }
            override fun onResults(results: Bundle?) {
                if (done || id != session) return
                done = true
                val t = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() } ?: partial
                destroyRecognizer(false)
                if (t.isBlank()) finish(null, "empty") else finish(t, null)
            }
            override fun onError(error: Int) {
                if (done || id != session) return
                done = true
                destroyRecognizer(false)
                val hasNext = index + 1 < plan.size
                // Códigos do Android: 1 e 2 rede, 3 áudio, 4 servidor, 5 cliente, 6 sem fala, 7 sem resultado,
                // 8 ocupado, 9 sem permissão, 10 pedidos a mais, 11 servidor desligado, 12 e 13 língua sem suporte,
                // 14 e 15 sem verificação de língua (Android 13).
                val fallback = !heard && hasNext && when {
                    a.onDevice -> error in listOf(4, 5, 11, 12, 13, 14, 15)
                    a.offline -> error in listOf(1, 2, 4, 12, 13)
                    else -> error in listOf(12, 13)
                }
                if (fallback) {
                    if (a.onDevice && error in listOf(12, 13)) onDeviceBroken.add(a.lang)
                    if (!a.onDevice && a.offline) offlineBroken.add(a.lang)
                    main.postDelayed({ attempt(ctx, plan, index + 1, id, silenceMs, false, finish) }, 120)
                    return
                }
                if (error == 8 && !retried) {
                    main.postDelayed({ attempt(ctx, plan, index, id, silenceMs, true, finish) }, 400)
                    return
                }
                val p = partial
                when (error) {
                    6, 7 -> if (p.isNotBlank()) finish(p, null) else finish(null, "empty")
                    9 -> finish(null, "permission")
                    1, 2, 4, 11 -> finish(null, "network")
                    3 -> finish(null, "audio")
                    8, 10 -> finish(null, "busy")
                    12, 13 -> finish(null, "unavailable")
                    else -> if (p.isNotBlank()) finish(p, null) else finish(null, "error")
                }
            }
        })
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, a.lang)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, a.lang)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, silenceMs.toLong())
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, (silenceMs * 3 / 4).toLong())
        if (a.offline) i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        try {
            r.startListening(i)
        } catch (e: Exception) {
            done = true
            destroyRecognizer(false)
            if (index + 1 < plan.size) attempt(ctx, plan, index + 1, id, silenceMs, false, finish) else finish(null, "error")
        }
    }

    private fun destroyRecognizer(cancel: Boolean) {
        val r = recognizer ?: return
        recognizer = null
        try { if (cancel) r.cancel() } catch (e: Exception) {}
        try { r.destroy() } catch (e: Exception) {}
    }

    private fun cancelInternal() {
        session++
        val f = finishCurrent
        finishCurrent = null
        destroyRecognizer(true)
        f?.invoke(null, "cancelled")
        phase = "idle"; rms = 0f
    }

    /** Pára de ouvir e entrega o que já foi ouvido. */
    fun stop() { main.post { try { recognizer?.stopListening() } catch (e: Exception) {} } }

    /** Cancela a escuta sem resultado. */
    fun cancel() { main.post { cancelInternal() } }

    // ---------------------------------------------------------------- síntese de voz

    private var appCtx: Context? = null
    private var tts: TextToSpeech? = null
    /** 0 por iniciar, 1 a iniciar, 2 pronta, -1 falhou. */
    @Volatile private var ttsState = 0
    private val queued = mutableListOf<Pair<() -> Unit, () -> Unit>>()
    private val utterances = ConcurrentHashMap<String, Promise>()
    @Volatile private var speaking = false
    @Volatile private var chosen: String? = null
    private var pickedFor: String? = null
    private var seq = 0
    private var focusRequest: Any? = null

    private fun attributes(): AudioAttributes = AudioAttributes.Builder()
        .setUsage(if (Build.VERSION.SDK_INT >= 26) AudioAttributes.USAGE_ASSISTANT else AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build()

    private fun drain(ok: Boolean) {
        val list = synchronized(queued) { val c = queued.toList(); queued.clear(); c }
        list.forEach { if (ok) it.first() else it.second() }
    }

    private fun ensure(ctx: Context, then: () -> Unit, fail: () -> Unit) {
        when (ttsState) {
            2 -> { then(); return }
            1 -> { synchronized(queued) { queued.add(then to fail) }; return }
        }
        val c = ctx.applicationContext ?: ctx
        appCtx = c
        ttsState = 1
        synchronized(queued) { queued.add(then to fail) }
        val t = try {
            TextToSpeech(c) { status ->
                ttsState = if (status == TextToSpeech.SUCCESS) 2 else -1
                main.post { drain(ttsState == 2) }
            }
        } catch (e: Exception) {
            null
        }
        if (t == null) {
            ttsState = -1
            drain(false)
            return
        }
        tts = t
        try { t.setAudioAttributes(attributes()) } catch (e: Exception) {}
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) { speaking = true }
            override fun onDone(utteranceId: String?) { end(utteranceId, "done") }
            @Deprecated("Substituído no Android 5", ReplaceWith("onError(utteranceId, errorCode)"))
            override fun onError(utteranceId: String?) { end(utteranceId, "error") }
            override fun onError(utteranceId: String?, errorCode: Int) { end(utteranceId, "error") }
            override fun onStop(utteranceId: String?, interrupted: Boolean) { end(utteranceId, "stopped") }
        })
    }

    private fun end(id: String?, result: String) {
        if (id != null) utterances.remove(id)?.resolve(result)
        if (utterances.isEmpty()) { speaking = false; focus(false) }
    }

    /** Voz de Portugal quando existe, senão do Brasil; dentro da língua, a melhor voz que não precisa de rede. */
    private fun pickVoice(t: TextToSpeech, lang: String): String? {
        val wanted = if (lang.startsWith("en"))
            listOf(Locale.forLanguageTag(lang), Locale.forLanguageTag("en-GB"), Locale.forLanguageTag("en-US"), Locale.forLanguageTag("en"))
        else listOf(Locale.forLanguageTag(lang), Locale.forLanguageTag("pt-PT"), Locale.forLanguageTag("pt-BR"), Locale.forLanguageTag("pt"))
        for (loc in wanted) {
            val r = try { t.isLanguageAvailable(loc) } catch (e: Exception) { TextToSpeech.LANG_NOT_SUPPORTED }
            if (r < TextToSpeech.LANG_AVAILABLE) continue
            if (loc.country.isNotEmpty() && r < TextToSpeech.LANG_COUNTRY_AVAILABLE) continue
            try { t.setLanguage(loc) } catch (e: Exception) { continue }
            try {
                val best = t.voices
                    ?.filter { v ->
                        v.locale.language == loc.language && (loc.country.isEmpty() || v.locale.country == loc.country) &&
                            !v.isNetworkConnectionRequired && !v.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
                    }
                    ?.maxByOrNull { it.quality }
                if (best != null) t.setVoice(best)
            } catch (e: Exception) {}
            return loc.toLanguageTag()
        }
        return null
    }

    private fun focus(on: Boolean) {
        val am = appCtx?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                if (on && focusRequest == null) {
                    val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attributes()).build()
                    am.requestAudioFocus(req)
                    focusRequest = req
                } else if (!on && focusRequest != null) {
                    (focusRequest as? AudioFocusRequest)?.let { am.abandonAudioFocusRequest(it) }
                    focusRequest = null
                }
            } else {
                if (on && focusRequest == null) {
                    @Suppress("DEPRECATION") am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    focusRequest = true
                } else if (!on && focusRequest != null) {
                    @Suppress("DEPRECATION") am.abandonAudioFocus(null)
                    focusRequest = null
                }
            }
        } catch (e: Exception) {}
    }

    private fun pick(t: TextToSpeech, lang: String) {
        if (pickedFor != lang) { chosen = pickVoice(t, lang); pickedFor = lang }
    }

    /** Prepara a voz e devolve a língua escolhida (pt-PT, pt-BR, pt) ou null. */
    fun prepare(ctx: Context, lang: String, promise: Promise) {
        ensure(ctx, {
            val t = tts
            if (t == null) promise.resolve(null) else { pick(t, lang); promise.resolve(chosen) }
        }, { promise.resolve(null) })
    }

    /** Fala sem esperar (respostas em voz do chat). */
    fun speak(ctx: Context, text: String, lang: String) {
        ensure(ctx, {
            val t = tts
            if (t != null) {
                pick(t, lang)
                try { t.setSpeechRate(1.0f) } catch (e: Exception) {}
                say(t, text, true, null)
            }
        }, {})
    }

    /** Fala e resolve quando a frase acaba: done, stopped, error ou unavailable. flush corta o que estava na fila. */
    fun speakAsync(ctx: Context, text: String, lang: String, rate: Double, flush: Boolean, promise: Promise) {
        ensure(ctx, {
            val t = tts
            if (t == null) promise.resolve("unavailable")
            else {
                pick(t, lang)
                if (chosen == null) promise.resolve("unavailable")
                else {
                    try { t.setSpeechRate(rate.toFloat().coerceIn(0.5f, 2.0f)) } catch (e: Exception) {}
                    say(t, text, flush, promise)
                }
            }
        }, { promise.resolve("unavailable") })
    }

    private fun say(t: TextToSpeech, text: String, flush: Boolean, promise: Promise?) {
        if (flush) utterances.keys.toList().forEach { utterances.remove(it)?.resolve("stopped") }
        val id = "fdaie${++seq}"
        if (promise != null) utterances[id] = promise
        focus(true)
        val max = try { TextToSpeech.getMaxSpeechInputLength() - 10 } catch (e: Exception) { 3900 }
        val r = try { t.speak(text.take(max), if (flush) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, Bundle(), id) } catch (e: Exception) { TextToSpeech.ERROR }
        if (r != TextToSpeech.SUCCESS) {
            utterances.remove(id)?.resolve("error")
            if (utterances.isEmpty()) focus(false)
        } else speaking = true
    }

    fun silence() {
        try { tts?.stop() } catch (e: Exception) {}
        utterances.keys.toList().forEach { utterances.remove(it)?.resolve("stopped") }
        speaking = false
        focus(false)
    }

    // ---------------------------------------------------------------- assistente do telefone

    /** true ou false a partir do Android 10 (RoleManager); null quando o Android não diz. */
    fun isAssistant(ctx: Context): Boolean? {
        if (Build.VERSION.SDK_INT < 29) return null
        return try {
            val rm = ctx.getSystemService(android.app.role.RoleManager::class.java) ?: return null
            if (!rm.isRoleAvailable(android.app.role.RoleManager.ROLE_ASSISTANT)) null
            else rm.isRoleHeld(android.app.role.RoleManager.ROLE_ASSISTANT)
        } catch (e: Exception) {
            null
        }
    }

    /** Ecrãs onde a pessoa escolhe a app de assistente digital, por ordem de preferência. */
    fun assistantSettingsIntents(): List<Intent> = listOf(
        Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
        Intent(Settings.ACTION_VOICE_INPUT_SETTINGS),
        Intent(Settings.ACTION_SETTINGS)
    )

    /** Atalho "Falar com o FDAIE" ao manter premido o ícone do NOTHING noutros ecrãs iniciais. */
    fun publishShortcut(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < 25) return false
        return try {
            val sm = ctx.getSystemService(ShortcutManager::class.java) ?: return false
            val i = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/assistant/voice")).setPackage(ctx.packageName)
            val s = ShortcutInfo.Builder(ctx, "fdaie-voz")
                .setShortLabel("Falar com o FDAIE")
                .setLongLabel("Falar com o FDAIE")
                .setIcon(Icon.createWithResource(ctx, R.drawable.ic_tile_fdaie))
                .setIntent(i)
                .build()
            sm.addDynamicShortcuts(listOf(s))
        } catch (e: Exception) {
            false
        }
    }
}
