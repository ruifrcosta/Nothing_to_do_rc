package expo.modules.ponto

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.VpnService
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Ponte do bloqueio de anúncios (ecrã launcher/adblock): autorização da VPN pelo diálogo do Android,
 * ligar e desligar, listas, permitidos, servidor DNS, contadores e a consulta usada pelas WebViews do NOTHING.
 * O trabalho fica em AdBlock (AdBlockVpnService.kt); aqui só se ligam as funções.
 */
class AdBlockModule : Module() {

    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    private var pending: Promise? = null

    private fun open(i: Intent): Boolean {
        val act = appContext.currentActivity
        return try {
            if (act != null) act.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: ActivityNotFoundException) { false } catch (e: SecurityException) { false }
    }

    /** Mostra o diálogo do Android para autorizar a VPN. Resolve true se a pessoa aceitar (ou já tiver aceitado). */
    private fun prepare(promise: Promise) {
        val intent = try { VpnService.prepare(ctx) } catch (e: Exception) { null }
        if (intent == null) { promise.resolve(VpnService.prepare(ctx) == null); return }
        val act = appContext.currentActivity
        if (act == null) { promise.resolve(false); return }
        pending?.resolve(false)
        pending = promise
        try { act.startActivityForResult(intent, REQUEST) } catch (e: Exception) { pending = null; promise.resolve(false) }
    }

    /** Rede para as actualizações das listas: ligada e sem custo (Wi-Fi ou equivalente), sem contar a própria VPN. */
    @Suppress("DEPRECATION")
    private fun network(): Map<String, Any> {
        var connected = false
        var unmetered = false
        var wifi = false
        try {
            val cm = ctx.getSystemService(ConnectivityManager::class.java)
            for (n in cm.allNetworks) {
                val c = cm.getNetworkCapabilities(n) ?: continue
                if (c.hasTransport(NetworkCapabilities.TRANSPORT_VPN) || !c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) continue
                connected = true
                if (c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)) unmetered = true
                if (c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) wifi = true
            }
        } catch (e: Exception) {}
        return mapOf("connected" to connected, "unmetered" to unmetered, "wifi" to wifi)
    }

    override fun definition() = ModuleDefinition {
        Name("PontoAdBlock")

        Events("onState")

        OnCreate { AdBlock.listener = { m -> try { sendEvent("onState", m) } catch (e: Exception) {} } }
        OnDestroy { AdBlock.listener = null }

        Function("supported") { AdBlock.supported(ctx) }
        Function("isPrepared") { VpnService.prepare(ctx) == null }
        AsyncFunction("prepare") { promise: Promise -> prepare(promise) }.runOnQueue(Queues.MAIN)
        OnActivityResult { _, payload ->
            if (payload.requestCode != REQUEST) return@OnActivityResult
            val p = pending ?: return@OnActivityResult
            pending = null
            p.resolve(payload.resultCode == Activity.RESULT_OK)
        }

        Function("start") { AdBlock.start(ctx) }
        Function("stop") { AdBlock.stop(ctx) }
        Function("status") { AdBlock.status(ctx) }
        Function("stats") { limit: Int -> AdBlock.stats(ctx, limit) }
        Function("resetStats") { AdBlock.resetStats(ctx); true }

        AsyncFunction("writeList") { id: String, text: String -> AdBlock.writeList(ctx, id, text) }
        AsyncFunction("removeList") { id: String -> AdBlock.removeList(ctx, id) }
        AsyncFunction("setLists") { ids: List<String> -> AdBlock.setLists(ctx, ids) }
        AsyncFunction("setAllowlist") { domains: List<String> -> AdBlock.setAllowlist(ctx, domains) }
        Function("getAllowlist") { AdBlock.allowlist(ctx) }
        Function("setUpstream") { key: String ->
            val k = if (key in listOf("sistema", "cloudflare", "quad9", "adguard", "familia")) key else "sistema"
            AdBlock.prefs(ctx).edit().putString("dns", k).apply()
            k
        }
        Function("setMode") { mode: String ->
            val m = if (mode == "nxdomain") "nxdomain" else "zero"
            AdBlock.prefs(ctx).edit().putString("modo", m).apply()
            m
        }
        Function("isBlocked") { host: String -> AdBlock.isBlocked(ctx, host) }

        Function("network") { network() }
        Function("openVpnSettings") { open(Intent(Settings.ACTION_VPN_SETTINGS)) || open(Intent(Settings.ACTION_WIRELESS_SETTINGS)) }
        Function("openNetworkSettings") { open(Intent(Settings.ACTION_WIRELESS_SETTINGS)) || open(Intent(Settings.ACTION_SETTINGS)) }
        Function("requestTile") { AdBlockTile.request(ctx) }
    }

    companion object {
        private const val REQUEST = 7413
    }
}
