package expo.modules.ponto.centro

import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowInsets
import android.view.WindowManager

/**
 * Janelas do centro próprio, desenhadas pelo serviço de acessibilidade do centro (CentroService):
 * - margem de toque: uma faixa transparente com a altura da barra de estado, no topo do ecrã, por cima de
 *   qualquer app. Puxar para baixo nela abre o centro do NOTHING, que segue o dedo. Em ecrã completo (vídeo,
 *   jogos) deixa passar o toque, para o gesto do Android mostrar as barras;
 * - painel (CentroPainel): ecrã inteiro, só enquanto está aberto.
 * Sem consultas periódicas: o estado muda por avisos do Android (ecrã ligado ou desligado, desbloqueio,
 * notificações, música) e o painel só ouve os controlos enquanto está aberto.
 */
object CentroJanela {
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var svc: CentroService? = null
    @Volatile private var gatilho: Gatilho? = null
    private var gatilhoLp: WindowManager.LayoutParams? = null
    @Volatile private var painel: CentroPainel? = null
    private var receptor: BroadcastReceiver? = null
    @Volatile private var ecraCompleto = false
    private var pendente = false

    private fun wm(ctx: Context) = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager

    fun aberto(): Boolean = painel != null

    fun activo(): Boolean = gatilho != null

    // ---------------------------------------------------------------- ciclo de vida

    fun ligar(s: CentroService) {
        main.post {
            svc = s
            if (CentroEstado.ligado(s)) mostrarGatilho(s)
        }
    }

    fun desligar(s: CentroService) {
        main.post {
            fecharAgora()
            esconderGatilho(s)
            if (svc === s) svc = null
        }
    }

    /** Liga ou desliga o centro a pedido do NOTHING. Devolve true se a margem de toque ficou activa agora. */
    fun definirLigado(ctx: Context, on: Boolean): Boolean {
        CentroEstado.definirLigado(ctx, on)
        val s = svc ?: return false
        main.post { if (on) mostrarGatilho(s) else { fecharAgora(); esconderGatilho(s) } }
        return on
    }

    /** As opções da margem mudaram (zona, bloqueio, ecrã completo). */
    fun opcoesMudaram() {
        main.post { val s = svc ?: return@post; posicionar(s); actualizarToque() }
    }

    /** O tema mudou: o painel aberto volta a desenhar-se com as cores novas. */
    fun temaMudou() {
        main.post { painel?.reconstruir() }
    }

    /** Abre o centro de uma vez (pedido do NOTHING, por exemplo o gesto no ecrã inicial). */
    fun abrir(): Boolean {
        val s = svc ?: return false
        main.post {
            val p = painel ?: criarPainel(s) ?: return@post
            p.abrirTudo()
        }
        return true
    }

    fun fechar() { main.post { painel?.fechar() } }

    // ---------------------------------------------------------------- avisos

    /** Pacote do teclado em uso (Samsung, Gboard, Huawei, SwiftKey), para o teclado da resposta não fechar o centro. */
    private fun teclado(s: Context): String = try {
        Settings.Secure.getString(s.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)?.substringBefore('/') ?: ""
    } catch (e: Throwable) { "" }

    fun aoMudarJanela(s: AccessibilityService, pkg: String, classe: String = "") {
        if (painel == null) return
        if (pkg == s.packageName || pkg == "com.android.systemui" || pkg == "android" || pkg.contains("inputmethod") || pkg.contains("keyboard")) return
        if (classe.contains("SoftInputWindow") || classe.contains("InputMethod") || pkg == teclado(s)) return
        // Outra app veio para a frente (botão de início, uma notificação aberta): o centro fecha.
        main.post { painel?.fechar() }
    }

    fun aoMudarConfiguracao(s: CentroService) {
        main.post { posicionar(s); painel?.reconstruir() }
    }

    /** Chegou ou saiu uma notificação (MediaListener). Junta avisos seguidos num só redesenho. */
    fun aoMudarNotificacoes() {
        if (painel == null || pendente) return
        pendente = true
        main.postDelayed({ pendente = false; painel?.actualizarNotificacoes() }, 120)
    }

    /** A música mudou (MediaListener). */
    fun aoMudarMedia() {
        if (painel == null) return
        main.post { painel?.actualizarMedia() }
    }

    // ---------------------------------------------------------------- margem de toque

    private fun barraEstado(ctx: Context): Int {
        val id = ctx.resources.getIdentifier("status_bar_height", "dimen", "android")
        return if (id > 0) ctx.resources.getDimensionPixelSize(id) else ctx.dpi(24f)
    }

    private fun lpGatilho(ctx: Context): WindowManager.LayoutParams {
        val largura = ctx.resources.displayMetrics.widthPixels
        val (x, w) = Gesto.zona(largura, CentroEstado.zona(ctx))
        val lp = WindowManager.LayoutParams(
            w, Gesto.alturaZona(barraEstado(ctx), ctx.resources.displayMetrics.density),
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT,
        )
        lp.gravity = Gravity.TOP or Gravity.START
        lp.x = x
        lp.y = 0
        lp.title = "NOTHING centro, margem"
        if (Build.VERSION.SDK_INT >= 30) {
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            // Sem isto, o Android 11 ou seguinte põe a janela abaixo da barra de estado.
            lp.fitInsetsTypes = 0
        } else {
            if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            lp.flags = lp.flags or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
        }
        return lp
    }

    private fun mostrarGatilho(s: CentroService) {
        if (gatilho != null) { actualizarToque(); return }
        try {
            val g = Gatilho(s)
            val lp = lpGatilho(s)
            wm(s).addView(g, lp)
            gatilho = g
            gatilhoLp = lp
            ouvirEcra(s)
            actualizarToque()
        } catch (e: Throwable) {
            gatilho = null
            gatilhoLp = null
        }
    }

    private fun esconderGatilho(s: Context) {
        val g = gatilho ?: return
        gatilho = null
        gatilhoLp = null
        try { wm(s).removeView(g) } catch (e: Throwable) {}
        pararDeOuvirEcra(s)
    }

    private fun posicionar(s: CentroService) {
        val g = gatilho ?: return
        val novo = lpGatilho(s).also { it.flags = gatilhoLp?.flags ?: it.flags }
        gatilhoLp = novo
        try { wm(s).updateViewLayout(g, novo) } catch (e: Throwable) {}
    }

    /**
     * A margem só aceita toques quando faz sentido: não em ecrã completo (se a pessoa assim quiser), não no
     * ecrã de bloqueio (se a pessoa desligou essa opção). Fora disso deixa passar o toque para o Android.
     */
    private fun actualizarToque() {
        val s = svc ?: return
        val g = gatilho ?: return
        val lp = gatilhoLp ?: return
        val bloqueado = CentroSistema.bloqueado(s)
        val activa = !(bloqueado && !CentroEstado.noBloqueio(s)) && !(ecraCompleto && CentroEstado.livreEmEcraCompleto(s))
        val flags = if (activa) lp.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE.inv()
            else lp.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        if (flags == lp.flags) return
        lp.flags = flags
        try { wm(s).updateViewLayout(g, lp) } catch (e: Throwable) {}
    }

    private fun ouvirEcra(s: Context) {
        if (receptor != null) return
        val r = object : BroadcastReceiver() {
            @Suppress("DEPRECATION")
            override fun onReceive(c: Context?, i: Intent?) {
                when (i?.action) {
                    Intent.ACTION_SCREEN_OFF -> { fecharAgora(); actualizarToque() }
                    Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> actualizarToque()
                    Intent.ACTION_CLOSE_SYSTEM_DIALOGS -> {
                        // Botão de início ou recentes: o centro fecha, como o painel do Android.
                        val motivo = i.getStringExtra("reason")
                        if (motivo == "homekey" || motivo == "recentapps" || motivo == "assist") painel?.fechar()
                    }
                }
            }
        }
        val f = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF); addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_USER_PRESENT)
            @Suppress("DEPRECATION") addAction(Intent.ACTION_CLOSE_SYSTEM_DIALOGS)
        }
        try {
            if (Build.VERSION.SDK_INT >= 33) s.registerReceiver(r, f, Context.RECEIVER_NOT_EXPORTED) else s.registerReceiver(r, f)
            receptor = r
        } catch (e: Throwable) {}
    }

    private fun pararDeOuvirEcra(s: Context) {
        val r = receptor ?: return
        receptor = null
        try { s.unregisterReceiver(r) } catch (e: Throwable) {}
    }

    // ---------------------------------------------------------------- painel

    private fun criarPainel(s: CentroService): CentroPainel? {
        painel?.let { return it }
        return try {
            val p = CentroPainel(s) { removerPainel(s) }
            val t = CentroEstado.tema(s)
            val lp = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT,
            )
            lp.gravity = Gravity.TOP or Gravity.START
            lp.title = "NOTHING centro"
            // A resposta escrita numa notificação precisa do teclado: o painel encolhe por cima dele.
            @Suppress("DEPRECATION")
            lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN
            if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            // Android 11 ou seguinte: ecrã inteiro (as margens das barras tratam-se no painel); só o teclado encolhe a janela.
            if (Build.VERSION.SDK_INT >= 30) lp.fitInsetsTypes = WindowInsets.Type.ime()
            // Superfície de vidro: desfoca a app de trás onde o Android o permite (Android 12 ou seguinte).
            if (t.superficie == "vidro" && Build.VERSION.SDK_INT >= 31) {
                try {
                    if (wm(s).isCrossWindowBlurEnabled) {
                        lp.flags = lp.flags or WindowManager.LayoutParams.FLAG_BLUR_BEHIND
                        lp.blurBehindRadius = s.dpi(28f)
                    }
                } catch (e: Throwable) {}
            }
            wm(s).addView(p, lp)
            painel = p
            p
        } catch (e: Throwable) {
            painel = null
            null
        }
    }

    private fun removerPainel(s: Context) {
        val p = painel ?: return
        painel = null
        try { wm(s).removeView(p) } catch (e: Throwable) {}
    }

    /** Fecha sem animação (ecrã desligado, serviço desligado). */
    private fun fecharAgora() {
        val p = painel ?: return
        val s = svc ?: return
        p.parar()
        removerPainel(s)
    }

    /** Fecha o centro e abre o painel do próprio Android (botão "Android" no centro). */
    fun abrirPainelAndroid() {
        main.post {
            val s = svc ?: return@post
            painel?.fechar {
                try { s.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS) } catch (e: Throwable) {}
            }
        }
    }

    // ---------------------------------------------------------------- vista da margem

    /** Faixa transparente do topo. Não desenha nada: só recebe o gesto. */
    @SuppressLint("ViewConstructor")
    private class Gatilho(private val s: CentroService) : View(s) {
        private val slop = ViewConfiguration.get(s).scaledTouchSlop.toFloat()
        private val rapido = ViewConfiguration.get(s).scaledMinimumFlingVelocity * 6f
        private var y0 = 0f
        private var x0 = 0f
        private var aArrastar = false
        private var vt: VelocityTracker? = null

        init {
            contentDescription = "Centro do NOTHING: deslize para baixo"
            // Ecrã completo: no Android 11 ou seguinte vê-se nas margens da janela; antes, pela visibilidade da interface.
            setOnApplyWindowInsetsListener { v, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val oculta = !insets.isVisible(WindowInsets.Type.statusBars())
                    if (oculta != ecraCompleto) { ecraCompleto = oculta; actualizarToque() }
                }
                v.onApplyWindowInsets(insets)
            }
            if (Build.VERSION.SDK_INT < 30) {
                @Suppress("DEPRECATION")
                setOnSystemUiVisibilityChangeListener { vis ->
                    val oculta = (vis and View.SYSTEM_UI_FLAG_FULLSCREEN) != 0
                    if (oculta != ecraCompleto) { ecraCompleto = oculta; actualizarToque() }
                }
            }
        }

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    y0 = e.rawY; x0 = e.rawX; aArrastar = false
                    vt?.recycle(); vt = VelocityTracker.obtain().also { it.addMovement(e) }
                }
                MotionEvent.ACTION_MOVE -> {
                    vt?.addMovement(e)
                    val dy = e.rawY - y0
                    if (!aArrastar && dy > slop && dy > Math.abs(e.rawX - x0)) {
                        aArrastar = true
                        performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                        criarPainel(s)
                    }
                    if (aArrastar) painel?.arrastar(dy - slop)
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    vt?.addMovement(e)
                    vt?.computeCurrentVelocity(1000)
                    val v = vt?.yVelocity ?: 0f
                    vt?.recycle(); vt = null
                    if (aArrastar) painel?.largar(v, rapido)
                    aArrastar = false
                }
            }
            return true
        }
    }
}
