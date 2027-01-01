package expo.modules.ponto.familia

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import expo.modules.ponto.Lingua
import expo.modules.ponto.R
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Serviço de partilha da Família, em primeiro plano, com uma notificação sempre visível enquanto há alguma coisa
 * partilhada (a pessoa vê sempre que está a partilhar, e pode pausar ali mesmo). Só corre com funções aceites no
 * próprio telefone: quem o liga é o JavaScript (familia.ts, actualizarServico), a partir dos consentimentos.
 *
 * * Localização: fornecedor combinado do Android (FUSED_PROVIDER, Android 12 ou superior, com ou sem serviços
 *   Google), senão rede (nos Huawei servida pelo HMS Core) ou GPS. Uma posição a cada intervalo (10 minutos por
 *   omissão) e só depois de 50 metros: poupa bateria. Avisos de lugares calculados aqui (FamiliaGeo).
 * * Bateria: só quando muda 5 pontos, começa ou deixa de carregar, ou de 30 em 30 minutos.
 * * Limites: sem o serviço de acessibilidade, confirma de 4 em 4 segundos (só com o ecrã ligado) a app à frente
 *   pelo UsageStatsManager e mostra o ecrã de limite por cima, se houver a autorização "Mostrar sobre outras apps".
 * Tudo vai para a fila (FamiliaFila); o JavaScript cifra e envia.
 */
class FamiliaServico : Service() {
    private val main = Handler(Looper.getMainLooper())
    private var ouvinte: LocationListener? = null
    private var bateria: BroadcastReceiver? = null
    private var ultimaLocEm = 0L
    private var ultimaBat: Triple<Int, Boolean, Long>? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACCAO_PARAR -> { pararTudo(); stopSelf(); return START_NOT_STICKY }
            ACCAO_PAUSAR -> {
                val ate = System.currentTimeMillis() + 3_600_000L
                FamiliaFila.prefs(this).edit().putLong("pausadoAte", ate).apply()
                FamiliaFila.juntar(this, JSONObject().put("tipo", "pausa").put("t", System.currentTimeMillis()))
                pararLocalizacao()
                main.postDelayed({ configurar() }, 3_600_000L + 1000)
            }
        }
        configurar()
        return START_STICKY
    }

    private fun config(): JSONObject = try { JSONObject(FamiliaFila.prefs(this).getString("config", "{}") ?: "{}") } catch (e: Exception) { JSONObject() }
    private fun pausado() = FamiliaFila.prefs(this).getLong("pausadoAte", 0L) > System.currentTimeMillis()

    private fun configurar() {
        val c = config()
        val loc = c.optBoolean("localizacao") && temLocalizacao(this)
        primeiroPlano(c, loc)
        if (loc && !pausado()) ligarLocalizacao(c.optInt("intervaloMin", 10).coerceIn(5, 60)) else pararLocalizacao()
        if (c.optBoolean("bateria") && !pausado()) ligarBateria() else pararBateria()
        main.removeCallbacks(vigia)
        if (c.optBoolean("limites")) main.postDelayed(vigia, 4000)
    }

    // ---------------------------------------------------------------- notificação

    private fun canal() {
        val nm = getSystemService(NotificationManager::class.java)
        // Created every time: Android keeps the settings and only updates the name, so it follows the language.
        nm.createNotificationChannel(NotificationChannel(CANAL, Lingua.s(this, R.string.familia_canal), NotificationManager.IMPORTANCE_LOW).apply {
            description = Lingua.s(this@FamiliaServico, R.string.familia_canal_desc)
            setShowBadge(false)
        })
    }

    private fun notificacao(c: JSONObject): Notification {
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val abrir = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/family/partilha")).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pausar = Intent(this, FamiliaServico::class.java).setAction(ACCAO_PAUSAR)
        val ate = FamiliaFila.prefs(this).getLong("pausadoAte", 0L)
        val texto = if (ate > System.currentTimeMillis()) Lingua.s(this, R.string.familia_pausa_ate, SimpleDateFormat("HH:mm", Locale.ROOT).format(Date(ate)))
            else c.optString("texto", Lingua.s(this, R.string.familia_a_partilhar))
        val b = Notification.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_familia)
            .setContentTitle(Lingua.s(this, R.string.familia_titulo))
            .setContentText(texto)
            .setStyle(Notification.BigTextStyle().bigText(texto))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(PendingIntent.getActivity(this, 8801, abrir, flags))
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_familia), Lingua.s(this, R.string.familia_o_que_partilho), PendingIntent.getActivity(this, 8802, abrir, flags)).build())
        if (ate <= System.currentTimeMillis()) b.addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_familia), Lingua.s(this, R.string.familia_pausar_hora), PendingIntent.getService(this, 8803, pausar, flags)).build())
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        return b.build()
    }

    private fun primeiroPlano(c: JSONObject, loc: Boolean) {
        canal()
        val n = notificacao(c)
        try {
            when {
                Build.VERSION.SDK_INT >= 34 -> startForeground(NOTIF, n, if (loc) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
                Build.VERSION.SDK_INT >= 29 -> startForeground(NOTIF, n, if (loc) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0)
                else -> startForeground(NOTIF, n)
            }
            activo = true
        } catch (e: Exception) {
            // Android 12 ou superior recusa começar em segundo plano: avisa para a pessoa tocar e retomar.
            avisarRetomar(this)
            stopSelf()
        }
    }

    // ---------------------------------------------------------------- localização

    @SuppressLint("MissingPermission")
    private fun ligarLocalizacao(minutos: Int) {
        if (ouvinte != null) return
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
        val l = object : LocationListener {
            override fun onLocationChanged(location: Location) { aoLocal(location) }
            @Deprecated("Android antigo") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) {}
            override fun onProviderEnabled(p: String) {}
            override fun onProviderDisabled(p: String) {}
        }
        val fornecedor = fornecedor(lm) ?: return
        try {
            lm.requestLocationUpdates(fornecedor, minutos * 60_000L, 50f, l, Looper.getMainLooper())
            ouvinte = l
            ultimaConhecida(lm)?.let { aoLocal(it) }
        } catch (e: Exception) { ouvinte = null }
    }

    private fun pararLocalizacao() {
        val l = ouvinte ?: return
        try { (getSystemService(Context.LOCATION_SERVICE) as LocationManager).removeUpdates(l) } catch (e: Exception) {}
        ouvinte = null
    }

    private fun aoLocal(l: Location) {
        if (pausado()) return
        val agora = System.currentTimeMillis()
        val c = config()
        val prec = if (l.hasAccuracy()) l.accuracy.toDouble() else null
        var eventos = emptyList<FamiliaGeo.Evento>()
        if (c.optBoolean("lugares")) {
            val antes = try { JSONObject(FamiliaFila.prefs(this).getString("lugaresEstado", "{}") ?: "{}") } catch (e: Exception) { JSONObject() }
            val mapa = antes.keys().asSequence().associateWith { antes.optString(it) }
            val (estado, ev) = FamiliaGeo.avaliar(mapa, l.latitude, l.longitude, prec, lugares(c), c.optString("eu"))
            FamiliaFila.prefs(this).edit().putString("lugaresEstado", JSONObject(estado as Map<*, *>).toString()).apply()
            eventos = ev
        }
        for (e in eventos) FamiliaFila.juntar(this, JSONObject().put("tipo", "lugar").put("lugar", e.lugar).put("evento", e.tipo).put("lat", l.latitude).put("lon", l.longitude).put("t", agora))
        val intervalo = c.optInt("intervaloMin", 10).coerceIn(5, 60) * 60_000L
        if (eventos.isNotEmpty() || agora - ultimaLocEm >= intervalo / 2) {
            ultimaLocEm = agora
            val o = JSONObject().put("tipo", "loc").put("lat", l.latitude).put("lon", l.longitude).put("t", l.time.takeIf { it > 0 } ?: agora)
            if (prec != null) o.put("prec", prec) else o.put("prec", JSONObject.NULL)
            FamiliaFila.juntar(this, o)
        }
    }

    private fun lugares(c: JSONObject): List<FamiliaGeo.Lugar> {
        val a = c.optJSONArray("lugaresLista") ?: JSONArray()
        return (0 until a.length()).mapNotNull { i ->
            val g = a.optJSONObject(i) ?: return@mapNotNull null
            val m = g.optJSONArray("membros")
            FamiliaGeo.Lugar(g.optString("id"), g.optDouble("lat"), g.optDouble("lon"), g.optDouble("raio", 150.0).coerceIn(50.0, 2000.0),
                g.optBoolean("chegada", true), g.optBoolean("saida", true), if (m == null) emptySet() else (0 until m.length()).map { m.optString(it) }.toSet())
        }.filter { !it.lat.isNaN() && !it.lon.isNaN() }
    }

    // ---------------------------------------------------------------- bateria

    private fun ligarBateria() {
        if (bateria != null) return
        val r = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, i: Intent) {
                val nivel = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1); val escala = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
                if (nivel < 0 || escala <= 0) return
                val pct = nivel * 100 / escala
                val carga = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0
                val agora = System.currentTimeMillis()
                val u = ultimaBat
                if (u == null || Math.abs(u.first - pct) >= 5 || u.second != carga || agora - u.third >= 30 * 60_000L) {
                    ultimaBat = Triple(pct, carga, agora)
                    if (!pausado()) FamiliaFila.juntar(ctx, JSONObject().put("tipo", "bat").put("nivel", pct).put("carga", carga).put("t", agora))
                }
            }
        }
        try { registerReceiver(r, IntentFilter(Intent.ACTION_BATTERY_CHANGED)); bateria = r } catch (e: Exception) {}
    }

    private fun pararBateria() {
        bateria?.let { try { unregisterReceiver(it) } catch (e: Exception) {} }
        bateria = null
    }

    // ---------------------------------------------------------------- limites sem acessibilidade

    private val vigia = object : Runnable {
        override fun run() {
            val ctx = this@FamiliaServico
            val regras = regras(ctx)
            val ligado = (getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive
            if (regras != null && FamiliaGuarda.instancia == null && Settings.canDrawOverlays(ctx) && ligado) {
                val p = FamiliaUso.frente(ctx)
                if (p != null && p != packageName) {
                    val uso = FamiliaUso.hoje(ctx)
                    val d = FamiliaRegras.decidir(p, FamiliaUso.categoria(ctx, p), uso, uso.keys.associateWith { FamiliaUso.categoria(ctx, it) }, regras, System.currentTimeMillis())
                    if (!d.permitido) FamiliaEcra.mostrar(ctx, FamiliaEcra.tipoAplicacao, p, FamiliaRegras.texto(d, FamiliaUso.nome(ctx, p))) { FamiliaEcra.esconder(ctx); FamiliaEcra.irParaInicio(ctx) }
                    else FamiliaEcra.esconder(ctx)
                }
            }
            if (regras != null) main.postDelayed(this, if (ligado) 4000 else 30_000)
        }
    }

    private fun pararTudo() {
        pararLocalizacao(); pararBateria(); main.removeCallbacksAndMessages(null)
        FamiliaEcra.esconder(this)
        activo = false
    }

    override fun onDestroy() { pararTudo(); super.onDestroy() }

    companion object {
        const val CANAL = "familia_partilha"
        const val NOTIF = 8800
        const val ACCAO_PARAR = "expo.modules.ponto.familia.PARAR"
        const val ACCAO_PAUSAR = "expo.modules.ponto.familia.PAUSAR"
        @Volatile var activo = false

        fun temLocalizacao(ctx: Context) = ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

        fun fornecedor(lm: LocationManager): String? {
            val ligado = { p: String -> try { lm.isProviderEnabled(p) } catch (e: Exception) { false } }
            if (Build.VERSION.SDK_INT >= 31 && lm.hasProvider(LocationManager.FUSED_PROVIDER) && ligado(LocationManager.FUSED_PROVIDER)) return LocationManager.FUSED_PROVIDER
            if (ligado(LocationManager.NETWORK_PROVIDER)) return LocationManager.NETWORK_PROVIDER
            if (ligado(LocationManager.GPS_PROVIDER)) return LocationManager.GPS_PROVIDER
            return null
        }

        @SuppressLint("MissingPermission")
        fun ultimaConhecida(lm: LocationManager): Location? {
            var melhor: Location? = null
            for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)) {
                val l = try { lm.getLastKnownLocation(p) } catch (e: Throwable) { null } ?: continue
                if (melhor == null || l.time > melhor.time) melhor = l
            }
            return melhor?.takeIf { System.currentTimeMillis() - it.time < 15 * 60_000L }
        }

        /** Guarda a configuração e liga (ou actualiza) o serviço. Devolve false se o Android recusar. */
        fun iniciar(ctx: Context, config: String): Boolean {
            FamiliaFila.prefs(ctx).edit().putString("config", config).putBoolean("ligado", true).apply()
            return try {
                val i = Intent(ctx, FamiliaServico::class.java)
                if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
                true
            } catch (e: Exception) { false }
        }

        fun parar(ctx: Context): Boolean {
            FamiliaFila.prefs(ctx).edit().putBoolean("ligado", false).remove("lugaresEstado").apply()
            return try { ctx.startService(Intent(ctx, FamiliaServico::class.java).setAction(ACCAO_PARAR)); true } catch (e: Exception) {
                try { ctx.stopService(Intent(ctx, FamiliaServico::class.java)) } catch (e2: Exception) {}
                false
            }
        }

        @Volatile private var regrasTexto: String? = null
        @Volatile private var regrasCache: FamiliaRegras.Politica? = null

        fun definirRegras(ctx: Context, json: String): Boolean {
            FamiliaFila.prefs(ctx).edit().putString("regras", json).apply()
            regrasTexto = null
            FamiliaUso.esquecerCache()
            if (json.isBlank()) FamiliaEcra.esconder(ctx)
            return true
        }

        fun regras(ctx: Context): FamiliaRegras.Politica? {
            val s = FamiliaFila.prefs(ctx).getString("regras", "") ?: ""
            if (s != regrasTexto) { regrasCache = FamiliaRegras.ler(s); regrasTexto = s }
            return regrasCache
        }

        /** Notificação para retomar quando o Android não deixa ligar a localização sem a pessoa (por exemplo após reiniciar). */
        fun avisarRetomar(ctx: Context) {
            try {
                val nm = ctx.getSystemService(NotificationManager::class.java)
                if (nm.getNotificationChannel(CANAL) == null) nm.createNotificationChannel(NotificationChannel(CANAL, Lingua.s(ctx, R.string.familia_canal), NotificationManager.IMPORTANCE_LOW))
                val abrir = Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/family/partilha")).setPackage(ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                val n = Notification.Builder(ctx, CANAL).setSmallIcon(R.drawable.ic_familia).setContentTitle(Lingua.s(ctx, R.string.familia_titulo))
                    .setContentText(Lingua.s(ctx, R.string.familia_reiniciou)).setAutoCancel(true)
                    .setContentIntent(PendingIntent.getActivity(ctx, 8804, abrir, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()
                nm.notify(NOTIF + 1, n)
            } catch (e: Exception) {}
        }
    }
}
