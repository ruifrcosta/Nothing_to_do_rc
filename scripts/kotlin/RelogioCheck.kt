// Verificação do Relógio do NOTHING na JVM (sem Android): próxima vez de cada alarme, dias de repetição,
// mudança de hora de Verão (Lisboa, Nova Iorque), fusos sem mudança (Luanda), adiar, parar, saltar,
// volume gradual e temporizador. Corre com scripts/kotlin/check-relogio.sh.
import expo.modules.ponto.relogio.Alarm
import expo.modules.ponto.relogio.AlarmMath
import expo.modules.ponto.relogio.TimerState
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import kotlin.system.exitProcess

private var failures = 0
private var passed = 0

private fun check(name: String, ok: Boolean, detail: String = "") {
    if (ok) passed++ else { failures++; println("FALHOU: $name $detail") }
}

private fun ms(zone: ZoneId, y: Int, mo: Int, d: Int, h: Int, mi: Int): Long =
    ZonedDateTime.of(LocalDateTime.of(y, mo, d, h, mi), zone).toInstant().toEpochMilli()

private fun local(zone: ZoneId, t: Long?): String =
    if (t == null) "nenhum" else java.time.Instant.ofEpochMilli(t).atZone(zone).toLocalDateTime().toString()

fun main() {
    val luanda = ZoneId.of("Africa/Luanda")
    val lisboa = ZoneId.of("Europe/Lisbon")
    val ny = ZoneId.of("America/New_York")

    // Uma vez: mais tarde hoje, ou amanhã se a hora já passou.
    val a = Alarm(id = "a", hour = 7, minute = 30)
    val now = ms(luanda, 2026, 12, 29, 6, 0)
    check("uma vez, hoje", AlarmMath.next(a, now, luanda) == ms(luanda, 2026, 12, 29, 7, 30))
    val later = ms(luanda, 2026, 12, 29, 8, 0)
    check("uma vez, amanhã", AlarmMath.next(a, later, luanda) == ms(luanda, 2026, 12, 30, 7, 30))
    check("à hora exacta conta como passada", AlarmMath.next(a, ms(luanda, 2026, 12, 29, 7, 30), luanda) == ms(luanda, 2026, 12, 30, 7, 30))
    check("desligado não toca", AlarmMath.next(a.copy(enabled = false), now, luanda) == null)

    // Dias úteis: 2026-12-31 é quinta, 2027-01-02 é sábado.
    val work = Alarm(id = "w", hour = 6, minute = 45, days = AlarmMath.WEEKDAYS)
    val fri = ms(luanda, 2027, 1, 1, 7, 0) // sexta, depois da hora
    check("dias úteis saltam o fim de semana", AlarmMath.next(work, fri, luanda) == ms(luanda, 2027, 1, 4, 6, 45), local(luanda, AlarmMath.next(work, fri, luanda)))
    val weekend = Alarm(id = "s", hour = 9, minute = 0, days = AlarmMath.WEEKEND)
    check("fim de semana", AlarmMath.next(weekend, ms(luanda, 2026, 12, 29, 10, 0), luanda) == ms(luanda, 2027, 1, 2, 9, 0))
    val sunday = Alarm(id = "d", hour = 8, minute = 0, days = 1 shl 6)
    check("só ao domingo", AlarmMath.next(sunday, ms(luanda, 2027, 1, 3, 8, 1), luanda) == ms(luanda, 2027, 1, 10, 8, 0))
    val up = AlarmMath.upcoming(work, ms(luanda, 2026, 12, 31, 0, 0), luanda, 5)
    check("cinco vezes seguidas nos dias úteis", up.map { local(luanda, it).substring(0, 10) } == listOf("2026-12-31", "2027-01-01", "2027-01-04", "2027-01-05", "2027-01-06"), up.map { local(luanda, it) }.toString())

    // Lisboa, 29 de Março de 2026: às 01:00 passa a 02:00 (a hora entre 01:00 e 02:00 não existe).
    val gap = Alarm(id = "g", hour = 1, minute = 30, days = AlarmMath.ALL_DAYS)
    val before = ms(lisboa, 2026, 3, 28, 23, 0)
    val tGap = AlarmMath.next(gap, before, lisboa)!!
    check("hora que não existe toca depois do salto", local(lisboa, tGap) == "2026-03-29T02:30", local(lisboa, tGap))
    val sevenBefore = Alarm(id = "s7", hour = 7, minute = 0)
    val t7 = AlarmMath.next(sevenBefore, before, lisboa)!!
    check("dia da mudança: 7:00 locais (dia de 23 horas)", local(lisboa, t7) == "2026-03-29T07:00" && (t7 - before) == 7 * 3600_000L, "${(t7 - before) / 60000} min")

    // Lisboa, 25 de Outubro de 2026: às 02:00 volta a 01:00 (01:30 acontece duas vezes): toca na primeira.
    val dup = Alarm(id = "o", hour = 1, minute = 30)
    val tDup = AlarmMath.next(dup, ms(lisboa, 2026, 10, 24, 22, 0), lisboa)!!
    val firstDup = ZonedDateTime.of(LocalDateTime.of(2026, 10, 25, 1, 30), lisboa).withEarlierOffsetAtOverlap().toInstant().toEpochMilli()
    check("hora repetida toca na primeira", tDup == firstDup)
    // Depois de tocar na primeira, o seguinte é no dia 26 (não na segunda 01:30).
    val rep = dup.copy(days = AlarmMath.ALL_DAYS)
    check("hora repetida não toca duas vezes", local(lisboa, AlarmMath.next(rep, tDup, lisboa)) == "2026-10-26T01:30", local(lisboa, AlarmMath.next(rep, tDup, lisboa)))

    // Nova Iorque, 8 de Março de 2026: 02:00 passa a 03:00.
    val nyGap = Alarm(id = "n", hour = 2, minute = 15)
    check("Nova Iorque, hora que não existe", local(ny, AlarmMath.next(nyGap, ms(ny, 2026, 3, 7, 23, 0), ny)) == "2026-03-08T03:15", local(ny, AlarmMath.next(nyGap, ms(ny, 2026, 3, 7, 23, 0), ny)))

    // Mudança de fuso: o mesmo alarme às 7:00 locais dá instantes diferentes.
    val seven = Alarm(id = "z", hour = 7, minute = 0)
    val instant = ms(luanda, 2026, 12, 29, 3, 0)
    val inLuanda = AlarmMath.next(seven, instant, luanda)!!
    val inLisbon = AlarmMath.next(seven, instant, lisboa)!!
    check("fuso novo: 7:00 em Lisboa é uma hora depois de 7:00 em Luanda", inLisbon - inLuanda == 3600_000L)

    // Adiar, parar e saltar.
    val ringing = ms(luanda, 2026, 12, 29, 7, 30)
    val snoozed = AlarmMath.snooze(a, ringing)
    check("adiar 10 minutos", AlarmMath.next(snoozed, ringing, luanda) == ringing + 600_000L)
    val stopped = AlarmMath.dismissed(snoozed, ringing + 600_000L)
    check("parar um alarme de uma vez desliga-o", !stopped.enabled && stopped.snoozedUntil == 0L)
    val stoppedRep = AlarmMath.dismissed(AlarmMath.snooze(work, ringing), ringing)
    check("parar um alarme repetido mantém-no ligado", stoppedRep.enabled && stoppedRep.snoozedUntil == 0L)
    val nextWork = AlarmMath.next(work, ms(luanda, 2026, 12, 29, 0, 0), luanda)!!
    val skipped = work.copy(skipAt = nextWork)
    check("saltar a próxima vez", AlarmMath.next(skipped, ms(luanda, 2026, 12, 29, 0, 0), luanda) == ms(luanda, 2026, 12, 30, 6, 45))
    check("o salto limpa-se depois de passar", AlarmMath.dismissed(skipped, nextWork + 1).skipAt == 0L)
    check("adiamento limitado a 30 minutos", AlarmMath.sanitize(a.copy(snoozeMin = 90)).snoozeMin == 30)
    check("limites da hora", AlarmMath.sanitize(a.copy(hour = 27, minute = -3, days = 0xff)).let { it.hour == 23 && it.minute == 0 && it.days == 0x7f })
    check("alarme de uma vez perdido com o telefone desligado", AlarmMath.expiredOnce(a, ringing, ringing + 3600_000L))
    check("alarme repetido não expira", !AlarmMath.expiredOnce(work, ringing, ringing + 3600_000L))
    val soon = AlarmMath.soonest(listOf(work, a, weekend), now, luanda)
    check("o primeiro a tocar", soon?.first?.id == "w", soon?.first?.id ?: "nenhum")

    // Volume gradual.
    check("volume começa baixo", AlarmMath.volumeAt(0, true) < 0.1f)
    check("volume a meio", AlarmMath.volumeAt(15_000, true) in 0.2f..0.4f, AlarmMath.volumeAt(15_000, true).toString())
    check("volume cheio no fim", AlarmMath.volumeAt(30_000, true) == 1f && AlarmMath.volumeAt(99_000, true) == 1f)
    check("sem subida: sempre cheio", AlarmMath.volumeAt(0, false) == 1f)
    var mono = true
    var last = 0f
    for (s in 0..30) { val v = AlarmMath.volumeAt(s * 1000L, true); if (v < last) mono = false; last = v }
    check("volume nunca desce", mono)

    // Temporizador.
    val t0 = 1_000_000L
    val tm = TimerState.start(90, "Massa", t0)
    check("temporizador a contar", tm.running && tm.left(t0 + 30_000) == 60_000L)
    val p = tm.pause(t0 + 30_000)
    check("pausa guarda o restante", p.paused && p.left(t0 + 99_000) == 60_000L)
    val r = p.resume(t0 + 100_000)
    check("retomar", r.running && r.endAt == t0 + 160_000)
    check("mais um minuto", r.add(60_000, t0 + 100_000).left(t0 + 100_000) == 120_000L)
    check("limite de 24 horas", TimerState.start(10 * 24 * 3600L, "", t0).totalMs == TimerState.MAX_MS)
    check("mínimo de um segundo", TimerState.start(0, "", t0).totalMs == 1000L)
    check("terminado não fica negativo", tm.left(t0 + 999_999) == 0L)
    check("códigos de pedido estáveis", AlarmMath.requestCode("abc") == AlarmMath.requestCode("abc"))

    println("Relógio: $passed verificações certas, $failures falhadas.")
    if (failures > 0) exitProcess(1)
}
