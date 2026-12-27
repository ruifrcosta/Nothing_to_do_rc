package expo.modules.ponto

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager

/**
 * Painel do NOTHING por cima de qualquer app. O painel de notificações do Android não se pode substituir sem root;
 * em vez disso, com o serviço de acessibilidade do NOTHING ligado, desenha-se uma pega fina na margem direita,
 * abaixo da barra de estado (nunca por cima dela). Deslizar para baixo na pega abre o centro de controlo do
 * NOTHING (nothingapp://central). Desligada por defeito; esconde-se dentro do NOTHING e nas apps bloqueadas
 * do controlo (bancos, carteiras, cofres de palavras-passe).
 */
object Overlay {
    private const val PREFS = "ponto_painel"
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var view: View? = null
    @Volatile private var hiddenFor: Boolean = false

    fun enabled(ctx: Context): Boolean = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("on", false)

    fun showing(): Boolean = view != null && !hiddenFor

    /** Guarda a escolha e aplica-a já se o serviço estiver ligado. Devolve true se a pega está activa agora. */
    fun setEnabled(ctx: Context, on: Boolean): Boolean {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).apply()
        val svc = PontoAccessibility.instance ?: return false
        if (on) show(svc) else hide(svc)
        return on
    }

    /** Chamado quando o serviço liga. */
    fun restore(svc: AccessibilityService) { if (enabled(svc)) show(svc) }

    /** Chamado quando o serviço desliga. */
    fun release(svc: AccessibilityService) { hide(svc) }

    /** Chamado a cada mudança de janela: esconde a pega dentro do NOTHING e nas apps bloqueadas. */
    fun onWindow(svc: AccessibilityService, pkg: String) {
        val v = view ?: return
        if (pkg == "com.android.systemui" || pkg.contains("inputmethod") || pkg.contains("keyboard")) return
        val hide = pkg == svc.packageName || PontoAccessibility.isDenied(svc, pkg)
        if (hide == hiddenFor) return
        hiddenFor = hide
        main.post { try { v.visibility = if (hide) View.GONE else View.VISIBLE } catch (e: Exception) {} }
    }

    private fun dp(ctx: Context, v: Float) = v * ctx.resources.displayMetrics.density

    private fun statusBar(ctx: Context): Int {
        val id = ctx.resources.getIdentifier("status_bar_height", "dimen", "android")
        return if (id > 0) ctx.resources.getDimensionPixelSize(id) else dp(ctx, 24f).toInt()
    }

    private fun show(svc: AccessibilityService) {
        main.post {
            if (view != null) return@post
            try {
                val wm = svc.getSystemService(Context.WINDOW_SERVICE) as WindowManager
                val handle = Handle(svc)
                val lp = WindowManager.LayoutParams(
                    dp(svc, 22f).toInt(), dp(svc, 96f).toInt(),
                    WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                    PixelFormat.TRANSLUCENT
                )
                lp.gravity = Gravity.TOP or Gravity.END
                // Abaixo da barra de estado: a zona do sistema continua a abrir o painel do Android.
                lp.y = statusBar(svc) + dp(svc, 28f).toInt()
                lp.title = "NOTHING painel"
                wm.addView(handle, lp)
                view = handle
                hiddenFor = false
            } catch (e: Exception) {
                view = null
            }
        }
    }

    private fun hide(svc: AccessibilityService) {
        main.post {
            val v = view ?: return@post
            view = null
            try { (svc.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(v) } catch (e: Exception) {}
        }
    }

    private fun openCentral(ctx: Context) {
        val km = ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        if (km?.isKeyguardLocked == true) return
        try {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://central"))
                .setPackage(ctx.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(i)
        } catch (e: Exception) {}
    }

    /** Pega: traço vertical fino com cantos redondos; a área de toque é maior do que o traço. */
    private class Handle(private val svc: AccessibilityService) : View(svc) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(150, 150, 150, 150) }
        private val rect = RectF()
        private var downY = 0f
        private var downX = 0f
        private var fired = false
        private val trigger = 36f * svc.resources.displayMetrics.density

        init {
            contentDescription = "Painel do NOTHING: deslize para baixo"
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val w = 4f * resources.displayMetrics.density
            val right = width - 3f * resources.displayMetrics.density
            rect.set(right - w, height * 0.18f, right, height * 0.82f)
            canvas.drawRoundRect(rect, w, w, paint)
        }

        override fun onTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { downY = e.rawY; downX = e.rawX; fired = false; paint.alpha = 230; invalidate() }
                MotionEvent.ACTION_MOVE -> {
                    val dy = e.rawY - downY
                    val dx = Math.abs(e.rawX - downX)
                    if (!fired && dy > trigger && dy > dx) {
                        fired = true
                        performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY)
                        Overlay.openCentral(svc)
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { paint.alpha = 150; invalidate() }
            }
            return true
        }
    }
}
