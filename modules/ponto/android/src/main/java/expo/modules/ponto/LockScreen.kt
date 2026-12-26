package expo.modules.ponto

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import java.io.File
import java.io.FileOutputStream
import java.util.Calendar
import kotlin.math.max

/**
 * Ecrã de bloqueio dinâmico: gera uma imagem com a informação do dia e aplica-a só ao bloqueio,
 * pela API oficial (FLAG_LOCK). O relógio, o PIN e a biometria continuam a ser os do sistema.
 * Oito temas: semana, data, grelha, anel, linha, mínimo, papel e foto. Linhas finas e pontos,
 * sem imagens de terceiros. A zona do relógio do sistema (terço de cima) fica livre.
 */
object LockScreen {
    data class Item(val label: String, val text: String)
    data class Look(val style: String, val dark: Boolean, val accent: Int, val photo: String?)

    private fun font(ctx: Context): Typeface = try {
        if (Build.VERSION.SDK_INT >= 26) ctx.resources.getFont(R.font.doto) else Typeface.MONOSPACE
    } catch (e: Exception) { Typeface.MONOSPACE }

    private class Pal(val bg: Int, val ink: Int, val card: Int, val muted: Int, val faint: Int, val accent: Int, val darkInk: Boolean)

    private fun pal(l: Look): Pal = when {
        l.style == "papel" -> Pal(Color.rgb(243, 241, 236), Color.rgb(24, 24, 24), Color.WHITE, Color.rgb(120, 116, 108), Color.rgb(214, 210, 202), l.accent, false)
        l.dark -> Pal(Color.rgb(10, 10, 10), Color.rgb(242, 242, 239), Color.rgb(24, 24, 24), Color.rgb(138, 138, 138), Color.rgb(34, 34, 34), l.accent, true)
        else -> Pal(Color.rgb(238, 238, 235), Color.rgb(17, 17, 17), Color.WHITE, Color.rgb(111, 111, 108), Color.rgb(222, 222, 218), l.accent, false)
    }

    private fun stroke(color: Int, width: Float) = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.STROKE; strokeWidth = width; strokeCap = Paint.Cap.ROUND }
    private fun text(color: Int, size: Float, bold: Boolean = false, tf: Typeface? = null, spacing: Float = 0f) =
        TextPaint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; textSize = size; typeface = tf ?: Typeface.create(Typeface.DEFAULT, if (bold) Typeface.BOLD else Typeface.NORMAL); letterSpacing = spacing }

    private val MONTHS = listOf("janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro")
    private val DAYS = listOf("segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo")

    /** Cartões de informação. outline: só contorno fino; glass: translúcido sobre a fotografia. */
    private fun cards(c: Canvas, w: Int, p: Pal, items: List<Item>, top: Float, maxY: Float, mode: String, count: Int = 3) {
        val pad = w * 0.08f
        val labelP = text(p.muted, w * 0.03f, bold = true, spacing = 0.08f)
        val textP = text(p.ink, w * 0.045f)
        var y = top
        val cardW = (w - pad * 2).toInt()
        for (it in items.take(count)) {
            val layout = StaticLayout.Builder.obtain(it.text, 0, it.text.length, textP, (cardW - pad).toInt())
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setMaxLines(3).setEllipsize(android.text.TextUtils.TruncateAt.END).build()
            val ch = layout.height + labelP.textSize * 2.6f
            if (y + ch > maxY) break
            val r = RectF(pad, y, w - pad, y + ch)
            when (mode) {
                "outline" -> c.drawRoundRect(r, w * 0.05f, w * 0.05f, stroke(p.faint, max(2f, w / 540f)))
                "glass" -> c.drawRoundRect(r, w * 0.06f, w * 0.06f, Matrix.paint(if (p.darkInk) Color.argb(120, 0, 0, 0) else Color.argb(150, 255, 255, 255)))
                else -> c.drawRoundRect(r, w * 0.06f, w * 0.06f, Matrix.paint(p.card))
            }
            c.drawText(it.label.uppercase(), pad + pad / 2, y + labelP.textSize * 1.6f, labelP)
            c.save(); c.translate(pad + pad / 2, y + labelP.textSize * 2.1f); layout.draw(c); c.restore()
            y += ch + w * 0.03f
        }
    }

    private fun signature(ctx: Context, c: Canvas, w: Int, h: Int, p: Pal) {
        val pad = w * 0.08f
        val sig = text(p.muted, w * 0.032f, tf = font(ctx), spacing = 0.3f)
        c.drawText("NOTHING", pad, h * 0.9f, sig)
        c.drawCircle(pad + sig.measureText("NOTHING") + w * 0.02f, h * 0.9f - sig.textSize * 0.3f, w * 0.008f, Matrix.paint(p.accent))
    }

    fun render(ctx: Context, look: Look, items: List<Item>, accentDay: Int, size: Pair<Int, Int>? = null): Bitmap {
        val dm = ctx.resources.displayMetrics
        val w = size?.first ?: maxOf(dm.widthPixels, 720)
        val h = size?.second ?: maxOf(dm.heightPixels, 1280)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val p = pal(look)
        val pad = w * 0.08f
        val line = max(2f, w / 540f)
        val now = Calendar.getInstance()
        val day = accentDay.coerceIn(0, 6)
        c.drawColor(p.bg)

        when (look.style) {
            "data" -> {
                // Dia do mês grande em pontos, com o dia da semana e o mês por baixo.
                val d = now.get(Calendar.DAY_OF_MONTH).toString()
                val pitch = w * 0.05f
                val tw = Matrix.cells(d) * pitch
                Matrix.draw(c, d, (w - tw) / 2f, h * 0.36f, pitch, Matrix.paint(p.ink), Matrix.paint(p.accent), Matrix.paint(p.faint))
                val sub = text(p.muted, w * 0.04f, spacing = 0.12f)
                val s = "${DAYS[day]}, ${MONTHS[now.get(Calendar.MONTH)]}".uppercase()
                c.drawText(s, (w - sub.measureText(s)) / 2f, h * 0.36f + pitch * 8.2f, sub)
                cards(c, w, p, items, h * 0.36f + pitch * 9.6f, h * 0.85f, "fill", 2)
            }
            "grelha" -> {
                // Mês em grelha de pontos: dias passados cheios, hoje com anel de destaque, futuros esbatidos.
                val cal = now.clone() as Calendar
                cal.set(Calendar.DAY_OF_MONTH, 1)
                val first = (cal.get(Calendar.DAY_OF_WEEK) + 5) % 7
                val days = now.getActualMaximum(Calendar.DAY_OF_MONTH)
                val today = now.get(Calendar.DAY_OF_MONTH)
                val step = (w - pad * 2) / 7f
                val top = h * 0.36f
                c.drawText(MONTHS[now.get(Calendar.MONTH)].uppercase(), pad, top - step * 0.4f, text(p.muted, w * 0.032f, bold = true, spacing = 0.1f))
                for (d in 1..days) {
                    val i = first + d - 1
                    val cx = pad + step * (i % 7) + step / 2
                    val cy = top + step * (i / 7) + step / 2
                    when {
                        d == today -> { c.drawCircle(cx, cy, step * 0.2f, Matrix.paint(p.accent)); c.drawCircle(cx, cy, step * 0.34f, stroke(p.accent, line)) }
                        d < today -> c.drawCircle(cx, cy, step * 0.14f, Matrix.paint(p.ink))
                        else -> c.drawCircle(cx, cy, step * 0.14f, Matrix.paint(p.faint))
                    }
                }
                val rows = (first + days + 6) / 7
                cards(c, w, p, items, top + step * rows + w * 0.05f, h * 0.86f, "fill", 2)
            }
            "anel" -> {
                // Anéis finos: o de fora mostra o ano, o de dentro o mês.
                val cx = w / 2f; val cy = h * 0.47f; val r1 = w * 0.3f; val r2 = w * 0.22f
                val yearP = now.get(Calendar.DAY_OF_YEAR).toFloat() / now.getActualMaximum(Calendar.DAY_OF_YEAR)
                val monthP = now.get(Calendar.DAY_OF_MONTH).toFloat() / now.getActualMaximum(Calendar.DAY_OF_MONTH)
                c.drawCircle(cx, cy, r1, stroke(p.faint, line))
                c.drawCircle(cx, cy, r2, stroke(p.faint, line))
                c.drawArc(RectF(cx - r1, cy - r1, cx + r1, cy + r1), -90f, 360f * yearP, false, stroke(p.accent, line * 2.5f))
                c.drawArc(RectF(cx - r2, cy - r2, cx + r2, cy + r2), -90f, 360f * monthP, false, stroke(p.ink, line * 2.5f))
                val big = text(p.ink, w * 0.09f, tf = font(ctx))
                val n = "${(yearP * 100).toInt()}%"
                c.drawText(n, cx - big.measureText(n) / 2, cy + big.textSize * 0.35f, big)
                val small = text(p.muted, w * 0.028f, spacing = 0.1f)
                val cap = "DO ANO"
                c.drawText(cap, cx - small.measureText(cap) / 2, cy + big.textSize * 0.35f + small.textSize * 1.8f, small)
                cards(c, w, p, items, cy + r1 + w * 0.08f, h * 0.86f, "outline", 2)
            }
            "linha" -> {
                // Uma linha fina com as horas do dia em traços; a hora da actualização marcada com um ponto.
                val y = h * 0.5f
                c.drawLine(pad, y, w - pad, y, stroke(p.faint, line))
                for (hr in 0..24 step 3) {
                    val x = pad + (w - pad * 2) * hr / 24f
                    c.drawLine(x, y - w * 0.015f, x, y + w * 0.015f, stroke(p.muted, line))
                }
                val frac = (now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)) / 1440f
                c.drawCircle(pad + (w - pad * 2) * frac, y, w * 0.018f, Matrix.paint(p.accent))
                c.drawText("${DAYS[day]} ${now.get(Calendar.DAY_OF_MONTH)}".uppercase(), pad, y - w * 0.08f, text(p.ink, w * 0.06f, tf = font(ctx)))
                cards(c, w, p, items, y + w * 0.1f, h * 0.86f, "outline", 3)
            }
            "minimo" -> {
                // Quase nada: um ponto de destaque e a última informação em texto pequeno.
                c.drawCircle(w / 2f, h * 0.45f, w * 0.03f, Matrix.paint(p.accent))
                items.lastOrNull()?.let {
                    val t = text(p.muted, w * 0.038f)
                    val layout = StaticLayout.Builder.obtain(it.text, 0, it.text.length, t, (w - pad * 4).toInt())
                        .setAlignment(Layout.Alignment.ALIGN_CENTER).setMaxLines(4).build()
                    c.save(); c.translate(pad * 2, h * 0.62f); layout.draw(c); c.restore()
                }
            }
            "papel" -> {
                Matrix.texture(c, w, h, w / 20f, Matrix.paint(p.faint))
                c.drawText("${now.get(Calendar.DAY_OF_MONTH)} ${MONTHS[now.get(Calendar.MONTH)]}".uppercase(), pad, h * 0.44f, text(p.ink, w * 0.07f, tf = font(ctx)))
                c.drawLine(pad, h * 0.46f, w - pad, h * 0.46f, stroke(p.ink, line))
                cards(c, w, p, items, h * 0.49f, h * 0.86f, "outline", 3)
            }
            "foto" -> {
                // Fotografia escolhida pela pessoa, escurecida, com cartões translúcidos por cima.
                val src = look.photo?.let { try { Wallpaper.decodeFor(ctx, Uri.parse(it), max(w, h)) } catch (e: Exception) { null } }
                if (src != null) {
                    val scale = max(w.toFloat() / src.width, h.toFloat() / src.height)
                    val dw = src.width * scale; val dh = src.height * scale
                    c.drawBitmap(src, null, RectF((w - dw) / 2, (h - dh) / 2, (w + dw) / 2, (h + dh) / 2), Paint(Paint.FILTER_BITMAP_FLAG))
                    c.drawColor(if (look.dark) Color.argb(110, 0, 0, 0) else Color.argb(70, 255, 255, 255))
                    src.recycle()
                } else Matrix.texture(c, w, h, w / 26f, Matrix.paint(p.faint))
                cards(c, w, p, items, h * 0.52f, h * 0.86f, "glass", 3)
            }
            else -> {
                // Semana em pontos a meio do ecrã: o dia de hoje na cor de destaque.
                Matrix.texture(c, w, h, w / 26f, Matrix.paint(p.faint))
                val weekY = h * 0.47f
                val step = (w - pad * 2) / 7f
                for (i in 0 until 7) {
                    val cx = pad + step * i + step / 2
                    c.drawCircle(cx, weekY, step * 0.16f, Matrix.paint(if (i == day) p.accent else if (i < day) p.ink else p.muted))
                }
                cards(c, w, p, items, weekY + step * 0.6f, h * 0.84f, "fill", 3)
            }
        }
        if (look.style != "minimo") signature(ctx, c, w, h, p)
        return bmp
    }

    fun apply(ctx: Context, look: Look, items: List<Item>, accentDay: Int): Boolean = try {
        val bmp = render(ctx, look, items, accentDay)
        WallpaperManager.getInstance(ctx).setBitmap(bmp, null, true, WallpaperManager.FLAG_LOCK)
        bmp.recycle()
        true
    } catch (e: Exception) { false }

    /** Compatibilidade com a chamada antiga. */
    fun apply(ctx: Context, dark: Boolean, items: List<Item>, accentDay: Int): Boolean =
        apply(ctx, Look("semana", dark, Color.rgb(229, 50, 45), null), items, accentDay)

    /** Pré-visualização pequena para o ecrã de temas: grava em cache e devolve o endereço do ficheiro. */
    fun preview(ctx: Context, look: Look, items: List<Item>, accentDay: Int): String? = try {
        val dm = ctx.resources.displayMetrics
        val ratio = maxOf(dm.heightPixels, 1280).toFloat() / maxOf(dm.widthPixels, 720)
        val w = 360
        val h = (w * ratio).toInt()
        val bmp = render(ctx, look, items, accentDay, Pair(w, h))
        val dir = File(ctx.cacheDir, "lock-previews").apply { mkdirs() }
        dir.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - 3600000 }?.forEach { it.delete() }
        val f = File(dir, "${look.style}-${if (look.dark) "e" else "c"}-${Integer.toHexString(look.accent)}-${System.currentTimeMillis()}.png")
        FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.PNG, 90, it) }
        bmp.recycle()
        Uri.fromFile(f).toString()
    } catch (e: Exception) { null }
}
