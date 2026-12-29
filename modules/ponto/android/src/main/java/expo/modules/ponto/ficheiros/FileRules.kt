package expo.modules.ponto.ficheiros

import java.text.Normalizer
import java.util.Locale

/**
 * Ficheiros do NOTHING: regras puras, sem Android, para correrem também na JVM (scripts/kotlin/FicheirosCheck.kt).
 * Ordenação das listas (pastas primeiro, nomes por ordem natural: "foto 2" antes de "foto 10", sem distinguir
 * acentos nem maiúsculas), nomes válidos para mudar o nome e padrões seguros para pesquisar no MediaStore.
 */
data class Entry(val name: String, val size: Long, val modified: Long, val dir: Boolean, val mime: String = "")

object FileRules {
    const val MAX_NAME_BYTES = 255

    private fun fold(s: String): String =
        Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase(Locale.ROOT)

    /** Comparação natural: blocos de dígitos comparam-se como números. */
    fun naturalCompare(a: String, b: String): Int {
        val x = fold(a)
        val y = fold(b)
        var i = 0
        var j = 0
        while (i < x.length && j < y.length) {
            val cx = x[i]
            val cy = y[j]
            if (cx.isDigit() && cy.isDigit()) {
                var ei = i
                while (ei < x.length && x[ei].isDigit()) ei++
                var ej = j
                while (ej < y.length && y[ej].isDigit()) ej++
                val nx = x.substring(i, ei).trimStart('0')
                val ny = y.substring(j, ej).trimStart('0')
                if (nx.length != ny.length) return nx.length - ny.length
                val c = nx.compareTo(ny)
                if (c != 0) return c
                i = ei
                j = ej
            } else {
                if (cx != cy) return cx - cy
                i++
                j++
            }
        }
        val rest = (x.length - i) - (y.length - j)
        return if (rest != 0) rest else a.compareTo(b)
    }

    /** Ordena: pastas primeiro; depois por nome, data ou tamanho. Empates resolvem-se pelo nome. */
    fun sort(list: List<Entry>, key: String, ascending: Boolean): List<Entry> {
        val byName = Comparator<Entry> { p, q -> naturalCompare(p.name, q.name) }
        val main: Comparator<Entry> = when (key) {
            "data" -> compareBy<Entry> { it.modified }.then(byName)
            "tamanho" -> compareBy<Entry> { it.size }.then(byName)
            "tipo" -> Comparator<Entry> { p, q -> extension(p.name).compareTo(extension(q.name)) }.then(byName)
            else -> byName
        }
        val ordered = if (ascending) main else main.reversed()
        return list.sortedWith(compareBy<Entry> { !it.dir }.then(ordered))
    }

    fun extension(name: String): String {
        val dot = name.lastIndexOf('.')
        return if (dot <= 0 || dot == name.length - 1) "" else name.substring(dot + 1).lowercase(Locale.ROOT)
    }

    /**
     * Nome novo válido, ou null: sem barras nem caracteres de controlo, sem espaços nas pontas, não vazio,
     * não "." nem "..", até 255 bytes. Sem extensão escrita, mantém a do nome antigo.
     */
    fun cleanName(input: String, oldName: String): String? {
        var n = input.replace(Regex("[\\u0000-\\u001f\\u007f/\\\\]"), "").trim()
        if (n.isEmpty() || n == "." || n == "..") return null
        n = n.trimEnd('.')
        if (n.isEmpty()) return null
        val oldExt = extension(oldName)
        if (oldExt.isNotEmpty() && extension(n).isEmpty()) n = "$n.$oldExt"
        if (n.toByteArray(Charsets.UTF_8).size > MAX_NAME_BYTES) return null
        return n
    }

    /** Escapa % e _ para uma pesquisa LIKE com ESCAPE '\'. */
    fun likePattern(query: String): String {
        val q = query.trim().take(80).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        return "%$q%"
    }

    /** Pasta do NOTHING onde vão os ficheiros movidos: "Pictures/NOTHING/Viagem/" (só letras, números, espaços e - _). */
    fun nothingFolder(base: String, name: String): String? {
        val clean = name.replace(Regex("[^\\p{L}\\p{N} _-]"), "").trim().take(60)
        if (clean.isEmpty()) return null
        val root = when (base) {
            "Pictures", "Movies", "Music", "Documents", "Download", "DCIM" -> base
            else -> "Documents"
        }
        return "$root/NOTHING/$clean/"
    }

    /** Pasta base certa para o tipo de ficheiro (o Android só aceita certas pastas por colecção). */
    fun baseFor(mime: String): String = when {
        mime.startsWith("image/") -> "Pictures"
        mime.startsWith("video/") -> "Movies"
        mime.startsWith("audio/") -> "Music"
        else -> "Documents"
    }

    /** Tipos MIME tratados como documentos (PDF, texto, escritório, livros electrónicos, arquivos). */
    val DOCUMENT_MIMES = listOf(
        "application/pdf", "text/plain", "text/csv", "text/html", "application/rtf", "application/epub+zip",
        "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "application/vnd.oasis.opendocument.text", "application/vnd.oasis.opendocument.spreadsheet",
        "application/zip", "application/json",
    )
}
