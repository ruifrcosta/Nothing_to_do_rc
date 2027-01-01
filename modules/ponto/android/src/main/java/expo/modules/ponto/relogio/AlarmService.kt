package expo.modules.ponto.relogio

import android.app.Notification
import expo.modules.ponto.Lingua
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import expo.modules.ponto.R

/** O que está a tocar agora (no mesmo processo), para o ecrã do alarme. */
data class RingInfo(val kind: String, val id: String, val label: String, val startedAt: Long, val canSnooze: Boolean, val snoozeMin: Int)

object Ringing {
    @Volatile var current: RingInfo? = null
    /** O ecrã do alarme fecha-se quando o toque acaba (parar, adiar ou fim do tempo). */
    @Volatile var onEnd: (() -> Unit)? = null
}

/**
 * Serviço em primeiro plano que faz tocar um alarme ou o fim do temporizador: som do alarme do telefone
 * (ou o escolhido) no canal de alarme, volume a subir aos poucos, vibração, notificação com ecrã completo
 * por cima do bloqueio, Adiar e Parar. Pára sozinho ao fim de 10 minutos e deixa o aviso de alarme perdido.
 */
class AlarmService : Service() {
    companion object {
        const val KIND_ALARM = "alarme"
        const val KIND_TIMER = "temporizador"
        const val ACTION_RING = "expo.modules.ponto.relogio.TOCAR"
        const val ACTION_SNOOZE = "expo.modules.ponto.relogio.ADIAR"
        const val ACTION_DISMISS = "expo.modules.ponto.relogio.PARAR"
        const val ACTION_TIMER_AGAIN = "expo.modules.ponto.relogio.MAIS_UM_MINUTO"
        private const val EXTRA_KIND = "kind"
        private const val EXTRA_VALUE = "value"

        /** Começa a tocar. Se o Android não deixar arrancar o serviço, mostra a notificação de reserva com som. */
        fun ring(ctx: Context, kind: String, value: String) {
            val i = Intent(ctx, AlarmService::class.java).setAction(ACTION_RING).putExtra(EXTRA_KIND, kind).putExtra(EXTRA_VALUE, value)
            try {
                ctx.startForegroundService(i)
            } catch (e: Exception) {
                fallback(ctx, kind, value)
            }
        }

        fun command(ctx: Context, action: String) {
            try { ctx.startService(Intent(ctx, AlarmService::class.java).setAction(action)) } catch (e: Exception) {
                try { ctx.startForegroundService(Intent(ctx, AlarmService::class.java).setAction(action)) } catch (e2: Exception) {}
            }
        }

        private fun titleOf(ctx: Context, kind: String, value: String): Pair<String, String> {
            if (kind == KIND_TIMER) return (if (value.isNotBlank()) value else Lingua.s(ctx, R.string.relogio_temporizador)) to Lingua.s(ctx, R.string.relogio_tempo_terminou)
            val a = AlarmStore.get(ctx, value)
            val now = System.currentTimeMillis()
            return (a?.label?.takeIf { it.isNotBlank() } ?: Lingua.s(ctx, R.string.relogio_alarme)) to ClockScheduler.hhmm(now)
        }

        /** Notificação com o som do canal de reserva, para quando o serviço não pode arrancar. */
        private fun fallback(ctx: Context, kind: String, value: String) {
            ClockScheduler.channels(ctx)
            val (title, text) = titleOf(ctx, kind, value)
            val n = Notification.Builder(ctx, ClockScheduler.CH_ALARM_SOUND)
                .setSmallIcon(R.drawable.ic_relogio)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setFullScreenIntent(ClockScheduler.showPending(ctx), true)
                .setContentIntent(ClockScheduler.showPending(ctx))
                .build()
            n.flags = n.flags or Notification.FLAG_INSISTENT
            try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ClockScheduler.NOTIF_FALLBACK, n) } catch (e: SecurityException) {}
            if (kind == KIND_ALARM) {
                AlarmStore.get(ctx, value)?.let { a ->
                    AlarmStore.upsert(ctx, if (AlarmMath.repeats(a)) a.copy(snoozedUntil = 0L) else a.copy(snoozedUntil = 0L, enabled = false))
                    ClockScheduler.rescheduleAll(ctx)
                }
            }
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var gradual = true
    private var wake: PowerManager.WakeLock? = null
    private val tick = object : Runnable {
        override fun run() {
            val r = Ringing.current ?: return
            val v = AlarmMath.volumeAt(System.currentTimeMillis() - r.startedAt, gradual)
            try { player?.setVolume(v, v) } catch (e: Exception) {}
            if (v < 1f) handler.postDelayed(this, 1000L)
        }
    }
    private val timeout = Runnable { finish(missed = true) }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_RING -> start(intent.getStringExtra(EXTRA_KIND) ?: KIND_ALARM, intent.getStringExtra(EXTRA_VALUE) ?: "")
            ACTION_SNOOZE -> snooze()
            ACTION_DISMISS -> finish(missed = false)
            ACTION_TIMER_AGAIN -> again()
            else -> if (Ringing.current == null) stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun pending(action: String, rc: Int): PendingIntent =
        PendingIntent.getService(this, rc, Intent(this, AlarmService::class.java).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun goForeground(n: Notification): Boolean {
        return try {
            when {
                Build.VERSION.SDK_INT >= 34 -> try {
                    startForeground(ClockScheduler.NOTIF_RING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED)
                } catch (e: Exception) {
                    startForeground(ClockScheduler.NOTIF_RING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                }
                Build.VERSION.SDK_INT >= 29 -> startForeground(ClockScheduler.NOTIF_RING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                else -> startForeground(ClockScheduler.NOTIF_RING, n)
            }
            true
        } catch (e: Exception) {
            false
        }
    }

    private fun start(kind: String, value: String) {
        // Outro toque ainda activo: termina-o como perdido antes de começar o novo.
        if (Ringing.current != null) finish(missed = true, stopService = false)
        ClockScheduler.channels(this)
        val now = System.currentTimeMillis()
        var alarm: Alarm? = null
        if (kind == KIND_ALARM) {
            alarm = AlarmStore.get(this, value)
            if (alarm == null) { stopSelf(); return }
            // Toca agora: um alarme de uma só vez fica desligado (Adiar volta a ligá-lo); um repetido marca a próxima vez.
            AlarmStore.upsert(this, if (AlarmMath.repeats(alarm)) alarm.copy(snoozedUntil = 0L) else alarm.copy(snoozedUntil = 0L, enabled = false))
            ClockScheduler.rescheduleAll(this)
        }
        val (title, text) = titleOf(this, kind, value)
        val info = RingInfo(kind, value, title, now, canSnooze = kind == KIND_ALARM, snoozeMin = alarm?.snoozeMin ?: 10)
        Ringing.current = info
        val full = PendingIntent.getActivity(
            this, 0x52_ff20,
            Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val b = Notification.Builder(this, ClockScheduler.CH_ALARM)
            .setSmallIcon(R.drawable.ic_relogio)
            .setContentTitle(title)
            .setContentText(text)
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setFullScreenIntent(full, true)
            .setContentIntent(full)
        if (info.canSnooze) b.addAction(Notification.Action.Builder(null, Lingua.s(this, R.string.relogio_adiar_min, info.snoozeMin), pending(ACTION_SNOOZE, 0x52_ff21)).build())
        if (kind == KIND_TIMER) b.addAction(Notification.Action.Builder(null, Lingua.s(this, R.string.relogio_mais_1_min), pending(ACTION_TIMER_AGAIN, 0x52_ff23)).build())
        b.addAction(Notification.Action.Builder(null, Lingua.s(this, R.string.relogio_parar), pending(ACTION_DISMISS, 0x52_ff22)).build())
        if (!goForeground(b.build())) {
            Ringing.current = null
            fallback(this, kind, value)
            stopSelf()
            return
        }
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nothing:relogio").apply { acquire(AlarmMath.MAX_RING_MS + 30_000L) }
        } catch (e: Exception) {}
        gradual = alarm?.gradual ?: true
        play(alarm?.sound ?: "")
        if (alarm?.vibrate != false) vibrate()
        handler.post(tick)
        handler.postDelayed(timeout, AlarmMath.MAX_RING_MS)
    }

    private fun soundUris(choice: String): List<Uri> {
        val out = mutableListOf<Uri>()
        if (choice.isNotBlank() && choice != "silencio") try { out.add(Uri.parse(choice)) } catch (e: Exception) {}
        RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM)?.let { out.add(it) }
        out.add(Settings.System.DEFAULT_ALARM_ALERT_URI)
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)?.let { out.add(it) }
        return out
    }

    private fun play(choice: String) {
        if (choice == "silencio") return
        val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        for (uri in soundUris(choice)) {
            val mp = MediaPlayer()
            try {
                mp.setAudioAttributes(attrs)
                mp.setDataSource(this, uri)
                mp.isLooping = true
                val v = AlarmMath.volumeAt(0, gradual)
                mp.setVolume(v, v)
                mp.prepare()
                mp.start()
                player = mp
                return
            } catch (e: Exception) {
                try { mp.release() } catch (e2: Exception) {}
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun vibrate() {
        try {
            val v = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
            if (!v.hasVibrator()) return
            val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
            v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 700, 500), 0), attrs)
            vibrator = v
        } catch (e: Exception) {}
    }

    private fun stopSound() {
        handler.removeCallbacks(tick)
        handler.removeCallbacks(timeout)
        try { player?.stop() } catch (e: Exception) {}
        try { player?.release() } catch (e: Exception) {}
        player = null
        try { vibrator?.cancel() } catch (e: Exception) {}
        vibrator = null
        try { if (wake?.isHeld == true) wake?.release() } catch (e: Exception) {}
        wake = null
    }

    private fun end(stopService: Boolean) {
        stopSound()
        Ringing.current = null
        val cb = Ringing.onEnd
        Ringing.onEnd = null
        try { cb?.invoke() } catch (e: Exception) {}
        if (stopService) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    private fun snooze() {
        val r = Ringing.current ?: run { stopSelf(); return }
        if (r.kind != KIND_ALARM) { finish(missed = false); return }
        val now = System.currentTimeMillis()
        val a = AlarmStore.get(this, r.id)
        if (a != null) {
            val s = AlarmMath.snooze(a.copy(enabled = true), now)
            AlarmStore.upsert(this, s)
            ClockScheduler.rescheduleAll(this)
            ClockScheduler.notice(this, r.label, Lingua.s(this, R.string.relogio_adiado_ate, ClockScheduler.hhmm(s.snoozedUntil)), ClockScheduler.cancelSnoozeAction(this, a.id))
        }
        end(stopService = true)
    }

    private fun again() {
        val r = Ringing.current
        end(stopService = true)
        if (r?.kind == KIND_TIMER) ClockScheduler.applyTimer(this, TimerState.start(60, r.id, System.currentTimeMillis()))
    }

    private fun finish(missed: Boolean, stopService: Boolean = true) {
        val r = Ringing.current
        if (r != null && r.kind == KIND_ALARM) {
            AlarmStore.get(this, r.id)?.let { a ->
                AlarmStore.upsert(this, AlarmMath.dismissed(a, System.currentTimeMillis()))
                ClockScheduler.rescheduleAll(this)
            }
        }
        if (missed && r != null) {
            ClockScheduler.notice(this, if (r.kind == KIND_TIMER) r.label else Lingua.s(this, R.string.relogio_alarme_perdido), if (r.kind == KIND_TIMER) Lingua.s(this, R.string.relogio_temporizador_ninguem) else "${r.label}, ${ClockScheduler.hhmm(r.startedAt)}.")
        }
        end(stopService)
    }

    override fun onDestroy() {
        stopSound()
        if (Ringing.current != null) {
            Ringing.current = null
            try { Ringing.onEnd?.invoke() } catch (e: Exception) {}
            Ringing.onEnd = null
        }
        super.onDestroy()
    }
}
