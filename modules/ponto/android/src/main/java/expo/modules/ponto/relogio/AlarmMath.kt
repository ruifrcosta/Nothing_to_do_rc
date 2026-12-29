package expo.modules.ponto.relogio

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/**
 * Relógio do NOTHING: regras puras dos alarmes, sem Android, para correrem também na JVM
 * (scripts/kotlin/RelogioCheck.kt). Contas feitas com java.time no fuso do telefone:
 * mudança de hora de Verão, mudança de fuso e dias de repetição.
 *
 * Dias de repetição numa máscara de 7 bits: bit 0 segunda-feira, bit 6 domingo. Máscara 0: toca uma vez.
 * Na hora que não existe (adiantar o relógio, por exemplo 01:30 em Lisboa no último domingo de Março),
 * o alarme toca depois do salto, à mesma distância (02:30). Na hora que se repete (atrasar o relógio),
 * toca só uma vez, na primeira.
 */
data class Alarm(
    val id: String,
    val hour: Int,
    val minute: Int,
    val days: Int = 0,
    val label: String = "",
    val enabled: Boolean = true,
    /** Endereço do toque (content://...); vazio usa o toque de alarme do telefone; "silencio" só vibra. */
    val sound: String = "",
    val vibrate: Boolean = true,
    /** Volume sobe aos poucos durante RAMP_MS. */
    val gradual: Boolean = true,
    val snoozeMin: Int = 10,
    /** Adiado até este instante (ms desde 1970); 0 sem adiamento. */
    val snoozedUntil: Long = 0L,
    /** Saltar só a próxima vez deste alarme repetido: instante dessa vez (ms); 0 sem salto. */
    val skipAt: Long = 0L,
    val createdAt: Long = 0L,
)

object AlarmMath {
    const val ALL_DAYS = 0x7f
    const val WEEKDAYS = 0x1f
    const val WEEKEND = 0x60
    const val RAMP_MS = 30_000L
    const val MAX_RING_MS = 10 * 60_000L

    /** Bit do dia da semana (segunda 0, domingo 6). */
    fun bitOf(date: LocalDate): Int = 1 shl (date.dayOfWeek.value - 1)

    fun repeats(a: Alarm) = (a.days and ALL_DAYS) != 0

    /** Valores dentro dos limites; nunca lança. */
    fun sanitize(a: Alarm): Alarm = a.copy(
        hour = a.hour.coerceIn(0, 23),
        minute = a.minute.coerceIn(0, 59),
        days = a.days and ALL_DAYS,
        label = a.label.replace(Regex("[\\r\\n\\t]+"), " ").trim().take(60),
        snoozeMin = a.snoozeMin.coerceIn(1, 30),
        snoozedUntil = a.snoozedUntil.coerceAtLeast(0L),
        skipAt = a.skipAt.coerceAtLeast(0L),
    )

    /** Instante (ms) em que o alarme toca nesse dia, no fuso dado. */
    fun at(date: LocalDate, a: Alarm, zone: ZoneId): Long =
        ZonedDateTime.of(date, LocalTime.of(a.hour.coerceIn(0, 23), a.minute.coerceIn(0, 59)), zone).toInstant().toEpochMilli()

    /**
     * Próxima vez que o alarme toca depois de now (exclusivo), ou null se está desligado.
     * Um adiamento por cumprir vem primeiro. Procura até 8 dias, o que cobre qualquer máscara.
     */
    fun next(a: Alarm, now: Long, zone: ZoneId): Long? {
        if (!a.enabled) return null
        if (a.snoozedUntil > now) return a.snoozedUntil
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val mask = a.days and ALL_DAYS
        for (i in 0..8) {
            val d = today.plusDays(i.toLong())
            if (mask != 0 && (mask and bitOf(d)) == 0) continue
            val t = at(d, a, zone)
            if (t <= now) continue
            if (a.skipAt != 0L && t == a.skipAt) continue
            return t
        }
        return null
    }

    /** Vezes seguintes (para a lista e para testes), no máximo n. */
    fun upcoming(a: Alarm, now: Long, zone: ZoneId, n: Int): List<Long> {
        val out = mutableListOf<Long>()
        var t = now
        val plain = a.copy(snoozedUntil = 0L)
        var first = true
        while (out.size < n) {
            val nx = (if (first) next(a, t, zone) else next(plain, t, zone)) ?: break
            out.add(nx)
            t = nx
            first = false
            if (!repeats(a)) break
        }
        return out
    }

    /** Alarme adiado a partir de now. */
    fun snooze(a: Alarm, now: Long): Alarm = a.copy(snoozedUntil = now + a.snoozeMin.coerceIn(1, 30) * 60_000L)

    /**
     * Depois de parar: sem adiamento; um alarme de uma só vez desliga-se; o salto da vez que passou limpa-se.
     */
    fun dismissed(a: Alarm, now: Long): Alarm {
        val skip = if (a.skipAt != 0L && a.skipAt <= now) 0L else a.skipAt
        return a.copy(snoozedUntil = 0L, enabled = if (repeats(a)) a.enabled else false, skipAt = skip)
    }

    /** O alarme que toca primeiro entre os ligados. */
    fun soonest(list: List<Alarm>, now: Long, zone: ZoneId): Pair<Alarm, Long>? =
        list.mapNotNull { a -> next(a, now, zone)?.let { a to it } }.minByOrNull { it.second }

    /** Um alarme de uma só vez cuja hora passou com o telefone desligado: fica desligado (não toca atrasado). */
    fun expiredOnce(a: Alarm, lastScheduled: Long, now: Long): Boolean =
        a.enabled && !repeats(a) && lastScheduled in 1 until now && now - lastScheduled > MAX_RING_MS

    /**
     * Volume do toque ao fim de elapsed ms: começa baixo e sobe em curva até 1 em ramp ms.
     * Sem subida gradual, sempre 1.
     */
    fun volumeAt(elapsed: Long, gradual: Boolean, ramp: Long = RAMP_MS): Float {
        if (!gradual || ramp <= 0) return 1f
        val x = (elapsed.toDouble() / ramp).coerceIn(0.0, 1.0)
        val v = 0.06 + 0.94 * x * x
        return v.toFloat().coerceIn(0.06f, 1f)
    }

    /** Código estável para o PendingIntent de cada alarme. */
    fun requestCode(id: String): Int = 0x52_0000 or (id.hashCode() and 0xffff)
}

/** Temporizador: estado puro (fim, pausa, restante). */
data class TimerState(
    val totalMs: Long = 0L,
    /** Fim previsto (ms desde 1970) quando a contar; 0 em pausa ou parado. */
    val endAt: Long = 0L,
    /** Restante quando em pausa; 0 a contar ou parado. */
    val pausedLeft: Long = 0L,
    val label: String = "",
) {
    val running get() = endAt > 0L
    val paused get() = endAt == 0L && pausedLeft > 0L
    val idle get() = !running && !paused

    fun left(now: Long): Long = when {
        running -> (endAt - now).coerceAtLeast(0L)
        paused -> pausedLeft
        else -> 0L
    }

    companion object {
        const val MAX_MS = 24 * 3600_000L - 1000L

        fun start(seconds: Long, label: String, now: Long): TimerState {
            val ms = (seconds * 1000L).coerceIn(1000L, MAX_MS)
            return TimerState(totalMs = ms, endAt = now + ms, label = label.trim().take(60))
        }
    }

    fun pause(now: Long): TimerState = if (running) copy(endAt = 0L, pausedLeft = left(now).coerceAtLeast(1L)) else this
    fun resume(now: Long): TimerState = if (paused) copy(endAt = now + pausedLeft, pausedLeft = 0L) else this
    /** Junta tempo (por exemplo, mais um minuto) a contar ou em pausa. */
    fun add(ms: Long, now: Long): TimerState = when {
        running -> copy(endAt = (endAt + ms).coerceAtMost(now + MAX_MS), totalMs = totalMs + ms)
        paused -> copy(pausedLeft = (pausedLeft + ms).coerceAtMost(MAX_MS), totalMs = totalMs + ms)
        else -> this
    }
}
