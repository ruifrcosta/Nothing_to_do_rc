// Verificação da lógica pura do fundo animado (fundoanimado/Cena.kt) na JVM, sem Android.
// Corre com scripts/kotlin/check-fundo-animado.sh.
import expo.modules.ponto.fundoanimado.Cor
import expo.modules.ponto.fundoanimado.CenaParams
import expo.modules.ponto.fundoanimado.Fluxo
import expo.modules.ponto.fundoanimado.Grelha
import expo.modules.ponto.fundoanimado.Ondas
import expo.modules.ponto.fundoanimado.Particulas
import expo.modules.ponto.fundoanimado.Respiracao
import expo.modules.ponto.fundoanimado.Ritmo
import expo.modules.ponto.fundoanimado.TipoCena
import kotlin.math.abs
import kotlin.math.sqrt

private var total = 0
private var falhas = 0

private fun ok(nome: String, cond: Boolean) {
    total++
    if (!cond) { falhas++; println("FALHOU: $nome") }
}

private fun perto(a: Float, b: Float, tol: Float = 1e-3f) = abs(a - b) <= tol

fun main() {
    // ---------- cores ----------
    ok("parse #RRGGBB", Cor.parse("#F25C2A", 0) == 0xFFF25C2A.toInt())
    ok("parse #RGB", Cor.parse("#fff", 0) == 0xFFFFFFFF.toInt())
    ok("parse #AARRGGBB", Cor.parse("#80112233", 0) == 0x80112233.toInt())
    ok("parse inválido dá o recurso", Cor.parse("azul", 7) == 7 && Cor.parse(null, 9) == 9 && Cor.parse("#12345", 3) == 3)
    ok("mix 0 e 1", Cor.mix(0xFF000000.toInt(), 0xFFFFFFFF.toInt(), 0f) == 0xFF000000.toInt() && Cor.mix(0xFF000000.toInt(), 0xFFFFFFFF.toInt(), 1f) == 0xFFFFFFFF.toInt())
    ok("mix meio", Cor.r(Cor.mix(0xFF000000.toInt(), 0xFFFFFFFF.toInt(), 0.5f)) in 127..128)
    ok("alpha", Cor.a(Cor.alpha(0xFF123456.toInt(), 0.5f)) in 127..128 && Cor.r(Cor.alpha(0xFF123456.toInt(), 0.5f)) == 0x12)
    ok("luz do branco e do preto", perto(Cor.luz(0xFFFFFFFF.toInt()), 1f) && perto(Cor.luz(0xFF000000.toInt()), 0f))

    // ---------- parâmetros ----------
    val p = CenaParams.criar("particulas", "#000000", null, "#333333", "#ff0000", 3.0, 9.0, 47, null)
    ok("tipo lido", p.tipo == TipoCena.PARTICULAS)
    ok("densidade limitada a 1", p.densidade == 1f)
    ok("velocidade limitada a 2", p.velocidade == 2f)
    ok("fps arredondado ao permitido mais perto", p.fpsMax == 60)
    ok("toque por omissão ligado", p.toque)
    ok("cor em falta fica a de origem", p.fundo2 == CenaParams.OMISSAO.fundo2)
    ok("tipo desconhecido dá pontos", CenaParams.criar("espiral", null, null, null, null, null, null, null, null).tipo == TipoCena.PONTOS)
    ok("densidade NaN dá a de origem", CenaParams.criar(null, null, null, null, null, Double.NaN, null, 20, false).let { it.densidade == 0.5f && it.fpsMax == 15 && !it.toque })

    // ---------- ondas ----------
    ok("amplitude 1 ao nascer", perto(Ondas.amplitude(0f), 1f))
    ok("amplitude desce sempre", (1..40).all { Ondas.amplitude(it * 0.1f) < Ondas.amplitude((it - 1) * 0.1f) })
    ok("amplitude 0 antes de nascer", Ondas.amplitude(-1f) == 0f)
    val dur = Ondas.duracao()
    ok("duração entre 2 e 3 s", dur in 2f..3f)
    ok("depois da duração já não se vê", Ondas.amplitude(dur + 0.01f) < Ondas.EPS)
    val u = 1080f
    // O pico do anel está no raio VELOCIDADE * idade * unidade.
    val idade = 0.8f
    val raio = Ondas.VELOCIDADE * idade * u
    val pico = Ondas.onda(raio, idade, u)
    ok("pico do anel no raio esperado", pico > Ondas.onda(raio - 30f, idade, u) && pico > Ondas.onda(raio + 30f, idade, u))
    ok("pico igual à amplitude", perto(pico, Ondas.amplitude(idade)))
    ok("longe do anel vale zero", Ondas.onda(raio + Ondas.LARGURA * u * 5f, idade, u) == 0f)
    ok("anel simétrico", perto(Ondas.onda(raio - 20f, idade, u), Ondas.onda(raio + 20f, idade, u)))
    val o = Ondas()
    o.unidade = u
    o.toque(100f, 100f, 0f)
    ok("onda viva logo a seguir", o.vivas(0.1f))
    ok("altura no anel", o.altura(100f + Ondas.VELOCIDADE * 0.5f * u, 100f, 0.5f) > 0.3f)
    repeat(20) { o.toque(100f, 100f, 0f, 1.5f) }
    ok("altura limitada", o.altura(100f, 100f, 0f) <= 1.5f)
    ok("no máximo MAX ondas", o.n == Ondas.MAX)
    o.limpar(dur * 1.6f)
    ok("limpar tira as apagadas", o.n == 0 && !o.vivas(dur * 1.6f))
    val o2 = Ondas(3)
    o2.toque(0f, 0f, 1f); o2.toque(0f, 0f, 2f); o2.toque(0f, 0f, 3f); o2.toque(5f, 5f, 4f)
    ok("cheia: substitui a mais velha", o2.n == 3 && o2.t0.any { it == 4f } && o2.t0.none { it == 1f })

    // ---------- partículas ----------
    val ps = Particulas(120, 7)
    ps.espalhar(1080f, 2400f)
    ok("partículas dentro do ecrã", (0 until ps.n).all { ps.x[it] in 0f..1080f && ps.y[it] in 0f..2400f })
    val ps2 = Particulas(120, 7); ps2.espalhar(1080f, 2400f)
    ok("mesma semente, mesmo desenho", (0 until ps.n).all { ps.x[it] == ps2.x[it] && ps.y[it] == ps2.y[it] })
    // Com o dedo, aproximam-se: distância média ao dedo desce.
    val ax = 540f; val ay = 1200f
    fun distMedia(q: Particulas) = (0 until q.n).map { sqrt((q.x[it] - ax) * (q.x[it] - ax) + (q.y[it] - ay) * (q.y[it] - ay)) }.filter { it < 1080f * Particulas.RAIO_ALVO }.average()
    val antes = distMedia(ps)
    var t = 0f
    repeat(60) { ps.passo(1f / 60f, t, true, ax, ay, 1f); t += 1f / 60f }
    val depois = distMedia(ps)
    ok("o dedo atrai as partículas (${"%.0f".format(antes)} para ${"%.0f".format(depois)} px)", depois < antes * 0.9)
    ok("continuam dentro do ecrã", (0 until ps.n).all { ps.x[it] >= 0f && ps.x[it] < 1080f && ps.y[it] >= 0f && ps.y[it] < 2400f })
    ok("velocidade limitada", (0 until ps.n).all { sqrt(ps.vx[it] * ps.vx[it] + ps.vy[it] * ps.vy[it]) <= 1080f * Particulas.VMAX + 0.01f })
    // Sem dedo, a energia desce e estabiliza na deriva lenta.
    var e = 0f
    repeat(240) { e = ps.passo(1f / 60f, t, false, 0f, 0f, 1f); t += 1f / 60f }
    ok("sem dedo, a energia fica baixa (${"%.5f".format(e)})", e < 0.01f)
    ok("dt enorme é limitado", ps.passo(10f, t, true, ax, ay, 1f).isFinite())
    ok("quantas: entre 24 e 220", Particulas.quantas(0f, 100f, 100f, 3f) == 24 && Particulas.quantas(1f, 3000f, 6000f, 1f) == 220)
    ok("quantas cresce com a densidade", Particulas.quantas(0.2f, 1080f, 2400f, 2.75f) < Particulas.quantas(0.9f, 1080f, 2400f, 2.75f))
    ps.redimensionar(2160f, 4800f)
    ok("redimensionar mantém a proporção", (0 until ps.n).all { ps.x[it] < 2160f && ps.y[it] < 4800f })

    // ---------- respiração e fluxo ----------
    ok("respiração começa em 0", perto(Respiracao.valor(0f), 0f))
    ok("respiração a meio do período em 1", perto(Respiracao.valor(Respiracao.PERIODO / 2f), 1f))
    ok("respiração periódica", perto(Respiracao.valor(1.3f), Respiracao.valor(1.3f + Respiracao.PERIODO), 1e-2f))
    ok("respiração entre 0 e 1", (0..200).all { Respiracao.valor(it * 0.07f) in 0f..1f })
    ok("mais velocidade, período mais curto", perto(Respiracao.valor(Respiracao.PERIODO / 4f, 2f), 1f))
    val out = FloatArray(2)
    ok("luzes do fluxo perto do ecrã", (0..2).all { i -> (0..300).all { k -> Fluxo.centro(i, k * 1.7f, 1f, out); out[0] in -0.1f..1.1f && out[1] in -0.1f..1.1f } })
    Fluxo.centro(0, 0f, 1f, out); val a0 = out[0]; Fluxo.centro(0, 3f, 1f, out)
    ok("luzes mexem-se", a0 != out[0])

    // ---------- ritmo ----------
    ok("pontos parados não desenham", Ritmo.fps(TipoCena.PONTOS, 60, false, false, false, false, 0f) == 0)
    ok("pontos com ondas desenham ao máximo", Ritmo.fps(TipoCena.PONTOS, 60, false, false, false, true, 0f) == 60)
    ok("poupança: no máximo 15", Ritmo.fps(TipoCena.PONTOS, 60, true, false, true, false, 0f) == 15)
    ok("poupança: Cursor e fluxo param sem toque", Ritmo.fps(TipoCena.CURSOR, 30, true, false, false, false, 0f) == 0 && Ritmo.fps(TipoCena.FLUXO, 30, true, false, false, false, 0f) == 0)
    ok("Cursor respira a 20", Ritmo.fps(TipoCena.CURSOR, 60, false, false, false, false, 0f) == 20)
    ok("fluxo a 24", Ritmo.fps(TipoCena.FLUXO, 60, false, false, false, false, 0f) == 24)
    ok("fluxo respeita o limite de 15", Ritmo.fps(TipoCena.FLUXO, 15, false, false, false, false, 0f) == 15)
    ok("partículas sem dedo a 30", Ritmo.fps(TipoCena.PARTICULAS, 60, false, false, false, false, 1f) == 30)
    ok("partículas em poupança param quando sossegam", Ritmo.fps(TipoCena.PARTICULAS, 60, true, false, false, false, 0f) == 0 && Ritmo.fps(TipoCena.PARTICULAS, 60, true, false, false, false, 1f) == 15)
    ok("animações desligadas: parado sem toque", Ritmo.fps(TipoCena.FLUXO, 60, false, true, false, false, 1f) == 0)
    ok("animações desligadas: toque a 15 no máximo", Ritmo.fps(TipoCena.PONTOS, 60, false, true, true, false, 0f) == 15)
    ok("intervalo de 30 fps", Ritmo.intervaloNs(30) == 33_333_333L && Ritmo.intervaloNs(0) == Long.MAX_VALUE)
    // A 120 Hz com limite de 30: desenha um vsync em cada quatro.
    var ultimo = 0L; var desenhos = 0
    for (k in 0 until 120) { val ns = 1_000_000_000L + k * 8_333_333L; if (Ritmo.desenhar(ultimo, ns, 30)) { ultimo = ns; desenhos++ } }
    ok("120 Hz com limite de 30: 30 desenhos por segundo ($desenhos)", desenhos in 29..31)
    ultimo = 0L; desenhos = 0
    for (k in 0 until 60) { val ns = 1_000_000_000L + k * 16_666_667L; if (Ritmo.desenhar(ultimo, ns, 60)) { ultimo = ns; desenhos++ } }
    ok("60 Hz com limite de 60: todos ($desenhos)", desenhos == 60)
    ultimo = 0L; desenhos = 0
    for (k in 0 until 90) { val ns = 1_000_000_000L + k * 11_111_111L; if (Ritmo.desenhar(ultimo, ns, 30)) { ultimo = ns; desenhos++ } }
    ok("90 Hz com limite de 30: 30 desenhos ($desenhos)", desenhos in 29..31)
    ok("0 fps nunca desenha", !Ritmo.desenhar(0L, 5L, 0))

    // ---------- grelha ----------
    ok("passo entre 14 e 30 dp", perto(Grelha.passo(1f, 1f), 14f) && perto(Grelha.passo(0f, 1f), 30f))
    val passo = Grelha.passo(0.5f, 2.75f)
    val cols = Grelha.colunas(1080f, passo)
    val m = Grelha.margem(1080f, cols, passo)
    ok("grelha centrada", perto(m, 1080f - (m + (cols - 1) * passo), 0.01f))
    ok("pontos por ecrã razoáveis (${cols * Grelha.linhas(2400f, passo)})", cols * Grelha.linhas(2400f, passo) in 300..2000)

    println("Fundo animado: $total verificações, ${if (falhas == 0) "todas certas" else "$falhas falharam"}.")
    if (falhas > 0) kotlin.system.exitProcess(1)
}
