# NOTHING em Huawei: ecrã inicial predefinido e alternativas

Data: 26/12/2026. Aparelho do dono: Huawei Mate 60, modelo ALN-AL00, HarmonyOS 4.2.

## Conclusão

O ALN-AL00 é o modelo da versão chinesa (sufixo AL00). Nos Huawei e Honor vendidos na China, a Huawei bloqueia desde o EMUI 9 a escolha de um ecrã inicial de terceiros como predefinido. O HarmonyOS 4.x chinês mantém esse comportamento. Não é uma falha do NOTHING e não há forma oficial de o contornar sem alterar o sistema.

Fontes:
- Notebookcheck, 14/01/2019: o EMUI 9.0 (Android 9) deixa de permitir launchers de terceiros, só na China, por razões de segurança e desempenho invocadas pela Huawei; sem solução indicada. https://www.notebookcheck.net/Huawei-now-blocking-third-party-Android-launchers-in-China.394336.0.html
- Smart Launcher, problemas por fabricante: alguns aparelhos Huawei e Honor não mostram a opção de escolher outro ecrã inicial, aparentemente só os importados da China; o firmware também repõe o ecrã inicial da Huawei depois de actualizações ou fechos inesperados. https://docs.smartlauncher.net/device-specific-issues/huawei-honor

O HarmonyOS NEXT (5.0 e seguintes) não instala APK. O NOTHING só funciona em HarmonyOS até à versão 4.

## O que o NOTHING declara

Gerado pelo plugin plugins/withLauncher.js na actividade principal:
- intent-filter com action MAIN e categorias HOME e DEFAULT, o que coloca o NOTHING na lista de ecrãs iniciais do Android.
- launchMode singleTask, stateNotNeeded, resizeableActivity e resumeWhilePausing, como o Launcher3.
- configChanges alargado (idioma, densidade, escala de texto, navegação, entre outros) para não recarregar o JavaScript; no Huawei isto tornava o regresso ao início lento.
- Tema da janela com windowShowWallpaper e fundo transparente, para mostrar o fundo do sistema.

Declarado em modules/ponto/android/src/main/AndroidManifest.xml:
- Consulta de pacotes com action MAIN e categoria HOME (saber qual é o ecrã inicial actual) e pacotes de ícones ADW e Nova.
- Widgets: ClockWidget, WeekWidget, BatteryWidget, PlayerWidget, SearchWidget (APPWIDGET_UPDATE).
- Definições rápidas: FdaieTile, VoiceTile (Falar com o FDAIE), MusicTile.
- Assistente: AssistActivity com ASSIST, VOICE_COMMAND e SEARCH_LONG_PRESS.
- Serviços: papel de parede animado (PontoWallpaper), leitor de notificações para média (MediaListener), acessibilidade para o controlo do telefone (PontoAccessibility) e teclado (KeyboardService).

Na app (packages/core/launcher.ts e launcher/screens.tsx):
- isHuaweiChina reconhece Huawei e Honor com modelo terminado em AL00, TL00, AN00, CL00, DL00, BD00 e semelhantes.
- Nesses aparelhos, o aviso "Tornar o NOTHING o ecrã inicial" não aparece no início, e as Definições, Ecrã inicial mostram um cartão que explica o bloqueio e as alternativas.
- Nos Huawei de versão global, o cartão mostra os passos: Apps predefinidas, Iniciador; Arranque de apps em gestão manual; reinício se o NOTHING não aparecer; navegação por três botões em alguns EMUI.

## O que funciona no Mate 60 chinês

| Função | Como usar | Estado |
|---|---|---|
| NOTHING como app | Abrir pelo ícone | Implementado |
| Ícone na barra inferior da Huawei | Arrastar o ícone do NOTHING para a barra do ecrã inicial da Huawei | Funciona por desenho do sistema; por verificar no aparelho |
| Widgets do NOTHING no ecrã da Huawei | Tocar sem largar no ecrã inicial da Huawei, Widgets (ou Cartões de serviço), NOTHING | Implementado; a Huawei pode mostrar widgets Android na secção própria. Por verificar no aparelho |
| Definições rápidas | Abrir o painel, editar, juntar FDAIE, Falar com o FDAIE e Música | Implementado (TileService); por verificar no aparelho |
| Entrada do assistente | Definições, Apps, Apps predefinidas, Assistente: escolher NOTHING (FDAIE) | Implementado (ASSIST e VOICE_COMMAND); a disponibilidade da escolha no HarmonyOS chinês está por verificar |
| Papel de parede | Temas do NOTHING aplicam fundo de início e bloqueio com SET_WALLPAPER | Implementado; por verificar no aparelho |
| Ecrã inicial predefinido | Não disponível | Limitado pelo sistema |
| Botão de início abre o NOTHING | Não disponível | Limitado pelo sistema |

## Lista de verificação no aparelho

Instalar a versão mais recente do APK e registar o resultado de cada linha (Sim, Não, Parcial) com uma captura de ecrã.

1. Instalação: o APK instala sem erro; a app abre e mostra o início.
2. Detecção: Definições do NOTHING, Ecrã inicial mostra o cartão "ALN-AL00: versão chinesa" e a loja indicada é a AppGallery.
3. Escolha do ecrã inicial: em Definições da Huawei, Apps, Apps predefinidas, confirmar se existe a opção Iniciador ou Ecrã inicial e se o NOTHING aparece. Registar o texto exacto do menu.
4. Escolha do Android: tocar em "Mostrar a escolha do Android" e registar o que acontece.
5. Ícone na barra: fixar o NOTHING na barra inferior e abrir a partir dela 5 vezes; medir o tempo até ao início aparecer.
6. Widgets: juntar cada um dos cinco widgets (relógio, semana, bateria, leitor, pesquisa); confirmar que actualizam e que o toque abre o NOTHING.
7. Definições rápidas: juntar os três atalhos; tocar em cada um com o ecrã desbloqueado e bloqueado.
8. Assistente: escolher o FDAIE como assistente; testar toque longo no botão de início (se a navegação for por botões) e o atalho Falar com o FDAIE.
9. Voz: dizer "volume 30" e "que tempo faz"; registar se o reconhecimento funciona sem rede e com rede.
10. Controlo do telefone: ligar o serviço de acessibilidade do NOTHING; pedir "faz: abre as definições de Wi-Fi"; confirmar que pede confirmação em botões arriscados.
11. Bateria: em Definições da Huawei, Bateria, Arranque de apps, pôr o NOTHING em gestão manual com as três opções ligadas; confirmar que os widgets e o leitor de música continuam a funcionar 30 minutos depois de bloquear o ecrã.
12. Papel de parede: aplicar dois temas prontos com fundo de início e bloqueio; confirmar ambos.
13. Modelo de IA: descarregar Qwen2.5 0.5B, fazer três perguntas e registar o tempo de resposta.
14. Estabilidade: usar 15 minutos; em Definições do NOTHING, Registo de erros, confirmar que não há erros fatais.

## Huawei P40 Pro (aparelho de teste, desde 29/12/2026)

### Factos verificados

| Facto | Valor | Fonte |
|---|---|---|
| Modelos | ELS-NX9 e ELS-N04 (versão global); ELS-AN00 e ELS-TN00 (China) | GSMArena |
| Lançamento | Anunciado a 26/03/2020, à venda a 07/04/2020 | GSMArena |
| Serviços Google | Não tem serviços Google Play nem Play Store; tem HMS Core e AppGallery | GSMArena |
| Sistema global | EMUI 10.1 de origem, depois EMUI 11 e EMUI 12 (EMUI 12 global a partir de Janeiro de 2022) | Notebookcheck |
| Versão do Android | EMUI 10 a 12 assentam no Android 10 (API 29). A Huawei não o diz oficialmente; a GSMArena lista "Android 10, EMUI 12" e a HuaweiCentral confirma pela comunidade. A Notebookcheck supõe Android 11 sem confirmação. O NOTHING trata o aparelho como API 29 | GSMArena, HuaweiCentral |
| Sistema na China | HarmonyOS, até ao HarmonyOS 4.2 | HuaweiCentral |
| Outro sistema operativo | Não é possível: a Huawei deixou de dar códigos de desbloqueio do carregador de arranque a 24/05/2018; os aparelhos lançados depois dessa data nunca os tiveram | GSMArena |
| Ecrã inicial de terceiros (global) | Permitido: Definições, Apps, Apps predefinidas, Ecrã inicial (em inglês, Home app) | Techbone (EMUI 10) |
| Ecrã inicial de terceiros (China) | Bloqueado desde o EMUI 9 nos aparelhos chineses; o HarmonyOS 4.2 do Mate 60 chinês mantém o bloqueio. O ELS-AN00 e o ELS-TN00 caem neste caso | Notebookcheck, teste no Mate 60 |

Versão mínima do NOTHING: `minSdkVersion` 26 (app.json, expo-build-properties). O Expo SDK 58 aceita a partir de 21 (EXPO_SDK_MINIMAL_SUPPORTED_VERSIONS em expo-build-properties), o React Native 0.88 usa 24 por defeito e o Health Connect 1.1.0 pede 26. Como 26 é inferior a 29, o NOTHING e as apps autónomas instalam no P40 Pro sem alterações.

### O que funciona e o que muda sem serviços Google

| Função | No P40 Pro | Como |
|---|---|---|
| Ecrã inicial do NOTHING | Funciona na versão global | Passos abaixo. Na versão chinesa só como app |
| Perto de mim (Conversas) | Funciona noutro modo | Sem serviços Google, NearbyModule.kt passa para NearbyFallback.kt: Bluetooth clássico do Android (RFCOMM sem emparelhamento), apresentação com compromisso e revelação e 6 algarismos de confirmação (NearbyWire.kt), mensagens cifradas ponta a ponta como antes. Só encontra telefones no mesmo modo; um telefone com serviços Google escolhe "Falar com telefones Huawei (modo Bluetooth)" no ecrã |
| Posição (Tempo, Mapas) | Funciona noutro modo | O expo-location do SDK 58 lê a posição só pelo FusedLocationProviderClient dos serviços Google e falha aqui. Sem serviços Google, getPlace pede a posição ao LocationManager do Android (PlatformLocation.kt): rede, que nos Huawei é servida pelo HMS Core, ou GPS; sem resposta, a última conhecida |
| Passos | Funciona | Sensor do telefone (Steps.kt, TYPE_STEP_COUNTER), com a autorização de actividade física |
| Health Connect (relógios) | Não existe | Precisa da Play Store. A app Saúde mostra os passos do telefone e os registos manuais, com botões directos |
| NOTHING Watch (Wear OS) | Não existe | Os relógios Wear OS só emparelham com telefones com serviços Google. watchSync.ts não arranca e o ecrã do relógio explica porquê |
| Avisos (Jejum e outros) | Funcionam | São notificações locais do expo-notifications; o NOTHING não pede token de notificações remotas (Firebase) |
| Vídeo do YouTube e páginas | Funcionam | WebView do sistema; não depende de apps Google |
| Abrir a loja para uma app | Funciona | Launcher.storeIntent usa a AppGallery quando não há Play Store |
| Bloqueio de anúncios (VPN) | Funciona | Ver bateria abaixo, para o Android não o fechar |

A ficha do aparelho (packages/core/capabilities.ts, Capabilities.kt) dá hasGms, isHuawei, apiLevel, HMS, HarmonyOS, Bluetooth e sensores. As Definições, Ecrã inicial mostram o cartão "Neste telefone, sem serviços Google" com uma linha por função afectada.

### Preparar o P40 Pro

1. Instalar o APK: Definições, Segurança, Mais definições, Instalar apps de fontes externas; autorizar a app que abre o ficheiro (o navegador ou os Ficheiros). Antes de instalar, confirmar o SHA-256 do ficheiro com o publicado no lançamento do GitHub (num computador: `sha256sum NOTHING.apk`). As actualizações feitas pelo próprio NOTHING já confirmam o SHA-256 (docs/DISTRIBUICAO.md).
2. Ecrã inicial: Definições, Apps, Apps predefinidas, Ecrã inicial: escolher NOTHING. Se não aparecer, reiniciar o telefone depois de instalar. Em alguns EMUI, a navegação por gestos só funciona com o ecrã inicial da Huawei: usar os três botões.
3. Arranque de apps: Definições, Bateria, Arranque de apps: em NOTHING, desligar Gerir automaticamente e ligar Arranque automático, Arranque secundário e Executar em segundo plano. Sem isto o EMUI fecha o NOTHING, os widgets, o leitor e a VPN de bloqueio.
4. Optimização de bateria: nas Definições, pesquisar Optimização da bateria, mostrar Todas as apps, NOTHING, Não permitir.
5. Bloqueio de anúncios ao arrancar: activar a VPN sempre activa do Android para o NOTHING (o ecrã de Anúncios abre essas definições).
6. Fixar o NOTHING nas apps recentes (deslizar a carta para baixo e tocar no cadeado), quando o EMUI o oferecer.
7. Perto de mim: ligar o Bluetooth e a localização (no Android 10 a pesquisa Bluetooth só devolve aparelhos com a localização ligada) e aceitar o pedido para tornar o telefone visível durante 5 minutos.

AppGallery: publicar exige conta de programador Huawei com verificação de identidade (docs/DISTRIBUICAO.md). A Huawei também tem o Nearby Service do HMS Core, que precisaria do SDK da Huawei e do ficheiro agconnect-services.json; não foi usado para não depender de uma conta e porque só falaria com telefones Huawei.

### Lista de verificação no P40 Pro

1. Instalação: o APK instala no EMUI do aparelho (registar a versão: Definições, Acerca do telefone).
2. Ficha: Definições do NOTHING, Ecrã inicial mostra "Neste telefone, sem serviços Google" com Perto de mim, Posição, Health Connect e NOTHING Watch.
3. Ecrã inicial: escolher NOTHING em Apps predefinidas; o botão de início abre o NOTHING; repetir depois de reiniciar.
4. Posição: Tempo e Mapas, A minha posição, com a localização ligada; registar o tempo até aparecer e se é exacta.
5. Perto de mim entre o P40 Pro e outro telefone: no outro (com serviços Google) escolher o modo Bluetooth; nos dois, Começar a procurar; confirmar que cada um vê o outro, que os 6 algarismos coincidem, que as mensagens chegam nos dois sentidos e que Parar fecha a ligação nos dois.
6. Perto de mim com recusa: recusar num lado e confirmar que o outro deixa de mostrar o pedido.
7. Passos: andar 100 passos e confirmar a contagem no Bem-estar.
8. Saúde, Relógio: mostra "Health Connect em falta" com Passos do telefone e Registar o sono, sem erros.
9. Jejum: começar um jejum curto e confirmar o aviso local.
10. Bloqueio de anúncios: ligar, bloquear o ecrã 30 minutos e confirmar que continua activo.
11. Registo de erros: depois de 15 minutos, sem erros fatais.

### Verificação sem o aparelho

- Protocolo do modo Bluetooth (NearbyWire.kt) no JVM: `KOTLINC=/caminho/kotlinc scripts/kotlin/check-nearby-wire.sh`.
- Ficha do aparelho e autorizações: `npx jest __tests__/huaweiCapabilities.test.ts`.

### Fontes (P40 Pro)

- GSMArena, Huawei P40 Pro, ficha técnica: https://www.gsmarena.com/huawei_p40_pro-10152.php
- Notebookcheck, 10/01/2022, EMUI 12 global para as séries P40, Mate 30 e Mate 40: https://www.notebookcheck.net/Huawei-starts-EMUI-12-global-rollout-for-the-P40-Mate-30-and-Mate-40-series.591619.0.html
- HuaweiCentral, EMUI 12 mantém o Android 10: https://www.huaweicentral.com/why-huawei-emui-12-is-not-using-android-12/
- HuaweiCentral, P40 Pro com HarmonyOS 4.2 na China: https://www.huaweicentral.com/if-huawei-p40-pro-can-get-harmonyos-4-2-in-china-then-why-not-emui-14-2-globally/amp/
- GSMArena, 24/05/2018, fim dos códigos de desbloqueio: https://www.gsmarena.com/huaweis_bootloader_unlock_service_is_being_shut_down-news-31268.php
- Techbone, ecrã inicial predefinido no EMUI 10: https://www.techbone.net/huawei/smartphone/standard-app-for-launcher
- Don't kill my app, Huawei (arranque de apps e optimização de bateria): https://dontkillmyapp.com/huawei
- Notebookcheck, 14/01/2019, bloqueio de ecrãs iniciais na China: https://www.notebookcheck.net/Huawei-now-blocking-third-party-Android-launchers-in-China.394336.0.html
