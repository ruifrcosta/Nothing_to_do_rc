package expo.modules.ponto.fundoanimado

import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.graphics.Canvas
import android.view.Choreographer
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import java.lang.ref.WeakReference

/**
 * A mesma cena do fundo animado dentro do ecrã inicial do NOTHING, quando é o NOTHING que desenha o fundo
 * (modo Só no NOTHING, ou o Android recusou o fundo animado). Em JavaScript: FundoAnimadoNoInicio
 * (launcher/home/fundosUi.tsx). Os toques chegam de JavaScript (cenaToque), porque os ícones e os widgets ficam
 * por cima desta vista.
 */
class FundoAnimadoView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
    val cena = CenaVista(context)

    init {
        addView(cena, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }

    var activo: Boolean
        get() = cena.activo
        set(v) { cena.activo = v }

    /** Cena própria desta vista (pré-visualização nas definições); null volta à cena guardada. */
    fun usarCena(m: Map<String, Any?>?) { cena.substituta = if (m == null) null else CenaStore.deMapa(m) }
}

/**
 * Vista simples que desenha a cena na linha principal. O limite é de 30 fotogramas por segundo (a linha é a da
 * interface) e, parada, não gasta nada: só pede fotogramas enquanto há toque ou movimento.
 */
@SuppressLint("ViewConstructor")
class CenaVista(context: Context) : View(context), Choreographer.FrameCallback, SharedPreferences.OnSharedPreferenceChangeListener {
    private val motor = CenaMotor(resources.displayMetrics.density)
    private var visivel = true
    private var agendado = false
    private var pendente = true
    private var ultimoNs = 0L
    private var desenhoNs = 0L

    var activo = true
        set(v) { field = v; if (v) { pendente = true; pedir() } else parar() }

    /** Cena própria (pré-visualização); sem ela, a cena guardada em CenaStore. */
    var substituta: CenaParams? = null
        set(v) { field = v; motor.definir(limitar(v ?: CenaStore.ler(context))); pendente = true; pedir() }

    init {
        isClickable = false
        isFocusable = false
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        synchronized(vivas) { vivas.add(WeakReference(this)) }
        motor.definir(limitar(substituta ?: CenaStore.ler(context)))
        motor.poupanca = CenaStore.poupanca(context)
        motor.reduzido = CenaStore.reduzido(context)
        CenaStore.prefs(context).registerOnSharedPreferenceChangeListener(this)
        pendente = true
        pedir()
    }

    override fun onDetachedFromWindow() {
        synchronized(vivas) { vivas.removeAll { it.get() == null || it.get() === this } }
        CenaStore.prefs(context).unregisterOnSharedPreferenceChangeListener(this)
        parar()
        super.onDetachedFromWindow()
    }

    /** Na app, 30 fotogramas chegam e deixam a linha da interface livre. */
    private fun limitar(p: CenaParams) = if (p.fpsMax <= 30) p else CenaParams(p.tipo, p.fundo, p.fundo2, p.tinta, p.destaque, p.densidade, p.velocidade, 30, p.toque)

    override fun onSharedPreferenceChanged(sp: SharedPreferences?, key: String?) {
        if (substituta != null) return
        motor.definir(limitar(CenaStore.ler(context)))
        pendente = true
        pedir()
    }

    override fun onWindowVisibilityChanged(v: Int) {
        super.onWindowVisibilityChanged(v)
        visivel = v == VISIBLE
        if (visivel) {
            motor.poupanca = CenaStore.poupanca(context)
            motor.reduzido = CenaStore.reduzido(context)
            pendente = true; pedir()
        } else parar()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        motor.tamanho(w, h)
        pendente = true
        pedir()
    }

    private fun parar() {
        if (agendado) Choreographer.getInstance().removeFrameCallback(this)
        agendado = false
    }

    private fun pedir() {
        if (!visivel || !activo || agendado || !isAttachedToWindow) return
        agendado = true
        Choreographer.getInstance().postFrameCallback(this)
    }

    override fun doFrame(frameTimeNanos: Long) {
        agendado = false
        if (!visivel || !activo) return
        val fps = motor.fps(frameTimeNanos)
        if (pendente || Ritmo.desenhar(ultimoNs, frameTimeNanos, fps)) {
            pendente = false
            ultimoNs = frameTimeNanos
            desenhoNs = frameTimeNanos
            invalidate()
        }
        if (motor.fps(frameTimeNanos) > 0) pedir()
    }

    override fun onDraw(canvas: Canvas) {
        motor.desenhar(canvas, if (desenhoNs > 0L) desenhoNs else System.nanoTime())
    }

    /**
     * Toque em dp, vindo de JavaScript (pageX e pageY, relativos à vista raiz do React Native, que é o primeiro
     * filho de android.R.id.content). Converte para as coordenadas desta vista.
     */
    fun toque(xDp: Float, yDp: Float, fase: Int) {
        val d = resources.displayMetrics.density
        var raiz: View = this
        var p = parent
        while (p is View) {
            if ((p as View).id == android.R.id.content) break
            raiz = p
            p = p.parent
        }
        val a = IntArray(2); val b = IntArray(2)
        getLocationOnScreen(a); raiz.getLocationOnScreen(b)
        motor.toque(xDp * d - (a[0] - b[0]), yDp * d - (a[1] - b[1]), fase, System.nanoTime())
        pedir()
    }

    companion object {
        private val vivas = ArrayList<WeakReference<CenaVista>>()

        /** Entrega um toque (coordenadas do ecrã, em dp) a todas as vistas da cena que estão no ecrã. */
        fun toqueGlobal(xDp: Float, yDp: Float, fase: Int): Boolean {
            val lista = synchronized(vivas) { vivas.mapNotNull { it.get() } }
            for (v in lista) v.post { v.toque(xDp, yDp, fase) }
            return lista.isNotEmpty()
        }
    }
}
