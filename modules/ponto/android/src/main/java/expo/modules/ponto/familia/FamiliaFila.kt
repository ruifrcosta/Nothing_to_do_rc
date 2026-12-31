package expo.modules.ponto.familia

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Fila do serviço da Família: posições, bateria, avisos de lugares, pausas e pedidos de mais tempo, guardados até o
 * JavaScript os cifrar e enviar (packages/services/familia/familia.ts, processarPendentes). Só no armazenamento
 * privado da app; no máximo 200 entradas (as mais antigas saem). As posições antigas não servem: a app envia só a
 * mais recente.
 */
object FamiliaFila {
    private const val PREFS = "nothing_familia"
    private const val FILA = "fila"
    private const val MAX = 200
    private val trinco = Any()

    fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Quem ouve no JavaScript (FamiliaModule): avisado a cada entrada nova. */
    @Volatile var ouvinte: ((Int) -> Unit)? = null

    fun juntar(ctx: Context, o: JSONObject) {
        val n: Int
        synchronized(trinco) {
            val a = try { JSONArray(prefs(ctx).getString(FILA, "[]")) } catch (e: Exception) { JSONArray() }
            a.put(o)
            val b = if (a.length() > MAX) JSONArray().also { for (i in a.length() - MAX until a.length()) it.put(a.get(i)) } else a
            prefs(ctx).edit().putString(FILA, b.toString()).apply()
            n = b.length()
        }
        try { ouvinte?.invoke(n) } catch (e: Exception) {}
    }

    /** Lê e esvazia. */
    fun tirar(ctx: Context): String = synchronized(trinco) {
        val s = prefs(ctx).getString(FILA, "[]") ?: "[]"
        prefs(ctx).edit().putString(FILA, "[]").apply()
        s
    }
}
