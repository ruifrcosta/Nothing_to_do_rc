package expo.modules.ponto

import android.app.Activity
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Política de dados da app Saúde, mostrada pelo Health Connect quando a pessoa toca em "política de
 * privacidade" no ecrã de autorizações (Android 13 ou inferior: ACTION_SHOW_PERMISSIONS_RATIONALE;
 * Android 14 ou superior: VIEW_PERMISSION_USAGE com a categoria HEALTH_PERMISSIONS, pelo activity-alias).
 * O botão abre a mesma explicação dentro do NOTHING (nothingapp://m/health/privacidade).
 */
class HealthPrivacyActivity : Activity() {

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val dark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        val bg = if (dark) Color.BLACK else Color.parseColor("#F4F4F2")
        val ink = if (dark) Color.WHITE else Color.parseColor("#111111")
        val muted = if (dark) Color.parseColor("#9A9A9A") else Color.parseColor("#6B6B6B")

        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(48), dp(24), dp(32))
        }
        fun text(s: String, size: Float, color: Int, bold: Boolean = false, top: Int = 12) {
            col.addView(TextView(this).apply {
                text = s
                setTextColor(color)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
                if (bold) typeface = Typeface.DEFAULT_BOLD
                setLineSpacing(0f, 1.35f)
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(top) })
        }

        text("Saúde no NOTHING", 30f, ink, true, 0)
        text("Como o NOTHING usa os dados do Health Connect", 16f, muted, false, 6)
        text("O que lê", 18f, ink, true, 24)
        text("Passos, frequência cardíaca, frequência cardíaca em repouso, sono, sessões de exercício, calorias gastas, peso e água. Só os tipos que autorizar no Health Connect.", 16f, ink)
        text("Para quê", 18f, ink, true, 20)
        text("Mostrar o resumo do dia na app Saúde, os gráficos da semana e as sugestões do treinador local de jejum e de bem-estar.", 16f, ink)
        text("Onde ficam", 18f, ink, true, 20)
        text("No telefone. O NOTHING não envia dados de saúde para servidores, não os vende e não os usa para publicidade. A cópia na nuvem do NOTHING não inclui dados do Health Connect.", 16f, ink)
        text("O que escreve", 18f, ink, true, 20)
        text("Só água, peso e treinos que registar no NOTHING, e só com a autorização de escrita.", 16f, ink)
        text("Como retirar", 18f, ink, true, 20)
        text("Nas definições do Health Connect pode retirar cada autorização a qualquer momento. Na app Saúde do NOTHING pode apagar os dados guardados por área.", 16f, ink)

        val open = Button(this).apply {
            text = "Abrir a app Saúde"
            setAllCaps(false)
            setTextColor(if (dark) Color.BLACK else Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            background = GradientDrawable().apply { cornerRadius = dp(24).toFloat(); setColor(ink) }
            gravity = Gravity.CENTER
            setOnClickListener {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/health/privacidade")).setPackage(packageName))
                } catch (e: Exception) {}
                finish()
            }
        }
        col.addView(open, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52)).apply { topMargin = dp(32) })

        val scroll = ScrollView(this).apply { setBackgroundColor(bg); addView(col) }
        setContentView(scroll)
    }
}
