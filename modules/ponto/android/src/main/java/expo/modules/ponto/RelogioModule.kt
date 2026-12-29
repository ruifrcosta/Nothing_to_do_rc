package expo.modules.ponto

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ponto.relogio.Alarm
import expo.modules.ponto.relogio.AlarmMath
import expo.modules.ponto.relogio.AlarmStore
import expo.modules.ponto.relogio.ClockScheduler
import expo.modules.ponto.relogio.Ringing
import expo.modules.ponto.relogio.TimerState
import org.json.JSONObject
import java.time.ZoneId

/**
 * Ponte do Relógio do NOTHING (NothingRelogio): alarmes, temporizador, toques e autorizações.
 * Os alarmes ficam guardados no Android (AlarmStore) e tocam pelo AlarmService, sem outra app de relógio.
 * Em JavaScript: modules/ponto/relogio.ts. Numa versão instalada sem este módulo, o JavaScript avisa.
 */
class RelogioModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    private var preview: MediaPlayer? = null

    private fun start(i: Intent): Boolean {
        val act = appContext.currentActivity
        return try {
            if (act != null) act.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: ActivityNotFoundException) { false } catch (e: SecurityException) { false }
    }

    private fun describe(a: Alarm, now: Long, zone: ZoneId): Map<String, Any?> = mapOf(
        "id" to a.id, "hour" to a.hour, "minute" to a.minute, "days" to a.days, "label" to a.label,
        "enabled" to a.enabled, "sound" to a.sound, "vibrate" to a.vibrate, "gradual" to a.gradual,
        "snoozeMin" to a.snoozeMin, "snoozedUntil" to a.snoozedUntil.toDouble(), "skipAt" to a.skipAt.toDouble(),
        "createdAt" to a.createdAt.toDouble(), "next" to AlarmMath.next(a, now, zone)?.toDouble(),
    )

    private fun list(): List<Map<String, Any?>> {
        val now = System.currentTimeMillis()
        val zone = ZoneId.systemDefault()
        return AlarmStore.all(ctx).map { describe(it, now, zone) }
    }

    private fun timerMap(): Map<String, Any?> {
        val t = AlarmStore.timer(ctx)
        val now = System.currentTimeMillis()
        return mapOf(
            "totalMs" to t.totalMs.toDouble(), "endAt" to t.endAt.toDouble(), "pausedLeft" to t.pausedLeft.toDouble(),
            "label" to t.label, "running" to t.running, "paused" to t.paused, "left" to t.left(now).toDouble(),
        )
    }

    private fun stopPreview() {
        try { preview?.stop() } catch (e: Exception) {}
        try { preview?.release() } catch (e: Exception) {}
        preview = null
    }

    override fun definition() = ModuleDefinition {
        Name("NothingRelogio")

        OnCreate { try { ClockScheduler.channels(ctx) } catch (e: Exception) {} }
        OnDestroy { stopPreview() }

        Function("version") { 1 }
        Function("list") { list() }

        /** Grava um alarme (JSON com os campos de Alarm) e volta a marcar todos. Devolve a lista nova. */
        Function("save") { json: String ->
            val a = AlarmStore.fromJson(JSONObject(json)) ?: throw IllegalArgumentException("Alarme inválido")
            val withDate = if (a.createdAt == 0L) a.copy(createdAt = System.currentTimeMillis()) else a
            if (!AlarmStore.upsert(ctx, withDate)) throw IllegalStateException("Limite de ${AlarmStore.MAX_ALARMS} alarmes")
            ClockScheduler.rescheduleAll(ctx)
            list()
        }
        Function("remove") { id: String ->
            AlarmStore.remove(ctx, id)
            ClockScheduler.rescheduleAll(ctx)
            list()
        }
        Function("setEnabled") { id: String, on: Boolean ->
            AlarmStore.get(ctx, id)?.let { AlarmStore.upsert(ctx, it.copy(enabled = on, snoozedUntil = 0L, skipAt = 0L)) }
            ClockScheduler.rescheduleAll(ctx)
            list()
        }
        /** Salta só a próxima vez de um alarme repetido (ou volta atrás). */
        Function("skipNext") { id: String, skip: Boolean ->
            val now = System.currentTimeMillis()
            AlarmStore.get(ctx, id)?.let { a ->
                val plain = a.copy(skipAt = 0L, snoozedUntil = 0L)
                val at = if (skip) AlarmMath.next(plain, now, ZoneId.systemDefault()) ?: 0L else 0L
                AlarmStore.upsert(ctx, a.copy(skipAt = at, snoozedUntil = 0L))
            }
            ClockScheduler.rescheduleAll(ctx)
            list()
        }
        Function("reschedule") {
            val s = ClockScheduler.rescheduleAll(ctx)
            ClockScheduler.restoreTimer(ctx)
            if (s == null) null else mapOf("id" to s.first.id, "at" to s.second.toDouble())
        }
        Function("nextAlarm") {
            val s = AlarmMath.soonest(AlarmStore.all(ctx), System.currentTimeMillis(), ZoneId.systemDefault())
            if (s == null) null else mapOf("id" to s.first.id, "at" to s.second.toDouble(), "label" to s.first.label)
        }
        Function("ringing") { Ringing.current?.let { mapOf("kind" to it.kind, "id" to it.id, "label" to it.label, "startedAt" to it.startedAt.toDouble()) } }

        // Autorizações: alarmes exactos (Android 12 ou seguinte), ecrã completo (Android 14 ou seguinte), notificações.
        Function("status") {
            mapOf(
                "sdk" to Build.VERSION.SDK_INT,
                "exact" to ClockScheduler.canExact(ctx),
                "fullScreen" to ClockScheduler.canFullScreen(ctx),
                "notifications" to ClockScheduler.notificationsOn(ctx),
            )
        }
        Function("openExactSettings") {
            if (Build.VERSION.SDK_INT < 31) false
            else start(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${ctx.packageName}"))) ||
                start(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}")))
        }
        Function("openFullScreenSettings") {
            if (Build.VERSION.SDK_INT < 34) false
            else start(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${ctx.packageName}"))) ||
                start(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
        }

        /** Toques de alarme do próprio telefone (RingtoneManager), sem descarregar nada. */
        AsyncFunction("ringtones") {
            val out = mutableListOf<Map<String, String>>()
            try {
                val rm = RingtoneManager(ctx)
                rm.setType(RingtoneManager.TYPE_ALARM)
                val c = rm.cursor
                while (c.moveToNext() && out.size < 200) {
                    val title = c.getString(RingtoneManager.TITLE_COLUMN_INDEX) ?: continue
                    val uri = rm.getRingtoneUri(c.position)?.toString() ?: continue
                    out.add(mapOf("title" to title, "uri" to uri))
                }
            } catch (e: Exception) {}
            out
        }
        Function("previewSound") { uri: String ->
            stopPreview()
            val target = if (uri.isBlank()) RingtoneManager.getActualDefaultRingtoneUri(ctx, RingtoneManager.TYPE_ALARM) ?: Settings.System.DEFAULT_ALARM_ALERT_URI else Uri.parse(uri)
            try {
                val mp = MediaPlayer()
                mp.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                mp.setDataSource(ctx, target)
                mp.setVolume(0.6f, 0.6f)
                mp.prepare()
                mp.start()
                preview = mp
                true
            } catch (e: Exception) { stopPreview(); false }
        }
        Function("stopPreview") { stopPreview(); true }

        // Temporizador.
        Function("timer") { timerMap() }
        Function("startTimer") { seconds: Double, label: String ->
            ClockScheduler.applyTimer(ctx, TimerState.start(seconds.toLong(), label, System.currentTimeMillis()))
            timerMap()
        }
        Function("pauseTimer") { ClockScheduler.applyTimer(ctx, AlarmStore.timer(ctx).pause(System.currentTimeMillis())); timerMap() }
        Function("resumeTimer") { ClockScheduler.applyTimer(ctx, AlarmStore.timer(ctx).resume(System.currentTimeMillis())); timerMap() }
        Function("addTimer") { seconds: Double -> ClockScheduler.applyTimer(ctx, AlarmStore.timer(ctx).add((seconds * 1000).toLong(), System.currentTimeMillis())); timerMap() }
        Function("cancelTimer") { ClockScheduler.applyTimer(ctx, TimerState()); timerMap() }
    }
}
