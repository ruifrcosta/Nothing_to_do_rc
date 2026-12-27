package com.osam.nothing.watch.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.ButtonDefaults
import androidx.wear.compose.material.ListHeader
import androidx.wear.compose.material.Text
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import com.osam.nothing.watch.Actions
import com.osam.nothing.watch.data.Format
import com.osam.nothing.watch.data.STAGES_NOTE
import com.osam.nothing.watch.data.WatchStore
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun NothingWatchApp() {
    NothingTheme {
        val nav = rememberSwipeDismissableNavController()
        SwipeDismissableNavHost(navController = nav, startDestination = "inicio") {
            composable("inicio") { HomeScreen { nav.navigate(it) } }
            composable("jejum") { FastingScreen() }
            composable("agua") { WaterScreen() }
            composable("calorias") { CaloriesScreen() }
            composable("passos") { StepsScreen() }
            composable("musica") { MediaScreen() }
            composable("coracao") { HeartScreen() }
        }
    }
}

/** Volta a desenhar quando os dados guardados mudam. */
@Composable
private fun dataVersion(): Long = WatchStore.changes.collectAsState().value

private fun granted(ctx: Context, permission: String) =
    ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED

// ---------------------------------------------------------------- início

@Composable
fun HomeScreen(open: (String) -> Unit) {
    val ctx = LocalContext.current
    dataVersion()
    val now by rememberNow()
    val phone = WatchStore.phone(ctx)
    val fast = WatchStore.fast(ctx)
    val water = WatchStore.water(ctx)
    val queued = WatchStore.queue(ctx).size
    val today = WatchStore.dayKey(now)
    ListScreen {
        item { ListHeader { Text("NOTHING") } }
        item {
            EntryChip(
                "Jejum",
                if (fast.active) "${Format.clock(now - fast.start)}, ${fast.stage(now).title}" else "Sem jejum activo",
            ) { open("jejum") }
        }
        item { EntryChip("Água", "${Format.ml(water.ml)} de ${Format.ml(water.goal)}") { open("agua") } }
        item {
            val k = phone?.kcal
            val detail = when {
                k == null -> "Sem dados do telefone"
                k.hidden -> "Registo sem números"
                k.day != today -> "Sem refeições hoje"
                else -> "${Format.int(k.total)} kcal"
            }
            EntryChip("Calorias", detail) { open("calorias") }
        }
        item {
            val steps = WatchStore.lastWatchSteps(ctx) ?: phone?.let { p -> p.phoneSteps?.takeIf { p.stepsDay == today } }
            EntryChip("Passos", steps?.let { Format.int(it) } ?: "Abrir para contar") { open("passos") }
        }
        item {
            val m = phone?.media
            EntryChip("Música", if (m != null && m.active && m.title.isNotBlank()) m.title else "Nada a tocar") { open("musica") }
        }
        item { EntryChip("Ritmo cardíaco", "Medir agora") { open("coracao") } }
        item {
            val seen = WatchStore.phoneSeenAt(ctx)
            Body(if (seen > 0) "Telefone: dados de ${Format.ago(seen, now)}" else "Ainda sem dados do telefone. Abra o NOTHING no telefone.")
        }
        if (queued > 0) item { Body("$queued pedidos por entregar ao telefone") }
    }
}

// ---------------------------------------------------------------- jejum

@Composable
fun FastingScreen() {
    val ctx = LocalContext.current
    dataVersion()
    val now by rememberNow()
    val fast = WatchStore.fast(ctx)
    var confirmEnd by remember { mutableStateOf(false) }
    LaunchedEffect(confirmEnd) {
        if (confirmEnd) { delay(4000); confirmEnd = false }
    }
    ListScreen {
        item {
            Ring(fast.progress(now)) {
                Big(if (fast.active) Format.clock(now - fast.start) else "00:00:00")
                Body(if (fast.active) "meta ${Format.hours(fast.targetH)}" else "sem jejum")
            }
        }
        if (fast.active) {
            val stage = fast.stage(now)
            item { Title(stage.title) }
            item { Body(stage.text, Palette.Ink) }
            item { Body("Começou às ${Format.time(fast.start)}. Termina às ${Format.time(fast.endAt())}.") }
            fast.nextStage(now)?.let { next ->
                item { Body("Próxima fase: ${next.title}, às ${Format.hours(next.from)} de jejum.") }
            }
            item {
                ActionChip(if (confirmEnd) "Tocar de novo para terminar" else "Terminar jejum") {
                    if (confirmEnd) {
                        Actions.endFast(ctx)
                        confirmEnd = false
                    } else {
                        confirmEnd = true
                    }
                }
            }
        } else if (fast.allowed) {
            item { ActionChip("Começar jejum de ${Format.hours(fast.targetH)}") { Actions.startFast(ctx) } }
        } else {
            item { Body("Para começar no relógio, abra a app Jejum no telefone e responda às perguntas de segurança.") }
        }
        if (fast.streak > 0) item { Body("Sequência: ${fast.streak} dias") }
        if (fast.pending) item { Body("Por confirmar no telefone.", Palette.Accent) }
        item { Body(STAGES_NOTE) }
    }
}

// ---------------------------------------------------------------- água

@Composable
fun WaterScreen() {
    val ctx = LocalContext.current
    dataVersion()
    val w = WatchStore.water(ctx)
    ListScreen {
        item {
            Ring(if (w.goal > 0) w.ml.toFloat() / w.goal else 0f) {
                Big(Format.ml(w.ml))
                Body("de ${Format.ml(w.goal)}")
            }
        }
        item { ActionChip("Mais um copo de ${w.glass} ml") { Actions.addWater(ctx, w.glass) } }
        item {
            Body(if (w.ml >= w.goal) "Meta de hoje cumprida." else "Faltam ${Format.ml(w.goal - w.ml)}.")
        }
    }
}

// ---------------------------------------------------------------- calorias

@Composable
fun CaloriesScreen() {
    val ctx = LocalContext.current
    dataVersion()
    val now by rememberNow(60_000L)
    val k = WatchStore.phone(ctx)?.kcal
    val today = WatchStore.dayKey(now)
    ListScreen {
        item { ListHeader { Text("Calorias de hoje") } }
        when {
            k == null -> item { Body("Ainda sem dados do telefone. Registe as refeições na app Calorias.") }
            k.hidden -> item { Body("A app Calorias está em registo sem números. Mude nas definições do telefone para ver o total aqui.") }
            else -> {
                val total = if (k.day == today) k.total else 0
                val ref = k.reference
                if (ref != null) {
                    item {
                        Ring(total.toFloat() / ref) {
                            Big(Format.int(total))
                            Body("de ${Format.int(ref)} kcal")
                        }
                    }
                } else {
                    item { Big("${Format.int(total)} kcal") }
                }
                item { Body("Valores estimados. Registe as refeições com a câmara na app Calorias do telefone.") }
            }
        }
    }
}

// ---------------------------------------------------------------- passos

@Composable
fun StepsScreen() {
    val ctx = LocalContext.current
    dataVersion()
    var allowed by remember { mutableStateOf(granted(ctx, Manifest.permission.ACTIVITY_RECOGNITION)) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    var steps by remember { mutableIntStateOf(WatchStore.lastWatchSteps(ctx) ?: 0) }
    var hasSensor by remember { mutableStateOf(true) }
    if (allowed) {
        DisposableEffect(Unit) {
            val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
            val sensor = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
            if (sensor == null) {
                hasSensor = false
                onDispose { }
            } else {
                val listener = object : SensorEventListener {
                    override fun onSensorChanged(event: SensorEvent) {
                        if (event.values.isNotEmpty()) steps = WatchStore.stepsToday(ctx, event.values[0])
                    }
                    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
                }
                sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
                onDispose { sm.unregisterListener(listener) }
            }
        }
    }
    val phone = WatchStore.phone(ctx)
    val today = WatchStore.dayKey(System.currentTimeMillis())
    ListScreen {
        item { ListHeader { Text("Passos de hoje") } }
        when {
            !allowed -> item { ActionChip("Autorizar contagem de passos") { ask.launch(Manifest.permission.ACTIVITY_RECOGNITION) } }
            !hasSensor -> item { Body("Este relógio não tem contador de passos.") }
            else -> item { Big(Format.int(steps)) }
        }
        val ps = phone?.let { p -> p.phoneSteps?.takeIf { p.stepsDay == today } }
        if (ps != null) item { Body("No telefone: ${Format.int(ps)}") }
        item { Body("O relógio conta a partir da primeira leitura do dia.") }
    }
}

// ---------------------------------------------------------------- música

@Composable
fun MediaScreen() {
    val ctx = LocalContext.current
    dataVersion()
    val scope = rememberCoroutineScope()
    var message by remember { mutableStateOf<String?>(null) }
    val m = WatchStore.phone(ctx)?.media
    fun send(action: String) {
        scope.launch {
            val ok = Actions.media(ctx, action)
            message = if (ok) null else "Telefone fora de alcance."
        }
    }
    ListScreen {
        item { ListHeader { Text("A tocar no telefone") } }
        if (m != null && m.active && m.title.isNotBlank()) {
            item { Title(m.title) }
            if (m.artist.isNotBlank()) item { Body(m.artist) }
            if (m.app.isNotBlank()) item { Body(m.app) }
        } else {
            item { Body("Nada a tocar. Os botões funcionam com a última app de música do telefone.") }
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                Button(onClick = { send("previous") }, colors = ButtonDefaults.secondaryButtonColors()) { MediaGlyph(MediaIcon.Previous) }
                Button(onClick = { send("toggle") }, colors = ButtonDefaults.primaryButtonColors()) {
                    MediaGlyph(if (m?.playing == true) MediaIcon.Pause else MediaIcon.Play, Palette.Ink)
                }
                Button(onClick = { send("next") }, colors = ButtonDefaults.secondaryButtonColors()) { MediaGlyph(MediaIcon.Next) }
            }
        }
        message?.let { item { Body(it, Palette.Accent) } }
        item { Body("O telefone precisa de acesso às notificações (Central do NOTHING) para controlar a música.") }
    }
}

// ---------------------------------------------------------------- ritmo cardíaco

@Composable
fun HeartScreen() {
    val ctx = LocalContext.current
    var allowed by remember { mutableStateOf(granted(ctx, Manifest.permission.BODY_SENSORS)) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    var measuring by remember { mutableStateOf(false) }
    var bpm by remember { mutableIntStateOf(0) }
    val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    val sensor = remember { sm.getDefaultSensor(Sensor.TYPE_HEART_RATE) }
    if (allowed && measuring && sensor != null) {
        DisposableEffect(Unit) {
            val listener = object : SensorEventListener {
                override fun onSensorChanged(event: SensorEvent) {
                    val v = event.values.firstOrNull() ?: 0f
                    if (v > 0f && event.accuracy >= SensorManager.SENSOR_STATUS_ACCURACY_LOW) bpm = v.toInt()
                }
                override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
            }
            sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
            onDispose { sm.unregisterListener(listener) }
        }
        // Medição curta: desliga o sensor ao fim de 30 segundos para poupar bateria.
        LaunchedEffect(Unit) { delay(30_000); measuring = false }
    }
    ListScreen {
        item { ListHeader { Text("Ritmo cardíaco") } }
        when {
            sensor == null -> item { Body("Este relógio não tem sensor de ritmo cardíaco.") }
            !allowed -> item { ActionChip("Autorizar sensor") { ask.launch(Manifest.permission.BODY_SENSORS) } }
            else -> {
                item { Big(if (bpm > 0) "$bpm bpm" else if (measuring) "A medir" else "Sem medição") }
                item {
                    ActionChip(if (measuring) "Parar" else "Medir durante 30 s", primary = !measuring) {
                        if (!measuring) {
                            bpm = 0
                        }
                        measuring = !measuring
                    }
                }
                item { Body("Mantenha o relógio justo ao pulso e o braço parado. Não é um aparelho médico.") }
            }
        }
    }
}
