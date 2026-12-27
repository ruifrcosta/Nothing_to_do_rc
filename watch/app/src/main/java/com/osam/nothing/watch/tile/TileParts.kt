package com.osam.nothing.watch.tile

import android.content.Context
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.material.Text
import androidx.wear.protolayout.material.Typography
import com.osam.nothing.watch.MainActivity

/** Peças comuns dos mosaicos: cores, texto e toque para abrir a app. */
internal object TileParts {
    const val ACCENT = 0xFFE5322D.toInt()
    const val INK = 0xFFF2F2EF.toInt()
    const val MUTED = 0xFF9A9A96.toInt()
    const val TRACK = 0xFF2A2A2A.toInt()
    const val CARD = 0xFF1A1A1A.toInt()
    const val RESOURCES_VERSION = "1"

    fun text(ctx: Context, value: String, typography: Int, color: Int = INK, lines: Int = 1): LayoutElementBuilders.LayoutElement =
        Text.Builder(ctx, value)
            .setTypography(typography)
            .setColor(argb(color))
            .setMaxLines(lines)
            .build()

    fun title(ctx: Context, value: String) = text(ctx, value, Typography.TYPOGRAPHY_CAPTION1, MUTED)

    fun spacer(heightDp: Float): LayoutElementBuilders.LayoutElement =
        LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(heightDp)).build()

    fun openApp(ctx: Context): ModifiersBuilders.Clickable =
        ModifiersBuilders.Clickable.Builder()
            .setId("abrir")
            .setOnClick(
                ActionBuilders.LaunchAction.Builder()
                    .setAndroidActivity(
                        ActionBuilders.AndroidActivity.Builder()
                            .setPackageName(ctx.packageName)
                            .setClassName(MainActivity::class.java.name)
                            .build()
                    )
                    .build()
            )
            .build()

    /** Envolve o conteúdo numa caixa que ocupa o mosaico todo e abre a app ao tocar. */
    fun tappable(ctx: Context, content: LayoutElementBuilders.LayoutElement): LayoutElementBuilders.LayoutElement =
        LayoutElementBuilders.Box.Builder()
            .setWidth(DimensionBuilders.expand())
            .setHeight(DimensionBuilders.expand())
            .setModifiers(ModifiersBuilders.Modifiers.Builder().setClickable(openApp(ctx)).build())
            .addContent(content)
            .build()

    fun column(vararg items: LayoutElementBuilders.LayoutElement): LayoutElementBuilders.LayoutElement {
        val b = LayoutElementBuilders.Column.Builder().setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
        items.forEach { b.addContent(it) }
        return b.build()
    }
}
