package expo.modules.ponto

import android.Manifest
import android.app.Activity
import android.app.RecoverableSecurityException
import android.content.ActivityNotFoundException
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.content.pm.PackageManager
import android.database.Cursor
import android.graphics.Bitmap
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Size
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ponto.ficheiros.Entry
import expo.modules.ponto.ficheiros.FileRules
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

/**
 * Ficheiros e Galeria do NOTHING (NothingFicheiros): lê fotografias, vídeos, áudio e transferências pelo MediaStore
 * do Android, e as pastas que a pessoa escolhe pelo Storage Access Framework. Não usa MANAGE_EXTERNAL_STORAGE.
 *
 * - Apagar: no Android 11 ou seguinte vai para o lixo do Android (createTrashRequest) ou apaga de vez
 *   (createDeleteRequest), sempre com a confirmação do próprio Android. No Android 10, a confirmação chega pela
 *   RecoverableSecurityException. Antes disso, apaga directamente (a app já confirmou).
 * - Mudar o nome e mover para pastas do NOTHING: createWriteRequest no Android 11 ou seguinte.
 * - Partilhar: folha de partilha do Android (a pessoa escolhe para onde vai).
 * Em JavaScript: modules/ponto/ficheiros.ts.
 */
class FicheirosModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")
    private val cr: ContentResolver get() = ctx.contentResolver

    private companion object {
        const val REQ_WRITE = 0x4e51
        const val REQ_TREE = 0x4e52
        const val REQ_OPEN = 0x4e53
        const val REQ_DELETE = 0x4e54
    }

    /** Pedido à espera do resultado de um ecrã do Android (confirmação, escolha de pasta ou ficheiros). */
    private var pending: Pair<Int, (Int, Intent?) -> Unit>? = null

    private fun granted(p: String) = ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

    private fun collection(kind: String): Uri = when (kind) {
        "images" -> if (Build.VERSION.SDK_INT >= 29) MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL) else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        "videos" -> if (Build.VERSION.SDK_INT >= 29) MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL) else MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        "audio" -> if (Build.VERSION.SDK_INT >= 29) MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL) else MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        "downloads" -> if (Build.VERSION.SDK_INT >= 29) MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL) else MediaStore.Files.getContentUri("external")
        else -> MediaStore.Files.getContentUri("external")
    }

    private fun itemUri(kind: String, id: Long, mediaType: Int): Uri = when {
        kind == "visual" && mediaType == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO -> ContentUris.withAppendedId(collection("videos"), id)
        kind == "visual" -> ContentUris.withAppendedId(collection("images"), id)
        else -> ContentUris.withAppendedId(collection(kind), id)
    }

    private fun col(c: Cursor, name: String): Int = c.getColumnIndex(name)
    private fun str(c: Cursor, i: Int): String? = if (i >= 0 && !c.isNull(i)) c.getString(i) else null
    private fun long(c: Cursor, i: Int): Long = if (i >= 0 && !c.isNull(i)) c.getLong(i) else 0L

    /** Selecção e ordem por tipo, pesquisa e álbum. */
    private fun selection(kind: String, query: String, bucket: String?): Pair<String?, Array<String>> {
        val parts = mutableListOf<String>()
        val args = mutableListOf<String>()
        when (kind) {
            "visual" -> parts.add("${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (${MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE}, ${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO})")
            "documents" -> {
                parts.add("${MediaStore.MediaColumns.MIME_TYPE} IN (${FileRules.DOCUMENT_MIMES.joinToString(",") { "?" }})")
                args.addAll(FileRules.DOCUMENT_MIMES)
            }
            "downloads" -> if (Build.VERSION.SDK_INT < 29) {
                parts.add("${MediaStore.MediaColumns.DATA} LIKE ?")
                args.add("%/Download/%")
            }
        }
        if (query.isNotBlank()) {
            parts.add("${MediaStore.MediaColumns.DISPLAY_NAME} LIKE ? ESCAPE '\\'")
            args.add(FileRules.likePattern(query))
        }
        if (!bucket.isNullOrBlank() && Build.VERSION.SDK_INT >= 29) {
            parts.add("${MediaStore.MediaColumns.BUCKET_ID} = ?")
            args.add(bucket)
        }
        return (if (parts.isEmpty()) null else parts.joinToString(" AND ")) to args.toTypedArray()
    }

    private fun order(sort: String): String = when (sort) {
        "nome" -> "${MediaStore.MediaColumns.DISPLAY_NAME} COLLATE NOCASE ASC"
        "nome-desc" -> "${MediaStore.MediaColumns.DISPLAY_NAME} COLLATE NOCASE DESC"
        "tamanho" -> "${MediaStore.MediaColumns.SIZE} DESC"
        "tamanho-asc" -> "${MediaStore.MediaColumns.SIZE} ASC"
        "data-asc" -> "${MediaStore.MediaColumns.DATE_MODIFIED} ASC"
        else -> "${MediaStore.MediaColumns.DATE_MODIFIED} DESC"
    }

    /** A colecção é a tabela geral de ficheiros (a única onde existe a coluna MEDIA_TYPE)? */
    private fun isFiles(kind: String) = kind == "visual" || kind == "documents" || (kind == "downloads" && Build.VERSION.SDK_INT < 29)

    private fun projection(kind: String): Array<String> {
        val p = mutableListOf(
            MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_MODIFIED, MediaStore.MediaColumns.WIDTH,
            MediaStore.MediaColumns.HEIGHT,
        )
        if (isFiles(kind)) p.add(MediaStore.Files.FileColumns.MEDIA_TYPE)
        if (Build.VERSION.SDK_INT >= 29) p.addAll(listOf(MediaStore.MediaColumns.DURATION, MediaStore.MediaColumns.BUCKET_DISPLAY_NAME, MediaStore.MediaColumns.RELATIVE_PATH, MediaStore.MediaColumns.DATE_TAKEN))
        if (Build.VERSION.SDK_INT >= 30) p.add(MediaStore.MediaColumns.IS_FAVORITE)
        return p.toTypedArray()
    }

    private fun query(kind: String, sel: String?, args: Array<String>, sort: String, offset: Int, limit: Int, trashed: Boolean = false): Cursor? {
        val uri = collection(kind)
        val proj = projection(kind)
        return if (Build.VERSION.SDK_INT >= 30) {
            val b = Bundle().apply {
                if (sel != null) putString(ContentResolver.QUERY_ARG_SQL_SELECTION, sel)
                putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, args)
                putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, sort)
                putInt(ContentResolver.QUERY_ARG_LIMIT, limit)
                putInt(ContentResolver.QUERY_ARG_OFFSET, offset)
                if (trashed) putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_ONLY)
            }
            cr.query(uri, proj, b, null)
        } else {
            cr.query(uri, proj, sel, args, "$sort LIMIT $limit OFFSET $offset")
        }
    }

    private fun readItems(kind: String, c: Cursor): List<Map<String, Any?>> {
        val iId = col(c, MediaStore.MediaColumns._ID)
        val iName = col(c, MediaStore.MediaColumns.DISPLAY_NAME)
        val iMime = col(c, MediaStore.MediaColumns.MIME_TYPE)
        val iSize = col(c, MediaStore.MediaColumns.SIZE)
        val iMod = col(c, MediaStore.MediaColumns.DATE_MODIFIED)
        val iW = col(c, MediaStore.MediaColumns.WIDTH)
        val iH = col(c, MediaStore.MediaColumns.HEIGHT)
        val iType = col(c, MediaStore.Files.FileColumns.MEDIA_TYPE)
        val iDur = if (Build.VERSION.SDK_INT >= 29) col(c, MediaStore.MediaColumns.DURATION) else -1
        val iBucket = if (Build.VERSION.SDK_INT >= 29) col(c, MediaStore.MediaColumns.BUCKET_DISPLAY_NAME) else -1
        val iPath = if (Build.VERSION.SDK_INT >= 29) col(c, MediaStore.MediaColumns.RELATIVE_PATH) else -1
        val iTaken = if (Build.VERSION.SDK_INT >= 29) col(c, MediaStore.MediaColumns.DATE_TAKEN) else -1
        val iFav = if (Build.VERSION.SDK_INT >= 30) col(c, MediaStore.MediaColumns.IS_FAVORITE) else -1
        val out = mutableListOf<Map<String, Any?>>()
        while (c.moveToNext()) {
            val id = long(c, iId)
            val type = if (iType >= 0) c.getInt(iType) else 0
            val mime = str(c, iMime) ?: ""
            val k = if (kind == "visual" || kind == "downloads" || kind == "documents") {
                when {
                    mime.startsWith("video/") -> "videos"
                    mime.startsWith("image/") -> "images"
                    else -> kind
                }
            } else kind
            out.add(mapOf(
                "id" to id.toString(),
                "uri" to (if (kind == "visual") itemUri(kind, id, type) else ContentUris.withAppendedId(collection(kind), id)).toString(),
                "name" to (str(c, iName) ?: "Sem nome"),
                "mime" to mime,
                "kind" to k,
                "size" to long(c, iSize).toDouble(),
                "modified" to (long(c, iMod) * 1000L).toDouble(),
                "taken" to long(c, iTaken).toDouble(),
                "width" to long(c, iW).toInt(),
                "height" to long(c, iH).toInt(),
                "duration" to long(c, iDur).toDouble(),
                "album" to str(c, iBucket),
                "path" to str(c, iPath),
                "favorite" to (iFav >= 0 && c.getInt(iFav) == 1),
            ))
        }
        return out
    }

    private fun thumbFile(uri: String, size: Int): File {
        val md = MessageDigest.getInstance("SHA-1").digest("$uri@$size".toByteArray())
        val dir = File(ctx.cacheDir, "miniaturas").apply { mkdirs() }
        return File(dir, md.take(10).joinToString("") { String.format("%02x", it) } + ".jpg")
    }

    private fun startForResult(i: Intent, req: Int, promise: Promise, onResult: (Int, Intent?) -> Unit) {
        val act = appContext.currentActivity
        if (act == null) { promise.reject("sem-ecra", "A app não está aberta", null); return }
        pending = req to onResult
        try { act.startActivityForResult(i, req) } catch (e: ActivityNotFoundException) {
            pending = null
            promise.reject("indisponivel", "Este telefone não tem este ecrã", e)
        }
    }

    private fun startSenderForResult(sender: IntentSender, req: Int, promise: Promise, onResult: (Int, Intent?) -> Unit) {
        val act = appContext.currentActivity
        if (act == null) { promise.reject("sem-ecra", "A app não está aberta", null); return }
        pending = req to onResult
        try { act.startIntentSenderForResult(sender, req, null, 0, 0, 0) } catch (e: Exception) {
            pending = null
            promise.reject("indisponivel", e.message ?: "Falhou", e)
        }
    }

    private fun uris(list: List<String>): List<Uri> = list.take(500).mapNotNull { try { Uri.parse(it) } catch (e: Exception) { null } }

    private fun scan(paths: List<String>) {
        try { MediaScannerConnection.scanFile(ctx, paths.toTypedArray(), null, null) } catch (e: Exception) {}
    }

    @Suppress("DEPRECATION")
    private fun dataPath(u: Uri): String? = try {
        cr.query(u, arrayOf(MediaStore.MediaColumns.DATA), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
    } catch (e: Exception) { null }

    /** Aplica a mudança (nome ou pasta) depois de a escrita estar autorizada. */
    private fun applyUpdate(list: List<Uri>, values: (Uri) -> ContentValues?): Int {
        var n = 0
        for (u in list) {
            val v = values(u) ?: continue
            try { if (cr.update(u, v, null, null) > 0) n++ } catch (e: Exception) {}
        }
        return n
    }

    private fun mimeOf(u: Uri): String = try { cr.getType(u) ?: "" } catch (e: Exception) { "" }

    private fun nameOf(u: Uri): String = try {
        cr.query(u, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null } ?: (u.lastPathSegment ?: "ficheiro")
    } catch (e: Exception) { u.lastPathSegment ?: "ficheiro" }

    override fun definition() = ModuleDefinition {
        Name("NothingFicheiros")

        OnActivityResult { _, payload ->
            val p = pending ?: return@OnActivityResult
            if (payload.requestCode != p.first) return@OnActivityResult
            pending = null
            p.second(payload.resultCode, payload.data)
        }

        Function("status") {
            val sdk = Build.VERSION.SDK_INT
            mapOf(
                "sdk" to sdk,
                "images" to if (sdk >= 33) granted(Manifest.permission.READ_MEDIA_IMAGES) else granted(Manifest.permission.READ_EXTERNAL_STORAGE),
                "videos" to if (sdk >= 33) granted(Manifest.permission.READ_MEDIA_VIDEO) else granted(Manifest.permission.READ_EXTERNAL_STORAGE),
                "audio" to if (sdk >= 33) granted(Manifest.permission.READ_MEDIA_AUDIO) else granted(Manifest.permission.READ_EXTERNAL_STORAGE),
                "partial" to (sdk >= 34 && granted("android.permission.READ_MEDIA_VISUAL_USER_SELECTED") && !granted(Manifest.permission.READ_MEDIA_IMAGES)),
                "trash" to (sdk >= 30),
            )
        }

        /** Página de uma colecção: images, videos, visual (fotografias e vídeos), audio, documents ou downloads. */
        AsyncFunction("list") { kind: String, sort: String, search: String, offset: Int, limit: Int, bucket: String? ->
            val (sel, args) = selection(kind, search, bucket)
            val lim = limit.coerceIn(1, 500)
            val items = query(kind, sel, args, order(sort), offset.coerceAtLeast(0), lim)?.use { readItems(kind, it) } ?: emptyList()
            mapOf("items" to items, "more" to (items.size == lim))
        }

        /** Itens no lixo do Android (Android 11 ou seguinte; o Android apaga-os de vez ao fim de 30 dias). */
        AsyncFunction("trash") { kind: String ->
            if (Build.VERSION.SDK_INT < 30) emptyList<Map<String, Any?>>()
            else {
                val (sel, args) = selection(kind, "", null)
                query(kind, sel, args, order("data"), 0, 300, trashed = true)?.use { readItems(kind, it) } ?: emptyList()
            }
        }

        /** Álbuns (pastas com fotografias ou vídeos), com o número de itens e a capa. */
        AsyncFunction("albums") { kind: String ->
            val map = LinkedHashMap<String, MutableMap<String, Any?>>()
            if (Build.VERSION.SDK_INT >= 29) {
                val base = arrayOf(MediaStore.MediaColumns._ID, MediaStore.MediaColumns.BUCKET_ID, MediaStore.MediaColumns.BUCKET_DISPLAY_NAME)
                val proj = if (isFiles(kind)) base + MediaStore.Files.FileColumns.MEDIA_TYPE else base
                val (sel, args) = selection(kind, "", null)
                cr.query(collection(kind), proj, sel, args, "${MediaStore.MediaColumns.DATE_MODIFIED} DESC")?.use { c ->
                    var n = 0
                    while (c.moveToNext() && n < 30000) {
                        n++
                        val b = c.getString(1) ?: continue
                        val e = map.getOrPut(b) {
                            mutableMapOf("id" to b, "name" to (c.getString(2) ?: "Sem nome"), "count" to 0, "cover" to itemUri(kind, c.getLong(0), if (proj.size > 3) c.getInt(3) else 0).toString())
                        }
                        e["count"] = (e["count"] as Int) + 1
                    }
                }
            }
            map.values.toList()
        }

        /** Miniatura de uma fotografia, vídeo ou álbum de música (Android 10 ou seguinte), guardada na cache. */
        AsyncFunction("thumbnail") { uri: String, size: Int ->
            val f = thumbFile(uri, size)
            if (f.exists()) return@AsyncFunction Uri.fromFile(f).toString()
            if (Build.VERSION.SDK_INT < 29) return@AsyncFunction null
            val s = size.coerceIn(64, 1024)
            val bmp = try { cr.loadThumbnail(Uri.parse(uri), Size(s, s), null) } catch (e: Exception) { null } ?: return@AsyncFunction null
            try { FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.JPEG, 85, it) } } finally { bmp.recycle() }
            Uri.fromFile(f).toString()
        }

        /** Folha de partilha do Android com um ou mais ficheiros (a pessoa escolhe para onde vão). */
        Function("share") { list: List<String>, title: String ->
            val us = ArrayList(uris(list))
            if (us.isEmpty()) return@Function false
            val mime = us.map { mimeOf(it) }.distinct().let { m -> if (m.size == 1 && m[0].isNotEmpty()) m[0] else if (m.all { it.startsWith("image/") }) "image/*" else "*/*" }
            val send = if (us.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, us[0])
            else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, us)
            send.setType(mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            val chooser = Intent.createChooser(send, title.ifBlank { "Partilhar" }).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            val act = appContext.currentActivity
            try { if (act != null) act.startActivity(chooser) else ctx.startActivity(chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (e: Exception) { false }
        }

        /**
         * Apaga (trash false) ou manda para o lixo do Android (trash true). Devolve quantos itens saíram, ou 0 se
         * a pessoa recusou na confirmação do Android. A app confirma antes de chamar.
         */
        AsyncFunction("remove") { list: List<String>, trash: Boolean, promise: Promise ->
            val us = uris(list)
            if (us.isEmpty()) { promise.resolve(0); return@AsyncFunction }
            when {
                Build.VERSION.SDK_INT >= 30 -> {
                    val pi = if (trash) MediaStore.createTrashRequest(cr, us, true) else MediaStore.createDeleteRequest(cr, us)
                    startSenderForResult(pi.intentSender, REQ_DELETE, promise) { code, _ -> promise.resolve(if (code == Activity.RESULT_OK) us.size else 0) }
                }
                Build.VERSION.SDK_INT == 29 -> {
                    var n = 0
                    var ask: RecoverableSecurityException? = null
                    for (u in us) {
                        try { n += cr.delete(u, null, null) } catch (e: RecoverableSecurityException) { if (ask == null) ask = e } catch (e: Exception) {}
                    }
                    val r = ask
                    if (r == null || us.size > 1) promise.resolve(n)
                    else startSenderForResult(r.userAction.actionIntent.intentSender, REQ_DELETE, promise) { code, _ ->
                        promise.resolve(if (code == Activity.RESULT_OK) (try { cr.delete(us[0], null, null) } catch (e: Exception) { 0 }) else 0)
                    }
                }
                else -> {
                    var n = 0
                    for (u in us) try { n += cr.delete(u, null, null) } catch (e: Exception) {}
                    promise.resolve(n)
                }
            }
        }.runOnQueue(Queues.MAIN)

        /** Tira do lixo do Android (Android 11 ou seguinte). */
        AsyncFunction("restore") { list: List<String>, promise: Promise ->
            val us = uris(list)
            if (us.isEmpty() || Build.VERSION.SDK_INT < 30) { promise.resolve(0); return@AsyncFunction }
            val pi = MediaStore.createTrashRequest(cr, us, false)
            startSenderForResult(pi.intentSender, REQ_DELETE, promise) { code, _ -> promise.resolve(if (code == Activity.RESULT_OK) us.size else 0) }
        }.runOnQueue(Queues.MAIN)

        /** Muda o nome de um item do MediaStore. Pede a autorização de escrita do Android quando o ficheiro não é do NOTHING. */
        AsyncFunction("rename") { uri: String, newName: String, promise: Promise ->
            val u = Uri.parse(uri)
            val name = FileRules.cleanName(newName, nameOf(u))
            if (name == null) { promise.reject("nome", "Nome inválido", null); return@AsyncFunction }
            val doIt: () -> Boolean = {
                if (Build.VERSION.SDK_INT >= 29) applyUpdate(listOf(u)) { ContentValues().apply { put(MediaStore.MediaColumns.DISPLAY_NAME, name) } } > 0
                else {
                    val path = dataPath(u)
                    val f = path?.let { File(it) }
                    val target = f?.parentFile?.let { File(it, name) }
                    if (f != null && target != null && !target.exists() && f.renameTo(target)) { scan(listOf(f.path, target.path)); true } else false
                }
            }
            if (Build.VERSION.SDK_INT >= 30) {
                val done = try { doIt() } catch (e: SecurityException) { false }
                if (done) { promise.resolve(name); return@AsyncFunction }
                startSenderForResult(MediaStore.createWriteRequest(cr, listOf(u)).intentSender, REQ_WRITE, promise) { code, _ ->
                    if (code == Activity.RESULT_OK && doIt()) promise.resolve(name) else promise.resolve(null)
                }
            } else if (Build.VERSION.SDK_INT == 29) {
                try { promise.resolve(if (doIt()) name else null) } catch (e: RecoverableSecurityException) {
                    startSenderForResult(e.userAction.actionIntent.intentSender, REQ_WRITE, promise) { code, _ ->
                        promise.resolve(if (code == Activity.RESULT_OK && (try { doIt() } catch (e2: Exception) { false })) name else null)
                    }
                }
            } else promise.resolve(if (doIt()) name else null)
        }.runOnQueue(Queues.MAIN)

        /** Move itens para uma pasta do NOTHING (por exemplo Pictures/NOTHING/Viagem). Devolve quantos se moveram. */
        AsyncFunction("move") { list: List<String>, folder: String, promise: Promise ->
            val us = uris(list)
            if (us.isEmpty()) { promise.resolve(0); return@AsyncFunction }
            val valuesFor: (Uri) -> ContentValues? = { u ->
                FileRules.nothingFolder(FileRules.baseFor(mimeOf(u)), folder)?.let { rel -> ContentValues().apply { put(MediaStore.MediaColumns.RELATIVE_PATH, rel) } }
            }
            when {
                Build.VERSION.SDK_INT >= 30 -> startSenderForResult(MediaStore.createWriteRequest(cr, us).intentSender, REQ_WRITE, promise) { code, _ ->
                    promise.resolve(if (code == Activity.RESULT_OK) applyUpdate(us, valuesFor) else 0)
                }
                Build.VERSION.SDK_INT == 29 -> promise.resolve(try { applyUpdate(us, valuesFor) } catch (e: Exception) { 0 })
                else -> {
                    var n = 0
                    for (u in us) {
                        val path = dataPath(u) ?: continue
                        val rel = FileRules.nothingFolder(FileRules.baseFor(mimeOf(u)), folder) ?: continue
                        @Suppress("DEPRECATION")
                        val dir = File(android.os.Environment.getExternalStorageDirectory(), rel).apply { mkdirs() }
                        val src = File(path)
                        val dst = File(dir, src.name)
                        if (!dst.exists() && src.renameTo(dst)) { scan(listOf(src.path, dst.path)); n++ }
                    }
                    promise.resolve(n)
                }
            }
        }.runOnQueue(Queues.MAIN)

        // ---------------- pastas escolhidas pela pessoa (Storage Access Framework)

        /** Ecrã do Android para escolher uma pasta; fica com acesso permanente a ela. */
        AsyncFunction("pickFolder") { promise: Promise ->
            val i = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION,
            )
            startForResult(i, REQ_TREE, promise) { code, data ->
                val tree = data?.data
                if (code != Activity.RESULT_OK || tree == null) { promise.resolve(null); return@startForResult }
                try { cr.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) } catch (e: Exception) {
                    try { cr.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (e2: Exception) {}
                }
                val docId = DocumentsContract.getTreeDocumentId(tree)
                promise.resolve(mapOf("uri" to tree.toString(), "name" to (docId.substringAfterLast(':').substringAfterLast('/').ifBlank { docId })))
            }
        }.runOnQueue(Queues.MAIN)

        Function("folders") {
            cr.persistedUriPermissions.filter { DocumentsContract.isTreeUri(it.uri) }.map { p ->
                val docId = try { DocumentsContract.getTreeDocumentId(p.uri) } catch (e: Exception) { "" }
                mapOf("uri" to p.uri.toString(), "name" to docId.substringAfterLast(':').substringAfterLast('/').ifBlank { docId.ifBlank { "Pasta" } }, "write" to p.isWritePermission)
            }
        }

        Function("forgetFolder") { uri: String ->
            try { cr.releasePersistableUriPermission(Uri.parse(uri), Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION); true } catch (e: Exception) {
                try { cr.releasePersistableUriPermission(Uri.parse(uri), Intent.FLAG_GRANT_READ_URI_PERMISSION); true } catch (e2: Exception) { false }
            }
        }

        /** Conteúdo de uma pasta escolhida (docId vazio: a raiz). Pastas primeiro, ordem natural. */
        AsyncFunction("listFolder") { tree: String, docId: String?, sort: String, ascending: Boolean ->
            val t = Uri.parse(tree)
            val parent = if (docId.isNullOrBlank()) DocumentsContract.getTreeDocumentId(t) else docId
            val children = DocumentsContract.buildChildDocumentsUriUsingTree(t, parent)
            val proj = arrayOf(
                DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED, DocumentsContract.Document.COLUMN_FLAGS,
            )
            val rows = mutableListOf<Pair<Entry, Map<String, Any?>>>()
            cr.query(children, proj, null, null, null)?.use { c ->
                var n = 0
                while (c.moveToNext() && n < 5000) {
                    n++
                    val id = c.getString(0) ?: continue
                    val name = c.getString(1) ?: "Sem nome"
                    val mime = c.getString(2) ?: ""
                    val size = if (c.isNull(3)) 0L else c.getLong(3)
                    val mod = if (c.isNull(4)) 0L else c.getLong(4)
                    val flags = if (c.isNull(5)) 0 else c.getInt(5)
                    val dir = mime == DocumentsContract.Document.MIME_TYPE_DIR
                    rows.add(Entry(name, size, mod, dir, mime) to mapOf(
                        "id" to id, "uri" to DocumentsContract.buildDocumentUriUsingTree(t, id).toString(), "name" to name, "mime" to mime,
                        "size" to size.toDouble(), "modified" to mod.toDouble(), "dir" to dir,
                        "canDelete" to (flags and DocumentsContract.Document.FLAG_SUPPORTS_DELETE != 0),
                        "canRename" to (flags and DocumentsContract.Document.FLAG_SUPPORTS_RENAME != 0),
                    ))
                }
            }
            val order = FileRules.sort(rows.map { it.first }, sort, ascending)
            val byEntry = rows.groupBy({ it.first }, { it.second })
            val used = HashMap<Entry, Int>()
            order.map { e -> val k = used.getOrDefault(e, 0); used[e] = k + 1; byEntry.getValue(e)[k] }
        }

        AsyncFunction("deleteDocument") { uri: String ->
            try { DocumentsContract.deleteDocument(cr, Uri.parse(uri)) } catch (e: Exception) { false }
        }

        AsyncFunction("renameDocument") { uri: String, newName: String ->
            val u = Uri.parse(uri)
            val name = FileRules.cleanName(newName, nameOf(u)) ?: return@AsyncFunction null
            try { DocumentsContract.renameDocument(cr, u, name)?.toString() } catch (e: Exception) { null }
        }

        /** Ecrã do Android para abrir ficheiros (por exemplo das Transferências, que o Android 11 não deixa listar). */
        AsyncFunction("pickFiles") { mimes: List<String>, multiple: Boolean, promise: Promise ->
            val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(if (mimes.size == 1) mimes[0] else "*/*")
            if (mimes.size > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
            if (multiple) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            startForResult(i, REQ_OPEN, promise) { code, data ->
                if (code != Activity.RESULT_OK || data == null) { promise.resolve(emptyList<Map<String, Any?>>()); return@startForResult }
                val got = mutableListOf<Uri>()
                data.data?.let { got.add(it) }
                data.clipData?.let { cd -> for (k in 0 until cd.itemCount) got.add(cd.getItemAt(k).uri) }
                promise.resolve(got.distinct().take(100).map { u ->
                    try { cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (e: Exception) {}
                    var size = 0L
                    try { cr.query(u, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c -> if (c.moveToFirst() && !c.isNull(0)) size = c.getLong(0) } } catch (e: Exception) {}
                    mapOf("uri" to u.toString(), "name" to nameOf(u), "mime" to mimeOf(u), "size" to size.toDouble())
                })
            }
        }.runOnQueue(Queues.MAIN)
    }
}
