// Substitutos mínimos das classes do módulo que o fundo animado usa, só para a verificação de tipos. Não entram na app.
package expo.modules.ponto

object Ponto { fun prefs(ctx: android.content.Context): android.content.SharedPreferences = ctx.getSharedPreferences("x", 0) }
class PontoWallpaper { companion object { const val ACTION_COLORS = "expo.modules.ponto.CORES_DO_TEMA" } }
