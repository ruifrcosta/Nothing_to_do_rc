package expo.modules.ponto

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Fundo inteligente: analisa a imagem no próprio telefone (cores, luminosidade, zonas ocupadas)
 * e aplica-a como fundo do Android. Nada sai do aparelho.
 */
object Wallpaper {

    /** Para o bloqueio com fotografia. */
    fun decodeFor(ctx: Context, uri: Uri, maxSide: Int): Bitmap? = decode(ctx, uri, maxSide)

    /**
     * Descodifica reduzida: o lado maior fica perto de maxSide e o total nunca passa de maxSide x maxSide
     * píxeis (uma fotografia de 200 MP não chega inteira à memória). Falta de memória devolve null.
     */
    private fun decode(ctx: Context, uri: Uri, maxSide: Int): Bitmap? = try {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        if (opts.outWidth <= 0 || opts.outHeight <= 0) null else {
            var sample = ThemePalette.sampleSize(opts.outWidth, opts.outHeight, maxSide)
            val limit = maxSide.toLong() * maxSide
            while ((opts.outWidth.toLong() / sample) * (opts.outHeight.toLong() / sample) > limit) sample *= 2
            val o2 = BitmapFactory.Options().apply { inSampleSize = sample }
            ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, o2) }
        }
    } catch (e: Throwable) {
        null
    }

    private fun lum(c: Int): Double = (0.2126 * Color.red(c) + 0.7152 * Color.green(c) + 0.0722 * Color.blue(c)) / 255.0
    private fun hex(c: Int) = String.format("#%02X%02X%02X", Color.red(c), Color.green(c), Color.blue(c))

    /** Cores dominantes (histograma quantizado), luminosidade e ocupação de cinco faixas horizontais. */
    fun analyze(ctx: Context, uri: Uri): Map<String, Any?> = try { analyzeOrFail(ctx, uri) } catch (e: Throwable) { mapOf("ok" to false) }

    private fun analyzeOrFail(ctx: Context, uri: Uri): Map<String, Any?> {
        val src = decode(ctx, uri, 256) ?: return mapOf("ok" to false)
        val w = 48
        val h = max(1, (src.height * w) / max(1, src.width))
        val b = Bitmap.createScaledBitmap(src, w, h, true)
        if (b != src) src.recycle()
        val px = IntArray(w * h)
        b.getPixels(px, 0, w, 0, 0, w, h)
        b.recycle()

        val buckets = HashMap<Int, IntArray>() // chave: cor quantizada; valor: [contagem, r, g, b]
        var total = 0.0; var warm = 0
        for (c in px) {
            val key = ((Color.red(c) shr 4) shl 8) or ((Color.green(c) shr 4) shl 4) or (Color.blue(c) shr 4)
            val e = buckets.getOrPut(key) { IntArray(4) }
            e[0]++; e[1] += Color.red(c); e[2] += Color.green(c); e[3] += Color.blue(c)
            total += lum(c)
            if (Color.red(c) > Color.blue(c) + 12) warm++
        }
        val sorted = buckets.values.sortedByDescending { it[0] }
        fun avg(e: IntArray) = Color.rgb(e[1] / e[0], e[2] / e[0], e[3] / e[0])
        val dominant = avg(sorted[0])
        // Segunda cor: a mais frequente que seja visivelmente diferente da dominante.
        val second = sorted.drop(1).map { avg(it) }.firstOrNull {
            abs(Color.red(it) - Color.red(dominant)) + abs(Color.green(it) - Color.green(dominant)) + abs(Color.blue(it) - Color.blue(dominant)) > 90
        } ?: dominant
        // Faixa vívida: a cor mais saturada com presença mínima, útil para destaque.
        val vivid = sorted.take(24).filter { it[0] > px.size / 200 }.map { avg(it) }.maxByOrNull {
            val mx = max(Color.red(it), max(Color.green(it), Color.blue(it))); val mn = min(Color.red(it), min(Color.green(it), Color.blue(it)))
            if (mx == 0) 0.0 else (mx - mn).toDouble() / mx
        } ?: dominant

        val bands = 5
        val bandInfo = (0 until bands).map { i ->
            val y0 = i * h / bands; val y1 = max(y0 + 1, (i + 1) * h / bands)
            var l = 0.0; var edge = 0.0; var n = 0
            for (y in y0 until y1) for (x in 0 until w) {
                val c = px[y * w + x]
                val lc = lum(c)
                l += lc; n++
                if (x + 1 < w) edge += abs(lc - lum(px[y * w + x + 1]))
                if (y + 1 < h) edge += abs(lc - lum(px[(y + 1) * w + x]))
            }
            mapOf("lum" to l / max(1, n), "busy" to min(1.0, (edge / max(1, n)) * 6))
        }
        return mapOf(
            "ok" to true,
            "dominant" to hex(dominant), "secondary" to hex(second), "vivid" to hex(vivid),
            "luminance" to total / px.size, "warm" to (warm > px.size / 2),
            "bands" to bandInfo
        )
    }

    /** Aplica a imagem como fundo do Android (início, bloqueio ou ambos), ajustada ao ecrã. */
    fun apply(ctx: Context, uri: Uri, target: String, dim: Double, blur: Boolean): Boolean = try {
        val dm = ctx.resources.displayMetrics
        val sw = max(dm.widthPixels, 720); val sh = max(dm.heightPixels, 1280)
        val src = decode(ctx, uri, max(sw, sh)) ?: throw Exception("imagem")
        // Recorte ao centro com a proporção do ecrã.
        val ratio = sw.toFloat() / sh
        val srcRatio = src.width.toFloat() / src.height
        val crop = if (srcRatio > ratio) {
            val cw = (src.height * ratio).toInt(); Rect((src.width - cw) / 2, 0, (src.width + cw) / 2, src.height)
        } else {
            val ch = (src.width / ratio).toInt(); Rect(0, (src.height - ch) / 2, src.width, (src.height + ch) / 2)
        }
        var out = Bitmap.createBitmap(sw, sh, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        c.drawBitmap(src, crop, Rect(0, 0, sw, sh), Paint(Paint.FILTER_BITMAP_FLAG))
        src.recycle()
        if (blur) {
            // Desfocagem leve: reduzir e voltar a ampliar, sem bibliotecas.
            val small = Bitmap.createScaledBitmap(out, sw / 16, sh / 16, true)
            out.recycle()
            out = Bitmap.createScaledBitmap(small, sw, sh, true)
            small.recycle()
        }
        if (dim > 0.01) Canvas(out).drawColor(Color.argb((dim.coerceIn(0.0, 0.8) * 255).toInt(), 0, 0, 0))
        val wm = WallpaperManager.getInstance(ctx)
        val flags = when (target) { "lock" -> WallpaperManager.FLAG_LOCK; "home" -> WallpaperManager.FLAG_SYSTEM; else -> WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK }
        try { wm.setBitmap(out, null, true, flags) } finally { out.recycle() }
        true
    } catch (e: Throwable) { false }

    /** Cores que o próprio Android extraiu do fundo actual (Android 8.1 ou superior). */
    fun systemColors(ctx: Context): Map<String, Any?>? {
        if (Build.VERSION.SDK_INT < 27) return null
        return try {
            val wc = WallpaperManager.getInstance(ctx).getWallpaperColors(WallpaperManager.FLAG_SYSTEM) ?: return null
            val p = wc.primaryColor.toArgb()
            val dark = if (Build.VERSION.SDK_INT >= 31) (wc.colorHints and android.app.WallpaperColors.HINT_SUPPORTS_DARK_TEXT) != 0 else lum(p) > 0.6
            mapOf(
                "dominant" to hex(p),
                "secondary" to hex(wc.secondaryColor?.toArgb() ?: p),
                "vivid" to hex(wc.tertiaryColor?.toArgb() ?: wc.secondaryColor?.toArgb() ?: p),
                "luminance" to lum(p), "darkText" to dark
            )
        } catch (e: Exception) { null }
    }
}
