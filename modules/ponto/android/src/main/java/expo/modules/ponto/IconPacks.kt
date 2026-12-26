package expo.modules.ponto

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.util.DisplayMetrics
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream

/**
 * Ícones temáticos do NOTHING para as apps instaladas e pacotes de ícones de terceiros (formato ADW e Nova).
 *
 * Monocromático: usa a camada monocromática do ícone adaptável (Android 13 ou superior). Sem ela, gera uma
 * silhueta de uma só cor a partir da camada da frente (ou do ícone inteiro), por alfa e luminância, com limpeza
 * das arestas e centrada. O PNG sai branco com transparência; o JavaScript pinta-o com a cor do tema.
 *
 * Pacotes de ícones: lê res/xml/appfilter.xml (ou assets/appfilter.xml) do pacote e devolve o desenho do pacote.
 *
 * Tudo corre na fila de fundo das funções assíncronas do Expo, nunca na linha principal. Os PNG ficam em
 * cache/icones/tema, com o pacote, a versão da app e o estilo no nome, por isso "Limpar ícones" também os apaga.
 */
object IconPacks {
    /** Tamanho de trabalho e de saída, em píxeis. */
    private const val WORK = 288
    private const val OUT = 192
    /** Fracção da tela ocupada pelo desenho depois de centrado. */
    private const val FIT = 0.70f
    /** Muda quando o algoritmo da silhueta muda, para não reaproveitar ficheiros antigos. */
    private const val ALGO = "m4"

    private val THEME_ACTIONS = listOf(
        "org.adw.launcher.THEMES", "com.novalauncher.THEME", "com.teslacoilsw.launcher.THEME",
        "com.anddoes.launcher.THEME", "com.gau.go.launcherex.theme"
    )

    private class PackData(val version: String, val byComponent: Map<String, String>, val byPackage: Map<String, String>)

    private val packs = HashMap<String, PackData>()

    /** Chamado quando uma app é instalada, removida ou actualizada. */
    fun forget() { synchronized(packs) { packs.clear() } }

    private fun dir(ctx: Context) = File(ctx.cacheDir, "icones/tema").apply { mkdirs() }

    fun clear(ctx: Context): Boolean {
        forget()
        return File(ctx.cacheDir, "icones/tema").deleteRecursively()
    }

    @Suppress("DEPRECATION")
    private fun query(pm: PackageManager, i: Intent): List<ResolveInfo> = try {
        if (Build.VERSION.SDK_INT >= 33) pm.queryIntentActivities(i, PackageManager.ResolveInfoFlags.of(0L))
        else pm.queryIntentActivities(i, 0)
    } catch (e: Exception) { emptyList() }

    @Suppress("DEPRECATION")
    private fun version(pm: PackageManager, pkg: String): String = try {
        val pi = if (Build.VERSION.SDK_INT >= 33) pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0L)) else pm.getPackageInfo(pkg, 0)
        val code = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
        "$code.${pi.lastUpdateTime}"
    } catch (e: Exception) { "0" }

    private fun safe(s: String) = s.replace(Regex("[^A-Za-z0-9._-]"), "_")

    /** Pacotes de ícones instalados: apps que respondem às intenções de tema do ADW, Nova e semelhantes. */
    fun listPacks(ctx: Context): List<Map<String, Any?>> {
        val pm = ctx.packageManager
        val seen = LinkedHashMap<String, String>()
        for (a in THEME_ACTIONS) {
            for (ri in query(pm, Intent(a))) {
                val p = ri.activityInfo?.packageName ?: continue
                if (p == ctx.packageName || seen.containsKey(p)) continue
                val label = try { ri.activityInfo.applicationInfo.loadLabel(pm).toString() } catch (e: Exception) { p }
                seen[p] = label
            }
        }
        // Alguns pacotes só declaram a categoria, sem acção própria.
        for (ri in query(pm, Intent(Intent.ACTION_MAIN).addCategory("com.anddoes.launcher.THEME"))) {
            val p = ri.activityInfo?.packageName ?: continue
            if (p != ctx.packageName && !seen.containsKey(p)) seen[p] = try { ri.activityInfo.applicationInfo.loadLabel(pm).toString() } catch (e: Exception) { p }
        }
        return seen.map { mapOf("package" to it.key, "label" to it.value) }.sortedBy { (it["label"] as String).lowercase() }
    }

    // ---- pacotes de ícones

    private fun packData(ctx: Context, pack: String): PackData? {
        val pm = ctx.packageManager
        val ver = version(pm, pack)
        if (ver == "0") return null
        synchronized(packs) { packs[pack]?.let { if (it.version == ver) return it } }
        val res = try { pm.getResourcesForApplication(pack) } catch (e: Exception) { return null }
        val byComponent = HashMap<String, String>()
        val byPackage = HashMap<String, String>()
        var stream: InputStream? = null
        var xml: android.content.res.XmlResourceParser? = null
        try {
            val parser: XmlPullParser
            val id = res.getIdentifier("appfilter", "xml", pack)
            if (id != 0) {
                val x = res.getXml(id)
                xml = x
                parser = x
            } else {
                stream = try { res.assets.open("appfilter.xml") } catch (e: Exception) { null }
                if (stream == null) return null
                parser = XmlPullParserFactory.newInstance().newPullParser()
                parser.setInput(stream, "UTF-8")
            }
            var ev = parser.eventType
            while (ev != XmlPullParser.END_DOCUMENT) {
                if (ev == XmlPullParser.START_TAG && parser.name == "item") {
                    val comp = parser.getAttributeValue(null, "component")
                    val draw = parser.getAttributeValue(null, "drawable")
                    if (comp != null && !draw.isNullOrBlank()) {
                        val inner = comp.substringAfter("ComponentInfo{", "").substringBeforeLast("}").trim()
                        if (inner.isNotEmpty()) {
                            val pkg = inner.substringBefore("/")
                            var act = if (inner.contains("/")) inner.substringAfter("/") else ""
                            if (act.startsWith(".")) act = pkg + act
                            if (act.isNotEmpty()) byComponent.putIfAbsent("$pkg/$act", draw)
                            byPackage.putIfAbsent(pkg, draw)
                        }
                    }
                }
                ev = parser.next()
            }
        } catch (e: Exception) {
            // Um appfilter mal formado: fica o que foi lido até ao erro.
        } finally {
            try { xml?.close() } catch (e: Exception) {}
            try { stream?.close() } catch (e: Exception) {}
        }
        if (byComponent.isEmpty() && byPackage.isEmpty()) return null
        val data = PackData(ver, byComponent, byPackage)
        synchronized(packs) { packs[pack] = data }
        return data
    }

    private fun packDrawable(ctx: Context, pack: String, pkg: String, act: String): Drawable? {
        val data = packData(ctx, pack) ?: return null
        val name = data.byComponent["$pkg/$act"] ?: data.byPackage[pkg] ?: return null
        val res: Resources = try { ctx.packageManager.getResourcesForApplication(pack) } catch (e: Exception) { return null }
        var id = res.getIdentifier(name, "drawable", pack)
        if (id == 0) id = res.getIdentifier(name, "mipmap", pack)
        if (id == 0) return null
        return try { res.getDrawableForDensity(id, DisplayMetrics.DENSITY_XXXHIGH, null) } catch (e: Exception) {
            try { res.getDrawable(id, null) } catch (e2: Exception) { null }
        }
    }

    // ---- desenho

    private fun appIcon(pm: PackageManager, pkg: String, act: String): Drawable? {
        if (act.isNotEmpty()) {
            try { return pm.getActivityIcon(ComponentName(pkg, act)) } catch (e: Exception) {}
        }
        return try { pm.getApplicationIcon(pkg) } catch (e: Exception) { null }
    }

    /** Desenha numa tela quadrada. Uma camada de ícone adaptável tem 108 dp, dos quais 72 dp ficam visíveis. */
    private fun render(d: Drawable, size: Int, layer: Boolean): Bitmap {
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val old = Rect(d.bounds)
        if (layer) { val inset = size / 4; d.setBounds(-inset, -inset, size + inset, size + inset) } else d.setBounds(0, 0, size, size)
        d.draw(c)
        d.bounds = old
        return bmp
    }

    private fun smooth(e0: Float, e1: Float, x: Float): Float {
        val t = ((x - e0) / (e1 - e0)).coerceIn(0f, 1f)
        return t * t * (3 - 2 * t)
    }

    /** Alfa de 0 a 1 do desenho só pela transparência (camada monocromática). */
    private fun alphaOnly(src: Bitmap): FloatArray {
        val n = src.width * src.height
        val px = IntArray(n)
        src.getPixels(px, 0, src.width, 0, 0, src.width, src.height)
        return FloatArray(n) { (px[it] ushr 24) / 255f }
    }

    /**
     * Silhueta de uma só cor a partir de um ícone a cores.
     * Sem dois tons claros, usa a forma inteira. Com uma placa de fundo (o desenho enche a tela), fica o desenho de dentro.
     * Sem placa, fica a forma de fora com o desenho de dentro recortado, como nos ícones temáticos do Android.
     */
    private fun silhouette(src: Bitmap): FloatArray? {
        val w = src.width; val h = src.height; val n = w * h
        val px = IntArray(n)
        src.getPixels(px, 0, w, 0, 0, w, h)
        val a = FloatArray(n)
        val lum = FloatArray(n)
        var opaque = 0
        val hist = IntArray(64)
        for (i in 0 until n) {
            val c = px[i]
            a[i] = (c ushr 24) / 255f
            val r = (c shr 16) and 0xFF; val g = (c shr 8) and 0xFF; val b = c and 0xFF
            lum[i] = (0.2126f * r + 0.7152f * g + 0.0722f * b) / 255f
            if (a[i] > 0.5f) { opaque++; hist[(lum[i] * 63).toInt().coerceIn(0, 63)]++ }
        }
        if (opaque < n / 100) return null

        // Limiar de Otsu na luminância das partes opacas.
        var sum = 0.0
        for (i in 0 until 64) sum += i * hist[i].toDouble()
        var sumB = 0.0; var wB = 0; var best = -1.0; var tBin = 32
        for (i in 0 until 64) {
            wB += hist[i]
            if (wB == 0) continue
            val wF = opaque - wB
            if (wF == 0) break
            sumB += i * hist[i].toDouble()
            val mB = sumB / wB; val mF = (sum - sumB) / wF
            val between = wB.toDouble() * wF * (mB - mF) * (mB - mF)
            if (between > best) { best = between; tBin = i }
        }
        val t = (tBin + 0.5f) / 64f
        // Separação e contraste entre os dois tons.
        var nL = 0; var sL = 0.0; var sD = 0.0
        for (i in 0 until n) if (a[i] > 0.5f) { if (lum[i] > t) { nL++; sL += lum[i] } else sD += lum[i] }
        val nD = opaque - nL
        val contrast = if (nL > 0 && nD > 0) (sL / nL - sD / nD) else 0.0

        // Que tom toca na borda da forma (pixel opaco ao lado de um transparente ou da margem).
        var edgeL = 0; var edgeD = 0
        for (y in 0 until h) for (x in 0 until w) {
            val i = y * w + x
            if (a[i] <= 0.5f) continue
            val edge = x == 0 || y == 0 || x == w - 1 || y == h - 1 || a[i - 1] <= 0.5f || a[i + 1] <= 0.5f || a[i - w] <= 0.5f || a[i + w] <= 0.5f
            if (edge) { if (lum[i] > t) edgeL++ else edgeD++ }
        }
        val outerLight = edgeL >= edgeD
        val inner = if (outerLight) nD else nL
        val fill = opaque.toFloat() / n
        val twoTone = contrast > 0.18 && inner > n * 0.015 && inner < opaque * 0.85

        val out = FloatArray(n)
        val k = 0.035f
        for (i in 0 until n) {
            if (a[i] <= 0f) continue
            val light = smooth(t - k, t + k, lum[i])
            val innerness = if (outerLight) 1f - light else light
            out[i] = when {
                !twoTone -> a[i]
                fill > 0.5f -> a[i] * innerness
                else -> a[i] * (1f - innerness)
            }
        }
        // Com placa de fundo, um desenho de dentro muito pequeno não se lê: fica a forma inteira.
        if (twoTone && fill > 0.5f) {
            var cover = 0
            for (v in out) if (v > 0.5f) cover++
            if (cover < n * 0.02) for (i in 0 until n) out[i] = a[i]
        }
        return out
    }

    /** Tira pontos soltos e tapa furos de um píxel. */
    private fun clean(m: FloatArray, w: Int, h: Int) {
        val copy = m.copyOf()
        for (y in 1 until h - 1) for (x in 1 until w - 1) {
            val i = y * w + x
            var on = 0
            for (dy in -1..1) for (dx in -1..1) if ((dx != 0 || dy != 0) && copy[i + dy * w + dx] > 0.5f) on++
            if (copy[i] > 0.5f && on < 2) m[i] = 0f
            else if (copy[i] <= 0.5f && on >= 7) m[i] = maxOf(m[i], 0.85f)
        }
    }

    /** Recorta o desenho, centra-o e devolve um PNG branco com transparência. */
    private fun toGlyph(alpha: FloatArray, w: Int, h: Int): Bitmap? {
        var minX = w; var minY = h; var maxX = -1; var maxY = -1
        for (y in 0 until h) for (x in 0 until w) if (alpha[y * w + x] > 0.12f) {
            if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y
        }
        if (maxX < minX || maxY < minY) return null
        val bw = maxX - minX + 1; val bh = maxY - minY + 1
        if (bw < 3 || bh < 3) return null
        val px = IntArray(w * h) { (((alpha[it].coerceIn(0f, 1f) * 255f).toInt()) shl 24) or 0xFFFFFF }
        val full = Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888)
        val out = Bitmap.createBitmap(OUT, OUT, Bitmap.Config.ARGB_8888)
        val scale = (OUT * FIT) / maxOf(bw, bh)
        val dw = bw * scale; val dh = bh * scale
        val left = (OUT - dw) / 2f; val top = (OUT - dh) / 2f
        Canvas(out).drawBitmap(full, Rect(minX, minY, maxX + 1, maxY + 1), android.graphics.RectF(left, top, left + dw, top + dh), Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
        full.recycle()
        return out
    }

    private fun monoBitmap(icon: Drawable): Bitmap? {
        // 1. Camada monocromática oficial (Android 13 ou superior).
        if (Build.VERSION.SDK_INT >= 33 && icon is AdaptiveIconDrawable) {
            val mono = icon.monochrome
            if (mono != null) {
                val b = render(mono, WORK, true)
                val al = alphaOnly(b)
                b.recycle()
                toGlyph(al, WORK, WORK)?.let { return it }
            }
        }
        // 2. Camada da frente do ícone adaptável, ou o ícone inteiro.
        val (src, layer) = if (Build.VERSION.SDK_INT >= 26 && icon is AdaptiveIconDrawable && icon.foreground != null) icon.foreground to true else icon to false
        val b = render(src, WORK, layer)
        var al = silhouette(b)
        b.recycle()
        if (al == null && layer) {
            // A camada da frente veio vazia: tenta o ícone inteiro.
            val whole = render(icon, WORK, false)
            al = silhouette(whole)
            whole.recycle()
        }
        if (al == null) return null
        clean(al, WORK, WORK)
        return toGlyph(al, WORK, WORK)
    }

    private fun write(file: File, bmp: Bitmap): Boolean {
        val tmp = File(file.parentFile, file.name + ".tmp")
        return try {
            FileOutputStream(tmp).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            tmp.renameTo(file)
        } catch (e: Exception) { tmp.delete(); false } finally { bmp.recycle() }
    }

    private fun monoIcon(ctx: Context, pkg: String, act: String, ver: String): String? {
        val d = dir(ctx)
        val file = File(d, safe("$pkg-$act-$ALGO-$ver.png"))
        if (file.exists()) return Uri.fromFile(file).toString()
        val none = File(d, safe("$pkg-$act-$ALGO-$ver.none"))
        if (none.exists()) return null
        val icon = appIcon(ctx.packageManager, pkg, act) ?: return null
        val bmp = monoBitmap(icon)
        if (bmp == null) { try { none.createNewFile() } catch (e: Exception) {}; return null }
        return if (write(file, bmp)) Uri.fromFile(file).toString() else null
    }

    private fun packIcon(ctx: Context, pack: String, pkg: String, act: String, ver: String): String? {
        val pver = packData(ctx, pack)?.version ?: return null
        val file = File(dir(ctx), safe("$pkg-$act-p-$pack-$pver-$ver.png"))
        if (file.exists()) return Uri.fromFile(file).toString()
        val dr = packDrawable(ctx, pack, pkg, act) ?: return null
        // Um desenho adaptável do pacote sai com a forma do sistema; o JavaScript põe-no no círculo do NOTHING.
        val bmp = render(dr, OUT, false)
        return if (write(file, bmp)) Uri.fromFile(file).toString() else null
    }

    /**
     * Ícones para um lote de apps. Para cada "pacote/actividade" devolve { uri, pack } ou null.
     * pack: true quando o ícone vem do pacote de ícones (a cores, sem pintar); false quando é a silhueta (pintar no JS).
     * mono[i] false: não gera a silhueta (o JS tem um desenho próprio ou quer o original).
     */
    fun icons(ctx: Context, packages: List<String>, activities: List<String>, mono: List<Boolean>, pack: String?): Map<String, Any?> {
        val pm = ctx.packageManager
        val out = HashMap<String, Any?>()
        for (i in packages.indices) {
            val pkg = packages[i]
            val act = activities.getOrNull(i) ?: ""
            val key = "$pkg/$act"
            try {
                val ver = version(pm, pkg)
                var r: Map<String, Any?>? = null
                if (!pack.isNullOrEmpty()) packIcon(ctx, pack, pkg, act, ver)?.let { r = mapOf("uri" to it, "pack" to true) }
                if (r == null && mono.getOrNull(i) != false) monoIcon(ctx, pkg, act, ver)?.let { r = mapOf("uri" to it, "pack" to false) }
                out[key] = r
            } catch (e: Throwable) {
                // Inclui falta de memória num ícone enorme: essa app fica com o ícone original.
                out[key] = null
            }
        }
        return out
    }
}
