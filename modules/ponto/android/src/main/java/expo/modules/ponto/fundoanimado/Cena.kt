package expo.modules.ponto.fundoanimado

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * Fundo animado do FDAIE: lógica pura, sem Android, para correr nos testes da JVM (scripts/kotlin/check-fundo-animado.sh).
 * Cores em inteiros ARGB, tempo em segundos, posições em píxeis. Nada aqui cria objectos por fotograma.
 * Espelho em TypeScript: packages/core/fundos/animado.ts (mesmas constantes, verificadas nos testes de cada lado).
 */

/** Cores em ARGB sem android.graphics.Color. */
object Cor {
    fun a(c: Int) = (c ushr 24) and 0xff
    fun r(c: Int) = (c shr 16) and 0xff
    fun g(c: Int) = (c shr 8) and 0xff
    fun b(c: Int) = c and 0xff
    fun argb(a: Int, r: Int, g: Int, b: Int): Int =
        (a.coerceIn(0, 255) shl 24) or (r.coerceIn(0, 255) shl 16) or (g.coerceIn(0, 255) shl 8) or b.coerceIn(0, 255)

    /** Mistura de a para b (t entre 0 e 1). */
    fun mix(x: Int, y: Int, t: Float): Int {
        val k = t.coerceIn(0f, 1f)
        fun ch(p: Int, q: Int) = (p + (q - p) * k + 0.5f).toInt()
        return argb(ch(a(x), a(y)), ch(r(x), r(y)), ch(g(x), g(y)), ch(b(x), b(y)))
    }

    fun alpha(c: Int, al: Float): Int = argb((al.coerceIn(0f, 1f) * 255f + 0.5f).toInt(), r(c), g(c), b(c))

    /** #RRGGBB ou #AARRGGBB; o que não se perceber dá o valor de recurso. */
    fun parse(hex: String?, fallback: Int): Int {
        val s = hex?.trim()?.removePrefix("#") ?: return fallback
        return try {
            when (s.length) {
                6 -> (0xff shl 24) or s.toLong(16).toInt()
                8 -> s.toLong(16).toInt()
                3 -> {
                    val r = s[0].toString().repeat(2); val g = s[1].toString().repeat(2); val b = s[2].toString().repeat(2)
                    (0xff shl 24) or (r + g + b).toLong(16).toInt()
                }
                else -> fallback
            }
        } catch (e: NumberFormatException) { fallback }
    }

    /** Luminância relativa (0 a 1), para escolher o texto claro ou escuro nas cores do sistema. */
    fun luz(c: Int): Float {
        fun lin(v: Int): Double { val x = v / 255.0; return if (x <= 0.03928) x / 12.92 else Math.pow((x + 0.055) / 1.055, 2.4) }
        return (0.2126 * lin(r(c)) + 0.7152 * lin(g(c)) + 0.0722 * lin(b(c))).toFloat()
    }
}

enum class TipoCena(val id: String) {
    /** Grelha de pontos que ondula onde se toca. */
    PONTOS("pontos"),
    /** Partículas finas que seguem o dedo. */
    PARTICULAS("particulas"),
    /** O Cursor, assinatura do FDAIE, a respirar devagar. */
    CURSOR("cursor"),
    /** Luz da cor de destaque a correr devagar, com grão. */
    FLUXO("fluxo");

    companion object {
        fun de(id: String?): TipoCena = values().firstOrNull { it.id == id } ?: PONTOS
    }
}

/** Parâmetros de uma cena, já validados. */
class CenaParams(
    val tipo: TipoCena,
    val fundo: Int,
    val fundo2: Int,
    val tinta: Int,
    val destaque: Int,
    /** 0 a 1: quantos pontos ou partículas. */
    val densidade: Float,
    /** 0,25 a 2: velocidade do movimento lento. */
    val velocidade: Float,
    /** Limite de fotogramas por segundo: 15, 30 ou 60. */
    val fpsMax: Int,
    /** Reage ao toque. */
    val toque: Boolean,
) {
    companion object {
        val FPS = intArrayOf(15, 30, 60)
        val OMISSAO = CenaParams(TipoCena.PONTOS, 0xff0e0e0f.toInt(), 0xff1a1918.toInt(), 0xff3a3936.toInt(), 0xfff25c2a.toInt(), 0.5f, 1f, 30, true)

        fun criar(tipo: String?, fundo: String?, fundo2: String?, tinta: String?, destaque: String?, densidade: Double?, velocidade: Double?, fps: Int?, toque: Boolean?): CenaParams {
            val o = OMISSAO
            val d = densidade?.takeIf { !it.isNaN() }?.toFloat() ?: o.densidade
            val v = velocidade?.takeIf { !it.isNaN() }?.toFloat() ?: o.velocidade
            val f = fps ?: o.fpsMax
            return CenaParams(
                TipoCena.de(tipo),
                Cor.parse(fundo, o.fundo), Cor.parse(fundo2, o.fundo2), Cor.parse(tinta, o.tinta), Cor.parse(destaque, o.destaque),
                d.coerceIn(0f, 1f), v.coerceIn(0.25f, 2f),
                FPS.minByOrNull { kotlin.math.abs(it - f) } ?: 30,
                toque ?: true,
            )
        }
    }
}

/**
 * Ondas do toque: cada toque abre um anel que se afasta e se apaga. Memória fixa (no máximo MAX ondas):
 * um toque com a lista cheia substitui a onda mais velha.
 */
class Ondas(val max: Int = MAX) {
    val x = FloatArray(max)
    val y = FloatArray(max)
    val t0 = FloatArray(max)
    val forca = FloatArray(max)
    var n = 0
        private set

    /** Lado menor do ecrã, em píxeis: velocidade e largura do anel são proporcionais. */
    var unidade = 1000f

    fun toque(px: Float, py: Float, agora: Float, f: Float = 1f) {
        val i = if (n < max) n++ else (0 until n).minByOrNull { t0[it] } ?: 0
        x[i] = px; y[i] = py; t0[i] = agora; forca[i] = f.coerceIn(0f, 1.5f)
    }

    /** Tira as ondas que já não se vêem. */
    fun limpar(agora: Float) {
        var k = 0
        for (i in 0 until n) {
            if (forca[i] * amplitude(agora - t0[i]) >= EPS) {
                x[k] = x[i]; y[k] = y[i]; t0[k] = t0[i]; forca[k] = forca[i]; k++
            }
        }
        n = k
    }

    fun vivas(agora: Float): Boolean {
        for (i in 0 until n) if (forca[i] * amplitude(agora - t0[i]) >= EPS) return true
        return false
    }

    fun limparTudo() { n = 0 }

    /** Altura da superfície no ponto (soma das ondas), entre -1,5 e 1,5. */
    fun altura(px: Float, py: Float, agora: Float): Float {
        var s = 0f
        for (i in 0 until n) {
            val dx = px - x[i]; val dy = py - y[i]
            s += forca[i] * onda(sqrt(dx * dx + dy * dy), agora - t0[i], unidade)
        }
        return s.coerceIn(-1.5f, 1.5f)
    }

    companion object {
        const val MAX = 8
        /** Velocidade do anel: lados menores do ecrã por segundo. */
        const val VELOCIDADE = 0.55f
        /** Largura do anel: fracção do lado menor. */
        const val LARGURA = 0.07f
        /** Decaimento por segundo. */
        const val DECAIMENTO = 1.6f
        /** Abaixo disto a onda já não se vê. */
        const val EPS = 0.02f

        /** Amplitude de uma onda com esta idade (1 ao nascer, a descer). */
        fun amplitude(idade: Float): Float = if (idade < 0f) 0f else exp(-DECAIMENTO * idade)

        /** Quanto tempo uma onda de força 1 se vê, em segundos. */
        fun duracao(): Float = (kotlin.math.ln(1.0 / EPS) / DECAIMENTO).toFloat()

        /** Valor da onda a esta distância do centro: um anel gaussiano que se afasta e se apaga. */
        fun onda(dist: Float, idade: Float, unidade: Float): Float {
            if (idade < 0f) return 0f
            val raio = VELOCIDADE * idade * unidade
            val w = LARGURA * unidade
            val d = (dist - raio) / w
            if (d > 4f || d < -4f) return 0f
            return amplitude(idade) * exp(-d * d)
        }
    }
}

/**
 * Partículas que seguem o dedo: deriva lenta sem o dedo; com o dedo, atracção com um pouco de rotação à volta.
 * Memória fixa, gerador próprio (o mesmo resultado com a mesma semente).
 */
class Particulas(val n: Int, semente: Int = 7) {
    val x = FloatArray(n)
    val y = FloatArray(n)
    val vx = FloatArray(n)
    val vy = FloatArray(n)
    /** Fase da deriva de cada partícula. */
    val fase = FloatArray(n)
    /** Tamanho relativo (0,6 a 1,4). */
    val tam = FloatArray(n)
    private var seed = (semente.toLong() and 0x7fffffffL).let { if (it == 0L) 1L else it }
    var w = 1f; private set
    var h = 1f; private set

    private fun rnd(): Float {
        seed = (seed * 48271L) % 2147483647L
        return seed / 2147483647f
    }

    fun espalhar(largura: Float, altura: Float) {
        w = max(1f, largura); h = max(1f, altura)
        for (i in 0 until n) {
            x[i] = rnd() * w; y[i] = rnd() * h
            vx[i] = 0f; vy[i] = 0f
            fase[i] = rnd() * (2f * PI.toFloat())
            tam[i] = 0.6f + rnd() * 0.8f
        }
    }

    /** Muda de tamanho sem perder o desenho: as partículas vão na mesma proporção. */
    fun redimensionar(largura: Float, altura: Float) {
        val nw = max(1f, largura); val nh = max(1f, altura)
        val sx = nw / w; val sy = nh / h
        for (i in 0 until n) { x[i] *= sx; y[i] *= sy }
        w = nw; h = nh
    }

    /**
     * Um passo de dt segundos. temAlvo: o dedo está no ecrã em (ax, ay). vel: velocidade da cena.
     * Devolve a energia (média do quadrado da velocidade, em unidades por segundo), para o ritmo saber se pode parar.
     */
    fun passo(dt0: Float, t: Float, temAlvo: Boolean, ax: Float, ay: Float, vel: Float): Float {
        val dt = dt0.coerceIn(0f, 0.05f)
        val u = min(w, h)
        val raio = u * RAIO_ALVO
        val maxV = u * VMAX
        val amort = exp(-AMORTECIMENTO * dt)
        var energia = 0f
        for (i in 0 until n) {
            // Deriva: um campo suave que muda com o tempo, diferente em cada partícula.
            val ph = fase[i]
            var axi = cos(t * 0.37f * vel + ph + y[i] / u * 2.1f) * u * DERIVA * vel
            var ayi = sin(t * 0.29f * vel + ph * 1.3f + x[i] / u * 1.7f) * u * DERIVA * vel
            if (temAlvo) {
                val dx = ax - x[i]; val dy = ay - y[i]
                val d = sqrt(dx * dx + dy * dy) + 1f
                if (d < raio) {
                    val k = (1f - d / raio)
                    val f = u * ATRACCAO * k
                    axi += dx / d * f - dy / d * f * ROTACAO
                    ayi += dy / d * f + dx / d * f * ROTACAO
                }
            }
            var nvx = (vx[i] + axi * dt) * amort
            var nvy = (vy[i] + ayi * dt) * amort
            val sp = sqrt(nvx * nvx + nvy * nvy)
            if (sp > maxV) { nvx *= maxV / sp; nvy *= maxV / sp }
            vx[i] = nvx; vy[i] = nvy
            var nx = x[i] + nvx * dt; var ny = y[i] + nvy * dt
            // Dá a volta nas margens (não ressalta): o ecrã parece maior do que é.
            if (nx < 0f) nx += w else if (nx >= w) nx -= w
            if (ny < 0f) ny += h else if (ny >= h) ny -= h
            x[i] = nx; y[i] = ny
            energia += (nvx * nvx + nvy * nvy) / (u * u)
        }
        return if (n == 0) 0f else energia / n
    }

    companion object {
        const val RAIO_ALVO = 0.45f
        const val VMAX = 0.9f
        const val AMORTECIMENTO = 2.2f
        const val DERIVA = 0.035f
        const val ATRACCAO = 3.2f
        const val ROTACAO = 0.55f

        /** Número de partículas para a densidade e a área (menos em ecrãs pequenos, nunca mais de 220). */
        fun quantas(densidade: Float, largura: Float, altura: Float, densidadeEcra: Float): Int {
            val dpArea = (largura / max(1f, densidadeEcra)) * (altura / max(1f, densidadeEcra))
            val base = dpArea / 2600f
            return (base * (0.4f + densidade.coerceIn(0f, 1f) * 1.2f)).toInt().coerceIn(24, 220)
        }
    }
}

/** Respiração do Cursor: sobe e desce devagar, sem pontas (0 a 1). */
object Respiracao {
    const val PERIODO = 5.6f
    fun valor(t: Float, vel: Float = 1f): Float {
        val p = PERIODO / vel.coerceIn(0.25f, 2f)
        return 0.5f - 0.5f * cos(2f * PI.toFloat() * (t % p) / p)
    }
}

/** Luzes do fluxo: três centros em curvas de Lissajous lentas, em fracções do ecrã. */
object Fluxo {
    private val FX = floatArrayOf(0.071f, 0.053f, 0.089f)
    private val FY = floatArrayOf(0.047f, 0.083f, 0.061f)
    private val PH = floatArrayOf(0f, 2.1f, 4.2f)
    private val CX = floatArrayOf(0.3f, 0.72f, 0.5f)
    private val CY = floatArrayOf(0.28f, 0.55f, 0.85f)

    /** Escreve em out[0], out[1] o centro da luz i (0 a 2) no tempo t, em fracções da largura e da altura. */
    fun centro(i: Int, t: Float, vel: Float, out: FloatArray) {
        val k = i.coerceIn(0, 2)
        val w = 2f * PI.toFloat() * vel
        out[0] = CX[k] + 0.22f * sin(t * FX[k] * w + PH[k])
        out[1] = CY[k] + 0.16f * cos(t * FY[k] * w + PH[k] * 0.7f)
    }
}

/**
 * Ritmo dos fotogramas: quantos por segundo e quando parar. Parar é o normal: a grelha de pontos parada
 * não gasta nada; só desenha enquanto houver ondas ou o dedo no ecrã.
 */
object Ritmo {
    /** Fotogramas por segundo pedidos agora (0: parar e deixar o último desenho). */
    fun fps(tipo: TipoCena, fpsMax: Int, poupanca: Boolean, reduzido: Boolean, toque: Boolean, ondas: Boolean, energia: Float): Int {
        val cap = if (poupanca) min(fpsMax, 15) else fpsMax
        if (toque || ondas) return if (reduzido) min(cap, 15) else cap
        if (reduzido) return 0
        return when (tipo) {
            TipoCena.PONTOS -> 0
            // Sem dedo, as partículas derivam devagar: chega metade dos fotogramas. Com poupança, param quando sossegam.
            TipoCena.PARTICULAS -> if (poupanca) (if (energia > ENERGIA_PARADA) min(cap, 15) else 0) else min(cap, 30)
            TipoCena.CURSOR -> if (poupanca) 0 else min(cap, 20)
            TipoCena.FLUXO -> if (poupanca) 0 else min(cap, 24)
        }
    }

    /** Intervalo entre fotogramas em nanossegundos (0 fps: nenhum). */
    fun intervaloNs(fps: Int): Long = if (fps <= 0) Long.MAX_VALUE else 1_000_000_000L / fps

    /**
     * Com o vsync a 60, 90 ou 120 Hz, desenha só quando já passou o intervalo, com folga de 2 ms para não
     * saltar um fotograma por causa de vsyncs ligeiramente adiantados.
     */
    fun desenhar(ultimoNs: Long, agoraNs: Long, fps: Int): Boolean {
        if (fps <= 0) return false
        if (ultimoNs <= 0L) return true
        return agoraNs - ultimoNs >= intervaloNs(fps) - 2_000_000L
    }

    const val ENERGIA_PARADA = 0.0004f
}

/** Grelha de pontos: passo e quantidade para a densidade, sempre com pontos inteiros nas margens. */
object Grelha {
    /** Passo em píxeis: de 14 dp (densa) a 30 dp (leve). */
    fun passo(densidade: Float, densidadeEcra: Float): Float = (30f - 16f * densidade.coerceIn(0f, 1f)) * max(0.5f, densidadeEcra)

    fun colunas(largura: Float, passo: Float): Int = max(1, (largura / passo).toInt())
    fun linhas(altura: Float, passo: Float): Int = max(1, (altura / passo).toInt())

    /** Margem para centrar a grelha. */
    fun margem(total: Float, n: Int, passo: Float): Float = (total - (n - 1) * passo) / 2f
}
