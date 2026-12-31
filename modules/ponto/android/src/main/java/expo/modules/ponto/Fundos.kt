package expo.modules.ponto

import android.app.WallpaperManager
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Point
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.Random
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * Fundos do FDAIE: pinta o plano calculado em JavaScript (packages/core/fundos/plano.ts) ao tamanho real do ecrã
 * e aplica-o ao Android com resultado detalhado (início, bloqueio, motivo). Também aplica fotografias com o mesmo
 * cuidado. Correcções em relação ao código antigo:
 * - tamanho real do ecrã (com as barras do sistema), não o da janela da app;
 * - o NOTHING, como ecrã inicial, diz ao Android o tamanho desejado do fundo; sem isso o Android 10 (EMUI) e
 *   algumas One UI usam um quadrado do lado maior e o fundo aparece ampliado e cortado;
 * - início e bloqueio são pedidos em separado: se o bloqueio recusar (Huawei com Desbloqueio com revista,
 *   Samsung com bloqueio dinâmico), o início fica aplicado e a app sabe dizer o que aconteceu;
 * - o id devolvido por setBitmap (0 quer dizer que falhou) é verificado.
 */
object Fundos {

    // ---------------------------------------------------------------- tamanho

    /** Tamanho real do ecrã em píxeis, na vertical. */
    fun realSize(ctx: Context): Pair<Int, Int> {
        var w = 0; var h = 0
        try {
            val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            if (Build.VERSION.SDK_INT >= 30) {
                val b = wm.maximumWindowMetrics.bounds
                w = b.width(); h = b.height()
            } else {
                val p = Point()
                @Suppress("DEPRECATION")
                wm.defaultDisplay.getRealSize(p)
                w = p.x; h = p.y
            }
        } catch (e: Throwable) {}
        if (w <= 0 || h <= 0) { val dm = ctx.resources.displayMetrics; w = dm.widthPixels; h = dm.heightPixels }
        return Pair(min(w, h), max(w, h))
    }

    /** Tamanho do bitmap: o real, dentro do limite de memória (1600 x 3600), sem deformar. */
    fun bitmapSize(ctx: Context): Pair<Int, Int> {
        val (w, h) = realSize(ctx)
        val f = ThemePalette.fitScale(w, h, 1600, 3600)
        return Pair(max(360, (w * f).toInt()), max(640, (h * f).toInt()))
    }

    // ---------------------------------------------------------------- pintar

    private fun color(hex: String?, a: Double = 1.0): Int {
        val c = try { Color.parseColor(hex ?: "#000000") } catch (e: Throwable) { Color.BLACK }
        return Color.argb((a.coerceIn(0.0, 1.0) * 255).toInt(), Color.red(c), Color.green(c), Color.blue(c))
    }

    private fun stops(arr: JSONArray): Pair<IntArray, FloatArray> {
        val cs = IntArray(arr.length()); val ps = FloatArray(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.getJSONObject(i)
            cs[i] = color(s.optString("cor"), s.optDouble("a", 1.0)); ps[i] = s.optDouble("pos", 0.0).toFloat()
        }
        return Pair(cs, ps)
    }

    /** Ladrilho de grão: ruído cinzento com semente, repetido pela imagem. */
    private fun grain(seed: Int, alpha: Double): Paint {
        val size = 192
        val px = IntArray(size * size)
        val r = Random(seed.toLong())
        for (i in px.indices) {
            val v = r.nextInt(256)
            px[i] = Color.argb((r.nextInt(256) * alpha).toInt().coerceIn(0, 255), v, v, v)
        }
        val tile = Bitmap.createBitmap(px, size, size, Bitmap.Config.ARGB_8888)
        return Paint().apply { shader = BitmapShader(tile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT) }
    }

    /** Pinta um plano JSON num bitmap de w x h píxeis. */
    fun render(json: String, w: Int, h: Int): Bitmap {
        val p = JSONObject(json)
        val pw = p.optDouble("w", 1000.0).toFloat(); val ph = p.optDouble("h", 2167.0).toFloat()
        val sx = w / pw; val sy = h / ph
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(color(p.optString("fundo", "#000000")))
        val full = RectF(0f, 0f, w.toFloat(), h.toFloat())
        val grads = p.optJSONArray("gradientes") ?: JSONArray()
        for (i in 0 until grads.length()) {
            val g = grads.getJSONObject(i)
            val (cs, ps) = stops(g.optJSONArray("paragens") ?: JSONArray())
            if (cs.size < 2) continue
            val shader = if (g.optString("k") == "radial")
                RadialGradient(g.optDouble("cx").toFloat() * sx, g.optDouble("cy").toFloat() * sy, max(1f, g.optDouble("r").toFloat() * sx), cs, ps, Shader.TileMode.CLAMP)
            else
                LinearGradient(g.optDouble("x0").toFloat() * sx, g.optDouble("y0").toFloat() * sy, g.optDouble("x1").toFloat() * sx, g.optDouble("y1").toFloat() * sy, cs, ps, Shader.TileMode.CLAMP)
            c.drawRect(full, Paint(Paint.ANTI_ALIAS_FLAG).apply { this.shader = shader })
        }
        val formas = p.optJSONArray("formas") ?: JSONArray()
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        for (i in 0 until formas.length()) {
            val f = formas.getJSONObject(i)
            paint.reset(); paint.isAntiAlias = true
            when (f.optString("k")) {
                "c" -> { paint.color = color(f.optString("cor"), f.optDouble("a", 1.0)); c.drawCircle(f.optDouble("x").toFloat() * sx, f.optDouble("y").toFloat() * sy, f.optDouble("r").toFloat() * sx, paint) }
                "r" -> {
                    paint.color = color(f.optString("cor"), f.optDouble("a", 1.0))
                    val x = f.optDouble("x").toFloat() * sx; val y = f.optDouble("y").toFloat() * sy
                    val rw = max(1f, f.optDouble("w").toFloat() * sx); val rh = max(1f, f.optDouble("h").toFloat() * sy)
                    val rr = f.optDouble("raio").toFloat() * sx
                    c.drawRoundRect(RectF(x, y, x + rw, y + rh), rr, rr, paint)
                }
                "anel" -> {
                    paint.style = Paint.Style.STROKE; paint.strokeWidth = f.optDouble("espessura").toFloat() * sx
                    paint.color = color(f.optString("cor"), f.optDouble("a", 1.0))
                    c.drawCircle(f.optDouble("x").toFloat() * sx, f.optDouble("y").toFloat() * sy, f.optDouble("r").toFloat() * sx, paint)
                }
                "linha" -> {
                    paint.style = Paint.Style.STROKE; paint.strokeWidth = max(1f, f.optDouble("espessura", 1.0).toFloat() * sx)
                    paint.color = color(f.optString("cor"), f.optDouble("a", 1.0))
                    c.drawLine(f.optDouble("x0").toFloat() * sx, f.optDouble("y0").toFloat() * sy, f.optDouble("x1").toFloat() * sx, f.optDouble("y1").toFloat() * sy, paint)
                }
                "arco" -> {
                    paint.style = Paint.Style.STROKE; paint.strokeWidth = max(1f, f.optDouble("espessura", 1.0).toFloat() * sx)
                    paint.color = color(f.optString("cor"), f.optDouble("a", 1.0))
                    val dash = f.optDouble("tracejado", 0.0).toFloat() * sx
                    if (dash > 0f) paint.pathEffect = DashPathEffect(floatArrayOf(dash, dash), 0f)
                    val x = f.optDouble("x").toFloat() * sx; val y = f.optDouble("y").toFloat() * sy; val r = f.optDouble("r").toFloat() * sx
                    val de = f.optDouble("de", 0.0).toFloat(); val ate = f.optDouble("ate", 360.0).toFloat()
                    if (ate - de >= 360f) c.drawCircle(x, y, r, paint)
                    else c.drawArc(RectF(x - r, y - r, x + r, y + r), de, ate - de, false, paint)
                }
                "poli" -> {
                    val pts = f.optJSONArray("pts") ?: JSONArray()
                    if (pts.length() >= 6) {
                        paint.color = color(f.optString("cor"), f.optDouble("a", 1.0))
                        val path = Path()
                        path.moveTo(pts.optDouble(0).toFloat() * sx, pts.optDouble(1).toFloat() * sy)
                        var k = 2
                        while (k + 1 < pts.length()) { path.lineTo(pts.optDouble(k).toFloat() * sx, pts.optDouble(k + 1).toFloat() * sy); k += 2 }
                        path.close()
                        c.drawPath(path, paint)
                    }
                }
                "matriz" -> {
                    paint.color = color(f.optString("cor"), f.optDouble("a", 1.0))
                    val x0 = f.optDouble("x").toFloat() * sx; val y0 = f.optDouble("y").toFloat() * sy
                    val passo = f.optDouble("passo").toFloat() * sx; val raio = max(0.5f, f.optDouble("raio").toFloat() * sx)
                    val cols = f.optInt("cols", 0).coerceIn(0, 64); val rows = f.optInt("rows", 0).coerceIn(0, 64)
                    for (ry in 0 until rows) for (cx in 0 until cols) c.drawCircle(x0 + cx * passo, y0 + ry * passo, raio, paint)
                }
                "grelha" -> {
                    val passo = max(2f, f.optDouble("passo").toFloat() * sx)
                    val raio = f.optDouble("raio").toFloat() * sx
                    val y0 = f.optDouble("y0").toFloat() * sy; val y1 = f.optDouble("y1").toFloat() * sy
                    val a0 = f.optDouble("aTopo", 1.0); val a1 = f.optDouble("aFundo", 1.0)
                    val cols = ceil(w / passo).toInt(); val rows = ceil((y1 - y0) / passo).toInt()
                    for (ry in 0 until rows) {
                        val cy = y0 + passo / 2 + ry * passo
                        val t = if (y1 > y0) ((cy - y0) / (y1 - y0)).toDouble().coerceIn(0.0, 1.0) else 0.0
                        paint.color = color(f.optString("cor"), a0 + (a1 - a0) * t)
                        for (cx in 0 until cols) c.drawCircle(passo / 2 + cx * passo, cy, raio, paint)
                    }
                }
            }
        }
        val g = p.optJSONObject("grao")
        if (g != null && g.optDouble("alfa", 0.0) > 0.0) c.drawRect(full, grain(g.optInt("semente", 1), g.optDouble("alfa", 0.05).coerceIn(0.0, 0.5)))
        return bmp
    }

    private fun writePng(bmp: Bitmap, file: File): String {
        file.parentFile?.mkdirs()
        FileOutputStream(file).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return Uri.fromFile(file).toString()
    }

    /** Miniatura do plano com esta largura, guardada na cache. Devolve o endereço file://. */
    fun preview(ctx: Context, json: String, width: Int): String {
        val (rw, rh) = realSize(ctx)
        val w = width.coerceIn(48, 720)
        val h = (w * rh.toFloat() / rw).toInt()
        val bmp = render(json, w, h)
        return try { writePng(bmp, File(ctx.cacheDir, "fundos/pre-${(json.hashCode().toLong() and 0xffffffffL)}-$w.png")) } finally { bmp.recycle() }
    }

    // ---------------------------------------------------------------- aplicar

    private fun canHint(ctx: Context) = ctx.checkSelfPermission("android.permission.SET_WALLPAPER_HINTS") == PackageManager.PERMISSION_GRANTED

    /** O NOTHING é o ecrã inicial: diz ao Android que o fundo tem o tamanho do ecrã (sem rolar nem ampliar). */
    private fun suggest(ctx: Context, wm: WallpaperManager, w: Int, h: Int) {
        if (!canHint(ctx)) return
        try { if (wm.desiredMinimumWidth != w || wm.desiredMinimumHeight != h) wm.suggestDesiredDimensions(w, h) } catch (e: Throwable) {}
    }

    private fun result(ok: Boolean, home: Boolean?, lock: Boolean?, reason: String?): Map<String, Any?> = mapOf(
        "ok" to ok, "home" to home, "lock" to lock, "reason" to reason,
        "manufacturer" to Build.MANUFACTURER, "sdk" to Build.VERSION.SDK_INT
    )

    /** Aplica um bitmap ao início, ao bloqueio ou aos dois, cada um em separado. */
    fun setOnSystem(ctx: Context, bmp: Bitmap, target: String): Map<String, Any?> {
        val wm = try { WallpaperManager.getInstance(ctx) } catch (e: Throwable) { return result(false, null, null, "nao-suportado") }
        try { if (!wm.isWallpaperSupported) return result(false, null, null, "nao-suportado") } catch (e: Throwable) {}
        try { if (Build.VERSION.SDK_INT >= 24 && !wm.isSetWallpaperAllowed) return result(false, null, null, "bloqueado") } catch (e: Throwable) {}
        suggest(ctx, wm, bmp.width, bmp.height)
        var reason: String? = null
        fun put(flag: Int): Boolean = try {
            wm.setBitmap(bmp, null, true, flag) > 0
        } catch (e: SecurityException) { reason = "permissao"; false } catch (e: OutOfMemoryError) { reason = "memoria"; false } catch (e: Throwable) { false }
        // O início primeiro: se o bloqueio partilhava o fundo, o Android guarda o anterior no bloqueio e a seguir trocamo-lo.
        val home = if (target == "home" || target == "both") put(WallpaperManager.FLAG_SYSTEM) else null
        val lock = if (target == "lock" || target == "both") put(WallpaperManager.FLAG_LOCK) else null
        val ok = (home ?: false) || (lock ?: false)
        return result(ok, home, lock, if (ok) null else reason ?: "falha")
    }

    /** Pinta o plano ao tamanho real, guarda uma cópia (para o ecrã inicial a desenhar) e aplica-o. */
    fun apply(ctx: Context, json: String, target: String): Map<String, Any?> {
        var bmp: Bitmap? = null
        return try {
            val (w, h) = bitmapSize(ctx)
            bmp = render(json, w, h)
            val local = try { writePng(bmp, File(ctx.filesDir, "fundos/actual.png")) } catch (e: Throwable) { null }
            setOnSystem(ctx, bmp, target) + mapOf("uri" to local, "width" to w, "height" to h)
        } catch (e: OutOfMemoryError) {
            result(false, null, null, "memoria")
        } catch (e: Throwable) {
            result(false, null, null, "falha")
        } finally {
            try { bmp?.recycle() } catch (e: Throwable) {}
        }
    }

    /** Só pinta e guarda (fundo desenhado pelo NOTHING, sem mexer no Android). */
    fun save(ctx: Context, json: String): String? {
        var bmp: Bitmap? = null
        return try {
            val (w, h) = bitmapSize(ctx)
            bmp = render(json, w, h)
            writePng(bmp, File(ctx.filesDir, "fundos/local-${(json.hashCode().toLong() and 0xffffffffL)}.png"))
        } catch (e: Throwable) { null } finally { try { bmp?.recycle() } catch (e: Throwable) {} }
    }

    /**
     * Fotografia: descodifica reduzida, recorta ao centro com a proporção real do ecrã, escurece e desfoca
     * conforme pedido e aplica com o mesmo cuidado. Guarda a imagem final para o ecrã inicial.
     */
    fun applyImage(ctx: Context, uri: Uri, target: String, dim: Double, blur: Boolean): Map<String, Any?> {
        var out: Bitmap? = null
        return try {
            val (sw, sh) = bitmapSize(ctx)
            val src = Wallpaper.decodeFor(ctx, uri, max(sw, sh)) ?: return result(false, null, null, "imagem")
            val ratio = sw.toFloat() / sh
            val srcRatio = src.width.toFloat() / src.height
            val crop = if (srcRatio > ratio) {
                val cw = (src.height * ratio).toInt(); Rect((src.width - cw) / 2, 0, (src.width + cw) / 2, src.height)
            } else {
                val ch = (src.width / ratio).toInt(); Rect(0, (src.height - ch) / 2, src.width, (src.height + ch) / 2)
            }
            var b = Bitmap.createBitmap(sw, sh, Bitmap.Config.ARGB_8888)
            Canvas(b).drawBitmap(src, crop, Rect(0, 0, sw, sh), Paint(Paint.FILTER_BITMAP_FLAG))
            src.recycle()
            if (blur) {
                // Desfocagem em duas passagens (reduzir e ampliar com filtro), sem bibliotecas.
                val small = Bitmap.createScaledBitmap(b, max(1, sw / 24), max(1, sh / 24), true)
                b.recycle()
                val mid = Bitmap.createScaledBitmap(small, max(1, sw / 6), max(1, sh / 6), true)
                small.recycle()
                b = Bitmap.createScaledBitmap(mid, sw, sh, true)
                mid.recycle()
            }
            if (dim > 0.01) Canvas(b).drawColor(Color.argb((dim.coerceIn(0.0, 0.8) * 255).toInt(), 0, 0, 0))
            out = b
            val local = try { writePng(b, File(ctx.filesDir, "fundos/foto.png")) } catch (e: Throwable) { null }
            setOnSystem(ctx, b, target) + mapOf("uri" to local, "width" to sw, "height" to sh)
        } catch (e: OutOfMemoryError) {
            result(false, null, null, "memoria")
        } catch (e: Throwable) {
            result(false, null, null, "falha")
        } finally {
            try { out?.recycle() } catch (e: Throwable) {}
        }
    }

    /** O que o telefone deixa fazer, para a interface explicar antes de tentar. */
    fun info(ctx: Context): Map<String, Any?> {
        val (w, h) = realSize(ctx)
        val wm = try { WallpaperManager.getInstance(ctx) } catch (e: Throwable) { null }
        return mapOf(
            "width" to w, "height" to h,
            "supported" to (try { wm?.isWallpaperSupported } catch (e: Throwable) { null } ?: false),
            "allowed" to (try { if (Build.VERSION.SDK_INT >= 24) wm?.isSetWallpaperAllowed else true } catch (e: Throwable) { null } ?: false),
            "live" to (try { wm?.wallpaperInfo != null } catch (e: Throwable) { false }),
            "desiredWidth" to (try { wm?.desiredMinimumWidth } catch (e: Throwable) { null }),
            "desiredHeight" to (try { wm?.desiredMinimumHeight } catch (e: Throwable) { null }),
            "hints" to canHint(ctx),
            "manufacturer" to Build.MANUFACTURER, "sdk" to Build.VERSION.SDK_INT
        )
    }

    /** Dimensões de uma imagem (para avisar de fotografias muito pequenas). */
    fun imageSize(ctx: Context, uri: Uri): Map<String, Int>? = try {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, o) }
        if (o.outWidth > 0) mapOf("width" to o.outWidth, "height" to o.outHeight) else null
    } catch (e: Throwable) { null }
}
