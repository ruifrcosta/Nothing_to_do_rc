package expo.modules.ponto

import android.Manifest
import android.app.ActivityOptions
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.RemoteInput
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.location.LocationManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.nfc.NfcAdapter
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Parcelable
import android.os.PowerManager
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.view.KeyEvent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Central de notificações e central de controlo do NOTHING.
 * As notificações vêm do MediaListener, com o acesso que o utilizador dá nas definições.
 * O que o Android reserva ao sistema (Wi-Fi, Bluetooth, dados) abre o painel do próprio Android.
 * Nada aqui pede root: o que não é permitido a uma app abre a página certa das definições.
 */
object Central {

    /** Muda sempre que chega ou sai uma notificação; a central só relê a lista quando muda. */
    @Volatile var version: Long = 0L

    private val labels = ConcurrentHashMap<String, String>()

    private fun appLabel(ctx: Context, pkg: String): String = labels[pkg] ?: try {
        val pm = ctx.packageManager
        @Suppress("DEPRECATION") val l = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        labels[pkg] = l
        l
    } catch (e: PackageManager.NameNotFoundException) { pkg }

    private fun isSummary(n: Notification) = (n.flags and Notification.FLAG_GROUP_SUMMARY) != 0

    private fun template(n: Notification): String = n.extras?.getString(Notification.EXTRA_TEMPLATE) ?: ""

    private fun isMedia(n: Notification): Boolean =
        template(n).contains("MediaStyle") || n.extras?.containsKey(Notification.EXTRA_MEDIA_SESSION) == true

    /** Últimas mensagens de uma conversa (MessagingStyle) ou linhas de uma caixa (InboxStyle). */
    @Suppress("DEPRECATION")
    private fun lines(n: Notification): List<String> {
        val ex = n.extras ?: return emptyList()
        val msgs: Array<Parcelable>? = try { ex.getParcelableArray(Notification.EXTRA_MESSAGES) } catch (e: Exception) { null }
        if (msgs != null && msgs.isNotEmpty()) {
            return msgs.takeLast(6).mapNotNull { p ->
                val b = p as? Bundle ?: return@mapNotNull null
                val text = b.getCharSequence("text")?.toString() ?: return@mapNotNull null
                val sender = b.getCharSequence("sender")?.toString()
                if (sender.isNullOrBlank()) text else "$sender: $text"
            }
        }
        val tl = ex.getCharSequenceArray(Notification.EXTRA_TEXT_LINES) ?: return emptyList()
        return tl.takeLast(6).map { it.toString() }
    }

    private fun describe(ctx: Context, sbn: StatusBarNotification, ranking: NotificationListenerService.RankingMap?): Map<String, Any?> {
        val n = sbn.notification
        val ex = n.extras ?: Bundle()
        val title = (ex.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE) ?: ex.getCharSequence(Notification.EXTRA_TITLE_BIG)
            ?: ex.getCharSequence(Notification.EXTRA_TITLE))?.toString() ?: ""
        val text = (ex.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: ex.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: ""
        var importance = NotificationManager.IMPORTANCE_DEFAULT
        var ambient = false
        var conversation = n.category == Notification.CATEGORY_MESSAGE || ex.containsKey(Notification.EXTRA_MESSAGES) || template(n).contains("MessagingStyle")
        if (ranking != null) {
            val r = NotificationListenerService.Ranking()
            if (ranking.getRanking(sbn.key, r)) {
                importance = r.importance
                ambient = r.isAmbient
                if (Build.VERSION.SDK_INT >= 30) conversation = conversation || r.isConversation
            }
        }
        val actions = (n.actions ?: emptyArray()).mapIndexedNotNull { i, a ->
            val label = a.title?.toString()?.trim().orEmpty()
            if (label.isEmpty() || a.actionIntent == null) return@mapIndexedNotNull null
            val ri = a.remoteInputs?.firstOrNull { it.allowFreeFormInput }
            mapOf("index" to i, "title" to label, "reply" to (ri != null), "placeholder" to (ri?.label?.toString() ?: ""))
        }
        val progressMax = ex.getInt(Notification.EXTRA_PROGRESS_MAX, 0)
        return mapOf(
            "key" to sbn.key,
            "package" to sbn.packageName,
            "app" to appLabel(ctx, sbn.packageName),
            "title" to title,
            "text" to text,
            "subText" to (ex.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString() ?: ""),
            "lines" to lines(n),
            "time" to sbn.postTime.toDouble(),
            "clearable" to sbn.isClearable,
            "ongoing" to ((n.flags and Notification.FLAG_ONGOING_EVENT) != 0),
            "category" to (n.category ?: ""),
            "group" to (sbn.groupKey ?: sbn.packageName),
            "conversation" to conversation,
            "silent" to (ambient || (importance in 1..NotificationManager.IMPORTANCE_LOW)),
            "importance" to importance,
            "media" to isMedia(n),
            "progress" to (if (progressMax > 0) ex.getInt(Notification.EXTRA_PROGRESS, 0).toDouble() / progressMax else -1.0),
            "actions" to actions
        )
    }

    fun notifications(ctx: Context): List<Map<String, Any?>>? {
        val svc = MediaListener.instance ?: return null
        val list = try { svc.activeNotifications } catch (e: Exception) { null } ?: return emptyList()
        val ranking = try { svc.currentRanking } catch (e: Exception) { null }
        val own = list.filter { it.packageName != ctx.packageName }
        // Um resumo de grupo só aparece quando o grupo não tem outras notificações visíveis.
        val groupsWithChildren = own.filter { !isSummary(it.notification) }.map { it.groupKey }.toHashSet()
        return own
            .filter { !isSummary(it.notification) || it.groupKey !in groupsWithChildren }
            .sortedByDescending { it.postTime }
            .map { describe(ctx, it, ranking) }
    }

    private fun find(key: String): StatusBarNotification? =
        try { MediaListener.instance?.activeNotifications?.firstOrNull { it.key == key } } catch (e: Exception) { null }

    /**
     * Envia um PendingIntent de outra app. No Android 14 ou superior quem envia tem de autorizar a abertura
     * de actividades; o NOTHING está à frente quando a pessoa toca, por isso autoriza.
     */
    @Suppress("DEPRECATION")
    private fun sendPi(ctx: Context, pi: PendingIntent, fill: Intent? = null) {
        val opts: Bundle? = if (Build.VERSION.SDK_INT >= 34) {
            ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle()
        } else null
        pi.send(ctx, 0, fill, null, null, null, opts)
    }

    fun open(ctx: Context, key: String): Boolean {
        val svc = MediaListener.instance ?: return false
        val sbn = find(key) ?: return false
        val pi = sbn.notification.contentIntent
        return try {
            if (pi != null) sendPi(ctx, pi) else {
                val i = ctx.packageManager.getLaunchIntentForPackage(sbn.packageName) ?: return false
                ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            if ((sbn.notification.flags and Notification.FLAG_AUTO_CANCEL) != 0) svc.cancelNotification(key)
            true
        } catch (e: Exception) { false }
    }

    /** Botão de acção de uma notificação (por exemplo, Marcar como lida). */
    fun action(ctx: Context, key: String, index: Int): Boolean {
        val a = find(key)?.notification?.actions?.getOrNull(index) ?: return false
        val pi = a.actionIntent ?: return false
        return try { sendPi(ctx, pi); true } catch (e: Exception) { false }
    }

    /** Resposta escrita na central, entregue à app pela RemoteInput da própria notificação. */
    fun reply(ctx: Context, key: String, index: Int, text: String): Boolean {
        if (text.isBlank()) return false
        val a = find(key)?.notification?.actions?.getOrNull(index) ?: return false
        val inputs: Array<RemoteInput> = a.remoteInputs ?: return false
        val free = inputs.filter { it.allowFreeFormInput }
        if (free.isEmpty()) return false
        val pi = a.actionIntent ?: return false
        return try {
            val intent = Intent().addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
            val results = Bundle()
            free.forEach { results.putCharSequence(it.resultKey, text) }
            RemoteInput.addResultsToIntent(free.toTypedArray(), intent, results)
            if (Build.VERSION.SDK_INT >= 28) RemoteInput.setResultsSource(intent, RemoteInput.SOURCE_FREE_FORM_INPUT)
            sendPi(ctx, pi, intent)
            true
        } catch (e: Exception) { false }
    }

    /** Adia uma notificação; o Android volta a mostrá-la passado o tempo pedido (Android 8 ou superior). */
    fun snooze(key: String, ms: Long): Boolean {
        val svc = MediaListener.instance ?: return false
        if (Build.VERSION.SDK_INT < 26 || ms <= 0L) return false
        return try { svc.snoozeNotification(key, ms); true } catch (e: Exception) { false }
    }

    fun dismiss(key: String): Boolean {
        val svc = MediaListener.instance ?: return false
        return try { svc.cancelNotification(key); true } catch (e: Exception) { false }
    }

    fun dismissAll(): Boolean {
        val svc = MediaListener.instance ?: return false
        return try { svc.cancelAllNotifications(); true } catch (e: Exception) { false }
    }

    // ---- histórico local das últimas 24 horas (fica só no telefone)

    private const val HIST_PREFS = "ponto_central"
    private const val HIST_KEY = "historico"
    private const val DAY = 24L * 60 * 60 * 1000
    private const val HIST_MAX = 300
    private val histLock = Any()
    private var hist: MutableList<JSONObject>? = null

    private fun histLoad(ctx: Context): MutableList<JSONObject> {
        hist?.let { return it }
        val out = ArrayList<JSONObject>()
        try {
            val raw = ctx.getSharedPreferences(HIST_PREFS, Context.MODE_PRIVATE).getString(HIST_KEY, null)
            if (raw != null) {
                val arr = JSONArray(raw)
                for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { out.add(it) }
            }
        } catch (e: Exception) {}
        hist = out
        return out
    }

    private fun histSave(ctx: Context, list: List<JSONObject>) {
        val arr = JSONArray()
        list.forEach { arr.put(it) }
        ctx.getSharedPreferences(HIST_PREFS, Context.MODE_PRIVATE).edit().putString(HIST_KEY, arr.toString()).apply()
    }

    /** Chamado pelo MediaListener a cada notificação que chega. */
    fun record(ctx: Context, sbn: StatusBarNotification) {
        if (sbn.packageName == ctx.packageName) return
        val n = sbn.notification
        if (isSummary(n) || isMedia(n) || (n.flags and Notification.FLAG_ONGOING_EVENT) != 0) return
        val ex = n.extras ?: return
        val title = (ex.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE) ?: ex.getCharSequence(Notification.EXTRA_TITLE))?.toString() ?: ""
        val text = (ex.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: ex.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: ""
        if (title.isBlank() && text.isBlank()) return
        synchronized(histLock) {
            val list = histLoad(ctx)
            val same = list.indexOfFirst { it.optString("key") == sbn.key }
            if (same >= 0) {
                val o = list[same]
                if (o.optString("title") == title && o.optString("text") == text) return
                list.removeAt(same)
            }
            list.add(0, JSONObject()
                .put("id", "${sbn.key}:${sbn.postTime}")
                .put("key", sbn.key)
                .put("package", sbn.packageName)
                .put("app", appLabel(ctx, sbn.packageName))
                .put("title", title.take(200))
                .put("text", text.take(500))
                .put("time", sbn.postTime))
            val cut = System.currentTimeMillis() - DAY
            list.removeAll { it.optLong("time") < cut }
            while (list.size > HIST_MAX) list.removeAt(list.size - 1)
            histSave(ctx, list)
        }
    }

    fun history(ctx: Context): List<Map<String, Any?>> = synchronized(histLock) {
        val cut = System.currentTimeMillis() - DAY
        histLoad(ctx).filter { it.optLong("time") >= cut }.map {
            mapOf(
                "id" to it.optString("id"),
                "key" to it.optString("key"),
                "package" to it.optString("package"),
                "app" to it.optString("app"),
                "title" to it.optString("title"),
                "text" to it.optString("text"),
                "time" to it.optLong("time").toDouble()
            )
        }
    }

    fun clearHistory(ctx: Context): Boolean = synchronized(histLock) {
        histLoad(ctx).clear()
        histSave(ctx, emptyList())
        true
    }

    // ---- música a tocar noutra app

    fun media(): Map<String, Any?> = mapOf(
        "title" to MediaState.title,
        "artist" to MediaState.artist,
        "album" to MediaState.album,
        "playing" to MediaState.playing,
        "package" to MediaState.pkg,
        "app" to (MediaListener.instance?.let { if (MediaState.pkg.isEmpty()) "" else appLabel(it, MediaState.pkg) } ?: ""),
        "active" to (MediaState.controller != null),
        "position" to MediaState.positionNow().toDouble(),
        "duration" to MediaState.dur.toDouble(),
        "canSeek" to MediaState.canSeek,
        "art" to MediaState.artData
    )

    fun mediaAction(ctx: Context, action: String) {
        val code = when (action) {
            "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
            "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
            else -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
        }
        MediaState.send(ctx, code)
    }

    fun mediaSeek(ms: Long): Boolean = MediaState.seek(ms)

    // ---- controlo

    @Volatile private var torchOn = false
    @Volatile private var torchWatching = false

    /** Acompanha a lanterna também quando é ligada noutro sítio (painel do Android, outra app). */
    private fun watchTorch(ctx: Context) {
        if (torchWatching) return
        val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return
        torchWatching = true
        try {
            cm.registerTorchCallback(object : CameraManager.TorchCallback() {
                override fun onTorchModeChanged(cameraId: String, enabled: Boolean) { torchOn = enabled }
            }, Handler(Looper.getMainLooper()))
        } catch (e: Exception) { torchWatching = false }
    }

    fun torch(ctx: Context, on: Boolean): Boolean {
        val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return false
        return try {
            val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true } ?: return false
            cm.setTorchMode(id, on)
            torchOn = on
            true
        } catch (e: Exception) { false }
    }

    private fun granted(ctx: Context, perm: String) = ctx.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED

    private fun wifiOn(ctx: Context): Boolean? {
        if (!granted(ctx, Manifest.permission.ACCESS_WIFI_STATE)) return null
        return try { (ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager)?.isWifiEnabled } catch (e: Exception) { null }
    }

    @Suppress("DEPRECATION")
    private fun bluetoothOn(ctx: Context): Boolean? {
        if (Build.VERSION.SDK_INT <= 30 && !granted(ctx, Manifest.permission.BLUETOOTH)) return null
        return try { (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter?.isEnabled } catch (e: Exception) { null }
    }

    private fun network(ctx: Context): String {
        if (!granted(ctx, Manifest.permission.ACCESS_NETWORK_STATE)) return "unknown"
        return try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return "unknown"
            val net = cm.activeNetwork ?: return "none"
            val caps = cm.getNetworkCapabilities(net) ?: return "none"
            when {
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
                else -> "other"
            }
        } catch (e: Exception) { "unknown" }
    }

    private fun locationOn(ctx: Context): Boolean? = try {
        val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null) null
        else if (Build.VERSION.SDK_INT >= 28) lm.isLocationEnabled
        else lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    } catch (e: Exception) { null }

    fun state(ctx: Context): Map<String, Any?> {
        watchTorch(ctx)
        val cr = ctx.contentResolver
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val pm = ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val nfc: NfcAdapter? = try { NfcAdapter.getDefaultAdapter(ctx) } catch (e: Exception) { null }
        val bright = try { Settings.System.getInt(cr, Settings.System.SCREEN_BRIGHTNESS) } catch (e: Exception) { -1 }
        val autoBright = try { Settings.System.getInt(cr, Settings.System.SCREEN_BRIGHTNESS_MODE) == 1 } catch (e: Exception) { false }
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
            "notificationAccess" to MediaState.hasAccess(ctx),
            "wifi" to wifiOn(ctx),
            "bluetooth" to bluetoothOn(ctx),
            "airplane" to (try { Settings.Global.getInt(cr, Settings.Global.AIRPLANE_MODE_ON, 0) == 1 } catch (e: Exception) { false }),
            "location" to locationOn(ctx),
            "autoRotate" to (try { Settings.System.getInt(cr, Settings.System.ACCELEROMETER_ROTATION, 0) == 1 } catch (e: Exception) { false }),
            "powerSave" to (pm?.isPowerSaveMode ?: false),
            "hasNfc" to (nfc != null),
            "nfc" to (try { nfc?.isEnabled } catch (e: Exception) { null }),
            "hasFlash" to ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH),
            "network" to network(ctx)
        )
    }

    fun setVolume(ctx: Context, v: Int) {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        am.setStreamVolume(AudioManager.STREAM_MUSIC, v.coerceIn(0, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)), 0)
    }

    /** O brilho só muda depois de o utilizador autorizar "Modificar definições do sistema". */
    fun setBrightness(ctx: Context, v: Int): Boolean {
        if (!Settings.System.canWrite(ctx)) return false
        return try {
            Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, 0)
            Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS, v.coerceIn(1, 255))
        } catch (e: Exception) { false }
    }

    fun setAutoBrightness(ctx: Context, on: Boolean): Boolean {
        if (!Settings.System.canWrite(ctx)) return false
        return try { Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, if (on) 1 else 0) } catch (e: Exception) { false }
    }

    /** Rotação automática: permitida com a mesma autorização do brilho. */
    fun setAutoRotate(ctx: Context, on: Boolean): Boolean {
        if (!Settings.System.canWrite(ctx)) return false
        return try { Settings.System.putInt(ctx.contentResolver, Settings.System.ACCELEROMETER_ROTATION, if (on) 1 else 0) } catch (e: Exception) { false }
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

    /**
     * Página das definições ligada a cada mosaico (toque longo), por ordem de preferência.
     * Algumas acções não são públicas em todos os fabricantes; quem chama tenta a seguinte.
     */
    fun settingsIntents(ctx: Context, kind: String): List<Intent> {
        val list: List<Intent> = when (kind) {
            "wifi" -> listOf(Intent(Settings.ACTION_WIFI_SETTINGS))
            "internet", "data" -> listOf(Intent(Settings.ACTION_DATA_ROAMING_SETTINGS), Intent(Settings.ACTION_WIRELESS_SETTINGS))
            "bluetooth" -> listOf(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
            "torch", "display", "rotation", "autobright" -> listOf(Intent(Settings.ACTION_DISPLAY_SETTINGS))
            "dnd" -> listOf(Intent("android.settings.ZEN_MODE_SETTINGS"), Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS), Intent(Settings.ACTION_SOUND_SETTINGS))
            "ringer", "sound", "volume" -> listOf(Intent(Settings.ACTION_SOUND_SETTINGS))
            "battery" -> listOf(Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS), Intent(Intent.ACTION_POWER_USAGE_SUMMARY))
            "location" -> listOf(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
            "hotspot" -> listOf(Intent("android.settings.TETHER_SETTINGS"), Intent(Settings.ACTION_WIRELESS_SETTINGS))
            "airplane" -> listOf(Intent(Settings.ACTION_AIRPLANE_MODE_SETTINGS), Intent(Settings.ACTION_WIRELESS_SETTINGS))
            "nfc" -> listOf(Intent(Settings.ACTION_NFC_SETTINGS), Intent(Settings.ACTION_WIRELESS_SETTINGS))
            "notifications" -> listOf(MediaState.accessIntent(ctx), Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            "screenshot", "lock", "power" -> listOf(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            else -> emptyList()
        }
        return list + Intent(Settings.ACTION_SETTINGS)
    }

    fun emailIntent(): Intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_EMAIL)
}
