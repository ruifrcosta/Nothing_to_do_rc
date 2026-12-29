// Verificação das partes do teclado do NOTHING que não dependem do Android (corre na JVM).
// Uso: scripts/kotlin/check-keyboard.sh
import expo.modules.ponto.keyboard.EditorProfile
import expo.modules.ponto.keyboard.FieldKind
import expo.modules.ponto.keyboard.Fold
import expo.modules.ponto.keyboard.Ime
import expo.modules.ponto.keyboard.KeyCode
import expo.modules.ponto.keyboard.KeyGrid
import expo.modules.ponto.keyboard.LayoutOptions
import expo.modules.ponto.keyboard.Layouts
import expo.modules.ponto.keyboard.Page
import expo.modules.ponto.keyboard.Proximity
import expo.modules.ponto.keyboard.SuggestionEngine
import expo.modules.ponto.keyboard.TextRules
import expo.modules.ponto.keyboard.UserWords
import expo.modules.ponto.keyboard.WordList
import java.io.File

var failures = 0
var checks = 0

fun check(name: String, ok: Boolean, detail: String = "") {
    checks++
    if (!ok) { failures++; println("FALHOU: $name $detail") }
}

fun main(args: Array<String>) {
    val asset = File(args.getOrElse(0) { "modules/ponto/android/src/main/assets/teclado/pt.txt" })

    // Campos de texto.
    val textType = Ime.TYPE_CLASS_TEXT or Ime.TEXT_FLAG_CAP_SENTENCES
    val pwd = EditorProfile.from(Ime.TYPE_CLASS_TEXT or Ime.TEXT_VARIATION_PASSWORD, Ime.ACTION_DONE)
    check("palavra-passe sem aprender", pwd.password && !pwd.learn && !pwd.suggest && !pwd.autoCorrect && pwd.capsFlags == 0)
    for (v in listOf(Ime.TEXT_VARIATION_VISIBLE_PASSWORD, Ime.TEXT_VARIATION_WEB_PASSWORD)) {
        val p = EditorProfile.from(Ime.TYPE_CLASS_TEXT or v, 0)
        check("variante de palavra-passe $v", p.password && !p.learn && !p.suggest)
    }
    val pin = EditorProfile.from(Ime.TYPE_CLASS_NUMBER or Ime.NUMBER_VARIATION_PASSWORD, 0)
    check("PIN numérico", pin.password && pin.kind == FieldKind.NUMBER && !pin.learn)
    val incog = EditorProfile.from(textType, Ime.FLAG_NO_PERSONALIZED_LEARNING or Ime.ACTION_SEND)
    check("sem aprendizagem pedida pela app", !incog.learn && incog.suggest && incog.actionLabel == "Enviar")
    check("email", EditorProfile.from(Ime.TYPE_CLASS_TEXT or Ime.TEXT_VARIATION_EMAIL_ADDRESS, Ime.ACTION_NEXT).let { it.kind == FieldKind.EMAIL && !it.suggest && it.actionLabel == "Seguinte" })
    check("endereço web", EditorProfile.from(Ime.TYPE_CLASS_TEXT or Ime.TEXT_VARIATION_URI, Ime.ACTION_GO).let { it.kind == FieldKind.URL && it.actionLabel == "Ir" })
    check("pesquisa", EditorProfile.from(textType, Ime.ACTION_SEARCH).actionLabel == "Pesquisar")
    check("concluído", EditorProfile.from(textType, Ime.ACTION_DONE).actionLabel == "Concluído")
    check("várias linhas", EditorProfile.from(textType or Ime.TEXT_FLAG_MULTI_LINE, Ime.ACTION_SEND or Ime.FLAG_NO_ENTER_ACTION).let { it.enterNewLine && it.actionLabel == null })
    check("telefone", EditorProfile.from(Ime.TYPE_CLASS_PHONE, 0).kind == FieldKind.PHONE)
    check("sem sugestões", !EditorProfile.from(textType or Ime.TEXT_FLAG_NO_SUGGESTIONS, 0).let { it.suggest || it.learn })
    check("campo sem tipo", EditorProfile.from(0, 0).let { it.raw && it.enterNewLine && !it.suggest })

    // Disposições e toque.
    val letters = Layouts.build(LayoutOptions())
    check("pt tem 4 filas", letters.rows.size == 4)
    check("pt tem ç", letters.rows[1].keys.any { it.text == "ç" })
    check("a tem acentos", letters.rows[1].keys.first { it.text == "a" }.popup.containsAll(listOf("á", "à", "â", "ã")))
    check("e tem dígito 3 e acentos", letters.rows[0].keys.first { it.text == "e" }.popup.let { it[0] == "3" && "é" in it && "ê" in it })
    check("fila de números", Layouts.build(LayoutOptions(numberRow = true)).rows.size == 5)
    check("email tem @ e .com", Layouts.build(LayoutOptions(field = FieldKind.EMAIL)).rows.last().keys.let { r -> r.any { it.text == "@" } && r.any { it.text == ".com" } })
    check("url tem / e .com", Layouts.build(LayoutOptions(field = FieldKind.URL)).rows.last().keys.let { r -> r.any { it.text == "/" } && r.any { it.text == ".com" } })
    check("números", Layouts.build(LayoutOptions(field = FieldKind.NUMBER)).rows.size == 4)
    check("símbolos com €", Layouts.build(LayoutOptions(page = Page.SYMBOLS)).rows[1].keys.any { it.text == "€" && "Kz" in it.popup })
    check("tecla de mudar de teclado", Layouts.build(LayoutOptions(showSwitch = true)).rows.last().keys.any { it.code == KeyCode.SWITCH_IME })
    val grid = KeyGrid(letters, 1080f, 150f, 12f, 16f, 8f, 120f)
    var allFound = true
    for ((i, k) in grid.keys.withIndex()) if (grid.find(k.centerX, k.centerY) != i) allFound = false
    check("centro de cada tecla encontra a tecla", allFound)
    val q = grid.keys.indexOfFirst { it.def.text == "q" }; val w = grid.keys.indexOfFirst { it.def.text == "w" }
    val gapX = (grid.keys[q].right + grid.keys[w].left) / 2f
    check("toque no espaço entre q e w", grid.find(gapX - 1f, grid.keys[q].centerY) == q && grid.find(gapX + 1f, grid.keys[q].centerY) == w)
    check("toque acima da grelha vai para a primeira fila", grid.keys[grid.find(grid.keys[q].centerX, 0f)].def.text == "q")
    check("toque abaixo vai para a última fila", grid.keys[grid.find(540f, 5000f)].def.code == KeyCode.SPACE)
    val en = KeyGrid(Layouts.build(LayoutOptions(lang = "en")), 1080f, 150f, 12f, 16f, 8f, 0f)
    check("inglês: margem esquerda da fila do meio vai para a", en.keys[en.find(2f, 225f)].def.text == "a")
    val oneHand = KeyGrid(letters, 880f, 150f, 12f, 16f, 8f, 0f, offsetX = 200f)
    check("uma mão: grelha deslocada", oneHand.keys[oneHand.find(oneHand.keys[q].centerX, 75f)].def.text == "q" && oneHand.keys[q].left > 200f)
    val prox = Proximity.forLang("pt")
    check("vizinhas de a", prox['a']!!.toSet().containsAll(listOf('q', 's', 'z')), prox['a'] ?: "")
    check("q e p não são vizinhas", prox['q']!!.indexOf('p') < 0)

    // Regras de texto.
    val caps = Ime.TEXT_FLAG_CAP_SENTENCES
    check("maiúscula no início", TextRules.capsMode("", caps) == TextRules.CAPS_SENTENCE)
    check("maiúscula depois de ponto", TextRules.capsMode("Olá. ", caps) == TextRules.CAPS_SENTENCE)
    check("maiúscula depois de ponto de exclamação e aspas", TextRules.capsMode("Fixe!\" ", caps) == TextRules.CAPS_SENTENCE)
    check("maiúscula depois de nova linha", TextRules.capsMode("olá\n", caps) == TextRules.CAPS_SENTENCE)
    check("sem maiúscula a meio", TextRules.capsMode("olá ", caps) == TextRules.CAPS_NONE)
    check("sem maiúscula colado ao ponto", TextRules.capsMode("site.", caps) == TextRules.CAPS_NONE)
    check("sem maiúscula depois de Sr.", TextRules.capsMode("Falei com o Sr. ", caps) == TextRules.CAPS_NONE)
    check("sem maiúscula depois de inicial", TextRules.capsMode("Rui F. ", caps) == TextRules.CAPS_NONE)
    check("campo sem bandeira", TextRules.capsMode("", 0) == TextRules.CAPS_NONE)
    check("palavras", TextRules.capsMode("rui ", Ime.TEXT_FLAG_CAP_WORDS) == TextRules.CAPS_WORD)
    check("tudo em maiúsculas", TextRules.capsMode("abc", Ime.TEXT_FLAG_CAP_CHARACTERS) == TextRules.CAPS_ALL)
    check("dois espaços", TextRules.doubleSpaceToPeriod("olá "))
    check("dois espaços sem palavra", !TextRules.doubleSpaceToPeriod("olá.  ") && !TextRules.doubleSpaceToPeriod(" "))
    check("palavra anterior", TextRules.previousWord("bom di", true) == "bom")
    check("palavra anterior depois de espaço", TextRules.previousWord("muito obrigado ", true) == "obrigado")
    check("sem palavra anterior depois de ponto", TextRules.previousWord("fim. ", true) == null)
    check("apagar duas palavras", TextRules.charsForWords("um dois três ", 2) == "dois três ".length)
    check("apagar pontuação", TextRules.charsForWords("olá, ", 1) == 2)
    check("maiúsculas iguais", TextRules.matchCase("não", "Nao") == "Não" && TextRules.matchCase("não", "NAO") == "NÃO")
    check("repetição acelera", TextRules.repeatDelay(0) > TextRules.repeatDelay(3) && TextRules.repeatDelay(3) > TextRules.repeatDelay(20))
    check("sem acentos", Fold.word("Acção Óptimo ÇÃ") == "accao optimo ca")

    // Lista de palavras.
    val t0 = System.nanoTime()
    val dict = WordList.parse(asset.readLines(Charsets.UTF_8).asSequence())
    val loadMs = (System.nanoTime() - t0) / 1_000_000
    check("lista carregada", dict.size > 40000, "${dict.size}")
    check("acção existe", dict.contains("acção") && dict.contains("Óptimo"))
    check("nao não existe", !dict.contains("nao"))
    check("frequência", dict.rankOf("que") < dict.rankOf("obrigado"))
    val vs = ArrayList<Int>(); dict.variants("esta", vs)
    check("variantes de esta", vs.map { dict.word(it) }.containsAll(listOf("esta", "está")))
    val comp = ArrayList<Int>(); dict.completions("obri", 3, comp)
    check("completar obri", comp.map { dict.word(it) }.contains("obrigado"), comp.map { dict.word(it) }.toString())
    check("palavras seguintes", dict.next["bom"]?.firstOrNull() == "dia")

    // Sugestões e correcção.
    val user = UserWords()
    val eng = SuggestionEngine(dict, user)
    fun auto(typed: String, prev: String? = null) = eng.suggest(typed, prev).autoCorrect
    check("nao corrige para não", auto("nao") == "não", "${auto("nao")}")
    check("Nao corrige para Não", auto("Nao") == "Não")
    check("NAO corrige para NÃO", auto("NAO") == "NÃO")
    check("voce corrige para você", auto("voce") == "você", "${auto("voce")}")
    check("obrigsdo corrige para obrigado", auto("obrigsdo") == "obrigado", "${auto("obrigsdo")}")
    check("obrigadoo corrige para obrigado", auto("obrigadoo") == "obrigado", "${auto("obrigadoo")}")
    check("obirgado corrige para obrigado", auto("obirgado") == "obrigado", "${auto("obirgado")}")
    check("qie corrige para que", auto("qie") == "que", "${auto("qie")}")
    check("acção não é corrigida", auto("acção") == null && eng.suggest("acção", null).typedValid)
    check("esta não é corrigida", auto("esta") == null)
    check("óptimo não é corrigido", auto("óptimo") == null)
    check("otimo corrige para óptimo", auto("otimo") == "óptimo", "${auto("otimo")}")
    check("acao corrige para acção", auto("acao") == "acção", "${auto("acao")}")
    check("direcao corrige para direcção", auto("direcao") == "direcção", "${auto("direcao")}")
    check("ok não é corrigido", auto("ok") == null, "${auto("ok")}")
    val s1 = eng.suggest("obrig", null)
    check("sugestões para obrig", s1.items.any { it == "obrigado" || it == "obrigada" }, s1.items.toString())
    check("a palavra escrita fica nas sugestões", eng.suggest("xpto", null).items.contains("xpto"))
    check("próxima palavra", eng.predict("bom", false).firstOrNull() == "dia", eng.predict("bom", false).toString())
    check("próxima palavra no início de frase", eng.predict("muito", true).firstOrNull() == "Obrigado")
    check("número não é palavra", eng.suggest("123", null).autoCorrect == null)

    // Aprendizagem.
    check("palavra nova é corrigida ou não é válida", !eng.isValid("kilambense"))
    user.learn("kilambense"); user.learn("kilambense")
    check("palavra aprendida depois de duas vezes", eng.isValid("kilambense") && auto("kilambense") == null)
    user.learn("Kizua", accepted = true)
    check("nome aceite fica com maiúscula", eng.suggest("kizu", null).items.contains("Kizua"), eng.suggest("kizu", null).items.toString())
    user.learnPair("kizua", "chegou"); user.learnPair("kizua", "chegou")
    check("par aprendido", eng.predict("Kizua", false).firstOrNull() == "chegou")
    check("não aprende números nem endereços", !UserWords.worthLearning("abc123") && !UserWords.worthLearning("rui@x.ao") && !UserWords.worthLearning("a"))
    val copy = UserWords(); copy.load(user.serialize())
    check("guardar e ler", copy.isKnown("kilambense") && copy.shape("kizua") == "Kizua" && copy.pairCount("kizua", "chegou") == 2)
    val small = UserWords(maxWords = 50, maxPairs = 50)
    for (i in 0 until 200) { small.learn("palavra" + ('a' + i % 26) + ('a' + i / 26)); small.learnPair("ab" + ('a' + i % 26), "cd" + ('a' + i / 26)) }
    check("limites de tamanho", small.wordCount <= 50 && small.pairTotal <= 50, "${small.wordCount} ${small.pairTotal}")
    user.clear()
    check("apagar palavras aprendidas", !eng.isValid("kilambense") && user.wordCount == 0)

    // Tempo.
    val words = listOf("obrigsdo", "nao", "qie", "estou", "amanha", "trabalgo", "fixe", "obrig", "projecti", "acao")
    val t1 = System.nanoTime()
    repeat(30) { for (x in words) eng.suggest(x, "eu") }
    val perCall = (System.nanoTime() - t1) / 1000.0 / (30 * words.size)
    check("sugestão rápida", perCall < 20000.0, "$perCall µs")

    println("Lista: ${dict.size} palavras, lida em $loadMs ms. Sugestão: ${"%.0f".format(perCall)} µs por palavra na JVM.")
    println("Exemplos: nao=${auto("nao")}, trabalgo=${auto("trabalgo")}, amanha=${auto("amanha")}, acao=${auto("acao")}, projecti=${eng.suggest("projecti", null).items}")
    println(if (failures == 0) "Teclado: $checks verificações, todas certas." else "Teclado: $failures de $checks verificações falharam.")
    if (failures > 0) System.exit(1)
}
