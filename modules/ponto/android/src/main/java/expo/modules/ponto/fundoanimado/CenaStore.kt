package expo.modules.ponto.fundoanimado

import android.app.WallpaperManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.PowerManager
import android.provider.Settings

/**
 * Cena escolhida, guardada num ficheiro de preferências próprio (o serviço e a vista estão no mesmo processo e
 * ouvem as mudanças). A app escreve com gravar (modules/ponto/fundos.ts, cenaDefinir); o fundo do Android e o do
 * ecrã inicial mudam logo, sem pintar imagens.
 */
object CenaStore {
    const val FICHEIRO = "fdaie_fundo_animado"

    fun prefs(ctx: Context): SharedPreferences = ctx.applicationContext.getSharedPreferences(FICHEIRO, Context.MODE_PRIVATE)

    fun ler(ctx: Context): CenaParams {
        val p = prefs(ctx)
        return CenaParams.criar(
            p.getString("tipo", null), p.getString("fundo", null), p.getString("fundo2", null), p.getString("tinta", null),
            p.getString("destaque", null),
            if (p.contains("densidade")) p.getFloat("densidade", 0.5f).toDouble() else null,
            if (p.contains("velocidade")) p.getFloat("velocidade", 1f).toDouble() else null,
            if (p.contains("fps")) p.getInt("fps", 30) else null,
            if (p.contains("toque")) p.getBoolean("toque", true) else null,
        )
    }

    private fun num(v: Any?): Double? = (v as? Number)?.toDouble()

    /** Cena a partir de um mapa vindo da app (valores estranhos são corrigidos por CenaParams.criar). */
    fun deMapa(m: Map<String, Any?>): CenaParams = CenaParams.criar(
        m["tipo"] as? String, m["fundo"] as? String, m["fundo2"] as? String, m["tinta"] as? String, m["destaque"] as? String,
        num(m["densidade"]), num(m["velocidade"]), num(m["fps"])?.toInt(), m["toque"] as? Boolean,
    )

    /** Grava a cena vinda da app. */
    fun gravar(ctx: Context, m: Map<String, Any?>): Boolean {
        val c = deMapa(m)
        fun hex(x: Int) = String.format("#%08X", x)
        return prefs(ctx).edit()
            .putString("tipo", c.tipo.id).putString("fundo", hex(c.fundo)).putString("fundo2", hex(c.fundo2))
            .putString("tinta", hex(c.tinta)).putString("destaque", hex(c.destaque))
            .putFloat("densidade", c.densidade).putFloat("velocidade", c.velocidade).putInt("fps", c.fpsMax)
            .putBoolean("toque", c.toque)
            .commit()
    }

    fun paraMapa(c: CenaParams): Map<String, Any?> = mapOf(
        "tipo" to c.tipo.id, "fundo" to String.format("#%06X", c.fundo and 0xffffff), "fundo2" to String.format("#%06X", c.fundo2 and 0xffffff),
        "tinta" to String.format("#%06X", c.tinta and 0xffffff), "destaque" to String.format("#%06X", c.destaque and 0xffffff),
        "densidade" to c.densidade.toDouble(), "velocidade" to c.velocidade.toDouble(), "fps" to c.fpsMax, "toque" to c.toque,
    )

    fun componente(ctx: Context) = ComponentName(ctx.applicationContext, FundoAnimadoService::class.java)

    /** O fundo do Android é agora o fundo animado do FDAIE. */
    fun activo(ctx: Context): Boolean = try {
        WallpaperManager.getInstance(ctx).wallpaperInfo?.component == componente(ctx)
    } catch (e: Throwable) { false }

    /**
     * Abre o ecrã do Android para aplicar o fundo animado, já com o do FDAIE escolhido. Telefones sem esse ecrã
     * recebem a lista de fundos animados. Devolve false se nenhum abrir.
     */
    fun escolher(ctx: Context): Boolean {
        val direct = Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
            .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, componente(ctx))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val list = Intent(WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        for (i in listOf(direct, list)) {
            try { ctx.startActivity(i); return true } catch (e: Throwable) {}
        }
        return false
    }

    fun poupanca(ctx: Context): Boolean = try {
        (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isPowerSaveMode == true
    } catch (e: Throwable) { false }

    /** Animações desligadas em Definições, Acessibilidade (escala das animações a zero). */
    fun reduzido(ctx: Context): Boolean = try {
        Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    } catch (e: Throwable) { false }
}
