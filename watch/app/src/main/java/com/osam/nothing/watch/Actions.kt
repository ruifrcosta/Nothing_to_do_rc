package com.osam.nothing.watch

import android.content.Context
import com.osam.nothing.watch.data.WatchStore
import com.osam.nothing.watch.link.Link
import org.json.JSONObject

/*
 * Acções feitas no relógio. A água e o jejum mudam logo no relógio (funciona sem telefone)
 * e seguem para o telefone pela fila; a música só funciona com o telefone ao alcance.
 */
object Actions {
    private fun command(cmd: String, at: Long): JSONObject =
        JSONObject().put("id", WatchStore.newId()).put("cmd", cmd).put("at", at)

    fun addWater(ctx: Context, ml: Int = WatchStore.water(ctx).glass) {
        val at = System.currentTimeMillis()
        val cmd = command("water", at).put("ml", ml)
        WatchStore.addWaterLocal(ctx, cmd.getString("id"), at, ml)
        WatchStore.enqueue(ctx, cmd)
        Link.flushAsync(ctx)
        Refresh.all(ctx)
    }

    /** Começa um jejum. Só se as perguntas de segurança já tiverem sido respondidas no telefone. */
    fun startFast(ctx: Context): Boolean {
        val f = WatchStore.fast(ctx)
        if (!f.allowed || f.active) return false
        val at = System.currentTimeMillis()
        WatchStore.setLocalFast(ctx, WatchStore.LocalFast(true, at, f.targetH, at))
        WatchStore.enqueue(ctx, command("fast_start", at))
        Link.flushAsync(ctx)
        Refresh.all(ctx)
        return true
    }

    fun endFast(ctx: Context): Boolean {
        val f = WatchStore.fast(ctx)
        if (!f.active) return false
        val at = System.currentTimeMillis()
        WatchStore.setLocalFast(ctx, WatchStore.LocalFast(false, f.start, f.targetH, at))
        WatchStore.enqueue(ctx, command("fast_end", at))
        Link.flushAsync(ctx)
        Refresh.all(ctx)
        return true
    }

    /** previous, toggle ou next. Devolve false se o telefone não estiver ao alcance. */
    suspend fun media(ctx: Context, action: String): Boolean =
        Link.sendNow(ctx, command("media", System.currentTimeMillis()).put("action", action))
}
