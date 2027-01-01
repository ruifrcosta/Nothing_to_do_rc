package expo.modules.ponto.relogio

import android.app.Activity
import expo.modules.ponto.Lingua
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import expo.modules.ponto.R

/**
 * Ecrã completo do alarme a tocar, por cima do ecrã de bloqueio e com o ecrã a acender: hora grande,
 * nome do alarme, Adiar e Parar. As teclas de volume adiam (ou param o temporizador).
 * Desenhado em código, sem React Native, para abrir depressa com o telefone bloqueado.
 */
class AlarmActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())
    private var clock: TextView? = null
    private val tick = object : Runnable {
        override fun run() {
            clock?.text = ClockScheduler.hhmm(System.currentTimeMillis())
            handler.postDelayed(this, 5000L)
        }
    }

    private fun dp(v: Float) = v * resources.displayMetrics.density

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val info = Ringing.current
        if (info == null) { finish(); return }
        Ringing.onEnd = { runOnUiThread { finish() } }
        setContentView(build(info))
    }

    private fun pill(text: String, filled: Boolean, onClick: () -> Unit): TextView = TextView(this).apply {
        this.text = text
        textSize = 18f
        gravity = Gravity.CENTER
        setTextColor(Color.WHITE)
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        minHeight = dp(64f).toInt()
        background = GradientDrawable().apply {
            cornerRadius = dp(32f)
            if (filled) setColor(Color.parseColor("#E5322D")) else { setColor(Color.TRANSPARENT); setStroke(dp(1.5f).toInt(), Color.WHITE) }
        }
        isClickable = true
        isFocusable = true
        contentDescription = text
        setOnClickListener { onClick() }
    }

    private fun build(info: RingInfo): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(Color.BLACK)
            val p = dp(28f).toInt()
            setPadding(p, dp(96f).toInt(), p, dp(56f).toInt())
        }
        val dot = View(this).apply {
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(Color.parseColor("#E5322D")) }
        }
        root.addView(dot, LinearLayout.LayoutParams(dp(10f).toInt(), dp(10f).toInt()).apply { bottomMargin = dp(24f).toInt() })
        clock = TextView(this).apply {
            textSize = 84f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            try { typeface = resources.getFont(R.font.doto) } catch (e: Exception) {}
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        }
        root.addView(clock, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        val label = TextView(this).apply {
            text = if (info.kind == AlarmService.KIND_TIMER) Lingua.s(this@AlarmActivity, R.string.relogio_tempo_terminou_de, info.label) else info.label
            textSize = 20f
            setTextColor(Color.parseColor("#BDBDBD"))
            gravity = Gravity.CENTER
        }
        root.addView(label, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(12f).toInt() })
        root.addView(View(this), LinearLayout.LayoutParams(1, 0, 1f))
        if (info.canSnooze) {
            root.addView(pill(Lingua.s(this, R.string.relogio_adiar_minutos, info.snoozeMin), false) { AlarmService.command(this, AlarmService.ACTION_SNOOZE) },
                LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(14f).toInt() })
        } else if (info.kind == AlarmService.KIND_TIMER) {
            root.addView(pill(Lingua.s(this, R.string.relogio_mais_um_minuto), false) { AlarmService.command(this, AlarmService.ACTION_TIMER_AGAIN) },
                LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(14f).toInt() })
        }
        root.addView(pill(Lingua.s(this, R.string.relogio_parar), true) { AlarmService.command(this, AlarmService.ACTION_DISMISS) },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        return root
    }

    override fun onResume() {
        super.onResume()
        if (Ringing.current == null) { finish(); return }
        handler.post(tick)
    }

    override fun onPause() {
        handler.removeCallbacks(tick)
        super.onPause()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
            val r = Ringing.current
            AlarmService.command(this, if (r?.canSnooze == true) AlarmService.ACTION_SNOOZE else AlarmService.ACTION_DISMISS)
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    @Deprecated("Android antigo")
    override fun onBackPressed() {
        // Voltar não pára o alarme: é preciso escolher Adiar ou Parar.
    }

    override fun onDestroy() {
        handler.removeCallbacks(tick)
        super.onDestroy()
    }
}
