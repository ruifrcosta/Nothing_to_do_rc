package expo.modules.ponto

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint

/**
 * Ecrã de bloqueio dinâmico: gera uma imagem com a informação do dia e aplica-a só ao bloqueio,
 * pela API oficial (FLAG_LOCK). O relógio, o PIN e a biometria continuam a ser os do sistema.
 */
object LockScreen {
    data class Item(val label: String, val text: String)

    private fun font(ctx: Context): Typeface = try {
        if (Build.VERSION.SDK_INT >= 26) ctx.resources.getFont(R.font.doto) else Typeface.MONOSPACE
    } catch (e: Exception) { Typeface.MONOSPACE }

    fun render(ctx: Context, dark: Boolean, items: List<Item>, accentDay: Int): Bitmap {
        val dm = ctx.resources.displayMetrics
        val w = maxOf(dm.widthPixels, 720)
        val h = maxOf(dm.heightPixels, 1280)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val bg = if (dark) Color.rgb(10, 10, 10) else Color.rgb(238, 238, 235)
        val ink = if (dark) Color.rgb(242, 242, 239) else Color.rgb(17, 17, 17)
        val card = if (dark) Color.rgb(24, 24, 24) else Color.WHITE
        val muted = if (dark) Color.rgb(138, 138, 138) else Color.rgb(111, 111, 108)
        val red = Color.rgb(229, 50, 45)
        c.drawColor(bg)
        Matrix.texture(c, w, h, w / 26f, Matrix.paint(if (dark) Color.rgb(30, 30, 30) else Color.rgb(222, 222, 218)))

        // Semana em pontos a meio do ecrã: o dia de hoje a vermelho.
        val pad = w * 0.08f
        val weekY = h * 0.47f
        val step = (w - pad * 2) / 7f
        for (i in 0 until 7) {
            val cx = pad + step * i + step / 2
            c.drawCircle(cx, weekY, step * 0.16f, Matrix.paint(if (i == accentDay) red else if (i < accentDay) ink else muted))
        }

        // Cartões com a informação do dia, abaixo da semana e acima dos atalhos do sistema.
        val labelP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = muted; textSize = w * 0.03f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD); letterSpacing = 0.08f }
        val textP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = ink; textSize = w * 0.045f; typeface = Typeface.DEFAULT }
        var y = weekY + step * 0.6f
        val maxY = h * 0.84f
        val cardW = (w - pad * 2).toInt()
        for (it in items.take(3)) {
            val layout = StaticLayout.Builder.obtain(it.text, 0, it.text.length, textP, (cardW - pad).toInt())
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setMaxLines(3).setEllipsize(android.text.TextUtils.TruncateAt.END).build()
            val ch = layout.height + labelP.textSize * 2.6f
            if (y + ch > maxY) break
            c.drawRoundRect(RectF(pad, y, w - pad, y + ch), w * 0.06f, w * 0.06f, Matrix.paint(card))
            c.drawText(it.label.uppercase(), pad + pad / 2, y + labelP.textSize * 1.6f, labelP)
            c.save(); c.translate(pad + pad / 2, y + labelP.textSize * 2.1f); layout.draw(c); c.restore()
            y += ch + w * 0.03f
        }

        // Assinatura discreta.
        val sig = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = muted; textSize = w * 0.032f; typeface = font(ctx); letterSpacing = 0.3f }
        c.drawText("NOTHING", pad, h * 0.9f, sig)
        c.drawCircle(pad + sig.measureText("NOTHING") + w * 0.02f, h * 0.9f - sig.textSize * 0.3f, w * 0.008f, Matrix.paint(red))
        return bmp
    }

    fun apply(ctx: Context, dark: Boolean, items: List<Item>, accentDay: Int): Boolean = try {
        val bmp = render(ctx, dark, items, accentDay)
        WallpaperManager.getInstance(ctx).setBitmap(bmp, null, true, WallpaperManager.FLAG_LOCK)
        bmp.recycle()
        true
    } catch (e: Exception) { false }
}
