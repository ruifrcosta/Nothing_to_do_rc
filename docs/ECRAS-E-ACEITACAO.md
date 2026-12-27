# Inventário de ecrãs e critérios de aceitação

Data: 26/12/2026. Fonte: mapas screens de apps/*/index.tsx, resolveScreen em launcher/screens.tsx e src/central.tsx. Outros agentes estão a alterar o código em paralelo; este inventário reflecte o repositório à hora da leitura.

## Como ler os estados

Carregamento, Vazio e Erro indicam se o módulo usa os componentes partilhados Loading (ou puxar para actualizar), EmptyState e ErrorState com Tentar de novo. A verificação foi feita por pesquisa no código do módulo, não ecrã a ecrã no aparelho. "Não aplicável" quer dizer que os dados são só locais e não há pedido de rede que possa falhar.

## 1. Ecrãs do NOTHING (launcher/screens.tsx, packages/services/central.tsx)

| Ecrã | Rota | Propósito | Carregamento | Vazio | Erro |
|---|---|---|---|---|---|
| Início | home | Ecrã inicial em seis estilos (widgets, inteligente, grelha, minimal, páginas, painel), edição de widgets e páginas, aviso para tornar o NOTHING ecrã inicial, aviso de actualização | Sim | Por verificar | Fronteira de erro do App |
| Gaveta de apps | apps (launcher/home/drawer.tsx) | Apps do telefone e do NOTHING, separadores, pastas, apps ocultas, duplicados, ordenação A a Z, uso e recentes | Sim | Sim | Fronteira de erro do App |
| Pesquisa | search | Pesquisa global nas apps do telefone e nos módulos | Por verificar | Por verificar | Fronteira de erro do App |
| Definições | settings, com secções aparencia, fundo, inicio, bloqueio, notificacoes, desempenho, privacidade, copia, assistente, sobre | Todas as preferências, registo de erros, cópia de segurança, actualizações | Não aplicável | Não aplicável | Registo de erros próprio |
| Central | central (CentralPanel) | Notificações agrupadas por app e central de controlo com mosaicos, brilho, volume e média | Não aplicável | Sim | Cartão de acesso às notificações quando falta a autorização |
| Leitor reduzido | MiniPlayer (sobreposto) | Controlo da música a tocar | Não aplicável | Não aplicável | Não aplicável |
| Ecrã inexistente | NotFound | Rota sem ecrã | Não aplicável | Não aplicável | Mensagem fixa |

## 2. Ecrãs dos módulos

| Módulo | Ecrãs (id: função) | Propósito | Carregamento | Vazio | Erro |
|---|---|---|---|---|---|
| FDAIE (assistant) | index: conversa; control: controlo do telefone; voice: modo de voz; voz: definições de voz; models: modelos no telefone | Assistente no telefone, rotinas, memória, acções, controlo por acessibilidade | Sim | Sim | Mensagens próprias no chat; ErrorState não usado |
| Música (audio) | index, player, album, playlist, artist, podcast, livro, biblioteca, lista, tops, dzartist, dzalbum, definicoes | Música livre, amostras, podcasts, audiolivros, biblioteca local e listas | Sim | Sim | Sim |
| Rádio (music) | index | Estações do Radio Browser e favoritos | Sim | Sim | Sim |
| Filmes e séries (streaming) | index, film, show, tmdb, definicoes | Filmes de licença livre, séries do TVmaze, TMDB opcional, leitor flutuante | Sim | Sim | Sim |
| Anime e manga (anime) | index, ficha | AniList, Jikan, Kitsu e MangaDex | Sim | Sim | Sim |
| Leitura (reading) | index, book, article, offline, texto | Livros de domínio público, Wikipedia, leituras offline | Sim | Sim | Sim |
| Bíblia (bible) | index, book, chapter | Almeida 1911, versículo do dia offline | Sim | Sim | Sim |
| Notícias (news) | index, article | Feeds RSS de Angola, Portugal e Brasil | Sim | Sim | Sim |
| Motivação (motivation) | index | Frases em português, colecção offline | Não aplicável | Sim | Não aplicável |
| Mapas (maps) | index, place | Mapa em ecrã inteiro (MapLibre e OpenFreeMap), lugares, percursos, tempo | Sim | Sim | Sim |
| Calendário (calendar) | index | Eventos do aparelho num mês em pontos, criar eventos | Sim | Sim | Sim |
| Navegador (browser) | index | Separadores, privado, modo de leitura, procurar na página, transferências | Sim | Sim | Estado de falha próprio da página; ErrorState não usado |
| Correio (mail) | index, message, compose, setup, folders, list, drafts, accounts, avisos | Contas IMAP e SMTP reais, caixa unificada, rascunhos | Sim | Sim | Sim |
| Conversas (chat) | index, conversation, room, new, group, account, delete | Conversas entre pessoas (Neon), caixa de saída sem rede | Sim | Sim | Sim |
| APIs (catalog) | index, category, api | Catálogo public-apis com instantâneo offline | Sim | Sim | Recua para o instantâneo; ErrorState não usado |
| Temas (ponto) | index (separadores Início, Bloqueio, Teclado, Ponto) | Temas prontos, bloqueio, temas de teclado | Sim | Sim | Não aplicável |
| Centro de som (sound) | index | Equalizador e predefinições do Android | Não aplicável | Sim | Sim |
| Tarefas (tasks) | index, editar, listas | Tarefas com listas, prioridades, repetição e lembretes no calendário | Sim | Sim | Não aplicável (dados locais); falha do lembrete mostrada em texto |
| Notas (notes) | index, ver, editar, pastas | Notas com pastas, etiquetas e listas de verificação | Sim | Sim | Não aplicável |
| Carteira (wallet) | index, movimento, movimentos, conta, orcamentos, fixas, relatorios, cambio | Contas, movimentos, orçamentos, despesas fixas, relatórios, câmbio | Sim | Sim | Câmbio mostra texto de erro e taxas guardadas; ErrorState não usado |
| PDF (pdf) | index, novo | Criar PDF a partir de texto, notas, tarefas, carteira e treino | Não aplicável | Sim | Aviso quando falta a função nativa |
| Treino (workout) | index, agora, resumo, rotina, plano, progresso, treino, evolucao, session, exercise, biblioteca, livre | Planos, sessão guiada, progresso, biblioteca free-exercise-db | Sim | Sim | Sim |
| Bem-estar (wellbeing) | Em construção por outro agente; ainda não registado em apps/index.ts | Hábitos, água e lembretes | Por verificar | Por verificar | Por verificar |

Cada ecrã de módulo corre dentro da fronteira de erro do App.tsx (Boundary por módulo), que regista o erro em packages/core/errors.ts e mostra um ecrã de recurso em vez de fechar a app.

## 3. Critérios de aceitação

Estados: Implementado (no código e coberto por testes ou verificável fora do aparelho), Implementado por verificar no aparelho, Limitado pelo sistema, Por fazer.

| Área | Critério | Estado | Evidência ou motivo |
|---|---|---|---|
| Launcher | O NOTHING aparece na escolha de ecrã inicial do Android | Implementado por verificar no aparelho | plugins/withLauncher.js (HOME e DEFAULT) |
| Launcher | Ser ecrã inicial predefinido no Huawei chinês | Limitado pelo sistema | Bloqueio da Huawei desde o EMUI 9 (docs/HUAWEI.md) |
| Launcher | Gaveta com pastas, apps ocultas, duplicados e ordenação | Implementado por verificar no aparelho | packages/core/launcher.ts, launcher/home/drawer.tsx |
| Launcher | Animação ao levantar a gaveta | Implementado por verificar no aparelho | launcher/home/drawer.tsx, packages/ui/motion.ts |
| Performance | Voltar ao início sem recarregar o JavaScript | Implementado por verificar no aparelho | singleTask, configChanges alargado |
| Performance | Reduzir animações em aparelhos lentos ou com poupança de energia | Implementado por verificar no aparelho | motion.ts mede fotogramas e lê a poupança de energia |
| Performance | Medição de arranque e de memória no Mate 60 | Por fazer | Sem medição registada |
| Widgets | Widgets no início com dados reais, mover, redimensionar e remover | Implementado por verificar no aparelho | launcher/home/widgets.tsx (pegas de redimensionar em células) |
| Widgets | Widgets Android do NOTHING no ecrã de outro launcher | Implementado por verificar no aparelho | Cinco AppWidgetProvider no manifesto |
| Widgets | Alojar widgets de outras apps no início do NOTHING | Por fazer | Nenhum AppWidgetHost no módulo Kotlin; passos em docs/REFERENCIAS.md, secção 2 |
| Wallpapers | Temas prontos com fundo de início e bloqueio | Implementado (campos e ficheiros testados) | __tests__/temas.test.ts |
| Wallpapers | Fundo animado próprio | Implementado por verificar no aparelho | PontoWallpaper (WallpaperService) |
| Wallpapers | Ecrã de bloqueio seguro próprio | Limitado pelo sistema | O Android não deixa substituir o bloqueio seguro (docs/REFERENCIAS.md, secção 3) |
| Assistente | Comandos locais, vários pedidos numa frase, memória e rotinas | Implementado | __tests__/assistente.test.ts |
| Assistente | Acções de controlo do telefone recusadas a ligações externas | Implementado | __tests__/api.test.ts |
| Assistente | Modelo no telefone sem servidor | Implementado por verificar no aparelho | llama.rn, packages/core/llm.ts |
| Assistente | Controlar apps por acessibilidade com confirmação em botões arriscados | Implementado por verificar no aparelho | PontoAccessibility.kt, isRisky testado |
| Notificações | Lista agrupada por app, abrir e dispensar | Implementado por verificar no aparelho | packages/services/central.tsx, MediaListener |
| Notificações | Funciona sem acesso às notificações | Implementado | Cartão que explica e abre a autorização |
| Central de controlo | Mosaicos editáveis, brilho, volume, média | Implementado por verificar no aparelho | packages/services/central.tsx (TileGrid, TileEditor, BigSlider, MediaCard) |
| Central de controlo | Substituir o painel do sistema | Limitado pelo sistema | Apps normais não substituem a barra de estado; há mosaicos nas Definições rápidas |
| Settings | Todas as preferências guardadas e restauráveis | Implementado por verificar no aparelho | Secção Cópia de segurança |
| Settings | Registo dos últimos 30 erros | Implementado | __tests__/errors.test.ts |
| Animações | Respeitar a redução de movimento do sistema | Implementado por verificar no aparelho | motion.ts (reduceMotionChanged) |
| Animações | Ícones hairline animados | Implementado por verificar no aparelho | packages/ui/hairline.tsx |
| Offline | Conteúdo útil sem rede (frases, versículos, leituras) | Implementado | packages/services/offline.ts |
| Offline | Última resposta guardada quando a fonte falha | Implementado | packages/core/http.ts (getCached), docs/MATRIZ-APIS.md |
| Offline | Tarefas, notas e carteira só no telefone | Implementado | Testes de produtividade e carteira |
| Segurança | Nenhuma chave de API no código | Implementado | Chaves opcionais escritas pela pessoa nas Definições |
| Segurança | Controlo do telefone não escreve palavras-passe e respeita a lista de bloqueio | Implementado por verificar no aparelho | resultText testado; regras em PontoAccessibility.kt |
| Segurança | Carteira não liga a bancos nem faz pagamentos | Implementado | apps/carteira/store.ts |

## 4. Por fazer a seguir

- Percorrer cada ecrã no aparelho com rede, sem rede e com lista vazia, e marcar a coluna correspondente.
- Medir arranque, regresso ao início e memória no Mate 60 e num Samsung.
- Implementar o alojamento de widgets de terceiros no início (AppWidgetHost no módulo ponto).
