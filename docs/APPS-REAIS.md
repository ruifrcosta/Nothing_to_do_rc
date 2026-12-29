# Apps do NOTHING como apps verdadeiras do Android

Até à versão anterior, cada app do NOTHING abria dentro da única actividade do launcher. Nos Recentes do telefone havia um só cartão (NOTHING), a gaveta do sistema mostrava só o NOTHING e fechar o cartão fechava tudo. Agora, dentro do APK do launcher, cada app de `apps/<nome>` com `"autonoma": true` funciona como uma app própria do Android.

## O que muda para quem usa

| Situação | Antes | Agora |
|---|---|---|
| Recentes (deslizar de baixo para cima) | Um cartão NOTHING | Um cartão por app, com nome, ícone e cor da app |
| Voltar na raiz da app | Voltava ao ecrã inicial dentro do NOTHING | A app vai para trás e fica nos Recentes, onde estava |
| Fechar o cartão da app nos Recentes | Fechava o NOTHING | Fecha só essa app; o launcher continua |
| Gaveta do telefone e outros launchers | Só o NOTHING (ícones próprios desligados) | Um ícone por app, ligado por omissão |
| Ligações `nothingapp://m/<módulo>` e `nothingapp://<módulo>` | Abriam o NOTHING | Abrem a tarefa da app |
| Versão autónoma instalada (por exemplo `com.osam.nothing.notas`) | Duas apps iguais | O launcher abre a autónoma e esconde o seu ícone |

As apps só do launcher (FDAIE, Ponto, Dados, ecrãs do início) continuam dentro do launcher.

## Desenho

### Uma actividade por app, um só JavaScript

- `plugins/withAppTasks.js` (chamado por `plugins/withModuleIcons.js`, só no launcher) lê `apps/*/package.json` através de `plugins/appTasks.js` e gera:
  - uma `<activity>` por app: `com.osam.nothingapp.apps.App<Nome>`, `taskAffinity` própria (`com.osam.nothingapp.app.<nome>`), `launchMode="singleTask"`, nome e ícone da app, tema opaco `AppTaskTheme`, `autoRemoveFromRecents="false"`, as `configChanges` do launcher e três metadados: `nothing.app`, `nothing.modules`, `nothing.standalone`;
  - a classe base `AppTaskActivity` e uma subclasse por app, em Kotlin, no módulo da app (precisa do `ReactActivityDelegateWrapper` do pacote `expo`);
  - o tema `AppTaskTheme` (sem a imagem de fundo do Android por trás) e a cor `app_task_background`.
- Uma app nova em `apps/<nome>` com `"autonoma": true` ganha tudo isto sem mais trabalho. Para uma app ficar dentro do launcher, `"tarefa": false` no bloco `nothing`.
- Todas as actividades usam o mesmo `ReactHost` da `MainActivity` (React Native 0.88, arquitectura nova): cada uma cria uma superfície React própria com o componente `NothingApp` (registado em `index.ts`) e as propriedades `app` e `link`. Não há um segundo Hermes: o JavaScript, os módulos registados, a base de dados e as caches são os mesmos. Foi verificado no código do React Native 0.88 instalado (`ReactActivityDelegate`, `ReactDelegate`, `ReactHostImpl`): várias superfícies no mesmo `ReactHost` são suportadas, e cada actividade passa o seu ciclo de vida ao `ReactHost`.
- `modules/ponto/.../AppTasks.kt` lê a tabela do próprio manifesto (metadados), por isso o Kotlin não tem listas escritas à mão. `AppTasksModule.kt` é a ponte para o JavaScript (`NothingAppTasks`) e `AppTasksPackage.kt` encaminha para a tarefa certa as ligações que chegam ao launcher (atalhos fixos, mosaicos, widgets, outras apps), antes de o JavaScript do launcher as ver.

### Navegação

- `packages/core/appTasks.ts` (lógica pura) decide onde abre cada destino (`decideOpen`):
  - no launcher, um módulo de uma app com tarefa abre a tarefa dela; o resto fica no launcher;
  - numa tarefa, os módulos da própria app e os internos (visualizador de páginas, PDF nativo) ficam; um módulo de outra app abre a tarefa dessa app; FDAIE, Ponto, Central e ecrãs do início abrem no launcher.
- `go()` em `packages/core/nav.tsx` aplica esta regra, por isso nenhuma app precisou de mudar. Os parâmetros viajam na ligação (`nothingapp://m/<módulo>/<ecrã>?p=<JSON>`, até 4000 caracteres).
- `NavProvider` com `task` é a navegação de uma tarefa: abre directamente na app (ou na ligação recebida), repõe as pilhas guardadas em `nav:tarefa:<nome>` se o Android tiver fechado o processo, e o voltar na raiz chama `moveTaskToBack`.
- O botão de voltar, as ligações e os endereços abertos com `openInside` são globais no JavaScript. Cada superfície só os trata quando está à frente (`isFrontRoot`, lido do Kotlin, que sabe que actividade está retomada).
- `AppTaskActivity` lê e limpa a ligação e o nome do ícone com que foi aberta antes de o React os ver, para o launcher nunca abrir a mesma app por engano.

### Estado partilhado entre superfícies

- Leitor de áudio: o primeiro `PlayerProvider` montado é o dono do som; os outros espelham o estado e mandam-lhe as ordens. A Música na sua tarefa e o leitor flutuante do launcher mostram e controlam a mesma faixa.
- Tema: uma mudança de tema, cor de destaque ou modo numa superfície passa logo às outras.
- Janela de vídeo flutuante: aparece só na superfície onde foi aberta (nunca dois vídeos a tocar).
- Sincronização com o Neon e diagnóstico arrancam uma vez por processo.

### Memória

O processo é o do ecrã inicial. Para o Android não o fechar por excesso de memória, ficam vivas no máximo seis tarefas de apps (`AppTasks.MAX_LIVE`). Passando disso, a actividade da app usada há mais tempo fecha; a app continua nos Recentes e, ao voltar, reabre no ecrã onde estava, pelas pilhas guardadas. A app que toca áudio nunca fecha assim.

### Ícones na gaveta do telefone

- Os `activity-alias` `.m.<módulo>` das apps com tarefa apontam para a actividade da app e vêm ligados. Os das apps só do launcher continuam a apontar para a `MainActivity` e desligados.
- Definições, Ecrã inicial (e a NOTHING Store), Apps do NOTHING no telefone: interruptor geral "Apps do NOTHING na gaveta do telefone" e um interruptor por app. `packages/services/appsReais.ts` aplica as regras ao abrir o launcher e sempre que volta à frente: geral desligado esconde todos; a escolha de cada app conta; se a versão autónoma estiver instalada, o ícone do launcher esconde-se.
- `ModuleIcons.kt` desliga agora com `COMPONENT_ENABLED_STATE_DISABLED` (o manifesto vem ligado) e lê o estado por omissão do próprio manifesto.

### Versão autónoma instalada

`AppTasks.open` procura primeiro o pacote `com.osam.nothing.<nome>` com `getLaunchIntentForPackage` (visível pela consulta `MAIN`/`LAUNCHER` já declarada no módulo). Se existir, abre-o com a mesma ligação `nothingapp://`; senão abre a tarefa. Assim nunca há duas cópias abertas.

### Apps autónomas

`NOTHING_APP=<nome>` não usa `withModuleIcons` nem `withAppTasks` (`LAUNCHER_ONLY_PLUGINS` em `app.config.js`), por isso o manifesto de uma app autónoma não leva estas actividades nem os alias (verificado com `expo prebuild` para as Notas). O `AppTasksModule` existe também na app autónoma, sem tabela, e não faz nada. `node scripts/verificar-autonomas.mjs` continua sem problemas.

## Ficheiros

| Ficheiro | Papel |
|---|---|
| `plugins/appTasks.js` | Tabela, nomes, entradas do manifesto, tema e Kotlin gerado (lógica pura) |
| `plugins/withAppTasks.js` | Plugin: escreve o manifesto, o tema e o Kotlin |
| `plugins/withModuleIcons.js` | Alias `.m.<módulo>` apontados para as tarefas e ligados; chama `withAppTasks` |
| `app.config.js` | Passa a tabela ao JavaScript (`extra.nothingTasks`), só no launcher |
| `modules/ponto/android/.../AppTasks.kt`, `AppTasksModule.kt`, `AppTasksPackage.kt` | Kotlin: abrir, frente, ligações, Recentes, memória, encaminhamento |
| `modules/ponto/appTasks.ts`, `packages/native/appTasks.ts` | Tipos da ponte nativa |
| `packages/core/appTasks.ts` | Regras puras: destino, ligações, ícones, cor |
| `packages/core/tasks.ts` | Tabela em tempo de execução e chamadas nativas |
| `packages/core/nav.tsx` | `go()` com tarefas, `NavProvider` com `task`, voltar por superfície |
| `App.tsx`, `index.ts` | `TaskApp` e registo de `NothingApp` |
| `packages/core/player.tsx`, `packages/core/theme.tsx`, `packages/core/openInside.ts`, `packages/services/media/float.tsx` | Estado partilhado entre superfícies |
| `packages/services/appsReais.ts`, `apps/store/moduleIcons.tsx` | Ícones na gaveta e definições |
| `__tests__/apps-reais.test.ts` | Testes |

## O que testar no telefone

Em Samsung One UI 8 (NOTHING como ecrã inicial) e Huawei P40 Pro EMUI 10 (com e sem o NOTHING como ecrã inicial):

1. Abrir Notas, Treino e Música a partir do ecrã inicial do NOTHING. Nos Recentes devem aparecer três cartões com nome, ícone e cor próprios, separados do NOTHING.
2. Na raiz de cada app, voltar: a app sai e o ecrã inicial aparece. Abrir de novo pelo ícone ou pelos Recentes: volta ao mesmo ecrã.
3. Fechar o cartão do Treino nos Recentes: o NOTHING continua aberto, sem recarregar. Com o NOTHING como ecrã inicial, carregar no botão de início deve mostrar logo o ecrã inicial.
4. Gaveta do telefone (Samsung) ou ecrã inicial (Huawei sem o NOTHING como ecrã inicial): aparecem os ícones das apps. Tocar abre a app na sua tarefa. Desligar "Apps do NOTHING na gaveta do telefone" em Definições, Ecrã inicial: os ícones desaparecem em poucos segundos.
5. Galeria e Ficheiros: os dois ícones abrem a mesma tarefa (Ficheiros), cada um no seu ecrã.
6. Música a tocar, abrir outra app e voltar ao início: o leitor flutuante do launcher mostra a mesma faixa e controla-a. Fechar a Música nos Recentes com o som a tocar: se a música foi iniciada no launcher, continua.
7. Mudar o tema no launcher com uma app aberta nos Recentes: ao voltar à app, o tema novo já está aplicado.
8. Atalhos fixos e mosaicos das Definições rápidas (`nothingapp://m/<módulo>`): abrem directamente a tarefa da app.
9. Instalar a versão autónoma das Notas (`nothing-notas.apk`): tocar em Notas no NOTHING abre a autónoma, e o ícone Notas do launcher desaparece da gaveta.
10. Abrir sete ou mais apps seguidas: o NOTHING não deve fechar; as mais antigas reabrem no mesmo ecrã ao voltar a elas.
11. Ecrã dividido (Samsung) com uma app do NOTHING e outra app: confirmar que não há fecho inesperado (ver riscos).
12. Teclado e rotação dentro de uma app numa tarefa (Conversas, Notas): o ecrã não deve recomeçar.

## Riscos conhecidos

- Ecrã dividido com duas superfícies do NOTHING retomadas ao mesmo tempo: o React Native confirma que a actividade pausada é a actual e, se não for, falha uma asserção (`skipActivityIdentityAssertionOnHostPause` está desligado por omissão). Numa utilização normal, as actividades pausam e retomam uma de cada vez. Testar no ponto 11.
- O leitor de áudio pertence à primeira superfície montada. Se for uma app (o processo arrancou por um ícone da gaveta) e essa tarefa for fechada nos Recentes, o som pára.
- Huawei EMUI 10 sem gaveta: com os ícones ligados por omissão, aparecem cerca de 25 ícones nas páginas do ecrã inicial da Huawei. O interruptor geral resolve.
- O Recentes próprio do NOTHING (camada do launcher) passa a mostrar só as apps que ficam dentro do launcher.
