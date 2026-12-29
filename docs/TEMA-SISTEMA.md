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

## Ficheiros

- modules/ponto/android/src/main/java/expo/modules/ponto/SystemTheme.kt: painel, cores dinâmicas, fundo do tema, cópia e reposição, modo escuro, Samsung.
- modules/ponto/android/src/main/java/expo/modules/ponto/PontoSystemModule.kt: módulo PontoSystem (tem de constar de modules/ponto/expo-module.config.json).
- launcher/shade.ts: gesto para o painel do telefone.
- launcher/systemTheme.tsx e launcher/systemColors.ts: Definições, Aparência, Aplicar ao telefone.
