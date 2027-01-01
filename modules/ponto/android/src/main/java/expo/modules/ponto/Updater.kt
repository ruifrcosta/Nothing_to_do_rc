package expo.modules.ponto

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import java.net.HttpURLConnection
import java.net.URL

/**
 * Actualização dentro da app: descarrega o APK novo da página oficial de versões do projecto
 * e entrega-o ao instalador do Android. O Android pede sempre a confirmação da pessoa;
 * a app não instala nada sozinha.
 */
object Updater {
    @Volatile var progress: Int = -1          // 0 a 100 durante a descarga; -1 parado
    @Volatile var state: String = "idle"      // idle, downloading, confirm, installing, done, error
    @Volatile var error: String? = null

    private const val HOST = "github.com"

    /**
     * Origens dos lançamentos do projecto ("dono/repositório"), iguais a RELEASE_SOURCES em packages/core/repos.ts
     * (o teste __tests__/actualizacoes.test.ts confirma). Para mudar de repositório, juntar a origem nova aqui numa
     * versão publicada antes da mudança.
     */
    val SOURCES = listOf("ruifrcosta/Nothing_to_do_rc")

    /** Caminho https://github.com/<origem>/releases/ de uma das origens do projecto. */
    fun projectPath(path: String): Boolean = SOURCES.any { path.startsWith("/$it/releases/") } && !path.contains("..")

    fun versionName(ctx: Context): String = try {
        ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "0"
    } catch (e: Exception) { "0" }

    fun versionCode(ctx: Context): Long = try {
        val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else @Suppress("DEPRECATION") pi.versionCode.toLong()
    } catch (e: Exception) { 0 }

    /**
     * SHA-256 (hexadecimal) de um ficheiro dentro da pasta da app; null se o caminho sair dela ou não se ler.
     * Aceita "file://..." ou o caminho directo.
     */
    fun sha256Of(ctx: Context, path: String): String? = try {
        val f = java.io.File(path.removePrefix("file://")).canonicalFile
        val dentro = listOfNotNull(ctx.filesDir, ctx.cacheDir, ctx.noBackupFilesDir).any { f.path.startsWith(it.canonicalPath + java.io.File.separator) }
        if (!dentro || !f.isFile) null else {
            val md = java.security.MessageDigest.getInstance("SHA-256")
            f.inputStream().use { inp ->
                val buf = ByteArray(1 shl 20)
                while (true) { val n = inp.read(buf); if (n < 0) break; md.update(buf, 0, n) }
            }
            md.digest().joinToString("") { "%02x".format(it) }
        }
    } catch (e: Exception) { null }

    fun canInstall(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 26 || ctx.packageManager.canRequestPackageInstalls()

    /** Só aceita endereços https do GitHub do projecto, para não instalar nada de outra origem. */
    private fun allowed(url: String): Boolean = try {
        val u = URL(url)
        u.protocol == "https" && (u.host == HOST || u.host.endsWith(".githubusercontent.com")) &&
            (u.host != HOST || projectPath(u.path))
    } catch (e: Exception) { false }

    /** Ecrã de confirmação do Android guardado, para abrir a partir da app quando o sistema não o deixa abrir sozinho. */
    @Volatile var pendingConfirm: Intent? = null
    @Volatile private var startedAt = 0L

    /** Abre a confirmação da instalação a partir do ecrã visível (toque do utilizador). */
    fun confirm(ctx: Context, act: android.app.Activity?): Boolean {
        val i = pendingConfirm ?: return false
        return try {
            if (act != null) act.startActivity(i) else ctx.startActivity(Intent(i).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: Exception) { error = "confirmacao"; false }
    }

    fun start(ctx: Context, url: String, sha256: String? = null) {
        val expected = sha256?.lowercase()?.removePrefix("sha256:")?.takeIf { it.length == 64 && it.all { c -> c in '0'..'9' || c in 'a'..'f' } }
        if (!allowed(url)) { state = "error"; error = "origem"; return }
        // Sem SHA-256 confirmado (digest do GitHub ou SHA256SUMS do lançamento) nada é descarregado nem instalado.
        if (expected == null) { state = "error"; error = "sem-resumo"; progress = -1; return }
        // Uma descarga presa (rede caída, instalador que não respondeu) deixa de bloquear novas tentativas ao fim de 10 minutos.
        if ((state == "downloading" || state == "installing") && System.currentTimeMillis() - startedAt < 600000) return
        startedAt = System.currentTimeMillis(); pendingConfirm = null
        state = "downloading"; progress = 0; error = null
        Thread {
            try {
                val pi = ctx.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
                params.setAppPackageName(ctx.packageName)
                if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                val id = pi.createSession(params)
                pi.openSession(id).use { session ->
                    var conn = URL(url).openConnection() as HttpURLConnection
                    conn.instanceFollowRedirects = true
                    conn.connectTimeout = 20000; conn.readTimeout = 30000
                    // O GitHub redirecciona para o armazenamento dos ficheiros; segue até 5 vezes.
                    var hops = 0
                    while (conn.responseCode in 300..399 && hops < 5) {
                        val next = conn.getHeaderField("Location") ?: break
                        if (!allowed(next) && !URL(next).host.endsWith("githubusercontent.com")) throw Exception("origem")
                        conn.disconnect()
                        conn = URL(next).openConnection() as HttpURLConnection
                        conn.connectTimeout = 20000; conn.readTimeout = 30000
                        hops++
                    }
                    if (conn.responseCode != 200) throw Exception("http ${conn.responseCode}")
                    val total = conn.contentLengthLong
                    val md = java.security.MessageDigest.getInstance("SHA-256")
                    session.openWrite("nothing.apk", 0, if (total > 0) total else -1).use { out ->
                        conn.inputStream.use { inp ->
                            val buf = ByteArray(64 * 1024)
                            var done = 0L
                            while (true) {
                                val n = inp.read(buf)
                                if (n < 0) break
                                out.write(buf, 0, n)
                                md.update(buf, 0, n)
                                done += n
                                if (total > 0) progress = ((done * 100) / total).toInt()
                            }
                        }
                        session.fsync(out)
                    }
                    conn.disconnect()
                    // Com o resumo publicado, um ficheiro alterado ou incompleto nunca chega ao instalador.
                    if (md.digest().joinToString("") { "%02x".format(it) } != expected) {
                        session.abandon(); throw Exception("verificacao")
                    }
                    state = "installing"
                    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                    val pending = PendingIntent.getBroadcast(ctx, id, Intent(ctx, UpdateReceiver::class.java).setPackage(ctx.packageName), flags)
                    session.commit(pending.intentSender)
                }
            } catch (e: Exception) {
                state = "error"; error = e.message ?: "falha"; progress = -1
            }
        }.start()
    }
}

/** Recebe o estado da instalação; quando o Android pede confirmação, abre o ecrã dele. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                Updater.state = "confirm"
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                Updater.pendingConfirm = confirm
                // O Android 10 ou superior pode recusar em silêncio abrir ecrãs a partir de um receptor;
                // nesse caso o aviso no ecrã inicial mostra o botão Confirmar instalação.
                try { if (confirm != null) ctx.startActivity(Intent(confirm).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (e: Exception) {}
            }
            PackageInstaller.STATUS_SUCCESS -> { Updater.state = "done"; Updater.progress = 100; Updater.pendingConfirm = null }
            else -> { Updater.pendingConfirm = null; Updater.state = "error"; Updater.error = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "instalacao" }
        }
    }
}
