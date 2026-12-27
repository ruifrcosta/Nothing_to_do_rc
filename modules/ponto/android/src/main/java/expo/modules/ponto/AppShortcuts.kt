package expo.modules.ponto

import android.annotation.TargetApi
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build

/**
 * Apps do NOTHING como apps normais do Android:
 * - atalhos dinâmicos (toque sem largar no ícone do NOTHING em qualquer ecrã inicial) para as apps mais usadas;
 * - atalhos fixos, para pôr uma app do NOTHING (por exemplo, a Carteira) no ecrã inicial de outro launcher;
 * - ligação nothingapp://m/<app> que abre a app no NOTHING.
 * ShortcutManager existe a partir do Android 7.1 (API 25); os atalhos fixos a partir do Android 8 (API 26).
 */
object AppShortcuts {
    private const val PREFIX = "m-"
    private const val DEFAULT_ACCENT = "#E5322D"

    private fun link(ctx: Context, moduleId: String): Intent =
        Intent(Intent.ACTION_VIEW, Uri.parse("nothingapp://m/$moduleId")).setPackage(ctx.packageName)

    private fun color(hex: String?, fallback: String): Int = try {
        Color.parseColor(if (hex.isNullOrBlank()) fallback else hex)
    } catch (e: IllegalArgumentException) {
        Color.parseColor(fallback)
    }

    /** Ícone monocromático do NOTHING: fundo escuro, a letra da app a branco e um ponto na cor de destaque. */
    private fun bitmap(ctx: Context, glyph: String, accent: String?): Bitmap {
        val size = (108 * ctx.resources.displayMetrics.density).toInt().coerceIn(96, 432)
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(Color.parseColor("#111111"))
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = Color.WHITE
            textAlign = Paint.Align.CENTER
            textSize = size * 0.30f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val text = glyph.trim().ifEmpty { "N" }.take(2)
        val y = size / 2f - (p.descent() + p.ascent()) / 2f
        c.drawText(text, size / 2f, y, p)
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color(accent, DEFAULT_ACCENT) }
        c.drawCircle(size * 0.66f, size * 0.34f, size * 0.04f, dot)
        return bmp
    }

    @TargetApi(25)
    private fun icon(ctx: Context, glyph: String, accent: String?): Icon {
        val bmp = bitmap(ctx, glyph, accent)
        return if (Build.VERSION.SDK_INT >= 26) Icon.createWithAdaptiveBitmap(bmp) else Icon.createWithBitmap(bmp)
    }

    @TargetApi(25)
    private fun info(ctx: Context, id: String, label: String, glyph: String, accent: String?, rank: Int): ShortcutInfo =
        ShortcutInfo.Builder(ctx, PREFIX + id)
            .setShortLabel(label.take(24).ifEmpty { id })
            .setLongLabel(label.take(40).ifEmpty { id })
            .setIcon(icon(ctx, glyph, accent))
            .setIntent(link(ctx, id))
            .setRank(rank)
            .build()

    /**
     * Troca os atalhos das apps do NOTHING pelos da lista (pela ordem dada). Os outros atalhos dinâmicos,
     * como "Falar com o FDAIE", ficam. Respeita o máximo de atalhos que o launcher mostra.
     */
    fun setDynamic(ctx: Context, ids: List<String>, labels: List<String>, glyphs: List<String>, accent: String?): Boolean {
        if (Build.VERSION.SDK_INT < 25) return false
        return try {
            val sm = ctx.getSystemService(ShortcutManager::class.java) ?: return false
            val current = sm.dynamicShortcuts
            val others = current.count { !it.id.startsWith(PREFIX) }
            val room = (sm.maxShortcutCountPerActivity - others - sm.manifestShortcuts.size).coerceAtLeast(0)
            val wanted = ids.take(room)
            val stale = current.filter { it.id.startsWith(PREFIX) && it.id.removePrefix(PREFIX) !in wanted }.map { it.id }
            if (stale.isNotEmpty()) sm.removeDynamicShortcuts(stale)
            if (wanted.isEmpty()) return true
            val list = wanted.mapIndexed { i, id -> info(ctx, id, labels.getOrElse(i) { id }, glyphs.getOrElse(i) { "" }, accent, i) }
            sm.addDynamicShortcuts(list)
        } catch (e: Exception) {
            false
        }
    }

    /** O launcher actual aceita atalhos fixos? (Android 8 ou superior e launcher que os suporte.) */
    fun canPin(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        return try {
            ctx.getSystemService(ShortcutManager::class.java)?.isRequestPinShortcutSupported == true
        } catch (e: Exception) {
            false
        }
    }

    /** Pede ao launcher actual que ponha a app no ecrã inicial. O launcher mostra a confirmação. */
    fun pin(ctx: Context, id: String, label: String, glyph: String, accent: String?): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        return try {
            val sm = ctx.getSystemService(ShortcutManager::class.java) ?: return false
            if (!sm.isRequestPinShortcutSupported) return false
            sm.requestPinShortcut(info(ctx, id, label, glyph, accent, 0), null)
        } catch (e: Exception) {
            false
        }
    }

    /** Diz ao Android que a pessoa usou a app (melhora as sugestões do sistema). */
    fun reportUsed(ctx: Context, id: String): Boolean {
        if (Build.VERSION.SDK_INT < 25) return false
        return try {
            ctx.getSystemService(ShortcutManager::class.java)?.reportShortcutUsed(PREFIX + id)
            true
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Lê e limpa a ligação nothingapp:// com que a actividade foi aberta (atalho de outro launcher, mosaico).
     * Limpa para não abrir a mesma app outra vez quando o NOTHING volta à frente.
     */
    fun consumeLink(act: Activity?): String? {
        val intent = act?.intent ?: return null
        val data = intent.dataString ?: return null
        if (!data.startsWith("nothingapp://")) return null
        return try {
            act.intent = Intent(intent).setData(null)
            data
        } catch (e: Exception) {
            null
        }
    }

    /** Põe o NOTHING atrás, como o voltar de uma app normal, sem fechar o processo. */
    fun moveToBack(act: Activity?): Boolean {
        if (act == null) return false
        act.runOnUiThread { try { act.moveTaskToBack(true) } catch (e: Exception) {} }
        return true
    }

    /**
     * Abre o painel de notificações do Android. Usa StatusBarManager.expandNotificationsPanel por reflexão,
     * que só precisa da permissão normal EXPAND_STATUS_BAR (concedida na instalação). Alguns sistemas recusam:
     * nesse caso devolve false e o NOTHING usa a acção de acessibilidade ou a sua própria central.
     */
    @Suppress("WrongConstant")
    fun expandStatusBar(ctx: Context): Boolean = try {
        val sb = ctx.getSystemService("statusbar")
        if (sb == null) false else {
            sb.javaClass.getMethod("expandNotificationsPanel").invoke(sb)
            true
        }
    } catch (e: Throwable) {
        false
    }
}
