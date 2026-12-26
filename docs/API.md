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

| Acção | O que faz | Parâmetros | Frase equivalente no FDAIE |
| --- | --- | --- | --- |
| `open_module` | Abrir uma app do NOTHING ou do telefone | `id`: id ou nome da app | abrir rádio |
| `play` | Tocar uma estação de rádio | `query`: nome da estação | tocar rádio nacional |
| `torch` | Ligar ou desligar a lanterna | `on`: true para ligar | ligar a lanterna |
| `battery` | Dizer o nível da bateria | nenhum | bateria |
| `volume` | Mudar o volume da música | `value`: 0 a 100 | volume 40 |
| `brightness` | Mudar o brilho do ecrã | `value`: 1 a 100 | brilho 60 |
| `dnd` | Ligar ou desligar o Não incomodar | `on`: true para ligar | ligar não incomodar |
| `set_style` | Mudar o estilo do ecrã inicial | id: 'widgets; grelha; inteligente; minimal; paginas; painel' | estilo minimal |
| `add_widget` | Juntar um widget ao ecrã inicial | `id`: nome do widget | adicionar widget tempo |
| `open_settings` | Abrir as Definições do NOTHING | `id`: secção (opcional) | definições |
| `set_alarm` | Criar um alarme no relógio do telefone | `value`: hora em minutos desde a meia-noite; `query`: nome (opcional) | alarme às 6:30 |
| `set_timer` | Iniciar um temporizador | `value`: duração em segundos; `query`: nome (opcional) | temporizador de 10 minutos |
| `show_alarms` | Mostrar os alarmes | nenhum | mostrar alarmes |
| `call` | Abrir o marcador com um número | `query`: número de telefone | ligar para 923000000 |
| `reminder` | Criar um lembrete na agenda, com aviso | `query`: texto do lembrete; `value`: minutos a partir de agora | lembra-me de ligar ao banco daqui a 30 minutos |
| `search` | Procurar no telefone e nas apps do NOTHING | `query`: o que procurar | procura judo |
| `set_theme` | Aplicar um dos 10 temas prontos | `id`: nome do tema | tema oceano |
| `set_lock_theme` | Mudar o tema do ecrã de bloqueio | id: 'semana; data; grelha; anel; linha; minimo; papel; foto' | bloqueio anel |
| `add_task` | Juntar uma tarefa à lista do FDAIE | `query`: texto da tarefa | tarefa comprar pão |

## Regras

- Só APIs oficiais do Android (alarmes e temporizadores pela app de relógio, marcador, calendário, notificações autorizadas, fundos) e fontes públicas já listadas no README.
- A chamada nunca começa sozinha: `call` abre o marcador e a pessoa toca em ligar.
- Nada de engenharia inversa de serviços privados de terceiros. Se um serviço não tem API pública, o NOTHING abre a app ou o site oficial.
- O código está em `src/core/api.ts`; as acções executam-se em `src/modules/assistant/index.tsx` (função `runAction`).
