package expo.modules.ponto

import android.content.Context
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ponto.fundoanimado.CenaStore
import expo.modules.ponto.fundoanimado.CenaVista
import expo.modules.ponto.fundoanimado.FundoAnimadoView

/**
 * Ponte dos fundos do FDAIE (PontoFundos): pintar planos gerados, miniaturas, aplicar ao Android com resultado
 * detalhado e aplicar fotografias. Em JavaScript: modules/ponto/fundos.ts. As funções pesadas correm fora da
 * linha principal (AsyncFunction).
 */
class PontoFundosModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    override fun definition() = ModuleDefinition {
        Name("PontoFundos")
        // 2: fundo animado (cena, serviço do Android e vista do ecrã inicial).
        Function("version") { 2 }
        Function("info") { Fundos.info(ctx) }
        // Fundo animado do FDAIE (fundoanimado/): a cena fica guardada e o serviço e a vista mudam logo.
        Function("cenaDefinir") { cena: Map<String, Any?> -> CenaStore.gravar(ctx, cena) }
        Function("cenaLer") { CenaStore.paraMapa(CenaStore.ler(ctx)) }
        Function("animadoActivo") { CenaStore.activo(ctx) }
        Function("animadoEscolher") { CenaStore.escolher(appContext.currentActivity ?: ctx) }
        Function("cenaToque") { x: Double, y: Double, fase: Int -> CenaVista.toqueGlobal(x.toFloat(), y.toFloat(), fase) }
        View(FundoAnimadoView::class) {
            Name("FundoAnimadoView")
            Prop("activo") { view: FundoAnimadoView, on: Boolean -> view.activo = on }
            Prop("cena") { view: FundoAnimadoView, cena: Map<String, Any?>? -> view.usarCena(cena) }
        }
        AsyncFunction("preview") { json: String, width: Int -> Fundos.preview(ctx, json, width) }
        AsyncFunction("apply") { json: String, target: String -> Fundos.apply(ctx, json, target) }
        AsyncFunction("save") { json: String -> Fundos.save(ctx, json) }
        AsyncFunction("applyImage") { uri: String, target: String, dim: Double, blur: Boolean -> Fundos.applyImage(ctx, Uri.parse(uri), target, dim, blur) }
        Function("imageSize") { uri: String -> Fundos.imageSize(ctx, Uri.parse(uri)) }
    }
}
