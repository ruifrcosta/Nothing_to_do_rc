package expo.modules.ponto

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.LoadParams
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ponto.pdfnativo.PageCache
import expo.modules.ponto.pdfnativo.PdfMath
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * PDF nativo do NOTHING (NothingPdf): abre e desenha páginas com o android.graphics.pdf.PdfRenderer do próprio
 * Android, sem WebView nem bibliotecas de fora.
 *
 * - Cada página desenha-se numa thread própria (uma só para todos os documentos: o PdfRenderer só deixa uma
 *   página aberta de cada vez), com fundo branco, para um ficheiro de imagem na cache da app.
 * - Tamanho em píxeis com limite de memória (PdfMath.fitSize); para ampliações grandes, mosaicos de uma zona.
 * - Cache de páginas desenhadas com limite de bytes (PageCache): ao passar, as menos usadas são apagadas.
 * - Texto e palavra-passe: só no Android 15 ou seguinte (getTextContents e LoadParams). Antes disso, o JavaScript
 *   usa o pdf.js como alternativa para o texto do FDAIE e para documentos protegidos.
 */
class PdfNativoModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    private class Doc(val key: String, val fd: ParcelFileDescriptor, val renderer: PdfRenderer, val sizes: List<DoubleArray>)

    private val docs = HashMap<String, Doc>()
    private val exec: ExecutorService = Executors.newSingleThreadExecutor()
    private val cache = PageCache(maxBytes = 96L * 1024 * 1024, maxEntries = 48)

    private fun cacheDir(): File = File(ctx.cacheDir, "pdf-paginas").apply { mkdirs() }

    private fun fileFor(key: String): File = File(cacheDir(), key.replace('/', '_') + ".img")

    private fun docKey(uri: String): String {
        val md = MessageDigest.getInstance("SHA-1")
        val bytes = md.digest(uri.toByteArray(Charsets.UTF_8))
        return bytes.take(8).joinToString("") { String.format("%02x", it) }
    }

    private fun openFd(uri: String): ParcelFileDescriptor {
        val u = Uri.parse(uri)
        return when (u.scheme) {
            "content" -> ctx.contentResolver.openFileDescriptor(u, "r") ?: throw java.io.FileNotFoundException(uri)
            "file", null -> ParcelFileDescriptor.open(File(u.path ?: uri), ParcelFileDescriptor.MODE_READ_ONLY)
            else -> throw IllegalArgumentException("Endereço não suportado")
        }
    }

    private fun renderer(fd: ParcelFileDescriptor, password: String?): PdfRenderer =
        if (password != null && password.isNotEmpty() && Build.VERSION.SDK_INT >= 35) {
            PdfRenderer(fd, LoadParams.Builder().setPassword(password).build())
        } else PdfRenderer(fd)

    private fun evict(keys: List<String>) { keys.forEach { try { fileFor(it).delete() } catch (e: Exception) {} } }

    private fun write(bmp: Bitmap, f: File) {
        val px = bmp.width.toLong() * bmp.height
        FileOutputStream(f).use { out ->
            if (px <= 3_000_000L) bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
            else bmp.compress(Bitmap.CompressFormat.JPEG, 92, out)
        }
    }

    private fun run(promise: Promise, block: () -> Any?) {
        exec.execute {
            try { promise.resolve(block()) } catch (e: OutOfMemoryError) {
                promise.reject("memoria", "Sem memória para desenhar a página", e)
            } catch (e: Exception) {
                promise.reject("pdf", e.message ?: "Falhou", e)
            }
        }
    }

    override fun definition() = ModuleDefinition {
        Name("NothingPdf")

        OnDestroy {
            exec.execute {
                synchronized(docs) {
                    docs.values.forEach { d -> try { d.renderer.close() } catch (e: Exception) {}; try { d.fd.close() } catch (e: Exception) {} }
                    docs.clear()
                }
            }
            exec.shutdown()
        }

        Function("capabilities") {
            mapOf("sdk" to Build.VERSION.SDK_INT, "text" to (Build.VERSION.SDK_INT >= 35), "password" to (Build.VERSION.SDK_INT >= 35), "maxPixels" to PdfMath.MAX_PIXELS.toDouble())
        }

        /**
         * Abre o documento. Devolve id, número de páginas e o tamanho de cada página em pontos. Erros com código:
         * password (pede palavra-passe), password-wrong, password-unsupported (Android antes do 15), open.
         */
        AsyncFunction("open") { uri: String, password: String?, promise: Promise ->
            exec.execute {
                var fd: ParcelFileDescriptor? = null
                try {
                    fd = openFd(uri)
                    val r = try { renderer(fd, password) } catch (e: SecurityException) {
                        try { fd.close() } catch (e2: Exception) {}
                        fd = null
                        val code = when {
                            Build.VERSION.SDK_INT < 35 -> "password-unsupported"
                            password.isNullOrEmpty() -> "password"
                            else -> "password-wrong"
                        }
                        promise.reject(code, "Documento protegido", e)
                        return@execute
                    }
                    val sizes = (0 until r.pageCount).map { i -> r.openPage(i).use { p -> doubleArrayOf(p.width.toDouble(), p.height.toDouble()) } }
                    val id = UUID.randomUUID().toString()
                    synchronized(docs) { docs[id] = Doc(docKey(uri), fd, r, sizes) }
                    promise.resolve(mapOf(
                        "id" to id, "pages" to r.pageCount,
                        "sizes" to sizes.map { listOf(it[0], it[1]) },
                        "text" to (Build.VERSION.SDK_INT >= 35),
                        "paper" to sizes.firstOrNull()?.let { PdfMath.paperName(it[0], it[1]) },
                    ))
                } catch (e: Exception) {
                    try { fd?.close() } catch (e2: Exception) {}
                    promise.reject("open", e.message ?: "Não abriu", e)
                }
            }
        }

        /** Desenha a página (1 a n) com a largura pedida em píxeis. Devolve o ficheiro e o tamanho real. */
        AsyncFunction("renderPage") { id: String, page: Int, width: Int, promise: Promise ->
            run(promise) {
                val d = synchronized(docs) { docs[id] } ?: throw IllegalStateException("Documento fechado")
                if (page < 1 || page > d.sizes.size) throw IllegalArgumentException("Página inválida")
                val bw = PdfMath.bucketWidth(width)
                val key = PageCache.key(d.key, page, bw)
                val f = fileFor(key)
                val size = PdfMath.fitSize(d.sizes[page - 1][0], d.sizes[page - 1][1], bw)
                if (!(cache.get(key) && f.exists())) {
                    val bmp = Bitmap.createBitmap(size[0], size[1], Bitmap.Config.ARGB_8888)
                    try {
                        bmp.eraseColor(Color.WHITE)
                        d.renderer.openPage(page - 1).use { p -> p.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) }
                        write(bmp, f)
                    } finally { bmp.recycle() }
                    evict(cache.put(key, f.length()))
                }
                mapOf("uri" to Uri.fromFile(f).toString(), "width" to size[0], "height" to size[1])
            }
        }

        /**
         * Desenha uma zona da página à escala dada (píxeis por ponto): mosaico de w x h píxeis a partir de (x, y),
         * em píxeis dessa escala. Serve para o detalhe em ampliações grandes sem desenhar a página inteira.
         */
        AsyncFunction("renderRegion") { id: String, page: Int, scale: Double, x: Int, y: Int, w: Int, h: Int, promise: Promise ->
            run(promise) {
                val d = synchronized(docs) { docs[id] } ?: throw IllegalStateException("Documento fechado")
                if (page < 1 || page > d.sizes.size) throw IllegalArgumentException("Página inválida")
                val tw = w.coerceIn(1, 2048)
                val th = h.coerceIn(1, 2048)
                val s = scale.coerceIn(0.05, 12.0)
                val key = PageCache.tileKey(d.key, page, (s * 1000).toInt(), x, y) + "_${tw}x$th"
                val f = fileFor(key)
                if (!(cache.get(key) && f.exists())) {
                    val bmp = Bitmap.createBitmap(tw, th, Bitmap.Config.ARGB_8888)
                    try {
                        bmp.eraseColor(Color.WHITE)
                        val m = Matrix().apply { postScale(s.toFloat(), s.toFloat()); postTranslate(-x.toFloat(), -y.toFloat()) }
                        d.renderer.openPage(page - 1).use { p -> p.render(bmp, null, m, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) }
                        write(bmp, f)
                    } finally { bmp.recycle() }
                    evict(cache.put(key, f.length()))
                }
                mapOf("uri" to Uri.fromFile(f).toString(), "width" to tw, "height" to th)
            }
        }

        /** Texto da página (Android 15 ou seguinte); vazio quando o Android não o dá. */
        AsyncFunction("pageText") { id: String, page: Int, promise: Promise ->
            run(promise) {
                val d = synchronized(docs) { docs[id] } ?: throw IllegalStateException("Documento fechado")
                if (page < 1 || page > d.sizes.size || Build.VERSION.SDK_INT < 35) ""
                else d.renderer.openPage(page - 1).use { p -> p.textContents.joinToString("\n") { it.text } }
            }
        }

        Function("close") { id: String ->
            val d = synchronized(docs) { docs.remove(id) }
            if (d != null) exec.execute { try { d.renderer.close() } catch (e: Exception) {}; try { d.fd.close() } catch (e: Exception) {} }
            d != null
        }

        /** Apaga as páginas desenhadas guardadas (por exemplo, para libertar espaço). */
        AsyncFunction("clearCache") { promise: Promise ->
            run(promise) {
                cache.keys().forEach { cache.remove(it) }
                cacheDir().listFiles()?.forEach { it.delete() }
                true
            }
        }
    }
}
