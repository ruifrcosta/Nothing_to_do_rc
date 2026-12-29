package expo.modules.ponto

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.drawable.Drawable
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import java.io.File
import java.io.FileOutputStream

/** Funções do NOTHING como ecrã inicial: lista de apps, ícones, apps por omissão e dados do aparelho. */
object Launcher {

    private const val ICON_PX = 144

    private fun launcherIntent() = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)

    @Suppress("DEPRECATION")
    private fun queryActivities(pm: PackageManager, i: Intent, flags: Int = 0): List<ResolveInfo> =
        if (Build.VERSION.SDK_INT >= 33) pm.queryIntentActivities(i, PackageManager.ResolveInfoFlags.of(flags.toLong()))
        else pm.queryIntentActivities(i, flags)

    @Suppress("DEPRECATION")
    private fun resolve(pm: PackageManager, i: Intent): ResolveInfo? =
        if (Build.VERSION.SDK_INT >= 33) pm.resolveActivity(i, PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()))
        else pm.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY)

    private fun toBitmap(d: Drawable, mono: Boolean): Bitmap {
        val bmp = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        d.setBounds(0, 0, ICON_PX, ICON_PX)
        d.draw(c)
        if (!mono) return bmp
        val out = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { colorFilter = ColorMatrixColorFilter(ColorMatrix().apply { setSaturation(0f) }) }
        Canvas(out).drawBitmap(bmp, 0f, 0f, p)
        bmp.recycle()
        return out
    }

    private fun safeName(s: String) = s.replace(Regex("[^A-Za-z0-9._-]"), "_")

    /**
     * Apps que aparecem na gaveta, com o ícone guardado em cache como PNG de 144 px.
     * Uma app com ícone ou nome estragado (ou um ícone enorme que esgota a memória) não estraga a lista:
     * fica sem ícone. Os PNG de versões antigas das apps são apagados no fim.
     */
    fun listApps(ctx: Context, mono: Boolean): List<Map<String, Any?>> {
        val pm = ctx.packageManager
        val dir = File(ctx.cacheDir, "icones").apply { mkdirs() }
        val keep = HashSet<String>()
        val out = queryActivities(pm, launcherIntent())
            .filter { it.activityInfo.packageName != ctx.packageName }
            .mapNotNull { ri ->
                try {
                    val pkg = ri.activityInfo.packageName
                    val act = ri.activityInfo.name
                    val updated = try {
                        @Suppress("DEPRECATION") pm.getPackageInfo(pkg, 0).lastUpdateTime
                    } catch (e: PackageManager.NameNotFoundException) { 0L }
                    val file = File(dir, safeName("$pkg-$act-${if (mono) "m" else "c"}-$updated.png"))
                    if (!file.exists()) {
                        var bmp: Bitmap? = null
                        try {
                            bmp = toBitmap(ri.loadIcon(pm), mono)
                            FileOutputStream(file).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
                        } catch (e: Throwable) {
                            file.delete()
                        } finally {
                            try { bmp?.recycle() } catch (e: Throwable) {}
                        }
                    }
                    if (file.exists()) keep.add(file.name)
                    mapOf(
                        "label" to (try { ri.loadLabel(pm).toString() } catch (e: Throwable) { pkg }),
                        "package" to pkg,
                        "activity" to act,
                        "icon" to if (file.exists()) Uri.fromFile(file).toString() else null
                    )
                } catch (e: Throwable) {
                    null
                }
            }
            .sortedBy { (it["label"] as String).lowercase() }
        // Limpeza: ícones de versões anteriores (o nome leva a data da actualização) e de apps removidas,
        // só do mesmo estilo (cor ou cinzento), para não apagar os do outro estilo ainda em uso.
        try {
            val tag = if (mono) "-m-" else "-c-"
            dir.listFiles()?.forEach { f -> if (f.isFile && f.name.endsWith(".png") && f.name.contains(tag) && f.name !in keep) f.delete() }
        } catch (e: Throwable) {}
        return out
    }

    fun launch(ctx: Context, pkg: String, activity: String?): Intent? {
        if (activity != null) {
            return launcherIntent().setClassName(pkg, activity)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        }
        return ctx.packageManager.getLaunchIntentForPackage(pkg)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    fun appInfo(pkg: String) = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg"))

    /** O Android mostra a sua própria confirmação antes de desinstalar. */
    @Suppress("DEPRECATION")
    fun uninstall(pkg: String) = Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkg"))

    private fun roleIntent(role: String): Intent? = when (role) {
        "phone" -> Intent(Intent.ACTION_DIAL)
        "messages" -> Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_MESSAGING)
        "camera" -> Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)
        "browser" -> Intent(Intent.ACTION_VIEW, Uri.parse("https://"))
        else -> null
    }

    fun roleLaunch(role: String): Intent? = roleIntent(role)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /** Pacote da app por omissão para telefone, mensagens, câmara e navegador, quando o Android o diz. */
    fun defaultApps(ctx: Context): Map<String, String?> {
        val pm = ctx.packageManager
        return listOf("phone", "messages", "camera", "browser").associateWith { role ->
            val i = roleIntent(role) ?: return@associateWith null
            val r = resolve(pm, i)?.activityInfo?.packageName
            if (r != null && r != "android") r else queryActivities(pm, i).firstOrNull()?.activityInfo?.packageName
        }
    }

    @Suppress("DEPRECATION")
    private fun has(pm: PackageManager, pkg: String) = try { pm.getPackageInfo(pkg, 0); true } catch (e: PackageManager.NameNotFoundException) { false }

    fun device(ctx: Context): Map<String, Any?> {
        val pm = ctx.packageManager
        val sw = ctx.resources.configuration.smallestScreenWidthDp
        return mapOf(
            "manufacturer" to Build.MANUFACTURER,
            "model" to Build.MODEL,
            "sdk" to Build.VERSION.SDK_INT,
            "isTablet" to (sw >= 600),
            "hasPlayStore" to has(pm, "com.android.vending"),
            "hasAppGallery" to has(pm, "com.huawei.appmarket"),
            "isHuawei" to (Build.MANUFACTURER.equals("HUAWEI", true) || Build.MANUFACTURER.equals("HONOR", true))
        )
    }

    /** Endereço da loja que existe no aparelho: Play Store, AppGallery da Huawei ou outra loja. */
    fun storeIntent(ctx: Context, pkg: String): Intent {
        val pm = ctx.packageManager
        return when {
            has(pm, "com.android.vending") ->
                Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).setPackage("com.android.vending")
            has(pm, "com.huawei.appmarket") ->
                Intent(Intent.ACTION_VIEW, Uri.parse("appmarket://details?id=$pkg")).setPackage("com.huawei.appmarket")
            else -> Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg"))
        }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    /** Última posição conhecida pelo próprio Android, sem os serviços Google (útil na Huawei). */
    @SuppressLint("MissingPermission")
    fun lastLocation(ctx: Context): Map<String, Double>? {
        val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
        val loc = try {
            lm.getProviders(true).mapNotNull { lm.getLastKnownLocation(it) }.maxByOrNull { it.time }
        } catch (e: SecurityException) { null } ?: return null
        return mapOf("lat" to loc.latitude, "lon" to loc.longitude)
    }

    fun isTablet(ctx: Context) = ctx.resources.configuration.smallestScreenWidthDp >= 600 ||
        (ctx.resources.configuration.screenLayout and Configuration.SCREENLAYOUT_SIZE_MASK) >= Configuration.SCREENLAYOUT_SIZE_LARGE
}
