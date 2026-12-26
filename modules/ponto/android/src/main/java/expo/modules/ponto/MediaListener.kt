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
import android.view.KeyEvent

/** O que está a tocar agora. Preenchido pelo MediaListener quando tem acesso. */
object MediaState {
    @Volatile var controller: MediaController? = null
    var title = ""
    var artist = ""
    var art: Bitmap? = null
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
            title = ""; artist = ""; art = null; playing = false; pos = 0; dur = 0; pkg = ""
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
        val st: PlaybackState? = c.playbackState
        playing = st?.state == PlaybackState.STATE_PLAYING
        pos = st?.position ?: 0L
        posAt = st?.lastPositionUpdateTime ?: 0L
        speed = st?.playbackSpeed ?: 1f
        pkg = c.packageName ?: ""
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
    }
}
