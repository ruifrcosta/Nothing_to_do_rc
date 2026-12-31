# Arquitectura do NOTHING

O repositório é um monorepo com workspaces npm. O launcher e as apps NOTHING partilham o mesmo código, mas cada app é um pacote com versão própria e pode ser compilada como app Android autónoma.

## Estrutura

```
App.tsx, index.ts, app.json, app.config.js   Projecto Expo (launcher e apps autónomas)
launcher/          Launcher: ecrã inicial, gaveta, definições, FDAIE (apps/assistant), Personalizar (personalizar, módulo ponto em apps/ponto)
apps/<nome>/       Apps NOTHING, uma por pasta, cada uma com package.json e versão
packages/core      @nothing/core: navegação, dados locais, tema, rede, erros, telemetria, leitor de áudio
packages/ui        @nothing/ui: componentes, ícones de traço fino, animação
packages/services  @nothing/services: contas e sincronização (Neon), media, rede, PDF, central de notificações
packages/native    @nothing/native: ponte para o módulo nativo em modules/ponto (Kotlin)
modules/ponto      Módulo Expo local com o código Android
plugins/           Plugins de configuração do Expo (manifesto, assinatura, canais)
db/neon            Esquema, funções e migrações do Neon
```

## Regras de dependência

| Camada | Pode importar |
|---|---|
| native | nada do projecto |
| core | native |
| ui | core, native |
| services | core, ui, native |
| apps/<nome> | services, ui, core, native |
| launcher | tudo |

Uma app nunca importa outra app. O que duas apps precisam passa para `packages/services`. Entre pacotes usa-se o nome do pacote (`@nothing/core/nav`); caminhos relativos só dentro do mesmo pacote.

O teste `__tests__/arquitectura.test.ts` verifica estas regras em cada compilação e em cada pull request.

## Apps NOTHING

| Pasta | App | Pacote Android autónomo |
|---|---|---|
| agenda | Calendário | com.osam.nothing.agenda |
| anime | Anime e manga | com.osam.nothing.anime |
| biblia | Bíblia | com.osam.nothing.biblia |
| carteira | Carteira | com.osam.nothing.carteira |
| catalogo | APIs | com.osam.nothing.catalogo |
| chat | Conversas | com.osam.nothing.chat |
| correio | Correio | com.osam.nothing.correio |
| estudo | Estudo | com.osam.nothing.estudo |
| ficheiros | Ficheiros e Galeria | com.osam.nothing.ficheiros |
| leitura | Leitura | com.osam.nothing.leitura |
| mapas | Mapas | com.osam.nothing.mapas |
| motivacao | Motivação | com.osam.nothing.motivacao |
| musica | Música | com.osam.nothing.musica |
| navegador | Navegador | com.osam.nothing.navegador |
| notas | Notas | com.osam.nothing.notas |
| noticias | Notícias | com.osam.nothing.noticias |
| pdf | PDF | com.osam.nothing.pdf |
| radio | Rádio | com.osam.nothing.radio |
| relogio | Relógio: alarmes, temporizador, cronómetro e relógio mundial | com.osam.nothing.relogio |
| saude | Saúde, Jejum, Calorias e Bem-estar | com.osam.nothing.saude |
| som | Centro de som | com.osam.nothing.som |
| store | NOTHING Store | com.osam.nothing.store |
| streaming | Filmes e séries | com.osam.nothing.streaming |
| tarefas | Tarefas | com.osam.nothing.tarefas |
| treino | Treino: planos, sessão guiada, recordes e treinador (módulo `workout`, ver `docs/TREINO.md`) | com.osam.nothing.treino |

A família Saúde é um só pacote porque as quatro apps partilham dados e ecrãs. O Treino saiu da Saúde e é uma app própria: a Saúde lê-o pela ponte `packages/services/treino/ponte.ts` (estado, plano de hoje, peso) e regista lá quem escreve no Health Connect e se os números do corpo podem aparecer. Os Ficheiros registam dois módulos (Ficheiros e Galeria).

O que o NOTHING ainda entrega a outras apps, e o que já faz sozinho (Relógio, Ficheiros e Galeria, PDF nativo, Câmara), está em `docs/NATIVO.md`.

## Inteligência

- `packages/services/ai.ts`: resumir, traduzir, explicar, perguntar e testar com o modelo local do FDAIE (`packages/core/llm.ts`); sem modelo, resumo por extracção (`aiText.ts`).
- Aprendizagem contínua: `learnFrom(app, tipo, texto)` regista sinais em SQLite; `useInterests` devolve os temas com esquecimento (metade a cada 21 dias). As Notícias, o Estudo e as Calorias ordenam e sugerem com eles. Os temas vêem-se e apagam-se em FDAIE, O que aprendi.
- Visão: `packages/core/vision.ts` (modelos SmolVLM2 e Qwen2.5-VL com projector multimodal), usado pelas Calorias. Fica fora das apps autónomas, que não incluem o llama.rn.

## Versões

- Launcher: `1.0.<número da compilação>`, etiqueta `v1.0.N`, ficheiro `nothing.apk`.
- Cada app: versão semântica em `apps/<nome>/package.json`, etiqueta `<nome>-v<versão>`, ficheiro `nothing-<nome>.apk`. O versionCode vem da versão (1.2.3 dá 1002003).
- Publicar uma app: subir a versão no package.json dela, com `"publicar": true` em `nothing`. O workflow Compilar apps NOTHING compila e publica só as apps cuja versão ainda não tem lançamento. Também se pode pedir à mão em Actions.

## App autónoma

`NOTHING_APP=<nome>` muda a compilação (app.config.js): nome, pacote Android, versão e ícone da app; sem ecrã inicial, sem widgets, mosaicos, teclado, acessibilidade nem modelo local (plugins/withSolo.js, react-native.config.js). Em JavaScript, `SOLO` (`@nothing/core/solo`) abre a app directamente e esconde as camadas do launcher.

## Apps autónomas: o que cada uma leva

O metro.config.js faz duas trocas quando `NOTHING_APP` está definido: `./launcher/shell` (importado por App.tsx) passa a `./solo/shell.tsx`, e `nothing-solo-app` passa a `apps/<nome>`. O pacote JavaScript fica com:

| Leva | De onde |
|---|---|
| A moldura: pilhas de ecrãs, transições, fronteira de erro por ecrã com Tentar de novo e Voltar ao início | App.tsx, `@nothing/core/nav` |
| Os módulos da app, e só esses (`nothing.modulos` no package.json) | `apps/<nome>` |
| Visualizador de páginas e vídeos (módulo interno `web`), para artigos, ligações e vídeos abrirem dentro da app | `@nothing/services/web/register` (o Navegador usa o seu próprio) |
| Definições próprias: tema, cor de destaque, actualizações da app pelos lançamentos do GitHub com SHA-256, privacidade e registo de erros, fontes e licenças | `@nothing/services/solo/settings` |
| Leitor flutuante, mini janela de vídeo, bloqueio por PIN ou impressão digital | `@nothing/services` |
| Aviso para qualquer destino que a app não tem, em vez de ecrã em branco | `@nothing/services/solo/missing` |

Não leva: ecrã inicial, gaveta, Recentes, central de notificações, FDAIE e modelo local, Ponto, temas do launcher. O pacote de uma app fica entre 2,5 e 5 MB, contra cerca de 9,5 MB do launcher.

Regras:

- Uma app nunca depende de módulos do launcher (`assistant`, `ponto`, `dados`, ecrãs `go(null, ...)` do início além de `settings`).
- O que é de outra app abre-se só com `hasModule('<id>')` (`@nothing/core/registry`) e tem alternativa dentro da app: páginas com `viewerModule()` (`@nothing/services/web/viewer`), correio pela app do telefone, locais no OpenStreetMap, PDF no leitor nativo do NOTHING (módulo interno `pdfnativo`, `@nothing/services/pdf/register`), o modelo com `ModelLink` (`@nothing/services/solo/launcherOnly`).
- `node scripts/verificar-autonomas.mjs` lista os módulos de cada app e falha se uma app levar ficheiros do launcher ou de outra app, ou puder abrir um módulo que não tem. `__tests__/autonomas.test.ts` corre-o em cada compilação.

## Apps do NOTHING como apps do Android (no launcher)

No APK do launcher, cada app com `"autonoma": true` abre numa tarefa própria do Android: cartão próprio nos Recentes, ícone próprio na gaveta do telefone, voltar que sai da app e fechar nos Recentes sem fechar o launcher. É uma actividade por app gerada por `plugins/withAppTasks.js` a partir dos package.json, todas com o mesmo JavaScript (uma superfície React `NothingApp` por app no mesmo `ReactHost`). `go()` decide sozinho onde abre cada destino (`packages/core/appTasks.ts`); com a versão autónoma instalada, abre essa. `"tarefa": false` deixa uma app dentro do launcher. Desenho, ficheiros e testes no telefone: `docs/APPS-REAIS.md`.

## Configuração inicial e Estado das autorizações

`packages/services/setup` trata do que o Android só dá fora da app: ecrã inicial, notificações, definições restritas, acesso às notificações, acessibilidade, bateria, Arranque de apps (Huawei), alarmes exactos, localização, calendário, actividade física, dispositivos próximos, Health Connect, instalar apps, VPN do bloqueio e modelo do FDAIE.

- `logic.ts`: regras puras (que passos existem neste telefone e nesta compilação, ordem, estado, o que cada app autónoma precisa em `APP_NEEDS`, quando o assistente abre sozinho, aviso do início). Testes em `__tests__/configuracao*.test.ts`.
- `native.ts`: lê `SetupStatus.kt` (módulo PontoSystem, funções `setupStatus` e `openSetupScreen`) e pede as autorizações de execução; numa versão instalada sem essas funções usa as funções antigas.
- `ui.tsx`: o assistente (um passo por ecrã, detecta o passo feito ao voltar das definições), a secção Estado das autorizações, o aviso do início e o botão Configurar.
- `openSetup('<passo>')` abre o assistente nesse passo. As funções que precisam de uma autorização usam-no em vez de mostrar um erro (Central, controlo do telefone, música de outras apps, widget da agenda, bloqueio de anúncios).

O assistente abre sozinho na primeira vez e depois de uma actualização que traga um passo novo em falta. No launcher fica também em Definições, Estado das autorizações; numa app autónoma, no topo das Definições dela, só com os passos de que essa app precisa.

## Acrescentar uma app

1. Criar `apps/<nome>/` com `index.tsx` (registerModule) e `package.json` igual aos outros (nome `@nothing/app-<nome>`, versão, bloco `nothing`).
2. Acrescentar `import '@nothing/app-<nome>';` em `launcher/apps.ts` e a dependência no package.json da raiz.
3. `npm install`, `npm test`, e `python3 scripts/icones-modulos.py` para o ícone próprio.

## Ecrã inicial: widgets, disposições e predefinições

- `launcher/home/widgetRegistry.ts`: registo dos tipos de widget (lógica pura). Outro módulo junta um tipo sem mexer no motor:

```ts
import { registerWidget } from '../home/widgetRegistry';
registerWidget({
  type: 'gerado:clima',            // estável, gravado nas páginas
  label: 'Clima da semana', family: 'tempo',
  sizes: ['2x2', '4x2'], defaultSize: '4x2',
  render: MeuWidget,               // recebe WProps: w, h, width, height, theme, opts
  settings: [{ key: 'cidade', label: 'Cidade', kind: 'texto' }],
  relevance: (ctx) => (ctx.eventMinutes !== null ? 0.4 : 0.2), // para as pilhas inteligentes
});
```

  Tipos gravados que o telefone ainda não conhece ficam guardados e aparecem como espaço reservado. `migratePages` lê as páginas de qualquer versão sem mudar ids nem tipos.
- `launcher/home/widgets.tsx`: motor da grelha (arrastar, pegas, encaixe, colisões), histórico para desfazer e refazer, grelha própria por página (`home:pagegrids`) e `WidgetView` para desenhar um widget fora da grelha.
- `launcher/home/ecra/`: lógica pura da grelha (`grelha.ts`), pilhas (`pilha.ts`), disposições e predefinições (`disposicoes.ts`), céu calculado (`astro.ts`), fontes partilhadas com um temporizador por fonte (`fontes.ts`); os widgets em `ecra/widgets/` lêem só as apps do NOTHING (`dados.tsx`). Mudanças a partir de um widget correm como passos do agente, com Desfazer.
- Disposições novas: Mosaico, Colunas, Foco, Polegar, Editorial, Matriz, Linha do tempo e Painéis laterais. Posições: relógio, barra FDAIE e barra de apps (`clockPos`, `barPos`, `dockPos` em `launcher:prefs`).
- Os ambientes (`profiles.tsx`) guardam também `tema:estilo`, `tema:destaque` e a grelha de cada página.
- Testes: `__tests__/ecra-inicial*.test.ts`.
