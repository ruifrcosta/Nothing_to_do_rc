package expo.modules.ponto.centro

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import org.json.JSONObject

/**
 * Escolhas do centro próprio e tema guardado no telefone. O tema fica em SharedPreferences para o centro
 * aparecer com as cores certas logo depois de o telefone arrancar, antes de o JavaScript do NOTHING correr.
 */
object CentroEstado {
    private const val PREFS = "ponto_centro"
    private const val K_LIGADO = "ligado"
    private const val K_TEMA = "tema"
    private const val K_ZONA = "zona"
    private const val K_BLOQUEIO = "bloqueio"
    private const val K_CONTEUDO = "conteudo_bloqueio"
    private const val K_ECRA_COMPLETO = "ecra_completo"

    @Volatile private var temaCache: CentroTema? = null

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun componente(ctx: Context) = ComponentName(ctx, CentroService::class.java)

    /**
     * O serviço existe nesta compilação. A versão para a Play Store e as apps autónomas retiram-no do manifesto
     * (plugins/withPlayPolicy.js e plugins/withSolo.js); aí o centro próprio não existe.
     */
    fun disponivel(ctx: Context): Boolean = try {
        @Suppress("DEPRECATION")
        ctx.packageManager.getServiceInfo(componente(ctx), 0)
        true
    } catch (e: PackageManager.NameNotFoundException) {
        false
    } catch (e: Throwable) {
        false
    }

    /** A pessoa ligou o serviço em Definições, Acessibilidade. */
    fun servicoLigado(ctx: Context): Boolean {
        if (CentroService.instancia != null) return true
        val lista = try {
            Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
        } catch (e: Exception) { null } ?: return false
        val me = componente(ctx)
        return lista.split(':').any { it.equals(me.flattenToString(), true) || it.equals(me.flattenToShortString(), true) }
    }

    fun ligado(ctx: Context): Boolean = prefs(ctx).getBoolean(K_LIGADO, false)

    fun definirLigado(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_LIGADO, on).apply()
    }

    /** toda, esquerda ou direita. */
    fun zona(ctx: Context): String = prefs(ctx).getString(K_ZONA, "toda") ?: "toda"

    /** Puxar no ecrã de bloqueio também abre o centro (sem o conteúdo das notificações, se o bloqueio for seguro). */
    fun noBloqueio(ctx: Context): Boolean = prefs(ctx).getBoolean(K_BLOQUEIO, true)

    /** Mostrar o conteúdo das notificações privadas no bloqueio seguro. Desligado por defeito. */
    fun conteudoNoBloqueio(ctx: Context): Boolean = prefs(ctx).getBoolean(K_CONTEUDO, false)

    /** Em ecrã completo (vídeo, jogos), a margem do topo volta a ser do Android. */
    fun livreEmEcraCompleto(ctx: Context): Boolean = prefs(ctx).getBoolean(K_ECRA_COMPLETO, true)

    /** Muda as escolhas; só os campos presentes mudam. */
    fun definirOpcoes(ctx: Context, m: Map<String, Any?>) {
        val e = prefs(ctx).edit()
        (m["zona"] as? String)?.takeIf { it in setOf("toda", "esquerda", "direita") }?.let { e.putString(K_ZONA, it) }
        (m["noBloqueio"] as? Boolean)?.let { e.putBoolean(K_BLOQUEIO, it) }
        (m["conteudoNoBloqueio"] as? Boolean)?.let { e.putBoolean(K_CONTEUDO, it) }
        (m["livreEmEcraCompleto"] as? Boolean)?.let { e.putBoolean(K_ECRA_COMPLETO, it) }
        e.apply()
    }

    fun opcoes(ctx: Context): Map<String, Any?> = mapOf(
        "zona" to zona(ctx),
        "noBloqueio" to noBloqueio(ctx),
        "conteudoNoBloqueio" to conteudoNoBloqueio(ctx),
        "livreEmEcraCompleto" to livreEmEcraCompleto(ctx),
    )

    // ---------------------------------------------------------------- tema

    /** Tema guardado (ou o de origem do NOTHING). Lido uma vez e guardado em memória. */
    fun tema(ctx: Context): CentroTema {
        temaCache?.let { return it }
        val raw = prefs(ctx).getString(K_TEMA, null)
        val t = if (raw == null) CentroTema.ORIGEM else try { CentroTema.deMapa(jsonParaMapa(JSONObject(raw))) } catch (e: Throwable) { CentroTema.ORIGEM }
        temaCache = t
        return t
    }

    /**
     * Guarda o tema vindo do JavaScript. Devolve true se mudou (quem chama redesenha o centro aberto).
     * Guarda o pacote em bruto, não o resultado, para uma versão nova do centro poder ler campos novos.
     */
    fun definirTema(ctx: Context, m: Map<String, Any?>): Boolean {
        val novo = CentroTema.deMapa(m)
        val json = try { JSONObject(m.filterValues { it != null }).toString() } catch (e: Throwable) { return false }
        val antes = prefs(ctx).getString(K_TEMA, null)
        if (antes == json && temaCache == novo) return false
        prefs(ctx).edit().putString(K_TEMA, json).apply()
        temaCache = novo
        return true
    }

    private fun jsonParaMapa(o: JSONObject): Map<String, Any?> {
        val out = HashMap<String, Any?>()
        val it = o.keys()
        while (it.hasNext()) {
            val k = it.next()
            out[k] = o.opt(k).takeUnless { v -> v == JSONObject.NULL }
        }
        return out
    }

    // ---------------------------------------------------------------- ecrã da acessibilidade

    /** Ecrã da acessibilidade, já no serviço do centro onde o Android o permite. */
    fun intencaoAcessibilidade(ctx: Context): Intent {
        val i = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
        val nome = componente(ctx).flattenToString()
        // Destaca o serviço na lista (Android de origem e One UI); ignorado onde não existe.
        i.putExtra(":settings:fragment_args_key", nome)
        val args = android.os.Bundle().apply { putString(":settings:fragment_args_key", nome) }
        i.putExtra(":settings:show_fragment_args", args)
        if (Build.VERSION.SDK_INT >= 33) i.putExtra(Intent.EXTRA_COMPONENT_NAME, componente(ctx))
        return i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}
