package expo.modules.ponto

import android.app.PendingIntent
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.VpnService
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/**
 * Mosaico "Bloquear anúncios" nas Definições rápidas: liga e desliga o bloqueio por DNS.
 * Se a VPN ainda não foi autorizada, abre o ecrã do bloqueio no NOTHING para a pessoa autorizar.
 */
class AdBlockTile : TileService() {

    override fun onStartListening() = refresh()

    private fun refresh() {
        val t = qsTile ?: return
        t.state = if (AdBlock.running) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        t.label = "Bloquear anúncios"
        if (Build.VERSION.SDK_INT >= 29) t.subtitle = if (AdBlock.running) "Ligado" else "Desligado"
        t.updateTile()
    }

    override fun onClick() {
        if (AdBlock.running) { AdBlock.stop(this); qsTile?.apply { state = Tile.STATE_INACTIVE; updateTile() }; return }
        if (VpnService.prepare(this) == null && AdBlock.start(this) == "ok") {
            qsTile?.apply { state = Tile.STATE_ACTIVE; updateTile() }
            return
        }
        openApp()
    }

    private fun openApp() {
        val i = AdBlock.openIntent(this).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startActivityAndCollapse(PendingIntent.getActivity(this, 7414, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            } else {
                @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated") startActivityAndCollapse(i)
            }
        } catch (e: Exception) {}
    }

    companion object {
        /** Pede ao Android para juntar o mosaico às Definições rápidas (Android 13 ou superior). */
        fun request(ctx: Context): Boolean {
            if (Build.VERSION.SDK_INT < 33) return false
            return try {
                val sbm = ctx.getSystemService(StatusBarManager::class.java)
                sbm.requestAddTileService(ComponentName(ctx, AdBlockTile::class.java), "Bloquear anúncios",
                    Icon.createWithResource(ctx, R.drawable.ic_tile_adblock), ctx.mainExecutor) { }
                true
            } catch (e: Exception) { false }
        }
    }
}
