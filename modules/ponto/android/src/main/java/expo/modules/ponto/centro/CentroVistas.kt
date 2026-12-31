package expo.modules.ponto.centro

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/*
 * Peças desenhadas do centro próprio, todas em Views nativas (sem React Native) para abrir depressa:
 * letras do tema, fundos com cantos, glifos em matriz de pontos, mosaicos dos controlos e deslizadores.
 */

fun Context.dp(v: Float): Float = v * resources.displayMetrics.density
fun Context.dpi(v: Float): Int = (v * resources.displayMetrics.density + 0.5f).toInt()

/** Cor com outro alfa (0 a 255). */
fun alfa(cor: Int, a: Int): Int = (cor and 0x00FFFFFF) or (a.coerceIn(0, 255) shl 24)

/** Letras do tema. As do NOTHING vêm dos recursos (pontos) ou dos ficheiros da app; sem eles, as do sistema. */
object Letras {
    private val cache = ConcurrentHashMap<String, Typeface>()

    private val FICHEIROS = mapOf(
        "grotesca" to Pair("SpaceGrotesk-Regular", "SpaceGrotesk-Bold"),
        "outfit" to Pair("Outfit-Regular", "Outfit-Bold"),
        "plex" to Pair("IBMPlexSans-Regular", "IBMPlexSans-Bold"),
        "mono" to Pair("JetBrainsMono-Regular", "JetBrainsMono-Bold"),
        // Letra FDAIE (docs/PERSONALIZAR.md). O expo-font põe os ficheiros em assets/fonts; sem eles, a do sistema.
        "propria" to Pair("Propria-Regular", "Propria-Bold"),
    )

    /**
     * Procura o ficheiro de letra onde o React Native o pode ter posto na app compilada: em assets/fonts ou como
     * recurso raw (assets_fonts_<nome sem hífen>). Guarda uma cópia em cache para o Typeface o abrir.
     */
    private fun daApp(ctx: Context, nome: String): Typeface? {
        try { return Typeface.createFromAsset(ctx.assets, "fonts/$nome.ttf") } catch (e: Throwable) {}
        try { return Typeface.createFromAsset(ctx.assets, "fonts/$nome.otf") } catch (e: Throwable) {}
        return try {
            val raw = "assets_fonts_" + nome.lowercase().replace("-", "")
            val id = ctx.resources.getIdentifier(raw, "raw", ctx.packageName)
            if (id == 0) null else {
                val f = File(ctx.cacheDir, "centro-$nome.ttf")
                if (!f.exists() || f.length() == 0L) ctx.resources.openRawResource(id).use { inp -> f.outputStream().use { inp.copyTo(it) } }
                Typeface.createFromFile(f)
            }
        } catch (e: Throwable) { null }
    }

    fun corpo(ctx: Context, t: CentroTema, negrito: Boolean = false): Typeface {
        val k = "${t.fonte}:$negrito"
        cache[k]?.let { return it }
        val par = FICHEIROS[t.fonte]
        val tf = (par?.let { daApp(ctx, if (negrito) it.second else it.first) })
            ?: when (t.fonte) {
                "mono" -> Typeface.create(Typeface.MONOSPACE, if (negrito) Typeface.BOLD else Typeface.NORMAL)
                else -> Typeface.create("sans-serif", if (negrito) Typeface.BOLD else Typeface.NORMAL)
            }
        cache[k] = tf
        return tf
    }

    /**
     * Títulos e relógio: letra de pontos (res/font/doto.ttf) quando o tema a usa; na letra FDAIE, o Display
     * (Propria-Display, posto em assets/fonts pelo expo-font); senão o texto a negrito.
     */
    fun titulo(ctx: Context, t: CentroTema): Typeface {
        if (!t.titulosPontos && t.fonte == "propria") {
            cache["display"]?.let { return it }
            val tf = daApp(ctx, "Propria-Display") ?: corpo(ctx, t, true)
            cache["display"] = tf
            return tf
        }
        if (!t.titulosPontos) return corpo(ctx, t, true)
        cache["pontos"]?.let { return it }
        val tf = try { ctx.resources.getFont(expo.modules.ponto.R.font.doto) } catch (e: Throwable) { null } ?: corpo(ctx, t, true)
        cache["pontos"] = tf
        return tf
    }
}

/** Fundo com cantos redondos, cor e contorno opcional. */
fun fundo(ctx: Context, cor: Int, raio: Float, contorno: Int = 0, traco: Float = 0f): GradientDrawable =
    GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = ctx.dp(raio)
        setColor(cor)
        if (contorno != 0) setStroke(if (traco <= 0f) 1 else ctx.dpi(traco), contorno)
    }

/** Fundo de um cartão segundo a superfície do tema (cartão, plano, contorno ou vidro). */
fun fundoCartao(ctx: Context, t: CentroTema, raio: Float = t.raioL): GradientDrawable = when (t.superficie) {
    "plano" -> fundo(ctx, alfa(t.cartao, 0), raio, alfa(t.linha, 120), t.traco)
    "contorno" -> fundo(ctx, alfa(t.cartao, 0), raio, t.linha, maxOf(1f, t.traco))
    "vidro" -> fundo(ctx, alfa(t.cartao, 205), raio, alfa(t.tinta, 26), t.traco)
    else -> fundo(ctx, t.cartao, raio)
}

/** Texto com as letras e as cores do tema. */
fun texto(ctx: Context, t: CentroTema, s: CharSequence, sp: Float, cor: Int = t.tinta, negrito: Boolean = false, linhas: Int = 1): TextView =
    TextView(ctx).apply {
        text = s
        setTextColor(cor)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        typeface = Letras.corpo(ctx, t, negrito)
        if (linhas > 0) { maxLines = linhas; ellipsize = android.text.TextUtils.TruncateAt.END }
        includeFontPadding = false
    }

/** Botão em forma de pílula (ou de cantos rectos nos temas rectos). */
fun pilula(ctx: Context, t: CentroTema, s: String, cheio: Boolean = false, aoTocar: () -> Unit): TextView =
    texto(ctx, t, s, 13f, if (cheio) t.sobreDestaque else t.tinta, negrito = true).apply {
        val r = if (t.pilula) 999f else t.raioS
        background = if (cheio) fundo(ctx, t.destaque, r) else fundo(ctx, alfa(t.tinta, 18), r, alfa(t.tinta, 30), t.traco)
        setPadding(ctx.dpi(14f * t.densidade), ctx.dpi(9f), ctx.dpi(14f * t.densidade), ctx.dpi(9f))
        minHeight = ctx.dpi(40f)
        gravity = Gravity.CENTER
        isClickable = true
        isFocusable = true
        setOnClickListener { performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); aoTocar() }
    }

/** Ícone em matriz de 7 por 7 pontos (Glifos). Com o tema de pontos, os pontos ficam mais finos e separados. */
class Glifo(ctx: Context, private val nome: String, private val tema: CentroTema) : View(ctx) {
    var cor: Int = tema.tinta
        set(v) { field = v; paint.color = v; invalidate() }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = cor }
    private val pontos = Glifos.pontos(nome)
    private val r = RectF()

    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

    override fun onDraw(canvas: Canvas) {
        val lado = minOf(width, height).toFloat()
        val passo = lado / 7f
        val ox = (width - lado) / 2f
        val oy = (height - lado) / 2f
        val raio = passo * (if (tema.pontos) 0.32f else 0.44f)
        for ((x, y) in pontos) {
            val cx = ox + passo * (x + 0.5f)
            val cy = oy + passo * (y + 0.5f)
            if (tema.pontos || tema.raioS > 4f) canvas.drawCircle(cx, cy, raio, paint)
            else { r.set(cx - raio, cy - raio, cx + raio, cy + raio); canvas.drawRect(r, paint) }
        }
    }
}

/**
 * Mosaico de um controlo: glifo, nome e estado. Aceso com a cor de destaque quando está ligado. Quando o toque
 * abre um ecrã do Android, mostra a indicação por baixo do nome e um canto marcado, para a pessoa saber antes.
 */
@SuppressLint("ViewConstructor")
class Mosaico(ctx: Context, private val tema: CentroTema, val id: String, val nome: String) : LinearLayout(ctx) {
    private val glifo = Glifo(ctx, id, tema)
    private val titulo = texto(ctx, tema, nome, 13f, tema.tinta, negrito = true)
    private val estado = texto(ctx, tema, "", 11f, tema.apagado)
    private var marca = false
    private val paintMarca = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = ctx.dp(1.5f) }

    init {
        orientation = VERTICAL
        val p = ctx.dpi(12f * tema.densidade)
        setPadding(p, p, p, p)
        minimumHeight = ctx.dpi(84f * tema.densidade)
        addView(glifo, LayoutParams(ctx.dpi(22f), ctx.dpi(22f)))
        addView(View(ctx), LayoutParams(1, 0, 1f))
        addView(titulo, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
        addView(estado, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = ctx.dpi(3f) })
        isClickable = true
        isFocusable = true
        setWillNotDraw(false)
    }

    /** ligado: true, false ou null (desconhecido). modo: o que o toque faz. */
    fun mostrar(ligado: Boolean?, modo: Modo, legenda: String) {
        val aceso = ligado == true
        val ctx = context
        background = if (aceso) fundo(ctx, tema.destaque, tema.raioL * 0.75f) else fundoCartao(ctx, tema, tema.raioL * 0.75f)
        val tinta = if (aceso) tema.sobreDestaque else tema.tinta
        glifo.cor = if (aceso) tema.sobreDestaque else if (modo == Modo.INDISPONIVEL) tema.apagado else tema.tinta
        titulo.setTextColor(tinta)
        estado.setTextColor(if (aceso) alfa(tema.sobreDestaque, 210) else tema.apagado)
        estado.text = legenda
        alpha = if (modo == Modo.INDISPONIVEL) 0.45f else 1f
        marca = modo == Modo.PAINEL || modo == Modo.DEFINICOES || modo == Modo.PEDIDO
        paintMarca.color = alfa(tinta, 150)
        contentDescription = "$nome, $legenda. ${modo.texto}."
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (!marca) return
        // Canto marcado em cima à direita: este controlo abre um ecrã do Android.
        val m = context.dp(10f)
        val l = context.dp(7f)
        val x = width - m
        val y = m
        canvas.drawLine(x - l, y, x, y, paintMarca)
        canvas.drawLine(x, y, x, y + l, paintMarca)
        canvas.drawLine(x - l, y + l, x, y, paintMarca)
    }
}

/**
 * Deslizador largo, como no painel do Android: a parte preenchida segue o dedo. aoMudar recebe o valor (0 a 1)
 * e final true quando o dedo larga. Com bloqueado true, o toque chama aoBloqueado (falta uma autorização).
 */
@SuppressLint("ViewConstructor")
class Deslizador(ctx: Context, private val tema: CentroTema, private val glifo: String, private val rotulo: String) : View(ctx) {
    var valor: Float = 0f
        set(v) { field = v.coerceIn(0f, 1f); invalidate() }
    var bloqueado = false
    var aoMudar: ((Float, Boolean) -> Unit)? = null
    var aoBloqueado: (() -> Unit)? = null
    private val pista = Paint(Paint.ANTI_ALIAS_FLAG)
    private val cheio = Paint(Paint.ANTI_ALIAS_FLAG)
    private val pontos = Paint(Paint.ANTI_ALIAS_FLAG)
    private val r = RectF()
    private val glifoPontos = Glifos.pontos(glifo)

    init {
        isClickable = true
        isFocusable = true
        contentDescription = rotulo
        minimumHeight = ctx.dpi(52f)
    }

    override fun onMeasure(w: Int, h: Int) {
        setMeasuredDimension(MeasureSpec.getSize(w), resolveSize(context.dpi(52f * tema.densidade), h))
    }

    override fun onDraw(canvas: Canvas) {
        val raio = if (tema.pilula) height / 2f else context.dp(tema.raioS)
        pista.color = if (tema.superficie == "contorno" || tema.superficie == "plano") alfa(tema.tinta, 22) else tema.cartao
        r.set(0f, 0f, width.toFloat(), height.toFloat())
        canvas.drawRoundRect(r, raio, raio, pista)
        val w = maxOf(height.toFloat(), width * valor)
        cheio.color = if (bloqueado) alfa(tema.apagado, 120) else tema.destaque
        r.set(0f, 0f, w, height.toFloat())
        canvas.drawRoundRect(r, raio, raio, cheio)
        // Glifo à esquerda, por cima da parte preenchida.
        pontos.color = if (bloqueado) tema.tinta else tema.sobreDestaque
        val lado = height * 0.42f
        val passo = lado / 7f
        val ox = height * 0.29f
        val oy = (height - lado) / 2f
        for ((x, y) in glifoPontos) canvas.drawCircle(ox + passo * (x + 0.5f), oy + passo * (y + 0.5f), passo * 0.34f, pontos)
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (bloqueado) {
            if (e.actionMasked == MotionEvent.ACTION_UP) { performClick(); aoBloqueado?.invoke() }
            return true
        }
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { parent?.requestDisallowInterceptTouchEvent(true); mudar(e.x, false) }
            MotionEvent.ACTION_MOVE -> mudar(e.x, false)
            MotionEvent.ACTION_UP -> { mudar(e.x, true); performClick() }
            MotionEvent.ACTION_CANCEL -> aoMudar?.invoke(valor, true)
        }
        return true
    }

    override fun performClick(): Boolean { super.performClick(); return true }

    private fun mudar(x: Float, final: Boolean) {
        valor = (x / width.coerceAtLeast(1)).coerceIn(0f, 1f)
        aoMudar?.invoke(valor, final)
    }
}
