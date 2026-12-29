package expo.modules.ponto

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Ponte JavaScript das tarefas próprias das apps do NOTHING (AppTasks.kt, docs/APPS-REAIS.md).
 * Usada por packages/core/tasks.ts através de @nothing/native/appTasks.
 */
class AppTasksModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    override fun definition() = ModuleDefinition {
        Name("NothingAppTasks")

        Events("onTaskLink")

        OnCreate { AppTasks.emitter = { app -> sendEvent("onTaskLink", mapOf("app" to app)) } }
        OnDestroy { AppTasks.emitter = null }

        Function("version") { 1 }

        Function("list") {
            AppTasks.table(ctx).map {
                mapOf("app" to it.app, "modules" to it.modules, "android" to it.standalone, "activity" to it.activity, "label" to it.label)
            }
        }

        Function("open") { app: String, link: String?, x: Double, y: Double ->
            AppTasks.open(ctx, appContext.currentActivity, app, link, x, y)
        }

        Function("openLauncher") { link: String? -> AppTasks.openLauncher(ctx, appContext.currentActivity, link) }

        Function("frontApp") { AppTasks.front }

        Function("consumeLink") { app: String -> AppTasks.consumeLink(app) }

        Function("describe") { app: String, label: String?, colour: String? -> AppTasks.describe(app, label, colour) }

        Function("moveToBack") { app: String -> AppTasks.moveToBack(app) }

        Function("standaloneInstalled") { AppTasks.standaloneInstalled(ctx) }

        Function("keep") { app: String, on: Boolean -> AppTasks.keep(app, on) }
    }
}
