package com.osam.nothing.watch.complication

import android.app.PendingIntent
import android.content.Intent
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService
import com.osam.nothing.watch.MainActivity
import com.osam.nothing.watch.data.Format
import com.osam.nothing.watch.data.WatchStore

/** Complicação para o mostrador: horas de jejum, em texto curto ou em anel até à meta. */
class FastingComplicationService : SuspendingComplicationDataSourceService() {

    private fun plain(text: String) = PlainComplicationText.Builder(text).build()

    private fun tap(): PendingIntent = PendingIntent.getActivity(
        this,
        0,
        Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun build(type: ComplicationType, active: Boolean, hours: Double, targetH: Double, withTap: Boolean): ComplicationData? {
        val text = if (active) Format.hoursShort(hours) else "0 h"
        val description = plain(if (active) "Jejum: ${Format.hours(hours)} de ${Format.hours(targetH)}" else "Sem jejum activo")
        return when (type) {
            ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(plain(text), description)
                .setTitle(plain("Jejum"))
                .apply { if (withTap) setTapAction(tap()) }
                .build()
            ComplicationType.RANGED_VALUE -> {
                val max = targetH.toFloat().coerceAtLeast(1f)
                RangedValueComplicationData.Builder(hours.toFloat().coerceIn(0f, max), 0f, max, description)
                    .setText(plain(text))
                    .apply { if (withTap) setTapAction(tap()) }
                    .build()
            }
            else -> null
        }
    }

    override fun getPreviewData(type: ComplicationType): ComplicationData? = build(type, true, 14.5, 16.0, false)

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? {
        val now = System.currentTimeMillis()
        val fast = WatchStore.fast(this)
        return build(request.complicationType, fast.active, fast.hours(now), fast.targetH, true) ?: NoDataComplicationData()
    }
}
