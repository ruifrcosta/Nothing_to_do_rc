package expo.modules.ponto.keyboard

/**
 * Tabelas pequenas escritas para o NOTHING: abreviaturas de mensagens (sugere a forma inteira, sem corrigir
 * sozinho), formas com hífen e apóstrofo (contracções), emojis sugeridos para algumas palavras.
 */
object Phrases {

    /** Abreviaturas comuns em mensagens: a faixa sugere a forma inteira, mas a abreviatura nunca é corrigida sozinha. */
    val ABBREVIATIONS_PT: Map<String, String> = mapOf(
        "vc" to "você", "vcs" to "vocês", "tb" to "também", "tbm" to "também", "pq" to "porque", "obg" to "obrigado",
        "obgd" to "obrigado", "obgda" to "obrigada", "pf" to "por favor", "pfv" to "por favor", "sff" to "se faz favor",
        "hj" to "hoje", "msg" to "mensagem", "td" to "tudo", "tds" to "todos", "bj" to "beijo", "bjs" to "beijos",
        "qd" to "quando", "qdo" to "quando", "dps" to "depois", "fds" to "fim-de-semana", "cmg" to "comigo",
        "ctg" to "contigo", "ngm" to "ninguém", "mt" to "muito", "mto" to "muito", "mts" to "muitos", "q" to "que",
        "blz" to "beleza", "vdd" to "verdade", "agr" to "agora", "nd" to "nada", "sdds" to "saudades", "bd" to "bom dia",
        "bt" to "boa tarde", "bn" to "boa noite", "abs" to "abraços", "tlm" to "telemóvel", "tlf" to "telefone",
        "qq" to "qualquer", "qlq" to "qualquer", "dsc" to "desculpa", "pls" to "por favor", "amn" to "amanhã",
        "ont" to "ontem", "aki" to "aqui", "tmb" to "também", "cnt" to "contacto", "info" to "informação",
    )

    /** Abreviaturas em inglês. */
    val ABBREVIATIONS_EN: Map<String, String> = mapOf(
        "u" to "you", "ur" to "your", "pls" to "please", "plz" to "please", "thx" to "thanks", "ty" to "thank you",
        "btw" to "by the way", "idk" to "I don't know", "tmr" to "tomorrow", "msg" to "message",
    )

    /** Formas inglesas com apóstrofo escritas sem ele (contracções). */
    val CONTRACTIONS_EN: Map<String, String> = mapOf(
        "i" to "I", "im" to "I'm", "ive" to "I've", "dont" to "don't", "cant" to "can't", "wont" to "won't", "isnt" to "isn't",
        "arent" to "aren't", "wasnt" to "wasn't", "werent" to "weren't", "didnt" to "didn't", "doesnt" to "doesn't",
        "hasnt" to "hasn't", "havent" to "haven't", "couldnt" to "couldn't", "wouldnt" to "wouldn't", "shouldnt" to "shouldn't",
        "youre" to "you're", "theyre" to "they're", "thats" to "that's", "whats" to "what's", "theres" to "there's",
        "youve" to "you've", "weve" to "we've", "theyve" to "they've", "youll" to "you'll", "theyll" to "they'll",
        "shes" to "she's", "hes" to "he's", "itll" to "it'll", "lets" to "let's", "ill" to "I'll", "id" to "I'd",
    )

    /** Formas portuguesas com hífen que a regra geral não resolve (verbos de uma sílaba com acento). */
    val CONTRACTIONS_PT: Map<String, String> = mapOf(
        "dame" to "dá-me", "dalhe" to "dá-lhe", "dalhes" to "dá-lhes", "deme" to "dê-me",
        "vese" to "vê-se", "lese" to "lê-se", "fazme" to "faz-me", "dizme" to "diz-me", "dizlhe" to "diz-lhe",
        "fimdesemana" to "fim-de-semana", "guardachuva" to "guarda-chuva", "segundafeira" to "segunda-feira",
        "tercafeira" to "terça-feira", "quartafeira" to "quarta-feira", "quintafeira" to "quinta-feira",
        "sextafeira" to "sexta-feira", "bemvindo" to "bem-vindo", "bemvinda" to "bem-vinda", "dagua" to "d'água",
    )

    /** Pronomes que se ligam ao verbo com hífen (diz-me, ligo-te, chama-se). */
    val CLITICS = arrayOf("lhes", "lhe", "nos", "vos", "me", "te", "se")

    /**
     * Forma com hífen para um verbo seguido de pronome escrito junto (ligote fica ligo-te), se o verbo existir
     * entre as palavras mais usadas. 'known' diz se uma palavra existe e é frequente.
     */
    fun clitic(folded: String, known: (String) -> String?): String? {
        CONTRACTIONS_PT[folded]?.let { return if (it == folded) null else it }
        for (c in CLITICS) {
            if (folded.length < c.length + 3 || !folded.endsWith(c)) continue
            val stem = folded.substring(0, folded.length - c.length)
            val verb = known(stem) ?: continue
            return "$verb-$c"
        }
        return null
    }

    /** Emojis sugeridos para algumas palavras (forma sem acentos e em minúsculas). */
    private val EMOJI: Map<String, String> = buildMap {
        fun put(e: String, vararg words: String) { for (w in words) this[w] = e }
        put("\uD83D\uDE4F", "obrigado", "obrigada", "obg", "agradeco", "thanks")
        put("\u2764\uFE0F", "amor", "amo", "adoro", "coracao", "love", "querida", "querido")
        put("\uD83D\uDE0A", "feliz", "contente", "alegre", "happy", "sorriso")
        put("\uD83D\uDE22", "triste", "chorar", "choro", "sad")
        put("\uD83C\uDF89", "parabens", "festa", "celebrar", "conseguimos", "congrats")
        put("\uD83C\uDF82", "aniversario", "bolo", "birthday")
        put("\uD83D\uDE18", "beijo", "beijos", "beijinho", "beijinhos", "bjs", "kiss")
        put("\uD83D\uDE02", "haha", "hahaha", "kkk", "kkkk", "rir", "lol", "piada")
        put("\uD83D\uDC4D", "ok", "combinado", "certo", "fixe", "boa", "perfeito")
        put("\u2615", "cafe", "coffee")
        put("\uD83C\uDF7A", "cerveja", "cervejas", "beer")
        put("\uD83C\uDF7D\uFE0F", "jantar", "almoco", "comida", "comer")
        put("\uD83C\uDF55", "pizza")
        put("\u26BD", "futebol", "bola", "golo", "jogo")
        put("\uD83D\uDE97", "carro", "conduzir")
        put("\uD83C\uDFE0", "casa", "home")
        put("\uD83D\uDCBC", "trabalho", "reuniao", "escritorio", "work")
        put("\uD83D\uDCB0", "dinheiro", "kwanza", "kwanzas", "pagamento", "money")
        put("\u2600\uFE0F", "sol", "dia", "manha", "sun")
        put("\uD83C\uDF27\uFE0F", "chuva", "chover", "rain")
        put("\uD83C\uDFD6\uFE0F", "praia", "ferias", "beach")
        put("\uD83C\uDFB5", "musica", "cancao", "music")
        put("\uD83D\uDCDA", "livro", "livros", "estudar", "escola")
        put("\uD83D\uDCF1", "telemovel", "telefone", "celular", "phone")
        put("\uD83D\uDD25", "fogo", "brutal", "top")
        put("\uD83E\uDD76", "frio")
        put("\uD83E\uDD75", "calor")
        put("\uD83D\uDE34", "sono", "dormir", "cansado", "cansada")
        put("\uD83C\uDF19", "noite", "night")
        put("\uD83C\uDDE6\uD83C\uDDF4", "angola", "luanda", "angolano", "angolana")
        put("\uD83C\uDDF5\uD83C\uDDF9", "portugal", "lisboa", "porto")
        put("\uD83C\uDDE7\uD83C\uDDF7", "brasil")
        put("\uD83E\uDD4B", "judo", "jiujitsu", "tatami")
        put("\uD83D\uDCAA", "treino", "forca", "ginasio", "treinar")
        put("\uD83D\uDC36", "cao", "cachorro", "dog")
        put("\uD83D\uDC31", "gato", "cat")
        put("\uD83C\uDF38", "flor", "flores")
        put("\uD83C\uDF81", "presente", "prenda", "gift")
        put("\uD83C\uDF84", "natal", "christmas")
        put("\uD83D\uDC4B", "ola", "adeus", "tchau", "hello", "hi", "bye")
        put("\uD83E\uDD17", "abraco", "abracos", "hug")
        put("\uD83E\uDD14", "pensar", "duvida", "hmm", "talvez")
        put("\u2708\uFE0F", "aviao", "viagem", "voo", "aeroporto")
        put("\uD83E\uDD7A", "saudades", "saudade")
        put("\uD83D\uDE0D", "lindo", "linda", "maravilhoso", "maravilhosa")
        put("\uD83D\uDE4C", "finalmente", "aleluia")
        put("\uD83D\uDE2E", "uau", "wow")
        put("\u23F0", "atrasado", "atrasada", "hora", "horas")
    }

    /** Emoji para a palavra, ou null. */
    fun emojiFor(word: String?): String? = if (word.isNullOrEmpty()) null else EMOJI[Fold.word(word)]
}
