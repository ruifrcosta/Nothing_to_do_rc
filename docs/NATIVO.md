# NOTHING 100% nativo: o que ainda passa para outras apps

Objectivo: o launcher e as apps NOTHING fazem o seu trabalho sem depender de outras aplicações. Este documento lista cada ponto do código que entrega trabalho a outra app, com a decisão tomada:

- **Substituído agora**: já existe a versão do NOTHING (indicada na linha).
- **Substituir depois**: precisa de um papel por omissão do Android (telefone, SMS) ou de trabalho grande; o plano está abaixo.
- **Manter**: interface do sistema que tem de ficar (janelas de autorização, folha de partilha, seletor de ficheiros do Android, lojas de apps) ou abertura de uma app que a pessoa escolheu.

Auditoria feita a 29 de Dezembro de 2026 sobre `apps/`, `packages/`, `launcher/` e `modules/ponto/` (Linking.openURL, intents em Kotlin, AlarmClock, ACTION_DIAL, ACTION_SENDTO, ACTION_VIEW, câmara, seletores, openApp, Share).

## Relógio, alarmes e temporizador

| Onde | O que fazia | Decisão |
|---|---|---|
| `modules/ponto/android/src/main/java/expo/modules/ponto/PontoExtraModule.kt:79` a `:105` (setAlarm, setTimer, showAlarms) | Intents AlarmClock.ACTION_SET_ALARM, ACTION_SET_TIMER e ACTION_SHOW_ALARMS para a app de relógio do telefone | Substituído agora pelo Relógio do NOTHING (`apps/relogio`, `RelogioModule.kt`). As funções antigas ficam só para versões antigas do JavaScript; apagar quando o executor do FDAIE deixar de as usar |
| `launcher/apps/assistant/index.tsx:149` a `:160` (executor set_alarm, set_timer, show_alarms) | Chamava as funções acima | Substituir agora: alteração exacta no relatório (ficheiro de outro agente). Usa `createAlarm` e `startTimerWithText` de `@nothing/services/relogio/clock` e abre `go('clock')` |
| `modules/ponto/android/src/main/java/expo/modules/ponto/Widgets.kt:59` (widget Relógio) | Tocar no widget abria o relógio da Samsung, da Google ou ACTION_SHOW_ALARMS | Substituído agora: abre `nothingapp://m/clock` |
| `packages/core/api.ts:32` a `:34` | Textos diziam "relógio do telefone" | Substituído agora: "Relógio do NOTHING" |
| `modules/ponto/android/src/main/AndroidManifest.xml` (queries de com.google.android.deskclock e com.sec.android.app.clockpackage) e `packages/ui/hairline.tsx:121` | Detectar e desenhar o ícone das apps de relógio instaladas | Manter (só leitura e ícones da gaveta). As queries podem sair quando o executor antigo for apagado |

## Telefone e SMS

| Onde | O que faz | Decisão |
|---|---|---|
| `modules/ponto/android/src/main/java/expo/modules/ponto/Launcher.kt:121` e `:122` (roleIntent phone e messages) | Atalhos da doca abrem o marcador e as mensagens do telefone | Substituir depois (ROLE_DIALER e ROLE_SMS, plano abaixo) |
| `modules/ponto/android/src/main/java/expo/modules/ponto/PontoExtraModule.kt:109` (dial) e `launcher/apps/assistant/index.tsx:161` (acção call) | ACTION_DIAL com o número | Substituir depois (marcador próprio) |
| `apps/chat/phone.ts:136` | Endereço sms: para convidar um contacto | Substituir depois (SMS próprio) |
| `packages/core/openInside.ts:4` | tel: e sms: vão para a app do telefone | Substituir depois |

## Câmara e galeria

| Onde | O que fazia | Decisão |
|---|---|---|
| `apps/saude/calorias/index.tsx:34` | `ImagePicker.launchCameraAsync`, câmara do telefone | Substituído agora pela Câmara do NOTHING (`takePhoto` em `packages/services/camara.ts`, CameraX em `CamaraActivity.kt`). Enquanto o CameraX não estiver no build, usa a captura do expo-image-picker como reserva |
| `apps/notas/index.tsx:391` | Não tinha câmara | Novo: Fotografar junta fotografias à nota com a Câmara do NOTHING |
| `modules/ponto/android/src/main/java/expo/modules/ponto/Launcher.kt:123` (roleIntent camera) | Atalho da doca abre a app de câmara | Substituir depois: abrir `CamaraActivity` quando o CameraX estiver no build (alteração da doca é de outro agente) |
| `apps/saude/calorias/index.tsx:48` e `packages/core/wallpaper.ts:65` | `launchImageLibraryAsync`, escolher uma fotografia | Manter: no Android 13 ou seguinte é o Photo Picker do sistema, sem dar acesso a toda a galeria. No launcher pode passar a usar a Galeria do NOTHING (`apps/ficheiros`) |

## Ficheiros, PDF e documentos

| Onde | O que fazia | Decisão |
|---|---|---|
| `packages/services/pdf/useViewer.ts:15` e `modules/ponto/android/src/main/java/expo/modules/ponto/Pdf.kt:151` (openPdf, ACTION_VIEW) | Nas apps autónomas sem a app PDF (Notas, Tarefas), o PDF abria na app de PDF do telefone | Substituído agora: abre no leitor nativo do NOTHING (módulo interno `pdfnativo`, `packages/services/pdf/register.tsx`). A app de fora só numa versão sem o módulo nativo |
| `apps/pdf/viewer.ts` e `apps/pdf/viewerScreen.tsx` (pdf.js numa WebView, carregado do jsDelivr) | Leitor de PDF dependia de uma biblioteca descarregada | Substituído agora pelo PdfRenderer do Android (`PdfNativoModule.kt`, `packages/services/pdf/nativeViewer.tsx`). O pdf.js fica como modo compatível para texto e palavra-passe antes do Android 15 |
| `apps/pdf/files.ts:132` (`DocumentPicker.getDocumentAsync`) e `FicheirosModule.kt` (pickFiles, pickFolder) | Seletor de ficheiros e de pastas do Android | Manter: é a única forma de o Android 11 ou seguinte dar acesso a transferências e pastas de outras apps sem MANAGE_EXTERNAL_STORAGE |
| `modules/ponto/android/src/main/java/expo/modules/ponto/Pdf.kt:160` | ACTION_SEND para partilhar o PDF | Manter (folha de partilha) |
| Ficheiros e galeria | Não existia: a gaveta mostrava a app de ficheiros e a galeria do telefone | Novo: `apps/ficheiros` (módulos `files` e `gallery`) |

## Correio, páginas e mapas

| Onde | O que faz | Decisão |
|---|---|---|
| `packages/services/ExternalAppSheet.tsx:79` (mailto) | Numa app sem o Correio, abre a app de correio do telefone | Substituir depois: abrir o Correio do NOTHING com `hasModule('mail')`; numa app autónoma sem Correio, manter |
| `apps/correio/message.tsx:75` | Trata mailto: dentro do Correio | Já nativo |
| `packages/services/ExternalAppSheet.tsx:69` a `:87`, `packages/core/externalApps.ts:55` a `:66` | Abrir outra app que a pessoa escolheu (YouTube, Deezer, documentação) ou a loja de apps | Manter: a pessoa escolhe sair; as páginas abrem dentro do NOTHING por `openInside` |
| `apps/mapas/index.tsx:204` | Navegação passo a passo na app de mapas do telefone | Substituir depois (navegação própria sobre o OpenStreetMap) |
| `apps/navegador/index.tsx:402` | Só na pré-visualização web | Manter |
| `packages/services/solo/settings.tsx:101` | Descarregar a actualização da app autónoma no navegador | Substituir depois: usar o instalador próprio (`Updater.kt`) também nas apps autónomas |
| `launcher/personalizar/separadores.tsx` (pacotes de ícones), `modules/ponto/android/src/main/java/expo/modules/ponto/Launcher.kt:162` a `:165`, `PontoModule.kt:196`, `HealthConnect.kt:176` | Lojas de apps (pacotes de ícones, apps, Health Connect) | Manter (lojas são externas por natureza; o Health Connect é do sistema) |

## Partilhar e abrir outras apps

| Onde | Decisão |
|---|---|
| `Share.share` em `apps/carteira/index.tsx:484`, `apps/mapas/index.tsx:217`, `apps/motivacao/index.tsx:330`, `apps/noticias/index.tsx:173`, `apps/navegador/index.tsx:318`, `apps/notas/index.tsx:93`, `apps/chat/index.tsx:913`, `apps/saude/wellbeing/habits.tsx:122`, `packages/services/web/page.tsx:159`, `packages/services/pdf/native.ts:250`, `launcher/dados/DadosScreen.tsx:113` e outros | Manter: folha de partilha do Android, a pessoa escolhe o destino |
| `packages/services/central.tsx:426`, `:554`, `:875` (openApp da app que mandou a notificação) | Manter: é para isso que a notificação serve |
| `apps/store/data.ts:253`, `apps/store/index.tsx:280` (Abrir uma app instalada) | Manter |
| `launcher/apps/assistant/control.ts:127`, `:195`, `:211` (FDAIE a controlar o telefone) | Manter |
| Janelas de autorização do Android, ecrãs das Definições (`SetupStatus.kt`) | Manter |

## O que foi construído

### Relógio (`apps/relogio`, pacote `com.osam.nothing.relogio`, versão 1.0.0)

- Alarmes no `AlarmManager.setAlarmClock` (hora exacta, ícone de alarme na barra de estado, hora no ecrã de bloqueio). Sem a autorização de alarmes exactos, `setAndAllowWhileIdle` e um aviso na app.
- Ecrã completo em Kotlin (`AlarmActivity.kt`): aparece por cima do bloqueio, acende o ecrã, Adiar e Parar, teclas de volume adiam.
- Toque (`AlarmService.kt`, serviço em primeiro plano): som de alarme do telefone ou o escolhido (RingtoneManager), canal de alarme, volume a subir em 30 segundos, vibração, pára sozinho aos 10 minutos e deixa o aviso de alarme perdido. Se o Android não deixar arrancar o serviço, notificação de reserva com som.
- Dias de repetição, nome, adiar 5 a 30 minutos, saltar só a próxima vez.
- Volta a marcar tudo depois de reiniciar, de actualizar, de mudar a hora ou o fuso, e quando a autorização de alarmes exactos muda (`ClockBootReceiver`).
- Temporizador: alarme exacto no fim e notificação contínua com a contagem do próprio Android (Pausa, Mais 1 min, Retomar, Cancelar). Toca como um alarme.
- Cronómetro com voltas (mais rápida e mais lenta) e relógio mundial (45 cidades, hora de Verão pelo fuso IANA).
- Ferramentas do FDAIE: `relogio.alarme.criar`, `relogio.alarme.listar`, `relogio.proximo.ver`, `relogio.alarme.ligar`, `relogio.alarme.remover`, `relogio.temporizador.iniciar`, `relogio.temporizador.ver`, `relogio.temporizador.cancelar`.
- Regras puras: `relogio/AlarmMath.kt` (verificadas na JVM por `scripts/kotlin/check-relogio.sh`, incluindo a hora de Verão de Lisboa e Nova Iorque) e `packages/services/relogio/logic.ts` (testes em `__tests__/relogio-app.test.ts`).

### Ficheiros e Galeria (`apps/ficheiros`, pacote `com.osam.nothing.ficheiros`, versão 1.0.0)

- Fotografias e vídeos (grelha por dia, álbuns), áudio, documentos e transferências pelo MediaStore; pastas escolhidas pelo seletor de pastas do Android, com acesso guardado.
- Fotografias com ampliação (dois dedos, dois toques) e passagem entre elas; vídeos no leitor interno (expo-video); PDF na app PDF do NOTHING ou no leitor nativo; áudio na Música do NOTHING ou no leitor do NOTHING.
- Partilhar (folha de partilha), mudar o nome, mover para pastas NOTHING, apagar para o lixo do Android (Android 11 ou seguinte, com a confirmação do Android) e restaurar; pesquisa e ordem por data, nome e tamanho.
- Não usa MANAGE_EXTERNAL_STORAGE. Limite do Android 11 ou seguinte: os documentos e as transferências de outras apps só aparecem pelo botão Abrir ficheiro ou por uma pasta escolhida.
- Autorização no assistente de configuração (passo `multimedia`).

### PDF nativo

- `PdfNativoModule.kt` (módulo `NothingPdf`) abre com o `PdfRenderer` do Android (`content://` e `file://`).
- Desenho numa thread própria, uma página de cada vez, com fundo branco; largura arredondada a 128 píxeis para a cache servir várias ampliações; limite de 8 MP por página; acima disso, mosaico da zona visível (`renderRegion`) por cima da página.
- Cache em ficheiros com limite de 96 MB e 48 páginas (`PageCache`), a menos usada sai primeiro.
- Texto e pesquisa: `getTextContents` no Android 15 ou seguinte (detecção pela versão). Antes, o leitor oferece o modo compatível (pdf.js) para o FDAIE e para a pesquisa.
- Palavra-passe: `LoadParams` no Android 15 ou seguinte; antes, o modo compatível pede a palavra-passe.
- Contas puras em `pdfnativo/PdfMath.kt` (JVM) e `packages/services/pdf/nativo.ts` (testes em `__tests__/pdf-nativo.test.ts`).

### Câmara

- `CamaraActivity.kt` (CameraX, pasta `src/camerax`): fotografia e vídeo, trás e frente, flash ou luz no vídeo, grelha. Reduz a fotografia ao lado máximo pedido e aplica a rotação.
- `CamaraModule.kt` (módulo `NothingCamara`) procura a actividade pelo nome: sem o CameraX no build, `available()` é falso e `takePhoto` usa a reserva.
- Precisa das linhas do build.gradle e do manifesto indicadas no relatório.

### Apps autónomas

`plugins/withSolo.js` retira de cada app autónoma o que ela não usa: o ecrã do alarme, o serviço e os receptores do Relógio (e USE_FULL_SCREEN_INTENT) fora da app Relógio; a Câmara (e CAMERA) fora da Saúde e das Notas; a leitura de fotografias, vídeos e áudio fora dos Ficheiros. O launcher mantém tudo.

## Plano: Telefone e SMS próprios

O Android só deixa uma app tratar chamadas e SMS quando a pessoa a escolhe como app por omissão. É um trabalho grande, em fases:

1. **Marcador (ROLE_DIALER)**. Pedir o papel com `RoleManager.createRequestRoleIntent(ROLE_DIALER)`. Declarar uma actividade com os filtros DIAL e VIEW tel:, e um `InCallService` (`android.telecom.InCallService`, permissão BIND_INCALL_SERVICE, meta-data IN_CALL_SERVICE_UI) que mostra a chamada a entrar e em curso em ecrã completo por cima do bloqueio. Chamadas por `TelecomManager.placeCall`. Registo de chamadas pelo `CallLog.Calls` (READ_CALL_LOG, WRITE_CALL_LOG), contactos pelo `ContactsContract` (READ_CONTACTS). Bloqueio de números com `BlockedNumberContract` (só para a app por omissão).
2. **SMS (ROLE_SMS)**. Pedir o papel ROLE_SMS. Declarar os quatro componentes obrigatórios: receptor SMS_DELIVER (BROADCAST_SMS), receptor WAP_PUSH_DELIVER (MMS), actividade SENDTO sms:/smsto:/mms:/mmsto:, e serviço RESPOND_VIA_MESSAGE (resposta rápida a chamadas). Ler e escrever no `Telephony.Sms` e `Telephony.Mms`, enviar com `SmsManager` (com relatórios de envio e entrega), notificações com resposta directa.
3. **Ligação ao resto do NOTHING**. A doca e o FDAIE passam a abrir o Telefone do NOTHING; as Conversas oferecem SMS quando o contacto não está na rede NOTHING; o assistente de configuração ganha os passos Telefone e SMS por omissão.
4. **Lojas**. A Play Store só aceita estas autorizações a apps cuja função principal é telefone ou SMS: publicar como app autónoma própria (`apps/telefone`), com a declaração de autorizações sensíveis.

Riscos: chamadas de emergência têm de funcionar sempre (o Android trata-as, mas o InCallService tem de as mostrar); Huawei sem serviços Google aceita o papel; testar em Android 10 a 16.
