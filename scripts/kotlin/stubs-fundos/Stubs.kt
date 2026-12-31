package expo.modules.ponto

import android.content.Context
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.net.Uri

/* Só para verificar os tipos de Fundos.kt e SystemTheme.kt contra o Android (scripts/kotlin/check-fundos.sh). */
object Ponto { fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences("verificar", 0) }
object PontoWallpaper { const val ACTION_COLORS = "verificar" }
object Wallpaper { fun decodeFor(ctx: Context, uri: Uri, max: Int): Bitmap? = null }
