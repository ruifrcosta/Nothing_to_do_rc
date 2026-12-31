package expo.modules.ponto.familia

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent

/**
 * Serviço de acessibilidade da Família, para os limites de tempo no telefone da criança. Só ouve as mudanças de
 * janela para saber que app está à frente (o nome do pacote); não lê o ecrã, o texto nem faz gestos além de voltar ao
 * início quando a criança toca no botão. A própria criança (ou um responsável com ela) liga-o em Definições,
 * Acessibilidade; o Android mostra-o sempre ligado nessa lista, por isso nunca está escondido.
 * Sem regras guardadas (FamiliaServico.regras), não faz nada.
 */
class FamiliaGuarda : AccessibilityService() {
    private val main = Handler(Looper.getMainLooper())
    private var frente: String? = null
    private val verificar = object : Runnable {
        override fun run() {
            frente?.let { decidir(it) }
            main.postDelayed(this, 30_000)
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instancia = this
        main.postDelayed(verificar, 30_000)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val p = event.packageName?.toString() ?: return
        // O próprio ecrã de limite e o teclado não contam como mudança de app.
        if (p == packageName && FamiliaEcra.aMostrar(frente ?: "")) return
        if (p.contains("inputmethod") || p.endsWith(".keyboard")) return
        frente = p
        decidir(p)
    }

    private fun decidir(p: String) {
        val regras = FamiliaServico.regras(this)
        if (regras == null) { FamiliaEcra.esconder(this); return }
        val uso = FamiliaUso.hoje(this)
        val cats = uso.keys.associateWith { FamiliaUso.categoria(this, it) }
        val d = FamiliaRegras.decidir(p, FamiliaUso.categoria(this, p), uso, cats, regras, System.currentTimeMillis())
        if (d.permitido) { FamiliaEcra.esconder(this); return }
        FamiliaEcra.mostrar(this, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, p, FamiliaRegras.texto(d, FamiliaUso.nome(this, p))) {
            FamiliaEcra.esconder(this)
            performGlobalAction(GLOBAL_ACTION_HOME)
        }
    }

    override fun onInterrupt() {}

    override fun onUnbind(intent: Intent?): Boolean { parar(); return super.onUnbind(intent) }
    override fun onDestroy() { parar(); super.onDestroy() }

    private fun parar() {
        main.removeCallbacks(verificar)
        FamiliaEcra.esconder(this)
        if (instancia === this) instancia = null
    }

    companion object {
        @Volatile var instancia: FamiliaGuarda? = null
    }
}
