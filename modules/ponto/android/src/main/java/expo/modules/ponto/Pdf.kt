package expo.modules.ponto

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Escrita de PDF no telefone, com android.graphics.pdf.PdfDocument: páginas A4, margens,
 * quebra de linhas e número de página. Os ficheiros ficam em files/Documents da app e
 * abrem ou partilham-se pelo FileProvider do expo-file-system (só leitura, com autorização temporária).
 */
object Pdf {
    private const val W = 595 // A4 em pontos
    private const val H = 842
    private const val MARGIN = 56f
    private const val BODY = 11.5f
    private const val LINE = 17f
    private const val TITLE = 20f

    fun dir(ctx: Context): File = File(ctx.filesDir, "Documents").apply { mkdirs() }

    private fun safeName(name: String): String {
        val base = name.trim().ifEmpty { "documento" }
            .replace(Regex("[\\\\/:*?\"<>|\\n\\r\\t]"), "-")
            .take(80)
        return if (base.lowercase(Locale.ROOT).endsWith(".pdf")) base else "$base.pdf"
    }

    /** Não escreve por cima: "nome.pdf", "nome (2).pdf", "nome (3).pdf". */
    private fun unique(d: File, name: String): File {
        var f = File(d, name)
        val stem = name.removeSuffix(".pdf").removeSuffix(".PDF")
        var n = 2
        while (f.exists() && n < 500) { f = File(d, "$stem ($n).pdf"); n++ }
        return f
    }

    /** Caminho content:// do FileProvider do expo-file-system (raiz files, nome expo_files). */
    fun contentUri(ctx: Context, f: File): String {
        val root = ctx.filesDir.canonicalPath
        val path = f.canonicalPath.removePrefix(root).trimStart('/')
        return Uri.Builder().scheme("content").authority("${ctx.packageName}.FileSystemFileProvider")
            .encodedPath("/expo_files/" + Uri.encode(path, "/")).build().toString()
    }

    private fun describe(ctx: Context, f: File): Map<String, Any?> = mapOf(
        "name" to f.name,
        "uri" to Uri.fromFile(f).toString(),
        "contentUri" to contentUri(ctx, f),
        "bytes" to f.length().toDouble(),
        "modified" to f.lastModified().toDouble()
    )

    /** Parte o texto em linhas que cabem na largura, respeitando os parágrafos. */
    private fun wrap(text: String, paint: Paint, width: Float): List<String> {
        val out = mutableListOf<String>()
        for (para in text.replace("\r\n", "\n").split('\n')) {
            if (para.isBlank()) { out.add(""); continue }
            var rest = para.trimEnd()
            while (rest.isNotEmpty()) {
                var n = paint.breakText(rest, true, width, null)
                if (n <= 0) n = 1
                if (n < rest.length) {
                    val space = rest.lastIndexOf(' ', n)
                    if (space > 0) n = space
                }
                out.add(rest.substring(0, n).trimEnd())
                rest = rest.substring(n).trimStart()
            }
        }
        return out
    }

    fun write(ctx: Context, title: String, text: String, fileName: String): Map<String, Any?> {
        val body = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(17, 17, 17); textSize = BODY; typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL) }
        val head = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(17, 17, 17); textSize = TITLE; typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD) }
        val small = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(120, 120, 120); textSize = 9f; typeface = Typeface.SANS_SERIF }
        val width = W - MARGIN * 2

        val titleLines = if (title.isBlank()) emptyList() else wrap(title.trim(), head, width)
        val lines = wrap(text, body, width)

        // Primeira passagem: quantas linhas cabem por página, para escrever "Página n de N".
        val top = MARGIN + 12f
        val bottom = H - MARGIN - 18f
        val perPage = ((bottom - top) / LINE).toInt().coerceAtLeast(1)
        val firstOffset = if (titleLines.isEmpty()) 0 else titleLines.size + 2 // título, data e linha em branco
        val firstPage = (perPage - firstOffset).coerceAtLeast(1)
        val pages = if (lines.size <= firstPage) 1 else 1 + Math.ceil((lines.size - firstPage).toDouble() / perPage).toInt()

        val doc = PdfDocument()
        val date = SimpleDateFormat("d 'de' MMMM 'de' yyyy", Locale("pt", "PT")).format(Date())
        var idx = 0
        try {
            for (p in 1..pages) {
                val page = doc.startPage(PdfDocument.PageInfo.Builder(W, H, p).create())
                val c = page.canvas
                var y = top
                if (p == 1 && titleLines.isNotEmpty()) {
                    for (t in titleLines) { c.drawText(t, MARGIN, y + TITLE * 0.4f, head); y += TITLE + 6f }
                    c.drawText(date, MARGIN, y, small)
                    y += LINE * 1.4f
                }
                val limit = if (p == 1) firstPage else perPage
                var used = 0
                while (idx < lines.size && used < limit && y <= bottom) {
                    c.drawText(lines[idx], MARGIN, y, body)
                    y += LINE; idx++; used++
                }
                val foot = "Página $p de $pages"
                c.drawText(foot, W - MARGIN - small.measureText(foot), H - MARGIN + 8f, small)
                doc.finishPage(page)
            }
            val f = unique(dir(ctx), safeName(fileName.ifBlank { title }))
            FileOutputStream(f).use { doc.writeTo(it) }
            return describe(ctx, f) + mapOf("pages" to pages)
        } finally {
            doc.close()
        }
    }

    fun list(ctx: Context): List<Map<String, Any?>> =
        (dir(ctx).listFiles() ?: emptyArray())
            .filter { it.isFile && it.name.lowercase(Locale.ROOT).endsWith(".pdf") }
            .sortedByDescending { it.lastModified() }
            .map { describe(ctx, it) }

    /** Aceita file://, content:// do NOTHING ou só o nome. Recusa tudo o que esteja fora da pasta. */
    fun resolve(ctx: Context, ref: String): File? {
        val d = dir(ctx).canonicalFile
        val f = when {
            ref.startsWith("file://") -> Uri.parse(ref).path?.let { File(it) }
            ref.startsWith("content://") -> Uri.parse(ref).path?.removePrefix("/expo_files/")?.let { File(ctx.filesDir, it) }
            else -> File(d, ref)
        } ?: return null
        val c = try { f.canonicalFile } catch (e: Exception) { return null }
        return if (c.parentFile == d && c.isFile) c else null
    }

    fun delete(ctx: Context, ref: String): Boolean = resolve(ctx, ref)?.delete() ?: false

    fun viewIntent(ctx: Context, ref: String): Intent? {
        val f = resolve(ctx, ref) ?: return null
        return Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(contentUri(ctx, f)), "application/pdf")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    fun shareIntent(ctx: Context, ref: String): Intent? {
        val f = resolve(ctx, ref) ?: return null
        val uri = Uri.parse(contentUri(ctx, f))
        val send = Intent(Intent.ACTION_SEND).setType("application/pdf")
            .putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_SUBJECT, f.nameWithoutExtension)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return Intent.createChooser(send, "Partilhar PDF").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
}
