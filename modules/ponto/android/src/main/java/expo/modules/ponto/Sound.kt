package expo.modules.ponto

import android.content.Context
import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import android.media.audiofx.Virtualizer

/**
 * Centro de som do NOTHING: equalizador, reforço de graves, som envolvente e reforço de volume,
 * com os efeitos oficiais do Android (android.media.audiofx).
 * Sessão 0 aplica à saída geral do telefone onde o fabricante o permite; caso contrário,
 * a pessoa pode aplicar só ao som do NOTHING. Os valores ficam guardados e voltam ao abrir a app.
 */
object Sound {
    private const val PREFS = "ponto_som"
    private const val PRIORITY = 0

    private var session = 0
    private var eq: Equalizer? = null
    private var bass: BassBoost? = null
    private var virt: Virtualizer? = null
    private var loud: LoudnessEnhancer? = null
    @Volatile private var error: String? = null

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @Synchronized
    private fun release() {
        listOf(eq, bass, virt, loud).forEach { try { it?.release() } catch (e: Exception) {} }
        eq = null; bass = null; virt = null; loud = null
    }

    /** Cria os efeitos na sessão escolhida. Cada efeito pode faltar no telefone: os outros continuam. */
    @Synchronized
    private fun ensure(): Boolean {
        if (eq != null || bass != null || virt != null || loud != null) return true
        error = null
        eq = try { Equalizer(PRIORITY, session) } catch (e: Throwable) { error = e.javaClass.simpleName; null }
        bass = try { BassBoost(PRIORITY, session) } catch (e: Throwable) { null }
        virt = try { Virtualizer(PRIORITY, session) } catch (e: Throwable) { null }
        loud = try { LoudnessEnhancer(session) } catch (e: Throwable) { null }
        return eq != null || bass != null || virt != null || loud != null
    }

    @Synchronized
    fun info(ctx: Context): Map<String, Any?> {
        val p = prefs(ctx)
        val ok = ensure()
        val bands = mutableListOf<Map<String, Any?>>()
        val presets = mutableListOf<String>()
        var min = -1500
        var max = 1500
        eq?.let { e ->
            try {
                val range = e.bandLevelRange
                min = range[0].toInt(); max = range[1].toInt()
                for (i in 0 until e.numberOfBands.toInt()) {
                    val b = i.toShort()
                    bands.add(mapOf("index" to i, "hz" to e.getCenterFreq(b) / 1000, "level" to e.getBandLevel(b).toInt()))
                }
                for (i in 0 until e.numberOfPresets.toInt()) presets.add(e.getPresetName(i.toShort()))
            } catch (ex: Exception) {}
        }
        return mapOf(
            "available" to ok,
            "error" to error,
            "session" to session,
            "enabled" to p.getBoolean("on", false),
            "min" to min, "max" to max,
            "bands" to bands,
            "systemPresets" to presets,
            "bass" to p.getInt("bass", 0), "bassSupported" to (bass?.strengthSupported ?: false),
            "virtualizer" to p.getInt("virt", 0), "virtualizerSupported" to (virt?.strengthSupported ?: false),
            "loudness" to p.getInt("loud", 0), "loudnessSupported" to (loud != null)
        )
    }

    @Synchronized
    fun setEnabled(ctx: Context, on: Boolean): Boolean {
        prefs(ctx).edit().putBoolean("on", on).apply()
        if (!ensure()) return false
        listOf(eq, bass, virt, loud).forEach { try { it?.setEnabled(on) } catch (e: Exception) {} }
        if (on) restore(ctx)
        return true
    }

    @Synchronized
    fun setBand(ctx: Context, index: Int, level: Int): Boolean {
        val e = (if (ensure()) eq else null) ?: return false
        return try {
            val range = e.bandLevelRange
            val v = level.coerceIn(range[0].toInt(), range[1].toInt())
            e.setBandLevel(index.toShort(), v.toShort())
            prefs(ctx).edit().putInt("band$index", v).remove("preset").apply()
            true
        } catch (ex: Exception) { false }
    }

    @Synchronized
    fun useSystemPreset(ctx: Context, index: Int): Boolean {
        val e = (if (ensure()) eq else null) ?: return false
        return try {
            e.usePreset(index.toShort())
            val ed = prefs(ctx).edit().putInt("preset", index)
            for (i in 0 until e.numberOfBands.toInt()) ed.putInt("band$i", e.getBandLevel(i.toShort()).toInt())
            ed.apply()
            true
        } catch (ex: Exception) { false }
    }

    @Synchronized
    fun setBass(ctx: Context, strength: Int): Boolean {
        val b = (if (ensure()) bass else null) ?: return false
        return try {
            val v = strength.coerceIn(0, 1000)
            b.setStrength(v.toShort())
            prefs(ctx).edit().putInt("bass", v).apply(); true
        } catch (ex: Exception) { false }
    }

    @Synchronized
    fun setVirtualizer(ctx: Context, strength: Int): Boolean {
        val v0 = (if (ensure()) virt else null) ?: return false
        return try {
            val v = strength.coerceIn(0, 1000)
            v0.setStrength(v.toShort())
            prefs(ctx).edit().putInt("virt", v).apply(); true
        } catch (ex: Exception) { false }
    }

    /** Reforço de volume em milibéis (0 a 1500, ou seja até 15 dB). */
    @Synchronized
    fun setLoudness(ctx: Context, gain: Int): Boolean {
        val l = (if (ensure()) loud else null) ?: return false
        return try {
            val v = gain.coerceIn(0, 1500)
            l.setTargetGain(v)
            prefs(ctx).edit().putInt("loud", v).apply(); true
        } catch (ex: Exception) { false }
    }

    /** Muda a sessão de áudio (0 = saída geral) e volta a aplicar os valores guardados. */
    @Synchronized
    fun setSession(ctx: Context, id: Int): Boolean {
        session = id.coerceAtLeast(0)
        release()
        if (!ensure()) return false
        if (prefs(ctx).getBoolean("on", false)) setEnabled(ctx, true)
        return true
    }

    /** Repõe os valores guardados. Corre ao abrir a app, só se o centro de som estiver ligado. */
    @Synchronized
    fun restore(ctx: Context) {
        val p = prefs(ctx)
        if (!p.getBoolean("on", false)) return
        if (!ensure()) return
        try {
            eq?.let { e ->
                e.setEnabled(true)
                val range = e.bandLevelRange
                for (i in 0 until e.numberOfBands.toInt()) {
                    if (p.contains("band$i")) e.setBandLevel(i.toShort(), p.getInt("band$i", 0).coerceIn(range[0].toInt(), range[1].toInt()).toShort())
                }
            }
        } catch (ex: Exception) {}
        try { bass?.let { it.setEnabled(true); if (it.strengthSupported) it.setStrength(p.getInt("bass", 0).coerceIn(0, 1000).toShort()) } } catch (ex: Exception) {}
        try { virt?.let { it.setEnabled(true); if (it.strengthSupported) it.setStrength(p.getInt("virt", 0).coerceIn(0, 1000).toShort()) } } catch (ex: Exception) {}
        try { loud?.let { it.setEnabled(true); it.setTargetGain(p.getInt("loud", 0).coerceIn(0, 1500)) } } catch (ex: Exception) {}
    }

    /** Põe tudo a zero e desliga. */
    @Synchronized
    fun reset(ctx: Context): Boolean {
        prefs(ctx).edit().clear().apply()
        listOf(eq, bass, virt, loud).forEach { try { it?.setEnabled(false) } catch (e: Exception) {} }
        eq?.let { e -> try { for (i in 0 until e.numberOfBands.toInt()) e.setBandLevel(i.toShort(), 0) } catch (ex: Exception) {} }
        try { bass?.setStrength(0) } catch (ex: Exception) {}
        try { virt?.setStrength(0) } catch (ex: Exception) {}
        try { loud?.setTargetGain(0) } catch (ex: Exception) {}
        return true
    }
}
