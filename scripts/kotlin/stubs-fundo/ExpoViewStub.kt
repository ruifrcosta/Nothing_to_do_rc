// Substitutos mínimos das vistas dos módulos Expo, só para verificar os tipos do fundo animado contra o Android
// sem o Gradle (scripts/kotlin/check-fundo-animado.sh). Não entram na app.
package expo.modules.kotlin.views

open class ExpoView(context: android.content.Context, val appContext: expo.modules.kotlin.AppContext) : android.widget.FrameLayout(context)
