package expo.modules.ponto

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Mass
import androidx.health.connect.client.units.Volume
import expo.modules.kotlin.Promise
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import java.time.ZoneOffset
import kotlin.reflect.KClass

/**
 * Ligação ao Health Connect para a app Saúde (relógios e pulseiras que escrevem no Health Connect:
 * Samsung Health, Google Fit, Fitbit, Garmin Connect, Withings e outros).
 *
 * Tudo fica no telefone: o NOTHING lê os registos do Health Connect e devolve-os ao JavaScript, que os
 * mostra e guarda localmente. Nada é enviado para servidores. Só escreve água, peso e treinos registados
 * no NOTHING, e só com a autorização de escrita dada pela pessoa no ecrã do Health Connect.
 *
 * Chaves usadas pelo JavaScript: "read:steps", "write:weight", etc.
 */
object HealthConnect {
    private const val REQUEST = 47021
    private const val PROVIDER = "com.google.android.apps.healthdata"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var pending: Promise? = null

    private val TYPES: Map<String, KClass<out Record>> = linkedMapOf(
        "steps" to StepsRecord::class,
        "heartRate" to HeartRateRecord::class,
        "restingHeartRate" to RestingHeartRateRecord::class,
        "sleep" to SleepSessionRecord::class,
        "exercise" to ExerciseSessionRecord::class,
        "calories" to TotalCaloriesBurnedRecord::class,
        "weight" to WeightRecord::class,
        "hydration" to HydrationRecord::class
    )
    private val WRITABLE = setOf("hydration", "weight", "exercise")

    private fun permissionOf(key: String): String? {
        val parts = key.split(":")
        if (parts.size != 2) return null
        val type = TYPES[parts[1]] ?: return null
        return when (parts[0]) {
            "read" -> HealthPermission.getReadPermission(type)
            "write" -> if (parts[1] in WRITABLE) HealthPermission.getWritePermission(type) else null
            else -> null
        }
    }

    private fun keysOf(perms: Set<String>): List<String> {
        val out = mutableListOf<String>()
        for ((name, type) in TYPES) {
            if (perms.contains(HealthPermission.getReadPermission(type))) out.add("read:$name")
            if (name in WRITABLE && perms.contains(HealthPermission.getWritePermission(type))) out.add("write:$name")
        }
        return out
    }

    private fun sdkStatus(ctx: Context): Int = try {
        HealthConnectClient.getSdkStatus(ctx)
    } catch (e: Throwable) {
        HealthConnectClient.SDK_UNAVAILABLE
    }

    private fun client(ctx: Context): HealthConnectClient? =
        if (sdkStatus(ctx) == HealthConnectClient.SDK_AVAILABLE) {
            try { HealthConnectClient.getOrCreate(ctx) } catch (e: Throwable) { null }
        } else null

    /** available, update (precisa de actualizar o fornecedor), unavailable (não instalado ou não suportado). */
    fun status(ctx: Context): Map<String, Any?> {
        val s = sdkStatus(ctx)
        val text = when (s) {
            HealthConnectClient.SDK_AVAILABLE -> "available"
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update"
            else -> "unavailable"
        }
        return mapOf(
            "status" to text,
            "sdk" to Build.VERSION.SDK_INT.toDouble(),
            // Android 14 ou superior traz o Health Connect no próprio sistema.
            "builtIn" to (Build.VERSION.SDK_INT >= 34),
            "manufacturer" to Build.MANUFACTURER
        )
    }

    fun granted(ctx: Context, promise: Promise) {
        val c = client(ctx)
        if (c == null) { promise.resolve(emptyList<String>()); return }
        scope.launch {
            try {
                promise.resolve(keysOf(c.permissionController.getGrantedPermissions()))
            } catch (e: Throwable) {
                promise.resolve(emptyList<String>())
            }
        }
    }

    /** Abre o ecrã de autorizações do Health Connect. Devolve as chaves autorizadas quando a pessoa volta. */
    fun request(ctx: Context, activity: Activity?, keys: List<String>, promise: Promise) {
        if (activity == null || client(ctx) == null) { promise.resolve(null); return }
        val perms = keys.mapNotNull { permissionOf(it) }.toSet()
        if (perms.isEmpty()) { promise.resolve(emptyList<String>()); return }
        pending?.resolve(null)
        pending = promise
        try {
            val intent = PermissionController.createRequestPermissionResultContract().createIntent(activity, perms)
            activity.startActivityForResult(intent, REQUEST)
        } catch (e: Throwable) {
            pending = null
            promise.resolve(null)
        }
    }

    /** Chamado pelo OnActivityResult do PontoModule. Relê o que ficou autorizado (a fonte de verdade). */
    fun onResult(ctx: Context?, requestCode: Int) {
        if (requestCode != REQUEST) return
        val p = pending ?: return
        pending = null
        val c = ctx?.let { client(it) }
        if (c == null) { p.resolve(emptyList<String>()); return }
        scope.launch {
            try {
                p.resolve(keysOf(c.permissionController.getGrantedPermissions()))
            } catch (e: Throwable) {
                p.resolve(emptyList<String>())
            }
        }
    }

    /** Definições do Health Connect: fontes, autorizações e dados. */
    fun openSettings(ctx: Context, activity: Activity?): Boolean {
        val actions = if (Build.VERSION.SDK_INT >= 34)
            listOf("android.health.connect.action.HEALTH_HOME_SETTINGS", "androidx.health.ACTION_HEALTH_CONNECT_SETTINGS")
        else listOf("androidx.health.ACTION_HEALTH_CONNECT_SETTINGS")
        for (a in actions) {
            try {
                val i = Intent(a)
                if (activity != null) activity.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            } catch (e: Throwable) {}
        }
        return false
    }

    /** Página oficial do Health Connect na loja do telefone (instalar ou actualizar). */
    fun openInstall(ctx: Context, activity: Activity?): Boolean {
        val uri = Uri.parse("market://details?id=$PROVIDER&url=healthconnect%3A%2F%2Fonboarding")
        val tries = listOf(
            Intent(Intent.ACTION_VIEW, uri).setPackage("com.android.vending").putExtra("overlay", true).putExtra("callerId", ctx.packageName),
            Intent(Intent.ACTION_VIEW, uri)
        )
        for (i in tries) {
            try {
                if (activity != null) activity.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            } catch (e: Throwable) {}
        }
        return false
    }

    /**
     * Resumo por dia dos últimos dias (1 a 90). Cada tipo é pedido à parte: um tipo sem autorização não
     * impede os outros. O Health Connect junta as fontes e tira duplicados (relógio e telefone).
     */
    fun daily(ctx: Context, days: Int, promise: Promise) {
        val c = client(ctx)
        if (c == null) { promise.resolve(mapOf("days" to emptyMap<String, Any>(), "sources" to emptyList<String>())); return }
        val n = days.coerceIn(1, 90)
        scope.launch {
            val out = linkedMapOf<String, MutableMap<String, Any?>>()
            val sources = linkedSetOf<String>()
            val start = LocalDate.now().minusDays((n - 1).toLong()).atStartOfDay()
            val end = LocalDate.now().plusDays(1).atStartOfDay()
            val granted = try { c.permissionController.getGrantedPermissions() } catch (e: Throwable) { emptySet<String>() }
            fun can(type: KClass<out Record>) = granted.contains(HealthPermission.getReadPermission(type))
            fun put(day: LocalDateTime, key: String, v: Any?) {
                if (v == null) return
                out.getOrPut(day.toLocalDate().toString()) { mutableMapOf() }[key] = v
            }
            suspend fun each(type: KClass<out Record>, request: AggregateGroupByPeriodRequest, block: (LocalDateTime, androidx.health.connect.client.aggregate.AggregationResult) -> Unit) {
                if (!can(type)) return
                try {
                    for (g in c.aggregateGroupByPeriod(request)) {
                        block(g.startTime, g.result)
                        for (o in g.result.dataOrigins) sources.add(o.packageName)
                    }
                } catch (e: Throwable) {}
            }
            fun req(vararg m: androidx.health.connect.client.aggregate.AggregateMetric<*>) =
                AggregateGroupByPeriodRequest(metrics = m.toSet(), timeRangeFilter = TimeRangeFilter.between(start, end), timeRangeSlicer = Period.ofDays(1))

            each(StepsRecord::class, req(StepsRecord.COUNT_TOTAL)) { d, r -> put(d, "steps", r[StepsRecord.COUNT_TOTAL]?.toDouble()) }
            each(TotalCaloriesBurnedRecord::class, req(TotalCaloriesBurnedRecord.ENERGY_TOTAL)) { d, r -> put(d, "kcal", r[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories) }
            each(HydrationRecord::class, req(HydrationRecord.VOLUME_TOTAL)) { d, r -> put(d, "waterMl", r[HydrationRecord.VOLUME_TOTAL]?.inMilliliters) }
            each(SleepSessionRecord::class, req(SleepSessionRecord.SLEEP_DURATION_TOTAL)) { d, r -> put(d, "sleepMin", r[SleepSessionRecord.SLEEP_DURATION_TOTAL]?.toMinutes()?.toDouble()) }
            each(ExerciseSessionRecord::class, req(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL)) { d, r -> put(d, "exerciseMin", r[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.toMinutes()?.toDouble()) }
            each(RestingHeartRateRecord::class, req(RestingHeartRateRecord.BPM_AVG)) { d, r -> put(d, "restingHr", r[RestingHeartRateRecord.BPM_AVG]?.toDouble()) }
            each(HeartRateRecord::class, req(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX)) { d, r ->
                put(d, "hrAvg", r[HeartRateRecord.BPM_AVG]?.toDouble())
                put(d, "hrMin", r[HeartRateRecord.BPM_MIN]?.toDouble())
                put(d, "hrMax", r[HeartRateRecord.BPM_MAX]?.toDouble())
            }
            each(WeightRecord::class, req(WeightRecord.WEIGHT_AVG)) { d, r -> put(d, "weightKg", r[WeightRecord.WEIGHT_AVG]?.inKilograms) }
            promise.resolve(mapOf("days" to out, "sources" to sources.toList()))
        }
    }

    /** Sessões de sono e de exercício dos últimos dias, com início, fim, título, tipo e app de origem. */
    fun sessions(ctx: Context, days: Int, promise: Promise) {
        val c = client(ctx)
        if (c == null) { promise.resolve(mapOf("sleep" to emptyList<Any>(), "exercise" to emptyList<Any>())); return }
        val n = days.coerceIn(1, 90)
        scope.launch {
            val end = Instant.now()
            val start = end.minusSeconds(n * 86400L)
            val sleep = mutableListOf<Map<String, Any?>>()
            val exercise = mutableListOf<Map<String, Any?>>()
            try {
                var token: String? = null
                var pages = 0
                do {
                    val r = c.readRecords(ReadRecordsRequest(recordType = SleepSessionRecord::class, timeRangeFilter = TimeRangeFilter.between(start, end), ascendingOrder = false, pageSize = 200, pageToken = token))
                    for (s in r.records) sleep.add(mapOf(
                        "start" to s.startTime.toEpochMilli().toDouble(), "end" to s.endTime.toEpochMilli().toDouble(),
                        "title" to s.title, "source" to s.metadata.dataOrigin.packageName, "stages" to s.stages.size.toDouble()
                    ))
                    token = r.pageToken
                    pages++
                } while (!token.isNullOrEmpty() && pages < 5)
            } catch (e: Throwable) {}
            try {
                var token: String? = null
                var pages = 0
                do {
                    val r = c.readRecords(ReadRecordsRequest(recordType = ExerciseSessionRecord::class, timeRangeFilter = TimeRangeFilter.between(start, end), ascendingOrder = false, pageSize = 200, pageToken = token))
                    for (s in r.records) exercise.add(mapOf(
                        "start" to s.startTime.toEpochMilli().toDouble(), "end" to s.endTime.toEpochMilli().toDouble(),
                        "title" to s.title, "type" to s.exerciseType.toDouble(), "source" to s.metadata.dataOrigin.packageName
                    ))
                    token = r.pageToken
                    pages++
                } while (!token.isNullOrEmpty() && pages < 5)
            } catch (e: Throwable) {}
            promise.resolve(mapOf("sleep" to sleep, "exercise" to exercise))
        }
    }

    /** Última frequência cardíaca medida nas últimas 24 horas, com a hora e a app de origem. */
    fun latestHeartRate(ctx: Context, promise: Promise) {
        val c = client(ctx)
        if (c == null) { promise.resolve(null); return }
        scope.launch {
            try {
                val end = Instant.now()
                val r = c.readRecords(ReadRecordsRequest(recordType = HeartRateRecord::class, timeRangeFilter = TimeRangeFilter.between(end.minusSeconds(86400L), end), ascendingOrder = false, pageSize = 5))
                val rec = r.records.firstOrNull()
                val sample = rec?.samples?.maxByOrNull { it.time }
                if (rec == null || sample == null) promise.resolve(null)
                else promise.resolve(mapOf("bpm" to sample.beatsPerMinute.toDouble(), "at" to sample.time.toEpochMilli().toDouble(), "source" to rec.metadata.dataOrigin.packageName))
            } catch (e: Throwable) {
                promise.resolve(null)
            }
        }
    }

    private fun offset(at: Instant): ZoneOffset = ZoneId.systemDefault().rules.getOffset(at)

    private fun insert(ctx: Context, promise: Promise, build: () -> Record) {
        val c = client(ctx)
        if (c == null) { promise.resolve(false); return }
        scope.launch {
            try {
                c.insertRecords(listOf(build()))
                promise.resolve(true)
            } catch (e: Throwable) {
                promise.resolve(false)
            }
        }
    }

    fun writeHydration(ctx: Context, ml: Double, atMs: Double, promise: Promise) {
        if (ml <= 0 || ml > 5000) { promise.resolve(false); return }
        val endAt = Instant.ofEpochMilli(atMs.toLong())
        val startAt = endAt.minusSeconds(60)
        insert(ctx, promise) {
            HydrationRecord(startTime = startAt, startZoneOffset = offset(startAt), endTime = endAt, endZoneOffset = offset(endAt),
                volume = Volume.milliliters(ml), metadata = Metadata.manualEntry())
        }
    }

    fun writeWeight(ctx: Context, kg: Double, atMs: Double, promise: Promise) {
        if (kg < 20 || kg > 400) { promise.resolve(false); return }
        val at = Instant.ofEpochMilli(atMs.toLong())
        insert(ctx, promise) {
            WeightRecord(time = at, zoneOffset = offset(at), weight = Mass.kilograms(kg), metadata = Metadata.manualEntry())
        }
    }

    fun writeExercise(ctx: Context, startMs: Double, endMs: Double, type: Int, title: String, promise: Promise) {
        val s = Instant.ofEpochMilli(startMs.toLong())
        val e = Instant.ofEpochMilli(endMs.toLong())
        if (!e.isAfter(s)) { promise.resolve(false); return }
        insert(ctx, promise) {
            ExerciseSessionRecord(startTime = s, startZoneOffset = offset(s), endTime = e, endZoneOffset = offset(e),
                exerciseType = type, title = title.take(100), metadata = Metadata.manualEntry())
        }
    }
}
