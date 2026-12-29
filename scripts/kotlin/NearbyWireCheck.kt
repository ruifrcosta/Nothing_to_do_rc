// Verificação do protocolo do Perto de mim sem serviços Google (NearbyWire.kt), no JVM, sem Android.
// Correr: scripts/kotlin/check-nearby-wire.sh (precisa do kotlinc).
import expo.modules.ponto.NearbyWire
import expo.modules.ponto.NearbyWire.Frame
import expo.modules.ponto.NearbyWire.Phase
import expo.modules.ponto.NearbyWire.Session
import java.security.SecureRandom
import java.util.UUID

private var failures = 0
private fun ok(cond: Boolean, what: String) { if (!cond) { failures++; println("FALHOU: $what") } else println("ok: $what") }
private val rnd = SecureRandom()
private fun nonce() = ByteArray(32).also { rnd.nextBytes(it) }

/** Entrega as tramas de um passo ao outro lado, passando pelo leitor em bocados de 5 bytes. */
private fun deliver(frames: List<ByteArray>, to: Session, reader: NearbyWire.Reader): List<NearbyWire.Step> {
    val out = mutableListOf<NearbyWire.Step>()
    for (f in frames) {
        var i = 0
        while (i < f.size) {
            val n = minOf(5, f.size - i)
            for (fr in reader.feed(f.copyOfRange(i, i + n))) out.add(to.receive(fr))
            i += n
        }
    }
    return out
}

fun main() {
    // Tramas: ida e volta, em bocados, várias seguidas.
    val r = NearbyWire.Reader()
    val two = NearbyWire.encode(NearbyWire.DATA, byteArrayOf(1, 2, 3)) + NearbyWire.encode(NearbyWire.BYE)
    val a = r.feed(two.copyOfRange(0, 4))
    val b = r.feed(two.copyOfRange(4, two.size))
    ok(a.isEmpty() && b.size == 2 && b[0].type == NearbyWire.DATA && b[0].payload.contentEquals(byteArrayOf(1, 2, 3)) && b[1].type == NearbyWire.BYE, "leitor junta bocados e separa tramas")
    ok(runCatching { NearbyWire.Reader().feed(byteArrayOf(0x41, 1, 6, 0, 0, 0, 0)) }.isFailure, "leitor recusa bytes que não são do NOTHING")
    ok(runCatching { NearbyWire.Reader().feed(byteArrayOf(0x4E, 1, 6, 0x7F, 0, 0, 0)) }.isFailure, "leitor recusa tramas grandes demais")

    // Apresentação completa com as duas aceitações.
    val caller = Session(false, nonce(), "Rui")
    val callee = Session(true, nonce(), "  Ana  ")
    val toCallee = NearbyWire.Reader()
    val toCaller = NearbyWire.Reader()
    val s1 = deliver(caller.start().send, callee, toCallee)
    val s2 = deliver(s1.flatMap { it.send }, caller, toCaller)
    ok(s2.any { it.request } && caller.phase == Phase.DECIDING, "quem liga recebe o número e mostra os algarismos")
    val s3 = deliver(s2.flatMap { it.send }, callee, toCallee)
    ok(s3.any { it.request } && callee.phase == Phase.DECIDING, "quem recebe confirma o compromisso e mostra os algarismos")
    ok(caller.digits.length == 6 && caller.digits == callee.digits, "algarismos iguais nos dois lados (${caller.digits})")
    ok(caller.peerName == "Ana" && callee.peerName == "Rui", "nomes limpos dos dois lados")
    val acc1 = caller.accept()
    ok(!acc1.connected, "uma aceitação só não liga")
    val s4 = deliver(acc1.send, callee, toCallee)
    ok(s4.none { it.connected }, "o outro lado ainda não aceitou")
    val acc2 = callee.accept()
    ok(acc2.connected && callee.phase == Phase.CONNECTED, "quem aceita em segundo fica ligado")
    val s5 = deliver(acc2.send, caller, toCaller)
    ok(s5.any { it.connected } && caller.phase == Phase.CONNECTED, "quem aceitou primeiro fica ligado ao receber a aceitação")
    val msg = byteArrayOf(9, 8, 7)
    val s6 = deliver(listOf(caller.data(msg)), callee, toCallee)
    ok(s6.single().data!!.contentEquals(msg), "mensagem passa depois de ligados")

    // Revelação errada: quem recebe recusa.
    val c2 = Session(false, nonce(), "X")
    val r2 = Session(true, nonce(), "Y")
    r2.receive(Frame(NearbyWire.COMMIT, NearbyWire.sha256(nonce()) + "X".toByteArray()))
    val bad = r2.receive(Frame(NearbyWire.REVEAL, nonce()))
    ok(bad.failed && r2.phase == Phase.FAILED, "revelação que não corresponde ao compromisso falha")
    ok(c2.phase == Phase.STARTING, "sessão nova começa em STARTING")

    // Mensagem antes de ligar: falha.
    val r3 = Session(true, nonce(), "Y")
    ok(r3.receive(Frame(NearbyWire.DATA, byteArrayOf(1))).failed, "mensagem antes da aceitação falha")
    ok(runCatching { r3.data(byteArrayOf(1)) }.isFailure, "não envia antes de ligados")

    // Recusa.
    val c4 = Session(false, nonce(), "A")
    val r4 = Session(true, nonce(), "B")
    val t4 = NearbyWire.Reader()
    val t4b = NearbyWire.Reader()
    val x1 = deliver(c4.start().send, r4, t4)
    val x2 = deliver(x1.flatMap { it.send }, c4, t4b)
    deliver(x2.flatMap { it.send }, r4, t4)
    val rej = r4.reject()
    val x3 = deliver(rej.send, c4, t4b)
    ok(rej.rejected && x3.any { it.rejected } && c4.phase == Phase.REJECTED, "recusa chega ao outro lado")

    // Algarismos: deterministas e sensíveis à ordem.
    val n1 = nonce(); val n2 = nonce()
    ok(NearbyWire.digits(n1, n2) == NearbyWire.digits(n1, n2), "algarismos deterministas")
    ok(NearbyWire.digits(n1, n2) != NearbyWire.digits(n2, n1) || n1.contentEquals(n2), "algarismos dependem dos papéis")

    // Telefones que desapareceram.
    ok(NearbyWire.stale(mapOf("a" to 0L, "b" to 95_000L, "c" to 0L), setOf("c"), 100_000L, 90_000L) == listOf("a"), "lista de desaparecidos ignora os ligados e os recentes")

    // UUID com bytes trocados.
    val u = UUID.fromString("6f3a2d1c-7b4e-4c58-9a10-4e4f5448494e")
    ok(NearbyWire.sameService(NearbyWire.reversed(u), u) && NearbyWire.sameService(u, u), "aceita o UUID nas duas ordens")
    ok(!NearbyWire.sameService(UUID.randomUUID(), u), "recusa outro UUID")
    ok(NearbyWire.reversed(NearbyWire.reversed(u)) == u, "inverter duas vezes devolve o original")

    if (failures > 0) { println("$failures verificações falharam"); kotlin.system.exitProcess(1) }
    println("Todas as verificações passaram")
}
