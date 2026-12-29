# Tema do NOTHING no sistema do telefone

Este documento explica o que o NOTHING consegue fazer ao aspecto do próprio telefone (painel de notificações, definições rápidas, definições, teclado e outras apps) e o que não consegue, num Android normal ou numa Samsung com One UI, sem acesso de sistema nem APIs privadas.

## Resumo

| Pedido | Possível | Como |
| --- | --- | --- |
| Puxar para baixo no ecrã inicial abre o painel do telefone | Sim | StatusBarManager do Android, com a permissão normal EXPAND_STATUS_BAR |
| Dois dedos abrem as definições rápidas | Sim | O mesmo, com expandSettingsPanel |
| Cores do painel, das definições e do teclado com o tema do NOTHING | Sim, no Android 12 ou superior | Fundo gerado com as cores do tema; o Android tira as cores do sistema do fundo |
| Mudar o modo escuro do telefone | Não | Só o Android o muda (precisa de WRITE_SECURE_SETTINGS); o NOTHING abre o ecrã certo |
| Mudar a forma do painel da One UI | Não | Só o Galaxy Themes ou o Good Lock (módulo QuickStar), da Samsung; o NOTHING abre-os |
| O NOTHING usar as cores do telefone | Sim | Lê as cores dinâmicas do Android 12 ou superior e escolhe a cor de destaque mais próxima |
| Pintar o painel de notificações e as definições rápidas do próprio telefone com o tema | Não, sem root | O sistema desenha-os; ver Centro próprio |
| Centro de notificações e controlo com o tema do NOTHING, puxado do topo em qualquer app | Sim, fora da Play Store | Centro próprio: serviço de acessibilidade só para desenhar por cima das apps |

## Painel do telefone a partir do ecrã inicial

- Puxar para baixo em qualquer ponto do ecrã inicial abre o painel de notificações do telefone. Com dois dedos, ou quando o segundo dedo chega a meio do gesto, abre as definições rápidas. Numa página com scroll, só com a página no topo.
- Ordem das tentativas (launcher/shade.ts): PontoSystem.expandNotificationsPanel (SystemTheme.kt), depois a chamada antiga PontoExtra.expandStatusBar, depois a acção do controlo do telefone (Acessibilidade), se estiver ligado. Se o sistema recusar tudo, abre a Central do NOTHING.
- Os botões da Central no ecrã inicial saíram. A Central do NOTHING continua em Definições, Notificações e atalhos, porque tem o que o painel do telefone não tem: histórico das notificações, adiar uma notificação e o FDAIE junto da música. A faixa do topo dentro das apps e a pega por cima das outras apps ficam desligadas na passagem para o painel do telefone (uma só vez); podem ser ligadas de novo nas Definições.
- No Huawei Mate 60 com HarmonyOS 4.2 chinês, o NOTHING não pode ser o ecrã inicial, por isso este gesto não se aplica.

## Aplicar o tema ao telefone

Desde o Android 12, o sistema calcula as cores (Material You) a partir do fundo do ecrã. Na Samsung, a Paleta de cores da One UI faz o mesmo. Uma app normal pode mudar o fundo com a permissão SET_WALLPAPER, por isso o NOTHING aplica o tema por essa via:

1. Gera uma imagem do tamanho do ecrã (no máximo 1440 por 3200) com a cor de fundo do tema, uma grelha de pontos neutra e um disco grande na cor de destaque (cerca de um quarto do ecrã).
2. O Android ignora as cores neutras ao escolher a cor de partida, por isso a cor de destaque passa a ser a cor do painel, das definições e do teclado.
3. Aplica a imagem ao início e ao bloqueio, ou só ao início.

Limites:

- Uma cor de destaque pouco viva (grafite, areia) pode levar o Android a escolher outra cor. O NOTHING avisa antes.
- Na Samsung, confirme em Definições, Fundo e estilo, Paleta de cores, a primeira paleta (a que vem do fundo).
- Antes do Android 12, o fundo muda mas as cores do sistema não.
- Com o fundo animado do NOTHING activo, o NOTHING não troca de fundo: guarda as cores e o fundo animado devolve-as ao Android (onComputeColors em PontoWallpaper.kt).

### Cópia e reposição do fundo anterior

- Antes de aplicar, o NOTHING tenta guardar uma cópia do fundo actual (WallpaperManager.getWallpaperFile). Guarda só a primeira cópia, a do fundo de antes do NOTHING.
- A partir do Android 13, uma app normal em geral não pode ler o fundo actual (é preciso uma permissão de sistema). Também não há cópia de um fundo animado. Nesses casos o NOTHING avisa antes de aplicar.
- Repor o fundo anterior: usa a cópia, se existir; senão volta a imagem escolhida no NOTHING, se houver; senão o fundo de origem do telefone (WallpaperManager.clear).

## Modo escuro

- O NOTHING segue o modo claro ou escuro do telefone com o tema Automático.
- Mudar o modo do telefone exige WRITE_SECURE_SETTINGS, que uma app instalada não recebe. O botão "Abrir o modo escuro do telefone" abre o ecrã do modo escuro (ou as definições do ecrã, quando o primeiro não existe).

## Samsung: painel e Good Lock

- A cor do painel da One UI segue a Paleta de cores (ver acima).
- A forma do painel, a disposição dos botões e a transparência só mudam com o Galaxy Themes ou com o Good Lock, módulo QuickStar. O NOTHING abre essas apps, ou a Galaxy Store se não estiverem instaladas. Não usa APIs privadas nem altera ficheiros do sistema.

## Cores do telefone no NOTHING

- "Usar as cores do telefone" lê as cores dinâmicas do Android 12 ou superior (android.R.color.system_accent1_500) e escolhe a cor de destaque do NOTHING mais próxima. Antes do Android 12, usa a cor viva que o Android extrai do fundo.
- Volta a ler as cores sempre que o NOTHING regressa à frente, por isso segue as mudanças de fundo do telefone.
- Com as duas opções ligadas (tema aplicado ao telefone e cores do telefone no NOTHING), as cores ficam iguais nos dois sentidos.
- A escolha é a cor de destaque mais próxima entre as 16 do NOTHING. Para a cor exacta, o tema (packages/core/theme.tsx) precisa de aceitar uma cor livre além das 16 com nome.

## Centro próprio

### Porque o painel do telefone não muda

O painel de notificações e as definições rápidas pertencem ao SystemUI, que só aceita outro aspecto com root ou com uma camada assinada pelo fabricante (as sobreposições RRO de os/os-overlay.yml só funcionam com root ou numa ROM própria). Na One UI o painel segue apenas a Paleta de cores tirada do fundo, e na EMUI 10 (Huawei P40 Pro) não há Material You, por isso o painel nem muda de cor.

### O que o NOTHING faz em vez disso

O centro próprio substitui o painel do telefone no dia a dia, como as apps de painel conhecidas:

- Uma faixa transparente com a altura da barra de estado, no topo do ecrã, por cima de qualquer app. Puxar para baixo nela abre o centro do NOTHING, que segue o dedo. Pode ocupar toda a largura ou só metade (a outra metade continua a abrir o painel do Android).
- O centro é desenhado em Views nativas do Android (centro/CentroPainel.kt), sem React Native, para abrir depressa e mesmo com o NOTHING fechado.
- Conteúdo: relógio e data, bateria, controlos (Wi-Fi, dados móveis, Bluetooth, lanterna, Não incomodar, rotação, localização, modo de avião, ponto de acesso, NFC), brilho e volume, cartão da música com anterior, tocar ou pausa, seguinte e posição, e as notificações agrupadas como no Android (conversas, avisos por app, silenciosas), com expandir, abrir, acções da própria notificação, resposta escrita (RemoteInput), adiar 15 minutos, 1 hora ou 2 horas, limpar ao deslizar para o lado e limpar tudo.
- Botão Android: fecha o centro e abre o painel do próprio telefone. Botão das definições: abre esta secção do NOTHING (nothingapp://m/ponto/centro).
- No ecrã inicial do NOTHING, o gesto para baixo também abre o centro próprio quando está ligado (launcher/shade.ts).

### O que cada controlo consegue fazer

O NOTHING é compilado para o Android 15 ou seguinte, e o Android limita o que uma app comum pode mudar. A tabela está em CentroLogica.kt (Capacidades) e aparece nas Definições, por controlo, no telefone da pessoa.

| Controlo | Samsung S24 Ultra (Android 16) | Huawei P40 Pro (EMUI 10, Android 10) |
| --- | --- | --- |
| Wi-Fi | Abre o painel do Wi-Fi do Android | Abre as definições do Wi-Fi (a EMUI não tem os painéis do Android 10) |
| Dados móveis | Abre o painel da Internet | Abre as definições da rede móvel |
| Bluetooth | Para ligar, o Android pergunta; para desligar, abre as definições | Liga e desliga no centro |
| Lanterna | Liga e desliga no centro | Liga e desliga no centro |
| Não incomodar | No centro, depois de autorizar o acesso ao Não incomodar | O mesmo |
| Rodar ecrã, brilho | No centro, depois de autorizar Modificar definições do sistema | O mesmo |
| Localização, modo de avião, ponto de acesso | Abrem as definições (reservados ao sistema) | O mesmo |
| NFC | Abre o painel do NFC | Abre as definições do NFC |
| Volume | No centro (música) | No centro |

Os mosaicos que abrem um ecrã do Android mostram um canto marcado e dizem por baixo do nome se abrem o painel ou as definições. Toque longo num mosaico abre as definições desse controlo. Com o telefone bloqueado com PIN, padrão ou impressão digital, só os controlos directos funcionam: os ecrãs do Android não abrem por cima do bloqueio.

### Ecrã de bloqueio, ecrã completo, rotação e bateria

- No bloqueio seguro, as notificações secretas não aparecem e as privadas mostram só a app, como no Android, excepto se a pessoa ligar "Conteúdo das notificações no bloqueio" no NOTHING. A escolha feita nas definições do Android para cada app ganha à da notificação. Acções e respostas ficam para depois de desbloquear. A opção "No ecrã de bloqueio" desligada devolve o topo ao Android enquanto o telefone está bloqueado.
- Em ecrã completo (vídeo, jogos), a faixa deixa passar o toque, para o gesto do Android mostrar as barras. No Android 11 ou seguinte vê-se pelas margens da janela (WindowInsets); antes, pela visibilidade da interface. Pode ser desligado em "Livre em ecrã completo".
- A faixa ajusta-se à rotação e ao recorte da câmara. A navegação por gestos não é afectada (os gestos do Android são nas margens de baixo e dos lados). O centro fecha com o gesto ou o botão de voltar, ao deslizar para cima no cabeçalho ou na pega, com o botão de início, quando outra app vem para a frente e quando o ecrã se desliga.
- Sem consultas periódicas. A faixa ouve só o ecrã ligado ou desligado, o desbloqueio e o botão de início. O centro aberto ouve o estado dos controlos (avisos do Android e ContentObserver do brilho e da rotação) e deixa de ouvir quando fecha. As notificações e a música chegam pelo MediaListener; com o centro fechado, esses avisos não fazem nada. A posição da música actualiza-se uma vez por segundo, só com o centro aberto e a música a tocar.

### Tema

- O tema activo é traduzido em packages/services/centro/tema.ts (cores do modo activo, cantos, traço, densidade, letra do corpo, títulos em pontos, ícones em pontos, superfície e movimento) e enviado ao Kotlin (PontoCentro.definirTema) sempre que muda, por aoMudarTema (packages/core/temas/estado.ts). O centro aberto redesenha-se logo.
- O pacote fica guardado no telefone (SharedPreferences "ponto_centro"): o centro abre com as cores certas depois de reiniciar, antes de o NOTHING arrancar.
- O Kotlin corrige o contraste do texto (CentroLogica.kt, Contraste) para o centro ficar legível com qualquer tema, incluindo os temas da pessoa.
- Letras: a letra de pontos vem de res/font/doto.ttf do módulo. As outras procuram os ficheiros da app compilada (assets/fonts ou recurso raw do React Native); sem eles, usam a letra do sistema (mono para JetBrains Mono). Confirmar no telefone.
- Superfície de vidro: no Android 12 ou seguinte, com o desfoque entre janelas ligado no telefone, a app de trás fica desfocada.

### Painel do telefone (Samsung e Huawei)

Quando a pessoa abre o painel do próprio telefone, ele continua a seguir só a paleta do sistema. A opção "A paleta do telefone acompanha o tema" (ligada por defeito) diz as cores do tema ao fundo animado do NOTHING (setLiveWallpaperColors), para a Paleta de cores da One UI e o Material You mudarem sem trocar de fundo. Com uma imagem fixa, use Aparência, Aplicar ao telefone. Na EMUI 10 o painel não muda de cor.

### Serviço, autorizações e Play Store

- O centro usa um serviço de acessibilidade próprio (centro/CentroService.kt, "NOTHING, centro de notificações e controlo"), separado do controlo do telefone pelo FDAIE: não lê o conteúdo das janelas (canRetrieveWindowContent false) nem faz gestos. Serve só para o Android deixar desenhar por cima das apps (TYPE_ACCESSIBILITY_OVERLAY). Numa app instalada fora da loja, o Android 13 ou seguinte pede antes as definições restritas.
- As notificações precisam do acesso às notificações (o mesmo da Central). Brilho e rotação precisam de Modificar definições do sistema; o Não incomodar, do acesso ao Não incomodar.
- A Play Store só aceita a acessibilidade para ajudar pessoas com deficiência. A versão para a Play Store (NOTHING_CANAL=play, plugins/withPlayPolicy.js) retira o serviço do manifesto, e as apps autónomas também (plugins/withSolo.js). Aí shade.available() é false e as Definições explicam porquê. O centro fica na versão do GitHub e das lojas alternativas.
- Ligar o centro desliga a pega antiga do painel (Overlay.kt), que fazia o mesmo de forma mais limitada.
- Configuração inicial: passo opcional "Centro do NOTHING" (packages/services/setup, centro_proprio), registado por launcher/centroProprio.tsx.

### Interface para o JavaScript

modules/ponto/centro.ts, exportado também por modules/ponto/index.ts e @nothing/native/centro:

- shade.available(), shade.status(): estado, opções e tabela dos controlos deste telefone;
- shade.enable(), shade.disable(), shade.openSetup() (abre a Acessibilidade no serviço do centro; mostrar antes a explicação);
- shade.setTheme(payload), shade.setOptions({ zona, noBloqueio, conteudoNoBloqueio, livreEmEcraCompleto });
- shade.open(), shade.close(); shade.openNotificationAccess(), openWriteSettings(), openDndAccess().

### Verificação

- Regras puras do Kotlin (tema, contraste, agrupamento, bloqueio, tabela dos controlos, gesto, glifos): `KOTLINC=/caminho/kotlinc scripts/kotlin/check-centro.sh`.
- Tipos do Kotlin contra as classes do Android sem o Gradle: `ANDROID_JAR=/caminho/android-all.jar KOTLINC=/caminho/kotlinc scripts/kotlin/check-centro-android.sh` (por exemplo org.robolectric:android-all 16).
- JavaScript: __tests__/centro-proprio.test.ts.
- No telefone: puxar do topo em várias apps, rodar o ecrã, vídeo em ecrã completo, ecrã de bloqueio com PIN, responder a uma mensagem, controlos de cada linha da tabela, mudar de tema com o centro aberto.

## Ficheiros

- modules/ponto/android/src/main/java/expo/modules/ponto/SystemTheme.kt: painel, cores dinâmicas, fundo do tema, cópia e reposição, modo escuro, Samsung.
- modules/ponto/android/src/main/java/expo/modules/ponto/PontoSystemModule.kt: módulo PontoSystem (tem de constar de modules/ponto/expo-module.config.json).
- launcher/shade.ts: gesto para o painel do telefone.
- launcher/systemTheme.tsx e launcher/systemColors.ts: Definições, Aparência, Aplicar ao telefone.
- modules/ponto/android/src/main/java/expo/modules/ponto/centro/: centro próprio (CentroLogica.kt regras puras, CentroService.kt, CentroJanela.kt, CentroPainel.kt, CentroVistas.kt, CentroSistema.kt, CentroEstado.kt, CentroModule.kt).
- modules/ponto/centro.ts, packages/services/centro/ e launcher/centroProprio.tsx: interface, tema e Definições do centro próprio.
