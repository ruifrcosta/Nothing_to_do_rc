package expo.modules.ponto.fundoanimado

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Desenho das cenas do fundo animado num Canvas, partilhado pelo serviço do Android (FundoAnimadoService, ecrã inicial
 * e bloqueio com qualquer launcher) e pela vista do ecrã inicial do NOTHING (FundoAnimadoView). Usa só a lógica pura de
 * Cena.kt. Pincéis, gradientes e ladrilhos são criados quando a cena ou o tamanho mudam, nunca por fotograma.
 * Não é seguro entre linhas: cada dono chama-o sempre da mesma linha.
 */
class CenaMotor(private val densidadeEcra: Float) {
    var params: CenaParams = CenaParams.OMISSAO
        private set
    /** Modo de poupança de bateria do Android. */
    var poupanca = false
    /** Animações desligadas nas definições do Android (acessibilidade). */
    var reduzido = false
    /** Posição das páginas do ecrã inicial (0 a 1), para um paralaxe ligeiro. */
    var deslocX = 0.5f

    private val ondas = Ondas()
    private var part: Particulas? = null
    private var w = 0f
    private var h = 0f
    private var u = 1f
    private var inicioNs = 0L
    private var ultimoNs = 0L
    private var energia = 1f

    // Dedo
    private var dedo = false
    private var dx = 0f
    private var dy = 0f
    private var ondaX = 0f
    private var ondaY = 0f
    private var baixouNs = 0L
    private var ultimoToqueNs = 0L

    // Cursor: posição com mola (segue o dedo e volta ao centro).
    private var cx = 0f
    private var cy = 0f
    private var cvx = 0f
    private var cvy = 0f

    private val pinta = Paint(Paint.ANTI_ALIAS_FLAG)
    private val traco = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val fundoPinta = Paint()
    private val luzPinta = Paint(Paint.ANTI_ALIAS_FLAG)
    private val graoPinta = Paint()
    private val grelhaPinta = Paint()
    private val m = Matrix()
    private val tmp = FloatArray(2)
    private var luzes: Array<RadialGradient> = emptyArray()
    private var luzDedo: RadialGradient? = null
    private var graoTile: Bitmap? = null
    private var grelhaTile: Bitmap? = null
    private var semente = 12345L

    fun definir(np: CenaParams) {
        val refazer = np.tipo != params.tipo || np.densidade != params.densidade
        params = np
        if (refazer) part = null
        prepararPinceis()
    }

    fun tamanho(nw: Int, nh: Int) {
        if (nw <= 0 || nh <= 0) return
        if (nw.toFloat() == w && nh.toFloat() == h) return
        val antes = part
        w = nw.toFloat(); h = nh.toFloat(); u = min(w, h)
        ondas.unidade = u
        if (antes != null) antes.redimensionar(w, h)
        if (cx == 0f && cy == 0f) { cx = w * 0.5f; cy = h * 0.42f }
        prepararPinceis()
    }

    private fun tempo(agoraNs: Long): Float {
        if (inicioNs == 0L) inicioNs = agoraNs
        var t = (agoraNs - inicioNs) / 1e9f
        // Precisão do float: recomeça a contagem a cada dia (as ondas antigas já se apagaram).
        if (t > 86_400f) { inicioNs = agoraNs; ondas.limparTudo(); t = 0f }
        return t
    }

    /**
     * Toque: fase 0 baixar, 1 mover, 2 levantar ou cancelar, 3 toque enviado pelo ecrã inicial do Android
     * (WallpaperManager.COMMAND_TAP). Coordenadas em píxeis da superfície.
     */
    fun toque(x: Float, y: Float, fase: Int, agoraNs: Long) {
        if (!params.toque) return
        val t = tempo(agoraNs)
        when (fase) {
            0 -> {
                dedo = true; dx = x; dy = y; ondaX = x; ondaY = y; baixouNs = agoraNs
                ondas.toque(x, y, t, 1f)
            }
            1 -> {
                if (!dedo) { dedo = true; ondaX = x; ondaY = y }
                dx = x; dy = y
                val passo = if (params.tipo == TipoCena.PONTOS) 0.12f else 0.22f
                val ddx = x - ondaX; val ddy = y - ondaY
                if (ddx * ddx + ddy * ddy > (u * passo) * (u * passo)) {
                    ondas.toque(x, y, t, if (params.tipo == TipoCena.PONTOS) 0.55f else 0.35f)
                    ondaX = x; ondaY = y
                }
            }
            2 -> dedo = false
            3 -> {
                // O ecrã inicial do Android manda o toque e o próprio dedo também chega: não repetir a onda.
                val perto = abs(x - ondaX) < u * 0.06f && abs(y - ondaY) < u * 0.06f
                if (!(perto && agoraNs - baixouNs < 450_000_000L)) { ondas.toque(x, y, t, 1f); ondaX = x; ondaY = y; baixouNs = agoraNs }
            }
        }
        ultimoToqueNs = agoraNs
    }

    /** Fotogramas por segundo pedidos agora (0: o último desenho chega). */
    fun fps(agoraNs: Long): Int {
        val t = tempo(agoraNs)
        val cursorEmMovimento = params.tipo == TipoCena.CURSOR && (abs(cvx) + abs(cvy) > u * 0.002f || abs(cx - alvoCursorX()) > 1f || abs(cy - alvoCursorY()) > 1f)
        val piscar = params.tipo == TipoCena.CURSOR && agoraNs - baixouNs < 700_000_000L
        return Ritmo.fps(params.tipo, params.fpsMax, poupanca, reduzido, dedo || cursorEmMovimento || piscar, ondas.vivas(t), energia)
    }

    private fun alvoCursorX() = if (dedo) dx else w * 0.5f
    private fun alvoCursorY() = if (dedo) dy else h * 0.42f

    // ---------------------------------------------------------------- pincéis

    private fun prepararPinceis() {
        if (w <= 0f || h <= 0f) return
        val p = params
        fundoPinta.shader = LinearGradient(0f, 0f, 0f, h, p.fundo, Cor.mix(p.fundo, p.fundo2, 0.85f), Shader.TileMode.CLAMP)
        // Luzes de raio 1, colocadas e ampliadas com uma matriz em cada fotograma (sem criar gradientes).
        fun luz(c: Int, a: Float) = RadialGradient(0f, 0f, 1f, intArrayOf(Cor.alpha(c, a), Cor.alpha(c, a * 0.45f), Cor.alpha(c, 0f)), floatArrayOf(0f, 0.45f, 1f), Shader.TileMode.CLAMP)
        luzes = arrayOf(luz(p.destaque, 0.55f), luz(Cor.mix(p.fundo2, p.destaque, 0.35f), 0.6f), luz(Cor.mix(p.destaque, p.tinta, 0.5f), 0.4f))
        luzDedo = luz(p.destaque, 0.5f)
        // Grão: ladrilho de 128 px de ruído, deslocado ao acaso em cada fotograma.
        if (graoTile == null) {
            val n = 128
            val px = IntArray(n * n)
            var s = 987654321L
            for (i in px.indices) {
                s = (s * 6364136223846793005L + 1442695040888963407L)
                val v = ((s ushr 33) and 0xff).toInt()
                px[i] = Cor.argb(((s ushr 41) and 0x3f).toInt(), v, v, v)
            }
            graoTile = Bitmap.createBitmap(px, n, n, Bitmap.Config.ARGB_8888)
        }
        graoPinta.shader = BitmapShader(graoTile!!, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
        graoPinta.alpha = if (Cor.luz(p.fundo) > 0.5f) 60 else 90
        // Grelha discreta do Cursor e do fluxo: um ladrilho com um ponto, repetido (um só desenho para a grelha toda).
        val passo = max(4, Grelha.passo(0.35f + p.densidade * 0.3f, densidadeEcra).toInt())
        // O ladrilho anterior não é reciclado: um desenho já gravado pode ainda usá-lo.
        val tile = Bitmap.createBitmap(passo, passo, Bitmap.Config.ARGB_8888)
        val tc = Canvas(tile)
        pinta.shader = null
        pinta.color = Cor.alpha(p.tinta, 0.55f)
        tc.drawCircle(passo / 2f, passo / 2f, max(1f, densidadeEcra * 0.9f), pinta)
        grelhaTile = tile
        grelhaPinta.shader = BitmapShader(tile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
        if (p.tipo == TipoCena.PARTICULAS && part == null) {
            part = Particulas(Particulas.quantas(p.densidade, w, h, densidadeEcra), 7).also { it.espalhar(w, h) }
        }
    }

    // ---------------------------------------------------------------- desenho

    /** Desenha a cena no tempo agoraNs (System.nanoTime). */
    fun desenhar(c: Canvas, agoraNs: Long) {
        if (w <= 0f || h <= 0f) { tamanho(c.width, c.height); if (w <= 0f) return }
        val t = tempo(agoraNs)
        val dt = if (ultimoNs == 0L) 0f else ((agoraNs - ultimoNs) / 1e9f).coerceIn(0f, 0.1f)
        ultimoNs = agoraNs
        ondas.limpar(t)
        c.drawRect(0f, 0f, w, h, fundoPinta)
        when (params.tipo) {
            TipoCena.PONTOS -> pontos(c, t)
            TipoCena.PARTICULAS -> particulas(c, t, dt)
            TipoCena.CURSOR -> cursor(c, t, dt, agoraNs)
            TipoCena.FLUXO -> fluxo(c, t)
        }
    }

    private fun paralaxe(passo: Float) = (deslocX - 0.5f) * passo * 2f

    private fun pontos(c: Canvas, t: Float) {
        val p = params
        val passo = Grelha.passo(p.densidade, densidadeEcra)
        val cols = Grelha.colunas(w, passo) + 1
        val rows = Grelha.linhas(h, passo) + 1
        val ox = Grelha.margem(w, cols, passo) + paralaxe(passo)
        val oy = Grelha.margem(h, rows, passo)
        val r0 = max(1.2f, passo * 0.085f)
        val n = ondas.n
        val dedoR = u * 0.14f
        pinta.shader = null
        for (j in 0 until rows) {
            val by = oy + j * passo
            // Apaga-se para baixo, para os widgets e a barra se lerem bem.
            val fade = 1f - 0.5f * (by / h).coerceIn(0f, 1f)
            for (i in 0 until cols) {
                val bx = ox + i * passo
                var hgt = 0f; var mx = 0f; var my = 0f
                for (k in 0 until n) {
                    val ddx = bx - ondas.x[k]; val ddy = by - ondas.y[k]
                    val d = sqrt(ddx * ddx + ddy * ddy) + 0.001f
                    val v = ondas.forca[k] * Ondas.onda(d, t - ondas.t0[k], u)
                    if (v != 0f) { hgt += v; mx += ddx / d * v; my += ddy / d * v }
                }
                if (dedo) {
                    val ddx = bx - dx; val ddy = by - dy
                    val q = (ddx * ddx + ddy * ddy) / (dedoR * dedoR)
                    if (q < 9f) hgt += 0.7f * exp(-q)
                }
                val a = min(1f, abs(hgt))
                pinta.color = Cor.alpha(Cor.mix(p.tinta, p.destaque, a), min(1f, (0.85f + a * 0.4f) * fade))
                c.drawCircle(bx + mx * passo * 0.45f, by + my * passo * 0.45f, r0 * (1f + a * 1.6f), pinta)
            }
        }
    }

    private fun particulas(c: Canvas, t: Float, dt: Float) {
        val p = params
        val ps = part ?: Particulas(Particulas.quantas(p.densidade, w, h, densidadeEcra), 7).also { it.espalhar(w, h); part = it }
        if (!reduzido) energia = ps.passo(dt, t, dedo, dx, dy, p.velocidade)
        val base = Cor.mix(p.tinta, p.destaque, 0.15f)
        val r0 = densidadeEcra * 1.3f
        traco.strokeWidth = max(1f, densidadeEcra * 0.9f)
        pinta.shader = null
        val raio2 = (u * 0.3f) * (u * 0.3f)
        for (i in 0 until ps.n) {
            val x = ps.x[i]; val y = ps.y[i]
            var perto = 0f
            if (dedo) { val ddx = x - dx; val ddy = y - dy; perto = (1f - (ddx * ddx + ddy * ddy) / raio2).coerceIn(0f, 1f) }
            val sp = sqrt(ps.vx[i] * ps.vx[i] + ps.vy[i] * ps.vy[i]) / u
            val col = Cor.mix(base, p.destaque, perto)
            val al = (0.55f + sp * 1.5f + perto * 0.4f).coerceIn(0.35f, 1f)
            // Rasto curto na direcção do movimento.
            val lx = ps.vx[i] * 0.06f; val ly = ps.vy[i] * 0.06f
            if (lx * lx + ly * ly > 4f && lx * lx + ly * ly < u * u * 0.01f) {
                traco.color = Cor.alpha(col, al * 0.5f)
                c.drawLine(x - lx, y - ly, x, y, traco)
            }
            pinta.color = Cor.alpha(col, al)
            c.drawCircle(x, y, r0 * ps.tam[i] * (1f + perto * 0.8f), pinta)
        }
        aneis(c, t)
    }

    private fun grelhaDiscreta(c: Canvas) {
        m.setTranslate(paralaxe(Grelha.passo(0.5f, densidadeEcra)), 0f)
        grelhaPinta.shader?.setLocalMatrix(m)
        c.drawRect(0f, 0f, w, h, grelhaPinta)
    }

    private fun cursor(c: Canvas, t: Float, dt: Float, agoraNs: Long) {
        val p = params
        grelhaDiscreta(c)
        // Mola crítica a seguir o dedo; sem dedo volta ao sítio.
        if (dt > 0f && !reduzido) {
            val k = 38f; val d = 2f * sqrt(k)
            val ax = (alvoCursorX() - cx) * k - cvx * d
            val ay = (alvoCursorY() - cy) * k - cvy * d
            cvx += ax * dt; cvy += ay * dt
            cx += cvx * dt; cy += cvy * dt
        } else if (reduzido) { cx = alvoCursorX(); cy = alvoCursorY() }
        val b = if (reduzido) 0.6f else Respiracao.valor(t, p.velocidade)
        val alt = u * 0.26f * (1f + 0.035f * b)
        val larg = max(densidadeEcra * 4f, alt * 0.09f)
        // Brilho por trás, a respirar.
        val r = alt * (1.1f + 0.35f * b)
        m.setScale(r, r); m.postTranslate(cx, cy)
        luzes[0].setLocalMatrix(m)
        luzPinta.shader = luzes[0]
        luzPinta.alpha = (120 + 110 * b).toInt()
        c.drawCircle(cx, cy, r, luzPinta)
        // Pisca duas vezes ao tocar, como quando aparece no resto do FDAIE.
        val desde = (agoraNs - baixouNs) / 1e9f
        val apagado = desde in 0.08f..0.22f || desde in 0.36f..0.5f
        if (!apagado) {
            pinta.shader = null
            pinta.color = p.destaque
            c.drawRoundRect(cx - larg / 2f, cy - alt / 2f, cx + larg / 2f, cy + alt / 2f, larg / 2f, larg / 2f, pinta)
        }
        aneis(c, t)
    }

    private fun fluxo(c: Canvas, t: Float) {
        val p = params
        val tt = if (reduzido) 0f else t
        for (i in luzes.indices) {
            Fluxo.centro(i, tt, p.velocidade, tmp)
            val r = max(w, h) * (0.55f + 0.08f * i)
            val x = tmp[0] * w + paralaxe(u * 0.05f); val y = tmp[1] * h
            m.setScale(r, r); m.postTranslate(x, y)
            luzes[i].setLocalMatrix(m)
            luzPinta.shader = luzes[i]
            luzPinta.alpha = 255
            c.drawRect(0f, 0f, w, h, luzPinta)
        }
        val ld = luzDedo
        if (dedo && ld != null) {
            val r = u * 0.6f
            m.setScale(r, r); m.postTranslate(dx, dy)
            ld.setLocalMatrix(m)
            luzPinta.shader = ld
            c.drawCircle(dx, dy, r, luzPinta)
        }
        grelhaPinta.alpha = 110
        grelhaDiscreta(c)
        grelhaPinta.alpha = 255
        // Grão de película: o ladrilho muda de sítio em cada fotograma.
        semente = (semente * 48271L) % 2147483647L
        val gx = (semente % 128).toFloat(); val gy = ((semente / 128) % 128).toFloat()
        m.setTranslate(gx, gy)
        graoPinta.shader?.setLocalMatrix(m)
        c.drawRect(0f, 0f, w, h, graoPinta)
        aneis(c, t)
    }

    /** Ondas desenhadas como anéis finos na cor de destaque (cenas sem grelha que ondule). */
    private fun aneis(c: Canvas, t: Float) {
        val n = ondas.n
        if (n == 0) return
        traco.strokeWidth = max(1.5f, u * Ondas.LARGURA * 0.12f)
        for (k in 0 until n) {
            val idade = t - ondas.t0[k]
            val a = ondas.forca[k] * Ondas.amplitude(idade)
            if (a < Ondas.EPS) continue
            traco.color = Cor.alpha(params.destaque, min(1f, a * 0.8f))
            c.drawCircle(ondas.x[k], ondas.y[k], Ondas.VELOCIDADE * idade * u, traco)
        }
    }

    /** Larga os ladrilhos (o coletor de lixo trata deles; reciclar podia apanhar um desenho ainda gravado). */
    fun libertar() {
        grelhaTile = null; graoTile = null
        grelhaPinta.shader = null; graoPinta.shader = null
    }
}
