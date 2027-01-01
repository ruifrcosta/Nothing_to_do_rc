package expo.modules.ponto

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Dados das apps para a gaveta por categorias (docs/GAVETA.md): a categoria que cada app declara ao Android
 * (ApplicationInfo.category, API 26), a data da primeira instalação e se é app do sistema.
 * Usada por launcher/home/gaveta/nativo.ts. Só lê o PackageManager; não pede permissões novas
 * (a lista de apps já vem da consulta ao lançador, que o manifesto declara em <queries>).
 */
class GavetaModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    override fun definition() = ModuleDefinition {
        Name("PontoGaveta")

        Function("version") { 1 }

        AsyncFunction("appMeta") { packages: List<String> -> Gaveta.meta(ctx, packages) }
    }
}

object Gaveta {
    /**
     * Para cada pacote: c (categoria do Android, -1 sem categoria), i (primeira instalação em ms),
     * s (app do sistema). Um pacote que já não existe fica de fora.
     */
    fun meta(ctx: Context, packages: List<String>): Map<String, Map<String, Any>> {
        val pm = ctx.packageManager
        val out = HashMap<String, Map<String, Any>>()
        for (pkg in packages.distinct().take(1000)) {
            try {
                @Suppress("DEPRECATION")
                val info = pm.getPackageInfo(pkg, 0)
                val app = info.applicationInfo
                val cat = if (app != null && Build.VERSION.SDK_INT >= 26) app.category else -1
                val system = app != null && (app.flags and ApplicationInfo.FLAG_SYSTEM) != 0
                out[pkg] = mapOf("c" to cat, "i" to info.firstInstallTime.toDouble(), "s" to system)
            } catch (e: PackageManager.NameNotFoundException) {
                // Desinstalada entretanto.
            } catch (e: Throwable) {
                // Uma app estragada não estraga as outras.
            }
        }
        return out
    }
}
