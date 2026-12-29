// Verificação na JVM (sem Android) das partes puras dos Ficheiros e do PDF nativo do NOTHING:
// ordenação natural, nomes válidos, pesquisa segura, pastas do NOTHING, tamanho das páginas com limite de
// memória, mosaicos, janela de páginas e cache com limite de bytes. Corre com scripts/kotlin/check-nativos.sh.
import expo.modules.ponto.ficheiros.Entry
import expo.modules.ponto.ficheiros.FileRules
import expo.modules.ponto.pdfnativo.PageCache
import expo.modules.ponto.pdfnativo.PdfMath
import kotlin.system.exitProcess

private var failures = 0
private var passed = 0

private fun check(name: String, ok: Boolean, detail: String = "") {
    if (ok) passed++ else { failures++; println("FALHOU: $name $detail") }
}

fun main() {
    // ---------- Ficheiros: ordenação
    val list = listOf(
        Entry("foto 10.jpg", 300, 3, false), Entry("Foto 2.jpg", 100, 5, false), Entry("ávila.pdf", 50, 1, false),
        Entry("Documentos", 0, 9, true), Entry("zebra.txt", 10, 2, false), Entry("Avião", 0, 4, true),
    )
    val byName = FileRules.sort(list, "nome", true).map { it.name }
    check("pastas primeiro e ordem natural sem acentos", byName == listOf("Avião", "Documentos", "ávila.pdf", "Foto 2.jpg", "foto 10.jpg", "zebra.txt"), byName.toString())
    val byNameDesc = FileRules.sort(list, "nome", false).map { it.name }
    check("nome ao contrário mantém pastas primeiro", byNameDesc.take(2) == listOf("Documentos", "Avião") && byNameDesc.last() == "ávila.pdf", byNameDesc.toString())
    val bySize = FileRules.sort(list, "tamanho", false).filter { !it.dir }.map { it.name }
    check("tamanho, maior primeiro", bySize.first() == "foto 10.jpg" && bySize.last() == "zebra.txt", bySize.toString())
    val byDate = FileRules.sort(list, "data", false).filter { !it.dir }.map { it.name }
    check("data, mais recente primeiro", byDate.first() == "Foto 2.jpg", byDate.toString())
    check("comparação natural com zeros", FileRules.naturalCompare("img007", "img10") < 0 && FileRules.naturalCompare("a2", "a2") == 0)
    check("extensão", FileRules.extension("Relatório.Final.PDF") == "pdf" && FileRules.extension(".bashrc") == "" && FileRules.extension("sem") == "")

    // ---------- Ficheiros: nomes
    check("mantém a extensão antiga", FileRules.cleanName("Férias", "IMG_001.jpg") == "Férias.jpg")
    check("aceita outra extensão escrita", FileRules.cleanName("notas.txt", "a.md") == "notas.txt")
    check("tira barras e controlo", FileRules.cleanName("a/b\\c\u0007", "x.png") == "abc.png")
    check("recusa vazio e pontos", FileRules.cleanName("   ", "x") == null && FileRules.cleanName("..", "x") == null && FileRules.cleanName("...", "x") == null)
    check("recusa nome comprido", FileRules.cleanName("é".repeat(200), "x.jpg") == null)
    check("pesquisa escapa % e _", FileRules.likePattern("50%_off") == "%50\\%\\_off%")
    check("pasta do NOTHING", FileRules.nothingFolder("Pictures", "Viagem a Benguela!") == "Pictures/NOTHING/Viagem a Benguela/")
    check("pasta do NOTHING recusa nome vazio", FileRules.nothingFolder("Pictures", "///") == null)
    check("pasta base desconhecida vai para Documentos", FileRules.nothingFolder("Sistema", "x") == "Documents/NOTHING/x/")
    check("base por tipo", FileRules.baseFor("video/mp4") == "Movies" && FileRules.baseFor("application/pdf") == "Documents")

    // ---------- PDF: tamanhos
    check("largura arredondada", PdfMath.bucketWidth(1080) == 1152 && PdfMath.bucketWidth(1) == 128 && PdfMath.bucketWidth(1152) == 1152)
    val a4 = PdfMath.fitSize(595.0, 842.0, 1152)
    check("A4 a 1152 px", a4[0] == 1152 && a4[1] == 1630, a4.joinToString())
    val big = PdfMath.fitSize(595.0, 842.0, 6000)
    check("limite de píxeis", big[0].toLong() * big[1] <= PdfMath.MAX_PIXELS && big[0] < 6000, big.joinToString())
    check("proporção mantida", kotlin.math.abs(big[1].toDouble() / big[0] - 842.0 / 595.0) < 0.01)
    check("página inválida", PdfMath.fitSize(0.0, 10.0, 100).contentEquals(intArrayOf(1, 1)))
    check("folha A4", PdfMath.paperName(595.0, 842.0) == "A4" && PdfMath.paperName(842.0, 595.0) == "A4")
    check("folha Carta", PdfMath.paperName(612.0, 792.0) == "Carta")
    check("folha desconhecida", PdfMath.paperName(400.0, 400.0) == null)

    // ---------- PDF: mosaicos e janela
    val t = PdfMath.tiles(2000, 3000, 600, 900, 1080, 1900)
    check("mosaicos visíveis", t.size == 15, t.size.toString())
    check("mosaicos cobrem a parte visível", t.minOf { it.x } <= 600 && t.minOf { it.y } <= 900 && t.maxOf { it.x + it.w } >= 1680 && t.maxOf { it.y + it.h } >= 2800)
    check("mosaicos dentro da página", t.all { it.x + it.w <= 2000 && it.y + it.h <= 3000 })
    check("borda: último mosaico mais pequeno", PdfMath.tiles(1000, 1000, 900, 900, 500, 500).single().let { it.x == 512 && it.w == 488 })
    check("fora da página: nenhum", PdfMath.tiles(1000, 1000, 2000, 0, 100, 100).isEmpty())
    check("janela de páginas", PdfMath.window(5, 6, 100) == 3..8 && PdfMath.window(1, 1, 3) == 1..3 && PdfMath.window(1, 1, 0).isEmpty())

    // ---------- PDF: cache
    val c = PageCache(maxBytes = 100, maxEntries = 10)
    check("cache vazia", c.put("d/p1", 40).isEmpty() && c.put("d/p2", 40).isEmpty())
    c.get("d/p1") // p1 passa a ser a mais usada
    val out = c.put("d/p3", 40)
    check("sai a menos usada", out == listOf("d/p2") && c.bytes() == 80L, out.toString())
    check("substituir não duplica", c.put("d/p3", 50).isEmpty() && c.bytes() == 90L)
    val many = PageCache(maxBytes = 1_000_000, maxEntries = 3)
    listOf("a", "b", "c").forEach { many.put(it, 1) }
    check("limite de entradas", many.put("d", 1) == listOf("a"))
    check("fechar um documento", c.removePrefix("d/") .size == 2 && c.size() == 0 && c.bytes() == 0L)
    check("chaves", PageCache.key("abc", 3, 1152) == "abc/p3_w1152")

    println("Ficheiros e PDF: $passed verificações certas, $failures falhadas.")
    if (failures > 0) exitProcess(1)
}
