<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/logo-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/logo-claro.svg">
  <img src=".github/readme/logo-escuro.svg" alt="Logótipo do FDAIE OS: a palavra FDAIE e as três barras vermelhas" width="96">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/hero-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/hero-claro.svg">
  <img src=".github/readme/hero-escuro.svg" alt="FDAIE OS. Ecrã inicial para Android e 27 apps, com o agente FDAIE no telefone. Think. Engineer. Execute." width="100%">
</picture>

<br>

<a href="https://github.com/ruifrcosta/Nothing_to_do_rc/releases/latest/download/nothing.apk">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/botao-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/botao-claro.svg">
  <img src=".github/readme/botao-escuro.svg" alt="Descarregar o APK do FDAIE OS" width="420">
</picture>
</a>

<p><a href="https://github.com/ruifrcosta/Nothing_to_do_rc/releases/latest/download/nothing.apk">Descarregar nothing.apk</a> &nbsp;&nbsp; <a href="https://github.com/ruifrcosta/Nothing_to_do_rc/releases">Todas as versões</a> &nbsp;&nbsp; <a href="#distribuicao">Como instalar</a> &nbsp;&nbsp; <a href="LICENSE">Licença MIT</a></p>

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/numeros-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/numeros-claro.svg">
  <img src=".github/readme/numeros-escuro.svg" alt="27 apps, mais de 2000 testes automáticos, 46 temas, licença MIT" width="100%">
</picture>

O FDAIE OS é um ecrã inicial para Android com 27 apps próprias, um agente que corre no telefone e uma identidade visual única. É um projecto de código aberto de Rui Costa, com a licença MIT. Este README descreve o que o projecto é, como está feito, o que funciona, o que falta e para onde vai. Estado a 1 de Janeiro de 2027.

**Índice:** [Conceito](#conceito), [O que o distingue](#distingue), [Estado actual](#estado), [Apps](#apps), [Arquitectura](#arquitectura), [Dependências](#dependencias), [Backend](#backend), [Distribuição](#distribuicao), [Problemas conhecidos](#problemas), [Roteiro](#roteiro), [Desenvolvimento](#desenvolvimento).

<a name="conceito"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-conceito-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-conceito-claro.svg">
  <img src=".github/readme/titulo-conceito-escuro.svg" alt="01 Conceito" width="100%">
</picture>

**O que é.** Um launcher que substitui o ecrã inicial do Android e junta as apps instaladas às 27 apps do FDAIE OS: agenda, tarefas, notas, relógio, correio, carteira, música, rádio, filmes, leitura, estudo, saúde, treino, família, conversas cifradas, mapas, ficheiros e outras. Cada app é também uma app Android verdadeira, com tarefa própria nos Recentes, e pode ser instalada sozinha.

**O agente FDAIE.** Percebe pedidos em português, divide-os em passos e usa as ferramentas que cada app regista ("põe um alarme às 7", "quanto gastei este mês", "manda à Ana que já saí"). Corre no telefone: primeiro com regras, sem modelo; quando é preciso, com um modelo de linguagem local (llama.cpp). A conversa e a memória não saem do aparelho.

**FDE/AI.** O nome vem de Forward Deployed AI Engineering: engenharia de IA posta a trabalhar onde a pessoa está, no próprio aparelho, e não num servidor distante. A marca define o aspecto: preto, osso e um vermelho, a letra FDAIE própria e as três barras ([docs/os/IDENTIDADE-FDAIE.md](docs/os/IDENTIDADE-FDAIE.md)).

**Para quem.** Para quem quer um telefone Android sem publicidade, com os dados no aparelho, um assistente que age sem enviar a conversa para a nuvem e apps que funcionam sem conta. Escrito em português de Angola, com atenção a Angola: notícias angolanas, câmbio com o kwanza, intenções do agente com variantes de Angola, Portugal e Brasil, e telefones sem serviços Google.

**Finalidade.** Passo a passo: primeiro um launcher estável no Android de origem; depois uma ROM própria (o FDAIE OS como sistema operativo, sobre LineageOS); depois tablet e computador. O plano técnico está em [docs/os/FDAIE-OS.md](docs/os/FDAIE-OS.md).

<a name="distingue"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-distingue-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-distingue-claro.svg">
  <img src=".github/readme/titulo-distingue-escuro.svg" alt="02 O que o distingue" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/destaques-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/destaques-claro.svg">
  <img src=".github/readme/destaques-escuro.svg" alt="Destaques: Personalizar, letra FDAIE, centro próprio, apps como apps reais, agente local, Família com consentimento, teclado e fundos animados." width="100%">
</picture>

A maior parte dos launchers muda a forma do ecrã inicial e deixa o resto ao sistema e às apps de terceiros. O FDAIE OS junta no mesmo projecto o ecrã inicial, as apps do dia a dia, o agente, o teclado e o centro de notificações, com o mesmo desenho e as mesmas regras de privacidade.

| | FDAIE OS | Nothing Launcher | Niagara | Nova | Lawnchair | Samsung One UI Home | iOS |
|---|---|---|---|---|---|---|---|
| Código aberto | Sim, MIT | Não | Não | Não | Sim, Apache-2.0 | Não | Não |
| Onde corre | Android 8 ou superior, por APK | Telefones Nothing | Android, pela Play Store | Android, pela Play Store | Android | Telefones Samsung | iPhone, sem trocar o ecrã inicial |
| Custo | Gratuito, sem publicidade | Incluído no telefone | Gratuito, com versão Pro paga | Gratuito, com Nova Prime paga | Gratuito | Incluído no telefone | Incluído no telefone |
| O que traz | Launcher, 27 apps, agente, teclado, centro de notificações, relógio Wear OS | Launcher | Launcher | Launcher | Launcher | Launcher do sistema | Sistema completo |

O que é próprio do FDAIE OS, e se pode verificar neste repositório:

- **Agente que age nas apps, no telefone.** Intenções em português sem modelo, índice local das notas, tarefas, agenda e despesas, e modelo local só quando preciso. Cada passo tem nível de risco; o que chega a outra pessoa ou gasta dinheiro pára num cartão de confirmação. A avaliação corre 150 pedidos realistas em cada compilação ([docs/AGENTE.md](docs/AGENTE.md)).
- **Apps que funcionam sozinhas ou dentro do launcher.** O mesmo código dá o launcher e 27 APK autónomos, com pacotes JavaScript de 2,5 a 5 MB e versão própria ([docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)).
- **Família com consentimento.** Nada é partilhado sem a pessoa aceitar no próprio telefone, função a função, sem modo invisível e com cifra ponta a ponta ([docs/FAMILIA.md](docs/FAMILIA.md)).
- **Fontes legais.** Só APIs públicas documentadas, domínio público e serviços oficiais. Pedidos como extrair áudio do YouTube ou IPTV agregado foram recusados por escrito ([docs/MUSICA.md](docs/MUSICA.md)). Quando falta uma app externa, o FDAIE OS abre a loja oficial, nunca simula uma instalação.
- **Um só ecrã para o aspecto.** Tema, cor, letra, fundo, ícones, widgets, disposição, teclado e centro no Personalizar, com pré-visualização verdadeira e Desfazer ([docs/PERSONALIZAR.md](docs/PERSONALIZAR.md)).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/principios-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/principios-claro.svg">
  <img src=".github/readme/principios-escuro.svg" alt="Princípios: privacidade, agente no telefone, código aberto e fontes legais." width="100%">
</picture>

<a name="estado"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-estado-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-estado-claro.svg">
  <img src=".github/readme/titulo-estado-escuro.svg" alt="03 Estado actual" width="100%">
</picture>

| Medida | Valor |
|---|---|
| Launcher | v1.0.46, publicado a 31/12/2026 (cada envio para `main` publica a versão seguinte) |
| Apps | 27, cada uma com versão própria; 26 com lançamento autónomo publicado |
| Testes | 127 ficheiros, 2067 testes, todos a passar (`npm test -- --ci`, 01/01/2027) |
| Temas e fundos | 46 temas, 10 fundos gerados no telefone e 4 animados, 15 disposições do ecrã inicial |
| Código | TypeScript (cerca de 113 mil linhas), Kotlin (27 mil), SQL e Python |
| Língua | Interface em português de Angola; fichas das lojas em pt-PT e en-US |
| Aparelhos | Android 8.0 ou superior, processadores armeabi-v7a e arm64-v8a |

| Área | Feito | Só em parte | Por testar no telefone |
|---|---|---|---|
| Launcher | Ecrã inicial, gaveta por categorias, Personalizar, centro próprio, apps como tarefas, teclado, bloqueio de anúncios | Análise do diagnóstico no servidor (migração 007) | Arrastar widgets, gaveta com 200 apps, tempo de abertura do Personalizar, ecrã dividido |
| Agente | Caminho rápido, índice local, modelo local, regras de segurança, avaliação de 150 pedidos | | Velocidade do modelo num gama média; Qwen3.5 2B |
| Apps sem servidor | Saúde, Treino, Notas, Tarefas, Carteira, Bíblia, Leitura, Notícias, Rádio, Filmes, Anime, Estudo, Motivação, Navegador, Loja, APIs | Mapas 2.1 com satélite e relevo por confirmar no telefone; trânsito da comunidade à espera da migração 014; preços da comunidade e imóveis à espera da 015 | Correio, Ficheiros, Relógio, Centro de som, PDF, Agenda |
| Apps com servidor | Música com fontes abertas directas | Conversas sem cifra no servidor até à migração 006; Família e rankings da Academia à espera das migrações 012 e 013 | Conversas com conta, Família em segundo plano |
| Outras peças | NOTHING Watch (Wear OS), overlays do FDAIE OS | Sincronização opcional, sem cifra ponta a ponta | Relógio com o telefone; overlays só numa ROM |

Tabelas completas, com a fonte de cada linha, em [docs/ESTADO.md](docs/ESTADO.md).

<a name="apps"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-apps-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-apps-claro.svg">
  <img src=".github/readme/titulo-apps-escuro.svg" alt="04 Apps" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/apps-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/apps-claro.svg">
  <img src=".github/readme/apps-escuro.svg" alt="As 27 apps do FDAIE OS, em seis grupos" width="100%">
</picture>

Cada app vive em `apps/<pasta>`, com o pacote `@nothing/app-<pasta>`, e compila sozinha como `com.osam.nothing.<pasta>`. Versões lidas de `apps/*/package.json` a 01/01/2027.

<details>
<summary>As 27 apps: módulo, versão, funções, fontes e licenças</summary>
<br>

| App | Pasta e módulo | Versão | O que faz | Fontes de dados e licenças |
|---|---|---|---|---|
| Academia FDAIE | `academia`, `academy` | 1.0.0 | Jogos curtos de compatibilidades, arquitectura, agentes, diagnóstico e raciocínio; revisão espaçada (FSRS), rankings Glicko-2, Treinador | Conteúdo próprio; pesos do FSRS-5 (MIT); rankings no Neon, por activar |
| Agenda | `agenda`, `calendar` | 1.1.0 | Calendário do telefone e eventos locais | Calendário do aparelho; nada sai do telefone |
| Anime e manga | `anime`, `anime` | 1.2.0 | Fichas, temporadas e ligações para os serviços oficiais | AniList, Jikan, Kitsu, MangaDex (metadados); episódios só de canais oficiais |
| Bíblia | `biblia`, `bible` | 1.1.0 | Leitura, versículo do dia, planos de leitura | bible-api.com, Almeida 1911 (domínio público) |
| Carteira | `carteira`, `wallet` | 1.1.0 | Cartões, recibos, despesas e receitas no telefone | Câmbio: open.er-api.com e Frankfurter |
| APIs | `catalogo`, `catalog` | 1.1.0 | Catálogo das APIs públicas; fora da gaveta, usado pelo gerador de widgets | public-apis (MIT), instantâneo diário |
| Conversas | `chat`, `chat` | 1.3.0 | Mensagens entre pessoas, grupos, Cofre, Perto de mim; cifra ponta a ponta com sigilo futuro pronta na app, inactiva até o servidor ter a migração 006 (a app avisa na lista e em cada conversa) | Neon Auth, Data API, Realtime; TweetNaCl (Unlicense) |
| Correio | `correio`, `mail` | 1.1.0 | Contas IMAP e SMTP reais | Servidores da pessoa; JavaMail para Android |
| Estudo | `estudo`, `study` | 1.1.0 | Artigos científicos abertos, cartões de repetição espaçada, modelo FDAIE | OpenAlex, arXiv, Europe PMC, Wikipedia (CC BY-SA) |
| Família | `familia`, `family` | 1.1.0 | Localização, lugares, tempo de ecrã e limites para crianças, tudo aceite por cada membro | Neon com cifra ponta a ponta (migração 012 por aplicar) |
| Ficheiros | `ficheiros`, `files` e `gallery` | 1.1.0 | Fotografias, vídeos, áudio, documentos, transferências e lixo | Armazenamento do telefone |
| Leitura | `leitura`, `reading` | 1.1.0 | Livros e textos de domínio público, com posição guardada | Gutendex, Open Library, Wikisource, Standard Ebooks, LibriVox |
| Mapas | `mapas`, `maps` | 2.1.0 | Mapa vectorial até ao nível 24, rotas com alternativas e várias paragens, navegação por voz, mapas sem rede, relatos e trânsito da comunidade com consentimento; Procurar para comprar ("quero comprar carne": lojas perto, horário e intervalo de preços da comunidade, nunca inventado), camadas de lazer, empresas e segurança, protótipo de imóveis; algoritmos em Python (py/mapas) | OpenFreeMap e OpenStreetMap (ODbL), Nominatim, Overpass, OSRM, NASA GIBS, EOX Sentinel-2 (CC BY-NC-SA), Terrarium, Open-Meteo (CC BY 4.0), Open Prices (ODbL) |
| Motivação | `motivacao`, `motivation` | 1.2.0 | Frase e intenção do dia, biblioteca com pesquisa | ZenQuotes, com atribuição |
| Música | `musica`, `audio` | 1.2.0 | Música aberta, biblioteca local, transferências com licença, leitor | Audius, Jamendo, Internet Archive, ccMixter, LibriVox, podcasts; Deezer só amostras |
| Navegador | `navegador`, `browser` | 1.2.0 | Navegador interno com separadores, leitor de vídeo e bloqueio de anúncios | Páginas abertas pela pessoa |
| Notas | `notas`, `notes` | 1.1.0 | Notas com pastas, etiquetas e anexos | Só no telefone |
| Notícias | `noticias`, `news` | 1.2.0 | Notícias por tema, com fontes angolanas | RSS de O País, Notícias de Angola, RTP e outros; Hacker News; Spaceflight News |
| PDF | `pdf`, `pdf` | 1.2.0 | Leitor nativo, criar, anotar e assinar PDF | Ficheiros do telefone |
| Rádio | `radio`, `music` | 1.1.0 | Rádios de todo o mundo, favoritas | Radio Browser (domínio público) |
| Relógio | `relogio`, `clock` | 1.1.0 | Alarmes, temporizador, cronómetro e relógio mundial, sem outra app | Só no telefone |
| Saúde | `saude`, `health-today`, `health`, `fasting`, `wellbeing`, `calories` | 1.5.0 | Saúde Hoje, jejum, bem-estar, hábitos e calorias; ligação ao relógio | Health Connect; no launcher, fotografia da refeição analisada por um modelo de visão local |
| Centro de som | `som`, `sound` | 1.1.0 | Volumes, modos, equalizador com perfis | Só no telefone |
| Loja FDAIE | `store`, `store` | 1.1.0 | Apps livres e apps do FDAIE OS, com verificação SHA-256 | Lançamentos do GitHub, F-Droid |
| Filmes e séries | `streaming`, `streaming` | 1.1.0 | Filmes de domínio público no leitor próprio, séries e canais oficiais | Internet Archive, Wikimedia Commons, NASA, TVmaze (CC BY-SA), Blender Studio (CC BY); TMDB opcional |
| Tarefas | `tarefas`, `tasks` | 1.1.0 | Tarefas com prazos, listas e lembretes | Só no telefone |
| Treino | `treino`, `workout` | 2.1.0 | Planos por objectivo, sessão guiada, recordes, progressão, treinador | free-exercise-db (Unlicense) |

Todas as fontes, limites e termos: [docs/MATRIZ-APIS.md](docs/MATRIZ-APIS.md). As fontes de cada app aparecem também nas Definições da app, em Fontes e licenças.

</details>

<a name="arquitectura"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-arquitectura-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-arquitectura-claro.svg">
  <img src=".github/readme/titulo-arquitectura-escuro.svg" alt="05 Arquitectura" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/arquitectura-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/arquitectura-claro.svg">
  <img src=".github/readme/arquitectura-escuro.svg" alt="Arquitectura do FDAIE OS: camadas do launcher ao Android e serviços fora do telefone" width="100%">
</picture>

Um monorepo com workspaces npm, em Expo SDK 58, React Native 0.88, React 19 e TypeScript. A navegação é uma pilha própria (`packages/core/nav.tsx`), sem Expo Router, para a pré-visualização web funcionar numa só página.

**Camadas e regras.** Cada camada só importa as de baixo e uma app nunca importa outra. O teste `__tests__/arquitectura.test.ts` falha a compilação quando uma regra é quebrada.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/camadas-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/camadas-claro.svg">
  <img src=".github/readme/camadas-escuro.svg" alt="Regras de dependência entre native, core, ui, services, apps e launcher" width="100%">
</picture>

Outras regras verificadas em cada compilação: pedidos HTTP só por `packages/core/http.ts` (tempo limite, nova tentativa, cache), interface só pelo sistema de desenho (`node scripts/ui-auditoria.mjs` falha com cores, letras ou espaços escritos à mão), apps autónomas sem ficheiros do launcher (`scripts/verificar-autonomas.mjs`), e fichas das lojas sem travessões nem grafias do Acordo de 1990. As regras para quem escreve código estão em [AGENTS.md](AGENTS.md).

**Apps autónomas.** Com `NOTHING_APP=<pasta>`, o `app.config.js` muda o nome, o pacote, a versão e o ícone, e o `metro.config.js` faz duas trocas: `./launcher/shell` passa a `solo/shell.tsx` e `nothing-solo-app` passa a `apps/<pasta>`. O plugin `plugins/withSolo.js` retira do Android o ecrã inicial, os widgets, o teclado, a acessibilidade e o modelo local.

| | Launcher (`nothing.apk`) | App autónoma (`nothing-<app>.apk`) |
|---|---|---|
| Ecrã inicial, gaveta, Recentes, centro, Personalizar | Sim | Não |
| Agente FDAIE e modelo local | Sim | Não; a app liga ao launcher quando está instalado |
| Módulos | Todos | Só os da app (`nothing.modulos` no `package.json`) |
| Definições | Do launcher | Próprias: tema, actualizações com SHA-256, privacidade, fontes e licenças |
| Tamanho do pacote JavaScript | Cerca de 9,5 MB | 2,5 a 5 MB |

**Apps como tarefas do Android.** No launcher, cada app com `"autonoma": true` abre numa actividade própria, gerada por `plugins/withAppTasks.js`: cartão nos Recentes, ícone próprio, voltar que sai da app. Todas partilham o mesmo JavaScript, uma superfície React por app no mesmo anfitrião. Com a versão autónoma instalada, `go()` abre essa ([docs/APPS-REAIS.md](docs/APPS-REAIS.md)).

**Agente.** Tudo corre no telefone. As apps registam ferramentas em `apps/<pasta>/tools.ts` (leitura, escrita ou externa, com Desfazer) e métricas com `registerMetric`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/agente-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/agente-claro.svg">
  <img src=".github/readme/agente-escuro.svg" alt="Fluxo do agente FDAIE: pedido, decisão do turno, caminho rápido, índice local ou modelo, regras de segurança, ferramentas, resposta" width="100%">
</picture>

- **Encaminhador** (`packages/services/agente/turno.ts`, `intencao.ts`, `slots.ts`): pergunta pendente, recusas (pagamentos, criptomoedas, apostas), perfil, contas, seguimentos e correcções, depois intenções em português com horas, durações, números e nomes lidos sem modelo.
- **Motor** (`runtime.ts`, `planner.ts`, `step.ts`): plano numa só chamada ou ciclo de pensar e agir, até 6 passos, com JSON restrito às ferramentas oferecidas.
- **Memória e índice** (`perfil.ts`, `indice.ts`): só o que a pessoa diz sobre si, visível e apagável; índice BM25 local sobre os dados das apps.
- **Modelo local** (`packages/core/llm.ts`): llama.cpp pelo llama.rn, modelos GGUF Q4_K_M (Qwen2.5, Qwen3.5, Gemma 3, Llama 3.2, SmolLM2, Phi-4 mini) descarregados a pedido da Hugging Face. Fica 4 minutos em memória sem uso. Comparação com outros motores em [docs/RUNTIMES-IA.md](docs/RUNTIMES-IA.md).

**Dados.** Tudo o que é da pessoa fica no telefone: SQLite (`expo-sqlite`, `packages/core/db.ts`) e AsyncStorage (`packages/core/storage.ts`). A camada de dados (`packages/services/dados`) regista métricas, calcula tendências, previsões e correlações com modelos estatísticos em TypeScript puro, e faz auto-análise com modo seguro reversível por app ([docs/DADOS.md](docs/DADOS.md)). A sincronização com o Neon é opcional e vem desligada.

**Tema e Personalizar.** Temas por tokens (`packages/core/temas`), letra por papéis (`letra.ts`), motivos da marca só por `@nothing/ui/marca`. O Personalizar trabalha sobre um rascunho e só aplica no fim, com Desfazer; a lógica pura está em `packages/core/personalizar`. O mesmo tema chega ao centro e ao teclado nativos.

**Segurança.**

- **Conversas**: acordo inicial ao estilo X3DH, catraca dupla nas conversas a dois e chaves de remetente nos grupos, com TweetNaCl (X25519, Ed25519, XSalsa20-Poly1305) e HKDF. Anexos cifrados aos blocos no telefone antes de subir. Para o servidor, uma reacção é igual a uma mensagem ([docs/CONVERSAS.md](docs/CONVERSAS.md)).
- **Família**: consentimento por função, dado no telefone de quem partilha, com pausa e retirada a qualquer momento; dados cifrados ponta a ponta; sem modo invisível; as funções de criança só existem para crianças, também no servidor.
- **Servidor**: cada pedido leva o JWT da pessoa (Neon Auth) e a RLS decide o que vê; nenhuma palavra-passe da base chega ao telefone. O tempo real usa consultas seladas por uma função que verifica o JWT:

```mermaid
sequenceDiagram
    participant App as App Conversas
    participant Auth as Neon Auth
    participant F as Função chatrt
    participant RT as Neon Realtime
    participant API as Data API com RLS
    App->>Auth: entrar com código por email ou palavra-passe
    Auth-->>App: JWT de 15 minutos
    App->>F: POST /seal com o JWT
    F-->>App: consulta selada ao feed da própria pessoa, cerca de 60 s
    App->>RT: subscrever a consulta selada
    RT-->>App: o contador da conversa mudou
    App->>API: ler as mensagens com o JWT
    API-->>App: só as linhas que a RLS deixa ver
```

- **Repositório**: nenhuma chave secreta no código (valores opcionais em `.env.example`), revisão obrigatória pelo CODEOWNERS, verificação dos pull requests sem segredos, CodeQL e Dependabot.

**Nativo, relógio e sistema.** O código Android próprio está em `modules/ponto` (105 ficheiros Kotlin, 17 módulos Expo: teclado, centro, fundos, relógio, ficheiros, PDF, câmara, correio, bloqueio de anúncios, família, gaveta, tarefas das apps, ligação ao relógio, Perto de mim). O NOTHING Watch é uma app Wear OS em `watch/` ([docs/RELOGIO.md](docs/RELOGIO.md)). Os overlays do FDAIE OS para uma ROM estão em `os/`. Lista dos módulos em [docs/ESTADO.md](docs/ESTADO.md).

```
App.tsx, index.ts, app.json, app.config.js   projecto Expo (launcher e apps autónomas)
launcher/            ecrã inicial, gaveta, Personalizar, centro, FDAIE, Dados, Recentes
apps/<pasta>/        as 27 apps, cada uma com package.json e versão própria
packages/core        navegação, dados locais, temas, letra, fundos, rede, modelo local
packages/ui          sistema de desenho, motivos da marca, ícones, movimento
packages/services    agente, contas, sincronização, media, família, centro, dados, configuração
packages/native      ponte para modules/ponto
modules/ponto        código Android em Kotlin
plugins/             plugins do Expo: tarefas, launcher, assinatura, Play Store, apps autónomas
solo/                moldura das apps autónomas
db/neon              migrações e funções do Neon
watch/               NOTHING Watch (Wear OS)
os/                  overlays e produto do FDAIE OS
fastlane/            fichas das lojas, Obtainium, F-Droid
scripts/             auditorias, lojas, letra FDAIE, ícones, imagens do README
__tests__/           testes Jest
```

<a name="dependencias"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-dependencias-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-dependencias-claro.svg">
  <img src=".github/readme/titulo-dependencias-escuro.svg" alt="06 Dependências" width="100%">
</picture>

Versões e licenças lidas dos `package.json` instalados.

| Biblioteca | Versão | Licença | Para quê |
|---|---|---|---|
| expo | 58.1.5 | MIT | Base do projecto, módulos e compilação |
| react, react-dom | 19.3.0 | MIT | Interface |
| react-native | 0.88.2 | MIT | Interface nativa |
| react-native-web | 0.21.4 | MIT | Pré-visualização no navegador |
| expo-sqlite | 58.0.20 | MIT | Dados locais |
| @react-native-async-storage/async-storage | 2.2.0 | MIT | Preferências e cache |
| expo-audio, expo-video | 58.0.12, 58.0.14 | MIT | Leitor de música, rádio e vídeo |
| expo-notifications, expo-calendar, expo-location | 58.1.12, 58.0.8, 58.0.24 | MIT | Lembretes, agenda, tempo e mapas |
| expo-file-system, expo-document-picker, expo-image-picker | 58.0.18, 58.0.5, 58.0.10 | MIT | Ficheiros, transferências, fotografias |
| expo-font, expo-haptics, expo-blur, expo-linking, expo-web-browser | 58.x | MIT | Letra, vibração, vidro, ligações |
| react-native-webview | 14.0.1 | MIT | Navegador e mapa |
| react-native-safe-area-context | 5.11.1 | MIT | Margens do ecrã |
| llama.rn | 0.13.1 | MIT | Modelo de linguagem local (llama.cpp) |
| tweetnacl | 1.0.3 | Unlicense | Cifra das Conversas e da Família |
| @neon/realtime | 0.3.1 | Apache-2.0 | Tempo real das Conversas |
| @supabase/supabase-js | 2.121.0 | MIT | Sem uso no código (antigo chat); a retirar |

**Nativas (Android).** JavaMail para Android 1.6.7 (EPL-2.0 ou GPL-2.0 com excepção de classpath) no Correio; Health Connect 1.1.0 (Apache-2.0) na Saúde; CameraX (Apache-2.0) na câmara das Calorias; Google Play Services wearable, nearby e base (proprietárias) para o relógio e o Perto de mim. O sabor sem serviços Google está descrito em [docs/DISTRIBUICAO-LOJAS.md](docs/DISTRIBUICAO-LOJAS.md). O relógio usa Jetpack Compose para Wear OS e Tiles (Apache-2.0).

**Letras.** Letra FDAIE (`assets/fonts/Propria-*`), derivada de Archivo e JetBrains Mono, e as outras letras incluídas (Doto, Space Grotesk, Outfit, IBM Plex Sans, JetBrains Mono), todas sob a SIL Open Font License 1.1.

**Serviços de fora.** Neon (Auth, Data API, Realtime, Functions) para contas, conversas, família, rankings e diagnóstico; Hugging Face para descarregar os modelos; lançamentos do GitHub para as actualizações; e as fontes públicas de cada app, com os termos de cada uma em [docs/MATRIZ-APIS.md](docs/MATRIZ-APIS.md) e [docs/APIS.md](docs/APIS.md). As que pedem mais cuidado em produção: Nominatim (1 pedido por segundo), servidores OSRM de demonstração, Open-Meteo (não comercial até 10 000 pedidos por dia).

**Ferramentas.** TypeScript 6.0.3, Jest 30.5.2 com jest-expo 58.0.18, Node 22 na integração contínua, Java 17 (Temurin) e Gradle para o Android, EAS Build configurado em `eas.json`, Python 3 para os scripts de ícones, letra e imagens (fontTools e brotli só para preparar a letra), OpenLayers 10.11.0 (BSD-2-Clause) para o mapa na pré-visualização.

**Integração contínua (GitHub Actions).**

| Workflow | Quando corre | O que faz |
|---|---|---|
| Verificar contribuição | Cada pull request | Tipos, testes, XML do Android, procura de segredos; sem segredos nem escrita |
| Compilar APK | Cada envio para `main` | Compila o launcher e publica `v1.0.N` com `nothing.apk` |
| Compilar apps NOTHING | Versão de uma app alterada | Compila e publica `<app>-v<versão>` com `nothing-<app>.apk` |
| Compilar NOTHING Watch | Alterações em `watch/` | Compila a app Wear OS |
| FDAIE OS overlays | Alterações em `os/overlay/` | Compila os overlays RRO |
| Ficha das lojas | Versões ou textos alterados | Confirma que a ficha das lojas está em dia |
| Repositório F-Droid | À mão | Publica o repositório F-Droid próprio |
| Análise de segurança | Envios, pull requests e semanal | CodeQL para TypeScript e workflows |
| Verificar APIs | Diário | Confirma que as fontes públicas respondem |
| Diagnóstico | Diário | Relatório dos erros enviados com autorização (precisa da migração 007) |

<a name="backend"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-backend-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-backend-claro.svg">
  <img src=".github/readme/titulo-backend-escuro.svg" alt="07 Backend" width="100%">
</picture>

O FDAIE OS funciona sem servidor. O servidor só entra nas funções que ligam pessoas (Conversas, Família, rankings), na sincronização opcional e nos relatórios de erros que a pessoa aceita enviar. Corre no projecto Neon "FDAIE", Postgres 18, na região aws-eu-central-1, com Neon Auth, Data API com RLS, Realtime e Neon Functions ([db/neon/004_pg18_migracao.md](db/neon/004_pg18_migracao.md)).

| Migração | O que cria | Estado |
|---|---|---|
| 001 | Conversas: perfis, conversas, membros, mensagens, com RLS | Aplicada |
| 002 | Sincronização opcional das apps | Aplicada |
| 004 | Contadores por conversa para o Realtime | Aplicada |
| 005 | Relatórios de erros e desempenho | Aplicada |
| 006 | Cifra ponta a ponta, temporárias, telefone, denúncias | Por aplicar |
| 007 | Vistas de análise do diagnóstico | Por aplicar |
| 008 | Pré-chaves para sigilo futuro | Por aplicar |
| 009 | Anexos cifrados, estados, "a escrever" | Por aplicar |
| 011 | Cache do catálogo de música | Por aplicar |
| 012 | Família | Por aplicar |
| 013 | Academia: perfis, rondas, rankings | Por aplicar |
| 014 | Mapas: relatos e trânsito da comunidade (mínimo de 5 pessoas por troço) | Por aplicar |
| 015 | Mapas: preços da comunidade (mínimo de 3 pessoas por loja), listas dos comerciantes, anúncios de imóveis e moderação | Por aplicar |

| Função | Estado |
|---|---|
| `chatrt` (tempo real das Conversas) e `diag` (relatórios de erros) | Publicadas |
| `chatmedia` (anexos), `catalogo` (música), `academia` (rankings), `mapas` (relatos e trânsito), `precos` (preços e imóveis dos Mapas) | Por publicar |

Cada migração por aplicar diz no topo a ordem e o passo seguinte, e todas foram testadas num Postgres local. A app detecta o que o servidor já tem e só liga essas funções: sem a 012, a Família diz que o servidor ainda não a tem; sem a 013, a Academia joga sem ranking. Detalhe em [docs/ESTADO.md](docs/ESTADO.md).

<a name="distribuicao"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-distribuicao-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-distribuicao-claro.svg">
  <img src=".github/readme/titulo-distribuicao-escuro.svg" alt="08 Distribuição" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/passos-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/passos-claro.svg">
  <img src=".github/readme/passos-escuro.svg" alt="Instalar em quatro passos: descarregar, permitir, instalar e escolher o FDAIE OS como ecrã inicial." width="100%">
</picture>

1. No telefone, toque em **Descarregar APK** acima. O ficheiro vai para Transferências.
2. Abra o ficheiro. Na primeira vez, o Android pede para **Instalar apps desconhecidas**: active **Permitir** e volte.
3. Se o Google Play Protect avisar que não conhece a app, toque em **Mais detalhes, Instalar mesmo assim**. O aviso aparece porque a app não vem da Play Store.
4. Abra o FDAIE OS e escolha-o como ecrã inicial. Para voltar ao anterior: **Definições, Apps, Apps predefinidas, Ecrã inicial**.

Para actualizar, instale o APK mais recente por cima, ou aceite o aviso do ecrã inicial. Antes de instalar, o launcher e a Loja comparam o SHA-256 do ficheiro com o que o GitHub publica.

| Canal | Estado |
|---|---|
| Lançamentos do GitHub | A funcionar: `v1.0.N` com `nothing.apk`; apps em `<app>-v<versão>` com `nothing-<app>.apk` |
| Obtainium | Pronto: ligações em [fastlane/obtainium/ligacoes.txt](fastlane/obtainium/ligacoes.txt), todas juntas em `fastlane/obtainium/todas.json` |
| Repositório F-Droid próprio | Pronto, desligado: falta a chave do índice |
| APKPure, Uptodown, Huawei AppGallery, Aptoide, Galaxy Store | Fichas prontas em `fastlane/`; faltam as contas e a chave própria |
| Play Store | Compilação `NOTHING_CANAL=play` preparada, sem bloqueio por VPN, centro próprio nem Loja; falta a conta e o teste fechado |
| iPhone | Plano em [docs/IPHONE.md](docs/IPHONE.md): o iOS não deixa trocar o ecrã inicial; as apps passam |

**Assinatura.** Hoje os APK saem assinados com a chave de depuração do Expo, que é pública. Com a chave própria do responsável (quatro segredos no GitHub), a compilação seguinte sai assinada e gera também o AAB da Play Store; a troca obriga a uma reinstalação única ([docs/DISTRIBUICAO.md](docs/DISTRIBUICAO.md)).

**Verificação de programadores.** A Google passa a exigir, em 2027 e em todo o mundo, programadores verificados para apps instaladas em telefones Android certificados, também fora da Play Store. O registo dos pacotes com a chave própria é passo do responsável. Lojas, contas e custos em [docs/DISTRIBUICAO-LOJAS.md](docs/DISTRIBUICAO-LOJAS.md).

| Aparelho | Situação |
|---|---|
| Android 8.0 ou superior | Suportado. Nos tablets a grelha vai até 8 colunas e o ecrã roda |
| Samsung (One UI) | Suportado. Se o bloqueio não mudar de fundo, desligue o bloqueio dinâmico em Fundo e estilo |
| Huawei e Honor com EMUI ou HarmonyOS até 4 | Apps e fundos funcionam. Nos modelos chineses (AL00) a Huawei não deixa escolher outro ecrã inicial ([docs/HUAWEI.md](docs/HUAWEI.md)) |
| HarmonyOS NEXT (5 e seguintes), aparelhos x86 | Não suportados |

O Android não deixa um launcher substituir a barra de estado, a cortina do sistema nem o bloqueio seguro: o centro próprio e os fundos trabalham por cima disso, e o PIN e a biometria continuam a ser os do Android.

<a name="problemas"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-problemas-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-problemas-claro.svg">
  <img src=".github/readme/titulo-problemas-escuro.svg" alt="09 Problemas conhecidos" width="100%">
</picture>

O que está errado ou incompleto, por ordem de gravidade. Lista completa, com a fonte de cada linha, em [docs/ESTADO.md](docs/ESTADO.md).

1. **Chave de depuração.** Os APK são assinados com a chave pública do Expo: qualquer pessoa pode assinar uma actualização que o Android aceita, e as lojas recusam estes ficheiros.
2. **Conversas sem cifra no servidor.** A cifra ponta a ponta está escrita e testada, mas só liga quando a migração 006 for aplicada. Até lá, as mensagens ficam no servidor protegidas só pela RLS.
3. **Funções à espera do servidor.** Sem as migrações 007, 008, 009, 011, 012, 013, 014 e 015 e as funções `chatmedia`, `catalogo`, `academia`, `mapas` e `precos`: não há anexos nem estados nas Conversas, a Família não funciona online, a Academia não tem rankings, os relatos e os preços dos Mapas ficam no telefone, a Música não usa o catálogo no servidor e o diagnóstico diário não corre.
4. **Poucos testes no aparelho.** Os planos de teste no Samsung, no Huawei e num tablet não foram corridos. Muitos fluxos nativos foram verificados só por código, testes de lógica e pré-visualização web. Não há testes automáticos de interface no emulador.
5. **Nome "Nothing".** Pacotes e nomes internos (`com.osam.nothingapp`, `@nothing/*`, `nothing.apk`, o nome NOTHING no `app.json`) coincidem com a marca da Nothing Technology Limited. É um risco nas lojas com revisão manual.
6. **Sincronização sem cifra ponta a ponta.** Opcional e desligada por omissão; ligada, o servidor guarda os dados das apps em claro, protegidos pela RLS.
7. **Conversas ainda limitadas.** Um aparelho por conta, sem remetente selado, sem receber em segundo plano, e o aviso não abre a conversa.
8. **Identidade e desempenho.** As teclas do teclado nativo usam a letra do sistema, não a letra FDAIE. O Personalizar abre em 415 ms na pré-visualização web, acima da meta de 300 ms, e ainda não foi medido num telefone.
9. **Fontes públicas em produção.** Nominatim, OSRM de demonstração e Open-Meteo têm limites de uso; a chave opcional da GNews ficaria visível no APK.
10. **Arrumação.** `@supabase/supabase-js`, a pasta `supabase/` e variáveis antigas do `.env.example` já não se usam; docs/APIS.md e alguns documentos mantêm contagens antigas e o nome NOTHING. A divisão do repositório em dois (sistema e apps) está prevista e espera que os repositórios sejam criados.

<a name="roteiro"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-roteiro-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-roteiro-claro.svg">
  <img src=".github/readme/titulo-roteiro-escuro.svg" alt="10 Roteiro" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/roteiro-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/roteiro-claro.svg">
  <img src=".github/readme/roteiro-escuro.svg" alt="Roteiro em três horizontes: próximas semanas, próximos meses e longo prazo" width="100%">
</picture>

**Próximas semanas.** Fechar o que já está escrito: chave própria, migrações e funções do Neon, planos de teste no telefone, nome público, registo de programador, lançamento da Academia e do relógio.

**Próximos meses.** Lojas sem custo e depois a Play Store; testes de interface no emulador e metas de desempenho medidas por versão; sincronização cifrada ponta a ponta; Conversas em segundo plano e com vários aparelhos; Mapas com preços da comunidade no servidor; apps no iPhone.

**Longo prazo.** O FDAIE OS como sistema: ROM sobre LineageOS no Pixel 8a, depois árvore própria com actualizações OTA e a IA do FDAIE como serviço do sistema; tablet com ecrã em dois painéis; computador; hardware próprio com um fabricante contratado ([docs/os/FDAIE-OS.md](docs/os/FDAIE-OS.md)).

**Margem de crescimento.** O público é quem quer privacidade sem abdicar de um assistente útil, famílias que querem partilhar com consentimento e o espaço lusófono, em particular Angola, onde o projecto já fala a língua e conhece as fontes locais. Formas de financiar sem vender dados: patrocínios, sincronização e cópia de segurança cifradas como serviço opcional, versões por medida para empresas e escolas (o mesmo código compila apps isoladas com outra marca), a Academia para equipas, telefones com o FDAIE OS pré-instalado com parceiros, e apoio e integração pagos. Publicidade, venda de dados e rastreadores ficam fora. Os riscos principais são a marca, a verificação de programadores da Google, a manutenção por uma só pessoa e os limites das fontes públicas. Detalhe, parcerias e riscos em [docs/ROTEIRO.md](docs/ROTEIRO.md).

<a name="desenvolvimento"></a>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/titulo-desenvolvimento-escuro.svg">
  <source media="(prefers-color-scheme: light)" srcset=".github/readme/titulo-desenvolvimento-claro.svg">
  <img src=".github/readme/titulo-desenvolvimento-escuro.svg" alt="11 Desenvolvimento" width="100%">
</picture>

Requisitos: Node 20 ou superior (a integração contínua usa o 22), npm, e para o Android o JDK 17 e o Android SDK.

```sh
npm install                          # dependências de todos os workspaces
npx expo start --web                 # pré-visualização no navegador
npx tsc --noEmit                     # tipos
npm test -- --ci                     # testes (inclui arquitectura, marca, lojas e README)
node scripts/ui-auditoria.mjs        # cores, letras e espaços só pelo sistema de desenho
node scripts/verificar-autonomas.mjs # apps autónomas sem ficheiros do launcher
node scripts/codigo-morto.mjs        # ficheiros e exportações sem uso
npx expo prebuild -p android && cd android && ./gradlew assembleRelease   # launcher
```

**Uma app sozinha.** `NOTHING_APP=treino npx expo prebuild -p android --clean` e depois o mesmo `assembleRelease`; na web, `NOTHING_APP=treino npx expo start --web`. Para publicar, subir a versão em `apps/<pasta>/package.json` com `"publicar": true`: o workflow compila só as apps com versão nova.

**Acrescentar uma app.** Criar `apps/<pasta>/` com `index.tsx` (`registerModule`) e `package.json` com o bloco `nothing`, juntar a importação em `launcher/apps.ts` e a dependência no `package.json` da raiz, e gerar o ícone com `python3 scripts/icones-modulos.py` ([docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)).

**Instalar pacotes** com `npx expo install <pacote>`. Variáveis opcionais (endereços públicos do Neon, chaves gratuitas) em `.env.example`; nunca chaves secretas.

**Imagens deste README.** Geradas a partir do código: `python3 scripts/readme/gerar.py .github/readme`. As apps, as versões e o diagrama de arquitectura vêm de `apps/*/package.json`; a letra para os SVG prepara-se com `scripts/readme/fontes.py`.

| Tema | Documento |
|---|---|
| Estado detalhado e problemas | [docs/ESTADO.md](docs/ESTADO.md) |
| Roteiro e crescimento | [docs/ROTEIRO.md](docs/ROTEIRO.md) |
| Arquitectura e apps autónomas | [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md), [docs/APPS-REAIS.md](docs/APPS-REAIS.md) |
| Sistema de desenho e identidade | [docs/COMPONENTES.md](docs/COMPONENTES.md), [docs/os/IDENTIDADE-FDAIE.md](docs/os/IDENTIDADE-FDAIE.md), [docs/PERSONALIZAR.md](docs/PERSONALIZAR.md) |
| Agente e motores de IA | [docs/AGENTE.md](docs/AGENTE.md), [docs/RUNTIMES-IA.md](docs/RUNTIMES-IA.md), [docs/API.md](docs/API.md) |
| Dados e diagnóstico | [docs/DADOS.md](docs/DADOS.md) |
| Conversas, Família, Academia, Música, Treino | [docs/CONVERSAS.md](docs/CONVERSAS.md), [docs/FAMILIA.md](docs/FAMILIA.md), [docs/ACADEMIA.md](docs/ACADEMIA.md), [docs/MUSICA.md](docs/MUSICA.md), [docs/TREINO.md](docs/TREINO.md) |
| Gaveta, teclado, centro, relógio | [docs/GAVETA.md](docs/GAVETA.md), [docs/TECLADO.md](docs/TECLADO.md), [docs/TEMA-SISTEMA.md](docs/TEMA-SISTEMA.md), [docs/RELOGIO.md](docs/RELOGIO.md) |
| Fontes de dados | [docs/MATRIZ-APIS.md](docs/MATRIZ-APIS.md), [docs/APIS.md](docs/APIS.md) |
| Revisões de UX e auditoria | [docs/UX-REVISAO.md](docs/UX-REVISAO.md), [docs/REVISAO-UX-APPS.md](docs/REVISAO-UX-APPS.md), [docs/REVISAO-APPS.md](docs/REVISAO-APPS.md), [docs/AUDITORIA.md](docs/AUDITORIA.md) |
| Distribuição e lojas | [docs/DISTRIBUICAO.md](docs/DISTRIBUICAO.md), [docs/DISTRIBUICAO-LOJAS.md](docs/DISTRIBUICAO-LOJAS.md) |
| Sistema operativo, iPhone, ecossistema | [docs/os/FDAIE-OS.md](docs/os/FDAIE-OS.md), [docs/IPHONE.md](docs/IPHONE.md), [docs/ecossistema/ECOSSISTEMA.md](docs/ecossistema/ECOSSISTEMA.md) |

## Contribuir

Contribuições por pedido de alteração (pull request), com os testes a passar e revisão do responsável. Código copiado de outros projectos só com licença compatível com MIT (MIT, Apache-2.0, BSD) e com os créditos; GPL e AGPL ficam fora enquanto o projecto for MIT. Regras em [CONTRIBUTING.md](CONTRIBUTING.md) e, para quem escreve código, em [AGENTS.md](AGENTS.md).

## Segurança

Falhas de segurança por relato privado no GitHub, nunca num aviso público. Resposta inicial em até 7 dias; só a versão mais recente recebe correcções. Detalhe em [SECURITY.md](SECURITY.md).

## Licença e créditos

Código com a licença MIT: pode usar, alterar e distribuir, mantendo o aviso de direitos de autor ([LICENSE](LICENSE)). A letra FDAIE (`assets/fonts/Propria-*.ttf`) é uma versão modificada de Archivo e JetBrains Mono, sob a SIL Open Font License 1.1 ([assets/fonts/LICENCA-Propria.txt](assets/fonts/LICENCA-Propria.txt)). As outras letras seguem também a SIL OFL 1.1, com as licenças em `assets/fonts`.

Código e dados de terceiros adaptados (pesos do FSRS-5 do projecto ts-fsrs, MIT; Glicko-2 escrito a partir do documento público de Mark Glickman; mulberry32 e cyrb53 em domínio público) estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Projectos estudados só como referência de ideias, sem código copiado, estão em [docs/REFERENCIAS.md](docs/REFERENCIAS.md) e [docs/INVENTARIO-REPOSITORIOS.md](docs/INVENTARIO-REPOSITORIOS.md). O FDAIE OS é um projecto independente, sem ligação à Nothing Technology Limited.
