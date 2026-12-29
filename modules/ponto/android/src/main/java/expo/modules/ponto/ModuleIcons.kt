package expo.modules.ponto

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager

/**
 * Apps do NOTHING com ícone próprio no telefone. O plugin plugins/withModuleIcons.js junta ao manifesto da app
 * uma <activity-alias> por app do NOTHING (nome <pacote>.m.<id>, categoria LAUNCHER). As das apps com tarefa
 * própria (docs/APPS-REAIS.md) apontam para a actividade da app e vêm ligadas; as outras apontam para a MainActivity
 * e vêm desligadas. Ligar uma faz aparecer esse ícone em qualquer ecrã inicial (Samsung, Huawei, Pixel).
 */
object ModuleIcons {
    private const val SEGMENT = ".m."

    private fun clean(id: String) = id.filter { it in 'a'..'z' || it in '0'..'9' }.take(32)

    private fun component(ctx: Context, id: String) = ComponentName(ctx.packageName, ctx.packageName + SEGMENT + clean(id))

    /** Liga ou desliga o ícone; devolve false se o alias não existe nesta versão da app. */
    fun set(ctx: Context, id: String, on: Boolean): Boolean {
        if (clean(id).isEmpty()) return false
        return try {
            // Desligar é explícito: os alias das apps com tarefa própria vêm ligados no manifesto.
            val state = if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
            ctx.packageManager.setComponentEnabledSetting(component(ctx, id), state, PackageManager.DONT_KILL_APP)
            true
        } catch (e: IllegalArgumentException) {
            false
        } catch (e: SecurityException) {
            false
        }
    }

    @Suppress("DEPRECATION")
    /** Estado de cada ícone: true ligado, false desligado; ids sem alias ficam de fora. */
    fun states(ctx: Context, ids: List<String>): Map<String, Boolean> {
        val pm = ctx.packageManager
        val out = HashMap<String, Boolean>()
        for (id in ids.take(80)) {
            try {
                val c = component(ctx, id)
                val st = pm.getComponentEnabledSetting(c)
                val info = pm.getActivityInfo(c, PackageManager.MATCH_DISABLED_COMPONENTS)
                // DEFAULT segue o manifesto (ligado nas apps com tarefa própria, desligado nas outras).
                out[id] = when (st) {
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
                    PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> info.enabled
                    else -> false
                }
            } catch (e: PackageManager.NameNotFoundException) {
                out.remove(id)
            } catch (e: Exception) {
                out.remove(id)
            }
        }
        return out
    }

    private fun aliasOf(intent: Intent?, ctx: Context): String? {
        val cls = intent?.component?.className ?: return null
        val prefix = ctx.packageName + SEGMENT
        if (!cls.startsWith(prefix)) return null
        return clean(cls.removePrefix(prefix)).ifEmpty { null }
    }

    /** App do NOTHING cujo ícone abriu a actividade, sem a limpar. */
    fun peek(act: Activity?): String? = act?.let { aliasOf(it.intent, it) }

    /** Lê e limpa: depois de aberta, a mesma app não volta a abrir quando o NOTHING regressa à frente. */
    fun consume(act: Activity?): String? {
        if (act == null) return null
        val id = aliasOf(act.intent, act) ?: return null
        try { act.intent = Intent(act.intent).setComponent(ComponentName(act, act.javaClass)) } catch (e: Exception) {}
        return id
    }
}
