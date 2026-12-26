package expo.modules.ponto

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.provider.Settings
import android.view.KeyEvent

/**
 * Central de notificações e central de controlo do NOTHING.
 * As notificações vêm do MediaListener, com o acesso que o utilizador dá nas definições.
 * O que o Android reserva ao sistema (Wi-Fi, Bluetooth, dados) abre o painel do próprio Android.
 */
object Central {

    private fun appLabel(ctx: Context, pkg: String): String = try {
        val pm = ctx.packageManager
        @Suppress("DEPRECATION") pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (e: PackageManager.NameNotFoundException) { pkg }

    fun notifications(ctx: Context): List<Map<String, Any?>>? {
        val svc = MediaListener.instance ?: return null
        val list = try { svc.activeNotifications } catch (e: Exception) { null } ?: return emptyList()
        return list
            .filter { it.packageName != ctx.packageName && (it.notification.flags and Notification.FLAG_GROUP_SUMMARY) == 0 }
            .sortedByDescending { it.postTime }
            .map { sbn ->
                val ex = sbn.notification.extras
                val title = ex.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
                val text = (ex.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: ex.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: ""
                mapOf(
                    "key" to sbn.key,
                    "package" to sbn.packageName,
                    "app" to appLabel(ctx, sbn.packageName),
                    "title" to title,
                    "text" to text,
                    "time" to sbn.postTime.toDouble(),
                    "clearable" to sbn.isClearable,
                    "category" to (sbn.notification.category ?: "")
                )
            }
    }

    fun open(ctx: Context, key: String): Boolean {
        val svc = MediaListener.instance ?: return false
        val sbn = svc.activeNotifications?.firstOrNull { it.key == key } ?: return false
        val pi = sbn.notification.contentIntent
        return try {
            if (pi != null) pi.send() else {
                val i = ctx.packageManager.getLaunchIntentForPackage(sbn.packageName) ?: return false
                ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            if ((sbn.notification.flags and Notification.FLAG_AUTO_CANCEL) != 0) svc.cancelNotification(key)
            true
        } catch (e: Exception) { false }
    }

    fun dismiss(key: String): Boolean {
        val svc = MediaListener.instance ?: return false
        return try { svc.cancelNotification(key); true } catch (e: Exception) { false }
    }

    fun dismissAll(): Boolean {
        val svc = MediaListener.instance ?: return false
        return try { svc.cancelAllNotifications(); true } catch (e: Exception) { false }
    }

    // ---- música a tocar noutra app

    fun media(): Map<String, Any?> = mapOf(
        "title" to MediaState.title,
        "artist" to MediaState.artist,
        "playing" to MediaState.playing,
        "package" to MediaState.pkg,
        "active" to (MediaState.controller != null)
    )

    fun mediaAction(ctx: Context, action: String) {
        val code = when (action) {
            "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
            "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
            else -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
        }
        MediaState.send(ctx, code)
    }

    // ---- controlo

    @Volatile private var torchOn = false

    fun torch(ctx: Context, on: Boolean): Boolean {
        val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return false
        return try {
            val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true } ?: return false
            cm.setTorchMode(id, on)
            torchOn = on
            true
        } catch (e: Exception) { false }
    }

    fun state(ctx: Context): Map<String, Any?> {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val bright = try { Settings.System.getInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS) } catch (e: Exception) { -1 }
        val autoBright = try { Settings.System.getInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE) == 1 } catch (e: Exception) { false }
        return mapOf(
            "volume" to am.getStreamVolume(AudioManager.STREAM_MUSIC),
            "volumeMax" to am.getStreamMaxVolume(AudioManager.STREAM_MUSIC),
            "ringer" to when (am.ringerMode) { AudioManager.RINGER_MODE_SILENT -> "silent"; AudioManager.RINGER_MODE_VIBRATE -> "vibrate"; else -> "normal" },
            "brightness" to bright,
            "autoBrightness" to autoBright,
            "canWriteSettings" to Settings.System.canWrite(ctx),
            "dnd" to (nm.currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL),
            "dndAccess" to nm.isNotificationPolicyAccessGranted,
            "torch" to torchOn,
            "battery" to bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY),
            "charging" to bm.isCharging,
            "notificationAccess" to MediaState.hasAccess(ctx)
        )
    }

    fun setVolume(ctx: Context, v: Int) {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        am.setStreamVolume(AudioManager.STREAM_MUSIC, v.coerceIn(0, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)), AudioManager.FLAG_SHOW_UI)
    }

    /** O brilho só muda depois de o utilizador autorizar "Modificar definições do sistema". */
    fun setBrightness(ctx: Context, v: Int): Boolean {
        if (!Settings.System.canWrite(ctx)) return false
        return try {
            Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, 0)
            Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS, v.coerceIn(1, 255))
        } catch (e: Exception) { false }
    }

    fun writeSettingsIntent(ctx: Context) = Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:${ctx.packageName}"))

    fun setDnd(ctx: Context, on: Boolean): Boolean {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!nm.isNotificationPolicyAccessGranted) return false
        nm.setInterruptionFilter(if (on) NotificationManager.INTERRUPTION_FILTER_PRIORITY else NotificationManager.INTERRUPTION_FILTER_ALL)
        return true
    }

    fun dndAccessIntent() = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)

    fun setRinger(ctx: Context, mode: String): Boolean {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        return try {
            am.ringerMode = when (mode) { "silent" -> AudioManager.RINGER_MODE_SILENT; "vibrate" -> AudioManager.RINGER_MODE_VIBRATE; else -> AudioManager.RINGER_MODE_NORMAL }
            true
        } catch (e: SecurityException) { false }
    }

    /** Painéis que o Android reserva ao sistema. */
    fun panel(kind: String): Intent = when (kind) {
        "wifi" -> if (Build.VERSION.SDK_INT >= 29) Intent(Settings.Panel.ACTION_WIFI) else Intent(Settings.ACTION_WIFI_SETTINGS)
        "internet" -> if (Build.VERSION.SDK_INT >= 29) Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY) else Intent(Settings.ACTION_WIRELESS_SETTINGS)
        "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
        "volume" -> if (Build.VERSION.SDK_INT >= 29) Intent(Settings.Panel.ACTION_VOLUME) else Intent(Settings.ACTION_SOUND_SETTINGS)
        "nfc" -> if (Build.VERSION.SDK_INT >= 29) Intent(Settings.Panel.ACTION_NFC) else Intent(Settings.ACTION_NFC_SETTINGS)
        "location" -> Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
        "airplane" -> Intent(Settings.ACTION_AIRPLANE_MODE_SETTINGS)
        "battery" -> Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS)
        "display" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
        "hotspot" -> Intent(Settings.ACTION_WIRELESS_SETTINGS)
        else -> Intent(Settings.ACTION_SETTINGS)
    }

    fun emailIntent(): Intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_EMAIL)
}
