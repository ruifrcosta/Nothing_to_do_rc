# Revisão de UX do launcher NOTHING (29 de dezembro de 2026)

Revisão feita sobre capturas reais da exportação web (`npx expo export -p web`), num ecrã de telefone de 412 x 915 com densidade 2,625, em claro e em escuro. As capturas ficam fora do repositório, em `/tmp/ux-shots` (antes-*.png e depois-*.png) e os pares em `/tmp/ux-shots/antes-depois`. A página web bloqueia ligações a outros servidores, por isso o tempo, as notícias e as conversas aparecem no estado de erro; serviram para avaliar os estados de erro.

Critérios: hierarquia, escala e ritmo da letra, espaçamento, alinhamento, densidade, contraste em claro e escuro, alvos de toque, estados vazios e de carga, texto, coerência entre apps, movimento contido e identidade NOTHING (monocromático, uma cor de destaque, letra em pontos só para números e títulos curtos, ícones de traço fino).

## Componentes partilhados (packages/ui/kit.tsx)

| Problema | Onde se via | Correcção |
| --- | --- | --- |
| Título grande em pontos com tamanho fixo de 38 e uma linha: títulos longos cortados ("Antes de começ...") | antes-jejum, antes-saude | `titleSize` ajusta o tamanho ao comprimento (38 a 26) e deixa duas linhas quando não cabe |
| Notas e Tarefas sem botão voltar e com cabeçalho diferente das outras apps | antes-notas, antes-tarefas | Novos `ScreenBar` (voltar e acções) e `BigTitle` (ícone, título e linha de apoio), iguais aos do `Screen`; o `Screen` passa a usar o mesmo `BackSlot` |
| Separador depois da última linha de cada cartão | antes-definicoes | `Card` reconhece cartões só com `Row` e a última linha deixa de ter separador; menos margem vertical nesses cartões |
| Filas de chips cortadas na margem de 20 px ("Cronór", "NOTH") | antes-relogio, antes-ficheiros, antes-temas, antes-noticias | `Chips` rola até à beira do ecrã (margem do `Screen` ou da folha); dentro de cartões fica como estava |
| Erro com título fixo em pontos que repetia a mensagem ("Sem ligação à fonte. Sem ligação à fonte...") | antes-noticias, antes-conversas | `ErrorState` com título curto em letra normal ("Não foi possível carregar") e prop `title` |
| Rectângulo preto do navegador por cima das caixas de texto na web | antes-fdaie | `outlineStyle: 'none'` no `Field` e regra global na web em App.tsx |
| Ajuda dos estados vazios em linhas muito longas | antes-pdf | Largura máxima de 320 na ajuda do `EmptyState` |

## Ecrã inicial

| Problema | Antes | Correcção |
| --- | --- | --- |
| Relógio, data e marca quase transparentes em 13 das 14 disposições | antes-home-mosaico, antes-home-colunas, antes-home-inteligente, antes-home-painel | O cabeçalho usava um valor animado partilhado que parava a meio quando a disposição guardada chegava depois do primeiro desenho. Passa a usar `Stagger`, com valor próprio (launcher/screens.tsx) |
| Data com maiúscula em todas as palavras ("Terça-Feira, 29 De Dezembro") | antes-home, antes-home-editorial | Maiúscula só no início ("Terça-feira, 29 de dezembro") no início, nas disposições e nos widgets de relógio |
| Conteúdo a passar por baixo da barra inferior, nomes misturados com os ícones | antes-home-mosaico, antes-home-grelha | Passagem suave para a cor do fundo por trás da barra quando não há fundo próprio nem imagem (launcher/launcherUi.tsx) |
| Disposição Inteligente com a secção "Apps do NOTHING" duas vezes e as mesmas apps | antes-home-inteligente | Sem sugestões: "Mais usadas" e depois "Outras apps", sem repetir |
| Widget do tempo em erro com uma frase longa a ocupar o bloco | antes-home-foco, antes-home-mosaico | Convite curto igual aos outros widgets; o `Invite` esconde a ajuda abaixo de 120 px e o símbolo abaixo de 84 px |

## Apps

| Ecrã | Antes | Problema | Correcção |
| --- | --- | --- | --- |
| Definições | antes-definicoes | Títulos de grupo em pontos cinzentos de 13 px, quase ilegíveis e diferentes do resto | `SectionTitle`, como nas apps |
| Notícias | antes-noticias | Mensagem de erro repetida | Mensagem da fonte uma só vez |
| Saúde Hoje | antes-saude | Frase do estado vazio em letra de pontos | Letra normal a negrito |
| PDF | antes-pdf | "0" em pontos parecia um indicador a carregar; duas linhas com pontos de cores diferentes; duas acções para criar | Contador só com documentos; abrir de um endereço ou do telefone numa lista de `Row`; estado vazio sem acção repetida |
| Relógio | antes-relogio | Cartão "Próximo alarme: Nenhum" a repetir o estado vazio | Cartão só quando há alarme |
| Temas | antes-temas | O anel do tema activo encolhia a miniatura e desalinhava o nome da fila | Anel desenhado por fora da miniatura |
| Notas, Tarefas | antes-notas, antes-tarefas | Sem voltar, título ao lado das acções | `ScreenBar` e `BigTitle` |

## Pares antes e depois

`/tmp/ux-shots/antes-depois`: home-mosaico, home-inteligente, definicoes, noticias, notas, pdf, jejum, relogio.

## Por fazer

- Gaveta: nomes longos cortados ("Anime e man...", "Ecrã por pedi..."); pede nomes mais curtos ou duas linhas com a altura da grelha ajustada.
- Botões principais na cor de destaque em algumas apps (Jejum, PDF) e a negro noutras; definir uma regra única.
- Notas e Tarefas usam botões de acção sem caixa; o resto usa botões redondos com contorno.
- Saúde Hoje e Jejum não mostram o ícone da app ao lado do título.
- Mapas, Ficheiros e alarmes não funcionam na web; a revisão destes ecrãs tem de ser feita no telefone.

# Revisão do launcher, troca de tema e desempenho (31 de dezembro de 2026)

Revisão sobre a exportação web (412 x 915, densidade 2,625, claro e escuro), com o processador abrandado seis vezes para aproximar um telefone médio, e sobre os registos de diagnóstico da versão 1.0.41. Capturas fora do repositório, em `/tmp/ux-l` (antes-*.png, depois-*.png, m-*.png com os pares lado a lado). Princípios de movimento seguidos: animação só com propósito, 150 a 300 ms, saída suave (ease-out) ao entrar, mola nos gestos, nada animado em acções muito frequentes, animações interrompíveis, respeito pelo movimento reduzido e transformações a partir da origem do toque.

## Troca de tema com o fundo sobreposto

| Causa | Onde | Correcção |
| --- | --- | --- |
| O fundo desenhado pelo NOTHING (modo local) vivia dentro da camada do ecrã inicial. A camada cresce de 1,04 e esbate ao voltar ao início, e a janela ficava transparente: durante a animação, e enquanto a imagem nova carregava depois de uma troca de tema, via-se o fundo antigo do Android por trás do fundo novo, os dois ao mesmo tempo | App.tsx, launcher/screens.tsx | O fundo local passa para a moldura (App.tsx), numa camada fixa por baixo das apps, que não anima. Com fundo local a janela deixa de ser transparente e pinta a cor do tema por baixo da imagem; só o fundo do Android usa a janela transparente. Um só fundo de cada vez |
| A troca de tema mudava todas as cores num fotograma, com um salto brusco do claro para o escuro | App.tsx | `ThemeFade`: película com a cor antiga que esbate em 200 ms por cima do ecrã já pintado com o tema novo. Não monta um segundo fundo, recomeça se houver outra troca a meio e não corre com movimento reduzido, com animações desligadas ou no início com imagem de fundo |
| O vidro sobre a imagem de fundo calculava a cor a partir de `transparent` e ficava com uma cor inválida | packages/ui/kit.tsx | Usa a cor base do modo quando o fundo do tema é transparente |

Pares: `m-apply.png`, `m2.png` e `m3.png` (antes), `m6.png` e `m-tema-depois.png` (depois).

## Desempenho

| Ecrã | Antes | Depois | Correcção |
| --- | --- | --- | --- |
| Temas (ponto:index) | 2255 ms a abrir, pior bloqueio de 1067 ms | 622 ms, pior bloqueio de 108 ms | As 46 miniaturas desenhavam-se de uma vez. Agora três filas no primeiro fotograma e o resto aos blocos, quando o fio de JavaScript fica livre (`packages/ui/progressive.ts`); a miniatura é memorizada e não volta a desenhar a cada troca de tema |
| Definições (inicio:settings) | 1263 ms, bloqueio de 249 ms | 518 a 555 ms, bloqueio de 205 ms | Ganho da galeria partilhada na Aparência |
| Pesquisa universal | Esperava pela fonte mais lenta (até 40 s com novas tentativas) | Grupos aparecem à medida que cada fonte responde; cada fonte tem no máximo 8 s | `globalSearch` com resultados parciais; o indicador "A procurar" já não fica preso ao apagar letras |

Números medidos na exportação web com o processador abrandado seis vezes; no telefone os valores absolutos mudam, a proporção mantém-se.

Bloqueios do JavaScript nos registos: um por janela de relatório, quase sempre entre 5,4 e 7,7 s, em ecrãs diferentes (início, notícias, jejum, assistente). O padrão bate com o telefone a dormir com o ecrã apagado enquanto o launcher continua activo: o relógio de parede conta o sono, o temporizador não. O detector passa a comparar com o relógio monotónico (`stallFromClocks` em packages/core/perf.ts), que pára em suspensão; só conta como bloqueio o que os dois relógios viram. Confirmar no telefone com a próxima versão: se os bloqueios de 5 a 7 s desaparecerem dos registos, eram sono; se continuarem, há uma chamada nativa síncrona longa (candidatas: ícones das tarefas ao voltar à frente, lista de notificações, lista de PDF).

## Rede

| Problema | Correcção |
| --- | --- |
| Fonte lenta ou em baixo deixava o ecrã a carregar até ao fim das novas tentativas | `useResource` mostra logo a última versão guardada enquanto a fonte responde (`refreshing`), e Repetir mantém os dados no ecrã |
| Sem forma comum de usar réplicas de uma fonte | `getJsonFrom(grupo, endereços)` em packages/core/http.ts: tenta cada réplica com uma só nova tentativa, começa pela última que respondeu e deixa para o fim as que estão em pausa por limite de pedidos; `cacheKey` guarda a resposta para o `useResource` |

Por ligar nas apps (fora desta revisão): Leitura com o Gutendex e uma segunda fonte, Música com a descoberta de servidores do Audius.

## Launcher, ponto a ponto

| Ecrã | Antes | Problema | Correcção |
| --- | --- | --- | --- |
| Início, acções sugeridas | antes-home-widgets | A terceira pílula ficava cortada na beira direita | Pílulas em até duas linhas, todas à vista; no máximo quatro num telefone |
| Início, Painéis laterais | antes-home-laterais | "Widgets" e "Apps" em cinzento, sem parecer que se podia tocar | Dois botões que levam a cada painel, com alvo de 44 pt |
| Widget do feriado | leitor de ecrã | "Ano Novo daqui a 1 dias" | "Ano Novo, amanhã" e "hoje" |
| Gaveta, opções | antes-gaveta-opcoes | A pergunta dos relatórios de erros abria por cima das opções: duas folhas empilhadas | Perguntas automáticas esperam que não haja folha nem gaveta abertas (`uiBusy` em packages/ui/kit.tsx) |
| Definições, índice | antes-defs | Grupo "Sobre" com uma só linha "Sobre" | Sem título quando o grupo tem uma linha com o mesmo nome |
| Definições, Notificações e atalhos | antes-defs-centro | "Disponível na app instalada no Android" duas vezes | Uma só vez |
| Pesquisa | antes-pesquisa-mus | Indicador a carregar sem fim com uma fonte lenta | Resultados por partes; "A procurar noutras fontes" por baixo dos que já chegaram |

## Visto e sem mudança

- Disposições Grelha, Mosaico, Colunas, Inteligente, Mínimo, Páginas, Painel, Lista, Editorial e Linha: hierarquia e espaçamento coerentes. Na Editorial com imagem de fundo, o fim da página passa por baixo da barra de apps (a passagem suave só existe sem imagem); aceitável porque a página rola.
- Matriz: o relógio em pontos ocupa a largura toda menos as margens de 20; está certo.
- Temas, Fundos, Bloqueio, Teclado e Editor: hierarquia clara. Bloqueio e Teclado na web mostram "Só no Android" com três pontos que parecem um indicador a carregar.

## Precisa do telefone

- Confirmar que a troca de tema com fundo gerado ("O fundo segue o tema") já não mostra dois fundos ao voltar ao início, com o fundo do Android e com o fundo local.
- Confirmar nos registos da versão seguinte se os bloqueios de 5 a 7 s desaparecem.
- Assistente de configuração, pastas, recentes e Centro do NOTHING só funcionam com o nativo.

## Sistema de desenho no launcher (31/12, tarde)

O kit passou a uma biblioteca com um ficheiro por componente (`packages/ui/componentes`, docs/COMPONENTES.md). `packages/ui/kit.tsx` só reexporta. Peças novas: `Switch`, `SwitchRow`, `Segmented`, `Slider`, `Stepper`, `Progress`, `Avatar`, `Badge`, `Fab`, `Tabs`, diálogo (`alerta`, `confirmar`), aviso (`aviso`, `useAviso`), `BackGlyph`, medidas (`ESPACO`, `LETRA`, `MARGEM`, `TOQUE`, `MEDIA`, `elevacao`). As camadas do diálogo e do aviso estão montadas em `App.tsx` (`CamadaUi`), no launcher e nas apps autónomas.

Mudanças nos componentes: botões com 48 de altura (eram 46), caixas de texto com 52, linhas e interruptores com 12 entre peças, corpo do ecrã com 16 entre blocos (era 14), chips com 16 de margem interior, caixa de pesquisa com lupa, erro dos campos na cor de perigo do tema, `Row` com `value` e `destructive`, `Sheet` com `title` e `subtitle`, `Button` com `danger`, `text`, `loading` e `icon`, setas do cabeçalho e das linhas espelhadas para línguas da direita para a esquerda, indicador de carga parado com menos movimento.

| Ecrã | Problema | Correcção |
| --- | --- | --- |
| Definições, Assistente FDAIE | Apagar a conversa apagava ao primeiro toque, sem pergunta; Respostas em voz e Só texto como dois chips | Pergunta antes de apagar e aviso "Conversa apagada"; um interruptor Respostas em voz |
| Definições, Assistente FDAIE | Apagar a memória não fazia nada na pré-visualização web | Diálogo do tema (par-fluxo-apagar-memoria) |
| Definições, Notificações e atalhos | "Puxar do topo nas apps: ligado" e "Acesso às notificações: desligado" no título da linha | Interruptor Puxar do topo; acesso às notificações e Não incomodar com o estado em `value` e a seta para o Android |
| Definições, Ecrã inicial | Com separadores e Sem separadores como chips | `Segmented` |
| Centro próprio | Interruptores em forma de chip e estado no título | `SwitchRow`; serviço e acesso com o estado em `value` |
| Agentes | Interruptor próprio, com o estado repetido no nome lido pelo TalkBack | `Switch` do sistema; o TalkBack lê o nome e o estado uma vez |
| Aprender (privacidade) | Guardar o texto das pesquisas com "Ligado" em texto à direita | `SwitchRow` |
| Bloqueio das apps, Anúncios | Pares de chips Ligado e Desligado | `SwitchRow` |
| Gaveta, pasta | Nome da pasta com o nome da letra de pontos escrito à mão | Letra dos títulos do tema (`theme.dot`) |
| Widget Relógio analógico | Cores do mostrador escritas à mão | `MEDIA.papel` e `MEDIA.tinta` |
| Widget Telefone, Lanterna | Texto branco sobre fotografia e sobre destaque | `MEDIA.texto` e `accentInk` |
| Ícones da gaveta | Cor do pormenor decidida por comparação de texto com '#FFFFFF' | `inkOn` (contraste calculado) |

Fora desta revisão (outra frente em curso): edição do ecrã inicial, galeria de disposições, Personalizar, Temas, Fundos, Ícones e Teclado. Ficam na lista de permitidos da auditoria até essa frente fechar.

