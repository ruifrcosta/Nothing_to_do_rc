package expo.modules.ponto

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface

/** Cores, preferências e desenho partilhados pela app e pelos widgets. */
object Ponto {
    const val RED = 0xFFE5322D.toInt()

    fun prefs(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences("ponto", Context.MODE_PRIVATE)

    fun dark(ctx: Context): Boolean = prefs(ctx).getString("tema", "escuro") != "claro"
    fun setDark(ctx: Context, dark: Boolean) =
        prefs(ctx).edit().putString("tema", if (dark) "escuro" else "claro").apply()

    fun ink(ctx: Context): Int = if (dark(ctx)) 0xFFFFFFFF.toInt() else 0xFF111111.toInt()
    fun sub(ctx: Context): Int = if (dark(ctx)) 0xFF8A8A8A.toInt() else 0xFF6E6E6E.toInt()
    fun track(ctx: Context): Int = if (dark(ctx)) 0xFF2E2E2E.toInt() else 0xFFD6D6D2.toInt()
    fun bg(ctx: Context): Int = if (dark(ctx)) 0xFF000000.toInt() else 0xFFEEEEEB.toInt()

    private var cached: Typeface? = null
    fun font(ctx: Context): Typeface {
        cached?.let { return it }
        val tf = try {
            if (android.os.Build.VERSION.SDK_INT >= 26) ctx.resources.getFont(R.font.doto) else Typeface.DEFAULT_BOLD
        } catch (e: Exception) {
            Typeface.DEFAULT_BOLD
        }
        cached = tf
        return tf
    }

    fun px(ctx: Context, dp: Float): Float = dp * ctx.resources.displayMetrics.density

    /** Largura e altura actuais de um widget, em px, a partir das opções do launcher. */
    fun widgetSize(ctx: Context, mgr: AppWidgetManager, id: Int, wDp: Int, hDp: Int): Pair<Int, Int> {
        val o = mgr.getAppWidgetOptions(id)
        val w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0).takeIf { it > 0 } ?: wDp
        val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0).takeIf { it > 0 } ?: hDp
        return Pair(px(ctx, w.toFloat()).toInt().coerceIn(80, 1400), px(ctx, h.toFloat()).toInt().coerceIn(40, 900))
    }

    fun bitmap(w: Int, h: Int): Pair<Bitmap, Canvas> {
        val b = Bitmap.createBitmap(w.coerceAtLeast(1), h.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        return Pair(b, Canvas(b))
    }

    fun paint(color: Int, size: Float, tf: Typeface? = null): Paint =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = color
            textSize = size
            if (tf != null) typeface = tf
        }

    /** Corta o texto com reticências para caber na largura dada. */
    fun fit(p: Paint, s: String, max: Float): String {
        if (p.measureText(s) <= max) return s
        var t = s
        while (t.isNotEmpty() && p.measureText("$t…") > max) t = t.dropLast(1)
        return "$t…"
    }

    /** Fila de pontos: os primeiros [filled] cheios, o último cheio a vermelho se [redLast]. */
    fun dots(c: Canvas, x: Float, cy: Float, count: Int, filled: Int, r: Float, gap: Float,
             on: Int, off: Int, redLast: Boolean) {
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        for (i in 0 until count) {
            p.color = when {
                i < filled && redLast && i == filled - 1 -> RED
                i < filled -> on
                else -> off
            }
            c.drawCircle(x + r + i * (2 * r + gap), cy, r, p)
        }
    }

    private val WIDGETS: List<Class<out PontoWidget>> = listOf(
        ClockWidget::class.java, WeekWidget::class.java, BatteryWidget::class.java,
        PlayerWidget::class.java, SearchWidget::class.java
    )

    /** Volta a desenhar todos os widgets da Ponto que estiverem no ecrã. */
    fun refreshAll(ctx: Context) {
        val mgr = AppWidgetManager.getInstance(ctx)
        for (cls in WIDGETS) {
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, cls))
            if (ids.isEmpty()) continue
            val w = cls.getDeclaredConstructor().newInstance()
            for (id in ids) mgr.updateAppWidget(id, w.build(ctx, mgr, id))
        }
    }
}
