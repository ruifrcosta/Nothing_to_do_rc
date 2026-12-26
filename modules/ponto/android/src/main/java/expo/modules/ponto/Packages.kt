package expo.modules.ponto

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build

/** Avisa quando a lista de apps mudou, para o NOTHING não a reler a cada regresso ao ecrã inicial. */
object Packages {
    @Volatile private var dirty = true
    private var receiver: BroadcastReceiver? = null

    fun markDirty() { dirty = true; IconPacks.forget() }

    fun consume(): Boolean { val d = dirty; dirty = false; return d }

    fun register(ctx: Context) {
        if (receiver != null) return
        val r = object : BroadcastReceiver() { override fun onReceive(c: Context?, i: Intent?) { dirty = true; IconPacks.forget() } }
        val f = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED); addAction(Intent.ACTION_PACKAGE_REMOVED)
            addAction(Intent.ACTION_PACKAGE_CHANGED); addAction(Intent.ACTION_PACKAGE_REPLACED)
            addDataScheme("package")
        }
        try {
            if (Build.VERSION.SDK_INT >= 33) ctx.applicationContext.registerReceiver(r, f, Context.RECEIVER_EXPORTED)
            else ctx.applicationContext.registerReceiver(r, f)
            receiver = r
        } catch (e: Exception) {}
        // Mudança de idioma ou de tema dos ícones também altera nomes e ícones.
        val g = object : BroadcastReceiver() { override fun onReceive(c: Context?, i: Intent?) { dirty = true } }
        try {
            val lf = IntentFilter(Intent.ACTION_LOCALE_CHANGED)
            if (Build.VERSION.SDK_INT >= 33) ctx.applicationContext.registerReceiver(g, lf, Context.RECEIVER_EXPORTED) else ctx.applicationContext.registerReceiver(g, lf)
        } catch (e: Exception) {}
    }

    fun unregister(ctx: Context) {
        receiver?.let { try { ctx.applicationContext.unregisterReceiver(it) } catch (e: Exception) {} }
        receiver = null
    }
}
