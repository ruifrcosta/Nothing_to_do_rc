package expo.modules.ponto

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.os.BatteryManager
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.view.KeyEvent
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/** Base comum: desenha o widget em cada actualização e quando muda de tamanho. */
abstract class PontoWidget : AppWidgetProvider() {
    abstract fun build(ctx: Context, mgr: AppWidgetManager, id: Int): RemoteViews

    override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
        for (id in ids) mgr.updateAppWidget(id, build(context, mgr, id))
    }

    override fun onAppWidgetOptionsChanged(context: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) {
        mgr.updateAppWidget(id, build(context, mgr, id))
    }

    protected fun openActivity(ctx: Context, code: Int, intent: Intent?): PendingIntent? {
        val i = intent ?: return null
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    protected fun launch(ctx: Context, vararg pkgs: String): Intent? {
        for (p in pkgs) ctx.packageManager.getLaunchIntentForPackage(p)?.let { return it }
        return null
    }
}

/** Relógio em pontos: horas, ponto vermelho, minutos e a data. O TextClock mantém-no certo ao minuto. */
class ClockWidget : PontoWidget() {
    override fun build(ctx: Context, mgr: AppWidgetManager, id: Int): RemoteViews {
        val v = RemoteViews(ctx.packageName, R.layout.widget_clock)
        v.setTextColor(R.id.hh, Ponto.ink(ctx))
        v.setTextColor(R.id.mm, Ponto.ink(ctx))
        v.setTextColor(R.id.date, Ponto.sub(ctx))
        // Abre o Relógio do próprio NOTHING (alarmes, temporizador, cronómetro), não a app de relógio do telefone.
        val clock = Intent(Intent.ACTION_VIEW, android.net.Uri.parse("nothingapp://m/clock")).setPackage(ctx.packageName)
        openActivity(ctx, 10, clock)?.let { v.setOnClickPendingIntent(R.id.root, it) }
        return v
    }
}

/** Os próximos 7 dias, com hoje a vermelho. Actualiza de 30 em 30 minutos. */
class WeekWidget : PontoWidget() {
    override fun build(ctx: Context, mgr: AppWidgetManager, id: Int): RemoteViews {
        val (w, h0) = Ponto.widgetSize(ctx, mgr, id, 250, 60)
        val h = h0.coerceAtMost(Ponto.px(ctx, 80f).toInt())
        val (bmp, c) = Ponto.bitmap(w, h)
        val col = w / 7f
        val dayP = Ponto.paint(Ponto.sub(ctx), Ponto.px(ctx, 12f)).apply { textAlign = Paint.Align.CENTER }
        val numP = Ponto.paint(Ponto.ink(ctx), Ponto.px(ctx, 26f), Ponto.font(ctx)).apply { textAlign = Paint.Align.CENTER }
        val red = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Ponto.RED }
        val fmt = SimpleDateFormat("EEE", Locale.getDefault())
        val cal = Calendar.getInstance()
        for (i in 0 until 7) {
            val cx = col * i + col / 2
            val day = fmt.format(cal.time).replace(".", "").lowercase(Locale.getDefault()).take(3)
            c.drawText(day, cx, h * 0.30f, dayP)
            numP.color = if (i == 0) Ponto.RED else Ponto.ink(ctx)
            c.drawText(cal.get(Calendar.DAY_OF_MONTH).toString(), cx, h * 0.74f, numP)
            if (i == 0) c.drawCircle(cx, h * 0.92f, Ponto.px(ctx, 2.5f), red)
            cal.add(Calendar.DAY_OF_MONTH, 1)
        }
        val v = RemoteViews(ctx.packageName, R.layout.widget_week)
        v.setImageViewBitmap(R.id.img, bmp)
        val calApp = launch(ctx, "com.samsung.android.calendar", "com.google.android.calendar")
        openActivity(ctx, 20, calApp)?.let { v.setOnClickPendingIntent(R.id.root, it) }
        return v
    }
}

/** Bateria em pontos. Fica vermelha abaixo de 20%. */
class BatteryWidget : PontoWidget() {
    override fun build(ctx: Context, mgr: AppWidgetManager, id: Int): RemoteViews {
        val bm = ctx.getSystemService(BatteryManager::class.java)
        val level = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.coerceIn(0, 100) ?: 0
        val charging = bm?.isCharging ?: false
        val (w, h) = Ponto.widgetSize(ctx, mgr, id, 110, 110)
        val (bmp, c) = Ponto.bitmap(w, h)
        val big = Ponto.paint(Ponto.ink(ctx), (h * 0.42f).coerceAtMost(w * 0.42f), Ponto.font(ctx))
        val y = h * 0.50f
        c.drawText(level.toString(), 0f, y, big)
        val pct = Ponto.paint(Ponto.sub(ctx), big.textSize * 0.35f, Ponto.font(ctx))
        c.drawText("%", big.measureText(level.toString()) + Ponto.px(ctx, 4f), y, pct)
        val r = (w / 10f / 2f * 0.55f).coerceAtMost(Ponto.px(ctx, 4f))
        val gap = (w - 20 * r) / 9f
        val filled = Math.round(level / 10f)
        Ponto.dots(c, 0f, h * 0.66f, 10, filled, r, gap.coerceAtLeast(1f), Ponto.ink(ctx), Ponto.track(ctx), level < 20)
        val lab = Ponto.paint(Ponto.sub(ctx), Ponto.px(ctx, 13f))
        c.drawText(if (charging) "a carregar" else "bateria", 0f, h * 0.88f, lab)
        val v = RemoteViews(ctx.packageName, R.layout.widget_battery)
        v.setImageViewBitmap(R.id.img, bmp)
        openActivity(ctx, 30, Intent(Intent.ACTION_POWER_USAGE_SUMMARY))?.let { v.setOnClickPendingIntent(R.id.root, it) }
        return v
    }
}

/** Barra de pesquisa: abre a app Google. */
class SearchWidget : PontoWidget() {
    override fun build(ctx: Context, mgr: AppWidgetManager, id: Int): RemoteViews {
        val (w, _) = Ponto.widgetSize(ctx, mgr, id, 250, 56)
        val h = Ponto.px(ctx, 56f).toInt()
        val (bmp, c) = Ponto.bitmap(w, h)
        val p = Ponto.paint(Ponto.sub(ctx), Ponto.px(ctx, 20f), Ponto.font(ctx))
        c.drawText("pesquisar", Ponto.px(ctx, 22f), h / 2f + p.textSize / 3f, p)
        val red = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Ponto.RED }
        c.drawCircle(w - Ponto.px(ctx, 26f), h / 2f, Ponto.px(ctx, 5f), red)
        val v = RemoteViews(ctx.packageName, R.layout.widget_search)
        v.setImageViewBitmap(R.id.img, bmp)
        v.setInt(R.id.img, "setBackgroundResource", if (Ponto.dark(ctx)) R.drawable.bg_pill_dark else R.drawable.bg_pill_light)
        val search = launch(ctx, "com.google.android.googlequicksearchbox") ?: Intent(Intent.ACTION_WEB_SEARCH)
        openActivity(ctx, 40, search)?.let { v.setOnClickPendingIntent(R.id.root, it) }
        return v
    }
}

/** Leitor de música: capa, título, artista, progresso em pontos e controlos. */
class PlayerWidget : PontoWidget() {

    companion object {
        const val ACTION = "app.ponto.tema.MEDIA"
        const val EXTRA = "code"

        fun refresh(ctx: Context) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, PlayerWidget::class.java))
            if (ids.isEmpty()) return
            val w = PlayerWidget()
            for (id in ids) mgr.updateAppWidget(id, w.build(ctx, mgr, id))
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION) {
            MediaState.send(context, intent.getIntExtra(EXTRA, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE))
            return
        }
        super.onReceive(context, intent)
    }

    private fun cmd(ctx: Context, code: Int): PendingIntent {
        val i = Intent(ctx, PlayerWidget::class.java).setAction(ACTION).putExtra(EXTRA, code)
        return PendingIntent.getBroadcast(ctx, 100 + code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    override fun build(ctx: Context, mgr: AppWidgetManager, id: Int): RemoteViews {
        val s = MediaState
        val access = s.hasAccess(ctx)
        val (w0, _) = Ponto.widgetSize(ctx, mgr, id, 250, 110)
        val w = (w0 - Ponto.px(ctx, 134f)).toInt().coerceAtLeast(Ponto.px(ctx, 100f).toInt())
        val h = Ponto.px(ctx, 70f).toInt()
        val (bmp, c) = Ponto.bitmap(w, h)

        val title = when {
            !access -> "toca para ligar"
            s.title.isBlank() -> "nada a tocar"
            else -> s.title.lowercase(Locale.getDefault())
        }
        val artist = when {
            !access -> "dá acesso ao leitor"
            else -> s.artist.lowercase(Locale.getDefault())
        }
        val tp = Ponto.paint(Ponto.ink(ctx), Ponto.px(ctx, 22f), Ponto.font(ctx))
        c.drawText(Ponto.fit(tp, title, w.toFloat()), 0f, Ponto.px(ctx, 22f), tp)
        val ap = Ponto.paint(Ponto.sub(ctx), Ponto.px(ctx, 12f))
        c.drawText(Ponto.fit(ap, artist, w.toFloat()), 0f, Ponto.px(ctx, 40f), ap)

        val dur = s.dur
        val pos = s.positionNow()
        val n = 20
        val filled = if (dur > 0) Math.round(pos.toFloat() / dur * n).coerceIn(0, n) else 0
        val r = Ponto.px(ctx, 2.2f)
        val gap = ((w - 2 * r * n) / (n - 1f)).coerceAtLeast(1f)
        Ponto.dots(c, 0f, Ponto.px(ctx, 52f), n, filled, r, gap, Ponto.ink(ctx), Ponto.track(ctx), true)
        if (dur > 0) {
            val tm = Ponto.paint(Ponto.sub(ctx), Ponto.px(ctx, 10f))
            c.drawText("${fmt(pos)} / ${fmt(dur)}", 0f, Ponto.px(ctx, 68f), tm)
        }

        val v = RemoteViews(ctx.packageName, R.layout.widget_player)
        v.setImageViewBitmap(R.id.info, bmp)
        v.setImageViewBitmap(R.id.cover, cover(ctx, s.art))
        val playing = s.playing && access
        v.setImageViewResource(R.id.play, if (playing) R.drawable.ic_pause else R.drawable.ic_play)
        v.setInt(R.id.play, "setBackgroundResource",
            if (playing) R.drawable.bg_circle_red else if (Ponto.dark(ctx)) R.drawable.bg_circle_dark else R.drawable.bg_circle_light)
        val iconColor = if (playing) 0xFFFFFFFF.toInt() else Ponto.ink(ctx)
        v.setInt(R.id.play, "setColorFilter", iconColor)
        v.setInt(R.id.prev, "setColorFilter", Ponto.ink(ctx))
        v.setInt(R.id.next, "setColorFilter", Ponto.ink(ctx))
        v.setOnClickPendingIntent(R.id.play, cmd(ctx, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE))
        v.setOnClickPendingIntent(R.id.next, cmd(ctx, KeyEvent.KEYCODE_MEDIA_NEXT))
        v.setOnClickPendingIntent(R.id.prev, cmd(ctx, KeyEvent.KEYCODE_MEDIA_PREVIOUS))

        val open = if (!access) MediaState.accessIntent(ctx)
        else if (s.pkg.isNotBlank()) ctx.packageManager.getLaunchIntentForPackage(s.pkg) else null
        openActivity(ctx, 50, open)?.let {
            v.setOnClickPendingIntent(R.id.cover, it)
            v.setOnClickPendingIntent(R.id.info, it)
        }
        return v
    }

    private fun fmt(ms: Long): String {
        val t = ms / 1000
        return "${t / 60}:${(t % 60).toString().padStart(2, '0')}"
    }

    /** Capa a cinzento com cantos redondos; sem capa, uma grelha de pontos. */
    private fun cover(ctx: Context, art: Bitmap?): Bitmap {
        val size = Ponto.px(ctx, 104f).toInt()
        val (out, c) = Ponto.bitmap(size, size)
        val rad = Ponto.px(ctx, 18f)
        val rect = RectF(0f, 0f, size.toFloat(), size.toFloat())
        if (art != null) {
            val scaled = Bitmap.createScaledBitmap(art, size, size, true)
            val p = Paint(Paint.ANTI_ALIAS_FLAG)
            p.shader = BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
            p.colorFilter = ColorMatrixColorFilter(ColorMatrix().apply { setSaturation(0f) })
            c.drawRoundRect(rect, rad, rad, p)
            if (scaled !== art) scaled.recycle()
        } else {
            val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Ponto.track(ctx) }
            c.drawRoundRect(rect, rad, rad, bg)
            val d = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Ponto.sub(ctx) }
            val step = size / 7f
            for (j in 1..6) for (i in 1..6) {
                val dx = i - 3.5f
                val dy = j - 3.5f
                val k = 1f - (Math.sqrt((dx * dx + dy * dy).toDouble()).toFloat() / 3.6f)
                if (k > 0f) c.drawCircle(i * step, j * step, step * 0.32f * k + 1f, d)
            }
        }
        return out
    }
}
