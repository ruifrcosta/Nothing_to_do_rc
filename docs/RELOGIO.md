# NOTHING Watch

App para relógios Wear OS que mostra no pulso os dados do NOTHING do telefone e funciona sem ele nas funções básicas. Código em `watch/` (Kotlin, Jetpack Compose para Wear OS, mosaicos e complicações), compilado pelo workflow `.github/workflows/watch.yml`.

## O que faz

| Função | No relógio | Com o telefone |
|---|---|---|
| Jejum | Tempo decorrido, fase actual com explicação, hora de início e de fim, próxima fase, anel até à meta. Começar e terminar o jejum. | O início, a meta e as fases vêm da app Jejum. Começar ou terminar no relógio muda o jejum no telefone. |
| Água | Total de hoje, meta, botão para mais um copo. | O copo entra no registo de água do Bem-estar. |
| Calorias | Total de hoje e valor de referência, se definido. | Vem do diário da app Calorias. Com o registo sem números ligado, o relógio não mostra valores. |
| Passos | Contador do próprio relógio. | Mostra também os passos contados pelo telefone. |
| Música | Título e artista, botões anterior, tocar ou pausar, seguinte. | Controla a música a tocar no telefone (NOTHING ou outra app). |
| Ritmo cardíaco | Medição a pedido, durante 30 segundos. | Não é enviado ao telefone. |

Mosaicos (deslizar no mostrador):

- **Jejum**: horas de jejum, fase e anel de progresso. Tocar abre a app.
- **Hoje**: água, calorias e passos, com o botão "+ 250 ml".

Complicação para o mostrador: **Horas de jejum**, em texto curto ou em anel até à meta.

### Sem telefone

O jejum, a água e os passos funcionam sem o telefone. O jejum começado no relógio conta no relógio; os pedidos (copos, início e fim do jejum) ficam em fila e seguem para o telefone quando ele voltar a estar ao alcance, com a hora em que foram feitos. A música precisa do telefone.

Para começar um jejum no relógio é preciso ter respondido uma vez às perguntas de segurança na app Jejum do telefone. Se alguma resposta desaconselhar o jejum, o relógio não oferece o botão, tal como a app.

## Relógios suportados

- Samsung Galaxy Watch 4 e seguintes (Wear OS 3, 4, 5 e 6), incluindo Watch Ultra e Classic.
- Google Pixel Watch, e relógios Wear OS 3 ou superior de outras marcas (Mobvoi TicWatch, Fossil, OnePlus Watch 2 e outros).
- Exige Android 11 (API 30) ou superior no relógio.

Não suportados:

- **Relógios Huawei e Honor** (Watch GT, Watch Fit, Watch 4 e outros): usam HarmonyOS ou LiteOS, não Wear OS. Não instalam APK Android e não têm a Data Layer do Google.
- **Galaxy Watch 3 e anteriores** (Tizen).
- **Apple Watch**: precisaria de uma app watchOS própria, que não existe ainda.

No telefone: o relógio liga-se à app NOTHING (launcher, pacote `com.osam.nothingapp`) num telefone Android com os serviços Google Play. Telefones Huawei recentes não têm esses serviços, por isso não ligam ao relógio. As apps NOTHING autónomas (por exemplo `com.osam.nothing.saude`) têm outro pacote e também não ligam.

## Instalação

O ficheiro `nothing-watch.apk` está nos lançamentos do repositório com a etiqueta `watch-v<versão>`.

### Pela Play Store (quando publicada)

Depois de publicada, a app do relógio aparece na mesma ficha do NOTHING. No relógio, abrir a Play Store e procurar NOTHING Watch, ou no telefone escolher o relógio como destino da instalação.

### Pelo computador (adb sem fios)

A app Galaxy Wearable não instala APK de fora da loja, por isso a instalação manual faz-se com o adb:

1. No relógio: Definições, Acerca do relógio, Software, tocar sete vezes em Versão do software para activar as opções de programador.
2. Definições, Opções de programador: ligar Depuração ADB e Depurar por Wi-Fi. O relógio e o computador têm de estar na mesma rede Wi-Fi.
3. Em Depurar por Wi-Fi, tocar em Emparelhar novo dispositivo e anotar o endereço e o código.
4. No computador, com as ferramentas da plataforma Android instaladas:

   ```
   adb pair 192.168.1.50:41234      (endereço e código do passo 3)
   adb connect 192.168.1.50:5555    (endereço mostrado em Depurar por Wi-Fi)
   adb install nothing-watch.apk
   ```

5. Desligar a Depuração ADB no fim, para poupar bateria.

### Pela NOTHING Store

A NOTHING Store do telefone ainda não lista o NOTHING Watch. Quando listar, poderá descarregar o ficheiro e confirmar o SHA-256, mas o Android não deixa uma app do telefone instalar outra no relógio: a instalação continua a ser pela Play Store ou pelo adb.

## Emparelhamento

O Wear OS só deixa o relógio e o telefone trocar dados quando as duas apps têm:

1. o mesmo nome de pacote: `com.osam.nothingapp` nos dois;
2. a mesma chave de assinatura.

Enquanto o responsável não configurar a chave própria (docs/DISTRIBUICAO.md), o telefone é assinado com a chave de depuração do template Expo e o relógio usa a mesma: o workflow descarrega-a do pacote `expo-template-bare-minimum` e confirma o SHA-256 antes de assinar. Quando os segredos `NOTHING_KEYSTORE_BASE64`, `NOTHING_KEYSTORE_PASSWORD`, `NOTHING_KEY_ALIAS` e `NOTHING_KEY_PASSWORD` existirem, os dois workflows passam a usar a chave própria. Nessa mudança é preciso reinstalar as duas apps, telefone e relógio, porque o Android não aceita actualizações assinadas com outra chave.

Depois de instalar:

1. Abrir o NOTHING no telefone uma vez (a ligação ao relógio arranca alguns segundos depois de abrir).
2. Abrir o NOTHING Watch no relógio. O ecrã inicial mostra "Telefone: dados de agora" quando chegou o estado.
3. Para os botões de música, dar ao NOTHING acesso às notificações no telefone (o mesmo acesso usado pela Central).

## Como funciona

- Telefone para relógio: `apps/saude/watchSync.ts` junta o estado (jejum, fases, água, calorias, passos, música) e envia-o por `PontoWatch.sendState`, que grava um DataItem no caminho `/nothing/state` da Data Layer. O relógio guarda a última cópia e calcula o tempo decorrido sozinho; o telefone só reenvia quando algo muda, a cada minuto com a app aberta e ao ir para segundo plano.
- Relógio para telefone: mensagens no caminho `/nothing/cmd` (água, começar jejum, terminar jejum, música, pedir estado). No telefone, `WatchListenerService` recebe-as mesmo com a app fechada: a música é tratada logo no Android; os restantes pedidos ficam guardados até o JavaScript os aplicar nas apps Jejum e Bem-estar.
- Os dados de saúde vão só do telefone para o relógio emparelhado, pela ligação Bluetooth ou Wi-Fi do Wear OS. Não passam pelo servidor do NOTHING.

## Versões

A versão está em `watch/versao.properties`. O versionCode vem da versão com o prefixo 4 (1.2.3 dá 401002003), para ficar sempre acima do telefone, como pede a Play Store quando há APK de telefone e de relógio na mesma ficha. Para publicar: subir a versão e juntar ao ramo principal; o workflow compila e cria o lançamento `watch-v<versão>` se ainda não existir. Pull requests compilam, mas não publicam nem usam os segredos.

## Limites

- Os passos do relógio contam a partir da primeira leitura do dia na app; um reinício do relógio volta a pôr o contador a zero nesse dia.
- O jejum começado no relógio não agenda no telefone os avisos de fase que a app Jejum agenda quando o jejum começa no próprio telefone.
- A música mostra o que o telefone indica como a tocar; sem acesso às notificações, o relógio não recebe o título nem controla o leitor.
- O ritmo cardíaco é uma leitura simples do sensor, não é um aparelho médico, e não é guardado.
- Sem mostrador próprio: só mosaicos e complicação, que funcionam com os mostradores do relógio.
