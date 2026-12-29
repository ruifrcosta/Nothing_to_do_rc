package expo.modules.ponto.centro

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.content.res.Configuration
import android.view.accessibility.AccessibilityEvent

/**
 * Serviço de acessibilidade só do centro próprio do NOTHING. Não lê o ecrã nem toca em nada: serve apenas para
 * o Android deixar desenhar a margem de toque e o painel por cima de qualquer app (TYPE_ACCESSIBILITY_OVERLAY),
 * como fazem as apps de painel conhecidas. Fica separado do controlo do telefone pelo FDAIE (PontoAccessibility),
 * para quem quer só o centro não ter de dar esse controlo. Desliga-se em Definições, Acessibilidade.
 */
class CentroService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        instancia = this
        CentroJanela.ligar(this)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString() ?: return
        CentroJanela.aoMudarJanela(this, pkg, event.className?.toString() ?: "")
    }

    override fun onInterrupt() {}

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        CentroJanela.aoMudarConfiguracao(this)
    }

    override fun onUnbind(intent: Intent?): Boolean {
        CentroJanela.desligar(this)
        if (instancia === this) instancia = null
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        CentroJanela.desligar(this)
        if (instancia === this) instancia = null
        super.onDestroy()
    }

    companion object {
        @Volatile var instancia: CentroService? = null
    }
}
