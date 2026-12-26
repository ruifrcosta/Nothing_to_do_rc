package expo.modules.ponto

import android.graphics.Canvas
import android.graphics.Paint

/** Desenho de algarismos e letras em matriz de pontos 5x7, partilhado pelo fundo animado e pelo ecrã de bloqueio. */
object Matrix {
    private val GLYPHS: Map<Char, Array<String>> = mapOf(
        '0' to arrayOf("01110", "10001", "10011", "10101", "11001", "10001", "01110"),
        '1' to arrayOf("00100", "01100", "00100", "00100", "00100", "00100", "01110"),
        '2' to arrayOf("01110", "10001", "00001", "00010", "00100", "01000", "11111"),
        '3' to arrayOf("11110", "00001", "00001", "01110", "00001", "00001", "11110"),
        '4' to arrayOf("00010", "00110", "01010", "10010", "11111", "00010", "00010"),
        '5' to arrayOf("11111", "10000", "11110", "00001", "00001", "10001", "01110"),
        '6' to arrayOf("00110", "01000", "10000", "11110", "10001", "10001", "01110"),
        '7' to arrayOf("11111", "00001", "00010", "00100", "01000", "01000", "01000"),
        '8' to arrayOf("01110", "10001", "10001", "01110", "10001", "10001", "01110"),
        '9' to arrayOf("01110", "10001", "10001", "01111", "00001", "00010", "01100"),
        ':' to arrayOf("0", "0", "1", "0", "1", "0", "0"),
        ' ' to arrayOf("0", "0", "0", "0", "0", "0", "0")
    )

    /** Largura em células de um texto (cada carácter mais um espaço). */
    fun cells(text: String): Int = text.sumOf { (GLYPHS[it]?.get(0)?.length ?: 5) + 1 } - 1

    /** Desenha o texto com o canto superior esquerdo em (x, y); a cor de ":" pode ser a de destaque. */
    fun draw(c: Canvas, text: String, x: Float, y: Float, pitch: Float, ink: Paint, accent: Paint? = null, off: Paint? = null) {
        var cx = x
        val r = pitch * 0.38f
        for (ch in text) {
            val g = GLYPHS[ch] ?: continue
            for (row in g.indices) for (col in g[row].indices) {
                val px = cx + col * pitch + pitch / 2
                val py = y + row * pitch + pitch / 2
                if (g[row][col] == '1') c.drawCircle(px, py, r, if (ch == ':' && accent != null) accent else ink)
                else if (off != null) c.drawCircle(px, py, r * 0.55f, off)
            }
            cx += (g[0].length + 1) * pitch
        }
    }

    /** Textura de pontos discreta para o fundo. */
    fun texture(c: Canvas, w: Int, h: Int, pitch: Float, paint: Paint) {
        var y = pitch / 2
        while (y < h) {
            var x = pitch / 2
            while (x < w) { c.drawCircle(x, y, pitch * 0.06f, paint); x += pitch }
            y += pitch
        }
    }

    fun paint(color: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; style = Paint.Style.FILL }
}
