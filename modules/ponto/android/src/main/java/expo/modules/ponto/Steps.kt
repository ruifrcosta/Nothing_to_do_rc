package expo.modules.ponto

import android.Manifest
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import expo.modules.kotlin.Promise
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Passos do dia para a app Bem-estar.
 *
 * O contador do telefone (Sensor.TYPE_STEP_COUNTER) soma os passos desde o último arranque. Para saber
 * os passos de hoje guardamos uma base por dia e o que já se tinha contado antes de um reinício.
 * Quando o telefone arrancou depois da meia-noite, a base é zero e a contagem de hoje fica exacta.
 * Sem contador, o detector (TYPE_STEP_DETECTOR) só conta enquanto a app o estiver a ouvir.
 * No Android 10 ou superior, ler os sensores de passos exige a autorização ACTIVITY_RECOGNITION.
 */
object Steps {
    private const val PREFS = "ponto_steps"
    private const val HISTORY_DAYS = 90
    private val main = Handler(Looper.getMainLooper())
    private var detector: SensorEventListener? = null

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun dayOf(ms: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(ms))
    private fun sensors(ctx: Context): SensorManager? = ctx.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

    private fun midnight(): Long {
        val c = Calendar.getInstance()
        c.set(Calendar.HOUR_OF_DAY, 0)
        c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 0)
        c.set(Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    private fun bootTime(): Long = System.currentTimeMillis() - SystemClock.elapsedRealtime()

    private fun permissionNeeded(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q

    fun hasPermission(ctx: Context): Boolean {
        if (!permissionNeeded()) return true
        return ctx.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
    }

    private fun permissionState(ctx: Context): String =
        if (!permissionNeeded()) "not-needed" else if (hasPermission(ctx)) "granted" else "denied"

    fun info(ctx: Context): Map<String, Any?> {
        val m = sensors(ctx)
        return mapOf(
            "counter" to (m?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null),
            "detector" to (m?.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null),
            "permission" to permissionState(ctx),
            "sdk" to Build.VERSION.SDK_INT
        )
    }

    private fun history(ctx: Context): JSONObject = try {
        JSONObject(prefs(ctx).getString("hist", "{}") ?: "{}")
    } catch (e: Exception) {
        JSONObject()
    }

    private fun putHistory(ctx: Context, day: String, steps: Long) {
        val h = history(ctx)
        h.put(day, steps)
        val keys = mutableListOf<String>()
        val it = h.keys()
        while (it.hasNext()) keys.add(it.next())
        if (keys.size > HISTORY_DAYS) {
            keys.sort()
            for (k in keys.take(keys.size - HISTORY_DAYS)) h.remove(k)
        }
        prefs(ctx).edit().putString("hist", h.toString()).apply()
    }

    private fun historyMap(ctx: Context): Map<String, Int> {
        val h = history(ctx)
        val out = mutableMapOf<String, Int>()
        val it = h.keys()
        while (it.hasNext()) {
            val k = it.next()
            out[k] = h.optLong(k, 0L).toInt()
        }
        return out
    }

    /** Aplica uma leitura do contador e devolve os passos de hoje. */
    @Synchronized
    private fun applyCounter(ctx: Context, c: Long): Long {
        val p = prefs(ctx)
        val now = System.currentTimeMillis()
        val today = dayOf(now)
        val prevDay = p.getString("day", null)
        var base = p.getLong("base", -1L)
        val last = p.getLong("last", -1L)
        val lastAt = p.getLong("lastAt", 0L)
        var offset = p.getLong("offset", 0L)
        var since = p.getLong("since", midnight())
        val rebooted = last >= 0 && c < last
        val bootedToday = bootTime() >= midnight()

        if (prevDay == null || base < 0) {
            // Primeira leitura: se o telefone arrancou hoje, o contador é todo de hoje.
            offset = 0L
            if (bootedToday) { base = 0L; since = midnight() } else { base = c; since = now }
        } else if (prevDay != today) {
            // Fecha o dia anterior com a última leitura conhecida.
            if (last >= 0) putHistory(ctx, prevDay, (last - base + offset).coerceAtLeast(0L))
            offset = 0L
            when {
                rebooted || bootedToday -> { base = 0L; since = midnight() }
                last >= 0 && now - lastAt < 36L * 3600L * 1000L -> { base = last; since = midnight() }
                else -> { base = c; since = now }
            }
        } else if (rebooted) {
            // Mesmo dia, o telefone reiniciou: guarda o que já estava contado.
            offset += (last - base).coerceAtLeast(0L)
            base = 0L
        }
        val steps = (c - base + offset).coerceAtLeast(0L)
        p.edit()
            .putString("day", today)
            .putLong("base", base)
            .putLong("last", c)
            .putLong("lastAt", now)
            .putLong("offset", offset)
            .putLong("since", since)
            .putLong("steps", steps)
            .apply()
        putHistory(ctx, today, steps)
        return steps
    }

    private fun result(ctx: Context, mode: String, steps: Long, since: Long?): Map<String, Any?> = mapOf(
        "mode" to mode,
        "steps" to steps.toInt(),
        "since" to since?.toDouble(),
        "permission" to permissionState(ctx),
        "history" to historyMap(ctx)
    )

    private fun cached(ctx: Context, mode: String): Map<String, Any?> {
        val p = prefs(ctx)
        val today = dayOf(System.currentTimeMillis())
        val steps = if (p.getString("day", null) == today) p.getLong("steps", 0L) else 0L
        return result(ctx, mode, steps, if (p.getString("day", null) == today) p.getLong("since", midnight()) else null)
    }

    private fun detectorResult(ctx: Context): Map<String, Any?> {
        val p = prefs(ctx)
        val today = dayOf(System.currentTimeMillis())
        val steps = if (p.getString("detDay", null) == today) p.getLong("detCount", 0L) else 0L
        return result(ctx, "detector", steps, null)
    }

    /**
     * Lê o contador uma vez. mode: counter (leitura nova), stale (sem leitura nova a tempo, valor guardado),
     * detector (só há detector), permission (falta autorização) ou none (sem sensor de passos).
     */
    fun read(ctx: Context, promise: Promise) {
        val m = sensors(ctx)
        val counter = m?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        if (m == null || counter == null) {
            val hasDetector = m?.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null
            if (!hasDetector) { promise.resolve(result(ctx, "none", 0L, null)); return }
            if (!hasPermission(ctx)) { promise.resolve(result(ctx, "permission", 0L, null)); return }
            promise.resolve(detectorResult(ctx))
            return
        }
        if (!hasPermission(ctx)) { promise.resolve(result(ctx, "permission", 0L, null)); return }
        var done = false
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent?) {
                if (done || event == null || event.values.isEmpty()) return
                done = true
                try { m.unregisterListener(this) } catch (e: Exception) {}
                val steps = try { applyCounter(ctx, event.values[0].toLong()) } catch (e: Exception) { -1L }
                if (steps < 0) promise.resolve(cached(ctx, "stale"))
                else promise.resolve(result(ctx, "counter", steps, prefs(ctx).getLong("since", midnight())))
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }
        val ok = try { m.registerListener(listener, counter, SensorManager.SENSOR_DELAY_NORMAL, main) } catch (e: Exception) { false }
        if (!ok) { promise.resolve(cached(ctx, "stale")); return }
        main.postDelayed({
            if (!done) {
                done = true
                try { m.unregisterListener(listener) } catch (e: Exception) {}
                promise.resolve(cached(ctx, "stale"))
            }
        }, 4000L)
    }

    /** Detector de passos: só conta enquanto estiver ligado (com o ecrã dos passos aberto). */
    fun startDetector(ctx: Context): Boolean {
        if (detector != null) return true
        if (!hasPermission(ctx)) return false
        val m = sensors(ctx) ?: return false
        val sensor = m.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) ?: return false
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent?) {
                if (event == null) return
                val p = prefs(ctx)
                val today = dayOf(System.currentTimeMillis())
                val prevDay = p.getString("detDay", null)
                var count = p.getLong("detCount", 0L)
                if (prevDay != today) {
                    if (prevDay != null) putHistory(ctx, prevDay, count)
                    count = 0L
                }
                count += 1L
                p.edit().putString("detDay", today).putLong("detCount", count).apply()
                if (count % 10L == 0L) putHistory(ctx, today, count)
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }
        val ok = try { m.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL, main) } catch (e: Exception) { false }
        if (ok) detector = listener
        return ok
    }

    fun stopDetector(ctx: Context) {
        val l = detector ?: return
        detector = null
        try { sensors(ctx)?.unregisterListener(l) } catch (e: Exception) {}
        val p = prefs(ctx)
        val day = p.getString("detDay", null)
        if (day != null) putHistory(ctx, day, p.getLong("detCount", 0L))
    }
}

/**
 * Confirmação com o bloqueio do próprio aparelho (PIN, padrão, palavra-passe ou biometria, conforme o
 * telefone), usada pelo diário da app Bem-estar. Sem bloqueio configurado, devolve "unavailable".
 */
object DeviceCheck {
    const val REQUEST = 47021
    private var pending: Promise? = null

    private fun keyguard(ctx: Context): KeyguardManager? = ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager

    fun secure(ctx: Context): Boolean {
        val km = keyguard(ctx) ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) km.isDeviceSecure else km.isKeyguardSecure
    }

    @Suppress("DEPRECATION")
    fun confirm(ctx: Context, activity: Activity?, title: String, text: String, promise: Promise) {
        val km = keyguard(ctx)
        if (km == null || activity == null || !secure(ctx)) { promise.resolve("unavailable"); return }
        val intent = try { km.createConfirmDeviceCredentialIntent(title, text) } catch (e: Exception) { null }
        if (intent == null) { promise.resolve("unavailable"); return }
        pending?.resolve("cancelled")
        pending = promise
        try {
            activity.startActivityForResult(intent, REQUEST)
        } catch (e: Exception) {
            pending = null
            promise.resolve("unavailable")
        }
    }

    fun onResult(requestCode: Int, resultCode: Int) {
        if (requestCode != REQUEST) return
        val p = pending ?: return
        pending = null
        p.resolve(if (resultCode == Activity.RESULT_OK) "ok" else "cancelled")
    }
}
