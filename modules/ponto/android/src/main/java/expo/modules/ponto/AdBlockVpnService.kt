package expo.modules.ponto

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.Settings
import android.service.quicksettings.TileService
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.system.StructPollfd
import org.json.JSONObject
import java.io.File
import java.io.FileDescriptor
import java.net.InetAddress
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Estado partilhado do bloqueio de anúncios: listas, permitidos, servidor DNS e contadores.
 * Usado pelo serviço VPN, pelo módulo JavaScript (AdBlockModule) e pelo mosaico das Definições rápidas.
 * Os contadores ficam só no telefone: número de pedidos, bloqueados hoje e no total, e os domínios mais bloqueados.
 */
object AdBlock {
    const val ACTION_START = "expo.modules.ponto.adblock.START"
    const val ACTION_STOP = "expo.modules.ponto.adblock.STOP"
    private const val MAX_TOP = 2000

    val filter = AdBlockFilter()
    @Volatile var running = false
    @Volatile var lastError: String? = null
    @Volatile private var loaded = false
    private val loading = Any()
    private val loadStarted = java.util.concurrent.atomic.AtomicBoolean(false)

    /** Avisa o JavaScript quando o serviço liga, desliga ou falha. */
    @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null

    private val queries = AtomicLong(0)
    private val blocked = AtomicLong(0)
    private val today = AtomicLong(0)
    @Volatile private var day = 0L
    private val top = ConcurrentHashMap<String, AtomicInteger>()
    @Volatile private var statsLoaded = false
    @Volatile private var dirty = false

    fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences("ponto_adblock", Context.MODE_PRIVATE)
    private fun dir(ctx: Context) = File(ctx.filesDir, "adblock").apply { mkdirs() }
    private fun cleanId(id: String) = id.filter { it.isLetterOrDigit() || it == '-' }.take(40).ifEmpty { "lista" }

    fun upstreamKey(ctx: Context): String = prefs(ctx).getString("dns", "sistema") ?: "sistema"
    fun mode(ctx: Context): AdBlockMode = if (prefs(ctx).getString("modo", "zero") == "nxdomain") AdBlockMode.NXDOMAIN else AdBlockMode.ZERO
    fun enabled(ctx: Context): Boolean = prefs(ctx).getBoolean("ligado", false)
    fun setEnabled(ctx: Context, on: Boolean) = prefs(ctx).edit().putBoolean("ligado", on).apply()

    // ---- listas

    /** Guarda uma lista (um domínio por linha, já validada no JavaScript). Devolve o número de linhas guardadas. */
    fun writeList(ctx: Context, id: String, text: String): Int {
        val f = File(dir(ctx), "${cleanId(id)}.txt")
        val tmp = File(dir(ctx), "${cleanId(id)}.tmp")
        tmp.writeText(text)
        if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
        return text.count { it == '\n' } + if (text.isNotEmpty() && !text.endsWith('\n')) 1 else 0
    }

    fun removeList(ctx: Context, id: String): Boolean = File(dir(ctx), "${cleanId(id)}.txt").delete()

    /** Escolhe as listas activas e recarrega o filtro. Devolve o número de domínios bloqueados. */
    fun setLists(ctx: Context, ids: List<String>): Int {
        prefs(ctx).edit().putStringSet("listas", ids.map { cleanId(it) }.toSet()).apply()
        return reload(ctx)
    }

    fun setAllowlist(ctx: Context, domains: List<String>): Int {
        val clean = domains.mapNotNull { DomainSet.clean(it) }.distinct().take(5000)
        prefs(ctx).edit().putString("permitidos", clean.joinToString("\n")).apply()
        filter.allow = DomainSet.Builder().addAll(clean).build()
        return clean.size
    }

    fun allowlist(ctx: Context): List<String> = (prefs(ctx).getString("permitidos", "") ?: "").split('\n').filter { it.isNotBlank() }

    /** Lê as listas activas do disco (fora da thread principal). */
    fun reload(ctx: Context): Int = synchronized(loading) {
        val b = DomainSet.Builder()
        for (id in prefs(ctx).getStringSet("listas", emptySet()) ?: emptySet()) {
            val f = File(dir(ctx), "$id.txt")
            if (!f.isFile) continue
            try {
                f.bufferedReader().useLines { lines -> lines.forEach { l -> val d = l.substringBefore('#').trim(); if (d.isNotEmpty()) b.add(d) } }
            } catch (e: Exception) {}
        }
        filter.block = b.build()
        filter.allow = DomainSet.Builder().addAll(allowlist(ctx)).build()
        loaded = true
        filter.block.size
    }

    fun ensureLoaded(ctx: Context) { if (!loaded) reload(ctx) }

    /** Para as WebViews do NOTHING: o domínio está bloqueado pelas listas activas e não está nos permitidos. */
    fun isBlocked(ctx: Context, host: String): Boolean {
        if (!loaded) {
            if (loadStarted.compareAndSet(false, true)) Thread { try { ensureLoaded(ctx.applicationContext) } catch (e: Exception) {} }.start()
            return false
        }
        val h = DomainSet.clean(host) ?: return false
        return filter.blocks(h)
    }

    // ---- servidores DNS

    private val FIXED = mapOf(
        "cloudflare" to listOf("1.1.1.1", "1.0.0.1"),
        "quad9" to listOf("9.9.9.9", "149.112.112.112"),
        "adguard" to listOf("94.140.14.14", "94.140.15.15"),
        // Cloudflare for Families: bloqueia também conteúdo para adultos e domínios maliciosos (filtro da Família).
        "familia" to listOf("1.1.1.3", "1.0.0.3")
    )
    @Volatile private var systemDns: List<InetAddress> = emptyList()
    @Volatile private var systemDnsAt = 0L

    /** Servidores DNS das redes reais (Wi-Fi, dados móveis), nunca os da própria VPN. */
    @Suppress("DEPRECATION")
    private fun underlyingDns(ctx: Context): List<InetAddress> {
        val now = System.currentTimeMillis()
        if (now - systemDnsAt < 30_000 && systemDns.isNotEmpty()) return systemDns
        val out = mutableListOf<InetAddress>()
        try {
            val cm = ctx.getSystemService(ConnectivityManager::class.java)
            val nets = cm.allNetworks.mapNotNull { n -> cm.getNetworkCapabilities(n)?.let { Pair(n, it) } }
                .filter { (_, c) -> !c.hasTransport(NetworkCapabilities.TRANSPORT_VPN) && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) }
                .sortedByDescending { (_, c) -> c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) }
            for ((n, _) in nets) {
                val lp = cm.getLinkProperties(n) ?: continue
                for (a in lp.dnsServers) if (!a.isLoopbackAddress && !a.isAnyLocalAddress && a !in out) out.add(a)
            }
        } catch (e: Exception) {}
        systemDns = out
        systemDnsAt = now
        return out
    }

    fun upstreams(ctx: Context): List<InetAddress> {
        val key = upstreamKey(ctx)
        val fixed = FIXED[key]
        val list = if (fixed != null) fixed.map { InetAddress.getByName(it) } else underlyingDns(ctx)
        return list.ifEmpty { FIXED.getValue("cloudflare").map { InetAddress.getByName(it) } }
    }

    fun privateDnsMode(ctx: Context): String {
        if (Build.VERSION.SDK_INT < 28) return "off"
        return try { Settings.Global.getString(ctx.contentResolver, "private_dns_mode") ?: "opportunistic" } catch (e: Exception) { "unknown" }
    }

    // ---- contadores

    private fun dayNow(): Long { val t = System.currentTimeMillis(); return (t + TimeZone.getDefault().getOffset(t)) / 86_400_000L }

    private fun loadStats(ctx: Context) {
        if (statsLoaded) return
        synchronized(this) {
            if (statsLoaded) return
            val p = prefs(ctx)
            queries.set(p.getLong("pedidos", 0))
            blocked.set(p.getLong("bloqueados", 0))
            day = p.getLong("dia", dayNow())
            today.set(if (day == dayNow()) p.getLong("hoje", 0) else 0)
            day = dayNow()
            try {
                val o = JSONObject(p.getString("top", "{}") ?: "{}")
                for (k in o.keys()) top[k] = AtomicInteger(o.optInt(k))
            } catch (e: Exception) {}
            if (!p.contains("desde")) p.edit().putLong("desde", System.currentTimeMillis()).apply()
            statsLoaded = true
        }
    }

    fun count(name: String, isBlocked: Boolean) {
        queries.incrementAndGet()
        if (!isBlocked) return
        blocked.incrementAndGet()
        val d = dayNow()
        if (d != day) { day = d; today.set(0) }
        today.incrementAndGet()
        top.getOrPut(name) { AtomicInteger(0) }.incrementAndGet()
        if (top.size > MAX_TOP) top.entries.filter { it.value.get() <= 1 }.take(MAX_TOP / 4).forEach { top.remove(it.key) }
        dirty = true
    }

    fun saveStats(ctx: Context) {
        if (!dirty) return
        dirty = false
        val o = JSONObject()
        top.entries.sortedByDescending { it.value.get() }.take(200).forEach { o.put(it.key, it.value.get()) }
        prefs(ctx).edit().putLong("pedidos", queries.get()).putLong("bloqueados", blocked.get()).putLong("hoje", today.get())
            .putLong("dia", day).putString("top", o.toString()).apply()
    }

    fun todayCount(): Long = if (day == dayNow()) today.get() else 0

    fun stats(ctx: Context, limit: Int): Map<String, Any?> {
        loadStats(ctx)
        return mapOf(
            "today" to todayCount().toDouble(),
            "total" to blocked.get().toDouble(),
            "queries" to queries.get().toDouble(),
            "since" to prefs(ctx).getLong("desde", System.currentTimeMillis()).toDouble(),
            "top" to top.entries.sortedByDescending { it.value.get() }.take(limit.coerceIn(1, 100))
                .map { mapOf("domain" to it.key, "count" to it.value.get()) }
        )
    }

    fun resetStats(ctx: Context) {
        loadStats(ctx)
        queries.set(0); blocked.set(0); today.set(0); top.clear(); day = dayNow()
        prefs(ctx).edit().remove("pedidos").remove("bloqueados").remove("hoje").remove("top").putLong("desde", System.currentTimeMillis()).apply()
    }

    // ---- arranque e paragem

    /** O manifesto desta compilação tem o serviço (a versão da Play Store e as apps autónomas não o têm). */
    fun supported(ctx: Context): Boolean = try {
        ctx.packageManager.queryIntentServices(Intent(VpnService.SERVICE_INTERFACE).setPackage(ctx.packageName), 0)
            .any { it.serviceInfo?.name == AdBlockVpnService::class.java.name }
    } catch (e: Exception) { false }

    /** ok, consent (falta a autorização do Android), unsupported ou error. */
    fun start(ctx: Context): String {
        if (!supported(ctx)) return "unsupported"
        if (VpnService.prepare(ctx) != null) return "consent"
        setEnabled(ctx, true)
        val i = Intent(ctx, AdBlockVpnService::class.java).setAction(ACTION_START)
        return try {
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
            "ok"
        } catch (e: Exception) {
            lastError = "O Android não deixou ligar o bloqueio agora. Abra o NOTHING e tente de novo."
            "error"
        }
    }

    fun stop(ctx: Context): Boolean {
        setEnabled(ctx, false)
        if (!running) return true
        return try { ctx.startService(Intent(ctx, AdBlockVpnService::class.java).setAction(ACTION_STOP)); true } catch (e: Exception) { false }
    }

    /** Abre o ecrã do bloqueio no launcher; nas apps autónomas (sem a ligação nothingapp://) abre a própria app. */
    fun openIntent(ctx: Context): Intent {
        val link = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/adblock")).setPackage(ctx.packageName)
        val ok = try { ctx.packageManager.resolveActivity(link, 0) != null } catch (e: Exception) { false }
        return if (ok) link else (ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: link)
    }

    fun changed(ctx: Context) {
        try { listener?.invoke(mapOf("running" to running, "error" to lastError)) } catch (e: Exception) {}
        try { TileService.requestListeningState(ctx, ComponentName(ctx, AdBlockTile::class.java)) } catch (e: Exception) {}
    }

    fun status(ctx: Context): Map<String, Any?> = mapOf(
        "supported" to supported(ctx),
        "prepared" to (VpnService.prepare(ctx) == null),
        "running" to running,
        "enabled" to enabled(ctx),
        "domains" to filter.block.size,
        "allowed" to filter.allow.size,
        "upstream" to upstreamKey(ctx),
        "mode" to if (mode(ctx) == AdBlockMode.NXDOMAIN) "nxdomain" else "zero",
        "privateDns" to privateDnsMode(ctx),
        "error" to lastError
    )
}

/**
 * VPN local só para DNS (como o DNS66 e o personalDNSfilter, sem root): o Android envia os pedidos DNS
 * para um servidor virtual dentro do túnel e todo o resto do tráfego segue pela rede normal, porque a única
 * rota da VPN é o endereço desse servidor. Os nomes bloqueados recebem 0.0.0.0 (ou ::), os restantes são
 * perguntados ao servidor DNS escolhido por um socket protegido. Nenhum pedido sai do telefone para o NOTHING.
 */
class AdBlockVpnService : VpnService() {

    private var tun: ParcelFileDescriptor? = null
    private var worker: Thread? = null
    private var wake: Array<FileDescriptor>? = null
    private var relay: DnsRelay? = null
    private var timer: ScheduledExecutorService? = null
    private val writeLock = Any()
    @Volatile private var notifiedToday = -1L
    @Volatile private var stopping = false

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == AdBlock.ACTION_STOP) {
            AdBlock.setEnabled(this, false)
            shutdown(null)
            return START_NOT_STICKY
        }
        // Arranque pelo JavaScript, pelo mosaico, pela VPN sempre activa do Android ou depois de o sistema reiniciar o serviço.
        if (intent?.action == SERVICE_INTERFACE) AdBlock.setEnabled(this, true)
        if (intent == null && !AdBlock.enabled(this)) { stopSelf(); return START_NOT_STICKY }
        foreground()
        if (tun == null) begin()
        return START_STICKY
    }

    private fun begin() {
        if (prepare(this) != null) { shutdown("Falta autorizar a VPN do NOTHING. Abra o bloqueio de anúncios e ligue de novo."); return }
        AdBlock.lastError = null
        stopping = false
        AdBlock.ensureLoaded(this)
        val fd = try { builder().establish() } catch (e: Exception) { null }
        if (fd == null) { shutdown("O Android recusou a VPN do NOTHING. Confirme que nenhuma outra VPN está ligada."); return }
        tun = fd
        val pipe = try { Os.pipe() } catch (e: ErrnoException) { null }
        if (pipe == null) { shutdown("Não foi possível iniciar o bloqueio. Tente de novo."); return }
        wake = pipe
        val r = DnsRelay(
            AdBlock.filter,
            { AdBlock.upstreams(this) },
            { s -> protect(s) },
            { bytes -> write(fd.fileDescriptor, bytes) },
            object : DnsRelay.Listener { override fun onQuery(name: String, blocked: Boolean) = AdBlock.count(name, blocked) },
            AdBlock.mode(this)
        )
        relay = r
        worker = Thread({ loop(fd.fileDescriptor, pipe[0], r) }, "nothing-adblock").apply { start() }
        timer = Executors.newSingleThreadScheduledExecutor().apply {
            scheduleWithFixedDelay({ tick() }, 30, 30, TimeUnit.SECONDS)
        }
        AdBlock.running = true
        AdBlock.changed(this)
    }

    private fun builder(): Builder {
        val b = Builder()
            .setSession("NOTHING: bloqueio de anúncios")
            .setMtu(MTU)
            .addAddress(V4_CLIENT, 24)
            .addDnsServer(V4_DNS)
            .addRoute(V4_DNS, 32)
        try { b.addAddress(V6_CLIENT, 64).addDnsServer(V6_DNS).addRoute(V6_DNS, 128) } catch (e: Exception) {}
        // A VPN não torna a rede paga: o Android continua a ver o Wi-Fi como Wi-Fi.
        if (Build.VERSION.SDK_INT >= 29) b.setMetered(false)
        val open = AdBlock.openIntent(this)
        b.setConfigureIntent(PendingIntent.getActivity(this, 7410, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        return b
    }

    /** Lê pacotes do túnel até o pipe de paragem ser escrito. */
    private fun loop(fd: FileDescriptor, stopFd: FileDescriptor, r: DnsRelay) {
        val buf = ByteArray(32767)
        val polls = arrayOf(
            StructPollfd().apply { this.fd = fd; events = OsConstants.POLLIN.toShort() },
            StructPollfd().apply { this.fd = stopFd; events = OsConstants.POLLIN.toShort() }
        )
        val bad = OsConstants.POLLERR or OsConstants.POLLHUP or OsConstants.POLLNVAL
        try {
            while (true) {
                polls[0].revents = 0; polls[1].revents = 0
                try { Os.poll(polls, -1) } catch (e: ErrnoException) { if (e.errno == OsConstants.EINTR) continue else break }
                if (polls[1].revents.toInt() != 0) break
                val ev = polls[0].revents.toInt()
                if (ev and OsConstants.POLLIN != 0) {
                    val n = try { Os.read(fd, buf, 0, buf.size) } catch (e: ErrnoException) {
                        if (e.errno == OsConstants.EAGAIN || e.errno == OsConstants.EINTR) 0 else -1
                    }
                    if (n < 0) break
                    if (n > 0) try { r.handle(buf, n) } catch (e: Exception) {}
                } else if (ev and bad != 0) break
            }
        } catch (e: Exception) {}
        // O túnel fechou sem pedido de paragem (outra VPN tomou o lugar, por exemplo).
        if (!stopping) android.os.Handler(mainLooper).post { shutdown(null) }
    }

    private fun write(fd: FileDescriptor, bytes: ByteArray) {
        synchronized(writeLock) {
            try { Os.write(fd, bytes, 0, bytes.size) } catch (e: Exception) {}
        }
    }

    private fun tick() {
        AdBlock.saveStats(this)
        relay?.mode = AdBlock.mode(this)
        val t = AdBlock.todayCount()
        if (t != notifiedToday) notify(t)
    }

    private fun channel() {
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Bloqueio de anúncios", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Aviso permanente enquanto o bloqueio de anúncios por DNS está ligado"
                setShowBadge(false)
            })
        }
    }

    private fun notification(today: Long): Notification {
        val open = AdBlock.openIntent(this).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val stop = Intent(this, AdBlockVpnService::class.java).setAction(AdBlock.ACTION_STOP)
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val text = when (today) {
            0L -> "Nenhum pedido bloqueado hoje"
            1L -> "1 pedido bloqueado hoje"
            else -> "$today pedidos bloqueados hoje"
        }
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_tile_adblock)
            .setContentTitle("Bloqueio de anúncios ligado")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setContentIntent(PendingIntent.getActivity(this, 7411, open, flags))
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_tile_adblock), "Desligar", PendingIntent.getService(this, 7412, stop, flags)).build())
            .build()
    }

    private fun foreground() {
        channel()
        val n = notification(AdBlock.todayCount())
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            else startForeground(NOTIFICATION_ID, n)
        } catch (e: Exception) {}
    }

    private fun notify(today: Long) {
        notifiedToday = today
        try { getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification(today)) } catch (e: Exception) {}
    }

    @Synchronized
    private fun shutdown(error: String?) {
        stopping = true
        if (error != null) AdBlock.lastError = error
        try { wake?.get(1)?.let { Os.write(it, byteArrayOf(1), 0, 1) } } catch (e: Exception) {}
        try { worker?.join(1500) } catch (e: Exception) {}
        worker = null
        try { relay?.shutdown() } catch (e: Exception) {}
        relay = null
        try { timer?.shutdownNow() } catch (e: Exception) {}
        timer = null
        try { tun?.close() } catch (e: Exception) {}
        tun = null
        wake?.forEach { try { Os.close(it) } catch (e: Exception) {} }
        wake = null
        AdBlock.saveStats(this)
        val was = AdBlock.running
        AdBlock.running = false
        if (was || error != null) AdBlock.changed(this)
        try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (e: Exception) {}
        stopSelf()
    }

    /** Outra VPN ligou-se, ou a pessoa desligou a do NOTHING nas definições do Android. */
    override fun onRevoke() {
        AdBlock.setEnabled(this, false)
        shutdown("O bloqueio desligou-se porque outra VPN foi ligada ou a VPN do NOTHING foi desligada no Android.")
        super.onRevoke()
    }

    override fun onDestroy() {
        if (tun != null) shutdown(null)
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "nothing_adblock"
        private const val NOTIFICATION_ID = 7410
        private const val MTU = 1500
        // Rede privada pouco usada; só o endereço do servidor virtual entra no túnel.
        const val V4_CLIENT = "10.111.222.1"
        const val V4_DNS = "10.111.222.2"
        const val V6_CLIENT = "fd00:a11:b10c::1"
        const val V6_DNS = "fd00:a11:b10c::2"
    }
}
