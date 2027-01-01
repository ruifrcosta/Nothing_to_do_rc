package expo.modules.ponto.relogio

import android.app.AlarmManager
import expo.modules.ponto.Lingua
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import expo.modules.ponto.R
import java.text.SimpleDateFormat
import java.time.ZoneId
import java.util.Date
import java.util.Locale

/**
 * Marca os alarmes e o temporizador no AlarmManager do Android.
 *
 * Alarmes: setAlarmClock (hora exacta, mesmo em repouso, com o ícone de alarme na barra de estado e a hora
 * no ecrã de bloqueio). Sem a autorização de alarmes exactos (Android 12 ou seguinte), setAndAllowWhileIdle,
 * que pode chegar com alguns minutos de atraso; a app avisa e leva ao passo Alarmes e lembretes.
 *
 * Temporizador: alarme exacto no fim e uma notificação contínua com a contagem decrescente desenhada pelo
 * próprio Android (cronómetro da notificação), sem nenhum serviço a correr enquanto conta.
 */
object ClockScheduler {
    const val CH_ALARM = "relogio_alarme"
    const val CH_ALARM_SOUND = "relogio_alarme_som"
    const val CH_TIMER = "relogio_temporizador"
    const val CH_NOTICE = "relogio_aviso"

    const val NOTIF_RING = 0x5201
    const val NOTIF_TIMER = 0x5202
    const val NOTIF_NOTICE = 0x5203
    const val NOTIF_FALLBACK = 0x5204
    private const val RC_TIMER = 0x52_ff01
    private const val RC_SHOW = 0x52_ff02

    private fun am(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    private fun nm(ctx: Context) = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun canExact(ctx: Context): Boolean = Build.VERSION.SDK_INT < 31 || am(ctx).canScheduleExactAlarms()

    fun canFullScreen(ctx: Context): Boolean = Build.VERSION.SDK_INT < 34 || nm(ctx).canUseFullScreenIntent()

    fun notificationsOn(ctx: Context): Boolean = nm(ctx).areNotificationsEnabled()

    fun hhmm(ms: Long): String = SimpleDateFormat("HH:mm", Locale.forLanguageTag("pt-PT")).format(Date(ms))

    /** Canais de notificação do relógio (criar várias vezes não faz mal). */
    fun channels(ctx: Context) {
        val n = nm(ctx)
        val alarm = NotificationChannel(CH_ALARM, Lingua.s(ctx, R.string.relogio_canal_alarme), NotificationManager.IMPORTANCE_HIGH).apply {
            description = Lingua.s(ctx, R.string.relogio_canal_alarme_desc)
            setSound(null, null) // o som sai do AlarmService, com volume gradual
            enableVibration(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setBypassDnd(true)
        }
        val sound = NotificationChannel(CH_ALARM_SOUND, Lingua.s(ctx, R.string.relogio_canal_reserva), NotificationManager.IMPORTANCE_HIGH).apply {
            description = Lingua.s(ctx, R.string.relogio_canal_reserva_desc)
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            setSound(uri, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setBypassDnd(true)
        }
        val timer = NotificationChannel(CH_TIMER, Lingua.s(ctx, R.string.relogio_canal_temporizador), NotificationManager.IMPORTANCE_LOW).apply {
            description = Lingua.s(ctx, R.string.relogio_canal_temporizador_desc)
            setShowBadge(false)
        }
        val notice = NotificationChannel(CH_NOTICE, Lingua.s(ctx, R.string.relogio_canal_avisos), NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = Lingua.s(ctx, R.string.relogio_canal_avisos_desc)
        }
        n.createNotificationChannels(listOf(alarm, sound, timer, notice))
    }

    /** Abre o Relógio do NOTHING: no launcher pelo endereço interno, numa app autónoma pelo ícone da app. */
    fun openAppIntent(ctx: Context): Intent {
        val view = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/clock")).setPackage(ctx.packageName)
        val found = ctx.packageManager.resolveActivity(view, 0) != null
        val i = if (found) view else (ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: view)
        return i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }

    fun showPending(ctx: Context): PendingIntent =
        PendingIntent.getActivity(ctx, RC_SHOW, openAppIntent(ctx), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun alarmPending(ctx: Context, id: String, flags: Int = PendingIntent.FLAG_UPDATE_CURRENT): PendingIntent? =
        PendingIntent.getBroadcast(
            ctx, AlarmMath.requestCode(id),
            Intent(ctx, ClockReceiver::class.java).setAction(ClockReceiver.ACTION_ALARM).putExtra(ClockReceiver.EXTRA_ID, id),
            flags or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun setExactClock(ctx: Context, at: Long, op: PendingIntent, clock: Boolean) {
        val m = am(ctx)
        try {
            if (canExact(ctx)) {
                if (clock) m.setAlarmClock(AlarmManager.AlarmClockInfo(at, showPending(ctx)), op)
                else m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, op)
                return
            }
        } catch (e: SecurityException) {
            // A autorização foi retirada entre a leitura e a marcação: segue para o alarme aproximado.
        }
        m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, op)
    }

    private fun cancelAlarm(ctx: Context, id: String) {
        alarmPending(ctx, id, PendingIntent.FLAG_NO_CREATE)?.let { am(ctx).cancel(it); it.cancel() }
    }

    /**
     * Volta a marcar todos os alarmes a partir do que está guardado. Um alarme de uma só vez cuja hora passou
     * com o telefone desligado fica desligado (não toca atrasado). Devolve o próximo alarme e a hora.
     */
    @Synchronized
    fun rescheduleAll(ctx: Context): Pair<Alarm, Long>? {
        val now = System.currentTimeMillis()
        val zone = ZoneId.systemDefault()
        val list = AlarmStore.all(ctx)
        val prev = AlarmStore.scheduled(ctx)
        val fixed = list.map { if (AlarmMath.expiredOnce(it, prev[it.id] ?: 0L, now)) it.copy(enabled = false, snoozedUntil = 0L) else it }
        if (fixed != list) AlarmStore.saveAll(ctx, fixed)
        prev.keys.filter { k -> fixed.none { it.id == k } }.forEach { cancelAlarm(ctx, it) }
        val marked = mutableMapOf<String, Long>()
        for (a in fixed) {
            val t = AlarmMath.next(a, now, zone)
            if (t == null) { cancelAlarm(ctx, a.id); continue }
            val op = alarmPending(ctx, a.id) ?: continue
            setExactClock(ctx, t, op, clock = true)
            marked[a.id] = t
        }
        AlarmStore.setScheduled(ctx, marked)
        return AlarmMath.soonest(fixed, now, zone)
    }

    // ---------------- temporizador

    private fun timerPending(ctx: Context, flags: Int = PendingIntent.FLAG_UPDATE_CURRENT): PendingIntent? =
        PendingIntent.getBroadcast(ctx, RC_TIMER, Intent(ctx, ClockReceiver::class.java).setAction(ClockReceiver.ACTION_TIMER_DONE), flags or PendingIntent.FLAG_IMMUTABLE)

    private fun action(ctx: Context, act: String, rc: Int): PendingIntent =
        PendingIntent.getBroadcast(ctx, rc, Intent(ctx, ClockReceiver::class.java).setAction(act), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun fmtLeft(ms: Long): String {
        val s = (ms + 999) / 1000
        val h = s / 3600
        val m = (s % 3600) / 60
        val ss = s % 60
        return if (h > 0) String.format(Locale.ROOT, "%d:%02d:%02d", h, m, ss) else String.format(Locale.ROOT, "%d:%02d", m, ss)
    }

    /** Aplica o estado do temporizador: alarme no fim e notificação contínua, ou nada quando parado. */
    fun applyTimer(ctx: Context, t: TimerState) {
        AlarmStore.setTimer(ctx, t)
        val n = nm(ctx)
        timerPending(ctx, PendingIntent.FLAG_NO_CREATE)?.let { am(ctx).cancel(it) }
        if (t.idle) { n.cancel(NOTIF_TIMER); return }
        channels(ctx)
        val now = System.currentTimeMillis()
        val title = if (t.label.isNotBlank()) t.label else Lingua.s(ctx, R.string.relogio_temporizador)
        val b = Notification.Builder(ctx, CH_TIMER)
            .setSmallIcon(R.drawable.ic_relogio)
            .setContentTitle(title)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_STOPWATCH)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(showPending(ctx))
        if (t.running) {
            timerPending(ctx)?.let { setExactClock(ctx, t.endAt, it, clock = false) }
            b.setUsesChronometer(true).setChronometerCountDown(true).setWhen(t.endAt).setShowWhen(true)
                .setContentText(Lingua.s(ctx, R.string.relogio_termina_as, hhmm(t.endAt)))
                .addAction(Notification.Action.Builder(null, Lingua.s(ctx, R.string.relogio_pausa), action(ctx, ClockReceiver.ACTION_TIMER_PAUSE, 0x52_ff10)).build())
                .addAction(Notification.Action.Builder(null, Lingua.s(ctx, R.string.relogio_mais_1_min), action(ctx, ClockReceiver.ACTION_TIMER_ADD, 0x52_ff11)).build())
        } else {
            b.setShowWhen(false).setContentText(Lingua.s(ctx, R.string.relogio_em_pausa, fmtLeft(t.left(now))))
                .addAction(Notification.Action.Builder(null, Lingua.s(ctx, R.string.relogio_retomar), action(ctx, ClockReceiver.ACTION_TIMER_RESUME, 0x52_ff12)).build())
        }
        b.addAction(Notification.Action.Builder(null, Lingua.s(ctx, R.string.relogio_cancelar), action(ctx, ClockReceiver.ACTION_TIMER_CANCEL, 0x52_ff13)).build())
        try { n.notify(NOTIF_TIMER, b.build()) } catch (e: SecurityException) {}
    }

    /** Depois de reiniciar: um temporizador que terminou com o telefone desligado avisa; os outros voltam a contar. */
    fun restoreTimer(ctx: Context) {
        val t = AlarmStore.timer(ctx)
        val now = System.currentTimeMillis()
        if (t.running && t.endAt <= now) {
            AlarmStore.setTimer(ctx, TimerState(label = t.label))
            nm(ctx).cancel(NOTIF_TIMER)
            notice(ctx, if (t.label.isNotBlank()) t.label else Lingua.s(ctx, R.string.relogio_temporizador), Lingua.s(ctx, R.string.relogio_terminou_desligado, hhmm(t.endAt)))
        } else applyTimer(ctx, t)
    }

    /** Aviso simples (adiado, perdido). */
    fun notice(ctx: Context, title: String, text: String, extra: Notification.Action? = null) {
        channels(ctx)
        val b = Notification.Builder(ctx, CH_NOTICE)
            .setSmallIcon(R.drawable.ic_relogio)
            .setContentTitle(title)
            .setContentText(text)
            .setAutoCancel(true)
            .setContentIntent(showPending(ctx))
        if (extra != null) b.addAction(extra)
        try { nm(ctx).notify(NOTIF_NOTICE, b.build()) } catch (e: SecurityException) {}
    }

    fun cancelSnoozeAction(ctx: Context, id: String): Notification.Action =
        Notification.Action.Builder(
            null, Lingua.s(ctx, R.string.relogio_cancelar_adiamento),
            PendingIntent.getBroadcast(
                ctx, AlarmMath.requestCode(id) xor 0x1000,
                Intent(ctx, ClockReceiver::class.java).setAction(ClockReceiver.ACTION_CANCEL_SNOOZE).putExtra(ClockReceiver.EXTRA_ID, id),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            ),
        ).build()
}
