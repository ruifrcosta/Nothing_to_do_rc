package com.osam.nothing.watch.link

import android.content.Context
import android.net.Uri
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import com.osam.nothing.watch.Refresh
import com.osam.nothing.watch.data.WatchStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import org.json.JSONObject

/*
 * Ligação ao telefone pela Data Layer do Wear OS.
 *  telefone para relógio: DataItem /nothing/state (JSON em "json", hora em "t")
 *  relógio para telefone: mensagem /nothing/cmd com um pedido em JSON
 * Os pedidos de água e de jejum ficam na fila até o telefone os receber.
 */
object Link {
    const val STATE_PATH = "/nothing/state"
    const val CMD_PATH = "/nothing/cmd"

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val mutex = Mutex()

    /** Telefones ligados agora (perto ou pela nuvem). */
    private suspend fun phones(ctx: Context): List<String> = try {
        Wearable.getNodeClient(ctx).connectedNodes.await().map { it.id }
    } catch (e: Exception) {
        emptyList()
    }

    suspend fun reachable(ctx: Context): Boolean = phones(ctx).isNotEmpty()

    /** Envia um pedido sem o guardar (música, actualizar). Devolve false se não houver telefone. */
    suspend fun sendNow(ctx: Context, cmd: JSONObject): Boolean {
        val nodes = phones(ctx)
        if (nodes.isEmpty()) return false
        val bytes = cmd.toString().toByteArray(Charsets.UTF_8)
        var ok = false
        for (n in nodes) {
            try {
                Wearable.getMessageClient(ctx).sendMessage(n, CMD_PATH, bytes).await()
                ok = true
            } catch (e: Exception) {
                // Tenta o nó seguinte.
            }
        }
        return ok
    }

    /** Entrega os pedidos em fila. Devolve true se a fila ficou vazia. */
    suspend fun flush(ctx: Context): Boolean = mutex.withLock {
        val pending = WatchStore.queue(ctx)
        if (pending.isEmpty()) return@withLock true
        if (phones(ctx).isEmpty()) return@withLock false
        val sent = mutableSetOf<String>()
        for (cmd in pending) {
            if (!sendNow(ctx, cmd)) break
            sent.add(cmd.optString("id"))
        }
        WatchStore.delivered(ctx, sent)
        sent.size == pending.size
    }

    fun flushAsync(ctx: Context) {
        val app = ctx.applicationContext
        scope.launch { flush(app) }
    }

    /** Lê o último estado guardado na Data Layer (útil ao abrir a app depois de um tempo sem ligação). */
    suspend fun pullState(ctx: Context): Boolean = try {
        val buffer = Wearable.getDataClient(ctx).getDataItems(Uri.parse("wear://*$STATE_PATH")).await()
        var changed = false
        try {
            for (item in buffer) {
                if (item.uri.path != STATE_PATH) continue
                val json = DataMapItem.fromDataItem(item).dataMap.getString("json") ?: continue
                if (WatchStore.savePhone(ctx, json)) changed = true
            }
        } finally {
            buffer.release()
        }
        if (changed) Refresh.all(ctx)
        changed
    } catch (e: Exception) {
        false
    }

    /** Ao abrir a app: entrega a fila, lê o último estado e pede um estado novo ao telefone. */
    fun syncAsync(ctx: Context) {
        val app = ctx.applicationContext
        scope.launch {
            flush(app)
            pullState(app)
            sendNow(app, JSONObject().put("id", WatchStore.newId()).put("cmd", "refresh").put("at", System.currentTimeMillis()))
        }
    }

    fun launch(block: suspend () -> Unit) {
        scope.launch { block() }
    }
}
