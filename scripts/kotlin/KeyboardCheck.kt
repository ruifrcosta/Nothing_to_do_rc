// Verificação das partes do teclado do NOTHING que não dependem do Android (corre na JVM).
// Uso: scripts/kotlin/check-keyboard.sh
import expo.modules.ponto.keyboard.EditorProfile
import expo.modules.ponto.keyboard.EmojiSearch
import expo.modules.ponto.keyboard.KeySizing
import expo.modules.ponto.keyboard.FieldKind
import expo.modules.ponto.keyboard.Fold
import expo.modules.ponto.keyboard.GlideDecoder
import expo.modules.ponto.keyboard.GlideIndex
import expo.modules.ponto.keyboard.GlideKeys
import expo.modules.ponto.keyboard.GlideLayout
import expo.modules.ponto.keyboard.GlidePath
import expo.modules.ponto.keyboard.Phrases
import expo.modules.ponto.keyboard.Punct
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
import java.util.Random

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

    // Contracções, abreviaturas e emojis.
    check("ligote fica ligo-te", auto("ligote") == "ligo-te", "${auto("ligote")}")
    check("chamase fica chama-se", auto("chamase") == "chama-se", "${auto("chamase")}")
    check("dame fica dá-me", auto("dame") == "dá-me", "${auto("dame")}")
    check("fimdesemana fica fim-de-semana", auto("fimdesemana") == "fim-de-semana", "${auto("fimdesemana")}")
    check("pessoa não leva hífen", auto("pessoa") == null)
    val vc = eng.suggest("vc", null)
    check("vc sugere você sem corrigir", vc.autoCorrect == null && vc.items.firstOrNull() == "você", vc.items.toString())
    check("Obg sugere Obrigado", eng.suggest("Obg", null).items.firstOrNull() == "Obrigado", eng.suggest("Obg", null).items.toString())
    check("emoji para obrigado", eng.suggest("obrigado", null).emoji == Phrases.emojiFor("obrigado") && Phrases.emojiFor("Obrigado") != null)
    check("emoji para parabéns", Phrases.emojiFor("parabéns") != null && Phrases.emojiFor("xpto") == null)
    eng.emojiSuggestions = false
    check("emojis desligados", eng.suggest("obrigado", null).emoji == null && eng.predictEmoji("amor") == null)
    eng.emojiSuggestions = true
    check("emoji depois da palavra", eng.predictEmoji("amor") != null)
    val engEn = SuggestionEngine(null, UserWords(), Proximity.forLang("en")).also { it.lang = "en" }
    check("inglês: dont fica don't", engEn.suggest("dont", null).autoCorrect == "don't")
    check("inglês: im fica I'm", engEn.suggest("im", null).autoCorrect == "I'm")
    check("inglês: Dont fica Don't", engEn.suggest("Dont", null).autoCorrect == "Don't")
    check("inglês: i fica I", engEn.suggest("i", null).autoCorrect == "I")

    // Palavra seguinte com maiúsculas e pares aprendidos (bigramas).
    check("palavra seguinte em maiúsculas fixas", eng.predict("bom", false, allCaps = true).firstOrNull() == "DIA")
    val bi = UserWords(); val engBi = SuggestionEngine(dict, bi)
    check("por sugere favor", engBi.predict("por", false).firstOrNull() == "favor", engBi.predict("por", false).toString())
    repeat(4) { bi.learnPair("bom", "trabalho") }
    check("par aprendido passa à frente da tabela", engBi.predict("bom", false).firstOrNull() == "trabalho", engBi.predict("bom", false).toString())
    check("par aprendido ajuda a correcção", engBi.suggest("trabalgo", "bom").autoCorrect == "trabalho")

    // Pontuação inteligente.
    fun pe(before: String, ch: Char, auto: Boolean = false, after: String = "", smart: Boolean = true, pairs: Boolean = false) = Punct.edit(before, after, ch, auto, smart, pairs)
    check("vírgula depois de sugestão tira o espaço e põe outro", pe("olá ", ',', auto = true).let { it.deleteBefore == 1 && it.text == ", " && it.autoSpace })
    check("vírgula depois de espaço da pessoa tira o espaço", pe("olá ", ',').let { it.deleteBefore == 1 && it.text == "," && it.spaceNext })
    check("ponto final sem espaço antes", pe("fim ", '.').let { it.deleteBefore == 1 && it.text == "." && !it.spaceNext })
    check("dois pontos depois de espaço da pessoa fica (para :) )", pe("olá ", ':').deleteBefore == 0)
    check("sem pontuação inteligente o espaço da pessoa fica", pe("olá ", ',', smart = false).deleteBefore == 0)
    check("ponto de exclamação pede espaço", pe("Olá", '!').spaceNext)
    check("3,5 não leva espaço", Punct.needsSpaceBefore('5') == false && Punct.needsSpaceBefore('t'))
    check("vírgula sozinha no início não apaga", pe(" ", ',').deleteBefore == 0)
    check("parêntese fecha sozinho", pe("ver ", '(', pairs = true).let { it.text == "()" && it.cursorBack == 1 })
    check("parêntese sem pares", pe("ver ", '(').text == "(")
    check("passa por cima do fecho", pe("(texto", ')', after = ")", pairs = true).skipAfter)
    check("aspas abrem par", pe("disse ", '"', pairs = true).let { it.text == "\"\"" && it.cursorBack == 1 })
    check("aspas a fechar passam por cima", pe("disse \"olá", '"', after = "\"", pairs = true).skipAfter)
    check("aspas abertas", Punct.openQuotes("ele disse \"olá") && !Punct.openQuotes("\"a\" b"))
    check("palavra seguinte à direita", TextRules.charsToNextWordEnd(" olá mundo") == 4 && TextRules.charsToNextWordEnd("") == 0)
    check("símbolos: espaço depois de sinal volta às letras", Punct.backToLetters("20€", ' ') && !Punct.backToLetters("923", ' ') && Punct.backToLetters("x", '\''))

    // Escrita por deslize.
    check("teclas do deslize", GlideKeys.of('ã') == 0 && GlideKeys.of('ç') == GlideKeys.CEDILLA && GlideKeys.of('-') < 0)
    val seqBuf = ByteArray(40)
    check("isso desliza como iso", GlideKeys.sequence("isso", seqBuf) == 3)
    val tg0 = System.nanoTime()
    val gindex = GlideIndex.build(dict)
    val glideBuildMs = (System.nanoTime() - tg0) / 1_000_000
    eng.glideIndex = gindex
    check("índice do deslize", gindex.size > 38000, "${gindex.size}")
    val glideUser = UserWords()
    val geng = SuggestionEngine(dict, glideUser).also { it.glideIndex = gindex }
    val decoder = GlideDecoder(geng)
    val glideGrid = KeyGrid(letters, 1080f, 150f, 12f, 16f, 8f, 120f)
    val glideLayout = GlideLayout(letters)
    val path = GlidePath()
    fun keyFor(c: Char) = glideGrid.keys.first { it.def.code == KeyCode.CHAR && it.def.text.length == 1 && GlideKeys.of(it.def.text[0]) == GlideKeys.of(c) }
    /** Traço sintético: alvo com erro em cada letra, cantos arredondados, pontos irregulares e tremor. */
    fun synth(word: String, rnd: Random, noise: Float = 0.22f, cut: Int = 3) {
        path.reset()
        val targets = ArrayList<FloatArray>()
        for (c in word) {
            if (GlideKeys.of(c) < 0) continue
            val k = keyFor(c)
            targets += floatArrayOf(k.centerX + (rnd.nextGaussian() * noise * glideGrid.unit).toFloat(), k.centerY + (rnd.nextGaussian() * noise * glideGrid.rowHeight).toFloat())
        }
        val raw = ArrayList<FloatArray>()
        for (i in targets.indices) {
            if (i == 0) { raw += targets[0]; continue }
            val a = targets[i - 1]; val b = targets[i]
            val steps = maxOf(2, (Math.hypot((b[0] - a[0]).toDouble(), (b[1] - a[1]).toDouble()) / (4 + rnd.nextInt(10))).toInt())
            for (s in 1..steps) raw += floatArrayOf(a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps)
        }
        // Cantos arredondados: média móvel.
        val w = cut
        for (i in raw.indices) {
            var sx = 0f; var sy = 0f; var n = 0
            for (j in maxOf(0, i - w)..minOf(raw.size - 1, i + w)) { sx += raw[j][0]; sy += raw[j][1]; n++ }
            val keepEnds = i == 0 || i == raw.size - 1
            val x = if (keepEnds) raw[i][0] else sx / n
            val y = if (keepEnds) raw[i][1] else sy / n
            path.add(glideGrid.canonX(x + (rnd.nextGaussian() * 2).toFloat()), glideGrid.canonY(y + (rnd.nextGaussian() * 2).toFloat()))
        }
    }
    val glideWords = listOf("que", "não", "para", "obrigado", "bom", "dia", "você", "está", "muito", "bem", "olá", "tudo", "casa",
        "amanhã", "hoje", "trabalho", "onde", "quando", "porque", "sim", "agora", "depois", "fazer", "quero", "preciso", "tempo", "ainda",
        "sempre", "nada", "coisa", "pessoa", "noite", "tarde", "semana", "dinheiro", "amigo", "família", "comer", "jantar", "almoço",
        "chegar", "sair", "ligar", "falar", "saber", "conhecer", "grande", "pequeno", "primeiro", "verdade", "problema", "mensagem",
        "telefone", "escola", "cidade", "luanda", "acção", "óptimo", "feliz", "certeza", "vamos", "estou", "tenho", "posso", "podes",
        "também", "melhor", "isso", "aqui", "fixe", "beijos", "saudades", "combinado", "desculpa", "favor", "claro", "então", "obrigada",
        "mãe", "pai", "filho", "rua", "carro", "água", "café", "logo", "mesmo", "outra", "nunca", "amor", "vida", "mundo", "gente", "hora")
    var top1 = 0; var top3 = 0; var total = 0; var micros = 0L; var maxMicros = 0L; var compared = 0L
    val misses = ArrayList<String>()
    val rnd = Random(7)
    for (round in 0 until 3) for (wd in glideWords) {
        synth(wd, rnd)
        val res = decoder.decode(path, glideLayout, null)
        total++
        micros += decoder.lastMicros; maxMicros = maxOf(maxMicros, decoder.lastMicros); compared += decoder.lastCompared
        val idx = res.indexOfFirst { it.word.equals(wd, ignoreCase = true) }
        if (idx == 0) top1++
        if (idx in 0..2) top3++ else if (misses.size < 12) misses += "$wd>${res.take(3).joinToString("/") { it.word }}"
    }
    // Tempo depois de aquecer a JVM.
    var warm = 0L
    for (wd in glideWords) { synth(wd, rnd); decoder.decode(path, glideLayout, null); warm += decoder.lastMicros }
    val warmAvg = warm / glideWords.size
    val acc1 = top1 * 100.0 / total; val acc3 = top3 * 100.0 / total
    check("deslize: primeira proposta certa em 85% ou mais", acc1 >= 85.0, "%.1f%% %s".format(acc1, misses))
    check("deslize: certa entre as três primeiras em 95% ou mais", acc3 >= 95.0, "%.1f%%".format(acc3))
    check("deslize: menos de 30 ms por palavra", warmAvg < 30_000, "$warmAvg µs")
    // Traço mais desleixado.
    var sloppy = 0; var sloppy1 = 0
    for (wd in glideWords) {
        synth(wd, rnd, 0.32f)
        val r = decoder.decode(path, glideLayout, null)
        if (r.take(3).any { it.word.equals(wd, true) }) sloppy++
        if (r.firstOrNull()?.word.equals(wd, true)) sloppy1++
    }
    val sloppyAcc = sloppy * 100.0 / glideWords.size
    val sloppy1Acc = sloppy1 * 100.0 / glideWords.size
    check("deslize desleixado: entre as três primeiras em 85% ou mais", sloppyAcc >= 85.0, "%.1f%%".format(sloppyAcc))
    // Deslize rápido: cantos muito cortados.
    var fast1 = 0; var fast3 = 0
    for (wd in glideWords) {
        synth(wd, rnd, 0.22f, cut = 7)
        val r = decoder.decode(path, glideLayout, null)
        if (r.take(3).any { it.word.equals(wd, true) }) fast3++
        if (r.firstOrNull()?.word.equals(wd, true)) fast1++
    }
    val fast1Acc = fast1 * 100.0 / glideWords.size; val fast3Acc = fast3 * 100.0 / glideWords.size
    check("deslize rápido: entre as três primeiras em 85% ou mais", fast3Acc >= 85.0, "%.1f%%".format(fast3Acc))
    // Palavra anterior ajuda.
    synth("dia", Random(3))
    check("deslize com palavra anterior", decoder.decode(path, glideLayout, "bom").firstOrNull()?.word == "dia")
    // Palavra aprendida.
    glideUser.learn("Kizua", accepted = true)
    synth("kizua", Random(5))
    check("deslize encontra palavra aprendida", decoder.decode(path, glideLayout, null).take(3).any { it.word == "Kizua" }, decoder.decode(path, glideLayout, null).map { it.word }.toString())
    // Toque curto não é deslize.
    path.reset(); path.add(1.5f, 0.5f); path.add(1.6f, 0.52f)
    check("traço curto não dá palavras", decoder.decode(path, glideLayout, null).isEmpty())
    // Disposição inglesa sem ç.
    val enLayout = GlideLayout(Layouts.build(LayoutOptions(lang = "en")))
    check("inglês: ç no lugar do c", enLayout.x[GlideKeys.CEDILLA] == enLayout.x['c' - 'a'])

    // Tempo.
    val words = listOf("obrigsdo", "nao", "qie", "estou", "amanha", "trabalgo", "fixe", "obrig", "projecti", "acao")
    val t1 = System.nanoTime()
    repeat(30) { for (x in words) eng.suggest(x, "eu") }
    val perCall = (System.nanoTime() - t1) / 1000.0 / (30 * words.size)
    check("sugestão rápida", perCall < 20000.0, "$perCall µs")

    // Tamanho das teclas por largura de ecrã.
    check("telefone na vertical: largura toda", KeySizing.areaDp(411f) == 411f && KeySizing.marginPx(1080f, 2.625f) == 0f)
    check("ecrã largo: área de 720 dp ao centro", KeySizing.areaDp(1280f) == 720f && kotlin.math.abs(KeySizing.marginPx(2560f, 2f) - 560f) < 0.5f)
    check("telefone deitado estreito: largura toda", KeySizing.areaDp(740f) == 740f)
    check("filas: deitado mais baixas, tablet mais altas, estreito mais baixas", KeySizing.rowScale(411, true) < 1f && KeySizing.rowScale(800, false) > 1f && KeySizing.rowScale(320, false) < 1f && KeySizing.rowScale(411, false) == 1f)
    // Pesquisa de emojis.
    check("emoji: coração encontra ❤️ primeiro", EmojiSearch.find("coração").firstOrNull() == "❤️", EmojiSearch.find("coração").take(4).toString())
    check("emoji: sem acentos", EmojiSearch.find("coracao").firstOrNull() == "❤️")
    check("emoji: obrigado dá 🙏", EmojiSearch.find("obrigado").firstOrNull() == "🙏")
    check("emoji: prefixo (ani dá 🎂)", "🎂" in EmojiSearch.find("anivers"))
    check("emoji: duas palavras (coração azul dá 💙)", EmojiSearch.find("coração azul").firstOrNull() == "💙")
    check("emoji: Angola", EmojiSearch.find("angola") == listOf("🇦🇴"))
    check("emoji: sem resultado", EmojiSearch.find("xyzqw").isEmpty() && EmojiSearch.find("  ").isEmpty())
    check("emoji: filtro do que a letra desenha", EmojiSearch.find("coração") { it != "❤️" }.firstOrNull() != "❤️")
    check("emoji: limite", EmojiSearch.find("coração", 3).size == 3)
    check("emoji: tabela com mais de 300 emojis (${EmojiSearch.size})", EmojiSearch.size > 300)
    check("emoji: cada linha com emoji e palavras", EmojiSearch.emojis().all { it.isNotEmpty() && !it[0].isLetterOrDigit() })
    val t2 = System.nanoTime()
    repeat(200) { EmojiSearch.find("cor") }
    val perSearch = (System.nanoTime() - t2) / 1000.0 / 200
    check("emoji: pesquisa rápida", perSearch < 3000.0, "$perSearch µs")

    println("Lista: ${dict.size} palavras, lida em $loadMs ms. Sugestão: ${"%.0f".format(perCall)} µs por palavra na JVM.")
    println("Deslize: índice em $glideBuildMs ms; ${glideWords.size} palavras x 3 traços: primeira certa %.1f%%, entre as três primeiras %.1f%%; desleixado %.1f%% (primeira %.1f%%); rápido %.1f%% (primeira %.1f%%); %d µs por palavra (máximo %d µs na primeira volta), %d palavras comparadas em média.".format(acc1, acc3, sloppyAcc, sloppy1Acc, fast3Acc, fast1Acc, warmAvg, maxMicros, compared / total))
    if (misses.isNotEmpty()) println("Deslize, falhas nas três primeiras: $misses")
    println("Exemplos: nao=${auto("nao")}, trabalgo=${auto("trabalgo")}, amanha=${auto("amanha")}, acao=${auto("acao")}, projecti=${eng.suggest("projecti", null).items}")
    println(if (failures == 0) "Teclado: $checks verificações, todas certas." else "Teclado: $failures de $checks verificações falharam.")
    if (failures > 0) System.exit(1)
}
