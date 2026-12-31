package expo.modules.ponto.fundoanimado

import android.app.WallpaperColors
import android.app.WallpaperManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.graphics.Canvas
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.Process
import android.service.wallpaper.WallpaperService
import android.view.Choreographer
import android.view.MotionEvent
import android.view.SurfaceHolder
import expo.modules.ponto.Ponto
import expo.modules.ponto.PontoWallpaper

/**
 * Fundo animado do FDAIE para o Android: funciona no ecrã inicial e no bloqueio com qualquer launcher.
 * Cenas em Cena.kt e CenaMotor.kt (pontos que ondulam, partículas que seguem o dedo, Cursor a respirar, fluxo com grão),
 * com as cores do tema guardadas por CenaStore.
 *
 * Gasto: desenha numa linha própria (não toca na linha principal da app), ao ritmo do vsync com limite de fotogramas,
 * pára quando não está visível e quando nada se mexe, e no modo de poupança de bateria só anima enquanto há toque.
 */
class FundoAnimadoService : WallpaperService() {
    override fun onCreateEngine(): Engine = Motor()

    inner class Motor : Engine(), Choreographer.FrameCallback, SharedPreferences.OnSharedPreferenceChangeListener {
        private val fio = HandlerThread("fdaie-fundo", Process.THREAD_PRIORITY_DISPLAY).apply { start() }
        private val h = Handler(fio.looper)
        private val cena = CenaMotor(resources.displayMetrics.density)
        private val trinco = Any()
        private var coreo: Choreographer? = null
        private var superficie = false
        private var visivel = false
        private var agendado = false
        private var pendente = true
        private var ultimoNs = 0L
        private var hardware = Build.VERSION.SDK_INT >= 26

        private val energia = object : BroadcastReceiver() {
            override fun onReceive(c: Context?, i: Intent?) {
                val ps = CenaStore.poupanca(applicationContext)
                h.post { cena.poupanca = ps; pendente = true; pedir() }
            }
        }

        /** "Aplicar ao telefone" com este fundo activo: as cores mudam sem trocar de fundo (SystemTheme.setLiveColors). */
        private val coresDoTema = object : BroadcastReceiver() {
            override fun onReceive(c: Context?, i: Intent?) {
                if (Build.VERSION.SDK_INT >= 27) try { notifyColorsChanged() } catch (e: Throwable) {}
            }
        }

        override fun onCreate(holder: SurfaceHolder) {
            super.onCreate(holder)
            setTouchEventsEnabled(true)
            if (Build.VERSION.SDK_INT >= 27) try { setOffsetNotificationsEnabled(true) } catch (e: Throwable) {}
            val p = CenaStore.ler(applicationContext)
            val ps = CenaStore.poupanca(applicationContext)
            val rd = CenaStore.reduzido(applicationContext)
            h.post {
                coreo = Choreographer.getInstance()
                cena.definir(p); cena.poupanca = ps; cena.reduzido = rd
            }
            CenaStore.prefs(applicationContext).registerOnSharedPreferenceChangeListener(this)
            try { applicationContext.registerReceiver(energia, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)) } catch (e: Throwable) {}
            try {
                val cf = IntentFilter(PontoWallpaper.ACTION_COLORS)
                if (Build.VERSION.SDK_INT >= 33) applicationContext.registerReceiver(coresDoTema, cf, Context.RECEIVER_NOT_EXPORTED)
                else applicationContext.registerReceiver(coresDoTema, cf)
            } catch (e: Throwable) {}
        }

        override fun onDestroy() {
            CenaStore.prefs(applicationContext).unregisterOnSharedPreferenceChangeListener(this)
            try { applicationContext.unregisterReceiver(energia) } catch (e: Throwable) {}
            try { applicationContext.unregisterReceiver(coresDoTema) } catch (e: Throwable) {}
            synchronized(trinco) { superficie = false }
            h.post { coreo?.removeFrameCallback(this); cena.libertar() }
            fio.quitSafely()
            super.onDestroy()
        }

        override fun onSharedPreferenceChanged(sp: SharedPreferences?, key: String?) {
            val p = CenaStore.ler(applicationContext)
            h.post { cena.definir(p); pendente = true; pedir() }
            if (Build.VERSION.SDK_INT >= 27) try { notifyColorsChanged() } catch (e: Throwable) {}
        }

        override fun onSurfaceCreated(holder: SurfaceHolder) {
            super.onSurfaceCreated(holder)
            synchronized(trinco) { superficie = true }
        }

        override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
            super.onSurfaceChanged(holder, format, width, height)
            synchronized(trinco) { superficie = true }
            h.post { cena.tamanho(width, height); pendente = true; pedir() }
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder) {
            // O Android exige que o desenho pare antes de esta chamada voltar: o trinco garante-o.
            synchronized(trinco) { superficie = false }
            super.onSurfaceDestroyed(holder)
        }

        override fun onVisibilityChanged(v: Boolean) {
            val rd = if (v) CenaStore.reduzido(applicationContext) else false
            val ps = if (v) CenaStore.poupanca(applicationContext) else false
            h.post {
                visivel = v
                if (v) { cena.reduzido = rd; cena.poupanca = ps; pendente = true; pedir() }
                else { coreo?.removeFrameCallback(this); agendado = false }
            }
        }

        override fun onTouchEvent(e: MotionEvent) {
            val fase = when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> 0
                MotionEvent.ACTION_MOVE -> 1
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> 2
                else -> -1
            }
            if (fase < 0) return
            val x = e.x; val y = e.y; val agora = System.nanoTime()
            h.post { cena.toque(x, y, fase, agora); pedir() }
        }

        override fun onCommand(action: String?, x: Int, y: Int, z: Int, extras: Bundle?, resultRequested: Boolean): Bundle? {
            if (action == WallpaperManager.COMMAND_TAP) {
                val agora = System.nanoTime()
                h.post { cena.toque(x.toFloat(), y.toFloat(), 3, agora); pedir() }
            }
            return null
        }

        override fun onOffsetsChanged(xOffset: Float, yOffset: Float, xStep: Float, yStep: Float, xPixels: Int, yPixels: Int) {
            h.post { cena.deslocX = xOffset.coerceIn(0f, 1f); pendente = true; pedir() }
        }

        /** Cores para o Android (Material You, Paleta da One UI): o destaque da cena e o fundo. */
        override fun onComputeColors(): WallpaperColors? {
            if (Build.VERSION.SDK_INT < 27) return null
            return try {
                val p = CenaStore.ler(applicationContext)
                // A cor de partida escolhida em Aplicar ao telefone, se houver; senão o destaque da cena.
                val seed = Cor.parse(Ponto.prefs(applicationContext).getString("sistema_destaque", null), p.destaque)
                val a = android.graphics.Color.valueOf(seed)
                val b = android.graphics.Color.valueOf(p.fundo)
                val c = android.graphics.Color.valueOf(p.tinta)
                if (Build.VERSION.SDK_INT >= 31) WallpaperColors(a, b, c, if (Cor.luz(p.fundo) > 0.5f) WallpaperColors.HINT_SUPPORTS_DARK_TEXT else 0)
                else WallpaperColors(a, b, c)
            } catch (e: Throwable) { null }
        }

        /** Na linha do fundo: pede o próximo vsync, se fizer falta. */
        private fun pedir() {
            if (!visivel || agendado) return
            val c = coreo ?: return
            agendado = true
            c.postFrameCallback(this)
        }

        override fun doFrame(frameTimeNanos: Long) {
            agendado = false
            if (!visivel) return
            val fps = cena.fps(frameTimeNanos)
            if (pendente || Ritmo.desenhar(ultimoNs, frameTimeNanos, fps)) {
                pendente = false
                ultimoNs = frameTimeNanos
                desenhar(frameTimeNanos)
            }
            if (cena.fps(frameTimeNanos) > 0) pedir()
        }

        private fun desenhar(ns: Long) {
            synchronized(trinco) {
                if (!superficie) return
                val holder = surfaceHolder ?: return
                var c: Canvas? = null
                try {
                    c = if (hardware) try { holder.lockHardwareCanvas() } catch (e: Throwable) { hardware = false; holder.lockCanvas() } else holder.lockCanvas()
                    if (c == null) return
                    cena.desenhar(c, ns)
                } catch (e: Throwable) {
                } finally {
                    if (c != null) try { holder.unlockCanvasAndPost(c) } catch (e: Throwable) {}
                }
            }
        }
    }
}
