package com.osam.nothing.watch.data

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Formatos em português de Angola e Portugal. */
object Format {
    private val locale = Locale("pt", "PT")

    /** "15:42:07" */
    fun clock(ms: Long): String {
        val s = (ms / 1000).coerceAtLeast(0)
        return String.format(Locale.ROOT, "%02d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60)
    }

    /** "15 h 42 min" */
    fun hours(h: Double): String {
        val total = Math.round(h.coerceAtLeast(0.0) * 60).toInt()
        val hh = total / 60
        val mm = total % 60
        return when {
            hh == 0 -> "$mm min"
            mm == 0 -> "$hh h"
            else -> "$hh h $mm min"
        }
    }

    /** Horas curtas para complicações: "15 h" */
    fun hoursShort(h: Double): String = "${h.coerceAtLeast(0.0).toInt()} h"

    /** "14:30" */
    fun time(ms: Long): String = SimpleDateFormat("HH:mm", locale).format(Date(ms))

    /** "1,25 l" ou "750 ml" */
    fun ml(v: Int): String = if (v >= 1000) {
        val nf = NumberFormat.getNumberInstance(locale).apply { maximumFractionDigits = 2; minimumFractionDigits = 0 }
        "${nf.format(v / 1000.0)} l"
    } else "$v ml"

    fun int(v: Int): String = NumberFormat.getIntegerInstance(locale).format(v)

    /** "há 3 min", "há 2 h" */
    fun ago(ms: Long, now: Long): String {
        val m = ((now - ms) / 60_000).coerceAtLeast(0)
        return when {
            m < 1 -> "agora"
            m < 60 -> "há $m min"
            m < 60 * 24 -> "há ${m / 60} h"
            else -> "há ${m / (60 * 24)} dias"
        }
    }
}
