package com.osam.nothing.watch.tile

import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.material.ChipColors
import androidx.wear.protolayout.material.Colors
import androidx.wear.protolayout.material.CompactChip
import androidx.wear.protolayout.material.Typography
import androidx.wear.protolayout.material.layouts.PrimaryLayout
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.osam.nothing.watch.AddWaterActivity
import com.osam.nothing.watch.data.Format
import com.osam.nothing.watch.data.WatchStore
import com.osam.nothing.watch.link.Link

/** Mosaico Hoje: água, calorias e passos, com botão para registar mais um copo de água. */
class TodayTileService : TileService() {

    override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> {
        val now = System.currentTimeMillis()
        val today = WatchStore.dayKey(now)
        val device = requestParams.deviceConfiguration
        val phone = WatchStore.phone(this)
        val water = WatchStore.water(this)
        val kcal = phone?.kcal
        val kcalText = when {
            kcal == null -> "Calorias: sem dados"
            kcal.hidden -> "Calorias: sem números"
            else -> "${Format.int(if (kcal.day == today) kcal.total else 0)} kcal"
        }
        val steps = WatchStore.lastWatchSteps(this) ?: phone?.let { p -> p.phoneSteps?.takeIf { p.stepsDay == today } }

        val content = TileParts.column(
            TileParts.text(this, "${Format.ml(water.ml)} de ${Format.ml(water.goal)}", Typography.TYPOGRAPHY_TITLE2),
            TileParts.spacer(4f),
            TileParts.text(this, kcalText, Typography.TYPOGRAPHY_BODY1),
            TileParts.text(this, if (steps != null) "${Format.int(steps)} passos" else "Passos: abrir a app", Typography.TYPOGRAPHY_BODY1, TileParts.MUTED),
        )

        // O botão abre AddWaterActivity, que regista o copo e fecha logo.
        val addWater = ModifiersBuilders.Clickable.Builder()
            .setId("agua")
            .setOnClick(
                ActionBuilders.LaunchAction.Builder()
                    .setAndroidActivity(
                        ActionBuilders.AndroidActivity.Builder()
                            .setPackageName(packageName)
                            .setClassName(AddWaterActivity::class.java.name)
                            .build()
                    )
                    .build()
            )
            .build()
        val chip = CompactChip.Builder(this, "+ ${water.glass} ml", addWater, device)
            .setChipColors(ChipColors.primaryChipColors(Colors(TileParts.ACCENT, TileParts.INK, TileParts.CARD, TileParts.INK)))
            .build()

        val layout = PrimaryLayout.Builder(device)
            .setPrimaryLabelTextContent(TileParts.title(this, "Hoje"))
            .setContent(TileParts.tappable(this, content))
            .setPrimaryChipContent(chip)
            .build()

        val tile = TileBuilders.Tile.Builder()
            .setResourcesVersion(TileParts.RESOURCES_VERSION)
            .setFreshnessIntervalMillis(15 * 60_000L)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(layout))
            .build()

        Link.flushAsync(this)
        return Futures.immediateFuture(tile)
    }

    override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        Futures.immediateFuture(ResourceBuilders.Resources.Builder().setVersion(TileParts.RESOURCES_VERSION).build())
}
