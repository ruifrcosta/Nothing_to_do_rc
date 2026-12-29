package expo.modules.ponto

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Posição actual pelo próprio Android (LocationManager), sem serviços Google.
 *
 * O expo-location do SDK 58 lê a posição só pelo FusedLocationProviderClient dos serviços Google Play;
 * nos Huawei sem esses serviços o pedido falha. Aqui pede-se uma posição à rede (Wi-Fi e antenas, que nos
 * Huawei é servida pelo HMS Core) ou ao GPS, com tempo limite; sem resposta, devolve a última conhecida.
 */
object PlatformLocation {
    private val main = Handler(Looper.getMainLooper())

    private fun granted(ctx: Context): Boolean =
        ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun toMap(l: Location, fresh: Boolean): Map<String, Any?> = mapOf(
        "lat" to l.latitude,
        "lon" to l.longitude,
        "accuracy" to (if (l.hasAccuracy()) l.accuracy.toDouble() else null),
        "provider" to l.provider,
        "at" to l.time.toDouble(),
        "fresh" to fresh
    )

    @SuppressLint("MissingPermission")
    private fun lastKnown(lm: LocationManager): Location? {
        var best: Location? = null
        for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)) {
            val l = try { lm.getLastKnownLocation(p) } catch (e: Throwable) { null } ?: continue
            if (best == null || l.time > best.time) best = l
        }
        return best
    }

    /** Resolve com { lat, lon, accuracy, provider, at, fresh } ou null (sem autorização, localização desligada, sem resposta). */
    @SuppressLint("MissingPermission")
    fun current(ctx: Context, timeoutMs: Int, promise: Promise) {
        val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null || !granted(ctx)) { promise.resolve(null); return }
        val enabled = { p: String -> try { lm.isProviderEnabled(p) } catch (e: Throwable) { false } }
        val provider = when {
            enabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            enabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
            else -> null
        }
        if (provider == null) { promise.resolve(lastKnown(lm)?.let { toMap(it, false) }); return }

        val done = AtomicBoolean(false)
        val cancel = CancellationSignal()
        var listener: LocationListener? = null
        val finish = { l: Location? ->
            if (done.compareAndSet(false, true)) {
                listener?.let { try { lm.removeUpdates(it) } catch (e: Throwable) {} }
                promise.resolve(l?.let { toMap(it, true) } ?: lastKnown(lm)?.let { toMap(it, false) })
            }
        }
        main.postDelayed({ cancel.cancel(); finish(null) }, timeoutMs.coerceIn(2000, 30000).toLong())
        main.post {
            try {
                if (Build.VERSION.SDK_INT >= 30) {
                    lm.getCurrentLocation(provider, cancel, ctx.mainExecutor) { l -> finish(l) }
                } else {
                    // Android 10 (P40 Pro com EMUI 10 a 12): pedido único pelo método antigo.
                    val l = object : LocationListener {
                        override fun onLocationChanged(location: Location) { finish(location) }
                        @Deprecated("Android antigo") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) {}
                        override fun onProviderEnabled(p: String) {}
                        override fun onProviderDisabled(p: String) {}
                    }
                    listener = l
                    @Suppress("DEPRECATION")
                    lm.requestSingleUpdate(provider, l, Looper.getMainLooper())
                }
            } catch (e: Throwable) {
                finish(null)
            }
        }
    }
}
