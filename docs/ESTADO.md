# Estado do FDAIE OS

Estado a 1 de Janeiro de 2027, lido do repositório, dos documentos em `docs/` e dos lançamentos do GitHub. Complementa o [README](../README.md): aqui fica o detalhe que no README seria longo. Cada linha indica de onde vem.

Escala usada nas tabelas:

- **Feito**: código no repositório, com testes de lógica a passar e compilado na integração contínua.
- **Em parte**: funciona no telefone sem servidor, ou só com parte das funções; o que falta está na coluna Nota.
- **Por testar no telefone**: escrito e testado em lógica e na pré-visualização web, sem o plano de teste no aparelho corrido.

## 1. Números

| Medida | Valor | Fonte |
|---|---|---|
| Launcher | v1.0.46, publicado a 31/12/2026; a compilação da v1.0.47 corria a 01/01/2027 | Lançamentos do GitHub |
| Apps | 27, cada uma com versão e pacote Android próprios | `apps/*/package.json` |
| Apps com lançamento autónomo | 26 (a Academia FDAIE 1.0.0 ainda não tem etiqueta) | Lançamentos `<app>-v<versão>` |
| Testes automáticos | 127 ficheiros, 2067 testes, todos a passar | `npm test -- --ci`, 01/01/2027 |
| Avaliação do agente | 150 pedidos realistas, mínimo de 97% para passar | `__tests__/agente-avaliacao.test.ts`, docs/AGENTE.md |
| Temas | 46 | `packages/core/temas/catalogo.ts` |
| Fundos | 10 gerados no telefone e 4 animados | `packages/core/fundos/modelo.ts`, `animado.ts` |
| Disposições do ecrã inicial | 15, e 8 estilos de bloqueio | docs/PERSONALIZAR.md |
| Código nativo | 105 ficheiros Kotlin, 17 módulos Expo | `modules/ponto` |
| Linhas de código (aprox.) | TypeScript 113 mil (ts e tsx), Kotlin 27 mil, SQL 2,6 mil, Python 1,6 mil | contagem de 01/01/2027, sem `node_modules` |
| Língua da interface | Português de Angola, ortografia anterior ao Acordo de 1990 | AGENTS.md |
| Línguas das fichas das lojas | pt-PT e en-US | `fastlane/textos/` |
| Aparelhos | Android 8.0 ou superior (minSdk 26), armeabi-v7a e arm64-v8a | `app.json`, docs/AUDITORIA.md |

## 2. Estado por área

### Launcher

| Área | Estado | Nota | Fonte |
|---|---|---|---|
| Ecrã inicial, widgets, disposições, pilhas | Feito, por testar no telefone | Arrastar widgets e 60 fotogramas num telefone médio por medir | docs/ARQUITECTURA.md, docs/PERSONALIZAR.md |
| Gaveta por categorias, lista de A a Z | Feito, por testar no telefone | Nomes de pacote dos bancos angolanos por confirmar; 200 apps reais a 60 fotogramas por medir | docs/GAVETA.md |
| Personalizar | Feito, por testar no telefone | 415 ms até à pré-visualização na exportação web; meta de 300 ms, por medir no telefone | docs/PERSONALIZAR.md |
| Centro próprio (notificações e controlos) | Feito | Depende do acesso às notificações dado pela pessoa | docs/TEMA-SISTEMA.md |
| Apps como tarefas do Android | Feito, por testar no telefone | Ecrã dividido com duas superfícies do FDAIE OS é um risco conhecido | docs/APPS-REAIS.md |
| Agente FDAIE | Feito | Qwen3.5 2B por medir num telefone real antes de passar a modelo do agente | docs/AGENTE.md |
| Teclado nativo | Feito | As teclas usam a letra do sistema, não a letra FDAIE | docs/TECLADO.md, docs/PERSONALIZAR.md |
| Bloqueio de anúncios | Feito | Por VPN local de DNS; fora da compilação para a Play Store | docs/BLOQUEIO.md |
| Camada de dados e auto-análise | Feito no telefone; em parte no servidor | A análise no servidor precisa da migração 007 | docs/DADOS.md |
| Huawei da China (AL00) | Limite do sistema | A Huawei não deixa escolher outro ecrã inicial | docs/HUAWEI.md |

### Apps

| App | Estado | Nota | Fonte |
|---|---|---|---|
| Conversas | Em parte | Sem a migração 006 as mensagens não são cifradas ponta a ponta no servidor; sem a 008 não há sigilo futuro; sem a 009 não há anexos, estados nem "a escrever". Receber em segundo plano e abrir a conversa ao tocar no aviso por fazer | db/neon/006 a 009, docs/CONVERSAS.md |
| Família | Em parte | Sem a migração 012 mostra "O servidor ainda não tem a Família" e não envia nada | db/neon/012_familia.sql, docs/FAMILIA.md |
| Academia FDAIE | Em parte | Joga toda no telefone; rankings precisam da migração 013 e da função `academia` | docs/ACADEMIA.md |
| Música | Em parte | Chama as fontes abertas directamente; a função `catalogo` e a migração 011 por publicar | docs/MUSICA.md |
| Mapas | Funciona (2.1.0) | Rotas, voz, mapas sem rede e relatos da 2.0; Procurar para comprar com lojas do OpenStreetMap, horários e preços relatados no telefone. Preços da comunidade e anúncios de imóveis à espera da migração 015 e da função `precos` | docs/MAPAS.md |
| Correio | Feito, por testar no telefone | Contas IMAP e SMTP da pessoa | docs/REVISAO-UX-APPS.md |
| Ficheiros, Relógio, Centro de som, PDF, Agenda | Feito, por testar no telefone | Dependem do módulo nativo; a web não os mostra | docs/REVISAO-UX-APPS.md |
| Saúde, Treino, Notas, Tarefas, Carteira, Bíblia, Leitura, Notícias, Rádio, Filmes e séries, Anime, Estudo, Motivação, Navegador, Loja, APIs | Feito | Revistas em UI e UX a 31/12/2026 | docs/REVISAO-UX-APPS.md, docs/REVISAO-APPS.md |

### Outras peças

| Peça | Estado | Nota | Fonte |
|---|---|---|---|
| NOTHING Watch (Wear OS) | Feito, sem lançamento | Versão 1.0.0 em `watch/versao.properties`; nenhuma etiqueta `watch-v` publicada | docs/RELOGIO.md |
| Overlays do FDAIE OS | Feito como esqueleto | Compilam no workflow; só têm efeito numa ROM própria ou com root | os/README.md, docs/os/FDAIE-OS.md |
| iPhone | Plano | Launcher impossível no iOS; apps passam com EAS Build e conta Apple | docs/IPHONE.md |
| Sincronização entre aparelhos | Em parte | Opcional e desligada por omissão; linhas no Neon com RLS, não cifradas ponta a ponta | packages/services/sync.ts, docs/ecossistema/ECOSSISTEMA.md |

## 3. Código nativo: os 17 módulos Expo de `modules/ponto`

| Módulo | O que faz |
|---|---|
| `PontoModule` | Lista de apps e ícones, aviso de apps instaladas e removidas, voz (reconhecimento e fala do Android) |
| `PontoExtraModule` | Notificações, controlo da música a tocar, lanterna e estado dos controlos |
| `PontoSystemModule` | Painéis do sistema, cores dinâmicas, fundo do tema, estado das autorizações e configuração inicial |
| `centro.CentroModule` | Centro próprio de notificações e controlos, com o tema e a letra escolhidos |
| `KeyboardModule` | Teclado próprio (serviço de método de entrada), temas do teclado, palavras aprendidas |
| `PontoFundosModule` | Fundos gerados e fundos animados, no início e no bloqueio |
| `RelogioModule` | Alarmes, temporizador e relógio mundial sem outra app, com ecrã de alarme próprio |
| `FicheirosModule` | Ficheiros e Galeria: listas, álbuns, miniaturas, lixo, partilha |
| `PdfNativoModule` | Leitor de PDF nativo: páginas, regiões e texto |
| `CamaraModule` | Câmara para as Calorias (sabor CameraX) |
| `MailModule` | Contas IMAP e SMTP, pastas e mensagens (JavaMail para Android 1.6.7) |
| `AdBlockModule` | Bloqueio de anúncios por VPN local de DNS, com estatísticas |
| `familia.FamiliaModule` | Serviço da Família: localização aceite, uso das apps, limites e ecrã de limite |
| `GavetaModule` | Categoria declarada pelas apps, data de instalação e apps do sistema, para a gaveta |
| `AppTasksModule` | Cada app do FDAIE OS como tarefa própria do Android (Recentes, voltar, ligações) |
| `WatchModule` | Ligação ao NOTHING Watch pela Data Layer do Wear OS |
| `NearbyModule` | Perto de mim: mensagens entre telefones próximos sem internet |

Verificações em JVM sem telefone: `scripts/kotlin/check-*.sh` (centro, teclado, relógio, fundos, fundo animado, Perto de mim, nativos).

## 4. Backend no Neon

Projecto Neon "FDAIE", Postgres 18, aws-eu-central-1, plano gratuito (db/neon/004_pg18_migracao.md). O projecto anterior em Postgres 17 ficou com o nome "FDAIE antigo (PG17)", vazio, à espera de decisão.

| Ficheiro | O que cria | Estado |
|---|---|---|
| `001_chat.sql` | Esquema das Conversas com Neon Auth e RLS | Aplicada |
| `002_sync.sql` | Sincronização opcional das apps | Aplicada |
| `004_realtime.sql` | Contadores por conversa para o Neon Realtime | Aplicada |
| `005_diagnostico.sql` | Relatórios de erros e desempenho, com autorização | Aplicada (a app envia para a função `diag`) |
| `006_e2e_telefone.sql` | Cifra ponta a ponta, temporárias, telefone, denúncias | **Por aplicar** |
| `007_diag_analise.sql` | Vistas de análise do diagnóstico e papel de leitura | **Por aplicar** |
| `008_conversas_sigilo.sql` | Pré-chaves para sigilo futuro | **Por aplicar** (depois da 006) |
| `009_conversas_media_estados.sql` | Anexos cifrados, estados, "a escrever", leitura privada | **Por aplicar** (depois da 006) |
| `011_catalogo.sql` | Cache e limites da função `catalogo` | **Por aplicar** |
| `012_familia.sql` | Famílias, convites, consentimentos, dados cifrados | **Por aplicar** (depois da 006) |
| `013_academia.sql` | Perfis, rondas, resultados e rankings da Academia | **Por aplicar** |
| `014_mapas.sql` | Relatos e trânsito da comunidade dos Mapas | **Por aplicar** |
| `015_precos.sql` | Preços da comunidade, listas dos comerciantes, anúncios de imóveis e moderação dos Mapas | **Por aplicar** |

| Função (Neon Functions) | Para quê | Estado |
|---|---|---|
| `chatrt` | Sela a consulta do Realtime com o JWT verificado | Publicada |
| `diag` | Recebe os relatórios de erros | Publicada |
| `chatmedia` | Endereços assinados para anexos já cifrados | **Por publicar** |
| `catalogo` | Junta as APIs abertas de música num só esquema | **Por publicar** |
| `academia` | Emite e valida as rondas dos rankings | **Por publicar** |
| `mapas` | Recebe relatos e amostras de velocidade anónimas | **Por publicar** |
| `precos` | Recebe preços, listas dos comerciantes e anúncios; lê só o agregado com 3 pessoas ou mais | **Por publicar** |

Os números 003 e 010 não têm SQL: 003 é o desenho do Realtime em Markdown e 010 ficou livre. Cada migração por aplicar diz no topo a ordem e o passo na consola. A app detecta o que o servidor tem e só liga o que existe.

## 5. Problemas conhecidos, lista completa

Ordenados por gravidade. O README resume os primeiros.

| N.º | Problema | Efeito | Onde está escrito |
|---|---|---|---|
| 1 | APK assinados com a chave de depuração do Expo, que é pública | Qualquer pessoa pode assinar uma actualização que o Android aceita; lojas recusam; a verificação de programadores exige chave própria | docs/DISTRIBUICAO.md |
| 2 | Migração 006 por aplicar | As Conversas funcionam sem cifra ponta a ponta no servidor, apesar de a app a descrever | db/neon/006_e2e_telefone.sql |
| 3 | Migrações 007, 008, 009, 011, 012, 013, 014, 015 e funções `chatmedia`, `catalogo`, `academia`, `mapas`, `precos` por publicar | Sem anexos e estados nas Conversas, sem Família online, sem rankings da Academia, sem catálogo de música no servidor, sem relatório diário do diagnóstico, sem preços da comunidade nem imóveis nos Mapas | secção 4 |
| 4 | Planos de teste no aparelho por correr | Fluxos nativos verificados por código, testes de lógica e pré-visualização web; Samsung, Huawei e tablet por confirmar | docs/AUDITORIA.md secção 7, docs/APPS-REAIS.md, docs/FAMILIA.md, docs/PERSONALIZAR.md |
| 5 | Nome "Nothing" em pacotes e nomes internos (`com.osam.nothingapp`, `@nothing/*`, `nothing.apk`, nome NOTHING no `app.json`) | Risco de marca com a Nothing Technology Limited nas lojas com revisão manual | docs/DISTRIBUICAO-LOJAS.md, docs/os/NOTHING-REPOS.md |
| 6 | Sincronização não cifrada ponta a ponta | Com a sincronização ligada, o servidor guarda os dados das apps em claro (protegidos por RLS) | docs/ecossistema/ECOSSISTEMA.md |
| 7 | Conversas: um aparelho por conta, sem remetente selado, sem receber em segundo plano, aviso não abre a conversa | Limites de uso | docs/CONVERSAS.md secções 9 e 11 |
| 8 | Teclado nativo com a letra do sistema nas teclas | Diferente do resto da identidade | docs/PERSONALIZAR.md |
| 9 | Personalizar sem medição no telefone | Meta de 300 ms por confirmar | docs/PERSONALIZAR.md |
| 10 | Fontes públicas com limites de uso (Nominatim, servidores OSRM de demonstração, Open-Meteo não comercial, GNews com chave visível) | Em produção, servidor próprio ou plano pago | docs/APIS.md, docs/MATRIZ-APIS.md |
| 11 | Sem testes automáticos de interface no emulador | Regressões visuais só se vêem nas revisões com capturas | docs/AUDITORIA.md, docs/os/FDAIE-OS.md secção 8 |
| 12 | Dependência `@supabase/supabase-js`, pasta `supabase/` e variáveis do antigo chat e do assistente em `.env.example` sem uso | Peso e confusão; as Conversas usam o Neon | `package.json`, `.env.example` |
| 13 | Documentos com contagens antigas (22, 24 ou 25 apps) e o nome NOTHING | Leitura confusa | docs/os/FDAIE-OS.md, docs/ecossistema/ECOSSISTEMA.md, docs/REVISAO-APPS.md |
| 14 | docs/APIS.md desactualizado (ainda fala do chat em Supabase e do assistente na nuvem) | Fonte enganadora | docs/APIS.md |
| 15 | Rankings da Academia calculáveis por uma app modificada | O código e as rondas são abertos e deterministas | docs/ACADEMIA.md |
| 16 | Divisão do repositório em dois (sistema e apps) prevista, à espera de os repositórios existirem | Fica tudo neste monorepo até lá | decisão de trabalho em curso |
| 17 | Decisões de produto em aberto: uma só lista de tarefas, Anime dentro de Filmes, Estudo e Leitura juntos, alarmes só pelo Relógio, nome publicado da Loja | Duplicação de caminhos | docs/REVISAO-APPS.md, docs/REVISAO-UX-APPS.md |
| 18 | UX por fechar: regra única para a cor dos botões principais, três pontos do estado vazio parecem um indicador a carregar | Pequenas incoerências | docs/UX-REVISAO.md, docs/REVISAO-UX-APPS.md |
| 19 | Sem suporte x86, HarmonyOS NEXT nem ecrã inicial no iPhone | Limites de plataforma | docs/AUDITORIA.md, docs/HUAWEI.md, docs/IPHONE.md |
