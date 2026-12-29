package expo.modules.ponto

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Ligações para apps com tarefa própria que chegam ao launcher (atalhos fixos, mosaicos, widgets, atalhos do ícone,
 * outras apps): AppTasks.redirect abre logo a tarefa da app, sem esperar pelo JavaScript do launcher.
 * O autolinking do Expo regista esta classe por se chamar *Package e importar expo.modules.core.interfaces.Package.
 */
class AppTasksPackage : Package {
    override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> {
        val act = activityContext as? Activity ?: return emptyList()
        // As próprias tarefas tratam as suas ligações (AppTaskActivity).
        if (AppTasks.isTaskActivity(act)) return emptyList()
        return listOf(object : ReactActivityLifecycleListener {
            override fun onCreate(activity: Activity?, savedInstanceState: Bundle?) {
                val a = activity ?: return
                try { AppTasks.redirect(a, a.intent) } catch (e: Exception) {}
            }

            override fun onNewIntent(intent: Intent?): Boolean {
                try { AppTasks.redirect(act, intent) } catch (e: Exception) {}
                return false
            }
        })
    }
}
