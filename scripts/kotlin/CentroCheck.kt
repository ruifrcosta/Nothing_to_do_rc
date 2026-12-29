// Verificação na JVM (sem Android) das regras puras do centro próprio do NOTHING: leitura do tema, contraste,
// agrupamento das notificações, ecrã de bloqueio, tabela dos controlos por versão e fabricante, gesto, zona de
// toque e glifos de pontos. Corre com scripts/kotlin/check-centro.sh.
import expo.modules.ponto.centro.Agrupar
import expo.modules.ponto.centro.Aparelho
import expo.modules.ponto.centro.Bloqueio
import expo.modules.ponto.centro.Capacidades
import expo.modules.ponto.centro.CentroTema
import expo.modules.ponto.centro.Contraste
import expo.modules.ponto.centro.Gesto
import expo.modules.ponto.centro.Glifos
import expo.modules.ponto.centro.ItemCentro
import expo.modules.ponto.centro.Modo
import expo.modules.ponto.centro.Mostrar
import expo.modules.ponto.centro.Seccao
import kotlin.system.exitProcess

private var failures = 0
private var passed = 0

private fun check(name: String, ok: Boolean, detail: String = "") {
    if (ok) passed++ else { failures++; println("FALHOU: $name $detail") }
}

fun main() {
    // ---------- tema
    check("cor #RRGGBB", CentroTema.cor("#E5322D", 0) == 0xFFE5322D.toInt())
    check("cor #AARRGGBB", CentroTema.cor("#80112233", 0) == 0x80112233.toInt())
    check("cor #RGB", CentroTema.cor("#fff", 0) == 0xFFFFFFFF.toInt())
    check("cor inválida fica com o valor por defeito", CentroTema.cor("vermelho", 7) == 7 && CentroTema.cor("#12345", 7) == 7 && CentroTema.cor(null, 7) == 7 && CentroTema.cor("#GG0000", 7) == 7)

    val origem = CentroTema.deMapa(null)
    check("sem pacote usa a origem", origem == CentroTema.ORIGEM)
    val claro = CentroTema.deMapa(mapOf("modo" to "light"))
    check("modo claro sem cores usa a base clara", !claro.escuro && Contraste.luminancia(claro.fundo) > 0.8)
    val t = CentroTema.deMapa(mapOf(
        "modo" to "dark", "fundo" to "#101418", "cartao" to "#1A1F24", "tinta" to "#EEF2F5", "destaque" to "#2F6BEA",
        "raioS" to 4, "raioM" to 6.0, "raioL" to 999, "traco" to -2, "densidade" to "1.2", "fonte" to "mono",
        "titulosPontos" to false, "pontos" to true, "superficie" to "vidro", "movimento" to "nenhum", "nome" to "  Azul profundo  ",
        "pilula" to false,
    ))
    check("cores lidas", t.fundo == 0xFF101418.toInt() && t.destaque == 0xFF2F6BEA.toInt())
    check("raios limitados", t.raioS == 4f && t.raioM == 6f && t.raioL == 48f, "${t.raioL}")
    check("traço limitado a zero", t.traco == 0f)
    check("densidade em texto", t.densidade == 1.2f)
    check("enumerações", t.fonte == "mono" && t.superficie == "vidro" && t.movimento == "nenhum" && !t.titulosPontos && t.pontos && !t.pilula)
    check("nome aparado", t.nome == "Azul profundo")
    check("vidro deixa ver atrás", t.opacidadeFundo < 255 && origem.opacidadeFundo > t.opacidadeFundo)
    check("sem animações dá duração zero", t.duracao == 0L && origem.duracao > 0L)
    val mau = CentroTema.deMapa(mapOf("fonte" to "comic", "superficie" to "x", "movimento" to 3, "densidade" to Double.NaN))
    check("valores desconhecidos ficam com a origem", mau.fonte == "sistema" && mau.superficie == "cartao" && mau.movimento == "completo" && mau.densidade == 1f)

    // ---------- contraste
    val ilegivel = CentroTema.deMapa(mapOf("modo" to "dark", "fundo" to "#000000", "cartao" to "#111111", "tinta" to "#151515", "apagado" to "#202020"))
    check("tinta corrigida para ler", Contraste.razao(ilegivel.tinta, ilegivel.fundo) >= 7.0 && Contraste.razao(ilegivel.tinta, ilegivel.cartao) >= 7.0)
    check("apagado corrigido", Contraste.razao(ilegivel.apagado, ilegivel.cartao) >= 4.5)
    val claroMau = CentroTema.deMapa(mapOf("modo" to "light", "fundo" to "#FFFFFF", "cartao" to "#F4F4F4", "tinta" to "#EEEEEE"))
    check("tinta corrigida no claro (escurece)", Contraste.razao(claroMau.tinta, claroMau.fundo) >= 7.0 && Contraste.luminancia(claroMau.tinta) < 0.2)
    val amarelo = CentroTema.deMapa(mapOf("destaque" to "#FFE14D", "sobreDestaque" to "#FFFFFF"))
    check("texto sobre o destaque legível", Contraste.razao(amarelo.sobreDestaque, amarelo.destaque) >= 4.5)
    check("razão preto e branco é 21", Math.abs(Contraste.razao(0xFF000000.toInt(), 0xFFFFFFFF.toInt()) - 21.0) < 0.01)
    check("garantir não mexe numa cor que já cumpre", Contraste.garantir(0xFFFFFFFF.toInt(), intArrayOf(0xFF000000.toInt()), 7.0) == 0xFFFFFFFF.toInt())

    // ---------- agrupamento
    val itens = listOf(
        ItemCentro("1", "com.whatsapp", "WhatsApp", "Ana", "Olá", 1000, conversaTitulo = "Ana", conversa = true),
        ItemCentro("2", "com.whatsapp", "WhatsApp", "Ana", "Estás aí?", 3000, conversaTitulo = "Ana", conversa = true),
        ItemCentro("3", "com.whatsapp", "WhatsApp", "Família", "Jantar às 8", 2000, conversaTitulo = "Família", conversa = true),
        ItemCentro("4", "com.google.android.gm", "Gmail", "Factura", "Em anexo", 2500, grupoApp = "g1"),
        ItemCentro("5", "com.google.android.gm", "Gmail", "", "2 mensagens", 2600, resumo = true, grupoApp = "g1"),
        ItemCentro("6", "com.android.vending", "Play", "Actualizações", "3 apps", 4000, silenciosa = true),
        ItemCentro("7", "com.spotify.music", "Spotify", "Música", "", 5000, media = true),
        ItemCentro("8", "com.nothing.ponto", "NOTHING", "Leitor", "", 6000),
        ItemCentro("9", "com.waze", "Waze", "A caminho", "5 min", 100, continua = true, limpavel = false),
        ItemCentro("10", "com.slack", "Slack", "", "resumo sozinho", 50, resumo = true, grupoApp = "s1"),
    )
    val grupos = Agrupar.agrupar(itens, "com.nothing.ponto")
    val ids = grupos.map { it.id }
    check("conversas primeiro, uma por conversa", grupos[0].seccao == Seccao.CONVERSAS && grupos[1].seccao == Seccao.CONVERSAS && grupos[0].conversa == "Ana", ids.toString())
    check("conversa mais recente primeiro dentro e entre grupos", grupos[0].itens.map { it.chave } == listOf("2", "1") && grupos[1].conversa == "Família")
    check("em curso sobe dentro dos avisos", grupos[2].pacote == "com.waze" && !grupos[2].limpavel, ids.toString())
    check("resumo com filhos sai", grupos.flatMap { it.itens }.none { it.chave == "5" })
    check("resumo sozinho fica", grupos.flatMap { it.itens }.any { it.chave == "10" })
    check("música e o próprio NOTHING ficam de fora", grupos.flatMap { it.itens }.none { it.chave == "7" || it.chave == "8" })
    check("silenciosas no fim", grupos.last().seccao == Seccao.SILENCIOSAS && grupos.last().pacote == "com.android.vending")
    check("silenciosa de conversa vai para silenciosas", Agrupar.agrupar(listOf(ItemCentro("x", "a", "A", "t", "", 1, conversa = true, silenciosa = true)), "z").single().seccao == Seccao.SILENCIOSAS)
    check("lista vazia", Agrupar.agrupar(emptyList(), "z").isEmpty())
    check("tempo passado", Agrupar.haQuanto(100_000, 90_000) == "agora" && Agrupar.haQuanto(10 * 60_000, 0) == "10 min" && Agrupar.haQuanto(3 * 3_600_000L, 0) == "3 h" && Agrupar.haQuanto(0, 5000) == "agora")

    // ---------- bloqueio
    check("desbloqueado mostra tudo", Bloqueio.mostrar(Bloqueio.SECRETA, Bloqueio.SEM_ALTERACAO, false, true, false) == Mostrar.TUDO)
    check("bloqueio sem PIN mostra tudo", Bloqueio.mostrar(Bloqueio.PRIVADA, Bloqueio.SEM_ALTERACAO, true, false, false) == Mostrar.TUDO)
    check("privada no bloqueio seguro só mostra a app", Bloqueio.mostrar(Bloqueio.PRIVADA, Bloqueio.SEM_ALTERACAO, true, true, false) == Mostrar.SO_APP)
    check("privada com conteúdo permitido", Bloqueio.mostrar(Bloqueio.PRIVADA, Bloqueio.SEM_ALTERACAO, true, true, true) == Mostrar.TUDO)
    check("secreta nunca aparece", Bloqueio.mostrar(Bloqueio.SECRETA, Bloqueio.SEM_ALTERACAO, true, true, true) == Mostrar.NADA)
    check("pública aparece", Bloqueio.mostrar(Bloqueio.PUBLICA, Bloqueio.SEM_ALTERACAO, true, true, false) == Mostrar.TUDO)
    check("escolha da pessoa no Android ganha", Bloqueio.mostrar(Bloqueio.PUBLICA, Bloqueio.SECRETA, true, true, true) == Mostrar.NADA)
    check("acções só depois de desbloquear", !Bloqueio.accoesPermitidas(true, true) && Bloqueio.accoesPermitidas(true, false) && Bloqueio.accoesPermitidas(false, true))

    // ---------- capacidades
    val s24 = Aparelho(sdk = 36, fabricante = "samsung", temFlash = true, temNfc = true, dndAutorizado = true, escreverDefinicoes = false)
    val p40 = Aparelho(sdk = 29, fabricante = "HUAWEI", temFlash = true, temNfc = true, dndAutorizado = false, escreverDefinicoes = true)
    fun modo(a: Aparelho, id: String) = Capacidades.capacidade(id, a).modo
    check("S24: Wi-Fi pelo painel", modo(s24, "wifi") == Modo.PAINEL)
    check("P40: Wi-Fi nas definições (sem painéis)", modo(p40, "wifi") == Modo.DEFINICOES)
    check("Android 9: Wi-Fi directo", modo(Aparelho(28, "google"), "wifi") == Modo.DIRECTO)
    check("S24: Bluetooth pede ao Android", modo(s24, "bluetooth") == Modo.PEDIDO)
    check("P40: Bluetooth directo", modo(p40, "bluetooth") == Modo.DIRECTO)
    check("dados nunca directos", modo(s24, "dados") == Modo.PAINEL && modo(p40, "dados") == Modo.DEFINICOES)
    check("avião, localização e ponto de acesso nas definições", listOf("aviao", "localizacao", "hotspot").all { modo(s24, it) == Modo.DEFINICOES && modo(p40, it) == Modo.DEFINICOES })
    check("não incomodar conforme autorização", modo(s24, "nao_incomodar") == Modo.DIRECTO && modo(p40, "nao_incomodar") == Modo.AUTORIZAR)
    check("rotação e brilho conforme autorização", modo(s24, "rotacao") == Modo.AUTORIZAR && modo(p40, "brilho") == Modo.DIRECTO)
    check("lanterna sem flash", modo(Aparelho(34, "x", temFlash = false), "lanterna") == Modo.INDISPONIVEL)
    check("NFC", modo(Aparelho(34, "x", temNfc = false), "nfc") == Modo.INDISPONIVEL && modo(s24, "nfc") == Modo.PAINEL && modo(p40, "nfc") == Modo.DEFINICOES)
    check("volume directo", modo(p40, "volume") == Modo.DIRECTO)
    val tabela = Capacidades.tabela(s24)
    check("tabela tem todos os controlos com nome", tabela.size == Capacidades.ORDEM.size + 2 && tabela.all { it.nome.isNotBlank() && it.nome != it.id })
    check("cada modo tem texto", Modo.values().all { it.texto.isNotBlank() })
    check("honor conta como Huawei", Aparelho(29, "HONOR").huawei)

    // ---------- gesto e zona
    check("progresso limitado", Gesto.progresso(-10f, 100f) == 0f && Gesto.progresso(50f, 100f) == 0.5f && Gesto.progresso(500f, 100f) == 1f && Gesto.progresso(5f, 0f) == 0f)
    check("abre com 35 %", Gesto.abrirAoLargar(0.4f, 0f, 1000f) && !Gesto.abrirAoLargar(0.2f, 0f, 1000f))
    check("velocidade decide", Gesto.abrirAoLargar(0.1f, 2000f, 1000f) && !Gesto.abrirAoLargar(0.9f, -2000f, 1000f))
    check("zona toda", Gesto.zona(1080, "toda") == Pair(0, 1080))
    check("zona esquerda", Gesto.zona(1080, "esquerda") == Pair(0, 540))
    check("zona direita", Gesto.zona(1081, "direita") == Pair(541, 540))
    check("altura da zona limitada", Gesto.alturaZona(0, 3f) == 60 && Gesto.alturaZona(400, 3f) == 144 && Gesto.alturaZona(90, 3f) == 90)

    // ---------- glifos
    check("glifos 7 por 7", Glifos.MAPA.values.all { g -> g.size == 7 && g.all { it.length == 7 && it.all { c -> c == '#' || c == '.' } } })
    check("cada controlo tem glifo", (Capacidades.ORDEM + listOf("brilho", "volume")).all { Glifos.MAPA.containsKey(it) })
    check("pontos do glifo", Glifos.pontos("wifi").isNotEmpty() && Glifos.pontos("nada").isEmpty())

    println("Centro próprio: $passed verificações passaram, $failures falharam.")
    if (failures > 0) exitProcess(1)
}
