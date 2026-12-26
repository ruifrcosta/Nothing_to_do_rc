package expo.modules.ponto

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import expo.modules.kotlin.Promise
import java.util.Locale

/** Voz do FDAIE: ouvir com o reconhecimento de fala do Android e responder com a síntese de voz do Android. */
object Voice {
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var recognizer: SpeechRecognizer? = null

    fun available(ctx: Context): Boolean =
        SpeechRecognizer.isRecognitionAvailable(ctx) || (Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx))

    /** Tem de correr na linha principal. Resolve com o texto reconhecido ou rejeita com o motivo. */
    fun listen(ctx: Context, lang: String, promise: Promise) {
        recognizer?.destroy()
        val r = when {
            SpeechRecognizer.isRecognitionAvailable(ctx) -> SpeechRecognizer.createSpeechRecognizer(ctx)
            Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx) -> SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
            else -> { promise.reject("unavailable", "Este telefone não tem reconhecimento de fala.", null); return }
        }
        recognizer = r
        var done = false
        r.setRecognitionListener(object : RecognitionListener {
            override fun onResults(results: Bundle?) {
                if (done) return; done = true
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (text.isNullOrBlank()) promise.reject("empty", "Não ouvi nada.", null) else promise.resolve(text)
                r.destroy(); recognizer = null
            }
            override fun onError(error: Int) {
                if (done) return; done = true
                val code = when (error) {
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "empty"
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network"
                    else -> "error"
                }
                promise.reject(code, "Falha no reconhecimento ($error).", null)
                r.destroy(); recognizer = null
            }
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        r.startListening(i)
    }

    fun stop() { recognizer?.stopListening() }

    fun speak(ctx: Context, text: String, lang: String) {
        val say = {
            tts?.language = Locale.forLanguageTag(lang)
            tts?.speak(text.take(3500), TextToSpeech.QUEUE_FLUSH, null, "fdaie")
        }
        if (tts != null && ttsReady) { say(); return }
        tts = TextToSpeech(ctx.applicationContext) { status ->
            ttsReady = status == TextToSpeech.SUCCESS
            if (ttsReady) say()
        }
    }

    fun silence() { tts?.stop() }
}
