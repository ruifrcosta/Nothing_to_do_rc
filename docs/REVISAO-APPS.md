# Revisão das apps NOTHING

Revisão de 29/12/2026 das 25 apps em `apps/` e dos serviços partilhados em `packages/services`. Objectivo: menos código repetido, nada morto, e cada app ao alcance do agente FDAIE (ferramentas de leitura e de escrita, com risco e Desfazer, e métricas na camada de dados).

Como se mediu:

- `node scripts/codigo-morto.mjs`: ficheiros que ninguém importa e exportações sem uso (novo, sem compilar; o registo dinâmico por `registerTool`, `registerWidget`, `registerMetric` e `registerModule` não depende de exportações).
- Registo de ferramentas carregado com todas as apps (112 ferramentas) e o catálogo de intenções do agente (`packages/services/agente/intencao.ts`).
- Procura de padrões repetidos: pedidos HTTP fora de `packages/core/http.ts`, cópias da função que tira acentos, partilha, datas, armazenamento.

Resultado geral: nenhum ficheiro órfão; 47 exportações sem uso em nenhum lado (28 retiradas nesta revisão, as restantes estão em pastas de outros trabalhos em curso ou são constantes de versão); 561 exportações só usadas no próprio ficheiro (ruído, sem efeito no pacote).

## Mudanças transversais feitas

| O quê | Antes | Agora |
|---|---|---|
| Tirar acentos para comparar texto | 13 cópias da mesma função (`fold`) em apps e serviços, umas com `trim`, outras com `toLocaleLowerCase` | Uma só em `packages/core/texto.ts` (`fold` e `foldTrim`); as apps importam-na |
| Agente nas apps | Só 10 das 81 ferramentas das apps tinham leitura da frase sem modelo (Ficheiros e Relógio); o resto precisava do modelo | Catálogo central de 53 intenções em português, que cobre as acções principais de 22 apps (Ficheiros e Som já tinham leitura própria; o Catálogo de APIs fica de fora); os valores (horas, durações, nomes, números) lêem-se sem modelo |
| Números das apps | Só a Saúde e o Treino registavam métricas, e o agente não as lia por pergunta | `dados.metrica.ler` responde sobre qualquer métrica registada; a Carteira (despesas) e as Tarefas (feitas) passam a registar |
| Barra do ecrã inicial e pesquisa | Reconheciam só frases exactas das ferramentas | Usam o mesmo encaminhador do chat |
| Código morto | 47 exportações sem uso | 28 retiradas (lista no fim) |

## Por app

Colunas: versão, ficheiros, linhas; ferramentas por risco (leitura/escrita/externa); intenções no catálogo; métricas registadas.

| App | Estado | Problemas encontrados | O que mudou | Proposta |
|---|---|---|---|---|
| agenda (1.0.3; 2 ficheiros; 649 linhas; 1/1/0; 1 intenção; 0 métricas) | Estável | "agenda" e "o que tenho hoje" eram respondidos por uma cópia no FDAIE (só o próximo evento) | Intenção para os eventos de hoje, amanhã e da semana | Juntar a leitura do próximo evento do FDAIE (`launcher/apps/assistant/agent.ts`, `nextEvent`) à ferramenta da Agenda |
| anime (1.0.2; 5; 1301; 2/0/0; 1; 0) | Estável | Só procura e abre; 13 exportações só usadas dentro do ficheiro | Intenção "procura o anime X" | **Para decidir:** juntar à Streaming como secção (mesmo padrão de procura e abertura, fontes de fora) |
| biblia (1.0.2; 4; 422; 2/0/0; 1; 0) | Estável | Cópia local de `fold` | `fold` central; intenção "lê João 3:16" | Nenhuma |
| carteira (1.0.2; 6; 1262; 2/1/0; 3; 1) | Estável | Sem métricas: o agente não sabia "quanto gastei"; cópia local de `fold` | Métrica `carteira.despesas`; intenções para despesa ("gastei 5 mil em almoço"), resumo e saldo; `fold` central | Métrica de receitas; Desfazer já existe na despesa registada |
| catalogo (1.0.2; 2; 313; 2/0/0; 0; 0) | Estável, pouco usada | Catálogo de APIs públicas: ferramenta de programador, sem uso para quem não programa | Nenhuma | **Para decidir:** retirar da lista pública das apps (manter só para o gerador de widgets, que lê o catálogo) |
| chat, Conversas (1.2.0; 41; 9025; 2/0/2; 3; 0) | Estável, a maior app | 7 funções sem uso; 87 exportações só usadas dentro do ficheiro; `media.ts` e `realtime.ts` fazem pedidos sem `http.ts` (envio de ficheiros e ligação ao vivo, justificado); cópias de `fold` | Retiradas `mediaAvailable`, `uploadSmall`, `nativeThumbnail`, `dropSessions`, `sameKey`, `knownCaps`, `e2eState`; intenções para enviar ("manda mensagem à Ana a dizer..."), ler e ver o que está por ler; pergunta pelo texto quando falta | Métrica de mensagens por ler; retirar as constantes sem uso (`KEY_B64_LENGTH`, `STATUS_MAX_ACTIVE`, `STATUS_BACKGROUNDS`, `WidgetKind`) depois de confirmar a documentação das Conversas |
| correio (1.0.2; 9; 1812; 1/0/1; 1; 0) | Estável | Envio só pelo modelo (o destino tem de ser um endereço) | Intenção para o resumo da caixa de entrada | Intenção de envio quando a frase traz um endereço completo |
| estudo (1.0.2; 6; 1819; 2/0/0; 1; 0) | Estável | 10 exportações só usadas dentro do ficheiro | Intenção "o que é X", "quem foi X" (resumo da Wikipédia em vez de resposta inventada) | **Para decidir:** juntar a procura de artigos com a Leitura numa app "Ler e estudar" |
| ficheiros (1.0.0; 5; 927; 2/0/0; 0; 0) | Estável | Cópia local de `fold` | `fold` central (as ferramentas já tinham leitura da frase) | Nenhuma |
| leitura (1.0.2; 6; 1187; 2/0/0; 1; 0) | Estável | Só procura e abre | Intenção "procura o livro X" | Ver estudo |
| mapas (1.0.4; 4; 821; 2/0/0; 2; 0) | Estável | `vendor/openlayers.ts` com 2 constantes de versão sem uso (servem de registo da versão) | Intenções para rota ("como chego ao aeroporto") e lugares ("farmácias perto de mim") | Nenhuma |
| motivacao (1.1.2; 4; 849; 2/1/0; 3; 0) | Estável | A frase do dia do FDAIE era outra lista, diferente da app | Intenções para a frase do dia, ver e escrever a intenção de hoje | Retirar a lista de frases do FDAIE (`QUOTES` em `packages/services/offline`) se só servir esse caminho |
| musica (1.0.3; 11; 2394; 2/5/0; 2; 0) | Estável | 10 exportações só usadas dentro do ficheiro | Intenções "toca música de X" e "o que está a tocar" | Métrica de minutos ouvidos |
| navegador (1.1.3; 6; 1005; 2/0/0; 1; 0) | Estável | `DOWNLOAD` em `packages/services/web/engine.ts` sem uso | Retirado; intenção "abre o site X" e "pesquisa na web por X" | Nenhuma |
| notas (1.0.2; 3; 825; 2/2/0; 2; 0) | Estável | Nenhum | Intenções "anota que..." e "procura nas notas" | Nenhuma |
| noticias (1.1.2; 5; 1675; 4/0/0; 3; 0) | Estável | `store.ts` faz pedidos sem `http.ts` (sem nova tentativa nem cache comum); 2 funções sem uso; cópia de `fold` | Retiradas `sourceById`, `isImportantAi`; `fold` central; intenções para principais, secção, IA e procura | Passar os pedidos RSS de `store.ts` para `http.ts`; ferramenta de escrita "guardar notícia" |
| pdf (1.1.2; 8; 2041; 1/1/0; 1; 0) | Estável | `forgetPdf` (compatibilidade antiga) e `readPdfBase64` sem uso; cópia de `fold` | Retiradas; `fold` central; intenção "os meus PDF" | Nenhuma |
| radio (1.0.3; 2; 423; 1/2/0; 1; 0) | Estável | "põe um alarme às 7" tocava a rádio (expressão gananciosa no chat) | Corrigido; intenção "toca a rádio X" | Nenhuma |
| relogio (1.0.0; 3; 852; 3/5/0; 8; 0) | Estável | Dois caminhos para alarmes e temporizadores (API do telefone e ferramentas do Relógio); cópias de `fold` | O agente usa as ferramentas do Relógio (Desfazer, dias, nome); `fold` central | **Para decidir:** retirar `set_alarm` e `set_timer` da API (`packages/core/api.ts`) e deixar as ligações `nothingapp://api` chamar o Relógio |
| saude (1.4.0; 40; 8818; 4/4/0; 8; 7) | Estável, a segunda maior | 62 exportações só usadas dentro do ficheiro | Intenções para água, jejum, humor e resumo do dia | Limpeza das exportações internas numa passagem própria |
| som (1.0.2; 3; 294; 1/1/0; 0; 0) | Estável | Nenhum | Nenhuma (os comandos "som graves" já tinham leitura da frase) | Nenhuma |
| store (1.0.3; 7; 1400; 2/0/0; 2; 0) | Estável | 16 exportações só usadas dentro do ficheiro | Intenções para actualizações e "procura a app X" | Nenhuma |
| streaming (1.0.2; 5; 2191; 2/0/0; 1; 0) | Estável | Só procura e abre | Intenção "procura o filme X" | Ver anime |
| tarefas (1.0.3; 6; 1268; 1/3/0; 3; 1) | Estável | Sem métricas; o FDAIE tem outra lista de tarefas própria | Métrica `tarefas.feitas`; intenções para listar, criar e concluir; `fold` central | **Para decidir:** uma só lista de tarefas (ver abaixo) |
| treino (2.0.0; 31; 4904; 4/1/0; 4; 4) | Em trabalho noutro ramo | 1 exportação sem uso (`sessionReps`) | Intenções para treino de hoje, começar, recordes e progressão (sem mexer na pasta) | Retirar `sessionReps` quando o trabalho em curso fechar |

## Serviços partilhados

| Serviço | Estado | O que mudou | Proposta |
|---|---|---|---|
| agente | Refeito o caminho rápido e o motor (ver docs/AGENTE.md) | `intencao.ts`, `slots.ts`, `dadosTools.ts`, `aquecer.ts` novos | Nenhuma |
| dados | Estável | `AREA` sem uso retirado | Nenhuma |
| gerador | Estável | `useEspecDaInstancia` sem uso retirado | Nenhuma |
| media | Estável | `DownGlyph` sem uso retirado | Nenhuma |
| pdf, web | Estáveis | Funções sem uso retiradas | Nenhuma |
| productivity/shared, dados/format | Duas famílias de formatação de datas e números | Nenhuma | Uma só (`packages/core/datas.ts`): há 77 chamadas a `toLocale...('pt-PT')` espalhadas |
| core (learn, nav, preview, registry, schema, security, telemetry, vision) | Estável | 11 funções sem uso retiradas | Nenhuma |

## Propostas para o Rui decidir

1. **Uma só lista de tarefas.** O FDAIE guarda tarefas próprias (`assistant:tasks`, comandos "tarefa X" e "tarefas", ferramentas `telefone.add_task` e `fdaie.tarefas`) separadas da app Tarefas. Proposta: os comandos do FDAIE passam a escrever e ler na app Tarefas, e a lista do FDAIE é migrada uma vez. Muda o que a pessoa vê no chat, por isso fica para decisão.
2. **Anime dentro da Streaming.** Mesma forma (procurar e abrir fontes de fora), menos uma app para manter e publicar.
3. **Catálogo de APIs fora da lista pública.** Serve programadores e o gerador de widgets; para o utilizador comum é ruído na gaveta.
4. **Estudo e Leitura juntos.** Procura de artigos e de livros com o mesmo leitor.
5. **Alarmes e temporizadores só pelo Relógio** na API do telefone.
6. **Pedidos RSS das Notícias por `http.ts`.**
7. **Partilha num só ajudante.** 24 ficheiros chamam `Share.share` directamente, cada um com o seu formato de texto.

## Exportações retiradas

`packages/core`: `getKeepQueryText`, `chipWeight`, `deletePattern` (learn), `useScreenActive` (nav), `getCapability` (preview), `getAllModules` (registry), `areaTables` (schema), `getPolicy`, `isPolicyReady` (security), `clearQueue` (telemetry), `visionState` (vision).
`packages/services`: `AREA` (dados/store), `useEspecDaInstancia` (gerador/store), `forgetPdf`, `readPdfBase64` (pdf/native), `DOWNLOAD` (web/engine), `DownGlyph` (media/audioUi).
`apps`: `mediaAvailable`, `uploadSmall`, `nativeThumbnail` (chat/media), `dropSessions`, `sameKey` (chat/ratchet), `knownCaps` (chat/backend), `e2eState` (chat/e2e), `sourceById` (noticias/feeds), `isImportantAi` (noticias/rss).
`launcher`: `agentBusyNow` (agentico/store), `alturaDoPainel` (gerador/GeneratedWidget).

Ficaram por retirar, por estarem em pastas de outros trabalhos em curso: `lastWallResult` (core/wallpaper), `receitaGuardada` (core/fundos), `tomIntermedio` (core/temas), `systemShadeAvailable` (services/central), `PressScale`, `MotionPref`, `getMotionPref`, `setMotionPref`, `EASE_DRAWER`, `useReaderTextStyle` (ui), `hasWidget` (launcher/home), `sessionReps` (treino).
