# Identidade FDAIE

Versão 2, 31/12/2026. Linguagem visual do FDAIE OS, do launcher e das apps, alinhada com a marca FDE/AI (Forward Deployed AI Engineering) de Rui Costa: preto, osso e um vermelho, letra própria, grelha técnica e as três barras. A versão 1 (29/12/2026) tirou a inspiração directa do Nothing OS; esta junta-lhe a marca. Nada de código, letras, fundos, ícones ou nomes da Nothing é usado, e as fotografias de estátuas das peças da marca não entram no repositório nem na app: só os motivos gráficos.

Lema da marca: THINK. ENGINEER. EXECUTE.

## Princípios

1. **A letra primeiro.** A hierarquia faz-se com tamanho e peso da letra FDAIE, não com caixas. Cartões só quando agrupam.
2. **Um vermelho.** Um destaque por ecrã, no máximo dois sítios: o agora e a acção principal.
3. **Precisão técnica.** Linhas finas, miras, cantos de enquadramento e etiquetas em mono, como num desenho de engenharia. Com conta: decoração nunca é a única pista de estado.
4. **Tudo se muda.** Letra, destaque, cantos, densidade, ícones, assinatura, pontos e movimento são escolhas da pessoa, com pré-visualização ao vivo e Desfazer.
5. **Legível sempre.** Texto a 4,5:1, destaque a 3:1, verificado em cada tema (`__tests__/temas-catalogo.test.ts` e `__tests__/identidade.test.ts`).

## Cores

| Papel | Claro | Escuro |
|---|---|---|
| Fundo | osso `#F2EFEA` | preto `#0A0A0A` |
| Cartão | `#FAF8F4` | `#141414` |
| Tinta | preto `#0A0A0A` | osso `#F2EFEA` |
| Destaque | vermelho `#E10600` (4,3:1 sobre o fundo) | vermelho `#E10600` (4,0:1 sobre o fundo) |
| Sobre o destaque | branco (5,0:1) | branco (5,0:1) |

O vermelho foi tirado das peças da marca (entre `#D0181C` e `#F80018`). O destaque escolhido pela pessoa continua a ser ajustado ao contraste.

## Letra FDAIE

Família própria, derivada de letras SIL OFL 1.1 sem Reserved Font Name (Archivo e JetBrains Mono), com outro nome, barra redesenhada e espaçamento afinado. Ficheiros em `assets/fonts/Propria-*.ttf`, licença em `LICENCA-Propria.txt`, alterações em `FONTLOG-Propria.txt`. Construída por `scripts/letra-fdaie/construir.py` (fontTools); registada por `node scripts/letra-propria.mjs`.

| Ficheiro | Estilo | Papel | Token |
|---|---|---|---|
| `Propria-Display` | FDAIE Display Black (largo, pesado) | títulos, relógio e números grandes, palavra FDAIE | `dot`, `display`, `numeral` |
| `Propria-Italic` | FDAIE Display Black Condensed Italic | palavras de destaque, como as colecções da marca (SPORT, CODE) | `displayItalic` |
| `Propria-Regular` | FDAIE Text Regular | texto | `font` |
| `Propria-Medium` | FDAIE Text Medium | botões e linhas (peso 500) | `fontMedium` |
| `Propria-Bold` | FDAIE Text Bold | texto a negrito, títulos leves | `fontBold` |
| `Propria-Mono` | FDAIE Mono Regular | etiquetas, datas, metadados, em maiúsculas e espaçamento largo | `label`, `mono` |

A barra (/) de todos os estilos de texto e Display é o traço da marca FDE/AI: paralelogramo de cortes horizontais, da linha de base à altura das maiúsculas, a 22 graus. O Android recebe os ficheiros em `assets/fonts` pelo plugin `expo-font` (app.json), para o centro nativo usar o Display nos títulos.

## Elementos e nomes

| Elemento | Nome | Regra | Onde no código |
|---|---|---|---|
| Assinatura | **Cursor** | Traço vertical na cor de destaque, 78% da altura da letra. Marca o agora, o foco e a selecção; entre horas e minutos no relógio | `packages/ui/assinatura.tsx` (`Cursor`, `Marca`) |
| Três barras | **///** | Três barras inclinadas a 22 graus na cor de destaque. Depois da palavra FDAIE no ecrã inicial, nos títulos de secção, na abertura e nos fundos | `packages/ui/marca.tsx` (`TresBarras`) |
| Mira | **+** | Cruz fina, como as marcas de registo. Na abertura e nos fundos gerados | `Mira` |
| Cantos | **Enquadrar** | Cantos em L, de cima à esquerda e de baixo à direita na cor de destaque, à volta do relógio do ecrã inicial e da abertura | `Enquadrar` |
| Item activo | **Barra activa** | Barra recta de 3 pt na cor de destaque debaixo do separador activo | `BarraActiva`, `Tabs` |
| Etiquetas | **Etiqueta** | FDAIE Mono 11 a 12, maiúsculas, espaçamento de 0,2 da letra | `Etiqueta`, `SectionTitle` |
| Grelha | **Quadro** | Base de 4 pt, ritmo de 8; margens de 20 no telefone e 24 nas folhas; alvos de toque de 44 ou mais | `tokens.ts` (`sp`, `touch`) |
| Cantos dos cartões | **Suave** | Escala s 6, m 10, l 17 no tema FDAIE (factor 0,6); Recto no Carvão | `RAIO_FACTOR` |
| Superfícies | **Lâmina** | Cartão com linha fina de 0,5 pt | `superficie`, `traco: 'fino'` |
| Ícones | **Traço** | Traço fino de pontas redondas, um ponto de destaque no máximo (docs/ICONES.md) | `packages/ui/hairline.tsx` |
| Movimento | **Mola** | Três molas (interface, folha, lançamento). Reduzido: só transições curtas. Nenhum: tudo no lugar final | `packages/ui/motion.ts` |
| Fundos | **Fundos FDAIE** | Grelha, Faixa, Desenho e Barras (marca), Cursor, Gradiente, Pontos, Linhas, Disco e Preto | `packages/core/fundos/` |

Os motivos (três barras, mira, cantos, barra activa recta, etiquetas largas) aparecem só nos temas da família FDAIE (`usaMarca`). Nos outros 42 temas, cada peça volta ao traço simples do tema.

## Fundos da marca

Gerados no telefone com as cores do tema, deterministas (a mesma semente dá o mesmo desenho), pintados por SVG na web e pelo `Canvas` do Android (`Fundos.kt`: linhas, arcos contínuos ou tracejados, polígonos e matrizes de pontos).

| Fundo | Desenho |
|---|---|
| Grelha | Grelha técnica fina, miras nas intersecções, um círculo vermelho com anel tracejado e uma mira vermelha, matriz de pontos |
| Faixa | Grelha fina, faixa horizontal vermelha até à beira, cantos de enquadramento vermelhos e três barras |
| Desenho | Arcos concêntricos, linhas de construção, matriz de pontos, miras de cota e um ponto vermelho no cruzamento (no claro, desenho técnico sobre osso) |
| Barras | O padrão /// em fila, mais apagado para baixo, com um só grupo vermelho |

Testes em `__tests__/fundos.test.ts` (secção Fundos da marca FDE/AI). Os fundos animados seguem as cores do tema; não há cena animada própria da marca nesta versão.

## Temas da família FDAIE

| Tema | Para quê |
|---|---|
| FDAIE | Omissão. Osso e preto, vermelho FDE/AI, letra FDAIE, cantos suaves, motivos da marca |
| Lista | Modo Lista: só nomes em letra FDAIE grande, sem cartões, cantos amplos |
| Papel FDAIE | Claro, contornos finos e cobalto, com o par Clássica (Space Grotesk e IBM Plex) |
| Carvão | Preto AMOLED, superfícies planas, cantos rectos e o vermelho FDE/AI |

Os 42 temas anteriores continuam no catálogo, nas suas famílias (incluindo NOTHING e Matriz de pontos).

## Personalização

Tudo num só sítio, o Personalizar (docs/PERSONALIZAR.md): pré-visualização verdadeira do ecrã inicial e do bloqueio, e separadores Estilo, Cores, Letra, Fundo, Ícones, Widgets, Disposição, Teclado e Centro. Cada escolha vê-se logo; Aplicar escreve no telefone, com Desfazer.

- Estilos completos num toque e Afinar (cantos, superfícies, densidade, linhas, assinatura, movimento);
- cor de destaque do tema, do fundo, 16 cores, qualquer matiz ou código, sempre ajustada ao contraste;
- letra em quatro papéis (títulos, texto, mono, números), pares (FDAIE primeiro, Clássica com o par de 2026), tamanho, peso dos títulos e matriz de pontos.

O código de partilha de um estilo completo é `FD1-...`; os códigos de tema `NT1-...` continuam a ser aceites.

## Ecrã inicial

- Cabeçalho: Marca (Cursor), FDAIE em etiqueta e as três barras; tocar abre o FDAIE.
- Relógio: Numeral no Display FDAIE com o Cursor entre horas e minutos, entre cantos de enquadramento; data em etiqueta mono.
- Abertura: FDAIE no Display, as três barras, THINK. ENGINEER. EXECUTE. em mono, cantos e miras (`packages/ui/intro.tsx`).
- Barra de apps: o botão Todas as apps mostra três linhas de texto com o Cursor no fim.
- Disposição Lista (secção seguinte) e as 14 disposições anteriores.

## Modo Lista

Inspirado na ideia de um launcher em lista vertical (como o Niagara Launcher), sem copiar código, activos nem nome:

- favoritas numa lista vertical em letra grande, ícones pequenos opcionais;
- índice alfabético na beira do ecrã, com efeito de onda (as letras perto do dedo crescem) e vibração a cada letra nova;
- pontos de notificação na linha e a última notificação por baixo do nome;
- relógio e data limpos no topo e um widget opcional;
- deslizar uma linha para a direita abre os atalhos da app, para a esquerda tira-a das favoritas, com Desfazer;
- funciona com qualquer tema e escolhe-se num toque na galeria (grupo Lista), com Desfazer.

Lógica pura em `launcher/home/ecra/lista.ts` (letras, índice, onda, favoritas), testada em `__tests__/lista.test.ts`.

## Fundos animados

Fundos que reagem ao toque, no ecrã inicial e no bloqueio, com qualquer ecrã inicial (serviço de fundo animado do Android, `FundoAnimadoService`), e também dentro do ecrã inicial do FDAIE OS quando é ele a desenhar o fundo (vista nativa `FundoAnimadoView`). Escolhem-se em Definições, Fundo, Fundos animados, com pré-visualização viva onde se pode tocar.

| Cena | O que faz | Sem toque |
| --- | --- | --- |
| Pontos vivos | Grelha de pontos que se apaga para baixo; cada toque abre uma onda que empurra e acende os pontos na cor de destaque; o dedo acende os pontos por baixo dele | Parada (não gasta nada) |
| Partículas | Partículas finas com rasto curto; o dedo atrai-as com um pouco de rotação e acende as mais perto | Deriva lenta a 30 fotogramas, ou parada com a poupança de bateria |
| Cursor | A assinatura, grande, a respirar devagar com um brilho por trás; segue o dedo com uma mola e pisca duas vezes ao tocar; as ondas são anéis finos | Respira a 20 fotogramas, parada com a poupança |
| Fluxo | Três luzes da cor de destaque em curvas lentas, grelha discreta e grão de película; o dedo leva uma luz própria | 24 fotogramas, parada com a poupança |

Regras de gasto:

- desenha numa linha própria, ao ritmo do vsync, com limite escolhido (15, 30 ou 60 fotogramas por segundo; dentro do FDAIE OS, 30 no máximo);
- pára quando não está à vista e quando nada se mexe; com a poupança de bateria só anima enquanto há toque (15 no máximo);
- com as animações desligadas nas definições do Android, fica parado e o toque anima no máximo a 15;
- pincéis, gradientes e ladrilhos criados quando a cena ou o tamanho mudam, nunca por fotograma.

Cores: as do tema activo (fundo, segundo tom, tinta e destaque, as mesmas regras dos fundos parados). Com O fundo segue o tema, mudar de tema troca as cores da cena logo, sem pintar imagens. As cores da cena passam ao Android (Material You e Paleta da One UI). Aplicar ao telefone, com este fundo activo, muda as cores sem trocar de fundo.

Aplicar: Fundo do Android abre o ecrã do Android para definir o fundo animado (já escolhido); até a pessoa confirmar lá, o FDAIE OS desenha a cena no seu ecrã inicial. Só no FDAIE OS usa só a vista do ecrã inicial. Os toques no ecrã inicial do FDAIE OS chegam à cena sem tirar o gesto aos ícones, aos widgets nem à gaveta.

Verificação: `scripts/kotlin/check-fundo-animado.sh` (67 verificações da lógica pura na JVM e, com ANDROID_JAR, os tipos do motor, do serviço e da vista contra o Android) e `__tests__/fundo-animado.test.ts` (modelo, espelho das constantes, manifesto, apps autónomas, sem rede).

