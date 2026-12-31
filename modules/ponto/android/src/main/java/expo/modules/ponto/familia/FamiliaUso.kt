package expo.modules.ponto.familia

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject

/**
 * Tempo de ecrã pelo UsageStatsManager, só com a autorização dada pela própria pessoa em Definições, Acesso de
 * utilização. Lê apenas que app esteve à frente e quando; nunca o conteúdo. Os totais seguem a regra de
 * packages/services/familia/tempo.ts (agregar).
 */
object FamiliaUso {
    fun autorizado(ctx: Context): Boolean = try {
        val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val modo = if (Build.VERSION.SDK_INT >= 29) ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        else @Suppress("DEPRECATION") ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        modo == AppOpsManager.MODE_ALLOWED
    } catch (e: Exception) { false }

    data class Ev(val p: String, val t: Long, val k: Int)

    /** Eventos: 1 app à frente, 2 app atrás, 3 ecrã desligado. */
    fun eventos(ctx: Context, desde: Long, ate: Long): List<Ev> {
        if (!autorizado(ctx)) return emptyList()
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return emptyList()
        val out = ArrayList<Ev>()
        try {
            val evs = usm.queryEvents(desde, ate) ?: return emptyList()
            val e = UsageEvents.Event()
            while (evs.hasNextEvent()) {
                evs.getNextEvent(e)
                val k = when (e.eventType) {
                    UsageEvents.Event.MOVE_TO_FOREGROUND -> 1
                    UsageEvents.Event.MOVE_TO_BACKGROUND -> 2
                    UsageEvents.Event.SCREEN_NON_INTERACTIVE -> 3
                    else -> 0
                }
                if (k != 0) out.add(Ev(e.packageName ?: "", e.timeStamp, k))
            }
        } catch (e: Exception) {}
        return out
    }

    fun eventosJson(ctx: Context, desde: Long, ate: Long): String {
        val a = JSONArray()
        for (e in eventos(ctx, desde, ate)) a.put(JSONObject().put("p", e.p).put("t", e.t).put("k", e.k))
        return a.toString()
    }

    /** Milissegundos à frente por app entre desde e ate (mesma regra de tempo.ts). */
    fun agregar(lista: List<Ev>, desde: Long, ate: Long): Map<String, Long> {
        val out = HashMap<String, Long>()
        fun soma(p: String, a: Long, b: Long) { val x = maxOf(a, desde); val y = minOf(b, ate); if (y > x) out[p] = (out[p] ?: 0L) + (y - x) }
        var actual: String? = null
        var inicio = desde
        var visto = false
        for (e in lista.sortedBy { it.t }) {
            when (e.k) {
                1 -> { val a = actual; if (a != null && a != e.p) soma(a, inicio, e.t); if (a != e.p) { actual = e.p; inicio = e.t } }
                2 -> { if (actual == e.p) { soma(e.p, inicio, e.t); actual = null } else if (actual == null && !visto && e.p.isNotEmpty()) soma(e.p, desde, e.t) }
                3 -> { val a = actual; if (a != null) { soma(a, inicio, e.t); actual = null } }
            }
            visto = true
        }
        actual?.let { soma(it, inicio, ate) }
        return out
    }

    @Volatile private var cacheEm = 0L
    @Volatile private var cache: Map<String, Long> = emptyMap()

    /** Uso de hoje, guardado 20 segundos para não ler o sistema a cada mudança de janela. */
    fun hoje(ctx: Context, agora: Long = System.currentTimeMillis()): Map<String, Long> {
        if (agora - cacheEm < 20_000) return cache
        val cal = java.util.Calendar.getInstance().apply { timeInMillis = agora; set(java.util.Calendar.HOUR_OF_DAY, 0); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0) }
        val desde = cal.timeInMillis
        cache = agregar(eventos(ctx, desde - 3_600_000, agora), desde, agora)
        cacheEm = agora
        return cache
    }

    fun esquecerCache() { cacheEm = 0L }

    /** App à frente agora, pelos eventos dos últimos 30 segundos (reserva sem o serviço de acessibilidade). */
    fun frente(ctx: Context, agora: Long = System.currentTimeMillis()): String? {
        var p: String? = null
        for (e in eventos(ctx, agora - 30_000, agora)) { if (e.k == 1) p = e.p else if ((e.k == 2 && e.p == p) || e.k == 3) p = null }
        return p
    }

    private val categorias = HashMap<String, String>()
    fun categoria(ctx: Context, pacote: String): String = categorias.getOrPut(pacote) {
        try {
            val ai = ctx.packageManager.getApplicationInfo(pacote, 0)
            if (Build.VERSION.SDK_INT >= 26) FamiliaRegras.categoria(ai.category) else if (ai.flags and ApplicationInfo.FLAG_IS_GAME != 0) "jogos" else "outras"
        } catch (e: Exception) { "outras" }
    }

    fun nome(ctx: Context, pacote: String): String = try {
        val pm = ctx.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pacote, 0)).toString()
    } catch (e: Exception) { pacote }

    private fun info(ctx: Context, p: String): JSONObject {
        val cat = try {
            val ai = ctx.packageManager.getApplicationInfo(p, 0)
            if (Build.VERSION.SDK_INT >= 26) ai.category else -1
        } catch (e: Exception) { -1 }
        return JSONObject().put("p", p).put("nome", nome(ctx, p)).put("cat", cat)
    }

    fun appsJson(ctx: Context, pacotesJson: String): String {
        val a = try { JSONArray(pacotesJson) } catch (e: Exception) { JSONArray() }
        val out = JSONArray()
        for (i in 0 until minOf(a.length(), 300)) a.optString(i, null)?.let { out.put(info(ctx, it)) }
        return out.toString()
    }

    /** Apps que abrem pela gaveta (para escolher limites), sem a própria app. */
    fun instaladasJson(ctx: Context): String {
        val pm = ctx.packageManager
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val lista = try {
            if (Build.VERSION.SDK_INT >= 33) pm.queryIntentActivities(i, PackageManager.ResolveInfoFlags.of(0)) else @Suppress("DEPRECATION") pm.queryIntentActivities(i, 0)
        } catch (e: Exception) { emptyList() }
        val out = JSONArray()
        val vistos = HashSet<String>()
        for (r in lista) {
            val p = r.activityInfo?.packageName ?: continue
            if (p == ctx.packageName || !vistos.add(p)) continue
            out.put(info(ctx, p))
        }
        return out.toString()
    }
}
