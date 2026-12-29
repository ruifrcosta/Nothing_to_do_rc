package expo.modules.ponto.centro

import android.Manifest
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.wifi.WifiManager
import android.nfc.NfcAdapter
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import expo.modules.ponto.Central
import expo.modules.ponto.MediaListener
import java.util.concurrent.ConcurrentHashMap

/**
 * Ligação do centro próprio ao Android: lê as notificações (pelo MediaListener, com o acesso às notificações)
 * e o estado dos controlos (Central.state), e faz o que cada controlo pode fazer segundo a tabela
 * de CentroLogica.kt. Nada aqui pede root nem usa APIs privadas.
 */
object CentroSistema {

    /** O que aconteceu ao tocar num controlo: ABRIU um ecrã do Android (o centro fecha), MUDOU no sítio, ou NADA. */
    enum class Efeito { ABRIU, MUDOU, NADA }

    private val nomes = ConcurrentHashMap<String, String>()

    fun nomeApp(ctx: Context, pkg: String): String = nomes[pkg] ?: try {
        val pm = ctx.packageManager
        @Suppress("DEPRECATION") val l = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        nomes[pkg] = l
        l
    } catch (e: Throwable) { pkg }

    // ---------------------------------------------------------------- bloqueio

    fun bloqueado(ctx: Context): Boolean =
        (ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isKeyguardLocked == true

    fun seguro(ctx: Context): Boolean =
        (ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isDeviceSecure == true

    // ---------------------------------------------------------------- notificações

    data class Leitura(
        val acesso: Boolean,
        val grupos: List<GrupoCentro>,
        val sbn: Map<String, StatusBarNotification>,
        val mostrar: Map<String, Mostrar>,
        /** Notificações escondidas por causa do bloqueio seguro. */
        val escondidas: Int,
    )

    private fun template(n: Notification) = n.extras?.getString(Notification.EXTRA_TEMPLATE) ?: ""

    private fun media(n: Notification) = template(n).contains("MediaStyle") || n.extras?.containsKey(Notification.EXTRA_MEDIA_SESSION) == true

    fun ler(ctx: Context, bloqueado: Boolean, seguro: Boolean, conteudo: Boolean): Leitura {
        val svc = MediaListener.instance ?: return Leitura(false, emptyList(), emptyMap(), emptyMap(), 0)
        val lista = try { svc.activeNotifications } catch (e: Throwable) { null } ?: return Leitura(true, emptyList(), emptyMap(), emptyMap(), 0)
        val ranking = try { svc.currentRanking } catch (e: Throwable) { null }
        val r = NotificationListenerService.Ranking()
        val sbns = HashMap<String, StatusBarNotification>()
        val mostrar = HashMap<String, Mostrar>()
        val itens = ArrayList<ItemCentro>()
        var escondidas = 0
        for (s in lista) {
            val n = s.notification ?: continue
            val ex = n.extras
            var silenciosa = false
            var conversa = n.category == Notification.CATEGORY_MESSAGE || ex?.containsKey(Notification.EXTRA_MESSAGES) == true || template(n).contains("MessagingStyle")
            var override = Bloqueio.SEM_ALTERACAO
            if (ranking != null && ranking.getRanking(s.key, r)) {
                silenciosa = r.isAmbient || r.importance in 1..NotificationManager.IMPORTANCE_LOW
                if (Build.VERSION.SDK_INT >= 30) conversa = conversa || r.isConversation
                override = r.lockscreenVisibilityOverride.let { if (it == android.service.notification.NotificationListenerService.Ranking.VISIBILITY_NO_OVERRIDE) Bloqueio.SEM_ALTERACAO else it }
            }
            val ver = Bloqueio.mostrar(n.visibility, override, bloqueado, seguro, conteudo)
            if (ver == Mostrar.NADA) { escondidas++; continue }
            if (ver == Mostrar.SO_APP) escondidas++
            val titulo = (ex?.getCharSequence(Notification.EXTRA_TITLE_BIG) ?: ex?.getCharSequence(Notification.EXTRA_TITLE))?.toString() ?: ""
            val texto = (ex?.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: ex?.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: ""
            itens.add(ItemCentro(
                chave = s.key,
                pacote = s.packageName,
                app = nomeApp(ctx, s.packageName),
                titulo = titulo,
                texto = texto,
                tempo = s.postTime,
                conversaTitulo = ex?.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString() ?: "",
                conversa = conversa,
                silenciosa = silenciosa,
                continua = (n.flags and Notification.FLAG_ONGOING_EVENT) != 0,
                limpavel = s.isClearable,
                media = media(n),
                resumo = (n.flags and Notification.FLAG_GROUP_SUMMARY) != 0,
                grupoApp = s.groupKey ?: "",
            ))
            sbns[s.key] = s
            mostrar[s.key] = ver
        }
        return Leitura(true, Agrupar.agrupar(itens, ctx.packageName), sbns, mostrar, escondidas)
    }

    // ---------------------------------------------------------------- controlos

    fun aparelho(ctx: Context, estado: Map<String, Any?>): Aparelho {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val nfc = try { NfcAdapter.getDefaultAdapter(ctx) } catch (e: Throwable) { null }
        return Aparelho(
            sdk = Build.VERSION.SDK_INT,
            fabricante = Build.MANUFACTURER ?: "",
            temFlash = ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH),
            temNfc = nfc != null,
            dndAutorizado = nm.isNotificationPolicyAccessGranted,
            escreverDefinicoes = Settings.System.canWrite(ctx),
        )
    }

    fun estado(ctx: Context): Map<String, Any?> = try { Central.state(ctx) } catch (e: Throwable) { emptyMap() }

    /** Ligado (true), desligado (false) ou desconhecido (null). */
    fun ligado(id: String, e: Map<String, Any?>): Boolean? = when (id) {
        "wifi" -> e["wifi"] as? Boolean
        "dados" -> (e["network"] as? String)?.let { if (it == "unknown") null else it == "mobile" }
        "bluetooth" -> e["bluetooth"] as? Boolean
        "lanterna" -> e["torch"] as? Boolean
        "nao_incomodar" -> e["dnd"] as? Boolean
        "rotacao" -> e["autoRotate"] as? Boolean
        "localizacao" -> e["location"] as? Boolean
        "aviao" -> e["airplane"] as? Boolean
        "nfc" -> e["nfc"] as? Boolean
        else -> null
    }

    private fun resolve(ctx: Context, i: Intent): Boolean = try {
        @Suppress("DEPRECATION")
        ctx.packageManager.resolveActivity(i, 0) != null
    } catch (e: Throwable) { false }

    /** Abre o primeiro ecrã que existir neste telefone. */
    fun abrir(ctx: Context, lista: List<Intent>): Boolean {
        for (i in lista) {
            if (!resolve(ctx, i)) continue
            try { ctx.startActivity(Intent(i).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true } catch (e: Throwable) {}
        }
        return false
    }

    private fun painel(acao: String) = Intent(acao)

    private fun chaveDefinicoes(id: String) = when (id) {
        "dados" -> "data"; "lanterna" -> "torch"; "nao_incomodar" -> "dnd"; "rotacao" -> "rotation"
        "localizacao" -> "location"; "aviao" -> "airplane"; "brilho" -> "display"; "volume" -> "sound"
        else -> id
    }

    /** Toque longo: a página das definições ligada ao controlo. */
    fun abrirDefinicoes(ctx: Context, id: String): Boolean = abrir(ctx, Central.settingsIntents(ctx, chaveDefinicoes(id)))

    private fun permitido(ctx: Context, p: String) = ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

    /** Toque num controlo. Segue a tabela de capacidades; o que o Android reserva abre o ecrã do sistema. */
    @Suppress("DEPRECATION", "MissingPermission")
    fun tocar(ctx: Context, id: String, e: Map<String, Any?>): Efeito {
        val a = aparelho(ctx, e)
        val cap = Capacidades.capacidade(id, a)
        val on = ligado(id, e) == true
        when (cap.modo) {
            Modo.INDISPONIVEL -> return Efeito.NADA
            Modo.AUTORIZAR -> return if (abrir(ctx, listOf(when (id) {
                "nao_incomodar" -> Central.dndAccessIntent()
                else -> Central.writeSettingsIntent(ctx)
            }))) Efeito.ABRIU else Efeito.NADA
            else -> {}
        }
        val mudou = when (id) {
            "lanterna" -> Central.torch(ctx, !on)
            "nao_incomodar" -> Central.setDnd(ctx, !on)
            "rotacao" -> Central.setAutoRotate(ctx, !on)
            "wifi" -> if (cap.modo == Modo.DIRECTO) try { (ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).setWifiEnabled(!on) } catch (t: Throwable) { false } else false
            "bluetooth" -> if (cap.modo == Modo.DIRECTO && (Build.VERSION.SDK_INT < 31 || permitido(ctx, Manifest.permission.BLUETOOTH_CONNECT))) try {
                val ad: BluetoothAdapter? = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
                if (ad == null) false else if (on) ad.disable() else ad.enable()
            } catch (t: Throwable) { false } else false
            else -> false
        }
        if (mudou) return Efeito.MUDOU
        val ecras: List<Intent> = when (id) {
            "wifi" -> (if (a.temPaineis) listOf(painel(Settings.Panel.ACTION_WIFI)) else emptyList()) + Intent(Settings.ACTION_WIFI_SETTINGS)
            "dados" -> (if (a.temPaineis) listOf(painel(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)) else emptyList()) + Central.settingsIntents(ctx, "data")
            "bluetooth" -> (if (!on) listOf(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) else emptyList()) + Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
            "nfc" -> (if (a.temPaineis) listOf(painel(Settings.Panel.ACTION_NFC)) else emptyList()) + Central.settingsIntents(ctx, "nfc")
            "localizacao", "aviao", "hotspot" -> Central.settingsIntents(ctx, chaveDefinicoes(id))
            else -> Central.settingsIntents(ctx, chaveDefinicoes(id))
        }
        return if (abrir(ctx, ecras)) Efeito.ABRIU else Efeito.NADA
    }
}
