package expo.modules.ponto.relogio

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Onde o Relógio guarda os alarmes e o temporizador: SharedPreferences da app, em JSON.
 * É a fonte de verdade: o JavaScript lê e escreve por RelogioModule, e o Android volta a marcar
 * tudo a partir daqui depois de reiniciar, de mudar a hora ou de mudar o fuso (ClockBootReceiver).
 */
object AlarmStore {
    private const val PREFS = "nothing_relogio"
    private const val KEY_ALARMS = "alarmes"
    private const val KEY_TIMER = "temporizador"
    private const val KEY_SCHEDULED = "marcados"
    const val MAX_ALARMS = 60

    private fun prefs(ctx: Context): SharedPreferences = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun toJson(a: Alarm): JSONObject = JSONObject()
        .put("id", a.id).put("hour", a.hour).put("minute", a.minute).put("days", a.days)
        .put("label", a.label).put("enabled", a.enabled).put("sound", a.sound).put("vibrate", a.vibrate)
        .put("gradual", a.gradual).put("snoozeMin", a.snoozeMin).put("snoozedUntil", a.snoozedUntil)
        .put("skipAt", a.skipAt).put("createdAt", a.createdAt)

    fun fromJson(o: JSONObject): Alarm? {
        val id = o.optString("id", "").trim()
        if (id.isEmpty() || id.length > 64) return null
        return AlarmMath.sanitize(
            Alarm(
                id = id,
                hour = o.optInt("hour", 7),
                minute = o.optInt("minute", 0),
                days = o.optInt("days", 0),
                label = o.optString("label", ""),
                enabled = o.optBoolean("enabled", true),
                sound = o.optString("sound", "").take(500),
                vibrate = o.optBoolean("vibrate", true),
                gradual = o.optBoolean("gradual", true),
                snoozeMin = o.optInt("snoozeMin", 10),
                snoozedUntil = o.optLong("snoozedUntil", 0L),
                skipAt = o.optLong("skipAt", 0L),
                createdAt = o.optLong("createdAt", 0L),
            )
        )
    }

    @Synchronized
    fun all(ctx: Context): List<Alarm> {
        val raw = prefs(ctx).getString(KEY_ALARMS, "[]") ?: "[]"
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.let { fromJson(it) } }
        } catch (e: Exception) {
            emptyList()
        }
    }

    @Synchronized
    fun saveAll(ctx: Context, list: List<Alarm>) {
        val arr = JSONArray()
        list.take(MAX_ALARMS).forEach { arr.put(toJson(AlarmMath.sanitize(it))) }
        prefs(ctx).edit().putString(KEY_ALARMS, arr.toString()).apply()
    }

    fun get(ctx: Context, id: String): Alarm? = all(ctx).firstOrNull { it.id == id }

    /** Grava (cria ou substitui) um alarme. Devolve false quando a lista já está cheia. */
    @Synchronized
    fun upsert(ctx: Context, a: Alarm): Boolean {
        val list = all(ctx).toMutableList()
        val i = list.indexOfFirst { it.id == a.id }
        if (i >= 0) list[i] = a else {
            if (list.size >= MAX_ALARMS) return false
            list.add(a)
        }
        saveAll(ctx, list)
        return true
    }

    @Synchronized
    fun remove(ctx: Context, id: String): Alarm? {
        val list = all(ctx).toMutableList()
        val i = list.indexOfFirst { it.id == id }
        if (i < 0) return null
        val gone = list.removeAt(i)
        saveAll(ctx, list)
        return gone
    }

    /** Último instante marcado por alarme (para saber o que tocou ou se perdeu com o telefone desligado). */
    fun scheduled(ctx: Context): Map<String, Long> = try {
        val o = JSONObject(prefs(ctx).getString(KEY_SCHEDULED, "{}") ?: "{}")
        o.keys().asSequence().associateWith { o.optLong(it, 0L) }
    } catch (e: Exception) { emptyMap() }

    fun setScheduled(ctx: Context, map: Map<String, Long>) {
        val o = JSONObject()
        map.forEach { (k, v) -> o.put(k, v) }
        prefs(ctx).edit().putString(KEY_SCHEDULED, o.toString()).apply()
    }

    fun timer(ctx: Context): TimerState = try {
        val o = JSONObject(prefs(ctx).getString(KEY_TIMER, "{}") ?: "{}")
        TimerState(o.optLong("totalMs", 0L), o.optLong("endAt", 0L), o.optLong("pausedLeft", 0L), o.optString("label", ""))
    } catch (e: Exception) { TimerState() }

    fun setTimer(ctx: Context, t: TimerState) {
        val o = JSONObject().put("totalMs", t.totalMs).put("endAt", t.endAt).put("pausedLeft", t.pausedLeft).put("label", t.label)
        prefs(ctx).edit().putString(KEY_TIMER, o.toString()).apply()
    }
}
