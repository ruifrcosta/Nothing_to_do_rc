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

## Sistema de desenho em todas as apps (31/12, tarde)

Todas as apps passaram a importar de `@nothing/ui/componentes` (docs/COMPONENTES.md), com as mesmas peças, os mesmos espaços e as cores do tema. Auditoria (`node scripts/ui-auditoria.mjs`): antes 125 cores escritas à mão, 1 letra escrita à mão e 908 espaços fora da escala em 157 ficheiros; depois 0 nas apps (os 13 ficheiros que restam são do ecrã inicial em edição, personalização e teclado, noutra frente, na lista de permitidos). Capturas em `/tmp/refactor-shots` (`antes-*`, `depois-*`, `par-*` lado a lado).

### Transversal

| Problema | Mudança |
|---|---|
| Confirmações pelo `Alert` do Android: sem as cores nem a letra do tema e, na pré-visualização web, sem aparecer (apagar, sair, retirar não faziam nada) | `alerta()` do sistema de desenho em 202 chamadas de 61 ficheiros: diálogo com o tema, Cancelar à esquerda, acção destrutiva na cor de perigo, Voltar e tocar fora cancelam (par-fluxo-apagar-memoria) |
| Seis interruptores diferentes (linha com "Ligado" em texto, chip como interruptor, pistas desenhadas à mão, Switch do Android com polegar branco) | `Switch` e `SwitchRow` únicos: Conversas (privacidade, conversa), Jejum, Relógio da Saúde, Saúde (Eu), Treino (aquecimento), Relógio (alarmes), Loja (ícones), Música (transferir favoritas), Bloqueio das apps, Anúncios |
| Texto branco escrito à mão sobre a cor de destaque (ilegível com destaques claros como amarelo ou lima) | `accentInk` do tema em Relógio, Conversas, Bíblia, Jejum, Correio, Bem-estar, PDF, Música, Rádio, Filmes, Tarefas, Motivação e no leitor flutuante |
| Conteúdo sobre vídeo, fotografia ou papel com cores soltas | `MEDIA` (texto, fundo, papel, tinta): Filmes, Ficheiros, PDF, Correio em HTML, código QR da Família, leitor de vídeo |
| Distintivos e avatares com cópias locais | `Badge` (Estudo, Modelos do FDAIE) e `Avatar` (Conversas, Correio) |
| Espaços de 3, 5, 6, 10, 14 e 18 misturados | Escala de 4 pontos em 813 valores; ritmo igual entre apps |
| Acções destrutivas com o mesmo aspecto das outras linhas | `Row destructive`: título na cor de perigo e sem seta (Família, Conversas, Hábitos, Bloqueio, launcher) |

### Por app

| App | Mudança visível | Fluxo corrigido |
|---|---|---|
| Agenda | Confirmações no diálogo do tema; espaços na escala | Apagar evento confirma também na web |
| Anime | Espaços na escala | Sem mudança de fluxo |
| Bíblia | Número do capítulo actual com `accentInk` | Sem mudança de fluxo |
| Carteira | Avisos de campos em falta e confirmações no diálogo | Apagar movimento, conta e registar pagamento confirmam também na web |
| Catálogo | Espaços na escala | Sem mudança de fluxo |
| Conversas | Interruptores únicos nas definições e na conversa (Ecrã protegido, Teclado incógnito, com o estado no interruptor e desligados no Cofre); avatar e cores dos autocolantes do tema; contraste do texto dos estados calculado pela cor de fundo | Apagar para todos passa a pedir confirmação; sair da conta e bloquear confirmam também na web |
| Correio | Avatar do sistema; correio em HTML sobre papel | Enviar sem assunto e falhas de envio no diálogo do tema, também na web |
| Estudo | Distintivo do sistema (Acesso aberto com `accentInk`) | Sem mudança de fluxo |
| Família | Avatar com o texto do tema; código QR com cores de papel | Retirar membro, sair da família e SOS confirmam também na web |
| Ficheiros | Visualizador com `MEDIA` | Avisos (nome inválido, falhas) no diálogo do tema |
| Leitura, Navegador, Notícias, Notas, Catálogo | Espaços na escala, confirmações no diálogo | Sem mudança de fluxo |
| Mapas | Seta do voltar do sistema (`BackGlyph`); halo dos pontos com o fundo do tema | Sem mudança de fluxo |
| Motivação | Texto sobre destaque com `accentInk` | Sem mudança de fluxo |
| Música | Transferir favoritas passa de dois chips a um interruptor; controlos activos com `accentInk` | Sem mudança de fluxo |
| PDF | Miniaturas e páginas com cores de papel; número da nota activa com `accentInk` | Sem mudança de fluxo |
| Rádio | Marca de favorita com `accentInk` | Sem mudança de fluxo |
| Relógio | Separadores em texto (Alarmes, Mundial, Temporizador, Cronómetro) em vez de chips; acções do cabeçalho redondas (Novo alarme, Apagar o alarme); interruptores do sistema | Sem mudança de fluxo |
| Saúde (Jejum, Bem-estar, Relógio, Eu, Calorias) | Interruptores e passos (`Stepper`) do sistema; marca de feito com `accentInk` | Sem mudança de fluxo |
| Sons | Deslizadores do sistema com a parte cheia a partir de 0 dB, ajustáveis pelo TalkBack | Sem mudança de fluxo |
| Loja | Interruptores do sistema nos ícones e na pega do painel | Sem mudança de fluxo |
| Filmes e séries | Título sobre a capa com `MEDIA.texto`; botão de ver com `accentInk` | Sem mudança de fluxo |
| Tarefas | Botão de juntar com `accentInk`; separadores e aviso com Desfazer do sistema | Sem mudança de fluxo |
| Treino | Voltar do assistente inicial pelo `IconButton`; interruptor do aquecimento | Confirmações (apagar série, treino em curso) no diálogo |

### O que precisa do telefone

- Confirmar no Android que o diálogo aparece por cima de uma folha aberta (as duas são janelas modais; a última a abrir fica por cima).
- Vibração dos interruptores, deslizadores e passos.
- TalkBack: ler um interruptor (nome, estado), ajustar um deslizador e um passo com deslizar para cima e para baixo.


## Segunda revisão: Saúde, Treino, Família, Motivação, Mapas e Centro de som (31 de dezembro de 2026)

Capturas em `/tmp/apps-c-shots` (`antes-*`, `antesT-*` em ecrã alto, `depois-*`, `depoisT-*`, folhas `sheet-*`). Notas de 1 a 10 em clareza, rapidez até à tarefa principal, consistência, estados, acessibilidade e encanto (média).

| App | Referências (licença, uso) | Nota antes | Nota depois | O que mudou |
|---|---|---|---|---|
| Saúde (Jejum, Bem-estar) | Fastic (só ideias), Loop Habit Tracker (GPL-3.0, só ideias), Kadō (MIT, só ideias) | 7,3 | 7,8 | Jejum: o anel e o botão desenham-se primeiro e o resto depois do primeiro fotograma; o relógio ao segundo vive só no cartão do anel; o diário das Calorias (SQLite) abre depois; estado lido antes de abrir; sem animação em repetição no anel; um só aviso médico. Medido na web com o processador seis vezes mais lento: abrir de 847 ms para 688 ms, JavaScript por segundo com jejum em curso de 246 ms para 175 ms. Hábitos: Segmented e SwitchRow em vez de pares de chips. Ferramentas `saude.habitos.ver` e `saude.habito.marcar` |
| Treino | openGym (AGPL-3.0, só ideias), free-exercise-db (Unlicense, dados) | 7,8 | 8,0 | Perguntas iniciais: os pontos diziam "1 de 4 séries feitas" ao TalkBack; agora "Passo 1 de 4" e "Proposta" no último passo. Exportar o histórico em CSV. Ferramenta `treino.semana.ver` |
| Família | Princípios de docs/FAMILIA.md (sem mudar consentimento, cifra nem migrações) | 6,3 | 7,3 | Entrada com Como funciona em três pontos, Segmented para a forma de entrar, Correio electrónico em vez de Email, nota técnica trocada por uma frase útil |
| Motivação | Nenhuma | 7,5 | 7,7 | Procurar na biblioteca por palavra ou autor; FDAIE no lugar de NOTHING; ferramenta `motivacao.frase.procurar` |
| Mapas | Organic Maps (Apache-2.0, só ideias) | 7,0 | 7,7 | Rotas de carro, a pé e de bicicleta; lugares guardados com Desfazer; horário, telefone e site na ficha do lugar; abrir noutra app de mapas; ferramentas `mapas.guardados.ver` e `mapas.lugar.guardar`, rota com modo |
| Centro de som | Wavelet (documentação sem licença, só ideias) | 6,8 | 7,8 | Curva do equalizador em pontos, perfis com nome, comparar sem efeitos ao manter premido, aviso de distorção, Desfazer ao repor; na web, pré-visualização das predefinições; ferramentas `som.equalizador.ligar` e `som.perfil.aplicar` |

Nenhum código de terceiros entrou nesta revisão: tudo foi escrito de raiz a partir das ideias, por isso não há entradas novas de avisos de terceiros.
