package com.osam.nothing.watch.data

import org.json.JSONObject

/*
 * Estado enviado pelo telefone (apps/saude/watchSync.ts, função buildWatchState) pela Data Layer,
 * no caminho /nothing/state. O relógio guarda a última cópia e calcula o tempo decorrido sozinho.
 */

data class Stage(val from: Double, val title: String, val text: String)

data class PhoneFast(
    val allowed: Boolean,
    val active: Boolean,
    val start: Long,
    val targetH: Double,
    val plan: String,
    val streak: Int,
)

data class PhoneWater(val day: String, val ml: Int, val goal: Int, val glass: Int)

data class PhoneKcal(val day: String, val total: Int, val reference: Int?, val hidden: Boolean)

data class PhoneMedia(val active: Boolean, val playing: Boolean, val title: String, val artist: String, val app: String)

data class PhoneState(
    val t: Long,
    val fast: PhoneFast,
    val stages: List<Stage>,
    val water: PhoneWater,
    val kcal: PhoneKcal,
    val phoneSteps: Int?,
    val stepsDay: String,
    val media: PhoneMedia,
) {
    companion object {
        /** Lê o JSON do telefone. Devolve null se não for um estado válido. */
        fun parse(json: String): PhoneState? = try {
            val o = JSONObject(json)
            val t = o.optLong("t", 0L)
            if (t <= 0L) null else {
                val f = o.optJSONObject("fast") ?: JSONObject()
                val w = o.optJSONObject("water") ?: JSONObject()
                val k = o.optJSONObject("kcal") ?: JSONObject()
                val s = o.optJSONObject("steps") ?: JSONObject()
                val m = o.optJSONObject("media") ?: JSONObject()
                val list = o.optJSONArray("stages")
                val stages = mutableListOf<Stage>()
                if (list != null) {
                    for (i in 0 until list.length()) {
                        val x = list.optJSONObject(i) ?: continue
                        val title = x.optString("title")
                        if (title.isNotBlank()) stages.add(Stage(x.optDouble("from", 0.0), title, x.optString("text")))
                    }
                }
                PhoneState(
                    t = t,
                    fast = PhoneFast(
                        allowed = f.optBoolean("allowed", false),
                        active = f.optBoolean("active", false),
                        start = f.optLong("start", 0L),
                        targetH = f.optDouble("targetH", 16.0).takeIf { it > 0 && it <= 72 } ?: 16.0,
                        plan = f.optString("plan", ""),
                        streak = f.optInt("streak", 0),
                    ),
                    stages = stages.sortedBy { it.from }.ifEmpty { DEFAULT_STAGES },
                    water = PhoneWater(
                        day = w.optString("day", ""),
                        ml = w.optInt("ml", 0).coerceAtLeast(0),
                        goal = w.optInt("goal", 2000).takeIf { it > 0 } ?: 2000,
                        glass = w.optInt("glass", 250).takeIf { it in 50..1000 } ?: 250,
                    ),
                    kcal = PhoneKcal(
                        day = k.optString("day", ""),
                        total = k.optInt("total", 0).coerceAtLeast(0),
                        reference = if (k.isNull("reference")) null else k.optInt("reference", 0).takeIf { it > 0 },
                        hidden = k.optBoolean("hidden", false),
                    ),
                    phoneSteps = if (s.isNull("phone")) null else s.optInt("phone", -1).takeIf { it >= 0 },
                    stepsDay = s.optString("day", ""),
                    media = PhoneMedia(
                        active = m.optBoolean("active", false),
                        playing = m.optBoolean("playing", false),
                        title = m.optString("title", ""),
                        artist = m.optString("artist", ""),
                        app = m.optString("app", ""),
                    ),
                )
            }
        } catch (e: Exception) {
            null
        }
    }
}

/** Fases do jejum quando o telefone ainda não enviou as suas (as mesmas da app Jejum). */
val DEFAULT_STAGES = listOf(
    Stage(0.0, "Digestão", "O corpo ainda usa a energia da última refeição."),
    Stage(4.0, "Glicemia a estabilizar", "O fígado vai libertando glicose a partir das reservas de glicogénio."),
    Stage(12.0, "Mais gordura como energia", "O corpo passa a usar uma parte maior de gordura como fonte de energia."),
    Stage(16.0, "Cetose ligeira", "Em muitas pessoas começa a produção de corpos cetónicos em pequenas quantidades."),
    Stage(24.0, "Jejum prolongado", "Jejuns com mais de 24 horas só com acompanhamento de um profissional de saúde."),
)

const val STAGES_NOTE = "Informação geral, não substitui aconselhamento médico."
