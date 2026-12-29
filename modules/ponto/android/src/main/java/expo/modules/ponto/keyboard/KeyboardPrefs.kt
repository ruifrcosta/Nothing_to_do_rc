package expo.modules.ponto.keyboard

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import expo.modules.ponto.Ponto
import org.json.JSONObject

/**
 * Definições do teclado, escritas pela app (KeyboardModule.setKeyboardTheme) em JSON nas preferências "ponto",
 * chave "teclado". O modo de uma mão é mudado no próprio teclado e fica na chave "teclado_uma_mao".
 */
class KbSettings(
    val themeMode: String,
    val json: JSONObject?,
    val shape: String,
    val height: String,
    val haptic: Boolean,
    val sound: Boolean,
    val preview: Boolean,
    val numberRow: Boolean,
    val lang: String,
    val suggestions: Boolean,
    val autoCorrect: Boolean,
    val autoCaps: Boolean,
    val doubleSpace: Boolean,
    val learn: Boolean,
    val clipboard: Boolean,
    val spaceCursor: Boolean,
    val deleteSwipe: Boolean,
    val oneHanded: String,
) {
    companion object {
        const val KEY = "teclado"
        const val KEY_ONE_HANDED = "teclado_uma_mao"

        fun read(ctx: Context): KbSettings {
            val p = Ponto.prefs(ctx)
            val raw = try { p.getString(KEY, null) } catch (e: Exception) { null }
            val o = try { if (raw.isNullOrEmpty()) null else JSONObject(raw) } catch (e: Exception) { null }
            fun b(k: String, d: Boolean) = o?.optBoolean(k, d) ?: d
            fun s(k: String, d: String) = o?.optString(k, d)?.ifEmpty { d } ?: d
            // Temas antigos (só cores) contam como tema escolhido.
            val mode = s("themeMode", if (o != null && o.has("bg")) "tema" else "nothing")
            return KbSettings(
                themeMode = mode, json = o, shape = s("shape", "arredondado"), height = s("height", "normal"),
                haptic = b("haptic", true), sound = b("sound", false), preview = b("preview", true), numberRow = b("numberRow", false),
                lang = s("layout", "pt"), suggestions = b("suggestions", true), autoCorrect = b("autoCorrect", true),
                autoCaps = b("autoCaps", true), doubleSpace = b("doubleSpace", true), learn = b("learn", true),
                clipboard = b("clipboard", false), spaceCursor = b("spaceCursor", true), deleteSwipe = b("deleteSwipe", true),
                oneHanded = try { p.getString(KEY_ONE_HANDED, "off") ?: "off" } catch (e: Exception) { "off" },
            )
        }

        fun setOneHanded(ctx: Context, mode: String) {
            Ponto.prefs(ctx).edit().putString(KEY_ONE_HANDED, if (mode == "left" || mode == "right") mode else "off").apply()
        }
    }
}

/** Cores do teclado já resolvidas. */
class Palette(
    val bg: Int, val key: Int, val keyText: Int, val special: Int, val specialText: Int,
    val accent: Int, val accentText: Int, val border: Int, val radiusDp: Float, val outline: Boolean,
) {
    val hint: Int get() = blend(key, keyText, 0.55f)
    val pressedKey: Int get() = blend(key, keyText, 0.22f)
    val pressedSpecial: Int get() = blend(special, specialText, 0.22f)
    val divider: Int get() = blend(bg, keyText, 0.18f)

    companion object {
        fun blend(a: Int, b: Int, t: Float): Int {
            val r = (Color.red(a) + (Color.red(b) - Color.red(a)) * t).toInt()
            val g = (Color.green(a) + (Color.green(b) - Color.green(a)) * t).toInt()
            val bl = (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t).toInt()
            return Color.argb(255, r, g, bl)
        }

        private fun color(o: JSONObject?, key: String, fallback: Int): Int {
            val s = o?.optString(key, "") ?: ""
            if (s.isEmpty()) return fallback
            return try { Color.parseColor(s) } catch (e: IllegalArgumentException) { fallback }
        }

        private fun radius(shape: String) = when (shape) { "quadrado" -> 4f; "pilula" -> 100f; "contorno" -> 10f; else -> 9f }

        fun resolve(ctx: Context, s: KbSettings): Palette {
            val o = s.json
            val accent = color(o, "accent", Ponto.RED)
            val accentText = color(o, "accentText", Color.WHITE)
            return when (s.themeMode) {
                "sistema" -> if (Build.VERSION.SDK_INT >= 31) materialYou(ctx, s) else nothing(ctx, s, accent, accentText)
                "tema" -> Palette(
                    bg = color(o, "bg", 0xFF0A0A0A.toInt()), key = color(o, "key", 0xFF1E1E1E.toInt()),
                    keyText = color(o, "keyText", 0xFFF2F2EF.toInt()), special = color(o, "special", 0xFF2C2C2C.toInt()),
                    specialText = color(o, "specialText", 0xFFF2F2EF.toInt()), accent = accent, accentText = accentText,
                    border = color(o, "border", 0), radiusDp = radius(s.shape), outline = s.shape == "contorno",
                )
                else -> nothing(ctx, s, accent, accentText)
            }
        }

        /** Segue o NOTHING: escuro ou claro conforme o tema da app, com a cor de destaque escolhida. */
        private fun nothing(ctx: Context, s: KbSettings, accent: Int, accentText: Int): Palette = if (Ponto.dark(ctx)) Palette(
            bg = 0xFF0A0A0A.toInt(), key = 0xFF1E1E1E.toInt(), keyText = 0xFFF2F2EF.toInt(), special = 0xFF2C2C2C.toInt(),
            specialText = 0xFFF2F2EF.toInt(), accent = accent, accentText = accentText, border = 0, radiusDp = radius(s.shape), outline = s.shape == "contorno",
        ) else Palette(
            bg = 0xFFE4E4E0.toInt(), key = 0xFFFFFFFF.toInt(), keyText = 0xFF111111.toInt(), special = 0xFFCFCFCA.toInt(),
            specialText = 0xFF111111.toInt(), accent = accent, accentText = accentText, border = 0, radiusDp = radius(s.shape), outline = s.shape == "contorno",
        )

        /** Cores do sistema (Material You), no Android 12 ou superior, escuro ou claro conforme o Android. */
        @android.annotation.TargetApi(31)
        private fun materialYou(ctx: Context, s: KbSettings): Palette {
            val night = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
            fun c(id: Int) = ctx.getColor(id)
            return if (night) Palette(
                bg = c(android.R.color.system_neutral1_900), key = c(android.R.color.system_neutral1_800),
                keyText = c(android.R.color.system_neutral1_50), special = c(android.R.color.system_neutral2_700),
                specialText = c(android.R.color.system_neutral1_50), accent = c(android.R.color.system_accent1_200),
                accentText = c(android.R.color.system_accent1_800), border = 0, radiusDp = radius(s.shape), outline = s.shape == "contorno",
            ) else Palette(
                bg = c(android.R.color.system_neutral1_100), key = c(android.R.color.system_neutral1_10),
                keyText = c(android.R.color.system_neutral1_900), special = c(android.R.color.system_neutral2_200),
                specialText = c(android.R.color.system_neutral1_900), accent = c(android.R.color.system_accent1_600),
                accentText = c(android.R.color.system_accent1_0), border = 0, radiusDp = radius(s.shape), outline = s.shape == "contorno",
            )
        }
    }
}
