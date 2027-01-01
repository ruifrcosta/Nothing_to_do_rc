// Substituto mínimo da linguagem dos módulos Expo (as mesmas assinaturas de ObjectDefinitionBuilder),
// só para verificar circle/CircleKeystoreModule.kt sem o Gradle. Não entra na app.
package expo.modules.kotlin.modules

class AppCtx { val reactContext: android.content.Context? = null }
abstract class Module { val appContext = AppCtx(); abstract fun definition(): Any }
class ModuleDefinitionBuilder {
    fun Name(n: String) {}
    @JvmName("f00") inline fun Function(n: String, crossinline body: () -> Any?) {}
    @JvmName("f0") inline fun <reified R> Function(n: String, crossinline body: () -> R) {}
    @JvmName("f1") inline fun <reified R, reified P0> Function(n: String, crossinline body: (p0: P0) -> R) {}
    @JvmName("a1") inline fun <reified R, reified P0> AsyncFunction(n: String, crossinline body: (p0: P0) -> R) {}
    @JvmName("a2") inline fun <reified R, reified P0, reified P1> AsyncFunction(n: String, crossinline body: (p0: P0, p1: P1) -> R) {}
}
fun ModuleDefinition(block: ModuleDefinitionBuilder.() -> Unit): Any = ModuleDefinitionBuilder().apply(block)
