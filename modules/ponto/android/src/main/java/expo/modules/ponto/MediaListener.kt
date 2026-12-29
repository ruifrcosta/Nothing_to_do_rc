package expo.modules.ponto

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Base64
import android.view.KeyEvent
import java.io.ByteArrayOutputStream

/** O que está a tocar agora. Preenchido pelo MediaListener quando tem acesso. */
object MediaState {
    @Volatile var controller: MediaController? = null
    var title = ""
    var artist = ""
    var art: Bitmap? = null
    /** Capa reduzida em data URI (JPEG), para a central de controlo. Só é recalculada quando a capa muda. */
    @Volatile var artData: String? = null
    private var artSource: Bitmap? = null
    var album = ""
    var canSeek = false
    var playing = false
    var pos = 0L
    var posAt = 0L
    var speed = 1f
    var dur = 0L
    var pkg = ""

    fun positionNow(): Long {
        if (!playing || posAt == 0L) return pos
        val p = pos + ((SystemClock.elapsedRealtime() - posAt) * speed).toLong()
        return if (dur > 0) p.coerceAtMost(dur) else p
    }

    fun hasAccess(ctx: Context): Boolean {
        val flat = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners") ?: return false
        return flat.split(":").any { ComponentName.unflattenFromString(it)?.packageName == ctx.packageName }
    }

    fun accessIntent(ctx: Context): Intent {
        val comp = ComponentName(ctx, MediaListener::class.java).flattenToString()
        return if (Build.VERSION.SDK_INT >= 30) {
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, comp)
        } else {
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        }
    }

    fun readFrom(c: MediaController?) {
        if (c == null) {
            title = ""; artist = ""; album = ""; art = null; artData = null; artSource = null; playing = false; canSeek = false; pos = 0; dur = 0; pkg = ""
            return
        }
        val m: MediaMetadata? = c.metadata
        title = m?.getString(MediaMetadata.METADATA_KEY_TITLE)
            ?: m?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE) ?: ""
        artist = m?.getString(MediaMetadata.METADATA_KEY_ARTIST)
            ?: m?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: ""
        dur = m?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
        art = m?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
            ?: m?.getBitmap(MediaMetadata.METADATA_KEY_ART)
            ?: m?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
        album = m?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""
        encodeArt(art)
        val st: PlaybackState? = c.playbackState
        canSeek = st != null && (st.actions and PlaybackState.ACTION_SEEK_TO) != 0L
        playing = st?.state == PlaybackState.STATE_PLAYING
        pos = st?.position ?: 0L
        posAt = st?.lastPositionUpdateTime ?: 0L
        speed = st?.playbackSpeed ?: 1f
        pkg = c.packageName ?: ""
    }

    private fun encodeArt(b: Bitmap?) {
        if (b === artSource) return
        artSource = b
        artData = try {
            if (b == null || b.isRecycled) null else {
                val side = 192
                val scale = side.toFloat() / maxOf(b.width, b.height).coerceAtLeast(1)
                val small = if (scale < 1f) Bitmap.createScaledBitmap(b, (b.width * scale).toInt().coerceAtLeast(1), (b.height * scale).toInt().coerceAtLeast(1), true) else b
                val out = ByteArrayOutputStream()
                small.compress(Bitmap.CompressFormat.JPEG, 82, out)
                if (small !== b) small.recycle()
                "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            }
        } catch (e: Throwable) { null }
    }

    /** Salta para uma posição (milissegundos) quando a sessão o permite. */
    fun seek(ms: Long): Boolean {
        val c = controller ?: return false
        return try { c.transportControls.seekTo(ms.coerceAtLeast(0L)); pos = ms; posAt = SystemClock.elapsedRealtime(); true } catch (e: Exception) { false }
    }

    /** Controla o leitor: pela sessão quando há acesso, senão pela tecla multimédia do sistema. */
    fun send(ctx: Context, code: Int) {
        val c = controller
        if (c != null) {
            val t = c.transportControls
            when (code) {
                KeyEvent.KEYCODE_MEDIA_NEXT -> t.skipToNext()
                KeyEvent.KEYCODE_MEDIA_PREVIOUS -> t.skipToPrevious()
                else -> if (playing) t.pause() else t.play()
            }
        } else {
            val am = ctx.getSystemService(AudioManager::class.java) ?: return
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
        }
    }
}

/** Serviço que o Android liga quando o utilizador dá acesso nas definições. Lê a sessão de música activa e, para a central do NOTHING, as notificações. */
class MediaListener : NotificationListenerService() {

    companion object {
        /** Instância ligada, usada pela central de notificações do NOTHING. */
        @Volatile var instance: MediaListener? = null
    }

    private var msm: MediaSessionManager? = null

    private val sessions = MediaSessionManager.OnActiveSessionsChangedListener { list -> attach(list) }

    private val callback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) = changed()
        override fun onPlaybackStateChanged(state: PlaybackState?) = changed()
        override fun onSessionDestroyed() {
            attach(active())
        }
    }

    private fun comp() = ComponentName(this, MediaListener::class.java)

    private fun active(): List<MediaController>? = try {
        msm?.getActiveSessions(comp())
    } catch (e: SecurityException) {
        null
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
        msm = getSystemService(MediaSessionManager::class.java)
        try {
            msm?.addOnActiveSessionsChangedListener(sessions, comp())
        } catch (e: SecurityException) {
            return
        }
        attach(active())
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        instance = null
        try {
            msm?.removeOnActiveSessionsChangedListener(sessions)
        } catch (e: Exception) {
        }
        MediaState.controller?.unregisterCallback(callback)
        MediaState.controller = null
        changed()
    }

    private fun attach(list: List<MediaController>?) {
        val pick = list?.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: list?.firstOrNull()
        val current = MediaState.controller
        if (pick != null && current != null && pick.sessionToken == current.sessionToken) {
            changed()
            return
        }
        current?.unregisterCallback(callback)
        MediaState.controller = pick
        pick?.registerCallback(callback)
        changed()
    }

    private fun changed() {
        MediaState.readFrom(MediaState.controller)
        PlayerWidget.refresh(this)
        // Centro próprio aberto: actualiza o cartão da música (nada faz com o centro fechado).
        try { expo.modules.ponto.centro.CentroJanela.aoMudarMedia() } catch (e: Throwable) {}
    }

    // Notificações: cada chegada ou saída muda a versão, para a central só reler quando há novidades,
    // e as chegadas ficam no histórico local das últimas 24 horas.
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        Central.version++
        if (sbn != null) try { Central.record(this, sbn) } catch (e: Throwable) {}
        try { expo.modules.ponto.centro.CentroJanela.aoMudarNotificacoes() } catch (e: Throwable) {}
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        Central.version++
        try { expo.modules.ponto.centro.CentroJanela.aoMudarNotificacoes() } catch (e: Throwable) {}
    }
}
