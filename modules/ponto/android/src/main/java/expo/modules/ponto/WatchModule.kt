package expo.modules.ponto

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference

/*
 * NOTHING Watch (pasta watch/ do repositório): ligação ao relógio Wear OS pela Data Layer.
 *  telefone para relógio: DataItem /nothing/state com o JSON do estado em "json" e a hora em "t"
 *  relógio para telefone: mensagens /nothing/cmd, recebidas por WatchListenerService
 * Os pedidos de água e de jejum ficam guardados até o JavaScript os ler (takePending), mesmo com a app fechada.
 * Os pedidos de música são feitos logo aqui, sem esperar pelo JavaScript.
 * Só funciona com os serviços Google Play: em telefones sem eles (Huawei recentes) tudo devolve false.
 */
object WatchBridge {
    const val STATE_PATH = "/nothing/state"
    const val CMD_PATH = "/nothing/cmd"
    private const val PREFS = "nothing_watch"
    private const val MAX_PENDING = 200
    private const val MAX_SEEN = 200
    private val lock = Any()

    @Volatile private var module: WeakReference<WatchModule>? = null

    fun attach(m: WatchModule?) { module = m?.let { WeakReference(it) } }

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun playServices(ctx: Context): Boolean = try {
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx) == ConnectionResult.SUCCESS
    } catch (e: Throwable) {
        false
    }

    /** Recebe um pedido do relógio. Ignora repetidos (o relógio reenvia quando não sabe se chegou). */
    fun receive(ctx: Context, raw: String) {
        val cmd = try { JSONObject(raw) } catch (e: Exception) { return }
        val name = cmd.optString("cmd")
        if (name !in setOf("water", "fast_start", "fast_end", "media", "refresh")) return
        val id = cmd.optString("id").take(64)
        synchronized(lock) {
            val p = prefs(ctx)
            val seen = try { JSONArray(p.getString("seen", "[]")) } catch (e: Exception) { JSONArray() }
            for (i in 0 until seen.length()) if (id.isNotEmpty() && seen.optString(i) == id) return
            val nextSeen = JSONArray()
            val start = (seen.length() - MAX_SEEN + 1).coerceAtLeast(0)
            for (i in start until seen.length()) nextSeen.put(seen.optString(i))
            if (id.isNotEmpty()) nextSeen.put(id)
            val edit = p.edit().putString("seen", nextSeen.toString())
            if (name != "media") {
                val pending = try { JSONArray(p.getString("pending", "[]")) } catch (e: Exception) { JSONArray() }
                val clean = JSONObject()
                    .put("id", id)
                    .put("cmd", name)
                    .put("at", cmd.optLong("at", System.currentTimeMillis()))
                if (name == "water") clean.put("ml", cmd.optInt("ml", 250).coerceIn(50, 1000))
                val out = JSONArray()
                val from = (pending.length() - MAX_PENDING + 1).coerceAtLeast(0)
                for (i in from until pending.length()) out.put(pending.optJSONObject(i))
                out.put(clean)
                edit.putString("pending", out.toString())
            }
            edit.apply()
        }
        if (name == "media") {
            val action = when (cmd.optString("action")) {
                "next" -> "next"
                "previous" -> "previous"
                else -> "toggle"
            }
            try { Central.mediaAction(ctx, action) } catch (e: Throwable) {}
        }
        module?.get()?.notifyCommand(name)
    }

    /** Pedidos por tratar, em JSON, e esvazia a lista. */
    fun takePending(ctx: Context): String = synchronized(lock) {
        val p = prefs(ctx)
        val v = p.getString("pending", "[]") ?: "[]"
        p.edit().putString("pending", "[]").apply()
        v
    }

    fun sendState(ctx: Context, json: String, done: (Boolean) -> Unit) {
        if (!playServices(ctx)) { done(false); return }
        try {
            val req = PutDataMapRequest.create(STATE_PATH).apply {
                dataMap.putString("json", json)
                dataMap.putLong("t", System.currentTimeMillis())
            }.asPutDataRequest().setUrgent()
            Wearable.getDataClient(ctx).putDataItem(req)
                .addOnSuccessListener { done(true) }
                .addOnFailureListener { done(false) }
        } catch (e: Throwable) {
            done(false)
        }
    }

    fun nodes(ctx: Context, done: (List<Map<String, Any?>>) -> Unit) {
        if (!playServices(ctx)) { done(emptyList()); return }
        try {
            Wearable.getNodeClient(ctx).connectedNodes
                .addOnSuccessListener { list ->
                    done(list.map { mapOf("id" to it.id, "name" to it.displayName, "nearby" to it.isNearby) })
                }
                .addOnFailureListener { done(emptyList()) }
        } catch (e: Throwable) {
            done(emptyList())
        }
    }
}

class WatchModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    fun notifyCommand(name: String) {
        try { sendEvent("onCommand", mapOf("cmd" to name, "at" to System.currentTimeMillis().toDouble())) } catch (e: Throwable) {}
    }

    override fun definition() = ModuleDefinition {
        Name("PontoWatch")
        Events("onCommand")

        OnCreate { WatchBridge.attach(this@WatchModule) }
        OnDestroy { WatchBridge.attach(null) }

        Function("isSupported") { WatchBridge.playServices(ctx) }

        Function("takePending") { WatchBridge.takePending(ctx) }

        AsyncFunction("sendState") { json: String, promise: Promise ->
            if (json.length > 90_000) { promise.resolve(false); return@AsyncFunction }
            WatchBridge.sendState(ctx, json) { ok -> promise.resolve(ok) }
        }

        AsyncFunction("nodes") { promise: Promise ->
            WatchBridge.nodes(ctx) { list -> promise.resolve(list) }
        }
    }
}
