package expo.modules.ponto

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/**
 * Language of the text written from Kotlin (notifications, the keyboard, the alarm screen), docs/I18N.md.
 * The JavaScript side resolves the person's choice (Portuguese, English or the phone's language) and hands the result
 * here with Ponto.setAppLanguage("pt" | "en"). It is kept in SharedPreferences so services that start without the app
 * (alarms after a restart, the keyboard) use it too. Texts live in res/values (Portuguese, the default) and
 * res/values-en; [ctx] returns a context whose resources follow the chosen language, whatever the phone's is.
 * Before the first hand-over, the default is Portuguese, the same as the app.
 */
object Lingua {
    private const val PREFS = "fdaie_lingua"
    private const val KEY = "lingua"

    @Volatile private var cached: String? = null

    fun set(ctx: Context, lang: String) {
        val l = if (lang == "en") "en" else "pt"
        cached = l
        localised = null
        try { ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, l).apply() } catch (e: Exception) {}
    }

    fun get(ctx: Context): String {
        cached?.let { return it }
        val l = try { ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) } catch (e: Exception) { null }
        return (if (l == "en") "en" else "pt").also { cached = it }
    }

    fun isEn(ctx: Context): Boolean = get(ctx) == "en"

    /** Locale for dates and numbers written from Kotlin. */
    fun locale(ctx: Context): Locale = if (isEn(ctx)) Locale.UK else Locale("pt", "AO")

    @Volatile private var localised: Pair<String, Context>? = null

    /**
     * Application context whose resources (strings, plurals) follow the chosen language. Kept while the language
     * stays the same, because the keyboard asks for labels while it draws.
     */
    fun ctx(base: Context): Context {
        val lang = get(base)
        localised?.let { if (it.first == lang) return it.second }
        return try {
            val app = base.applicationContext ?: base
            val conf = Configuration(app.resources.configuration)
            conf.setLocale(locale(app))
            app.createConfigurationContext(conf).also { localised = lang to it }
        } catch (e: Exception) { base }
    }

    fun s(base: Context, id: Int, vararg args: Any): String = ctx(base).getString(id, *args)

    fun q(base: Context, id: Int, count: Int, vararg args: Any): String = ctx(base).resources.getQuantityString(id, count, *args)
}
