# Componentes do FDAIE

Versão 1, 31/12/2026. Sistema de desenho único do launcher e das apps. Código em `packages/ui/componentes/` (um ficheiro por componente, índice em `index.ts`). Os ecrãs importam de `@nothing/ui/componentes`; `packages/ui/kit.tsx` só reexporta, para não partir importações antigas.

Princípios da identidade em `docs/os/IDENTIDADE-FDAIE.md`. Este documento diz que peça usar, com que propriedades, em que estados, e o que não fazer.

## Regras gerais

1. **Só valores do tema.** Cores de `theme` (bg, card, ink, muted, line, invert, onInvert, accent, accentInk, success, warning, danger), cantos de `theme.r` e `theme.rad()`, letras de `theme.font`, `theme.dot`, `theme.label` e `theme.numeral`. Nenhum ecrã escreve um código de cor nem o nome de uma letra.
2. **Escala de espaços de 4 pontos.** 4, 8, 12, 16, 24, 32 (`ESPACO.xs` a `ESPACO.xxl`). 1 e 2 só para afinar linhas. Margem do ecrã 20, das folhas 24, do cabeçalho 16 (`MARGEM`). Em código novo, preferir `ESPACO.s` a `8`.
3. **Letra por nome.** `T size="apoio"` em vez de `size={14}`. Escala: legenda 12, nota 13, apoio 14, corpo 16, destaque 17, titulo 20, grande 28, ecra 34 (`LETRA`).
4. **Alvo de toque de 48.** Botões e linhas nunca abaixo de 48 de altura; símbolos mais pequenos crescem com `hitSlop` até 48 (o IconButton calcula sozinho).
5. **Um destaque por ecrã.** A cor de destaque marca o agora e a acção principal. Texto sobre o destaque usa `accentInk`, nunca branco escrito à mão.
6. **Conteúdo que não é interface** (vídeo, fotografia, página de PDF, correio em HTML, código QR, mostrador de relógio) usa `MEDIA` (`texto`, `fundo`, `veu`, `papel`, `tinta`), não o tema.
7. **TalkBack.** Todo o controlo tem papel e nome: `accessibilityRole`, `accessibilityLabel`, `accessibilityState` (selected, checked, disabled, busy). Símbolos decorativos ficam escondidos (`importantForAccessibility="no-hide-descendants"`).
8. **Direita para a esquerda.** Margens com `marginStart` e `marginEnd`, setas espelhadas com `I18nManager.isRTL`.
9. **Escuro e claro.** Nenhum componente decide cores pelo modo: lê os papéis do tema, que já trazem as duas paletas.

`scripts/ui-auditoria.mjs` verifica as regras 1 a 3 em `apps/`, `launcher/` e `packages/services/` e corre no jest (`__tests__/ui-auditoria.test.ts`). Uma linha pode ser dispensada com o comentário `ui-auditoria: permitido` e a razão.

## Movimento

Segundo os princípios de Emil Kowalski e da Apple, em `packages/ui/motion.ts` e `tokens.ts` (`DURACAO`, `MOLA`, `CURVA`, `PRESSAO`):

- entradas e saídas com ease-out forte (`EASE_OUT`); deslocações no ecrã com ease-in-out; nunca ease-in;
- interface abaixo de 300 ms (`DUR.press` 160, `small` 180, `enter` 220, `exit` 200); folhas até 320 ms;
- molas criticamente amortecidas por omissão (`MOLA.ui`); ressalto só quando há um gesto com velocidade (`MOLA.flick`);
- ao carregar, escala de 0,97 em cartões e botões, 0,92 em botões redondos, 0,985 em linhas compridas, sempre com vibração curta (`tap`);
- nada decorativo em repetição; os indicadores de carga param com menos movimento;
- menos movimento (qualidade Reduzida ou Desligada, ou pedido do Android): sem cascatas, escalas nem contagens; as transições ficam em fades curtos ou saltam. Usar `animateValue`, `isReduced()` e `useReduceMotion()`, nunca `Animated.timing` sem verificar.

## Vibração

`tap(kind)`: `light` ao tocar num botão, `select` ao escolher (chips, separadores, interruptores, voltar), `success` numa acção concluída, `warn` em acções destrutivas e toques longos. Os componentes já vibram; não chamar `tap` à volta deles.

## Peças

### Screen, ScreenBar, BigTitle
Moldura de um ecrã. `Screen` tem cabeçalho de 60 (voltar à esquerda, até duas acções à direita), título grande com o ícone da app no ecrã principal e centrado nos outros, corpo com margem de 20 e intervalo de 16, rolagem com puxar para actualizar (`onRefresh`), espaço para o leitor flutuante.
- Props: `title`, `subtitle`, `right`, `scroll`, `padded`, `onRefresh`, `refreshing`, `scrollRef`.
- `ScreenBar` para ecrãs com rolagem própria (listas virtualizadas), com o mesmo cabeçalho. `BigTitle` para o título grande dentro dessas listas.
- Numa app autónoma, no ecrã principal, o lugar do voltar mostra as Definições da app.
- Não: cabeçalhos próprios com `paddingTop: insets.top` e uma seta desenhada à mão. Se for preciso (mapa, leitor de vídeo), usar `IconButton` com `BackGlyph`.

### Card
Agrupa conteúdo relacionado. Superfície do tema (cartão, plano, contorno ou vidro). Com só `Row` dentro, vira lista com separadores e sem separador depois da última.
- Props: `onPress`, `onLongPress`, `tone` (`card`, `invert`, `accent`), `delay`, `accessibilityLabel`, `accessibilityHint`.
- Estados: normal, a carregar (escala 0,97).
- Não: cartões dentro de cartões; `tone="accent"` mais do que uma vez por ecrã.

### Row
Linha de lista: título, apoio, valor e seta. 56 de altura mínima.
- Props: `title`, `subtitle`, `value` (estado actual em letra secundária, por exemplo "Automático" ou "Ligado" quando o estado se muda noutro sítio), `right`, `left`, `onPress`, `onLongPress`, `destructive`, `disabled`, `accessibilityHint`.
- `destructive`: título na cor de perigo e sem seta (Apagar, Sair, Retirar). Pede sempre confirmação com `alerta` antes de agir.
- Não: mudar o título para dizer o estado ("Coisa: ligado"). Usar `SwitchRow` ou `value`.

### SwitchRow e Switch
Interruptor do FDAIE: pista de 52 por 32, botão que desliza com a mola rápida, pista na cor de destaque quando ligado. `SwitchRow` faz a linha inteira alternar (alvo grande) e lê-se como interruptor com o estado.
- Props: `value`, `onValueChange`, `disabled`, `label` (Switch sozinho), `title`, `subtitle`, `left` (SwitchRow).
- Não: o `Switch` do React Native (cores do sistema, polegar branco escrito à mão), pares de chips Ligado e Desligado.

### Button
Botão em pílula, 48 de altura (40 com `size="s"`, com alvo de 48).
- `kind`: `solid` (acção principal, uma por ecrã), `accent` (a que pede atenção: começar, gravar), `ghost` (secundária, com contorno), `danger` (apagar, sair; dentro de confirmações), `text` (terciária, só texto).
- Props: `label`, `onPress`, `disabled`, `loading` (indicador no lugar do texto, não aceita toques), `icon`, `accessibilityHint`, `style`.
- Não: mais do que um `solid` lado a lado; texto em maiúsculas; botões de largura total fora de folhas e formulários.

### IconButton
Botão redondo com símbolo: voltar, acções do cabeçalho, leitor.
- Props: `label` (obrigatório), `onPress`, `onLongPress`, `active` (fundo na cor de destaque), `disabled`, `size` (44 por omissão), `kind` (`contorno`, `cheio`, `nu`), `haptic`.
- `AccaoTopo` (packages/services/ui-apps/topo.tsx) e `GlyphButton` (productivity/taskUi.tsx) são IconButton com os símbolos das apps.

### Chip e Chips
Pastilha de escolha: filtros, categorias, escolhas curtas. 36 de altura com alvo de 48.
- Props: `label`, `active`, `onPress`, `disabled`, `count`.
- `Chips` rola até à beira do ecrã; `wrap` parte em linhas.
- Não: chips para duas a quatro vistas exclusivas (usar `Segmented`) nem para ligar e desligar (usar `SwitchRow`).

### Segmented
Escolha exclusiva entre duas a quatro vistas (Dia, Semana, Mês; Com separadores, Sem separadores). A pastilha escolhida desliza.
- Props: `options` (`[chave, nome][]`), `value`, `onChange`, `label` (nome do grupo para o TalkBack), `style`.
- Não: dentro de `Chips` (precisa da largura do contentor); mais de quatro opções.

### Tabs
Separadores em texto com a barra activa (`BarraActiva`) debaixo do activo: secções do mesmo ecrã (Hoje, Próximas, Feitas).
- Props: `tabs` (`[chave, nome, contagem?][]`), `value`, `onChange`, `scroll`, `style`.

### Field
Caixa de texto: etiqueta em cima, ajuda ou erro em baixo, linha na cor de destaque com foco e na cor de perigo com erro, limpar, mostrar a palavra-passe, várias linhas que crescem, contador. 52 de altura mínima.
- Props: as do `TextInput` e `label`, `helper`, `error`, `clearable`, `counter`, `maxHeight`, `containerStyle`.
- Erro: anunciado ao TalkBack (`accessibilityLiveRegion`). Dizer o que fazer ("Escreva um valor maior do que zero"), não só que está errado.

### SearchField
Pesquisa com lupa e limpar. Igual em todas as apps.
- Props: `value`, `onChangeText`, `onSubmit` (opcional: sem ele, filtra enquanto se escreve), `placeholder`, `autoFocus`.

### Slider
Deslizador: tocar ou arrastar em qualquer ponto; vibra em cada passo inteiro; ajustável pelo TalkBack.
- Props: `value`, `onChange`, `onCommit` (ao largar), `min`, `max`, `step`, `label` (obrigatório), `format`, `origin` (parte cheia a partir de um valor, por exemplo 0 dB), `heading` (nome e valor por cima), `disabled`.
- O `BigSlider` da Central (brilho e volume) é a variante grossa de painel de controlo e fica no seu ficheiro.

### Stepper
Menos, valor e mais para números pequenos. Ajustável pelo TalkBack.
- Props: `value`, `onChange`, `min`, `max`, `step`, `label`, `format`, `unit`.
- O passo grande e editável do Treino (`apps/treino/ui/estilo.tsx`) é a variante de ginásio, com o número a escrever.

### Sheet
Folha inferior: escurece o fundo, sobe com a mola da folha, fecha com arrastar, tocar fora ou Voltar.
- Props: `visible`, `onClose`, `title`, `subtitle`, `style`, `maxWidth`.
- Usar `title` em vez de um `T size={20}` solto, para todas as folhas terem o mesmo cabeçalho.
- Não: folhas dentro de folhas; acções destrutivas sem confirmação.
- Sobe e sai pela própria altura medida; o fecho depois de um gesto segue a velocidade do dedo. Opaca por dentro (`Opaco`). Regras em docs/MOVIMENTO.md.

### Expansao
Painel que cresce a partir do que se tocou (pasta, mosaico) e fecha de volta para lá, como as pastas do iPhone.
- Props: `visible`, `onClose`, `origem` (rectângulo do ícone, de `measureInWindow`), `maxWidth`, `style`, `accessibilityLabel`.
- Sem `origem`, cresce de 0,96 no centro. Geometria em `@nothing/ui/origem` (lógica pura, testada).
- Sempre opaca (`Opaco`). Com menos movimento, só esbate.

### Opaco
Superfície que nunca deixa ver a imagem de fundo: dentro dela `theme.bg` é igual a `theme.solid` e o texto não leva a sombra de `theme.sobreImagem`. Já está em Sheet, diálogo, Expansao, gaveta e barra FDAIE; usar em qualquer painel próprio por cima do início.

### alerta, confirmar e o diálogo
Perguntas que pedem uma decisão e avisos que pedem leitura. Mesma assinatura do `Alert.alert` do React Native.
```ts
alerta('Apagar a nota?', 'Não pode ser desfeito.', [
  { text: 'Cancelar', style: 'cancel' },
  { text: 'Apagar', style: 'destructive', onPress: apagar },
]);
const sim = await confirmar({ titulo: 'Sair da família?', accao: 'Sair', destrutivo: true });
```
- Cancelar à esquerda (contorno), a acção à direita (sólida ou de perigo). Mais de dois botões ou nomes compridos: em coluna.
- Tocar fora e Voltar escolhem Cancelar; um aviso de um só botão fecha.
- Um de cada vez, pela ordem. O anfitrião (`CamadaUi`) está montado em `App.tsx`, no launcher e nas apps autónomas. Sem anfitrião (testes), usa o Alert do sistema.
- Porquê: o Alert do sistema não segue o tema, e na pré-visualização web não aparecia, por isso as confirmações não faziam nada.
- Não: `Alert.alert` directamente. O teste `__tests__/ui-auditoria.test.ts` falha com um `Alert.alert` novo fora da lista de permitidos.

### aviso e useAviso
Aviso flutuante no fundo (toast), com acção opcional (Desfazer). Confirma o que acabou de acontecer sem interromper.
- `aviso('Copiado')` global; `const s = useAviso(); s.show('Nota apagada', { label: 'Desfazer', run })` e `{s.node}` no fim do ecrã.
- Fica acima da barra de gestos e do leitor flutuante; anunciado ao TalkBack.
- Não: avisos para erros que pedem acção (usar `ErrorState` ou `alerta`).

### Estados: Loading, EmptyState, ErrorState, SourceNote
- `Loading`: três pontos em sequência e o que está a carregar ("A carregar as notícias"). Com menos movimento, fica parado.
- `EmptyState`: o que falta e como começar, com uma acção opcional.
- `ErrorState`: título curto, a mensagem da fonte, Tentar de novo e acções extra.
- `SourceNote`: a mostrar a versão guardada ou conteúdo do telefone, com Repetir.
- Texto comum das apps em `packages/services/ui-apps` (`SoNaApp`, `erroComDica`).

### LanguageChoice e LanguageSection
Escolha da língua (português, inglês ou a do telefone), em linhas com botão de opção. `LanguageSection` junta título, cartão e uma linha de explicação; `disabled` com `hint` bloqueia a escolha quando a mudança perderia trabalho por guardar (Personalizar com mudanças pendentes). A mudança aplica-se na hora. Ver docs/I18N.md.

### SectionTitle
Título de secção na etiqueta do tema (mono maiúscula) com a assinatura (as três barras nos temas FDAIE, Cursor, ponto ou nada). Acção opcional à direita. Cabeçalho para o TalkBack.

### Progress
Barra fina de progresso, determinada (0 a 1) ou indeterminada. `tone`: accent, ink, success, danger. Papel de barra de progresso com a percentagem.

### Avatar
Círculo com iniciais. `name` ou `initials`, `size`, `tone` (0 destaque, 1 invertido, 2 a 7 tons), `strong`, `group`. Decorativo: o nome lê-se ao lado.

### Badge
Pílula de estado ou contagem: `label`, `tone` (neutral, accent, ink, success, warning, danger). Sem `label`, um ponto.

### Fab
Botão flutuante na cor de destaque, em baixo à direita: a acção de criar numa lista. Fica acima do leitor flutuante. `label` obrigatório.

### Bubble, DotArt, Glass, AppMark
- `Bubble`: balão de conversa (FDAIE e Conversas).
- `DotArt`: capa gerada em pontos a partir de um texto.
- `Glass`: material translúcido (só desfoca fora do alvo de desfocagem no Android; ver o comentário em `contexto.ts`).
- `AppMark`: ícone da app no traço do tema.

### Movimento: Stagger, HeroFade, CountUp, PressScale
Entrada em cascata (só os três primeiros esperam), troca suave de herói, número que conta, pressionável com escala e vibração para peças próprias.

### Motivos da marca: TresBarras, Mira, Enquadrar, BarraActiva (`packages/ui/marca.tsx`)

Motivos da marca FDE/AI, só nos temas da família FDAIE (`usaMarca(theme)`); nos outros temas desaparecem ou voltam ao traço do tema. Nenhum é tocável nem lido pelo TalkBack.

- `TresBarras altura`: as três barras inclinadas a 22 graus (///) na cor de destaque. Usadas pelo `SectionTitle`, no cabeçalho do ecrã inicial e na abertura.
- `Mira tamanho`: cruz fina, como as marcas de registo.
- `Enquadrar`: cantos em L à volta do conteúdo (cima à esquerda e baixo à direita, ou os quatro com `todos`).
- `BarraActiva on`: barra do item activo, recta e de 3 pt nos temas FDAIE; usada pelos `Tabs`.
- `espacoEtiqueta(theme, size)`: espaçamento largo das etiquetas em mono (0,2 da letra) nos temas FDAIE.

Não usar mais do que um motivo por zona do ecrã, e nunca como única pista de estado.

## Medidas (`tokens.ts`)

| Nome | Valores |
|---|---|
| `ESPACO` | xxs 2, xs 4, s 8, m 12, l 16, xl 24, xxl 32 |
| `MARGEM` | ecra 20, folha 24, topo 16 |
| `LETRA` | legenda 12, nota 13, apoio 14, corpo 16, destaque 17, titulo 20, grande 28, ecra 34 |
| `TOQUE` | 48 |
| `PRESSAO` | cartao 0,97, redondo 0,92, linha 0,985 |
| `DESLIGADO` | opacidade 0,4 |
| `elevacao(theme, n)` | 0 a 3: cartão a arrastar, flutuante, diálogo |
| `MEDIA` | texto, fundo, veu, papel, tinta, tintaSuave, linhaPapel, marcaPapel |

## Fazer e não fazer

| Fazer | Não fazer |
|---|---|
| `SwitchRow` para ligar e desligar | "Coisa: ligado" no título de uma Row |
| `alerta` antes de apagar, sair ou retirar | Apagar ao primeiro toque |
| `aviso('Apagada', { label: 'Desfazer', run })` depois de apagar sem perguntar | Avisos que ficam até a pessoa os fechar |
| `theme.accentInk` sobre a cor de destaque | `'#FFFFFF'` sobre a cor de destaque |
| `T size="apoio"`, `ESPACO.s` | `fontSize: 14` e `gap: 6` soltos |
| `Segmented` para duas a quatro vistas | Pares de chips para escolhas exclusivas binárias |
| `IconButton` com `label` | Pressable com uma seta desenhada e sem nome |
| `Sheet title="..."` | `T size={20} weight="700"` como título da folha |

## Lista de permitidos

`scripts/ui-auditoria-permitidos.json` guarda os ficheiros que ainda não passaram ao sistema (edição do ecrã inicial, galeria de disposições, fundos, ícones, temas e a zona de edição de `launcher/screens.tsx`). Os números só podem descer: depois de corrigir um ficheiro, corra `node scripts/ui-auditoria.mjs --actualizar`, que baixa os números e retira os ficheiros limpos. As pastas em `_emCurso` (personalização e teclado, a meio noutra frente) aparecem no relatório mas não falham; saem da lista quando esse trabalho fechar. O teste falha se um ficheiro passar do permitido ou se aparecer um `Alert.alert` novo fora da lista.
