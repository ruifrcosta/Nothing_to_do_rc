package com.osam.nothing.watch.tile

import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.material.CircularProgressIndicator
import androidx.wear.protolayout.material.ProgressIndicatorColors
import androidx.wear.protolayout.material.Typography
import androidx.wear.protolayout.material.layouts.EdgeContentLayout
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.osam.nothing.watch.data.Format
import com.osam.nothing.watch.data.WatchStore
import com.osam.nothing.watch.link.Link

/** Mosaico Jejum: tempo decorrido, fase e anel de progresso até à meta. Tocar abre a app. */
class FastingTileService : TileService() {

    override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> {
        val now = System.currentTimeMillis()
        val fast = WatchStore.fast(this)
        val device = requestParams.deviceConfiguration

        val ring = CircularProgressIndicator.Builder()
            .setProgress(fast.progress(now))
            .setCircularProgressIndicatorColors(ProgressIndicatorColors(TileParts.ACCENT, TileParts.TRACK))
            .build()

        val content = if (fast.active) {
            val h = fast.hours(now)
            TileParts.column(
                TileParts.text(this, Format.hours(h), Typography.TYPOGRAPHY_DISPLAY3),
                TileParts.spacer(2f),
                TileParts.text(this, fast.stage(now).title, Typography.TYPOGRAPHY_BODY2, TileParts.INK, 2),
            )
        } else {
            TileParts.column(
                TileParts.text(this, "Sem jejum", Typography.TYPOGRAPHY_TITLE2),
                TileParts.spacer(2f),
                TileParts.text(this, if (fast.allowed) "Tocar para começar" else "Abrir no telefone", Typography.TYPOGRAPHY_BODY2, TileParts.MUTED, 2),
            )
        }

        val secondary = if (fast.active) "Meta ${Format.time(fast.endAt())}" else "Meta ${Format.hours(fast.targetH)}"

        val layout = EdgeContentLayout.Builder(device)
            .setEdgeContent(ring)
            .setPrimaryLabelTextContent(TileParts.title(this, "Jejum"))
            .setContent(content)
            .setSecondaryLabelTextContent(TileParts.text(this, secondary, Typography.TYPOGRAPHY_CAPTION2, TileParts.MUTED))
            .build()

        val tile = TileBuilders.Tile.Builder()
            .setResourcesVersion(TileParts.RESOURCES_VERSION)
            // Com jejum activo, o sistema volta a pedir o mosaico a cada minuto.
            .setFreshnessIntervalMillis(if (fast.active) 60_000L else 30 * 60_000L)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(TileParts.tappable(this, layout)))
            .build()

        Link.flushAsync(this)
        return Futures.immediateFuture(tile)
    }

    override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        Futures.immediateFuture(ResourceBuilders.Resources.Builder().setVersion(TileParts.RESOURCES_VERSION).build())
}
