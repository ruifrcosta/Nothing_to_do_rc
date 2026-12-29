# NOTHING no iPhone

Data: 29/12/2026. O que se pode e o que não se pode fazer no iOS, que apps passam, o que é preciso e o plano por fases.

## Conclusão

1. O launcher não passa para o iPhone: o iOS não deixa substituir o ecrã inicial, o tema do sistema nem a central de notificações, e a Apple recusa apps que criem um ambiente de ecrã inicial alternativo (regra 2.5.8).
2. As apps passam: o código é Expo e React Native, os módulos nativos Kotlin já são opcionais no JavaScript, e cerca de dois terços das apps funcionam no iOS sem código nativo novo.
3. A experiência NOTHING no iPhone faz-se com uma app que agrupa as apps, widgets no ecrã principal e no ecrã de bloqueio, Live Activities e o FDAIE pelos Atalhos e pela Siri (App Intents).
4. É preciso a conta Apple Developer Program (99 USD por ano) e compilar no EAS Build ou num Mac; a App Store está disponível em Angola.
5. Instalar fora da App Store só é possível na União Europeia; em Angola, o único caminho para o público é a App Store (e o TestFlight para testes).

## O que é impossível no iOS

| Função do NOTHING | Porquê | Alternativa no iPhone |
|---|---|---|
| Ecrã inicial, gaveta, Recentes | O iOS não permite substituir o SpringBoard; a regra 2.5.8 recusa "alternate desktop/home screen environments" | Widgets (fase 2) e uma app que agrupa as apps (fase 1) |
| Tema do sistema, ícones de outras apps | Sem API | Ícone alternativo da própria app; temas dentro da app |
| Central de notificações e painel rápido próprios | Sem acesso às notificações de outras apps | Controlos no Centro de controlo (iOS 18 ou superior) e Live Activities |
| Ler notificações de outras apps (leitor de média, resumo) | Sem API | Nenhuma |
| Bloqueio de anúncios em todo o telefone (VPN local) | Exige Network Extension; a regra 5.4 só permite apps de VPN a programadores inscritos como organização | Bloqueio dentro do Navegador (regras de conteúdo do WKWebView) e extensão de bloqueio de conteúdo para o Safari |
| Instalar apps (NOTHING Store) e auto-actualização | A regra 2.5.2 proíbe descarregar ou instalar código e outras apps | Não existe no iOS; actualiza a App Store |
| Centro de som (volumes do sistema, modos, equalizador) | Não há API para mudar volumes do sistema, modo silencioso ou equalização global | Não publicar no iOS |
| Controlo do telefone pelo FDAIE (acessibilidade) | Não há serviço de acessibilidade para terceiros | Atalhos e App Intents (fase 3) |
| Teclado sem limites | Um teclado de terceiros não aparece em campos de palavra-passe nem no marcador; sem acesso total não tem rede | Extensão de teclado com escrita a deslizar (fase 3, opcional) |
| Serviços em segundo plano contínuos | A regra 2.5.4 só permite segundo plano para áudio, localização, VoIP, conclusão de tarefas e notificações locais | Notificações locais, áudio em segundo plano, tarefas de fundo do sistema |
| Instalação fora da App Store | Só na UE (mercados alternativos e distribuição pela web), com requisitos financeiros para o programador | TestFlight para testes; App Store para o público |

## O que é possível

- As apps NOTHING como apps iOS, compiladas a partir do mesmo código (NOTHING_APP=<app>), com o identificador próprio `com.osam.nothing.<app>` (já em app.config.js).
- Uma app "NOTHING para iPhone" (`com.osam.nothingapp`) que reúne as apps numa grelha, com o FDAIE, a pesquisa e as definições, sem pretender ser o ecrã inicial.
- Widgets no ecrã principal e no ecrã de bloqueio, Live Activities na Dynamic Island e no ecrã de bloqueio: o Expo SDK 58 tem o pacote `expo-widgets` (iOS e Android), escrito em JSX com `@expo/ui`; para alvos que ele não cobre (Centro de controlo, App Intents, watchOS) existe o plugin `@kingstinct/expo-apple-targets`.
- Atalhos, Siri, Spotlight e botão de acção com App Intents e App Shortcuts: "Pergunta ao FDAIE", "Nova nota", "Começar jejum", "Iniciar treino".
- Filtros de foco (SetFocusFilterIntent): mostrar só as tarefas e notas do trabalho quando o foco Trabalho está activo.
- Alarmes verdadeiros no Relógio com o AlarmKit (iOS 26 ou superior), que toca mesmo em modo silencioso.
- Saúde com o HealthKit (passos, sono, frequência cardíaca, peso, água), em vez do Health Connect.
- Sincronização sem iCloud, pelo backend Neon que o NOTHING já usa (Definições, Conta); os dados de um Android e de um iPhone ficam iguais.
- Modelo FDAIE no telefone: o llama.rn também funciona no iOS (Metal). Ver a regra 2.5.2 abaixo.
- Apple Watch: app watchOS em SwiftUI (o NOTHING Watch actual é Wear OS, em watch/); é um projecto à parte.

## Apps, uma a uma

Estado do código a 29/12/2026. "Sem nativo novo" quer dizer que a app só usa JavaScript e módulos Expo que já suportam iOS; os módulos Kotlin de modules/ponto devolvem `null` fora do Android e as apps têm de mostrar a alternativa.

| App | No iOS | O que bloqueia ou falta | Esforço |
|---|---|---|---|
| Notas | Sim, sem nativo novo | Rever a interface em iOS | Pequeno |
| Tarefas | Sim, sem nativo novo | Lembretes por notificações locais | Pequeno |
| Agenda | Sim, sem nativo novo | expo-calendar suporta iOS; texto de permissão já existe | Pequeno |
| PDF | Sim | O leitor nativo (pdfnativo) é Kotlin; no iOS o WebView mostra PDF; leitor PDFKit em Swift é opcional | Pequeno a médio |
| Leitura | Sim, sem nativo novo | Nenhum | Pequeno |
| Bíblia | Sim, sem nativo novo | Risco da regra 4.2 (pouca funcionalidade própria) | Pequeno |
| Notícias | Sim, sem nativo novo | Risco da regra 4.2.2 (agregador de conteúdos) | Pequeno |
| Rádio | Sim | Áudio em segundo plano (UIBackgroundModes audio) | Pequeno |
| Música | Parcial | Fontes abertas e leitor funcionam; a biblioteca do telefone no iOS só dá acesso a ficheiros importados, não à biblioteca da app Música com DRM | Médio |
| Filmes e séries | Sim | expo-video com imagem na imagem | Pequeno |
| Anime e manga | Sim | Risco da regra 4.2.2; só fontes licenciadas | Pequeno |
| Mapas | Sim | expo-location suporta iOS | Pequeno |
| Estudo | Sim | Modelo FDAIE dentro da app (hoje vem do launcher) | Médio |
| Treino | Sim | NothingFicheiros (exportação) troca por partilha do sistema; ecrã ligado com expo-keep-awake; Live Activity da sessão na fase 2 | Pequeno a médio |
| Saúde | Parcial | Health Connect e relógio Wear OS são Android; precisa de módulo HealthKit em Swift (ou biblioteca existente) e de CoreMotion para os passos | Grande |
| Carteira | Sim, sem nativo novo | Nenhum | Pequeno |
| Conversas | Sim, sem Perto de mim | Perto de mim usa Nearby da Google (Android); no iOS precisaria de MultipeerConnectivity em Swift. Notificações remotas exigem chave APNs. Declaração de exportação de cifra | Médio |
| Correio | Não, por agora | O IMAP e SMTP são JavaMail em Kotlin (MailModule); no iOS precisa de um módulo Swift com uma biblioteca IMAP | Grande |
| Ficheiros e Galeria | Limitado | O iOS não dá acesso livre ao armazenamento; a Galeria só pela fototeca (PhotoKit) e os ficheiros pela app Ficheiros do sistema | Grande, pouco valor |
| Relógio | Sim, com AlarmKit | NothingRelogio é Kotlin (AlarmManager); no iOS 26 ou superior o AlarmKit faz alarmes verdadeiros; antes disso só notificações | Médio |
| Navegador | Parcial | Bloqueio por VPN impossível sem Network Extension; bloqueio só dentro do WebView | Médio |
| APIs (catálogo) | Não publicar | Catálogo de ligações: regra 4.2.2 | Nenhum |
| Centro de som | Não | Sem APIs de volumes e equalização do sistema | Nenhum |
| NOTHING Store | Não | Regra 2.5.2 | Nenhum |

Regra 4.3 (spam): a Apple recusa várias apps quase iguais do mesmo programador. Publicar 20 apps com a mesma moldura é arriscado. Recomendação: uma app principal "NOTHING para iPhone" com todos os módulos que funcionam, e só algumas apps autónomas com valor claro sozinhas (Notas, Tarefas, PDF, Treino, Conversas). O eas.json já tem perfis `ios-notas`, `ios-tarefas`, `ios-pdf`, `ios-treino` e `ios-chat`.

## Regras da App Store que importam

- 2.5.2 (código descarregado): "may not download, install, or execute code which introduces or changes features or functionality of the app". O modelo do FDAIE (ficheiro GGUF) são pesos, ou seja dados que o motor já incluído na app (llama.rn) lê; não acrescenta código nem muda funcionalidades. A própria Apple prevê modelos descarregados e compilados no aparelho (MLModel). Para cumprir também a 4.2.3 (ii): antes de descarregar, mostrar o tamanho e pedir confirmação. Nunca descarregar JavaScript, scripts ou bibliotecas.
- 4.2 (funcionalidade mínima) e 4.2.2: apps que sejam sobretudo uma colecção de ligações ou um agregador de conteúdos são recusadas. Afecta APIs, Notícias, Anime e manga, Bíblia se forem enviadas sozinhas.
- 4.3 (spam): ver acima.
- 2.5.8: ambiente de ecrã inicial alternativo é recusado. A app NOTHING para iPhone não pode apresentar-se como launcher nem imitar o ecrã inicial do iOS.
- 5.4 (VPN): só programadores inscritos como organização, com a API NEVPNManager.
- 5.1.1: apps com conta (Conversas, sincronização) têm de permitir apagar a conta dentro da app.
- Cifra: a Conversas usa cifra própria (ponta a ponta). No App Store Connect, responder às perguntas de exportação de cifra (ITSAppUsesNonExemptEncryption no Info.plist) e, se aplicável, entregar a auto-classificação anual.
- Marca: a App Store recusa nomes que possam confundir-se com outra marca; ver "Nome NOTHING e marcas" em docs/DISTRIBUICAO-LOJAS.md.
- Revisão: a Apple indica que revê pelo menos 50% dos envios em menos de 24 horas e 90% em menos de 48 horas.

## Requisitos

| Requisito | Detalhe | De quem |
|---|---|---|
| Apple Developer Program | 99 USD por ano, pago em moeda local ou em USD por cartão. Individual: o vendedor na App Store é o nome legal da pessoa. Organização: o vendedor é a empresa, exige entidade legal (não aceita nomes comerciais nem filiais), D-U-N-S, correio e site no domínio da empresa | Responsável |
| Compilar | EAS Build na nuvem (sem Mac) ou um Mac com Xcode. O plano gratuito do EAS tem compilações limitadas por mês | Responsável cria a conta Expo; perfis prontos em eas.json |
| Certificados e perfis | O EAS cria e guarda os certificados de distribuição e os perfis de aprovisionamento com a conta Apple do responsável | Responsável inicia sessão no `eas build` |
| Chave APNs | Para notificações remotas (Conversas) | Responsável, no portal da Apple |
| App Store Connect | Ficha, capturas de iPhone 6,9 polegadas, política de privacidade, respostas de privacidade e de cifra | Responsável; os textos podem partir de fastlane/textos/ |
| TestFlight | Testes internos (até 100 pessoas da equipa) e externos (até 10 000, por ligação, depois de uma revisão beta) | Responsável |
| Angola | A App Store tem loja em Angola (apps.apple.com/ao) | Escolher Angola e os outros países no App Store Connect |
| Fora da App Store | Mercados alternativos e distribuição pela web só para utilizadores na UE; o programador tem de cumprir critérios financeiros (por exemplo pontuação D-U-N-S, auditoria ou carta de crédito de 1 milhão USD) | Não aplicável em Angola |

Perfis do eas.json (sem segredos):

| Perfil | Android | iOS |
|---|---|---|
| `development` | APK de depuração | Compilação Debug para aparelho registado |
| `development-simulador` | Igual | Compilação para o simulador do Xcode |
| `preview` | APK de lançamento, distribuição interna | Release com aprovisionamento ad hoc (aparelhos registados) |
| `production` | AAB para lojas | Release para a App Store e TestFlight |
| `producao-play` | AAB com `NOTHING_CANAL=play` | Igual a production |
| `ios-notas`, `ios-tarefas`, `ios-pdf`, `ios-treino`, `ios-chat` | Igual a production | App autónoma (NOTHING_APP) com identificador próprio |

Comandos (o responsável inicia sessão na Expo e na Apple quando pedido):

```
npx eas-cli build -p ios --profile production          # NOTHING para iPhone
npx eas-cli build -p ios --profile ios-notas           # Notas autónoma
npx eas-cli submit -p ios --latest                     # enviar para o TestFlight
```

## Plano por fases

Esforço relativo: P (pequeno, dias), M (médio, uma a duas semanas), G (grande, várias semanas).

### Fase 1: apps (M no total)

1. Compilar a app NOTHING para iPhone com o perfil `development-simulador` e corrigir o que falha no iOS (P a M). Pontos conhecidos: no iOS o launcher tem de abrir numa grelha de apps em vez do ecrã inicial, esconder Store, Centro de som, APIs, Correio e Ficheiros, e esconder as funções que dependem de modules/ponto (central, acessibilidade, papel de parede, bloqueio por VPN, teclado).
2. Configuração iOS em app.json: textos de permissão em falta (calendário e fotografias vêm dos plugins; juntar NSMotionUsageDescription se usar passos e NSHealthShareUsageDescription na fase do HealthKit), UIBackgroundModes audio para Rádio e Música, ITSAppUsesNonExemptEncryption (P).
3. Apps autónomas Notas, Tarefas, PDF e Treino (P cada); Conversas sem Perto de mim (M, por causa da chave APNs e das respostas de cifra).
4. Saúde com HealthKit (G) e Relógio com AlarmKit (M), quando as anteriores estiverem na App Store.
5. TestFlight interno, depois externo, depois envio à App Store.

### Fase 2: widgets e Live Activities (M)

1. `npx expo install expo-widgets` e plugin com o `groupIdentifier` (grupo partilhado entre a app e os widgets).
2. Widgets: Hoje (agenda e tarefas), Saúde (passos e água), Jejum (tempo decorrido), Notas fixadas, Rádio a tocar. Tamanhos pequeno e médio no ecrã principal; circular, rectangular e em linha no ecrã de bloqueio. Botões interactivos (iOS 17 ou superior) para marcar tarefa feita ou beber água.
3. Live Activities: sessão de treino (série actual e descanso), jejum, temporizador do Relógio.
4. Controlos no Centro de controlo (iOS 18 ou superior) com `@kingstinct/expo-apple-targets`, se o `expo-widgets` não os cobrir.

### Fase 3: FDAIE com App Intents (G)

1. Alvo App Intents (Swift) com as ferramentas do FDAIE que fazem sentido sem a app aberta: criar nota, criar tarefa, próxima reunião, começar jejum, iniciar treino, perguntar ao FDAIE (abre a app com a pergunta).
2. App Shortcuts com frases em português para a Siri, a Spotlight e o botão de acção.
3. Filtros de foco para Tarefas e Notas.
4. Opcional: extensão de teclado com a escrita a deslizar do teclado NOTHING (G), e app watchOS (G).

## Fontes

- Regras da App Store (2.5.2, 2.5.4, 2.5.8, 4.2, 4.3, 4.7, 5.4): https://developer.apple.com/app-store/review/guidelines/
- Tempo de revisão: https://developer.apple.com/distribute/app-review/
- Inscrição e custo: https://developer.apple.com/support/enrollment/
- App Store em Angola: https://apps.apple.com/ao/iphone/charts
- UE (mercados alternativos e distribuição pela web): https://developer.apple.com/support/apps-in-the-eu/
- expo-widgets no SDK 58: https://docs.expo.dev/versions/v58.0.0/sdk/widgets/
- Plugin de alvos Apple: https://www.npmjs.com/package/@kingstinct/expo-apple-targets
- AlarmKit: https://developer.apple.com/documentation/alarmkit
