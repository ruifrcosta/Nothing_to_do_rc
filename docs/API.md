# API do NOTHING

O NOTHING tem uma API própria: uma lista única das acções que o launcher sabe fazer. O FDAIE usa-a (por comandos escritos, pela voz e pelo modelo de linguagem no telefone, que só pode escolher acções desta lista) e qualquer app ou atalho pode chamá-la com uma ligação.

## Como chamar

`nothingapp://api/<acção>?id=...&query=...&value=...&on=true`

Exemplos:

- `nothingapp://api/volume?value=40`
- `nothingapp://api/set_timer?value=600&query=Massa`
- `nothingapp://api/set_theme?id=oceano`

A ligação abre o NOTHING e executa a acção. Acções que mexem no sistema pedem as mesmas autorizações que pediriam no FDAIE.

## Acções

As acções marcadas "só no chat" controlam o telefone por dentro das apps e só correm a partir do chat do FDAIE. Uma ligação `nothingapp://api/...` vinda de outra app ou de um site é recusada para estas acções.

| Acção | O que faz | Parâmetros | Frase equivalente no FDAIE | Onde corre |
| --- | --- | --- | --- | --- |
| `open_module` | Abrir uma app do NOTHING ou do telefone | `id`: id ou nome da app | abrir rádio | chat e ligação |
| `play` | Tocar uma estação de rádio | `query`: nome da estação | tocar rádio nacional | chat e ligação |
| `torch` | Ligar ou desligar a lanterna | `on`: true para ligar | ligar a lanterna | chat e ligação |
| `battery` | Dizer o nível da bateria | nenhum | bateria | chat e ligação |
| `volume` | Mudar o volume da música | `value`: 0 a 100 | volume 40 | chat e ligação |
| `brightness` | Mudar o brilho do ecrã | `value`: 1 a 100 | brilho 60 | chat e ligação |
| `dnd` | Ligar ou desligar o Não incomodar | `on`: true para ligar | ligar não incomodar | chat e ligação |
| `set_style` | Mudar o estilo do ecrã inicial | `id`: widgets, grelha, inteligente, minimal, paginas, painel | estilo minimal | chat e ligação |
| `add_widget` | Juntar um widget ao ecrã inicial | `id`: nome do widget | adicionar widget tempo | chat e ligação |
| `open_settings` | Abrir as Definições do NOTHING | `id`: secção (opcional) | definições | chat e ligação |
| `set_alarm` | Criar um alarme no relógio do telefone | `value`: hora em minutos desde a meia-noite; `query`: nome (opcional) | alarme às 6:30 | chat e ligação |
| `set_timer` | Iniciar um temporizador | `value`: duração em segundos; `query`: nome (opcional) | temporizador de 10 minutos | chat e ligação |
| `show_alarms` | Mostrar os alarmes | nenhum | mostrar alarmes | chat e ligação |
| `call` | Abrir o marcador com um número | `query`: número de telefone | ligar para 923000000 | chat e ligação |
| `reminder` | Criar um lembrete na agenda, com aviso | `query`: texto do lembrete; `value`: minutos a partir de agora | lembra-me de ligar ao banco daqui a 30 minutos | chat e ligação |
| `search` | Procurar no telefone e nas apps do NOTHING | `query`: o que procurar | procura judo | chat e ligação |
| `set_theme` | Aplicar um dos 10 temas prontos | `id`: nome do tema | tema oceano | chat e ligação |
| `set_lock_theme` | Mudar o tema do ecrã de bloqueio | `id`: semana, data, grelha, anel, linha, minimo, papel, foto | bloqueio anel | chat e ligação |
| `add_task` | Juntar uma tarefa à lista do FDAIE | `query`: texto da tarefa | tarefa comprar pão | chat e ligação |
| `open_panel` | Abrir um painel do Android (Wi-Fi, Bluetooth, dados, etc.) | `id`: wifi, internet, bluetooth, volume, nfc, location, airplane, battery, display, hotspot | abrir wi-fi | chat e ligação |
| `media` | Controlar a música que toca noutra app | `id`: toggle, next, previous | música seguinte | chat e ligação |
| `ringer` | Mudar o modo do toque | `id`: normal, vibrate, silent | modo silêncio | chat e ligação |
| `sound` | Abrir o centro de som ou aplicar uma predefinição | `id`: nome da predefinição (opcional) | som graves | chat e ligação |
| `phone_task` | Fazer uma tarefa no telefone em vários passos, a tocar e escrever nas apps | `query`: o objectivo, em poucas palavras | faz: no WhatsApp escreve olá ao Pedro | só no chat |
| `system` | Botões do sistema: voltar, início, recentes, notificações, definições rápidas, menu de energia, bloquear, captura de ecrã, ecrã dividido | `id`: back, home, recents, notifications, quick_settings, power_dialog, lock_screen, screenshot, split_screen | captura de ecrã | só no chat |
| `read_screen` | Dizer o texto que está no ecrã | nenhum | o que está no ecrã | só no chat |
| `tap` | Tocar num botão ou texto do ecrã | `query`: texto do botão | toca em Aceitar | só no chat |
| `long_press` | Tocar sem largar num texto do ecrã | `query`: texto | toque longo em Fotos | só no chat |
| `scroll` | Deslizar o ecrã | `id`: up, down, left, right | desliza para baixo | só no chat |
| `type_text` | Escrever no campo com o cursor | `query`: texto a escrever | escreve bom dia | só no chat |
| `write_pdf` | Criar um PDF com um texto | `id`: título; `query`: texto do documento | cria um pdf com a lista de compras | só no chat |

## Controlo do telefone

As acções `phone_task`, `system`, `read_screen`, `tap`, `long_press`, `scroll` e `type_text` usam o serviço de acessibilidade do NOTHING (`PontoAccessibility.kt`). O serviço só funciona depois de a pessoa o ligar em Definições do Android, Acessibilidade, "NOTHING, controlo do telefone pelo FDAIE", e desliga-se no mesmo sítio. No FDAIE, o ecrã Controlo do telefone explica os passos.

`phone_task` corre até 8 passos. Em cada passo o modelo no telefone recebe o objectivo, os passos feitos e os elementos do ecrã numerados, e escolhe uma acção de uma lista fixa (`open_app`, `tap`, `type`, `scroll`, `back`, `home`, `wait`, `done`, `ask`). Cada passo aparece no chat, com o botão Parar.

Limites fixos:

- Campos de palavra-passe nunca são lidos nem escritos.
- Nada se faz em apps de bancos, carteiras, pagamentos, gestores de palavras-passe, no instalador de apps e na janela de autorizações do Android, nem nas apps que a pessoa juntar à lista de bloqueio.
- O FDAIE nunca toca nem escreve no próprio NOTHING, para não poder confirmar por si.
- Antes de tocar em botões que enviam, apagam, ligam, pagam ou aceitam, o FDAIE pede confirmação no chat.
- Nada do que o serviço lê sai do telefone.

## Regras

- Só APIs oficiais do Android (alarmes e temporizadores pela app de relógio, marcador, calendário, notificações autorizadas, fundos) e fontes públicas já listadas no README.
- A chamada nunca começa sozinha: `call` abre o marcador e a pessoa toca em ligar.
- Nada de engenharia inversa de serviços privados de terceiros. Se um serviço não tem API pública, o NOTHING abre a app ou o site oficial.
- O código está em `packages/core/api.ts`; as acções executam-se em `launcher/apps/assistant/index.tsx` (função `runAction`) e as tarefas em vários passos em `launcher/apps/assistant/control.ts`.
