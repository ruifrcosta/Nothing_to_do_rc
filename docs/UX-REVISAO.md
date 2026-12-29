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
