package expo.modules.ponto.keyboard

/**
 * Pesquisa de emojis por palavras em português (Angola e Portugal), sem rede e sem dados de terceiros: a tabela foi
 * escrita para o NOTHING. Cada linha tem o emoji e as palavras que o descrevem, da mais comum à menos comum; a
 * ordem das linhas é a ordem de preferência quando duas respostas valem o mesmo.
 * Comparação sem acentos (Fold): "coracao" encontra "coração".
 */
object EmojiSearch {
    private val TABELA = """
😀 sorriso feliz alegre contente cara
😂 riso rir lágrimas gargalhada kkk lol hahaha
🤣 rir chão gargalhada rebolar
😊 sorriso corar tímido feliz
😍 apaixonado amor olhos coração lindo
🥰 amor carinho corações apaixonado
😘 beijo beijinho amor
😉 piscar olho piscadela
😎 fixe óculos sol estilo bacano
🤔 pensar dúvida hum pensativo
🙄 revirar olhos aborrecido
😅 nervoso alívio suor riso
😇 anjo inocente auréola
🙂 sorriso leve ok
🙃 ao contrário ironia
😋 delicioso gostoso comida língua
😜 brincadeira língua piscar maluco
🤪 maluco louco doido
🤗 abraço abraçar carinho
🤭 ups tapar boca riso
🤫 silêncio segredo calar
🤐 boca fechada segredo zip
😐 neutro sem expressão
😏 malicioso convencido
😒 desagrado aborrecido
😬 constrangido desconforto dentes
😌 aliviado calmo paz
😔 pensativo triste desanimado
😴 sono dormir cansado zzz
😷 doente máscara gripe
🤒 febre doente termómetro
🤢 enjoo náusea nojo
🤮 vomitar nojo
🥵 calor quente suar
🥶 frio gelado congelado
🤯 cabeça explodir choque incrível
🥳 festa aniversário parabéns celebrar
🤓 nerd estudioso óculos
😕 confuso
😟 preocupado
😮 surpresa boca aberta uau
😲 espanto chocado
😳 envergonhado corado vergonha
🥺 por favor pedir súplica fofo
😢 triste lágrima chorar
😭 chorar choro muito triste
😱 medo susto grito pânico
😩 cansado exausto farto
😤 irritado bufar determinado
😡 zangado raiva furioso
🤬 palavrões insultar raiva
😈 diabo travesso maldoso
💀 caveira morto morrer de rir
💩 cocó porcaria
🤡 palhaço
👻 fantasma
👽 extraterrestre alien
🤖 robô robot máquina
🙈 macaco não ver vergonha
🙉 macaco não ouvir
🙊 macaco não falar
👋 olá adeus acenar tchau
👌 ok perfeito certo
✌️ paz vitória dois
🤞 dedos cruzados sorte esperança
🤟 amo-te amor rock
🤘 rock metal
🤙 liga ligar telefona
👈 esquerda apontar
👉 direita apontar
👆 cima apontar
👇 baixo apontar
👍 gosto bom ok sim like positivo fixe
👎 não gosto mau negativo
✊ punho força
👊 soco punho
👏 palmas aplaudir parabéns bravo
🙌 aleluia celebrar mãos
🤝 acordo aperto mão negócio
🙏 obrigado por favor rezar oração amém gratidão
💪 força músculo forte treino ginásio
🤳 selfie
✍️ escrever
💅 unhas manicure vaidade
👀 olhos ver olhar atenção
🧠 cérebro inteligente pensar
👶 bebé criança
👧 menina
👦 menino
👩 mulher
👨 homem
👵 avó idosa
👴 avô idoso
👪 família pais filhos
👫 casal namorados
💑 casal amor
💏 beijo casal
🤷 não sei encolher ombros
🤦 facepalm vergonha que asneira
🙋 eu levantar mão pergunta
🙇 vénia desculpa
💃 dançar dança festa kizomba
🕺 dançar dança festa semba
🏃 correr corrida pressa
🚶 andar caminhar
🧘 ioga meditar calma
🥋 judo karaté artes marciais faixa
🤸 ginástica
❤️ coração amor vermelho paixão
🧡 coração laranja
💛 coração amarelo amizade
💚 coração verde
💙 coração azul
💜 coração roxo
🖤 coração preto
🤍 coração branco
💔 coração partido desgosto
💕 corações amor
💖 coração brilho
💗 coração crescer
💘 coração flecha cupido
💯 cem perfeito pontos
💥 explosão boom
💫 tonto estrelas
💦 gotas suor água
💨 vento rápido
💬 mensagem conversa balão
💭 pensamento
💤 dormir sono zzz
✨ brilho mágico estrelas novo
⭐ estrela favorito
🌟 estrela brilhante
🔥 fogo quente top espectacular
✅ certo feito confirmado sim
❌ errado não cancelar
❓ pergunta dúvida
❗ atenção importante exclamação
⚠️ aviso cuidado perigo
🚫 proibido
🔴 vermelho círculo
🟢 verde círculo
🐶 cão cachorro
🐱 gato
🐭 rato
🐰 coelho
🦊 raposa
🐻 urso
🐼 panda
🦁 leão
🐯 tigre
🐮 vaca
🐷 porco
🐸 sapo
🐵 macaco
🐔 galinha
🐧 pinguim
🐦 pássaro
🦅 águia
🦋 borboleta
🐝 abelha
🐢 tartaruga
🐍 cobra
🐟 peixe
🐬 golfinho
🐳 baleia
🦈 tubarão
🐘 elefante
🦒 girafa
🦓 zebra
🐊 crocodilo jacaré
🌵 cato deserto
🌳 árvore
🌴 palmeira praia
🌱 planta crescer
🌿 erva folha
🍀 trevo sorte
🍂 outono folhas
🌹 rosa flor amor
🌻 girassol flor
🌸 flor cerejeira
💐 ramo flores
🌞 sol bom dia
🌙 lua noite boa noite
🌍 mundo terra áfrica
🌈 arco-íris
☀️ sol calor
⛅ nublado nuvens
☁️ nuvem
🌧️ chuva
⛈️ trovoada tempestade
❄️ neve frio
🌊 onda mar praia
💧 gota água
🍎 maçã fruta
🍌 banana
🍉 melancia
🍇 uvas
🍓 morango
🍍 ananás abacaxi
🥭 manga
🥥 coco
🥑 abacate
🍅 tomate
🌶️ picante malagueta jindungo
🌽 milho
🥕 cenoura
🍞 pão
🧀 queijo
🥚 ovo
🍳 ovo estrelado pequeno-almoço
🥩 carne bife
🍗 frango coxa
🍖 carne osso churrasco
🍔 hambúrguer
🍟 batatas fritas
🍕 piza pizza
🥪 sandes sanduíche
🌮 taco
🥗 salada
🍝 esparguete massa
🍜 sopa massa
🍲 panela cozido funge muamba
🍛 caril arroz
🍣 sushi
🍚 arroz
🍰 bolo fatia
🎂 bolo aniversário parabéns
🍫 chocolate
🍬 rebuçado doce
🍭 chupa-chupa
🍩 dónute
🍪 bolacha
🍿 pipocas cinema
☕ café bica
🍵 chá
🧃 sumo
🥤 refrigerante
🍺 cerveja
🍻 brinde cervejas
🥂 brinde champanhe
🍷 vinho
🍹 cocktail
🍾 champanhe celebrar
⚽ futebol bola golo
🏀 basquetebol
🎾 ténis
🏐 voleibol
🥊 boxe luvas
🏆 troféu taça campeão vencer
🥇 ouro primeiro medalha
🥈 prata segundo
🥉 bronze terceiro
🏅 medalha
🎮 jogo consola videojogo
🎲 dado jogo sorte
🎯 alvo objectivo
🎨 arte pintura
🎬 filme cinema
🎤 microfone cantar karaoke
🎧 auscultadores música ouvir
🎵 música nota
🎶 música notas canção
🎸 guitarra
🎹 piano teclado
🥁 bateria tambor batuque
🎉 festa parabéns celebrar confetes
🎊 festa confetes
🎈 balão festa
🎁 presente prenda
🎀 laço
🚗 carro
🚕 táxi candongueiro
🚌 autocarro machimbombo
🚑 ambulância
🚓 polícia
🚒 bombeiros
🏍️ mota motorizada
🚲 bicicleta
✈️ avião viagem voo
🚀 foguetão lançar
🚢 navio barco
⛽ combustível bomba gasolina
🚦 semáforo
🏠 casa lar
🏡 casa jardim
🏢 escritório prédio
🏥 hospital
🏦 banco
🏫 escola
⛪ igreja
🕌 mesquita
🏖️ praia férias
🏝️ ilha
⌚ relógio
📱 telemóvel telefone
💻 computador portátil
⌨️ teclado
📷 câmara fotografia
📸 foto fotografia
📞 telefone chamada
📺 televisão
📻 rádio
⏰ despertador alarme acordar
⌛ tempo ampulheta
🔋 bateria
🔌 tomada carregar
💡 ideia lâmpada luz
💸 dinheiro gastar
💵 dinheiro notas kwanzas
💰 dinheiro saco rico
💳 cartão pagar multicaixa
💎 diamante
🔧 chave ferramenta
🔨 martelo
⚙️ definições engrenagem
🔑 chave
🔒 cadeado fechado seguro
🔓 aberto
💊 comprimido medicamento
💉 vacina injecção
🧪 ciência
📦 encomenda caixa pacote
✉️ carta envelope
📧 email correio
📅 calendário data
📆 calendário
📌 marcar pin
📍 local localização sítio
📎 clipe anexo
✂️ tesoura cortar
📝 nota escrever apontar
✏️ lápis
📚 livros estudar
📖 livro ler
🔍 procurar pesquisa lupa
🔗 ligação link
🇦🇴 angola
🇵🇹 portugal
🇧🇷 brasil
🇨🇻 cabo verde
🇲🇿 moçambique
🇬🇼 guiné-bissau
🇸🇹 são tomé
🏁 meta chegada corrida
"""

    private class Item(val emoji: String, val words: List<String>)

    private val ITEMS: List<Item> by lazy {
        TABELA.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.mapNotNull { line ->
            val parts = line.split(Regex("\\s+"))
            if (parts.size < 2) null else Item(parts[0], parts.drop(1).map { Fold.word(it) })
        }.toList()
    }

    /** Número de emojis com palavras na tabela. */
    val size: Int get() = ITEMS.size

    /** Emojis da tabela, por ordem (para os testes e para saber o que a letra do telefone desenha). */
    fun emojis(): List<String> = ITEMS.map { it.emoji }

    /**
     * Emojis para a pesquisa, do melhor para o pior: palavra igual, depois início de palavra, depois parte de
     * palavra (só com três letras ou mais). Várias palavras: todas têm de bater. drawable filtra os que a letra do
     * telefone não sabe desenhar.
     */
    fun find(query: CharSequence, limit: Int = 24, drawable: (String) -> Boolean = { true }): List<String> {
        val terms = Fold.word(query).split(Regex("[\\s,.;:!?]+")).filter { it.isNotEmpty() }
        if (terms.isEmpty()) return emptyList()
        val scored = ArrayList<Pair<Int, Int>>()
        for ((idx, it) in ITEMS.withIndex()) {
            var total = 0
            var all = true
            for (t in terms) {
                var best = 0
                for ((wi, w) in it.words.withIndex()) {
                    // A primeira palavra é a principal: vale um pouco mais.
                    val bonus = if (wi == 0) 1 else 0
                    val s = when {
                        w == t -> 30 + bonus
                        w.startsWith(t) -> 20 + bonus
                        t.length >= 3 && w.contains(t) -> 10
                        else -> 0
                    }
                    if (s > best) best = s
                }
                if (best == 0) { all = false; break }
                total += best
            }
            if (all) scored.add(total to idx)
        }
        scored.sortWith(compareByDescending<Pair<Int, Int>> { it.first }.thenBy { it.second })
        val out = ArrayList<String>()
        val seen = HashSet<String>()
        for ((_, i) in scored) {
            val e = ITEMS[i].emoji
            if (seen.add(e) && drawable(e)) out.add(e)
            if (out.size >= limit) break
        }
        return out
    }
}
