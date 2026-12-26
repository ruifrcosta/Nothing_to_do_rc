package expo.modules.ponto

import android.app.PendingIntent
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** Atalhos do NOTHING nas Definições rápidas do Android. Abrem a app no ecrã certo; não substituem o painel do sistema. */
abstract class PontoTile(private val route: String) : TileService() {
    override fun onStartListening() {
        qsTile?.apply { state = Tile.STATE_INACTIVE; updateTile() }
    }

    override fun onClick() {
        val i = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/$route")).setPackage(packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startActivityAndCollapse(PendingIntent.getActivity(this, route.hashCode(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            } else {
                @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated") startActivityAndCollapse(i)
            }
        } catch (e: Exception) {}
    }
}

class FdaieTile : PontoTile("assistant")
class MusicTile : PontoTile("audio")
/** Abre o FDAIE directamente no modo de voz. */
class VoiceTile : PontoTile("assistant/voice")

object Tiles {
    fun request(ctx: Context, kind: String): Boolean {
        if (Build.VERSION.SDK_INT < 33) return false
        val (cls, label, icon) = when (kind) {
            "music" -> Triple(MusicTile::class.java, "Música", R.drawable.ic_tile_music)
            "voice" -> Triple(VoiceTile::class.java, "Falar com o FDAIE", R.drawable.ic_tile_fdaie)
            else -> Triple(FdaieTile::class.java, "FDAIE", R.drawable.ic_tile_fdaie)
        }
        return try {
            val sbm = ctx.getSystemService(StatusBarManager::class.java)
            sbm.requestAddTileService(ComponentName(ctx, cls), label, Icon.createWithResource(ctx, icon), ctx.mainExecutor) { }
            true
        } catch (e: Exception) { false }
    }
}
