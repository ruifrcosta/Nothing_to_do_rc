package com.osam.nothing.watch

import android.content.ComponentName
import android.content.Context
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import com.osam.nothing.watch.complication.FastingComplicationService
import com.osam.nothing.watch.tile.FastingTileService
import com.osam.nothing.watch.tile.TodayTileService

/** Pede ao sistema para voltar a desenhar os mosaicos e a complicação. */
object Refresh {
    fun all(ctx: Context) {
        val app = ctx.applicationContext
        try {
            val updater = TileService.getUpdater(app)
            updater.requestUpdate(FastingTileService::class.java)
            updater.requestUpdate(TodayTileService::class.java)
        } catch (e: Exception) {
            // Sem mosaicos neste relógio.
        }
        try {
            ComplicationDataSourceUpdateRequester
                .create(app, ComponentName(app, FastingComplicationService::class.java))
                .requestUpdateAll()
        } catch (e: Exception) {
            // Sem mostrador com a complicação.
        }
    }
}
