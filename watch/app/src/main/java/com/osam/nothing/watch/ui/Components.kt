package com.osam.nothing.watch.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import androidx.wear.compose.material.Vignette
import androidx.wear.compose.material.VignettePosition
import kotlinx.coroutines.delay

/** Hora actual, actualizada a cada segundo (ou outro intervalo). */
@Composable
fun rememberNow(periodMs: Long = 1000L): State<Long> = produceState(System.currentTimeMillis(), periodMs) {
    while (true) {
        value = System.currentTimeMillis()
        delay(periodMs)
    }
}

/** Ecrã com lista que encolhe nas bordas, hora no topo e indicador de posição. */
@Composable
fun ListScreen(content: ScalingLazyListScope.() -> Unit) {
    val state = rememberScalingLazyListState()
    Scaffold(
        timeText = { TimeText() },
        vignette = { Vignette(vignettePosition = VignettePosition.TopAndBottom) },
        positionIndicator = { PositionIndicator(scalingLazyListState = state) },
    ) {
        ScalingLazyColumn(
            modifier = Modifier.fillMaxSize(),
            state = state,
            horizontalAlignment = Alignment.CenterHorizontally,
            content = content,
        )
    }
}

@Composable
fun Title(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.title2,
        color = Palette.Ink,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp),
    )
}

@Composable
fun Body(text: String, color: Color = Palette.Muted) {
    Text(
        text = text,
        style = MaterialTheme.typography.body2,
        color = color,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
    )
}

@Composable
fun Big(text: String) {
    Text(text = text, fontSize = 30.sp, color = Palette.Ink, textAlign = TextAlign.Center)
}

/** Linha da página inicial. */
@Composable
fun EntryChip(label: String, detail: String, onClick: () -> Unit) {
    Chip(
        onClick = onClick,
        label = { Text(label, maxLines = 1) },
        secondaryLabel = { Text(detail, maxLines = 2) },
        colors = ChipDefaults.secondaryChipColors(),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** Botão principal (vermelho) ou secundário. */
@Composable
fun ActionChip(label: String, primary: Boolean = true, enabled: Boolean = true, onClick: () -> Unit) {
    Chip(
        onClick = onClick,
        enabled = enabled,
        label = { Text(label, maxLines = 2, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) },
        colors = if (primary) ChipDefaults.primaryChipColors() else ChipDefaults.secondaryChipColors(),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** Anel de progresso com texto ao centro. */
@Composable
fun Ring(progress: Float, size: Dp = 128.dp, center: @Composable () -> Unit) {
    Box(modifier = Modifier.size(size), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(
            progress = progress.coerceIn(0f, 1f),
            modifier = Modifier.fillMaxSize(),
            indicatorColor = Palette.Accent,
            trackColor = Palette.Track,
            strokeWidth = 6.dp,
        )
        Column(horizontalAlignment = Alignment.CenterHorizontally) { center() }
    }
}

enum class MediaIcon { Previous, Play, Pause, Next }

/** Ícones de leitor desenhados à mão (sem depender de bibliotecas de ícones). */
@Composable
fun MediaGlyph(icon: MediaIcon, color: Color = Palette.Ink, size: Dp = 22.dp) {
    Canvas(modifier = Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        fun triangle(left: Float, right: Float, pointRight: Boolean) {
            val p = Path()
            if (pointRight) {
                p.moveTo(left, 0f); p.lineTo(right, h / 2f); p.lineTo(left, h)
            } else {
                p.moveTo(right, 0f); p.lineTo(left, h / 2f); p.lineTo(right, h)
            }
            p.close()
            drawPath(p, color)
        }
        when (icon) {
            MediaIcon.Play -> triangle(w * 0.2f, w * 0.9f, true)
            MediaIcon.Pause -> {
                drawRect(color, Offset(w * 0.2f, 0f), Size(w * 0.2f, h))
                drawRect(color, Offset(w * 0.6f, 0f), Size(w * 0.2f, h))
            }
            MediaIcon.Next -> {
                triangle(0f, w * 0.75f, true)
                drawRect(color, Offset(w * 0.78f, 0f), Size(w * 0.14f, h))
            }
            MediaIcon.Previous -> {
                drawRect(color, Offset(w * 0.08f, 0f), Size(w * 0.14f, h))
                triangle(w * 0.25f, w, false)
            }
        }
    }
}
