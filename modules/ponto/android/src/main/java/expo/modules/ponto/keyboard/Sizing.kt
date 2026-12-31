package expo.modules.ponto.keyboard

import kotlin.math.min

/**
 * Tamanho das teclas conforme o ecrã (lógica pura, testada na JVM). Nos telefones na vertical as teclas ocupam a
 * largura toda; em ecrãs largos (telefone deitado, dobrável aberto, tablet) a área das teclas fica ao centro com
 * um máximo de 720 dp, para os polegares chegarem às letras do meio sem esticar. A altura das filas acompanha o
 * ecrã: menor nos telefones muito estreitos e deitados, maior nos tablets.
 */
object KeySizing {
    /** Largura máxima da área das teclas em dp, nos ecrãs largos. */
    const val MAX_AREA_DP = 720f
    /** A partir desta largura a área deixa de ocupar o ecrã todo. */
    const val WIDE_DP = 760f

    /** Largura da área das teclas em dp, para um ecrã (ou janela) com esta largura. */
    fun areaDp(widthDp: Float): Float = if (widthDp > WIDE_DP) min(widthDp, MAX_AREA_DP) else widthDp

    /** Margem de cada lado, em píxeis, para centrar a área. */
    fun marginPx(widthPx: Float, density: Float): Float {
        val d = if (density > 0f) density else 1f
        val area = areaDp(widthPx / d) * d
        return ((widthPx - area) / 2f).coerceAtLeast(0f)
    }

    /** Escala da altura das filas pela menor largura do ecrã (smallestScreenWidthDp) e pela orientação. */
    fun rowScale(smallestWidthDp: Int, landscape: Boolean): Float = when {
        landscape && smallestWidthDp < 600 -> 0.76f
        landscape -> 0.9f
        smallestWidthDp in 1 until 340 -> 0.9f
        smallestWidthDp >= 600 -> 1.08f
        else -> 1f
    }
}
