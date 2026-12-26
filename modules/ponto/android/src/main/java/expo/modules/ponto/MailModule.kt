package expo.modules.ponto

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.sun.mail.imap.IMAPFolder
import com.sun.mail.imap.IMAPStore
import com.sun.mail.util.MailConnectException
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.security.KeyStore
import java.util.Date
import java.util.Properties
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.mail.AuthenticationFailedException
import javax.mail.FetchProfile
import javax.mail.Flags
import javax.mail.Folder
import javax.mail.FolderNotFoundException
import javax.mail.Message
import javax.mail.MessagingException
import javax.mail.Multipart
import javax.mail.Part
import javax.mail.SendFailedException
import javax.mail.Session
import javax.mail.Store
import javax.mail.UIDFolder
import javax.mail.internet.InternetAddress
import javax.mail.internet.MimeBodyPart
import javax.mail.internet.MimeMessage
import javax.mail.internet.MimeMultipart
import javax.mail.internet.MimeUtility
import javax.net.ssl.SSLException

/** Erro já escrito para a pessoa ler. */
private class MailError(val code: String, msg: String) : Exception(msg)

private data class MailAccount(
    val id: String,
    val email: String,
    val name: String,
    val username: String,
    val provider: String,
    val imapHost: String,
    val imapPort: Int,
    val imapSecurity: String,
    val smtpHost: String,
    val smtpPort: Int,
    val smtpSecurity: String
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id).put("email", email).put("name", name).put("username", username).put("provider", provider)
        .put("imapHost", imapHost).put("imapPort", imapPort).put("imapSecurity", imapSecurity)
        .put("smtpHost", smtpHost).put("smtpPort", smtpPort).put("smtpSecurity", smtpSecurity)

    /** Tudo menos a palavra-passe, que nunca sai do módulo. */
    fun summary(): Map<String, Any?> = mapOf(
        "id" to id, "email" to email, "name" to name, "provider" to provider, "username" to username,
        "imapHost" to imapHost, "imapPort" to imapPort, "imapSecurity" to imapSecurity,
        "smtpHost" to smtpHost, "smtpPort" to smtpPort, "smtpSecurity" to smtpSecurity
    )

    companion object {
        fun fromJson(o: JSONObject) = MailAccount(
            o.getString("id"), o.optString("email"), o.optString("name"), o.optString("username"), o.optString("provider", "outro"),
            o.optString("imapHost"), o.optInt("imapPort", 993), o.optString("imapSecurity", "ssl"),
            o.optString("smtpHost"), o.optInt("smtpPort", 465), o.optString("smtpSecurity", "ssl")
        )

        fun fromMap(m: Map<String, Any?>, id: String?): MailAccount {
            fun str(k: String) = (m[k] as? String)?.trim() ?: ""
            fun num(k: String, d: Int) = (m[k] as? Number)?.toInt() ?: str(k).toIntOrNull() ?: d
            fun sec(k: String, d: String) = str(k).lowercase().let { if (it == "ssl" || it == "starttls" || it == "none") it else d }
            val email = str("email")
            if (!email.contains("@")) throw MailError("DADOS", "Escreva um endereço de correio válido.")
            val imapHost = str("imapHost")
            val smtpHost = str("smtpHost")
            if (imapHost.isEmpty() || smtpHost.isEmpty()) throw MailError("DADOS", "Faltam os servidores de entrada e de saída.")
            return MailAccount(
                id ?: str("id").ifEmpty { UUID.randomUUID().toString() },
                email, str("name"), str("username").ifEmpty { email }, str("provider").ifEmpty { "outro" },
                imapHost, num("imapPort", 993), sec("imapSecurity", "ssl"),
                smtpHost, num("smtpPort", 465), sec("smtpSecurity", "ssl")
            )
        }
    }
}

/**
 * Palavras-passe das contas de correio, cifradas com uma chave AES/GCM que vive no Android Keystore
 * (a chave nunca sai do aparelho). Nada disto passa pelo JavaScript depois de guardado.
 */
private object MailVault {
    private const val ALIAS = "nothing_mail_vault"

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    fun encrypt(plain: String): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key())
        val ct = c.doFinal(plain.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(c.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP)
    }

    fun decrypt(stored: String): String? = try {
        val parts = stored.split(":")
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)))
        String(c.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), Charsets.UTF_8)
    } catch (e: Exception) {
        null
    }
}

/** Partes de uma mensagem: corpo em HTML ou texto, imagens embutidas e anexos. */
private class MailBody {
    var html: String? = null
    var text: String? = null
    val leaves = mutableListOf<Part>()
    val inline = mutableMapOf<String, String>()
}

/**
 * Correio NOTHING: IMAP para ler e SMTP para enviar, com as contas da própria pessoa.
 * Corre tudo numa linha de execução própria e responde com mensagens em português.
 */
class MailModule : Module() {

    private val ctx: Context
        get() = appContext.reactContext ?: throw MailError("CONTEXTO", "O correio não está pronto. Feche e volte a abrir a app.")

    private val pool: ExecutorService = Executors.newFixedThreadPool(3, ThreadFactory { r ->
        Thread {
            // O JavaMail procura os fornecedores IMAP e SMTP pelo carregador de classes da linha de execução.
            Thread.currentThread().contextClassLoader = MailModule::class.java.classLoader
            r.run()
        }.apply { name = "nothing-mail"; isDaemon = true }
    })
    private val stores = ConcurrentHashMap<String, Store>()
    private val locks = ConcurrentHashMap<String, Any>()
    private val roleCache = ConcurrentHashMap<String, Map<String, String>>()

    private val prefs get() = ctx.getSharedPreferences("nothing_mail", Context.MODE_PRIVATE)

    // ---------- contas ----------

    private fun accounts(): List<MailAccount> {
        val raw = prefs.getString("accounts", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { runCatching { MailAccount.fromJson(arr.getJSONObject(it)) }.getOrNull() }
        } catch (e: Exception) {
            emptyList()
        }
    }

    private fun writeAccounts(list: List<MailAccount>) {
        val arr = JSONArray()
        list.forEach { arr.put(it.toJson()) }
        prefs.edit().putString("accounts", arr.toString()).apply()
    }

    private fun account(id: String): MailAccount =
        accounts().firstOrNull { it.id == id } ?: throw MailError("SEM_CONTA", "Esta conta já não existe neste telefone. Junte-a de novo.")

    private fun password(id: String): String =
        prefs.getString("pw_$id", null)?.let { MailVault.decrypt(it) }
            ?: throw MailError("SEM_SENHA", "Falta a palavra-passe desta conta. Abra Contas, toque na conta e escreva-a de novo.")

    private fun lockFor(id: String): Any = locks.getOrPut(id) { Any() }

    // ---------- ligações ----------

    private fun imapProtocol(a: MailAccount) = if (a.imapSecurity == "ssl") "imaps" else "imap"
    private fun smtpProtocol(a: MailAccount) = if (a.smtpSecurity == "ssl") "smtps" else "smtp"

    private fun imapProps(a: MailAccount): Properties {
        val p = Properties()
        val proto = imapProtocol(a)
        p.setProperty("mail.store.protocol", proto)
        p.setProperty("mail.$proto.host", a.imapHost)
        p.setProperty("mail.$proto.port", a.imapPort.toString())
        p.setProperty("mail.$proto.connectiontimeout", "15000")
        p.setProperty("mail.$proto.timeout", "30000")
        p.setProperty("mail.$proto.ssl.checkserveridentity", "true")
        if (a.imapSecurity == "starttls") {
            p.setProperty("mail.imap.starttls.enable", "true")
            p.setProperty("mail.imap.starttls.required", "true")
        }
        p.setProperty("mail.mime.address.strict", "false")
        p.setProperty("mail.mime.decodetext.strict", "false")
        p.setProperty("mail.mime.decodefilename", "true")
        return p
    }

    private fun smtpProps(a: MailAccount): Properties {
        val p = Properties()
        val proto = smtpProtocol(a)
        p.setProperty("mail.transport.protocol", proto)
        p.setProperty("mail.from", a.email)
        p.setProperty("mail.$proto.host", a.smtpHost)
        p.setProperty("mail.$proto.port", a.smtpPort.toString())
        p.setProperty("mail.$proto.auth", "true")
        p.setProperty("mail.$proto.localhost", "localhost")
        p.setProperty("mail.$proto.connectiontimeout", "15000")
        p.setProperty("mail.$proto.timeout", "30000")
        p.setProperty("mail.$proto.ssl.checkserveridentity", "true")
        if (a.smtpSecurity == "starttls") {
            p.setProperty("mail.smtp.starttls.enable", "true")
            p.setProperty("mail.smtp.starttls.required", "true")
        }
        return p
    }

    private fun connectStore(a: MailAccount, pw: String): Store {
        val s = Session.getInstance(imapProps(a)).getStore(imapProtocol(a))
        s.connect(a.imapHost, a.imapPort, a.username, pw)
        return s
    }

    private fun store(a: MailAccount): Store {
        stores[a.id]?.let { if (it.isConnected) return it; runCatching { it.close() } }
        val s = connectStore(a, password(a.id))
        stores[a.id] = s
        return s
    }

    private fun drop(id: String) {
        stores.remove(id)?.let { runCatching { it.close() } }
    }

    /** Faz uma operação com a conta ligada; se a ligação caiu entretanto, liga de novo uma vez. */
    private fun <T> withStore(id: String, op: (MailAccount, Store) -> T): T {
        val a = account(id)
        synchronized(lockFor(id)) {
            return try {
                op(a, store(a))
            } catch (e: Exception) {
                if (e is MailError || e is AuthenticationFailedException || e is FolderNotFoundException) throw e
                drop(id)
                op(a, store(a))
            }
        }
    }

    private fun <T> withFolder(store: Store, path: String, mode: Int, op: (Folder) -> T): T {
        val f = store.getFolder(path)
        if (!f.exists()) throw MailError("SEM_PASTA", "A pasta $path já não existe nesta conta.")
        try {
            f.open(mode)
        } catch (e: MessagingException) {
            if (mode == Folder.READ_WRITE) f.open(Folder.READ_ONLY) else throw e
        }
        try {
            return op(f)
        } finally {
            runCatching { if (f.isOpen) f.close(false) }
        }
    }

    // ---------- pastas ----------

    private fun roleOf(f: Folder): String {
        val attrs = ((f as? IMAPFolder)?.attributes ?: emptyArray<String>()).map { it.lowercase() }
        val name = f.fullName.lowercase()
        val leaf = f.name.lowercase()
        return when {
            name == "inbox" -> "inbox"
            "\\sent" in attrs -> "sent"
            "\\drafts" in attrs -> "drafts"
            "\\trash" in attrs -> "trash"
            "\\junk" in attrs -> "junk"
            "\\archive" in attrs -> "archive"
            "\\all" in attrs -> "all"
            "\\flagged" in attrs -> "flagged"
            leaf in setOf("sent", "sent items", "sent mail", "sent messages", "enviados", "itens enviados", "mensagens enviadas", "enviadas") -> "sent"
            leaf in setOf("drafts", "draft", "rascunhos") -> "drafts"
            leaf in setOf("trash", "deleted", "deleted items", "deleted messages", "bin", "lixo", "reciclagem", "itens eliminados", "apagados") -> "trash"
            leaf in setOf("junk", "spam", "junk e-mail", "junk email", "bulk mail", "lixo eletrónico", "lixo electrónico", "correio de lixo") -> "junk"
            leaf in setOf("archive", "archives", "arquivo", "arquivados") -> "archive"
            else -> ""
        }
    }

    private fun roles(a: MailAccount, store: Store): Map<String, String> {
        roleCache[a.id]?.let { return it }
        val out = mutableMapOf<String, String>()
        store.defaultFolder.list("*").forEach { f ->
            val r = runCatching { roleOf(f) }.getOrDefault("")
            if (r.isNotEmpty() && r !in out) out[r] = f.fullName
        }
        roleCache[a.id] = out
        return out
    }

    private fun listFolders(id: String): List<Map<String, Any?>> = withStore(id) { a, store ->
        val all = store.defaultFolder.list("*")
        val rolesFound = mutableMapOf<String, String>()
        val out = all.filter { runCatching { (it.type and Folder.HOLDS_MESSAGES) != 0 }.getOrDefault(false) }
            .take(80)
            .map { f ->
                val role = runCatching { roleOf(f) }.getOrDefault("")
                if (role.isNotEmpty() && role !in rolesFound) rolesFound[role] = f.fullName
                val unread = if (role == "inbox" || role == "" || role == "archive") runCatching { f.unreadMessageCount }.getOrDefault(-1) else -1
                mapOf("path" to f.fullName, "name" to f.name, "role" to role, "unread" to unread, "separator" to runCatching { f.separator.toString() }.getOrDefault("/"))
            }
        roleCache[a.id] = rolesFound
        out
    }

    // ---------- mensagens ----------

    private fun person(addr: javax.mail.Address?): Map<String, Any?>? {
        val ia = addr as? InternetAddress ?: return addr?.let { mapOf("name" to "", "address" to it.toString()) }
        return mapOf("name" to (ia.personal ?: ""), "address" to (ia.address ?: ""))
    }

    private fun people(list: Array<javax.mail.Address>?): List<Map<String, Any?>> = list?.mapNotNull { person(it) } ?: emptyList()

    private fun header(m: Message, uid: Long): Map<String, Any?> {
        val date = runCatching { m.receivedDate ?: m.sentDate }.getOrNull()
        return mapOf(
            "uid" to uid.toDouble(),
            "from" to person(runCatching { m.from?.firstOrNull() }.getOrNull()),
            "to" to people(runCatching { m.getRecipients(Message.RecipientType.TO) }.getOrNull()).take(3),
            "subject" to (runCatching { m.subject }.getOrNull() ?: ""),
            "date" to (date?.time?.toDouble() ?: 0.0),
            "seen" to runCatching { m.isSet(Flags.Flag.SEEN) }.getOrDefault(true),
            "flagged" to runCatching { m.isSet(Flags.Flag.FLAGGED) }.getOrDefault(false),
            "answered" to runCatching { m.isSet(Flags.Flag.ANSWERED) }.getOrDefault(false),
            "hasAttachments" to runCatching { m.isMimeType("multipart/mixed") }.getOrDefault(false)
        )
    }

    private fun listMessages(id: String, path: String, page: Int, pageSize: Int): Map<String, Any?> = withStore(id) { _, store ->
        withFolder(store, path, Folder.READ_ONLY) { f ->
            val total = f.messageCount
            val size = pageSize.coerceIn(5, 100)
            val end = total - page.coerceAtLeast(0) * size
            if (end < 1) return@withFolder mapOf("total" to total, "unread" to runCatching { f.unreadMessageCount }.getOrDefault(0), "items" to emptyList<Any>())
            val start = maxOf(1, end - size + 1)
            val msgs = f.getMessages(start, end)
            val fp = FetchProfile()
            fp.add(FetchProfile.Item.ENVELOPE)
            fp.add(FetchProfile.Item.FLAGS)
            fp.add(FetchProfile.Item.CONTENT_INFO)
            fp.add(UIDFolder.FetchProfileItem.UID)
            f.fetch(msgs, fp)
            val uf = f as UIDFolder
            val items = msgs.reversed().mapNotNull { m -> runCatching { header(m, uf.getUID(m)) }.getOrNull() }
            mapOf("total" to total, "unread" to runCatching { f.unreadMessageCount }.getOrDefault(0), "items" to items)
        }
    }

    private fun readAll(input: InputStream, limit: Int): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var n = input.read(buf)
        while (n >= 0 && out.size() < limit) {
            out.write(buf, 0, n)
            n = input.read(buf)
        }
        return out.toByteArray()
    }

    private fun textOf(p: Part): String {
        return try {
            when (val c = p.content) {
                is String -> c
                is InputStream -> String(readAll(c, 2_000_000), Charsets.UTF_8)
                else -> c?.toString() ?: ""
            }
        } catch (e: Exception) {
            // Conjunto de caracteres desconhecido: lê os bytes como UTF-8.
            runCatching { String(readAll(p.inputStream, 2_000_000), Charsets.UTF_8) }.getOrDefault("")
        }
    }

    private fun fileName(p: Part): String? = runCatching { p.fileName }.getOrNull()?.let {
        runCatching { MimeUtility.decodeText(it) }.getOrDefault(it)
    }

    private fun walk(p: Part, b: MailBody, depth: Int = 0) {
        if (depth > 12) return
        val disp = runCatching { p.disposition }.getOrNull()?.lowercase()
        val name = fileName(p)
        val isAttachment = disp == "attachment" || name != null
        when {
            p.isMimeType("multipart/*") -> {
                val mp = runCatching { p.content as? Multipart }.getOrNull() ?: return
                for (i in 0 until mp.count) walk(mp.getBodyPart(i), b, depth + 1)
            }
            p.isMimeType("text/html") && !isAttachment -> {
                val t = textOf(p)
                b.html = if (b.html == null) t else b.html + t
            }
            p.isMimeType("text/plain") && !isAttachment -> {
                val t = textOf(p)
                b.text = if (b.text == null) t else b.text + "\n\n" + t
            }
            else -> {
                b.leaves.add(p)
                val cid = (p as? MimeBodyPart)?.contentID?.trim()?.removePrefix("<")?.removeSuffix(">")
                val size = runCatching { p.size }.getOrDefault(-1)
                if (cid != null && p.isMimeType("image/*") && size in 0..400_000) {
                    runCatching {
                        val bytes = readAll(p.inputStream, 600_000)
                        val type = p.contentType.substringBefore(';').trim().lowercase()
                        b.inline[cid] = "data:$type;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
                    }
                }
            }
        }
    }

    private fun sanitize(html: String): String {
        var h = if (html.length > 1_500_000) html.substring(0, 1_500_000) else html
        h = h.replace(Regex("(?is)<script\\b.*?</script\\s*>"), "")
        h = h.replace(Regex("(?is)<script\\b[^>]*>"), "")
        h = h.replace(Regex("(?i)</?(iframe|object|embed|applet|frameset|frame|form|base|meta|link)\\b[^>]*>"), "")
        h = h.replace(Regex("(?i)\\son[a-z]+\\s*=\\s*(\"[^\"]*\"|'[^']*'|[^\\s>]+)"), "")
        h = h.replace(Regex("(?i)(href|src|action)\\s*=\\s*([\"']?)\\s*(javascript|vbscript):"), "$1=$2#")
        return h
    }

    private fun getMessage(id: String, path: String, uid: Long): Map<String, Any?> = withStore(id) { _, store ->
        withFolder(store, path, Folder.READ_WRITE) { f ->
            val m = (f as UIDFolder).getMessageByUID(uid) ?: throw MailError("SEM_MENSAGEM", "Esta mensagem já não existe no servidor.")
            val b = MailBody()
            walk(m, b)
            if (f.mode == Folder.READ_WRITE) runCatching { if (!m.isSet(Flags.Flag.SEEN)) m.setFlag(Flags.Flag.SEEN, true) }
            var html = b.html?.let { sanitize(it) }
            b.inline.forEach { (cid, uri) -> html = html?.replace("cid:$cid", uri) }
            val remote = html?.let { Regex("(?i)(src|background)\\s*=\\s*[\"']?\\s*https?:|url\\(\\s*[\"']?\\s*https?:").containsMatchIn(it) } ?: false
            val atts = b.leaves.mapIndexedNotNull { i, p ->
                val disp = runCatching { p.disposition }.getOrNull()?.lowercase()
                val name = fileName(p)
                if (name == null && disp != "attachment" && !p.isMimeType("message/rfc822")) return@mapIndexedNotNull null
                mapOf(
                    "index" to i,
                    "name" to (name ?: if (p.isMimeType("message/rfc822")) "mensagem.eml" else "anexo"),
                    "size" to runCatching { p.size.toDouble() }.getOrDefault(-1.0),
                    "mime" to runCatching { p.contentType.substringBefore(';').trim().lowercase() }.getOrDefault("application/octet-stream")
                )
            }
            val mm = m as? MimeMessage
            val date = runCatching { m.sentDate ?: m.receivedDate }.getOrNull()
            mapOf(
                "uid" to uid.toDouble(),
                "subject" to (runCatching { m.subject }.getOrNull() ?: ""),
                "from" to person(runCatching { m.from?.firstOrNull() }.getOrNull()),
                "replyTo" to people(runCatching { m.replyTo }.getOrNull()),
                "to" to people(runCatching { m.getRecipients(Message.RecipientType.TO) }.getOrNull()),
                "cc" to people(runCatching { m.getRecipients(Message.RecipientType.CC) }.getOrNull()),
                "date" to (date?.time?.toDouble() ?: 0.0),
                "flagged" to runCatching { m.isSet(Flags.Flag.FLAGGED) }.getOrDefault(false),
                "html" to html,
                "text" to b.text,
                "hasRemote" to remote,
                "attachments" to atts,
                "messageId" to runCatching { mm?.messageID }.getOrNull(),
                "references" to runCatching { m.getHeader("References")?.firstOrNull() }.getOrNull()
            )
        }
    }

    private fun byUids(f: Folder, uids: List<Double>): Array<Message> {
        val list = (f as UIDFolder).getMessagesByUID(uids.map { it.toLong() }.toLongArray())
        return list.filterNotNull().toTypedArray()
    }

    private fun setFlag(id: String, path: String, uids: List<Double>, flag: Flags.Flag, value: Boolean): Boolean = withStore(id) { _, store ->
        withFolder(store, path, Folder.READ_WRITE) { f ->
            if (f.mode != Folder.READ_WRITE) throw MailError("SO_LEITURA", "Esta pasta só permite leitura.")
            val msgs = byUids(f, uids)
            if (msgs.isNotEmpty()) f.setFlags(msgs, Flags(flag), value)
            true
        }
    }

    private fun moveIn(store: Store, f: Folder, msgs: Array<Message>, target: String) {
        val dest = store.getFolder(target)
        if (!dest.exists()) throw MailError("SEM_PASTA", "A pasta de destino já não existe nesta conta.")
        val imap = store as? IMAPStore
        if (imap != null && imap.hasCapability("MOVE") && f is IMAPFolder) {
            f.moveMessages(msgs, dest)
        } else {
            f.copyMessages(msgs, dest)
            f.setFlags(msgs, Flags(Flags.Flag.DELETED), true)
            if (imap != null && imap.hasCapability("UIDPLUS") && f is IMAPFolder) f.expunge(msgs) else f.expunge()
        }
    }

    private fun move(id: String, path: String, uids: List<Double>, target: String): Boolean = withStore(id) { _, store ->
        withFolder(store, path, Folder.READ_WRITE) { f ->
            if (f.mode != Folder.READ_WRITE) throw MailError("SO_LEITURA", "Esta pasta só permite leitura.")
            val msgs = byUids(f, uids)
            if (msgs.isNotEmpty()) moveIn(store, f, msgs, target)
            true
        }
    }

    private fun moveToRole(id: String, path: String, uids: List<Double>, vararg wanted: String): String = withStore(id) { a, store ->
        val r = roles(a, store)
        val target = wanted.firstNotNullOfOrNull { r[it] }
        withFolder(store, path, Folder.READ_WRITE) { f ->
            if (f.mode != Folder.READ_WRITE) throw MailError("SO_LEITURA", "Esta pasta só permite leitura.")
            val msgs = byUids(f, uids)
            if (msgs.isEmpty()) return@withFolder "nada"
            if (wanted.first() == "trash" && (target == null || target == path)) {
                // Já está no lixo (ou a conta não tem lixo): apaga de vez.
                f.setFlags(msgs, Flags(Flags.Flag.DELETED), true)
                val imap = store as? IMAPStore
                if (imap != null && imap.hasCapability("UIDPLUS") && f is IMAPFolder) f.expunge(msgs) else f.expunge()
                return@withFolder "apagada"
            }
            if (target == null) throw MailError("SEM_ARQUIVO", "Esta conta não tem pasta de arquivo. Pode mover a mensagem para outra pasta.")
            if (target == path) return@withFolder "nada"
            moveIn(store, f, msgs, target)
            target
        }
    }

    // ---------- envio ----------

    private fun addresses(v: Any?): Array<InternetAddress> {
        val s = when (v) {
            is String -> v
            is List<*> -> v.filterIsInstance<String>().joinToString(",")
            else -> ""
        }.replace(';', ',').trim()
        if (s.isEmpty()) return emptyArray()
        return try {
            InternetAddress.parse(s, false)
        } catch (e: Exception) {
            throw MailError("ENDERECO", "Há um endereço mal escrito: $s")
        }
    }

    private fun send(id: String, d: Map<String, Any?>): Map<String, Any?> {
        val a = account(id)
        val pw = password(id)
        val to = addresses(d["to"])
        val cc = addresses(d["cc"])
        val bcc = addresses(d["bcc"])
        if (to.isEmpty() && cc.isEmpty() && bcc.isEmpty()) throw MailError("SEM_DESTINO", "Escreva pelo menos um destinatário.")
        val session = Session.getInstance(smtpProps(a))
        val mm = MimeMessage(session)
        mm.setFrom(if (a.name.isNotBlank()) InternetAddress(a.email, a.name, "UTF-8") else InternetAddress(a.email))
        if (to.isNotEmpty()) mm.setRecipients(Message.RecipientType.TO, to.map { it as javax.mail.Address }.toTypedArray())
        if (cc.isNotEmpty()) mm.setRecipients(Message.RecipientType.CC, cc.map { it as javax.mail.Address }.toTypedArray())
        if (bcc.isNotEmpty()) mm.setRecipients(Message.RecipientType.BCC, bcc.map { it as javax.mail.Address }.toTypedArray())
        mm.setSubject((d["subject"] as? String) ?: "", "UTF-8")
        val body = (d["body"] as? String) ?: ""
        val html = d["html"] as? String
        if (html.isNullOrBlank()) {
            mm.setText(body, "UTF-8")
        } else {
            val alt = MimeMultipart("alternative")
            alt.addBodyPart(MimeBodyPart().apply { setText(body, "UTF-8") })
            alt.addBodyPart(MimeBodyPart().apply { setText(html, "UTF-8", "html") })
            mm.setContent(alt)
        }
        (d["inReplyTo"] as? String)?.takeIf { it.isNotBlank() }?.let { mm.setHeader("In-Reply-To", it) }
        (d["references"] as? String)?.takeIf { it.isNotBlank() }?.let { mm.setHeader("References", it) }
        mm.sentDate = Date()
        mm.saveChanges()
        val t = session.getTransport(smtpProtocol(a))
        try {
            t.connect(a.smtpHost, a.smtpPort, a.username, pw)
            t.sendMessage(mm, mm.allRecipients)
        } finally {
            runCatching { t.close() }
        }
        // O Gmail e o Outlook guardam sozinhos o que sai por SMTP; nos outros guardamos nos Enviados.
        var saved = a.provider == "gmail" || a.provider == "outlook"
        if (!saved) {
            saved = runCatching {
                withStore(id) { acc, store ->
                    val sent = roles(acc, store)["sent"] ?: return@withStore false
                    val f = store.getFolder(sent)
                    mm.setFlag(Flags.Flag.SEEN, true)
                    f.appendMessages(arrayOf(mm))
                    true
                }
            }.getOrDefault(false)
        }
        return mapOf("messageId" to mm.messageID, "savedToSent" to saved)
    }

    // ---------- anexos ----------

    private fun saveAttachment(id: String, path: String, uid: Long, index: Int): Map<String, Any?> = withStore(id) { _, store ->
        withFolder(store, path, Folder.READ_ONLY) { f ->
            val m = (f as UIDFolder).getMessageByUID(uid) ?: throw MailError("SEM_MENSAGEM", "Esta mensagem já não existe no servidor.")
            val b = MailBody()
            walk(m, b)
            val p = b.leaves.getOrNull(index) ?: throw MailError("SEM_ANEXO", "Não encontrei este anexo na mensagem.")
            val name = (fileName(p) ?: "anexo").replace(Regex("[\\\\/:*?\"<>|]"), "_")
            val mime = runCatching { p.contentType.substringBefore(';').trim().lowercase() }.getOrDefault("application/octet-stream")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                    put(MediaStore.MediaColumns.MIME_TYPE, mime)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NOTHING")
                }
                val resolver = ctx.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw MailError("GUARDAR", "Não consegui guardar o anexo nas Transferências.")
                val out = resolver.openOutputStream(uri) ?: throw MailError("GUARDAR", "Não consegui guardar o anexo nas Transferências.")
                out.use { o -> p.inputStream.use { it.copyTo(o) } }
                mapOf("uri" to uri.toString(), "name" to name, "mime" to mime, "place" to "Transferências/NOTHING")
            } else {
                val dir = File(ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: ctx.filesDir, "NOTHING").apply { mkdirs() }
                val file = File(dir, name)
                FileOutputStream(file).use { o -> p.inputStream.use { it.copyTo(o) } }
                mapOf("uri" to Uri.fromFile(file).toString(), "name" to name, "mime" to mime, "place" to file.absolutePath)
            }
        }
    }

    private fun openFile(uri: String, mime: String): Boolean {
        val i = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(Uri.parse(uri), mime.ifBlank { "*/*" })
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            val act = appContext.currentActivity
            if (act != null) act.startActivity(i) else ctx.startActivity(i)
            true
        } catch (e: Exception) {
            false
        }
    }

    // ---------- erros ----------

    private fun describe(e: Throwable): Pair<String, String> {
        var c: Throwable? = e
        var depth = 0
        while (c != null && depth < 10) {
            when (c) {
                is MailError -> return c.code to (c.message ?: "Erro no correio.")
                is AuthenticationFailedException -> return "AUTENTICACAO" to "O servidor recusou o endereço ou a palavra-passe. No Gmail, Yahoo e iCloud tem de usar uma palavra-passe de aplicação, não a palavra-passe normal."
                is SendFailedException -> {
                    val bad = c.invalidAddresses?.joinToString(", ") { it.toString() }
                    return "ENVIO" to (if (!bad.isNullOrBlank()) "O servidor recusou estes destinatários: $bad." else "O servidor recusou a mensagem. Confirme os destinatários e tente de novo.")
                }
                is FolderNotFoundException -> return "SEM_PASTA" to "A pasta já não existe nesta conta. Actualize a lista de pastas."
                is UnknownHostException -> return "SERVIDOR" to "Não encontrei o servidor. Confirme o nome do servidor e a ligação à Internet."
                is SocketTimeoutException -> return "TEMPO" to "O servidor demorou demasiado a responder. Confirme a ligação à Internet e tente de novo."
                is SSLException -> return "SEGURANCA" to "A ligação segura falhou. Confirme a porta e o tipo de segurança (SSL ou STARTTLS)."
                is ConnectException -> return "LIGACAO" to "Não consegui ligar ao servidor. Confirme o servidor, a porta e a ligação à Internet."
                is MailConnectException -> return "LIGACAO" to "Não consegui ligar a ${c.host}:${c.port}. Confirme o servidor, a porta e a ligação à Internet."
            }
            val next = if (c is MessagingException) (c.nextException ?: c.cause) else c.cause
            if (next === c) break
            c = next
            depth++
        }
        return "CORREIO" to "O servidor de correio devolveu um erro. Tente de novo dentro de alguns minutos."
    }

    private fun job(promise: Promise, block: () -> Any?) {
        try {
            pool.execute {
                try {
                    promise.resolve(block())
                } catch (e: Throwable) {
                    val (code, msg) = describe(e)
                    promise.reject(code, msg, null)
                }
            }
        } catch (e: Exception) {
            promise.reject("OCUPADO", "O correio está ocupado. Tente de novo.", null)
        }
    }

    override fun definition() = ModuleDefinition {
        Name("PontoMail")

        Function("available") { true }

        AsyncFunction("listAccounts") { promise: Promise ->
            job(promise) { accounts().map { it.summary() + mapOf("hasPassword" to prefs.contains("pw_${it.id}")) } }
        }

        AsyncFunction("testAccount") { config: Map<String, Any?>, password: String, promise: Promise ->
            job(promise) {
                val a = MailAccount.fromMap(config, "teste")
                if (password.isEmpty()) throw MailError("SEM_SENHA", "Escreva a palavra-passe.")
                val s = connectStore(a, password)
                val inbox = try {
                    s.getFolder("INBOX").let { f -> runCatching { f.messageCount }.getOrDefault(-1) }
                } finally {
                    runCatching { s.close() }
                }
                val session = Session.getInstance(smtpProps(a))
                val t = session.getTransport(smtpProtocol(a))
                try {
                    t.connect(a.smtpHost, a.smtpPort, a.username, password)
                } finally {
                    runCatching { t.close() }
                }
                mapOf("ok" to true, "inbox" to inbox)
            }
        }

        AsyncFunction("saveAccount") { config: Map<String, Any?>, password: String, promise: Promise ->
            job(promise) {
                val existing = (config["id"] as? String)?.takeIf { it.isNotBlank() }
                val a = MailAccount.fromMap(config, existing)
                val list = accounts().filter { it.id != a.id }
                if (list.any { it.email.equals(a.email, ignoreCase = true) && it.id != a.id }) throw MailError("REPETIDA", "Esta conta já está ligada.")
                if (password.isNotEmpty()) prefs.edit().putString("pw_${a.id}", MailVault.encrypt(password)).apply()
                else if (!prefs.contains("pw_${a.id}")) throw MailError("SEM_SENHA", "Escreva a palavra-passe.")
                writeAccounts(list + a)
                drop(a.id)
                roleCache.remove(a.id)
                a.summary()
            }
        }

        AsyncFunction("updatePassword") { id: String, password: String, promise: Promise ->
            job(promise) {
                val a = account(id)
                if (password.isEmpty()) throw MailError("SEM_SENHA", "Escreva a palavra-passe.")
                val s = connectStore(a, password)
                runCatching { s.close() }
                prefs.edit().putString("pw_$id", MailVault.encrypt(password)).apply()
                drop(id)
                true
            }
        }

        AsyncFunction("removeAccount") { id: String, promise: Promise ->
            job(promise) {
                drop(id)
                roleCache.remove(id)
                writeAccounts(accounts().filter { it.id != id })
                prefs.edit().remove("pw_$id").apply()
                true
            }
        }

        AsyncFunction("listFolders") { id: String, promise: Promise ->
            job(promise) { listFolders(id) }
        }

        AsyncFunction("listMessages") { id: String, path: String, page: Int, pageSize: Int, promise: Promise ->
            job(promise) { listMessages(id, path, page, pageSize) }
        }

        AsyncFunction("getMessage") { id: String, path: String, uid: Double, promise: Promise ->
            job(promise) { getMessage(id, path, uid.toLong()) }
        }

        AsyncFunction("send") { id: String, draft: Map<String, Any?>, promise: Promise ->
            job(promise) { send(id, draft) }
        }

        AsyncFunction("markSeen") { id: String, path: String, uids: List<Double>, seen: Boolean, promise: Promise ->
            job(promise) { setFlag(id, path, uids, Flags.Flag.SEEN, seen) }
        }

        AsyncFunction("flag") { id: String, path: String, uids: List<Double>, flagged: Boolean, promise: Promise ->
            job(promise) { setFlag(id, path, uids, Flags.Flag.FLAGGED, flagged) }
        }

        AsyncFunction("move") { id: String, path: String, uids: List<Double>, target: String, promise: Promise ->
            job(promise) { move(id, path, uids, target) }
        }

        AsyncFunction("archive") { id: String, path: String, uids: List<Double>, promise: Promise ->
            job(promise) { moveToRole(id, path, uids, "archive", "all") }
        }

        AsyncFunction("delete") { id: String, path: String, uids: List<Double>, promise: Promise ->
            job(promise) { moveToRole(id, path, uids, "trash") }
        }

        AsyncFunction("saveAttachment") { id: String, path: String, uid: Double, index: Int, promise: Promise ->
            job(promise) { saveAttachment(id, path, uid.toLong(), index) }
        }

        AsyncFunction("openFile") { uri: String, mime: String ->
            openFile(uri, mime)
        }.runOnQueue(Queues.MAIN)

        AsyncFunction("copyText") { text: String ->
            val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            if (cm == null) false else {
                cm.setPrimaryClip(ClipData.newPlainText("NOTHING", text))
                true
            }
        }.runOnQueue(Queues.MAIN)

        OnDestroy {
            val open = stores.values.toList()
            stores.clear()
            Thread { open.forEach { runCatching { it.close() } } }.start()
            pool.shutdown()
        }
    }
}
