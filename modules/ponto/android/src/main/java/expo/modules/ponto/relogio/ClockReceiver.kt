package expo.modules.ponto.relogio

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Recebe os alarmes marcados pelo ClockScheduler (alarme, fim do temporizador) e os botões das notificações
 * do temporizador e do adiamento. Não exportado: só o próprio NOTHING o chama, por PendingIntent.
 */
class ClockReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_ALARM = "expo.modules.ponto.relogio.ALARME"
        const val ACTION_TIMER_DONE = "expo.modules.ponto.relogio.TEMPORIZADOR_FIM"
        const val ACTION_TIMER_PAUSE = "expo.modules.ponto.relogio.TEMPORIZADOR_PAUSA"
        const val ACTION_TIMER_RESUME = "expo.modules.ponto.relogio.TEMPORIZADOR_RETOMAR"
        const val ACTION_TIMER_ADD = "expo.modules.ponto.relogio.TEMPORIZADOR_MAIS"
        const val ACTION_TIMER_CANCEL = "expo.modules.ponto.relogio.TEMPORIZADOR_CANCELAR"
        const val ACTION_CANCEL_SNOOZE = "expo.modules.ponto.relogio.CANCELAR_ADIAMENTO"
        const val EXTRA_ID = "id"
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        val now = System.currentTimeMillis()
        when (intent.action) {
            ACTION_ALARM -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return
                AlarmService.ring(ctx, AlarmService.KIND_ALARM, id)
            }
            ACTION_TIMER_DONE -> {
                val t = AlarmStore.timer(ctx)
                // Um fim antigo (temporizador já cancelado ou em pausa) não toca.
                if (!t.running || t.endAt > now + 2000) return
                ClockScheduler.applyTimer(ctx, TimerState(label = t.label))
                AlarmService.ring(ctx, AlarmService.KIND_TIMER, t.label)
            }
            ACTION_TIMER_PAUSE -> ClockScheduler.applyTimer(ctx, AlarmStore.timer(ctx).pause(now))
            ACTION_TIMER_RESUME -> ClockScheduler.applyTimer(ctx, AlarmStore.timer(ctx).resume(now))
            ACTION_TIMER_ADD -> ClockScheduler.applyTimer(ctx, AlarmStore.timer(ctx).add(60_000L, now))
            ACTION_TIMER_CANCEL -> ClockScheduler.applyTimer(ctx, TimerState())
            ACTION_CANCEL_SNOOZE -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return
                val a = AlarmStore.get(ctx, id) ?: return
                AlarmStore.upsert(ctx, AlarmMath.dismissed(a, now))
                ClockScheduler.rescheduleAll(ctx)
                (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager).cancel(ClockScheduler.NOTIF_NOTICE)
            }
        }
    }
}

/**
 * Depois de reiniciar o telefone, de actualizar o NOTHING, de mudar a hora ou o fuso, ou de a autorização de
 * alarmes exactos mudar, volta a marcar tudo a partir do que está guardado.
 */
class ClockBootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> {
                val pending = goAsync()
                try {
                    ClockScheduler.channels(ctx)
                    ClockScheduler.rescheduleAll(ctx)
                    ClockScheduler.restoreTimer(ctx)
                } catch (e: Exception) {
                } finally {
                    pending.finish()
                }
            }
        }
    }
}
