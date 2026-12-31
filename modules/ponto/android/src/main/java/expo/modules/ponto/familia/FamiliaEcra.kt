package expo.modules.ponto.familia

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

/**
 * Ecrã de limite, por cima da app sem tempo: explica porquê, quanto falta para voltar e deixa pedir mais tempo.
 * Desenhado pelo serviço de acessibilidade da Família (TYPE_ACCESSIBILITY_OVERLAY) ou, sem ele, pelo serviço de
 * partilha com a autorização "Mostrar sobre outras apps" (TYPE_APPLICATION_OVERLAY). Cores da identidade FDAIE.
 * A criança sabe sempre que existe: é a própria app que o diz, com o nome de quem definiu as regras na app Família.
 */
object FamiliaEcra {
    private var vista: View? = null
    private var pacoteMostrado: String? = null

    private fun dp(ctx: Context, v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.resources.displayMetrics).toInt()

    fun aMostrar(pacote: String) = pacoteMostrado == pacote && vista != null

    fun mostrar(ctx: Context, tipo: Int, pacote: String, texto: String, aoInicio: () -> Unit) {
        if (aMostrar(pacote)) return
        esconder(ctx)
        val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val fundo = Color.parseColor("#0E0E0F"); val tinta = Color.parseColor("#F3F1EC"); val suave = Color.parseColor("#8E8B85"); val brasa = Color.parseColor("#F25C2A")
        val raiz = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(fundo)
            setPadding(dp(ctx, 32f), dp(ctx, 48f), dp(ctx, 32f), dp(ctx, 48f))
            isClickable = true
            isFocusable = true
        }
        fun texto(t: String, tam: Float, cor: Int, negrito: Boolean = false) = TextView(ctx).apply {
            text = t; setTextColor(cor); textSize = tam; gravity = Gravity.CENTER
            if (negrito) setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, dp(ctx, 8f), 0, dp(ctx, 8f))
        }
        fun botao(t: String, cheio: Boolean, accao: () -> Unit) = TextView(ctx).apply {
            text = t; textSize = 16f; gravity = Gravity.CENTER
            setTextColor(if (cheio) Color.parseColor("#0E0E0F") else tinta)
            background = GradientDrawable().apply { cornerRadius = dp(ctx, 28f).toFloat(); if (cheio) setColor(brasa) else setStroke(dp(ctx, 1f), suave) }
            setPadding(dp(ctx, 24f), dp(ctx, 14f), dp(ctx, 24f), dp(ctx, 14f))
            minWidth = dp(ctx, 240f)
            isClickable = true
            contentDescription = t
            setOnClickListener { accao() }
        }
        val ponto = View(ctx).apply { background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(brasa) } }
        raiz.addView(ponto, LinearLayout.LayoutParams(dp(ctx, 12f), dp(ctx, 12f)).apply { bottomMargin = dp(ctx, 16f) })
        raiz.addView(texto("Pausa", 28f, tinta, true))
        raiz.addView(texto(texto, 17f, tinta))
        raiz.addView(texto("Regras combinadas na app Família. Pode pedir mais tempo; quem as definiu recebe o pedido.", 14f, suave))
        val espaco = { View(ctx) }
        raiz.addView(espaco(), LinearLayout.LayoutParams(1, dp(ctx, 24f)))
        raiz.addView(botao("Pedir mais tempo", true) {
            FamiliaFila.juntar(ctx, JSONObject().put("tipo", "pedido_app").put("pacote", pacote).put("nome", FamiliaUso.nome(ctx, pacote)).put("t", System.currentTimeMillis()))
            abrirFamilia(ctx, "pedidos")
            aoInicio()
        })
        raiz.addView(espaco(), LinearLayout.LayoutParams(1, dp(ctx, 12f)))
        raiz.addView(botao("Voltar ao início", false) { aoInicio() })
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, tipo,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.OPAQUE
        )
        try { wm.addView(raiz, lp); vista = raiz; pacoteMostrado = pacote } catch (e: Exception) { vista = null; pacoteMostrado = null }
    }

    fun esconder(ctx: Context) {
        val v = vista ?: return
        try { (ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(v) } catch (e: Exception) {}
        vista = null
        pacoteMostrado = null
    }

    /** Abre a app Família (no launcher, a tarefa dela; na app autónoma, ela própria) num ecrã. */
    fun abrirFamilia(ctx: Context, ecra: String) {
        val link = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/family/$ecra")).setPackage(ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { ctx.startActivity(link) } catch (e: Exception) {
            try { ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let { ctx.startActivity(it) } } catch (e2: Exception) {}
        }
    }

    fun irParaInicio(ctx: Context) {
        try { ctx.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (e: Exception) {}
    }

    val tipoAplicacao: Int get() = if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
}
