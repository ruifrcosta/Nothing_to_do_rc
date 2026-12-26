# Referências open source para o NOTHING

Data da pesquisa: 26/12/2026. Âmbito: projectos que podem ser reutilizados no APK único do NOTHING (licença MIT, Expo SDK 58, React Native 0.88, módulo Expo local em Kotlin) e práticas de launchers de referência.

## Critérios

| Veredicto | Quando se aplica |
|---|---|
| incorporar código | Licença permissiva (Apache-2.0, MIT, BSD, Unlicense). Exige manter o aviso de copyright, o texto da licença e, no caso Apache-2.0, o ficheiro NOTICE. |
| incorporar só se o NOTHING passar a GPL-3.0 | GPL ou AGPL. Copiar código obriga a distribuir o NOTHING sob GPL-3.0 (ou AGPL-3.0). |
| usar como app companheira | Instalar lado a lado; o launcher detecta o pacote e abre a app ou o seu intent. Não há mistura de código. |
| só como referência | Código fechado, sem licença, ou esforço desproporcionado. Estudar comportamento e UX. |

Esforço de integração: Baixo (dados ou biblioteca isolada), Médio (portar módulos Kotlin para o módulo Expo), Alto (app inteira ou motor nativo), Muito alto (depende de internos do AOSP).

## 1. Aplicações

| Projecto | Repositório oficial | Licença (fonte lida) | Stack | Esforço | Veredicto |
|---|---|---|---|---|---|
| OpenTune | https://github.com/Arturo254/OpenTune | GPL-3.0-or-later, lida na ficha F-Droid https://f-droid.org/en/packages/com.Arturo254.opentune ; ficheiro LICENSE não verificado (repositório inacessível nesta sessão) | Kotlin, Compose, Material 3 (cliente YouTube Music) | Alto | usar como app companheira |
| NewPipe | https://github.com/TeamNewPipe/NewPipe | GPL-3.0, https://raw.githubusercontent.com/TeamNewPipe/NewPipe/master/LICENSE | Java e Kotlin, Views | Alto | usar como app companheira |
| Organic Maps | https://github.com/organicmaps/organicmaps | Apache-2.0 para o código; mapas .mwm com licença própria (DATA_LICENSE.txt); atribuição visível obrigatória. Fonte: https://raw.githubusercontent.com/organicmaps/organicmaps/master/README.md e LICENSE | C++ (motor), Java e Kotlin (Android) | Muito alto (motor C++ e NDK) | incorporar código (na prática, app companheira) |
| Aegis Authenticator | https://github.com/beemdevelopment/Aegis | GPL-3.0, https://raw.githubusercontent.com/beemdevelopment/Aegis/master/LICENSE | Java | Alto | usar como app companheira |
| VLC for Android | https://github.com/videolan/vlc-android (espelho; origem em code.videolan.org) | App GPLv2 ou posterior (de facto GPLv3); motor libVLC sob LGPLv2. Fonte: https://raw.githubusercontent.com/videolan/vlc-android/master/README.md e COPYING | Kotlin e Java, libVLC em C | Médio (libVLC como AAR) / Alto (app) | app: usar como app companheira; libVLC: pode ser ligada dinamicamente numa app MIT, cumprindo a LGPL |
| Zenify | Nome ambíguo, três projectos distintos (ver nota 1) | ver nota 1 | Flutter (2) e Android não identificado (1) | Alto | só como referência até se confirmar qual é |
| Fossify Music Player | https://github.com/FossifyOrg/Music-Player | GPL-3.0, https://raw.githubusercontent.com/FossifyOrg/Music-Player/main/LICENSE | Kotlin | Médio | incorporar só se o NOTHING passar a GPL-3.0 |
| PixelPlayer (original) | https://github.com/theovilardo/PixelPlayer | GPL-3.0, https://raw.githubusercontent.com/theovilardo/PixelPlayer/master/LICENSE | Kotlin, Compose | Médio | incorporar só se o NOTHING passar a GPL-3.0 |
| PixelPlayerOSS | https://github.com/PixelPlayerHQ/PixelPlayerOSS | GPL-3.0-or-later, https://raw.githubusercontent.com/PixelPlayerHQ/PixelPlayerOSS/main/LICENSE | Kotlin, Compose, Media3/ExoPlayer, FFmpeg, Room, Hilt | Médio | incorporar só se o NOTHING passar a GPL-3.0 |
| Void Player | https://github.com/TUSHAR91316/Void-Player | MIT, https://raw.githubusercontent.com/TUSHAR91316/Void-Player/main/LICENSE | Kotlin, Compose | Baixo a Médio | incorporar código |
| LocalSend | https://github.com/localsend/localsend | Apache-2.0, https://raw.githubusercontent.com/localsend/localsend/main/LICENSE | Flutter (Dart) | Alto para portar; Médio para implementar o protocolo | incorporar código (protocolo REST documentado em https://github.com/localsend/protocol ; licença do repositório do protocolo não verificada) |
| Bitwarden Android | https://github.com/bitwarden/android | GPL-3.0, https://raw.githubusercontent.com/bitwarden/android/main/LICENSE.txt | Kotlin, Compose, Hilt | Alto | usar como app companheira |
| Image Toolbox | https://github.com/T8RIN/ImageToolbox | Apache-2.0, https://raw.githubusercontent.com/T8RIN/ImageToolbox/master/LICENSE | Kotlin, Compose | Médio (módulos de filtros e conversão) | incorporar código |
| Wavelet | Repositório público não encontrado (editor Pittvandewitt, distribuído por lojas) | não verificado | Android nativo | n/a | usar como app companheira |
| F-Droid client | https://gitlab.com/fdroid/fdroidclient (espelho em github.com/f-droid/fdroidclient) | GPL-3.0, https://gitlab.com/fdroid/fdroidclient/-/raw/master/LICENSE | Java e Kotlin | Alto | usar como app companheira |
| free-exercise-db | https://github.com/yuhonas/free-exercise-db | Unlicense (domínio público) para os JSON; imagens sem garantia de domínio público. Fonte: https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/LICENSE e README.md | Dados JSON (800+ exercícios) | Baixo | incorporar código (só os JSON; imagens não) |
| wger | https://github.com/wger-project/wger (servidor) e https://github.com/wger-project/flutter (app) | AGPL-3.0-or-later no código; dados de exercícios em Creative Commons por entrada. Fonte: https://raw.githubusercontent.com/wger-project/wger/master/LICENSE.txt , README.md e https://raw.githubusercontent.com/wger-project/flutter/master/LICENSE | Python/Django (servidor), Flutter (app) | Baixo (consumir a API REST) | código: incorporar só se o NOTHING passar a GPL-3.0 (AGPL); API e dados: usar com atribuição |

Nota 1, Zenify. Foram encontrados três repositórios com este nome, todos de música:
- https://github.com/hackerstudent29/Zenify : MIT (https://raw.githubusercontent.com/hackerstudent29/Zenify/main/LICENSE), Flutter. Licença compatível, mas código Dart não aproveitável directamente em React Native.
- https://github.com/elias001011/Zenify : GPL-3.0 (https://raw.githubusercontent.com/elias001011/Zenify/master/LICENSE), Flutter, derivado do Musify.
- https://github.com/zenyxsa/Zenify : sem ficheiro LICENSE encontrado; o README diz que inclui código do projecto Orpheon. Licença não verificada; sem licença, tratar como todos os direitos reservados.
Confirmar com o dono qual destes é o pretendido.

Notas por projecto:
- Void Player é um leitor de música local com letras sincronizadas (LRC) e pesquisa opcional no LRCLIB, não uma app só de letras (ficha https://f-droid.org/en/packages/com.tushar.voidplayer/). O parser LRC e o cliente LRCLIB são os candidatos naturais a incorporar.
- Image Toolbox tem variante FOSS sem dependências Google (remoção de fundo com LiteRT em vez de ML Kit), segundo https://raw.githubusercontent.com/T8RIN/ImageToolbox/master/README.md . Útil para equipamentos Huawei.
- PixelPlayerOSS remove Firebase, Crashlytics e Google Play Services face ao PixelPlayer (https://github.com/PixelPlayerHQ/PixelPlayerOSS).
- Organic Maps está publicado na Huawei AppGallery (README). A atribuição "Organic Maps Project" com ligação para organicmaps.app é obrigatória em forks.
- OpenTune e NewPipe dependem de extracção não oficial do YouTube; risco de quebra e de termos de serviço. Manter fora do APK.
- Compatibilidade Huawei sem Google: verificada apenas para Organic Maps, Image Toolbox (FOSS) e PixelPlayerOSS. Restantes: não verificado.

## 2. Launchers

| Launcher | Repositório | Licença (fonte lida) | Stack | Esforço | Veredicto |
|---|---|---|---|---|---|
| Lawnchair | https://github.com/LawnchairLauncher/lawnchair (ramo 16-dev) | Apache-2.0, https://raw.githubusercontent.com/LawnchairLauncher/lawnchair/16-dev/LICENSE.txt | Kotlin e Java, fork do Launcher3 do Android 16 | Muito alto | incorporar código (excertos isolados; o conjunto depende de internos do AOSP) |
| Kvaesitso | https://github.com/MM2-0/Kvaesitso | GPL-3.0, https://raw.githubusercontent.com/MM2-0/Kvaesitso/main/LICENSE.txt | Kotlin, Compose, arquitectura modular | Alto | incorporar só se o NOTHING passar a GPL-3.0 |
| Neo Launcher | https://github.com/NeoApplications/Neo-Launcher (também em Codeberg) | GPL-3.0, https://raw.githubusercontent.com/NeoApplications/Neo-Launcher/main/LICENSE | Kotlin e Java, baseado em Launcher3 (AOSP) | Muito alto | incorporar só se o NOTHING passar a GPL-3.0 |
| Olauncher | https://github.com/tanujnotes/Olauncher | GPL-3.0, https://raw.githubusercontent.com/tanujnotes/Olauncher/master/LICENSE | Kotlin, Views | Médio | incorporar só se o NOTHING passar a GPL-3.0 |
| KISS launcher | https://github.com/Neamar/KISS | GPL-3.0 ou posterior, https://raw.githubusercontent.com/Neamar/KISS/master/LICENSE | Java | Médio | incorporar só se o NOTHING passar a GPL-3.0 |
| Smart Launcher 6 | Código fechado | n/a | n/a | n/a | só como referência |
| Nothing Launcher | Código fechado | n/a | n/a | n/a | só como referência |

Lawnchair. Ecrã inicial em grelha do Launcher3 (workspace com células, dock e pastas, grelha configurável). Os widgets usam o anfitrião do Launcher3 (LauncherAppWidgetHost), que a própria documentação Android indica como implementação de referência. Pesquisa global de apps, contactos e web a partir do ecrã inicial; widget At a Glance com integração Smartspacer. Não tem ecrã de bloqueio próprio; o tema Material 3 segue as cores do papel de parede. Fontes: https://raw.githubusercontent.com/LawnchairLauncher/lawnchair/16-dev/README.md e https://developer.android.com/develop/ui/views/appwidgets/host

Kvaesitso. Ecrã inicial de página única com relógio e barra de pesquisa, sem ícones; deslizar para cima abre o painel de widgets e para baixo a lista de apps, organizada por etiquetas em vez de pastas. Widgets próprios (calendário, relógio, favoritos, música, notas, meteorologia) e widgets de terceiros no painel. Pesquisa como função central: apps, contactos, calendário, ficheiros (incluindo Nextcloud e Owncloud), calculadora, conversor de unidades, acções rápidas, Wikipedia e sites, com filtros; plugins em APK separado para meteorologia e pesquisa de ficheiros. Desfoque do papel de parede no Android 12+ e gestos que podem bloquear o ecrã; sem ecrã de bloqueio próprio. A versão F-Droid remove APIs não livres. Fontes: https://www.androidauthority.com/kvaesitso-launcher-hands-on-3709677/ , https://kvaesitso.mm20.de/docs/user-guide/faq.html , https://kvaesitso.mm20.de/docs/user-guide/concepts/plugins.html , https://raw.githubusercontent.com/MM2-0/Kvaesitso/main/readme.md

Neo Launcher. Derivado do Launcher3, com preferência de grelha do ambiente de trabalho, apps em lista vertical e categorias ou pastas na gaveta. Inclui um widget próprio e "Dash" (painel de acções); o alojamento de widgets de terceiros vem do Launcher3 (inferido da base AOSP, não confirmado na documentação). Motores de pesquisa personalizáveis e gestos. Sem funções de ecrã de bloqueio documentadas. Fonte: https://raw.githubusercontent.com/NeoApplications/Neo-Launcher/main/README.md

Olauncher. Ecrã inicial minimalista em lista de texto, sem grelha nem ícones. A versão livre não aloja widgets (o README remete widgets para o Pro Launcher, pago), mas aceita pedidos de fixação de atalhos e widgets (CONFIRM_PIN_APPWIDGET). Pesquisa por nome na gaveta. Descarrega papel de parede diário (SET_WALLPAPER) e declara administrador do dispositivo e serviço de acessibilidade, usados para bloquear o ecrã por gesto. Fontes: https://raw.githubusercontent.com/tanujnotes/Olauncher/master/README.md e app/src/main/AndroidManifest.xml no mesmo repositório

KISS. Sem grelha: o ecrã é uma barra de pesquisa; escrevem-se as primeiras letras de apps, contactos ou definições e os resultados mais usados sobem no ranking. Tem área de widgets com AppWidgetHost próprio (classe forwarder/Widgets.java). Sem ecrã de bloqueio próprio. Fontes: https://raw.githubusercontent.com/Neamar/KISS/master/README.md e https://raw.githubusercontent.com/Neamar/KISS/master/app/src/main/java/fr/neamar/kiss/forwarder/Widgets.java

Smart Launcher 6 (fechado). Grelha adaptativa que equilibra ícones e widgets, widgets redimensionáveis, gaveta com categorias automáticas, widget associado a um ícone e aberto em janela com toque duplo, pesquisa por gesto que cobre apps, web e ficheiros. Muitas funções exigem subscrição Pro (cerca de 30 USD por ano). Fontes: https://www.smartlauncher.net/features e https://www.androidauthority.com/my-favorite-android-launcher-3581681

Nothing Launcher (fechado). Ícones e pastas "Max" (ampliação por toque longo), widgets de relógio e meteorologia em estilo matriz de pontos, papel de parede próprio; requer Android 11+. Fonte (2022): https://www.xda-developers.com/nothing-launcher-now-available-for-all-devices-running-android-11-or-later/

Passos de alojamento de widgets (para o módulo Kotlin do NOTHING): declarar BIND_APPWIDGET; criar AppWidgetHost com ID estável e chamar startListening; allocateAppWidgetId; bindAppWidgetIdIfAllowed e, se falhar, ACTION_APPWIDGET_BIND para o utilizador autorizar; lançar a actividade de configuração quando exista; mostrar em AppWidgetHostView com tamanhos em dp; deleteAppWidgetId ao remover. Fonte: https://developer.android.com/develop/ui/views/appwidgets/host

## 3. Ecrã de bloqueio no Android

| Capacidade | Possível numa app normal | Fonte |
|---|---|---|
| Substituir o keyguard seguro (PIN, padrão, biometria) | Não. A API antiga newKeyguardLock está obsoleta desde o API 14; a alternativa é showWhenLocked, que apenas sobrepõe uma actividade. requestDismissKeyguard com keyguard seguro mostra a UI de credenciais do sistema. | https://developer.android.com/reference/android/app/KeyguardManager |
| Definir papel de parede do ecrã de bloqueio | Sim, com WallpaperManager.FLAG_LOCK (API 24) em setBitmap ou setStream com o parâmetro which; requer a permissão SET_WALLPAPER. | https://developer.android.com/reference/android/app/WallpaperManager |
| Papel de parede animado no ecrã de bloqueio | Depende do fabricante. A API só permite propor um live wallpaper via ACTION_CHANGE_LIVE_WALLPAPER, com confirmação do utilizador; não existe FLAG_LOCK para live wallpapers de terceiros. Na Samsung, o One UI oferece efeitos e vídeo no editor do ecrã de bloqueio, mas não foi encontrada fonte oficial sobre live wallpapers de terceiros no bloqueio; relatos de fórum indicam limitações (não verificado). | https://developer.android.com/reference/android/app/WallpaperManager , https://www.sammobile.com/news/3-ways-make-wallpaper-move-samsung-galaxy-phone/ , https://forums.androidcentral.com/threads/on-galaxy-s22-ultra-une-ui-5-1-i-cannot-use-3rd-party-live-wallpaper.1055495 |
| Widgets no ecrã de bloqueio | Parcial. Pixel Tablet desde 2024; telemóveis a partir do Android 16 QPR2 (página "hub" no bloqueio, activada pelo utilizador). Qualquer widget elegível aparece, sem opt-in; o programador só pode excluir com widgetCategory not_keyguard. Quem escolhe os widgets é o utilizador, não uma app; o NOTHING pode apenas fornecer widgets próprios. Disponibilidade noutros fabricantes depende de adopção do AOSP. | https://android-developers.googleblog.com/2025/03/widgets-on-lock-screen-faq.html , https://9to5google.com/2025/08/20/android-qpr2-lock-screen-widgets/ |
| Controlos de média no bloqueio | Sim, através de notificação MediaStyle com token MediaSession (o Media3 MediaSessionService publica-a automaticamente); visibilidade VISIBILITY_PUBLIC para aparecer no bloqueio. | https://developer.android.com/media/implement/surfaces/mobile |

Conclusão prática: o NOTHING pode controlar o papel de parede de bloqueio, publicar controlos de média e oferecer widgets próprios, mas não pode ter um ecrã de bloqueio seguro próprio. Um "ecrã de bloqueio" do NOTHING seria uma actividade com showWhenLocked sobreposta ao keyguard do sistema, sem função de segurança.

## 4. Actualizações sem reinstalar

| Opção | O que actualiza | Infra-estrutura | Limites | Fonte |
|---|---|---|---|---|
| expo-updates (biblioteca) | Código JS, estilos e imagens; nunca código nativo | Cliente incluído na app; aponta para qualquer servidor do protocolo via updates.url; runtimeVersion obrigatório | Alterações ao módulo Kotlin, permissões ou versão do SDK exigem novo APK | https://docs.expo.dev/versions/latest/sdk/updates/ |
| EAS Update | Igual ao anterior | Serviço alojado pela Expo; facturação por utilizadores activos mensais (instalação que descarrega pelo menos uma actualização) | Dependência de serviço externo e custo por volume | https://docs.expo.dev/eas-update/introduction/ |
| Servidor próprio do protocolo Expo Updates | Igual ao anterior | Servidor próprio que serve manifesto e activos imutáveis, com assinatura de código opcional; exemplo oficial MIT em https://github.com/expo/custom-expo-updates-server (licença em https://raw.githubusercontent.com/expo/custom-expo-updates-server/main/LICENSE) | Manutenção do servidor, cache e chaves de assinatura | https://docs.expo.dev/technical-specs/expo-updates-1/ , https://docs.expo.dev/distribution/custom-updates-server/ |
| APK descarregado e instalado com PackageInstaller | Tudo, incluindo código nativo | Alojar o APK; permissão REQUEST_INSTALL_PACKAGES | O utilizador confirma (STATUS_PENDING_USER_ACTION). Desde o API 31, setRequireUserAction(USER_ACTION_NOT_REQUIRED) dispensa a confirmação apenas se o instalador for o dono da actualização e a app alvo cumprir o targetSdk mínimo. O APK tem de ter o mesmo certificado de assinatura e versionCode não inferior ao instalado (superior para ser actualização). | https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams , https://developer.android.com/reference/android/content/pm/PackageInstaller , https://developer.android.com/studio/publish/app-signing , https://developer.android.com/studio/publish/versioning |

Recomendação: combinar expo-updates com servidor próprio (ou EAS Update numa fase inicial) para JS e activos, e PackageInstaller para alterações nativas, com verificação de assinatura e versionCode antes de propor a instalação.

## 5. Pontos não verificados

- Ficheiro LICENSE do OpenTune (licença lida só na ficha F-Droid).
- Qual dos três projectos Zenify é o pretendido; licença do zenyxsa/Zenify.
- Repositório e licença do Wavelet.
- Licença do repositório localsend/protocol.
- Comportamento de live wallpapers de terceiros no ecrã de bloqueio em One UI.
- Alojamento de widgets de terceiros no Neo Launcher (inferido da base Launcher3).
- Compatibilidade sem serviços Google para NewPipe, Aegis, VLC, Bitwarden, F-Droid client e launchers, excepto Kvaesitso (build F-Droid sem APIs não livres).

## 6. Segunda leva de referências (26/12/2026)

| Projecto | Repositório | Licença | Stack | Veredicto |
|---|---|---|---|---|
| Seal | https://github.com/JunkFood02/Seal | GPL-3.0 (página do repositório) | Kotlin, Compose, yt-dlp | Incorporar só se o NOTHING passar a GPL-3.0; usar como app companheira |
| Proton VPN | https://github.com/ProtonVPN/android-app | GPL-3.0 (página do repositório) | Java a migrar para Kotlin | App companheira. O NOTHING não fornece VPN nem simula a infra-estrutura da Proton |
| PDF Tools (sammyZi) | https://github.com/sammyZi/pdf-tools | MIT (página do repositório) | Kotlin, Compose, Material 3 | Incorporar código é possível em termos de licença; exige reescrever os ecrãs em React Native ou expor o motor por módulo nativo |
| openGym | https://github.com/alexpcosta/opengym | AGPL-3.0 (página do repositório) | React, Node | Só como referência de funcionalidades. Código AGPL não entra num projecto MIT |
| Taskee | https://github.com/junaidjamel/Taskee | MIT (página do repositório) | Flutter, Hive | Referência de funcionalidades; a stack Flutter não se integra directamente |
| Readset | https://readset.app/ | Sem código público encontrado | App para iPhone | Só como referência de produto (leitura com vocabulário e cartões) |
| Wavelet | https://github.com/Pittvandewitt/Wavelet | Não verificado: o repositório público tem a documentação, não o código da app | Android | App companheira |

Regra seguida: enquanto o NOTHING for MIT, entra código MIT, Apache-2.0 ou BSD com os créditos; código GPL ou AGPL fica como app companheira ou como referência de funcionalidades reescritas de raiz.
