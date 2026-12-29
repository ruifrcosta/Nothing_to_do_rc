package expo.modules.ponto

import android.content.Context
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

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
        Function("version") { 1 }
        Function("info") { Fundos.info(ctx) }
        AsyncFunction("preview") { json: String, width: Int -> Fundos.preview(ctx, json, width) }
        AsyncFunction("apply") { json: String, target: String -> Fundos.apply(ctx, json, target) }
        AsyncFunction("save") { json: String -> Fundos.save(ctx, json) }
        AsyncFunction("applyImage") { uri: String, target: String, dim: Double, blur: Boolean -> Fundos.applyImage(ctx, Uri.parse(uri), target, dim, blur) }
        Function("imageSize") { uri: String -> Fundos.imageSize(ctx, Uri.parse(uri)) }
    }
}
