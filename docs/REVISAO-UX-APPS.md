# Revisão de UX das apps NOTHING (31 de dezembro de 2026)

Revisão ponto a ponto das apps em `apps/<nome>` (todas excepto Música, Anime e Família, revistas noutro trabalho). Complementa `docs/UX-REVISAO.md` (launcher e componentes partilhados) e `docs/REVISAO-APPS.md` (código e agente).

## Como se fez

- Exportação web (`npx expo export -p web`) aberta num Chromium sem interface, ecrã de 412 x 915 com densidade 2,625, em claro e em escuro. Cada app aberta pela gaveta, como uma pessoa: primeiro ecrã, estado vazio, tarefa principal, detalhe e definições.
- A pré-visualização web bloqueia ligações a outros servidores: Notícias, Leitura, Rádio, Filmes e Conversas mostram o estado de erro, que serviu para rever os estados de erro.
- O que a web não mostra (correio, ficheiros, alarmes, mapa, câmara, equalizador, navegador completo, vibração) foi revisto no código.
- Capturas fora do repositório, em `/tmp/apps-shots`: `antes-<app>.png` e `fluxo-<app>-<passo>.png` (antes), `depois-<app>.png`, `depois-<app>-<passo>.png` e `depois2-*.png` (depois), `depois-<app>-escuro.png` (escuro) e os pares em `/tmp/apps-shots/antes-depois`.

Critérios: propósito claro no primeiro ecrã, tarefa principal a dois toques, cabeçalho, voltar e acções iguais em todas as apps, letra e espaço da identidade FDAIE, alvos de toque de 44 ou mais, estados vazio, a carregar e de erro, texto curto em português, movimento rápido e interrompível, vibração nas acções com significado e nomes para leitores de ecrã.

## Componentes novos (packages/services/ui-apps)

| Ficheiro | O quê | Porquê |
|---|---|---|
| `topo.tsx` | `AccaoTopo` e `AccoesTopo`: botão redondo de 44 com contorno fino, igual ao Voltar, com símbolo de traço fino (mais, procurar, partilhar, mais opções, ajustes, apagar, pastas, vista) e nome obrigatório | O lado direito do cabeçalho tinha cinco formas: texto solto (Apagar), pílulas (Ajustes, Definições, Lixo), símbolos sem caixa (Notas, Tarefas, PDF), olho sem caixa (Motivação) e botões redondos (Filmes, Notícias) |
| `filtros.tsx` | `Filtros`: uma fila com o botão Filtros e os filtros activos; os critérios abrem numa folha com Limpar e Ver resultados | Os Filmes e séries mostravam seis filas de chips antes do primeiro filme |
| `erro.ts` | `erroComDica`: a mensagem da fonte e, só quando ela não diz o que fazer, uma dica | Erros repetidos: "Sem ligação à fonte. Verifique a internet. Verifique a ligação e tente de novo." |
| `estados.tsx` | `SoNaApp`: estado "Só na app instalada" com o mesmo título em todas as apps | Cada app dizia de outra forma (cartão, título longo, frase sem ajuda) |

## Transversal

| Problema | Onde | Mudança |
|---|---|---|
| Acções do cabeçalho com formas diferentes | antes-notas, antes-tarefas, antes-calorias, antes-store, antes-motivacao, fluxo-jejum-inicio | `AccaoTopo` em Notas (lista e editor), Tarefas (lista, listas, tarefa), Jejum, Calorias, Loja, Motivação, Ficheiros, Galeria, PDF (leitor) e Treino (apagar treino e rotina) |
| Erros com a dica repetida | antes-leitura, antes-filmes-e-series | `erroComDica` em Leitura, Filmes e séries, Bíblia, Rádio, Notícias e Carteira (criptomoedas) |
| A mesma acção em destaque repetida em cada linha (vários pontos de brasa) | fluxo-bem-estar-habitos, antes-store | Juntar (sugestões de hábitos), Abrir (apps NOTHING na Loja), Retirar e Esquecer (temas do Estudo) passam a texto neutro; o destaque fica para a acção principal |
| Palavras inglesas na interface | antes-store, chat | Store passa a Loja dentro do NOTHING; Email nos campos das Conversas passa a Correio electrónico; botões OK passam a Fechar |

## Por app

| App | Problemas encontrados (capturas) | O que mudou | O que fica |
|---|---|---|---|
| Calendário (agenda) | Na web só o estado "Só na app instalada" (antes-calendario) | Nada: o estado já seguia o padrão | Rever no telefone a grelha do mês e a criação de eventos |
| Bíblia | Erro do capítulo com a dica repetida; aviso "conteúdo offline" bem resolvido (antes-biblia, fluxo-biblia-capitulo) | `erroComDica` | Nenhum |
| Carteira | Dois botões cheios lado a lado (Nova despesa a brasa, Nova receita a negro) (antes-carteira); formulário de despesa claro (fluxo-carteira-despesa) | Erro das criptomoedas sem repetição | Decidir se Nova receita passa a contorno, para um só destaque |
| APIs (catalogo) | Fora da gaveta, como proposto em REVISAO-APPS | Nada | Nenhum |
| Conversas (chat) | Na web só o erro de ligação (antes-conversas); no código, o ecrã Perto de mim tinha um botão Voltar no cabeçalho e outro "Voltar" em texto à direita; autocolantes sem nome para leitores de ecrã; botão da nota de voz de 36 | Perto de mim: o Voltar do cabeçalho (e o do telefone) fecha a conversa aberta e o botão repetido saiu; autocolantes com nome; alvo da nota de voz alargado; Correio electrónico nos campos | Rever no telefone, com conta: lista, conversa, estados, chamadas de voz |
| Correio | Na web, título sem ajuda "O correio funciona na app Android." (antes-correio) | `SoNaApp` com uma linha de apoio | Rever no telefone: juntar conta, caixa, mensagem, escrever |
| Estudo | Temas: botão desactivado cinzento sem explicação até escrever; Retirar e Esquecer em brasa em cada linha (fluxo-estudo-tema) | Retirar e Esquecer em texto neutro | Nenhum |
| Ficheiros e Galeria | Galeria dizia "Os Ficheiros só funcionam" (antes-galeria); Lixo em pílula de texto | `SoNaApp` com texto comum às duas; Lixo e Partilhar como `AccaoTopo` | Rever no telefone: grelha, visualizador, lixo |
| Leitura | Erro com a dica repetida em três cartões (antes-leitura) | `erroComDica` em todos os erros | Nenhum |
| Mapas | Na web, texto vermelho em inglês da biblioteca da WebView por cima da pesquisa (antes-mapas) | Na web, uma frase calma no lugar do mapa; a pesquisa e os lugares continuam na lista | Rever no telefone o mapa, a localização e as rotas |
| Motivação | Botão do aspecto com um olho pequeno sem caixa (antes-motivacao, fluxo-motivacao-aspecto) | `AccaoTopo` com o símbolo de ajustes, nome "Aspecto do cartão" | Nenhum |
| Navegador | Na web, sem botão voltar nem ícone, título pequeno diferente das outras apps (antes-navegador) | Ecrã web com o `Screen` comum: voltar, ícone, título grande e linha de apoio | Rever no telefone a barra de endereço, separadores e bloqueio de anúncios |
| Notas | Acções sem caixa ao lado do voltar redondo (antes-notas, fluxo-notas-editor) | `AccaoTopo` na lista (vista, pastas) e no editor (fixar, terminar, mais) | Nenhum |
| Notícias | Erro bem resolvido; a linha "18 fontes não responderam" repete o cartão de erro (antes-noticias) | Erro do artigo sem repetição | Esconder a linha das fontes quando todas falham |
| PDF | Com zero documentos, o botão Novo PDF ficava sozinho à direita, a flutuar (antes-pdf) | Sem documentos, Novo PDF ocupa a linha; com documentos fica ao lado do contador; mais opções do leitor como `AccaoTopo` | Rever no telefone criar, ler e assinar |
| Rádio | Erro sem mensagem de recurso ("" mais a dica) | Mensagem "A rádio não respondeu." quando a fonte não diz nada | Nenhum |
| Relógio | Na web, aviso e estado vazio bem resolvidos (antes-relogio, fluxo-relogio-alarme) | Nada | Rever no telefone o toque, adiar e o ecrã completo |
| Saúde Hoje, Jejum, Calorias, Bem-estar | Jejum e Calorias com Ajustes em pílula; o ecrã "Antes de começar" do Jejum repetia a linha da app por baixo do título (antes-jejum, fluxo-jejum-inicio); Saúde Hoje e Jejum sem ícone ao lado do título; Juntar em brasa em cada sugestão de hábito | Ajustes como `AccaoTopo`; linha de apoio própria no "Antes de começar"; Juntar em texto neutro | Ícones de traço fino para Jejum e Saúde Hoje (trabalho dos ícones); cartão "Como funciona" das Calorias longo para um primeiro ecrã |
| Centro de som | Estado "a ler" em texto solto; título longo no estado web (antes-centro-de-som) | `Loading` comum e `SoNaApp` | Rever no telefone as bandas e efeitos |
| Loja (store) | Nome inglês "Store"; "STORE" no cartão antes de o catálogo abrir; duas entradas para o mesmo ecrã (Ícones e Todas as apps NOTHING); Abrir em brasa em cada linha; Definições em pílula (antes-store) | Título Loja (gaveta, pesquisa, definições, mensagens); cartão mostra F-Droid; uma só entrada "Todas as apps NOTHING e ícones"; Abrir neutro; Definições como `AccaoTopo` | Decidir o nome publicado (ver abaixo) |
| Filmes e séries (streaming) | Seis filas de chips antes do conteúdo no separador Filmes e quatro na pesquisa (fluxo-filmes-e-series-filmes); erros com dica repetida | Ordenar, Género, Década e Duração numa folha de Filtros com o número de filtros activos; o mesmo na pesquisa | Juntar a fila das fontes (Arquivo livre, Canais oficiais, Animação aberta) aos filtros |
| Tarefas | Acções sem caixa; uma tarefa para amanhã criada no separador Hoje desaparecia e o aviso só falava do lembrete (fluxo-tarefas-criada) | `AccaoTopo`; o aviso diz sempre para quando ficou, com Ver, e junta a nota do lembrete | Nenhum |
| Treino | Primeira pergunta sem forma de voltar no launcher; Saltar sem nome nem alvo de 44; Apagar em texto solto; pílulas de 26 com alvo curto (antes-treino, fluxo-treino-p2) | Voltar redondo também na primeira pergunta (fora da app autónoma); Saltar com nome e alvo de 44; apagar treino e rotina como `AccaoTopo`; pílulas com nome e alvo maior | Nenhum |

## Pares antes e depois

`/tmp/apps-shots/antes-depois`: navegador, filmes (com a folha de filtros), notas, tarefas, loja, mapas, pdf, leitura, calorias, motivacao, correio, jejum.

## Para decidir

1. **Nome da Loja.** Dentro do NOTHING passou a Loja. O nome publicado continua "NOTHING Store" (`apps/store/package.json`, `fastlane/apps/store`, `assets/module-icons/modules.json`, dos ícones). Manter as duas formas ou publicar como "Loja NOTHING".
2. **"Email".** Nas Conversas e no Correio o texto usa "email" em frases ("código por email"). Ficou, por ser a palavra corrente; os rótulos dos campos passaram a "Correio electrónico".

## Para outros trabalhos

- `EmptyState` (`packages/ui/kit.tsx`): os três pontos por cima do título, com o do meio em brasa, parecem um indicador a carregar em todos os estados vazios.
- Ícones de traço fino para `fasting` e o módulo Saúde Hoje, para o título grande mostrar o ícone como nas outras apps.

## O que precisa do telefone

Vibração ao tocar, folhas e gestos com o dedo, Correio, Ficheiros e Galeria, Calendário, alarmes e temporizador do Relógio, Centro de som, mapa e localização, Navegador completo, câmara das Calorias, criação de PDF e as Conversas com conta.
