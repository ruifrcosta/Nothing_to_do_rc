package com.osam.nothing.watch.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material.Colors
import androidx.wear.compose.material.MaterialTheme

/** Cores do NOTHING: preto, branco suave e o vermelho de destaque. */
object Palette {
    val Accent = Color(0xFFE5322D)
    val Ink = Color(0xFFF2F2EF)
    val Muted = Color(0xFF9A9A96)
    val Card = Color(0xFF1A1A1A)
    val Track = Color(0xFF2A2A2A)
    val Background = Color(0xFF000000)
}

private val NothingColors = Colors(
    primary = Palette.Accent,
    primaryVariant = Palette.Accent,
    secondary = Palette.Ink,
    secondaryVariant = Palette.Muted,
    background = Palette.Background,
    surface = Palette.Card,
    error = Palette.Accent,
    onPrimary = Color.White,
    onSecondary = Color.Black,
    onBackground = Palette.Ink,
    onSurface = Palette.Ink,
    onSurfaceVariant = Palette.Muted,
    onError = Color.White,
)

@Composable
fun NothingTheme(content: @Composable () -> Unit) {
    MaterialTheme(colors = NothingColors, content = content)
}
