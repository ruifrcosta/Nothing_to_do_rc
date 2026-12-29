package expo.modules.ponto.centro

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ponto.MediaState
import expo.modules.ponto.Overlay

/**
 * Módulo PontoCentro: liga o JavaScript do NOTHING ao centro próprio (modules/ponto/centro.ts).
 * Módulo à parte para não crescer o definition() dos outros, que estão perto do limite do Kotlin.
 */
class CentroModule : Module() {

    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    private fun abrirEcra(i: Intent): Boolean {
        val act = appContext.currentActivity
        return try {
            if (act != null) act.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: ActivityNotFoundException) {
            false
        } catch (e: SecurityException) {
            false
        }
    }

    private fun estado(): Map<String, Any?> {
        val c = ctx
        val sis = CentroSistema.estado(c)
        val ap = CentroSistema.aparelho(c, sis)
        return mapOf(
            "disponivel" to CentroEstado.disponivel(c),
            "servico" to CentroEstado.servicoLigado(c),
            "aCorrer" to (CentroService.instancia != null),
            "ligado" to CentroEstado.ligado(c),
            "activo" to CentroJanela.activo(),
            "aberto" to CentroJanela.aberto(),
            "acessoNotificacoes" to MediaState.hasAccess(c),
            "escreverDefinicoes" to Settings.System.canWrite(c),
            "dndAutorizado" to ap.dndAutorizado,
            "sdk" to Build.VERSION.SDK_INT,
            "fabricante" to (Build.MANUFACTURER ?: ""),
            "opcoes" to CentroEstado.opcoes(c),
            "tema" to CentroEstado.tema(c).nome,
            "capacidades" to Capacidades.tabela(ap).map { mapOf("id" to it.id, "nome" to it.nome, "modo" to it.modo.name.lowercase(), "texto" to it.modo.texto, "nota" to it.nota) },
        )
    }

    override fun definition() = ModuleDefinition {
        Name("PontoCentro")

        Function("estado") { estado() }

        /** Liga ou desliga. Ligar desliga a pega antiga do painel (Overlay.kt), que fazia o mesmo de forma mais limitada. */
        Function("ligar") { on: Boolean ->
            if (on) try { if (Overlay.enabled(ctx)) Overlay.setEnabled(ctx, false) } catch (e: Throwable) {}
            CentroJanela.definirLigado(ctx, on)
            estado()
        }

        /** Abre Definições, Acessibilidade, já no serviço do centro onde o Android o permite. */
        Function("abrirConfiguracao") { abrirEcra(CentroEstado.intencaoAcessibilidade(ctx)) }

        Function("abrirAcessoNotificacoes") { abrirEcra(MediaState.accessIntent(ctx)) }

        Function("abrirEscreverDefinicoes") { abrirEcra(expo.modules.ponto.Central.writeSettingsIntent(ctx)) }

        Function("abrirNaoIncomodar") { abrirEcra(expo.modules.ponto.Central.dndAccessIntent()) }

        /** Tema do NOTHING (packages/services/centro/tema.ts). Guarda-o no telefone e redesenha o centro aberto. */
        Function("definirTema") { payload: Map<String, Any?> ->
            val mudou = CentroEstado.definirTema(ctx, payload)
            if (mudou) CentroJanela.temaMudou()
            mudou
        }

        Function("definirOpcoes") { opcoes: Map<String, Any?> ->
            CentroEstado.definirOpcoes(ctx, opcoes)
            CentroJanela.opcoesMudaram()
            CentroEstado.opcoes(ctx)
        }

        /** Abre o centro de uma vez (gesto no ecrã inicial do NOTHING). false se o serviço não está a correr. */
        Function("abrir") { if (CentroEstado.ligado(ctx)) CentroJanela.abrir() else false }

        Function("fechar") { CentroJanela.fechar(); true }
    }
}
