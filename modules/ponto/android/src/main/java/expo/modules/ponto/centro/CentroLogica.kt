package expo.modules.ponto.centro

/*
 * Centro próprio do NOTHING: regras puras, sem Android, para poderem ser verificadas fora do telefone
 * (scripts/kotlin/check-centro.sh). Tema do centro, agrupamento das notificações, o que se mostra no ecrã
 * de bloqueio, tabela do que cada controlo pode fazer por versão do Android e fabricante, e contas do gesto.
 */

// ------------------------------------------------------------------------------------------------ tema

/** Cores (ARGB) e formas do centro, vindas do tema activo do NOTHING (packages/services/centro/tema.ts). */
data class CentroTema(
    val escuro: Boolean,
    val fundo: Int,
    val cartao: Int,
    val tinta: Int,
    val suave: Int,
    val apagado: Int,
    val linha: Int,
    val destaque: Int,
    val sobreDestaque: Int,
    val perigo: Int,
    /** Cantos em dp: caixas pequenas, campos, cartões. */
    val raioS: Float,
    val raioM: Float,
    val raioL: Float,
    /** Botões em forma de pílula (false nos temas de cantos rectos). */
    val pilula: Boolean,
    /** Espessura das linhas em dp (0: a mais fina do ecrã). */
    val traco: Float,
    /** Factor dos espaços (0,82 a 1,2). */
    val densidade: Float,
    /** sistema, grotesca, outfit, plex, mono ou propria (letra própria do FDAIE, ficheiros Propria-*). */
    val fonte: String,
    /** Títulos e relógio na letra de pontos. */
    val titulosPontos: Boolean,
    /** Ícones e indicadores em matriz de pontos. */
    val pontos: Boolean,
    /** cartao, plano, contorno ou vidro. */
    val superficie: String,
    /** completo, reduzido ou nenhum. */
    val movimento: String,
    val nome: String,
) {
    /** Opacidade do fundo do painel: no vidro deixa ver um pouco a app de trás. */
    val opacidadeFundo: Int get() = if (superficie == "vidro") 222 else 250

    /** Duração das animações em milissegundos (0 sem animações). */
    val duracao: Long get() = when (movimento) { "nenhum" -> 0L; "reduzido" -> 120L; else -> 240L }

    companion object {
        val FONTES = setOf("sistema", "grotesca", "outfit", "plex", "mono", "propria")
        val SUPERFICIES = setOf("cartao", "plano", "contorno", "vidro")
        val MOVIMENTOS = setOf("completo", "reduzido", "nenhum")

        /** Tema de origem do NOTHING (escuro), usado antes de o launcher enviar o tema ou com dados estragados. */
        val ORIGEM = CentroTema(
            escuro = true,
            fundo = cor("#0A0A0A", 0), cartao = cor("#161616", 0), tinta = cor("#F2F2EF", 0), suave = cor("#CFCFCB", 0),
            apagado = cor("#9A9A96", 0), linha = cor("#2A2A2A", 0), destaque = cor("#E5322D", 0), sobreDestaque = cor("#FFFFFF", 0),
            perigo = cor("#FF5A4E", 0), raioS = 10f, raioM = 16f, raioL = 28f, pilula = true, traco = 1f, densidade = 1f,
            fonte = "sistema", titulosPontos = true, pontos = false, superficie = "cartao", movimento = "completo", nome = "NOTHING",
        )

        /** Cor em #RRGGBB, #AARRGGBB ou #RGB. Devolve `def` se não for uma cor válida. */
        fun cor(v: Any?, def: Int): Int {
            val s = (v as? String)?.trim() ?: return def
            if (!s.startsWith("#")) return def
            val h = s.substring(1)
            if (h.isEmpty() || !h.all { it.isDigit() || it.lowercaseChar() in 'a'..'f' }) return def
            return when (h.length) {
                3 -> {
                    val r = h[0].digitToInt(16); val g = h[1].digitToInt(16); val b = h[2].digitToInt(16)
                    (0xFF shl 24) or ((r * 17) shl 16) or ((g * 17) shl 8) or (b * 17)
                }
                6 -> (0xFF shl 24) or h.toLong(16).toInt()
                8 -> h.toLong(16).toInt()
                else -> def
            }
        }

        private fun num(v: Any?, def: Float, min: Float, max: Float): Float {
            val f = when (v) {
                is Number -> v.toFloat()
                is String -> v.toFloatOrNull()
                else -> null
            } ?: return def
            if (f.isNaN() || f.isInfinite()) return def
            return f.coerceIn(min, max)
        }

        private fun bool(v: Any?, def: Boolean): Boolean = when (v) {
            is Boolean -> v
            is String -> if (v == "true") true else if (v == "false") false else def
            is Number -> v.toInt() != 0
            else -> def
        }

        private fun escolha(v: Any?, opcoes: Set<String>, def: String): String = (v as? String)?.takeIf { it in opcoes } ?: def

        /**
         * Lê o pacote enviado pelo JavaScript (setTheme). Campos em falta ou inválidos ficam com o valor de origem.
         * A tinta, o texto suave e o apagado são corrigidos para ficarem legíveis sobre o fundo e o cartão.
         */
        fun deMapa(m: Map<String, Any?>?): CentroTema {
            if (m == null) return ORIGEM
            val escuro = (m["modo"] as? String)?.let { it == "dark" } ?: ORIGEM.escuro
            val base = if (escuro) ORIGEM else ORIGEM.copy(
                escuro = false, fundo = cor("#F2F2EF", 0), cartao = cor("#FFFFFF", 0), tinta = cor("#111111", 0),
                suave = cor("#333333", 0), apagado = cor("#5E5E5A", 0), linha = cor("#D9D9D4", 0), perigo = cor("#C4141B", 0),
            )
            val fundo = cor(m["fundo"], base.fundo)
            val cartao = cor(m["cartao"], base.cartao)
            val fundos = intArrayOf(fundo, cartao)
            val destaque = cor(m["destaque"], base.destaque)
            return CentroTema(
                escuro = escuro,
                fundo = fundo,
                cartao = cartao,
                tinta = Contraste.garantir(cor(m["tinta"], base.tinta), fundos, 7.0),
                suave = Contraste.garantir(cor(m["suave"], base.suave), fundos, 4.5),
                apagado = Contraste.garantir(cor(m["apagado"], base.apagado), fundos, 4.5),
                linha = cor(m["linha"], base.linha),
                destaque = destaque,
                sobreDestaque = Contraste.garantir(cor(m["sobreDestaque"], base.sobreDestaque), intArrayOf(destaque), 4.5),
                perigo = cor(m["perigo"], base.perigo),
                raioS = num(m["raioS"], base.raioS, 0f, 40f),
                raioM = num(m["raioM"], base.raioM, 0f, 40f),
                raioL = num(m["raioL"], base.raioL, 0f, 48f),
                pilula = bool(m["pilula"], base.pilula),
                traco = num(m["traco"], base.traco, 0f, 3f),
                densidade = num(m["densidade"], base.densidade, 0.75f, 1.3f),
                fonte = escolha(m["fonte"], FONTES, base.fonte),
                titulosPontos = bool(m["titulosPontos"], base.titulosPontos),
                pontos = bool(m["pontos"], base.pontos),
                superficie = escolha(m["superficie"], SUPERFICIES, base.superficie),
                movimento = escolha(m["movimento"], MOVIMENTOS, base.movimento),
                nome = ((m["nome"] as? String)?.trim()?.take(40)).takeUnless { it.isNullOrEmpty() } ?: base.nome,
            )
        }
    }
}

/** Contraste entre cores (fórmula do WCAG), para o centro continuar legível com qualquer tema. */
object Contraste {
    private fun canal(c: Int): Double {
        val v = c / 255.0
        return if (v <= 0.03928) v / 12.92 else Math.pow((v + 0.055) / 1.055, 2.4)
    }

    fun luminancia(argb: Int): Double =
        0.2126 * canal((argb shr 16) and 0xFF) + 0.7152 * canal((argb shr 8) and 0xFF) + 0.0722 * canal(argb and 0xFF)

    fun razao(a: Int, b: Int): Double {
        val la = luminancia(a); val lb = luminancia(b)
        return (maxOf(la, lb) + 0.05) / (minOf(la, lb) + 0.05)
    }

    /** Mistura a com b: t = 0 dá a, t = 1 dá b. Alfa opaco. */
    fun misturar(a: Int, b: Int, t: Float): Int {
        val k = t.coerceIn(0f, 1f)
        fun ch(s: Int) = ((((a shr s) and 0xFF) * (1 - k)) + (((b shr s) and 0xFF) * k)).toInt().coerceIn(0, 255)
        return (0xFF shl 24) or (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
    }

    /**
     * Devolve a cor tal como está se cumprir o contraste mínimo com todos os fundos; senão aproxima-a do branco
     * ou do preto (o que der mais contraste) até cumprir.
     */
    fun garantir(cor: Int, fundos: IntArray, minimo: Double): Int {
        fun ok(c: Int) = fundos.all { razao(c, it) >= minimo }
        if (ok(cor)) return cor or (0xFF shl 24)
        val claro = fundos.map { luminancia(it) }.average() < 0.4
        val alvo = if (claro) 0xFFFFFFFF.toInt() else 0xFF000000.toInt()
        var t = 0.05f
        while (t <= 1f) {
            val c = misturar(cor, alvo, t)
            if (ok(c)) return c
            t += 0.05f
        }
        return alvo
    }
}

// ------------------------------------------------------------------------------------------------ notificações

/** Uma notificação já lida do Android, só com o que o agrupamento precisa. */
data class ItemCentro(
    val chave: String,
    val pacote: String,
    val app: String,
    val titulo: String,
    val texto: String,
    val tempo: Long,
    /** Título da conversa (MessagingStyle) ou vazio. */
    val conversaTitulo: String = "",
    val conversa: Boolean = false,
    val silenciosa: Boolean = false,
    val continua: Boolean = false,
    val limpavel: Boolean = true,
    val media: Boolean = false,
    /** Resumo de um grupo da app (FLAG_GROUP_SUMMARY). */
    val resumo: Boolean = false,
    val grupoApp: String = "",
)

enum class Seccao(val titulo: String) { CONVERSAS("Conversas"), ALERTAS("Notificações"), SILENCIOSAS("Silenciosas") }

data class GrupoCentro(
    val id: String,
    val seccao: Seccao,
    val pacote: String,
    val app: String,
    /** Título da conversa, nas conversas; null nos grupos por app. */
    val conversa: String?,
    val itens: List<ItemCentro>,
) {
    val tempo: Long get() = itens.maxOfOrNull { it.tempo } ?: 0L
    val limpavel: Boolean get() = itens.any { it.limpavel }
    val continua: Boolean get() = itens.any { it.continua }
}

object Agrupar {
    /**
     * Agrupa como o painel do Android: primeiro as conversas (uma por conversa), depois as notificações que
     * avisam, por app, e no fim as silenciosas, por app. Ficam de fora as do próprio NOTHING, as de música
     * (têm o cartão próprio) e os resumos de grupo que já têm notificações visíveis. Dentro de cada grupo,
     * a mais recente primeiro; os grupos com algo em curso (chamada, navegação) sobem dentro da secção.
     */
    fun agrupar(itens: List<ItemCentro>, proprio: String): List<GrupoCentro> {
        val visiveis = itens.filter { it.pacote != proprio && !it.media }
        val comFilhos = visiveis.filter { !it.resumo }.map { it.pacote + "\u0000" + it.grupoApp }.toHashSet()
        val uteis = visiveis.filter { !it.resumo || (it.pacote + "\u0000" + it.grupoApp) !in comFilhos }
        val mapa = LinkedHashMap<String, MutableList<ItemCentro>>()
        val seccoes = HashMap<String, Seccao>()
        val conversas = HashMap<String, String>()
        for (i in uteis) {
            val seccao = when {
                i.conversa && !i.silenciosa -> Seccao.CONVERSAS
                i.silenciosa -> Seccao.SILENCIOSAS
                else -> Seccao.ALERTAS
            }
            val nomeConversa = i.conversaTitulo.ifBlank { i.titulo }
            val id = when (seccao) {
                Seccao.CONVERSAS -> "c:${i.pacote}:${nomeConversa.lowercase()}"
                Seccao.SILENCIOSAS -> "s:${i.pacote}"
                Seccao.ALERTAS -> "a:${i.pacote}"
            }
            mapa.getOrPut(id) { mutableListOf() }.add(i)
            seccoes[id] = seccao
            if (seccao == Seccao.CONVERSAS) conversas[id] = nomeConversa
        }
        return mapa.map { (id, lista) ->
            val ord = lista.sortedByDescending { it.tempo }
            GrupoCentro(id, seccoes[id]!!, ord.first().pacote, ord.first().app, conversas[id], ord)
        }.sortedWith(compareBy<GrupoCentro> { it.seccao.ordinal }.thenBy { if (it.continua) 0 else 1 }.thenByDescending { it.tempo })
    }

    /** Texto curto do tempo passado, para o cabeçalho de cada grupo. */
    fun haQuanto(agora: Long, tempo: Long): String {
        val s = ((agora - tempo) / 1000L).coerceAtLeast(0L)
        return when {
            s < 60 -> "agora"
            s < 3600 -> "${s / 60} min"
            s < 86400 -> "${s / 3600} h"
            else -> "${s / 86400} d"
        }
    }
}

// ------------------------------------------------------------------------------------------------ ecrã de bloqueio

enum class Mostrar { TUDO, SO_APP, NADA }

object Bloqueio {
    /** Valores de Notification.visibility e de Ranking.getLockscreenVisibilityOverride (sem Android). */
    const val PUBLICA = 1
    const val PRIVADA = 0
    const val SECRETA = -1
    const val SEM_ALTERACAO = -1000

    /**
     * O que mostrar de uma notificação. Fora do bloqueio, ou num bloqueio sem PIN, padrão ou impressão digital,
     * mostra tudo. No bloqueio seguro: as secretas não aparecem; as privadas mostram só a app, excepto se a
     * pessoa ligou "Mostrar o conteúdo no bloqueio" no NOTHING; as públicas aparecem inteiras. A escolha da
     * pessoa nas definições do Android para essa app (override) ganha à da própria notificação.
     */
    fun mostrar(visibilidade: Int, override: Int, bloqueado: Boolean, seguro: Boolean, conteudoPermitido: Boolean): Mostrar {
        if (!bloqueado || !seguro) return Mostrar.TUDO
        val v = if (override != SEM_ALTERACAO) override else visibilidade
        return when {
            v <= SECRETA -> Mostrar.NADA
            v >= PUBLICA -> Mostrar.TUDO
            conteudoPermitido -> Mostrar.TUDO
            else -> Mostrar.SO_APP
        }
    }

    /** No bloqueio seguro, as acções e as respostas ficam para depois de desbloquear. */
    fun accoesPermitidas(bloqueado: Boolean, seguro: Boolean): Boolean = !(bloqueado && seguro)
}

// ------------------------------------------------------------------------------------------------ controlos

/**
 * O que um controlo faz quando a pessoa lhe toca:
 * DIRECTO liga e desliga no próprio centro; PEDIDO o Android mostra uma janela a pedir confirmação;
 * PAINEL abre o painel do Android (Settings.Panel) por cima da app; DEFINICOES abre a página das definições;
 * AUTORIZAR falta dar uma autorização ao NOTHING (abre o ecrã dela); INDISPONIVEL o telefone não o tem.
 */
enum class Modo(val texto: String) {
    DIRECTO("Liga e desliga aqui"),
    PEDIDO("O Android pede confirmação"),
    PAINEL("Abre o painel do Android"),
    DEFINICOES("Abre as definições do Android"),
    AUTORIZAR("Precisa de autorização"),
    INDISPONIVEL("Não existe neste telefone"),
}

data class Capacidade(val id: String, val nome: String, val modo: Modo, val nota: String = "")

/** O que se sabe do telefone para decidir cada controlo. */
data class Aparelho(
    val sdk: Int,
    val fabricante: String,
    val temFlash: Boolean = true,
    val temNfc: Boolean = false,
    val dndAutorizado: Boolean = false,
    val escreverDefinicoes: Boolean = false,
) {
    val huawei: Boolean get() = fabricante.equals("huawei", true) || fabricante.equals("honor", true)
    val samsung: Boolean get() = fabricante.equals("samsung", true)
    /** Os painéis do Android 10 (Settings.Panel) existem no Android de origem e na One UI; a EMUI não os tem. */
    val temPaineis: Boolean get() = sdk >= 29 && !huawei
}

object Capacidades {
    val ORDEM = listOf("wifi", "dados", "bluetooth", "lanterna", "nao_incomodar", "rotacao", "localizacao", "aviao", "hotspot", "nfc")

    val NOMES = mapOf(
        "wifi" to "Wi-Fi", "dados" to "Dados móveis", "bluetooth" to "Bluetooth", "lanterna" to "Lanterna",
        "nao_incomodar" to "Não incomodar", "rotacao" to "Rodar ecrã", "localizacao" to "Localização",
        "aviao" to "Modo de avião", "hotspot" to "Ponto de acesso", "nfc" to "NFC", "brilho" to "Brilho", "volume" to "Volume",
    )

    /**
     * Tabela de capacidades. Regras do Android para apps comuns (o NOTHING é compilado para o Android 15 ou seguinte):
     * - Wi-Fi: desde o Android 10 uma app não o liga nem desliga; usa o painel do Wi-Fi;
     * - Bluetooth: até ao Android 12 a app liga e desliga; desde o 13 só pode pedir para ligar (janela do sistema);
     * - dados móveis, modo de avião, ponto de acesso e localização são reservados ao sistema;
     * - lanterna, Não incomodar (com autorização), rotação e brilho (com "Modificar definições do sistema") são directos.
     */
    fun tabela(a: Aparelho): List<Capacidade> = ORDEM.map { capacidade(it, a) } + listOf(capacidade("brilho", a), capacidade("volume", a))

    fun capacidade(id: String, a: Aparelho): Capacidade {
        val nome = NOMES[id] ?: id
        return when (id) {
            "wifi" -> when {
                a.sdk < 29 -> Capacidade(id, nome, Modo.DIRECTO)
                a.temPaineis -> Capacidade(id, nome, Modo.PAINEL, "Desde o Android 10 só o painel do sistema liga o Wi-Fi.")
                else -> Capacidade(id, nome, Modo.DEFINICOES, "A EMUI não tem o painel do Wi-Fi do Android.")
            }
            "dados" -> if (a.temPaineis) Capacidade(id, nome, Modo.PAINEL, "Os dados móveis são reservados ao sistema.")
                else Capacidade(id, nome, Modo.DEFINICOES, "Os dados móveis são reservados ao sistema.")
            "bluetooth" -> if (a.sdk < 33) Capacidade(id, nome, Modo.DIRECTO)
                else Capacidade(id, nome, Modo.PEDIDO, "Para ligar, o Android pergunta. Para desligar, abre as definições.")
            "lanterna" -> if (a.temFlash) Capacidade(id, nome, Modo.DIRECTO) else Capacidade(id, nome, Modo.INDISPONIVEL)
            "nao_incomodar" -> if (a.dndAutorizado) Capacidade(id, nome, Modo.DIRECTO)
                else Capacidade(id, nome, Modo.AUTORIZAR, "Falta autorizar o acesso ao Não incomodar.")
            "rotacao", "brilho" -> if (a.escreverDefinicoes) Capacidade(id, nome, Modo.DIRECTO)
                else Capacidade(id, nome, Modo.AUTORIZAR, "Falta autorizar Modificar definições do sistema.")
            "localizacao" -> Capacidade(id, nome, Modo.DEFINICOES, "Só o sistema liga e desliga a localização.")
            "aviao" -> Capacidade(id, nome, Modo.DEFINICOES, "Só o sistema muda o modo de avião.")
            "hotspot" -> Capacidade(id, nome, Modo.DEFINICOES, "Só o sistema liga o ponto de acesso.")
            "nfc" -> when {
                !a.temNfc -> Capacidade(id, nome, Modo.INDISPONIVEL)
                a.temPaineis -> Capacidade(id, nome, Modo.PAINEL)
                else -> Capacidade(id, nome, Modo.DEFINICOES)
            }
            "volume" -> Capacidade(id, nome, Modo.DIRECTO)
            else -> Capacidade(id, nome, Modo.INDISPONIVEL)
        }
    }
}

// ------------------------------------------------------------------------------------------------ gesto e zona de toque

object Gesto {
    /** Progresso da abertura (0 a 1) a partir do deslocamento do dedo e da altura do painel. */
    fun progresso(dy: Float, altura: Float): Float = if (altura <= 0f) 0f else (dy / altura).coerceIn(0f, 1f)

    /**
     * Ao largar: abre se passou de 35 % ou se o dedo ia depressa para baixo; fecha se ia depressa para cima.
     * velocidade em píxeis por segundo (positivo para baixo); rapido é o limiar em píxeis por segundo.
     */
    fun abrirAoLargar(progresso: Float, velocidade: Float, rapido: Float): Boolean = when {
        velocidade > rapido -> true
        velocidade < -rapido -> false
        else -> progresso >= 0.35f
    }

    /** Zona de toque no topo: toda a largura, a metade esquerda ou a direita. Devolve (x, largura). */
    fun zona(larguraEcra: Int, escolha: String): Pair<Int, Int> = when (escolha) {
        "esquerda" -> Pair(0, larguraEcra / 2)
        "direita" -> Pair(larguraEcra - larguraEcra / 2, larguraEcra / 2)
        else -> Pair(0, larguraEcra)
    }

    /** Altura da zona de toque: a da barra de estado, nunca menos de 20 dp nem mais de 48 dp. */
    fun alturaZona(barraEstado: Int, densidade: Float): Int {
        val min = (20f * densidade).toInt()
        val max = (48f * densidade).toInt()
        return barraEstado.coerceIn(min, max)
    }
}

// ------------------------------------------------------------------------------------------------ pontos

/** Ícones dos controlos desenhados em matriz de 7 por 7 pontos ('#' aceso). */
object Glifos {
    val MAPA: Map<String, List<String>> = mapOf(
        "wifi" to listOf(".#####.", "#.....#", "..###..", ".#...#.", "...#...", "..#.#..", "...#..."),
        "dados" to listOf("..#..#.", ".###.#.", "#.#..#.", "..#..#.", "..#.#.#", "..#..#.", "..#..#."),
        "bluetooth" to listOf("...#...", "...##..", ".#.#.#.", "..###..", ".#.#.#.", "...##..", "...#..."),
        "lanterna" to listOf("#######", "#######", ".#####.", "..###..", "..#.#..", "..###..", "..###.."),
        "nao_incomodar" to listOf("..###..", ".#...#.", "#.....#", "#.###.#", "#.....#", ".#...#.", "..###.."),
        "rotacao" to listOf("..###..", ".#...#.", "#.....#", "#.....#", "#...#.#", ".#..##.", "..####."),
        "localizacao" to listOf("..###..", ".#...#.", ".#.#.#.", ".#...#.", "..#.#..", "..#.#..", "...#..."),
        "aviao" to listOf("...#...", "...#...", "..###..", "#######", "...#...", "..###..", ".#.#.#."),
        "hotspot" to listOf("#.....#", ".#...#.", "#..#..#", "#.###.#", "#..#..#", ".#.#.#.", "...#..."),
        "nfc" to listOf("#.....#", "##....#", "#.#...#", "#..#..#", "#...#.#", "#....##", "#.....#"),
        "brilho" to listOf("#..#..#", ".#...#.", "..###..", "#.###.#", "..###..", ".#...#.", "#..#..#"),
        "volume" to listOf("...#...", "..##.#.", "####..#", "####..#", "####..#", "..##.#.", "...#..."),
        "definicoes" to listOf("..#.#..", ".#####.", "##...##", ".#...#.", "##...##", ".#####.", "..#.#.."),
        "painel" to listOf("#######", "#.....#", "#######", "#.....#", "#.....#", "#.....#", "#######"),
    )

    /** Pontos acesos de um glifo, como pares (coluna, linha). Vazio se o nome não existir. */
    fun pontos(nome: String): List<Pair<Int, Int>> {
        val g = MAPA[nome] ?: return emptyList()
        val out = ArrayList<Pair<Int, Int>>()
        g.forEachIndexed { y, linha -> linha.forEachIndexed { x, c -> if (c == '#') out.add(Pair(x, y)) } }
        return out
    }
}
