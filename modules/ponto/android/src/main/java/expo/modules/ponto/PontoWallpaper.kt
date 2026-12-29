package expo.modules.ponto

import android.app.WallpaperColors
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Canvas
import android.graphics.Color
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.service.wallpaper.WallpaperService
import android.view.SurfaceHolder
import java.util.Calendar

/**
 * Fundo animado do NOTHING: relógio em pontos, data e bateria, redesenhado a cada minuto
 * e quando o ecrã fica visível. Nos aparelhos que aceitam fundos animados no bloqueio,
 * também aparece aí. Não corre nada quando o ecrã está desligado.
 */
class PontoWallpaper : WallpaperService() {
    override fun onCreateEngine(): Engine = PontoEngine()

    companion object {
        /** Aviso interno: as cores do tema mudaram (SystemTheme.setLiveColors). */
        const val ACTION_COLORS = "expo.modules.ponto.CORES_DO_TEMA"
    }

    inner class PontoEngine : Engine() {
        private val handler = Handler(Looper.getMainLooper())
        private var visible = false
        private var pulse = 0
        private val tick = object : BroadcastReceiver() {
            override fun onReceive(c: Context?, i: Intent?) { draw() }
        }
        private val blink = object : Runnable {
            override fun run() {
                if (!visible) return
                pulse++
                draw()
                if (pulse < 6) handler.postDelayed(this, 500)
            }
        }

        private val colors = object : BroadcastReceiver() {
            override fun onReceive(c: Context?, i: Intent?) {
                if (Build.VERSION.SDK_INT >= 27) try { notifyColorsChanged() } catch (e: Throwable) {}
                draw()
            }
        }

        override fun onCreate(surfaceHolder: SurfaceHolder) {
            super.onCreate(surfaceHolder)
            val f = IntentFilter().apply { addAction(Intent.ACTION_TIME_TICK); addAction(Intent.ACTION_TIME_CHANGED); addAction(Intent.ACTION_TIMEZONE_CHANGED) }
            applicationContext.registerReceiver(tick, f)
            try {
                val cf = IntentFilter(ACTION_COLORS)
                if (Build.VERSION.SDK_INT >= 33) applicationContext.registerReceiver(colors, cf, Context.RECEIVER_NOT_EXPORTED)
                else applicationContext.registerReceiver(colors, cf)
            } catch (e: Throwable) {}
        }

        /**
         * Cores do fundo animado para o Android: a cor de destaque do NOTHING passa a ser a cor de partida
         * das cores do sistema (Material You, Paleta de cores da One UI). Sem tema escolhido, o vermelho Ponto.
         */
        override fun onComputeColors(): WallpaperColors? {
            if (Build.VERSION.SDK_INT < 27) return null
            return try {
                val p = Ponto.prefs(applicationContext)
                val dark = Ponto.dark(applicationContext)
                val accent = android.graphics.Color.valueOf(parse(p.getString("sistema_destaque", null), Color.rgb(229, 50, 45)))
                val bg = android.graphics.Color.valueOf(parse(p.getString("sistema_fundo", null), if (dark) Color.rgb(10, 10, 10) else Color.rgb(238, 238, 235)))
                if (Build.VERSION.SDK_INT >= 31) WallpaperColors(accent, bg, null, if (dark) 0 else WallpaperColors.HINT_SUPPORTS_DARK_TEXT)
                else WallpaperColors(accent, bg, null)
            } catch (e: Throwable) { null }
        }

        private fun parse(c: String?, fallback: Int): Int = try { if (c == null) fallback else Color.parseColor(c) } catch (e: Throwable) { fallback }

        override fun onDestroy() {
            try { applicationContext.unregisterReceiver(tick) } catch (e: Exception) {}
            try { applicationContext.unregisterReceiver(colors) } catch (e: Exception) {}
            handler.removeCallbacksAndMessages(null)
            super.onDestroy()
        }

        override fun onVisibilityChanged(v: Boolean) {
            visible = v
            handler.removeCallbacksAndMessages(null)
            if (v) { pulse = 0; handler.post(blink) }
        }

        override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) { draw() }

        private fun battery(): Int {
            val bm = applicationContext.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
            return bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        }

        private fun draw() {
            val holder = surfaceHolder ?: return
            var c: Canvas? = null
            try {
                c = holder.lockCanvas() ?: return
                val w = c.width; val h = c.height
                val dark = Ponto.dark(applicationContext)
                val bg = if (dark) Color.rgb(10, 10, 10) else Color.rgb(238, 238, 235)
                val ink = Matrix.paint(if (dark) Color.rgb(242, 242, 239) else Color.rgb(17, 17, 17))
                val off = Matrix.paint(if (dark) Color.rgb(34, 34, 34) else Color.rgb(220, 220, 216))
                val red = Matrix.paint(parse(Ponto.prefs(applicationContext).getString("sistema_destaque", null), Color.rgb(229, 50, 45)))
                c.drawColor(bg)
                Matrix.texture(c, w, h, w / 26f, Matrix.paint(if (dark) Color.rgb(26, 26, 26) else Color.rgb(226, 226, 222)))

                val now = Calendar.getInstance()
                val hh = String.format("%02d", now.get(Calendar.HOUR_OF_DAY))
                val mm = String.format("%02d", now.get(Calendar.MINUTE))
                val text = "$hh:$mm"
                val pitch = (w * 0.84f) / Matrix.cells(text)
                val x = (w - pitch * Matrix.cells(text)) / 2
                val y = h * 0.3f
                // Os dois pontos piscam ao acordar o ecrã, depois ficam fixos.
                Matrix.draw(c, text, x, y, pitch, ink, if (pulse % 2 == 1 && pulse < 6) off else red, off)

                // Semana: hoje a vermelho.
                val pad = w * 0.12f
                val step = (w - pad * 2) / 7f
                val today = (now.get(Calendar.DAY_OF_WEEK) + 5) % 7
                val wy = y + pitch * 9.5f
                for (i in 0 until 7) c.drawCircle(pad + step * i + step / 2, wy, step * 0.12f, if (i == today) red else if (i < today) ink else off)

                // Bateria em anel de 24 pontos.
                val b = battery()
                if (b >= 0) {
                    val cx = w / 2f; val cy = h * 0.72f; val r = w * 0.1f
                    for (i in 0 until 24) {
                        val a = Math.toRadians(i * 15.0 - 90)
                        val on = i < (b * 24 / 100)
                        c.drawCircle(cx + (r * Math.cos(a)).toFloat(), cy + (r * Math.sin(a)).toFloat(), w * 0.009f, if (on) (if (b <= 15) red else ink) else off)
                    }
                    val bt = b.toString()
                    val bp = (r * 1.1f) / Matrix.cells(bt)
                    Matrix.draw(c, bt, cx - bp * Matrix.cells(bt) / 2, cy - bp * 3.5f, bp, ink)
                }
            } catch (e: Exception) {
            } finally {
                if (c != null) try { holder.unlockCanvasAndPost(c) } catch (e: Exception) {}
            }
        }
    }
}
