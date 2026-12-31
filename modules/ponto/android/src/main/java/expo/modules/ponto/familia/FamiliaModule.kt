package expo.modules.ponto.familia

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.TextUtils
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Ponte JavaScript da Família (modules/ponto/familia.ts, packages/services/familia/nativo.ts).
 * Nada aqui partilha por si: o JavaScript só liga o serviço com funções aceites pela própria pessoa.
 */
class FamiliaModule : Module() {
    private val ctx: Context
        get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto Android")

    override fun definition() = ModuleDefinition {
        Name("NothingFamilia")
        Events("onPendente")

        OnCreate { FamiliaFila.ouvinte = { n -> try { sendEvent("onPendente", mapOf("n" to n)) } catch (e: Exception) {} } }
        OnDestroy { FamiliaFila.ouvinte = null }

        Function("version") { 1 }
        Function("estado") { estado(ctx) }
        Function("iniciar") { config: String -> FamiliaServico.iniciar(ctx, config) }
        Function("parar") { FamiliaServico.parar(ctx) }
        Function("pendentes") { FamiliaFila.tirar(ctx) }
        AsyncFunction("localizacaoAgora") { timeoutMs: Int, promise: Promise -> agora(ctx, timeoutMs, promise) }
        AsyncFunction("usoEventos") { desde: Double, ate: Double -> FamiliaUso.eventosJson(ctx, desde.toLong(), ate.toLong()) }
        Function("apps") { pacotes: String -> FamiliaUso.appsJson(ctx, pacotes) }
        AsyncFunction("appsInstaladas") { -> FamiliaUso.instaladasJson(ctx) }
        Function("definirRegras") { politica: String -> FamiliaServico.definirRegras(ctx, politica) }
        Function("abrirDefinicoes") { qual: String -> abrir(ctx, qual) }
    }

    private fun estado(c: Context): Map<String, Any?> {
        val fina = c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val grossa = c.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val sempre = Build.VERSION.SDK_INT < 29 || c.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
        val bat = c.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val nivel = bat?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val escala = bat?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val lm = c.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        return mapOf(
            "versao" to 1,
            "servico" to FamiliaServico.activo,
            "localizacao" to (if (fina) "exacta" else if (grossa) "aproximada" else "nao"),
            "segundoPlano" to ((fina || grossa) && sempre),
            "uso" to FamiliaUso.autorizado(c),
            "guarda" to guardaLigada(c),
            "sobrepor" to Settings.canDrawOverlays(c),
            "bateria" to mapOf("nivel" to (if (nivel >= 0 && escala > 0) nivel * 100 / escala else -1), "carga" to ((bat?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0)),
            "semOptimizacao" to ((c.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(c.packageName)),
            "fundido" to (Build.VERSION.SDK_INT >= 31 && lm != null && lm.hasProvider(LocationManager.FUSED_PROVIDER))
        )
    }

    private fun guardaLigada(c: Context): Boolean {
        val lista = Settings.Secure.getString(c.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        val nome = "${c.packageName}/${FamiliaGuarda::class.java.name}"
        val s = TextUtils.SimpleStringSplitter(':')
        s.setString(lista)
        while (s.hasNext()) if (s.next().equals(nome, ignoreCase = true)) return true
        return FamiliaGuarda.instancia != null
    }

    @SuppressLint("MissingPermission")
    private fun agora(c: Context, timeoutMs: Int, promise: Promise) {
        val lm = c.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null || !FamiliaServico.temLocalizacao(c)) { promise.resolve(null); return }
        val fornecedor = FamiliaServico.fornecedor(lm)
        val mapa = { l: Location -> mapOf("lat" to l.latitude, "lon" to l.longitude, "precisao" to (if (l.hasAccuracy()) l.accuracy.toDouble() else null), "t" to (l.time.takeIf { it > 0 } ?: System.currentTimeMillis()).toDouble()) }
        if (fornecedor == null) { promise.resolve(FamiliaServico.ultimaConhecida(lm)?.let(mapa)); return }
        val feito = AtomicBoolean(false)
        val cancelar = CancellationSignal()
        val main = Handler(Looper.getMainLooper())
        val fim = { l: Location? -> if (feito.compareAndSet(false, true)) promise.resolve((l ?: FamiliaServico.ultimaConhecida(lm))?.let(mapa)) }
        main.postDelayed({ cancelar.cancel(); fim(null) }, timeoutMs.coerceIn(2000, 30000).toLong())
        main.post {
            try {
                if (Build.VERSION.SDK_INT >= 30) lm.getCurrentLocation(fornecedor, cancelar, c.mainExecutor) { l -> fim(l) }
                else fim(FamiliaServico.ultimaConhecida(lm))
            } catch (e: Exception) { fim(null) }
        }
    }

    private fun abrir(c: Context, qual: String): Boolean {
        val pkg = Uri.parse("package:${c.packageName}")
        val i = when (qual) {
            "uso" -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply { if (Build.VERSION.SDK_INT >= 29) data = pkg }
            "acessibilidade" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            "sobrepor" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg)
            "bateria" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            "localizacao" -> Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            "notificacoes" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.packageName)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try { c.startActivity(i); true } catch (e: Exception) {
            try { c.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (e2: Exception) { false }
        }
    }
}
