package com.osam.nothing.watch.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/*
 * Dados do relógio, em SharedPreferences (ficam só no relógio):
 *  phone       último estado recebido do telefone
 *  local_fast  jejum começado ou terminado no relógio e ainda não confirmado pelo telefone
 *  water_adds  copos registados no relógio
 *  queue       pedidos por entregar ao telefone (fica guardada até haver ligação)
 *  steps_*     contador de passos do próprio relógio
 */
object WatchStore {
    private const val PREFS = "nothing_watch"
    private const val MAX_QUEUE = 100

    private val _changes = MutableStateFlow(0L)
    /** Muda sempre que os dados mudam, para a interface voltar a desenhar. */
    val changes: StateFlow<Long> = _changes

    private val lock = Any()

    private fun prefs(ctx: Context): SharedPreferences = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun bump() { _changes.value = System.currentTimeMillis() }

    fun dayKey(ms: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(Date(ms))
    fun newId(): String = UUID.randomUUID().toString()

    // ---------------------------------------------------------------- telefone

    fun phone(ctx: Context): PhoneState? = prefs(ctx).getString("phone", null)?.let { PhoneState.parse(it) }

    /** Última vez que chegou estado do telefone (hora do relógio), 0 se nunca. */
    fun phoneSeenAt(ctx: Context): Long = prefs(ctx).getLong("phone_seen", 0L)

    /** Guarda o estado do telefone se for válido e mais recente do que o guardado. */
    fun savePhone(ctx: Context, json: String): Boolean {
        val next = PhoneState.parse(json) ?: return false
        synchronized(lock) {
            val prev = phone(ctx)
            if (prev != null && prev.t > next.t) return false
            val adds = pruneWater(ctx, next.t)
            prefs(ctx).edit().putString("phone", json).putLong("phone_seen", System.currentTimeMillis()).putString("water_adds", adds.toString()).apply()
        }
        bump()
        return true
    }

    // ---------------------------------------------------------------- jejum

    data class LocalFast(val active: Boolean, val start: Long, val targetH: Double, val at: Long)

    private fun localFast(ctx: Context): LocalFast? = prefs(ctx).getString("local_fast", null)?.let {
        try {
            val o = JSONObject(it)
            LocalFast(o.optBoolean("active"), o.optLong("start"), o.optDouble("targetH", 16.0), o.optLong("at"))
        } catch (e: Exception) { null }
    }

    fun setLocalFast(ctx: Context, f: LocalFast) {
        val o = JSONObject().put("active", f.active).put("start", f.start).put("targetH", f.targetH).put("at", f.at)
        prefs(ctx).edit().putString("local_fast", o.toString()).apply()
        bump()
    }

    data class FastView(
        val allowed: Boolean,
        val active: Boolean,
        val start: Long,
        val targetH: Double,
        val stages: List<Stage>,
        /** true quando a última alteração foi feita no relógio e o telefone ainda não a confirmou. */
        val pending: Boolean,
        val streak: Int,
    ) {
        fun hours(now: Long): Double = if (active && start > 0) ((now - start).coerceAtLeast(0L)) / 3_600_000.0 else 0.0
        fun progress(now: Long): Float = if (targetH > 0) (hours(now) / targetH).coerceIn(0.0, 1.0).toFloat() else 0f
        fun endAt(): Long = start + (targetH * 3_600_000.0).toLong()
        fun stageIndex(now: Long): Int {
            val h = hours(now)
            var i = 0
            stages.forEachIndexed { k, s -> if (h >= s.from) i = k }
            return i
        }
        fun stage(now: Long): Stage = stages.getOrElse(stageIndex(now)) { DEFAULT_STAGES[0] }
        fun nextStage(now: Long): Stage? = stages.getOrNull(stageIndex(now) + 1)
    }

    /** Jejum a mostrar: o do relógio se for mais recente do que o último estado do telefone, senão o do telefone. */
    fun fast(ctx: Context): FastView {
        val phone = phone(ctx)
        val local = localFast(ctx)
        val phoneT = phone?.t ?: 0L
        val stages = phone?.stages ?: DEFAULT_STAGES
        return if (local != null && local.at > phoneT) {
            FastView(phone?.fast?.allowed ?: false, local.active, local.start, local.targetH, stages, true, phone?.fast?.streak ?: 0)
        } else {
            val f = phone?.fast
            FastView(f?.allowed ?: false, f?.active ?: false, f?.start ?: 0L, f?.targetH ?: 16.0, stages, false, f?.streak ?: 0)
        }
    }

    // ---------------------------------------------------------------- água

    private fun waterAdds(ctx: Context): JSONArray = try {
        JSONArray(prefs(ctx).getString("water_adds", "[]"))
    } catch (e: Exception) { JSONArray() }

    /** Tira os copos já incluídos no estado do telefone (entregues antes desse estado) e os de dias anteriores. */
    private fun pruneWater(ctx: Context, phoneT: Long): JSONArray {
        val today = dayKey(System.currentTimeMillis())
        val out = JSONArray()
        val list = waterAdds(ctx)
        for (i in 0 until list.length()) {
            val o = list.optJSONObject(i) ?: continue
            val sentAt = o.optLong("sentAt", 0L)
            if (dayKey(o.optLong("at")) != today) continue
            if (sentAt in 1 until phoneT) continue
            out.put(o)
        }
        return out
    }

    fun addWaterLocal(ctx: Context, id: String, at: Long, ml: Int) {
        synchronized(lock) {
            val list = waterAdds(ctx).put(JSONObject().put("id", id).put("at", at).put("ml", ml).put("sentAt", 0L))
            prefs(ctx).edit().putString("water_adds", list.toString()).apply()
        }
        bump()
    }

    private fun markWaterSent(ctx: Context, ids: Set<String>, at: Long) {
        val list = waterAdds(ctx)
        for (i in 0 until list.length()) {
            val o = list.optJSONObject(i) ?: continue
            if (o.optString("id") in ids && o.optLong("sentAt", 0L) == 0L) o.put("sentAt", at)
        }
        prefs(ctx).edit().putString("water_adds", list.toString()).apply()
    }

    data class WaterView(val ml: Int, val goal: Int, val glass: Int)

    fun water(ctx: Context): WaterView {
        val now = System.currentTimeMillis()
        val today = dayKey(now)
        val phone = phone(ctx)
        val base = if (phone != null && phone.water.day == today) phone.water.ml else 0
        val list = waterAdds(ctx)
        var extra = 0
        for (i in 0 until list.length()) {
            val o = list.optJSONObject(i) ?: continue
            if (dayKey(o.optLong("at")) != today) continue
            val sentAt = o.optLong("sentAt", 0L)
            if (sentAt == 0L || phone == null || sentAt >= phone.t) extra += o.optInt("ml", 0)
        }
        return WaterView(base + extra, phone?.water?.goal ?: 2000, phone?.water?.glass ?: 250)
    }

    // ---------------------------------------------------------------- fila de pedidos

    fun queue(ctx: Context): List<JSONObject> {
        val arr = try { JSONArray(prefs(ctx).getString("queue", "[]")) } catch (e: Exception) { JSONArray() }
        return (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
    }

    fun enqueue(ctx: Context, cmd: JSONObject) {
        synchronized(lock) {
            val list = queue(ctx).toMutableList()
            list.add(cmd)
            while (list.size > MAX_QUEUE) list.removeAt(0)
            prefs(ctx).edit().putString("queue", JSONArray(list).toString()).apply()
        }
        bump()
    }

    /** Tira da fila os pedidos entregues. */
    fun delivered(ctx: Context, ids: Set<String>) {
        if (ids.isEmpty()) return
        synchronized(lock) {
            val left = queue(ctx).filter { it.optString("id") !in ids }
            prefs(ctx).edit().putString("queue", JSONArray(left).toString()).apply()
            markWaterSent(ctx, ids, System.currentTimeMillis())
        }
        bump()
    }

    // ---------------------------------------------------------------- passos do relógio

    /**
     * Passos de hoje a partir do contador do sensor (conta desde o último arranque do relógio).
     * Num dia novo, a base é o último valor lido na véspera.
     */
    fun stepsToday(ctx: Context, total: Float): Int {
        val steps = synchronized(lock) {
            val p = prefs(ctx)
            val today = dayKey(System.currentTimeMillis())
            var base = p.getFloat("steps_base", -1f)
            val day = p.getString("steps_day", "")
            val last = p.getFloat("steps_last", -1f)
            if (day != today) base = if (last >= 0f && last <= total) last else total
            if (base < 0f || total < base) base = total
            val value = (total - base).toInt().coerceAtLeast(0)
            p.edit().putString("steps_day", today).putFloat("steps_base", base).putFloat("steps_last", total).putInt("steps_today", value).apply()
            value
        }
        bump()
        return steps
    }

    /** Último valor de passos do relógio, se for de hoje. */
    fun lastWatchSteps(ctx: Context): Int? {
        val p = prefs(ctx)
        return if (p.getString("steps_day", "") == dayKey(System.currentTimeMillis())) p.getInt("steps_today", 0) else null
    }
}
