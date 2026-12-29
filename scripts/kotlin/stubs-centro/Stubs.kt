// Substitutos mínimos, só para verificar os tipos do centro próprio contra o Android sem o Gradle
// (scripts/kotlin/check-centro-android.sh). Não entram na app.
package expo.modules.ponto

object R { object font { const val doto = 1 } }
object PlayerWidget { fun refresh(ctx: android.content.Context) {} }
