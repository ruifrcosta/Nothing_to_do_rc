package expo.modules.ponto

import android.app.WallpaperManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import android.provider.Settings
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/**
 * Ligação do NOTHING ao sistema do telefone, sem APIs privadas:
 * - painel de notificações e definições rápidas do próprio Android (StatusBarManager por reflexão,
 *   com a permissão normal EXPAND_STATUS_BAR, como fazem os ecrãs iniciais do Pixel e da Samsung);
 * - cores dinâmicas do Android 12 ou superior (Material You), para o NOTHING usar as cores do telefone;
 * - fundo gerado com as cores do tema do NOTHING: o Android 12 ou superior (e a Paleta de cores da One UI)
 *   tiram daí as cores do painel, das definições, do teclado e das outras apps;
 * - cópia do fundo anterior e reposição;
 * - atalhos para o modo escuro, o Galaxy Themes e o Good Lock.
 */
object SystemTheme {

    // ---------------------------------------------------------------- painel do sistema

    private fun statusBar(ctx: Context, method: String): Boolean = try {
        @Suppress("WrongConstant")
        val sb = ctx.getSystemService("statusbar")
        if (sb == null) false else { sb.javaClass.getMethod(method).invoke(sb); true }
    } catch (e: Throwable) {
        false
    }

    /** Abre o painel de notificações do telefone. false se o sistema recusou. */
    fun expandNotifications(ctx: Context): Boolean = statusBar(ctx, "expandNotificationsPanel")

    /** Abre as definições rápidas do telefone (painel aberto por inteiro). false se o sistema recusou. */
    fun expandQuickSettings(ctx: Context): Boolean = statusBar(ctx, "expandSettingsPanel")

    // ---------------------------------------------------------------- cores dinâmicas (Material You)

    private fun hex(c: Int) = String.format("#%02X%02X%02X", (c shr 16) and 0xFF, (c shr 8) and 0xFF, c and 0xFF)

    /** Cores que o Android gerou a partir do fundo (Android 12 ou superior). null antes disso. */
    fun dynamicColors(ctx: Context): Map<String, Any?>? {
        if (Build.VERSION.SDK_INT < 31) return null
        return try {
            mapOf(
                "a1_200" to hex(ctx.getColor(android.R.color.system_accent1_200)),
                "a1_500" to hex(ctx.getColor(android.R.color.system_accent1_500)),
                "a1_600" to hex(ctx.getColor(android.R.color.system_accent1_600)),
                "a2_500" to hex(ctx.getColor(android.R.color.system_accent2_500)),
                "a3_500" to hex(ctx.getColor(android.R.color.system_accent3_500)),
                "n1_50" to hex(ctx.getColor(android.R.color.system_neutral1_50)),
                "n1_900" to hex(ctx.getColor(android.R.color.system_neutral1_900))
            )
        } catch (e: Throwable) { null }
    }

    // ---------------------------------------------------------------- cópia do fundo actual

    private fun backupDir(ctx: Context) = File(ctx.filesDir, "fundo-copia")
    private fun homeFile(ctx: Context) = File(backupDir(ctx), "inicio.img")
    private fun lockFile(ctx: Context) = File(backupDir(ctx), "bloqueio.img")

    /**
     * O que é possível guardar do fundo actual.
     * live: o fundo é animado (não há imagem para guardar). readable: o Android deixa ler a imagem
     * (no Android 13 ou superior, uma app normal em geral não pode). hasBackup: já há uma cópia guardada.
     */
    fun backupInfo(ctx: Context): Map<String, Any?> {
        val wm = try { WallpaperManager.getInstance(ctx) } catch (e: Throwable) { null }
        val live = try { wm?.wallpaperInfo != null } catch (e: Throwable) { false }
        var readable = false
        if (wm != null && !live) {
            try { wm.getWallpaperFile(WallpaperManager.FLAG_SYSTEM)?.use { readable = true } } catch (e: Throwable) { readable = false }
        }
        return mapOf("live" to live, "readable" to readable, "hasBackup" to homeFile(ctx).exists())
    }

    private fun copyWallpaper(wm: WallpaperManager, which: Int, to: File): Boolean = try {
        val pfd = wm.getWallpaperFile(which)
        if (pfd == null) false else {
            pfd.use { p -> FileInputStream(p.fileDescriptor).use { inp -> FileOutputStream(to).use { inp.copyTo(it) } } }
            to.length() > 0
        }
    } catch (e: Throwable) {
        to.delete(); false
    }

    /** Guarda o fundo actual, só se ainda não houver cópia (a primeira cópia é a do fundo antes do NOTHING). */
    private fun backup(ctx: Context, wm: WallpaperManager): Boolean {
        if (homeFile(ctx).exists()) return true
        backupDir(ctx).mkdirs()
        if (!copyWallpaper(wm, WallpaperManager.FLAG_SYSTEM, homeFile(ctx))) return false
        // Sem fundo próprio no bloqueio, o Android usa o do início: não há ficheiro e a reposição usa o do início.
        copyWallpaper(wm, WallpaperManager.FLAG_LOCK, lockFile(ctx))
        return true
    }

    // ---------------------------------------------------------------- fundo com as cores do tema

    private fun parse(c: String, fallback: Int): Int = try { android.graphics.Color.parseColor(c) } catch (e: Throwable) { fallback }

    private fun screenSize(ctx: Context): Pair<Int, Int> {
        val dm = ctx.resources.displayMetrics
        var w = minOf(dm.widthPixels, dm.heightPixels)
        var h = maxOf(dm.widthPixels, dm.heightPixels)
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                val wmgr = ctx.getSystemService(android.view.WindowManager::class.java)
                val b = wmgr?.maximumWindowMetrics?.bounds
                if (b != null && b.width() > 0) { w = minOf(b.width(), b.height()); h = maxOf(b.width(), b.height()) }
            } catch (e: Throwable) {}
        }
        // Teto de memória: 1440 x 3200 em ARGB são cerca de 18 MB.
        val f = ThemePalette.fitScale(w, h, 1440, 3200)
        return Pair(maxOf(360, (w * f).toInt()), maxOf(640, (h * f).toInt()))
    }

    /**
     * Desenha o fundo do tema: a cor de fundo, uma grelha de pontos neutra e um disco grande na cor de destaque.
     * O disco ocupa cerca de um quarto do ecrã, por isso o Android escolhe a cor de destaque como cor de partida
     * das cores do sistema (o fundo e os pontos são neutros e o Android ignora-os nessa escolha).
     */
    fun render(ctx: Context, bg: String, accent: String, ink: String): Bitmap {
        val (w, h) = screenSize(ctx)
        val cBg = parse(bg, 0xFF0A0A0A.toInt())
        val cAccent = parse(accent, 0xFFE5322D.toInt())
        val cInk = parse(ink, 0xFFF2F2EF.toInt())
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(cBg)
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ThemePalette.mix(cBg, cInk, 0.10f) }
        val pitch = w / 26f
        var y = pitch / 2
        while (y < h) {
            var x = pitch / 2
            while (x < w) { c.drawCircle(x, y, pitch * 0.12f, dot); x += pitch }
            y += pitch
        }
        val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = cAccent }
        c.drawCircle(w * 0.80f, h * 0.80f, w * 0.48f, fill)
        val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ThemePalette.mix(cAccent, cBg, 0.45f); style = Paint.Style.STROKE; strokeWidth = w * 0.05f }
        c.drawCircle(w * 0.80f, h * 0.80f, w * 0.62f, ring)
        val small = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = cAccent }
        c.drawCircle(w * 0.16f, h * 0.22f, w * 0.035f, small)
        return bmp
    }

    /**
     * Aplica o fundo do tema ao início, ao bloqueio ou aos dois. Com backup true, guarda antes o fundo actual
     * (se o Android deixar). Devolve { ok, backedUp, reason }.
     */
    fun apply(ctx: Context, bg: String, accent: String, ink: String, target: String, backup: Boolean): Map<String, Any?> {
        var bmp: Bitmap? = null
        return try {
            val wm = WallpaperManager.getInstance(ctx)
            val saved = if (backup) backup(ctx, wm) else false
            bmp = render(ctx, bg, accent, ink)
            val flags = when (target) {
                "lock" -> WallpaperManager.FLAG_LOCK
                "home" -> WallpaperManager.FLAG_SYSTEM
                else -> WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK
            }
            wm.setBitmap(bmp, null, true, flags)
            Ponto.prefs(ctx).edit().putString("sistema_destaque", accent).putString("sistema_fundo", bg).apply()
            mapOf("ok" to true, "backedUp" to saved, "reason" to null)
        } catch (e: OutOfMemoryError) {
            mapOf("ok" to false, "backedUp" to false, "reason" to "memoria")
        } catch (e: SecurityException) {
            mapOf("ok" to false, "backedUp" to false, "reason" to "permissao")
        } catch (e: Throwable) {
            mapOf("ok" to false, "backedUp" to false, "reason" to "falha")
        } finally {
            try { bmp?.recycle() } catch (e: Throwable) {}
        }
    }

    /**
     * Repõe o fundo anterior: a cópia guardada, se existir; senão o fundo de origem do telefone.
     * Devolve { ok, how: "copia" | "origem" }.
     */
    fun restore(ctx: Context): Map<String, Any?> {
        return try {
            val wm = WallpaperManager.getInstance(ctx)
            val home = homeFile(ctx)
            val lock = lockFile(ctx)
            if (home.exists()) {
                FileInputStream(home).use { wm.setStream(it, null, true, if (lock.exists()) WallpaperManager.FLAG_SYSTEM else WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK) }
                if (lock.exists()) FileInputStream(lock).use { wm.setStream(it, null, true, WallpaperManager.FLAG_LOCK) }
                home.delete(); lock.delete()
                mapOf("ok" to true, "how" to "copia")
            } else {
                wm.clear(WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK)
                mapOf("ok" to true, "how" to "origem")
            }
        } catch (e: Throwable) {
            mapOf("ok" to false, "how" to null)
        }
    }

    /**
     * Guarda as cores do tema para o fundo animado do NOTHING e avisa-o: o Android volta a pedir-lhe as cores
     * (onComputeColors) e o sistema muda de cor sem trocar de fundo.
     */
    fun setLiveColors(ctx: Context, bg: String, accent: String): Boolean = try {
        Ponto.prefs(ctx).edit().putString("sistema_destaque", accent).putString("sistema_fundo", bg).apply()
        ctx.sendBroadcast(Intent(PontoWallpaper.ACTION_COLORS).setPackage(ctx.packageName))
        true
    } catch (e: Throwable) { false }

    // ---------------------------------------------------------------- modo escuro e temas da Samsung

    private fun startable(ctx: Context, i: Intent): Boolean = try {
        @Suppress("DEPRECATION")
        ctx.packageManager.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY) != null
    } catch (e: Throwable) { false }

    /** Intenção para o ecrã do modo escuro: o próprio, quando existe; senão as definições do ecrã. */
    fun darkModeIntent(ctx: Context): Intent {
        val dark = Intent("android.settings.DARK_THEME_SETTINGS")
        return if (startable(ctx, dark)) dark else Intent(Settings.ACTION_DISPLAY_SETTINGS)
    }

    private const val THEMES = "com.samsung.android.themestore"
    private const val GOOD_LOCK = "com.samsung.android.goodlock"
    private const val QUICKSTAR = "com.samsung.android.qstuner"

    @Suppress("DEPRECATION")
    private fun installed(ctx: Context, pkg: String) = try { ctx.packageManager.getPackageInfo(pkg, 0); true } catch (e: Throwable) { false }

    /** Ferramentas de temas da Samsung presentes no aparelho. */
    fun samsungApps(ctx: Context): Map<String, Any?> = mapOf(
        "samsung" to Build.MANUFACTURER.equals("samsung", true),
        "themes" to installed(ctx, THEMES),
        "goodLock" to installed(ctx, GOOD_LOCK),
        "quickStar" to installed(ctx, QUICKSTAR)
    )

    /**
     * Intenção para abrir o Galaxy Themes, o Good Lock ou o QuickStar; se não estiver instalado, a página na
     * Galaxy Store. null fora da Samsung.
     */
    fun samsungIntent(ctx: Context, which: String): Intent? {
        if (!Build.MANUFACTURER.equals("samsung", true)) return null
        val pkg = when (which) { "goodLock" -> GOOD_LOCK; "quickStar" -> QUICKSTAR; else -> THEMES }
        val launch = try { ctx.packageManager.getLaunchIntentForPackage(pkg) } catch (e: Throwable) { null }
        if (launch != null) return launch
        return Intent(Intent.ACTION_VIEW, Uri.parse("samsungapps://ProductDetail/$pkg"))
    }
}

/** Contas de cor e de tamanho sem Android, para poderem ser verificadas fora do telefone. */
object ThemePalette {
    /** Mistura duas cores ARGB: t = 0 dá a, t = 1 dá b. O alfa sai opaco. */
    fun mix(a: Int, b: Int, t: Float): Int {
        val k = t.coerceIn(0f, 1f)
        fun ch(shift: Int) = ((((a shr shift) and 0xFF) * (1 - k)) + (((b shr shift) and 0xFF) * k)).toInt().coerceIn(0, 255)
        return (0xFF shl 24) or (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
    }

    /** Escala (até 1) para caber em maxW x maxH sem deformar. */
    fun fitScale(w: Int, h: Int, maxW: Int, maxH: Int): Float {
        if (w <= 0 || h <= 0) return 1f
        return minOf(1f, maxW.toFloat() / w, maxH.toFloat() / h)
    }

    /** Factor de redução (potência de 2) para descodificar uma imagem com o lado maior perto de maxSide. */
    fun sampleSize(width: Int, height: Int, maxSide: Int): Int {
        if (width <= 0 || height <= 0 || maxSide <= 0) return 1
        var s = 1
        while (maxOf(width, height) / (s * 2) >= maxSide) s *= 2
        return s
    }
}
