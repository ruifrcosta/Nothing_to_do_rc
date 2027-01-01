# Personalizar

Versão 1, 31/12/2026. Uma só experiência para o aspecto do FDAIE, no lugar dos ecrãs espalhados (Temas, editor de temas, Fundos, Bloqueio, Teclado e Ponto na app Temas; Aparência, Fundo e widgets e Ícones nas Definições; galeria do ecrã inicial com Predefinições, Disposição e Grelha e posições; escolha do estilo ao tocar sem largar no relógio).

## 1. Auditoria do que havia

Capturas da exportação web (412 x 915, densidade 2,625) em `/tmp/perso-shots`, fora do repositório: `antes-*.png` e os pares `m-antes.png` e `m-antes2.png`.

### Entradas que mudavam o aspecto

| Entrada | Onde levava | Ficheiro |
| --- | --- | --- |
| Gaveta, Temas | Temas com cinco separadores: Estilos, Fundos, Bloqueio, Teclado, Ponto | launcher/apps/ponto/index.tsx |
| Temas, Estilos, tocar num tema | Folha com o tema ao vivo e dois botões de aplicar | packages/services/temas/ui.tsx |
| Temas, Criar um tema | Folha do editor (letra, cantos, ícones, cor, código NT1) | packages/services/temas/ui.tsx |
| Temas, Fundos | 22 fundos em imagem com widgets e bloqueio, aplicados de uma vez | launcher/themes.ts |
| Definições, Aparência | Ambientes, tema (abre Temas), modo, 16 cores, cores do Android, Tema Ponto | launcher/screens.tsx |
| Definições, Fundo e widgets | Fundos gerados, fundos animados, imagem da galeria, cores e contraste dos widgets | launcher/home/fundosUi.tsx, personalise.tsx |
| Definições, Ecrã inicial | Estilo, posições, grelha, ícones, forma, pacotes, gaveta, apps escondidas | launcher/screens.tsx, home/iconSettings.tsx |
| Definições, Bloqueio e fundos | Bloqueio dinâmico e fundo animado do Android | launcher/screens.tsx |
| Definições, Teclado | Definições do teclado com os temas do teclado | launcher/apps/ponto/keyboardSettings.tsx |
| Toque sem largar no início, barra de edição | Fundos e estilo (Definições), Temas, Widgets, Definições, mais Grelha e posições, Disposição, Predefinições | launcher/screens.tsx, home/ecra/galeria.tsx |
| Toque sem largar no relógio | Folha com as 15 disposições em lista de texto | launcher/screens.tsx |

### Problemas

| Tipo | O que se via |
| --- | --- |
| Duplicados | Cor de destaque em três sítios (Aparência, editor, Temas). Disposição em quatro (Ecrã inicial, galeria, folha do relógio, predefinições). Posições e grelha em dois. Fundos gerados em Definições e fundos em imagem na app Temas, com regras diferentes. Ícones no tamanho em Grelha e espaçamento e na galeria, com listas de tamanhos diferentes |
| Becos sem saída | Bloqueio, Teclado e Ponto mostravam "Só no Android" com três pontos que pareciam um indicador a carregar. A galeria "Aplicar" mudava logo o telefone sem forma de comparar. O editor de temas abria numa folha por cima de outra folha |
| Nomes confusos | "Temas" e "Estilos" para a mesma coisa; "Fundos e estilo" abria as Definições; "Predefinições" e "Ambientes" quase iguais; "Tema Ponto" sem dizer que é para outro ecrã inicial |
| Pré-visualizações fracas | Miniaturas esquemáticas diferentes em cada ecrã (MiniHome, Schematic, PhoneMock, TemaMiniatura); nenhuma mostrava o ecrã inicial verdadeiro com os widgets, a letra e o fundo escolhidos juntos. O bloqueio só se via em PNG desenhado no telefone |
| Lento | Temas abria em 2255 ms com o processador abrandado seis vezes antes da correcção de 31/12; cada miniatura de tema desenhava a paleta inteira |
| Aplicar | Cada escolha escrevia logo no telefone e voltava a desenhar a app inteira; sem Desfazer comum (cada ecrã tinha o seu, ou nenhum) |
| Fundo sobreposto | Já corrigido na revisão de 31/12 (docs/UX-REVISAO.md); a nova experiência só aplica o fundo em Aplicar, depois da troca de tema, por isso não há dois fundos durante a escolha |

## 2. A experiência nova

### Entradas

- Toque sem largar no ecrã inicial: barra de edição com Personalizar, Fundo, Widgets e Definições (Desfazer, Refazer, Nova página e Concluído continuam para mexer nos widgets no sítio).
- Toque sem largar no relógio: abre o Personalizar em Disposição.
- Definições: primeira linha, Personalizar (com miniatura do tema actual). As secções antigas Aparência e Fundo e widgets, e qualquer ligação para elas, abrem o Personalizar no separador certo.
- Barra FDAIE: "personalizar" encontra a app Personalizar e a secção das Definições.
- Gaveta: a app Temas passou a chamar-se Personalizar. O id do módulo continua `ponto`, para as ligações antigas (`go('ponto')`, `go('ponto', 'teclado')`, `go('ponto', 'centro')`) continuarem a funcionar; `go('ponto', 'index', { sep, lado })` abre num separador. Os parâmetros antigos (`tab: 'classico'`, `section: 'fundo'`) são traduzidos por `sepDe`.

### Ecrã

- Em cima: Fechar, título com o que muda ("Muda cor de destaque e letra"), Desfazer, Refazer, Mais e Aplicar.
- Início e Bloqueio: selector e deslizar na horizontal entre as duas pré-visualizações.
- Pré-visualização: o ecrã inicial e o bloqueio desenhados ao tamanho real do telefone com as peças verdadeiras (relógio Numeral, widgets com dados, ícones de traço, barra FDAIE, barra de apps, fundo gerado, animado ou fotografia) no tema do rascunho, encolhidos com uma transformação. Tocar no relógio abre Letra, nos widgets abre Widgets, nos ícones abre Ícones, no fundo do bloqueio abre Fundo. No separador Widgets os widgets arrastam-se na pré-visualização para mudar de lugar (mola ao chegar ao lugar novo) e tocar escolhe um para mudar o tamanho ou tirar.
- Em baixo: folha com duas paragens (baixa, com a pré-visualização inteira à vista, e alta), arrastada pela pega com mola, e os separadores:

| Separador | O que tem |
| --- | --- |
| Estilo | Estilos completos num toque, por grupos (Mínimo, Lista, Mosaico, Widgets, Tipográfico): tema, disposição, posições e widgets. Os meus estilos (guardados). Afinar: cantos, superfícies, densidade, linhas, assinatura, movimento, por cima do tema |
| Cores | Modo (automático, claro, escuro), paleta (temas por família), cor de destaque (do tema, do fundo, 16 cores, qualquer matiz, tons, código) e verificação de contraste |
| Letra | Pares de letras com amostra (títulos, texto, números), com a letra FDAIE primeiro, tamanho do texto, peso dos títulos e matriz de pontos |
| Fundo | Cor do tema, gerado (dez desenhos, os quatro primeiros da marca FDE/AI, densidade, grão, outra variação), animado (quatro cenas, densidade, velocidade, fotogramas, toque), fotografia (galeria ou imagens dos temas, escurecer, desfocar), do Android; onde (início, bloqueio, os dois), ligação entre tema e fundo, só no FDAIE |
| Ícones | Forma, tamanho, nomes e tamanho dos nomes, estilo das apps instaladas, pacote de ícones, gerar de novo |
| Widgets | Páginas (nova, apagar), widget escolhido (tamanho, tirar), juntar widgets por família ou pesquisa |
| Disposição | No Início: disposições por grupo, grelha, densidade, posições do relógio, da barra FDAIE e da barra de apps, apps e fundo da barra, margem, cantos, transparência, desfocagem, e Organizar a gaveta (Categorias, Lista A a Z ou Grelha, Sugestões, Adicionadas recentemente, Gerir categorias; muda logo, sem Aplicar; docs/GAVETA.md). No Bloqueio: os oito estilos do bloqueio |
| Teclado | Pré-visualização do teclado com as cores que vai ter; seguem o FDAIE, do Android ou um tema do teclado; ligação às definições do teclado |
| Centro | Pré-visualização do centro com o tema do rascunho; ligação às definições do centro |

- Mais: Guardar como estilo (aplica e guarda como ambiente), partilhar o código FD1, colar um código (FD1 ou NT1), repor o estilo de origem, Tema Ponto para outro ecrã inicial (só no Android).

### Rascunho, Desfazer e Aplicar

Lógica pura em `packages/core/personalizar/`, com testes em `__tests__/personalizar.test.ts`:

- `rascunho.ts`: o rascunho (tema, cor, modo, ajustes, letra, ecrã inicial, widgets, ícones, fundo, bloqueio, teclado), `normalizarRascunho`, `diferencas`, `planoAplicar` (ordem: tema, ajustes, letra, cor, modo, ecrã inicial, widgets, ícones, bloqueio, teclado, fundo) e `executarPlano` (corre os passos; se um falhar, repõe esse e os anteriores pela ordem inversa).
- `historico.ts`: Desfazer e Refazer, com mudanças seguidas da mesma chave juntas (por exemplo, a escala da letra).
- `conjuntos.ts`: um estilo completo por cima do rascunho, a partir das predefinições de `launcher/home/ecra/disposicoes.ts`.
- `codigo.ts`: código FD1 do estilo completo. Nunca leva fotografias, notas nem dados das opções dos widgets (só listas de tipos das pilhas). Lê os códigos NT1 antigos. Um tema próprio viaja dentro do código.
- `contraste.ts`: verificação do texto e do destaque e cores do fundo ajustadas a 3 para 1.

Na app: `launcher/personalizar/estado.ts` lê a configuração actual para um rascunho, guarda o histórico e aplica com `executarPlano`; depois de Aplicar aparece um aviso com Desfazer, que repõe o estado anterior pelo mesmo plano. Fechar com mudanças pergunta se quer aplicar.

### Movimento

Separadores com o traço de destaque a deslizar (180 ms, saída suave), conteúdo de cada separador a entrar com um esbatimento de 180 ms, folha e interruptores com mola, widgets com mola ao mudar de lugar, aviso a entrar em 220 ms. Com movimento reduzido tudo fica no lugar final. Vibração curta em cada escolha, em cada paragem da folha e ao mudar entre Início e Bloqueio. A troca de tema depois de Aplicar usa a película `ThemeFade` de App.tsx e o fundo só muda no último passo: não há dois fundos sobrepostos.

### Desempenho

A pré-visualização desenha-se no primeiro fotograma; a folha monta no fotograma seguinte e só o separador aberto existe. As miniaturas de temas e a lista de widgets aparecem aos blocos (`useProgressive`), as miniaturas e os ícones são memorizados, a pré-visualização só volta a desenhar quando o rascunho muda. Na exportação web: 415 ms entre o toque na gaveta e a pré-visualização à vista, sem abrandar o processador; com o processador abrandado seis vezes, ver o valor no relatório da revisão.

## 3. Sistema de letra

Um só sítio resolve os quatro papéis da letra: `packages/core/temas/letra.ts` (pares, tamanho, peso, pontos) e `tokens.ts` (`dot` e `display` para títulos, `font` e `fontBold` para o texto, `label` e `mono` para etiquetas, `numeral` para números, `fontScale` e `displayWeight`). O ThemeProvider (`packages/core/theme.tsx`) guarda a escolha em `tema:letra` e os ajustes ao tema em `tema:ajustes`, aplica-os ao tema activo (`comLetra`, `comAjustes`) e partilha-os com as apps nas tarefas próprias. O teclado (`coresTeclado`, letra de pontos quando os títulos são de pontos), o centro (`temaParaCentro`, campo `fonte`) e o fundo animado recebem o tema já com a letra.

Para usar o tamanho escolhido nos textos, os componentes de texto (`T` e `Dot` em packages/ui) multiplicam o tamanho por `theme.fontScale`. Esta ligação fica para a biblioteca de componentes.

### Letra própria (letra FDAIE)

A letra FDAIE está incluída e é a letra do tema de origem (docs/os/IDENTIDADE-FDAIE.md, secção Letra FDAIE). O lugar da letra própria aceita seis ficheiros em `assets/fonts` (TTF de preferência; o centro nativo lê TTF e OTF):

| Ficheiro | Papel | Obrigatório |
|---|---|---|
| `Propria-Regular.ttf` | texto | sim (ou o Display) |
| `Propria-Medium.ttf` | texto médio (peso 500): botões, linhas | não |
| `Propria-Bold.ttf` | texto a negrito, títulos leves | não |
| `Propria-Display.ttf` | títulos, relógio e números grandes | não |
| `Propria-Italic.ttf` | palavras de destaque em itálico estreito (`displayItalic`) | não |
| `Propria-Mono.ttf` | etiquetas, datas e metadados | não |

Com a licença em `assets/fonts/LICENCA-Propria.txt`.

Para reconstruir a letra FDAIE (fontTools num venv em /tmp):

```sh
python3 -m venv /tmp/fvenv && /tmp/fvenv/bin/pip install fonttools
/tmp/fvenv/bin/python scripts/letra-fdaie/construir.py   # descarrega Archivo e JetBrains Mono de google/fonts
node scripts/letra-propria.mjs
```

O guião `construir.py` pára se a licença de uma base declarar um Reserved Font Name, escreve os seis ficheiros com datas fixas (a mesma construção dá os mesmos bytes), a licença e o FONTLOG. Para trocar por outra tipografia, ponha os ficheiros com os mesmos nomes e corra `node scripts/letra-propria.mjs`: o guião lê o nome da família dentro do ficheiro e escreve `packages/core/temas/letraPropria.ts` e `letraPropriaFicheiros.ts`; App.tsx regista os ficheiros com os nomes `Propria-*`, e o plugin `expo-font` em app.json põe-nos em `assets/fonts` do Android para o código nativo. Sem ficheiros, o par desaparece e qualquer escolha antiga cai na letra do tema.

Em Personalizar, Letra, o par da letra própria aparece primeiro com o nome da família (FDAIE). O par de 2026 (Space Grotesk e IBM Plex) chama-se agora Clássica e mantém o id `fdaie`, para as escolhas já guardadas.

`node scripts/letra-propria.mjs --verificar` confirma que os ficheiros gerados batem certo com `assets/fonts` (o teste corre-o). No centro nativo, a escolha `propria` usa `Propria-Regular` e `Propria-Bold` no texto e `Propria-Display` nos títulos (`CentroVistas.kt`). O teclado nativo continua a usar a letra do sistema nas teclas e a de pontos na barra, com qualquer escolha.

## 4. O que saiu

| Saiu | Ficou no lugar |
| --- | --- |
| App Temas com Estilos, Fundos, Bloqueio, Teclado | Personalizar (id `ponto`); Tema Ponto ficou como `ponto/classico`, só para outro ecrã inicial |
| Definições, Aparência; Definições, Fundo e widgets | Personalizar; ambientes pela hora, widgets sobre a imagem e cores do Android em Definições, Ambientes e cores do Android |
| Definições, Ecrã inicial: estilo, posições, grelha e espaçamento, ícones | Personalizar, Disposição e Ícones (o Ecrã inicial ficou com o ecrã do Android, a barra FDAIE, a gaveta e as apps escondidas) |
| Galeria do ecrã inicial (Predefinições, Disposição, Grelha e posições) | Personalizar, Estilo e Disposição |
| Folha do estilo ao tocar sem largar no relógio | Personalizar, Disposição |
| `launcher/home/iconSettings.tsx`, `FundosGerados`, `FundosAnimados`, `GridSection`, `WallImageSection`, `HomeGallery`, `applyStyleFull`, `undoReadyTheme`, `currentReadyTheme` | Separadores do Personalizar |

A galeria e o editor de temas em `packages/services/temas/ui.tsx` continuam nas Definições das apps autónomas, que não levam o launcher.

## 5. Precisa do telefone

- Aplicar com fundo gerado, animado e fotografia no Android: confirmar que o fundo muda no fim, sem dois fundos à vista, e que o aviso aparece quando o Android recusa.
- Arrastar widgets na pré-visualização com o dedo e a folha com mola a 60 fotogramas num telefone médio.
- Fundo animado na pré-visualização a reagir ao toque (vista nativa `FundoAnimadoView`).
- Escolher fotografia da galeria (o rascunho guarda o endereço e só aplica em Aplicar).
- Bloqueio desenhado pelo Android com o estilo escolhido, teclado com as cores do rascunho e centro com a letra FDAIE (ficheiros postos em assets/fonts pelo expo-font).
- Tempo de abertura medido no telefone (objectivo: menos de 300 ms até à pré-visualização).
