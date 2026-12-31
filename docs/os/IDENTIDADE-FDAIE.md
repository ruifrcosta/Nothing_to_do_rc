# Identidade FDAIE

Versão 1, 29/12/2026. Linguagem visual própria do launcher e das apps. Substitui a inspiração directa na Nothing: o NOTHING estudou a linguagem do Nothing OS 3 (monocromático, um vermelho, letra Ndot em matriz de pontos, Glyph, widgets em cartões) e guardou só os princípios. Nada de código, letras, fundos, ícones ou nomes da Nothing é usado.

O que se manteve como princípio: um ecrã calmo, uma só cor de destaque, tipografia a mandar. O que mudou: assinatura, letras, cor de destaque, cantos, ícones, fundos e movimento.

## Princípios

1. **A letra primeiro.** A hierarquia faz-se com tamanho e peso, não com caixas. Cartões só quando agrupam.
2. **Uma brasa.** Um destaque por ecrã, no máximo dois sítios: o agora e a acção principal.
3. **Silêncio por omissão.** O ecrã inicial mostra o essencial; o resto está a um gesto.
4. **Tudo se muda.** Letra, destaque, cantos, densidade, ícones, assinatura, pontos e movimento são escolhas da pessoa, com pré-visualização ao vivo e Desfazer.
5. **Legível sempre.** Texto a 4,5:1, destaque a 3:1, verificado em cada tema (testes em `__tests__/temas-catalogo.test.ts` e `__tests__/identidade.test.ts`).

## Elementos e nomes

| Elemento | Nome | Regra | Onde no código |
|---|---|---|---|
| Assinatura | **Cursor** | Traço vertical de cantos redondos na cor de destaque, com 78% da altura da letra e 9% de largura. Marca o agora, o foco e a selecção. Pisca duas vezes ao aparecer (só com movimento completo) e fica fixo. Nunca é decoração solta | `packages/ui/assinatura.tsx` (`Cursor`, `Marca`) |
| Cor | **Grafite e Brasa** | Neutros quentes (papel `#F3F2EE`, grafite `#0E0E0F`) e uma brasa `#F25C2A` (no claro `#D9481A`). O destaque escolhido pela pessoa é ajustado ao contraste | `packages/core/temas/catalogo.ts`, tema `fdaie` |
| Letra dos títulos | **Grotesca** | Space Grotesk Bold, espaçamento -0,4 | `tokens.ts`, `titulos: 'grotesca'` |
| Letra do texto | **Plex** | IBM Plex Sans Regular e Bold | `fonte: 'plex'` |
| Números grandes | **Numeral** | Família dos títulos em peso normal, espaçamento apertado; entre horas e minutos, o Cursor | `Numeral`, token `numeral` |
| Etiquetas | **Etiqueta** | JetBrains Mono 11 a 12, maiúsculas, espaçamento 1,2 a 1,4. Datas, secções e metadados | `Etiqueta`, token `label`, `etiquetas: 'mono'` |
| Matriz | **Pontos** | Doto (OFL) continua disponível como escolha (Títulos: Pontos). Não é a omissão | `titulos: 'pontos'` |
| Grelha | **Quadro** | Base de 4 pt, ritmo de 8; margens de 20 no telefone e 24 nas folhas; 4 colunas de widgets; alvos de toque de 44 ou mais | `tokens.ts` (`sp`, `touch`), `launcher/home/ecra/grelha.ts` |
| Cantos | **Cantos** | Escala s 10, m 16, l 28, xl 28 e pílula, multiplicada por Recto (0,25), Suave (0,6), Redondo (1) ou Amplo (1,2) | `RAIO_FACTOR` |
| Superfícies | **Lâmina** | Cartão com linha fina, Plano, Contorno ou Vidro. Na omissão, linha de 0,5 pt | `superficie`, `traco: 'fino'` |
| Ícones | **Traço** | Traço fino de pontas redondas na grelha de 24, um ponto de destaque no máximo. Alternativas: Cheios e Pontos. Placa em quatro formas (Círculo, Quadrado suave, Quadrado arredondado, Sem forma). Regras em docs/ICONES.md | `icones`, `packages/ui/hairline.tsx`, `packages/ui/themedIcons.ts` |
| Movimento | **Mola** | Três molas: rápida (resposta 0,35, sem ressalto) para interface, folha (0,32, amortecimento 0,86) e lançamento (0,38, 0,8). Sem animações decorativas em repetição. Reduzido: só transições curtas. Nenhum: tudo no lugar final | `packages/ui/motion.ts` (`SPRING`), `movimento` |
| Fundos | **Fundos FDAIE** | Gerados no telefone com as cores do tema: Cursor (assinatura), Gradiente com grão, Pontos, Linhas, Disco e Preto AMOLED | `packages/core/fundos/` |
| Fundos animados | **Fundos vivos** | Pontos vivos, Partículas, Cursor e Fluxo, nas cores do tema, a reagir ao toque. Movimento lento ou nenhum quando ninguém toca | `packages/core/fundos/animado.ts`, `modules/ponto/.../fundoanimado/` |

## Temas da família FDAIE

| Tema | Para quê |
|---|---|
| FDAIE | Omissão. Grafite e brasa, Plex e Grotesca, Cursor, etiquetas em mono |
| Lista | Modo Lista: só nomes em letra grande, sem cartões, cantos amplos e espaço generoso |
| Papel FDAIE | Claro, contornos finos e cobalto, para leitura |
| Carvão | Preto AMOLED com superfícies planas |

Os 42 temas anteriores continuam no catálogo, nas suas famílias (incluindo NOTHING e Matriz de pontos).

## Personalização

Tudo num só sítio, o Personalizar (docs/PERSONALIZAR.md): pré-visualização verdadeira do ecrã inicial e do bloqueio, e separadores Estilo, Cores, Letra, Fundo, Ícones, Widgets, Disposição, Teclado e Centro. Cada escolha vê-se logo; Aplicar escreve no telefone, com Desfazer.

- Estilos completos num toque e Afinar (cantos, superfícies, densidade, linhas, assinatura, movimento);
- cor de destaque do tema, do fundo, 16 cores, qualquer matiz ou código, sempre ajustada ao contraste;
- letra em quatro papéis (títulos, texto, mono, números), pares, tamanho, peso dos títulos, matriz de pontos e o lugar da letra própria do FDAIE.

O código de partilha de um estilo completo é `FD1-...`; os códigos de tema `NT1-...` continuam a ser aceites.

## Ecrã inicial

- Cabeçalho: Marca (Cursor) e FDAIE em etiqueta; tocar abre o FDAIE.
- Relógio: Numeral com o Cursor entre horas e minutos; data em etiqueta, com maiúscula só no início.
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

Fundos que reagem ao toque, no ecrã inicial e no bloqueio, com qualquer ecrã inicial (serviço de fundo animado do Android, `FundoAnimadoService`), e também dentro do ecrã inicial do NOTHING quando é ele a desenhar o fundo (vista nativa `FundoAnimadoView`). Escolhem-se em Definições, Fundo, Fundos animados, com pré-visualização viva onde se pode tocar.

| Cena | O que faz | Sem toque |
| --- | --- | --- |
| Pontos vivos | Grelha de pontos que se apaga para baixo; cada toque abre uma onda que empurra e acende os pontos na cor de destaque; o dedo acende os pontos por baixo dele | Parada (não gasta nada) |
| Partículas | Partículas finas com rasto curto; o dedo atrai-as com um pouco de rotação e acende as mais perto | Deriva lenta a 30 fotogramas, ou parada com a poupança de bateria |
| Cursor | A assinatura, grande, a respirar devagar com um brilho por trás; segue o dedo com uma mola e pisca duas vezes ao tocar; as ondas são anéis finos | Respira a 20 fotogramas, parada com a poupança |
| Fluxo | Três luzes da cor de destaque em curvas lentas, grelha discreta e grão de película; o dedo leva uma luz própria | 24 fotogramas, parada com a poupança |

Regras de gasto:

- desenha numa linha própria, ao ritmo do vsync, com limite escolhido (15, 30 ou 60 fotogramas por segundo; dentro do NOTHING, 30 no máximo);
- pára quando não está à vista e quando nada se mexe; com a poupança de bateria só anima enquanto há toque (15 no máximo);
- com as animações desligadas nas definições do Android, fica parado e o toque anima no máximo a 15;
- pincéis, gradientes e ladrilhos criados quando a cena ou o tamanho mudam, nunca por fotograma.

Cores: as do tema activo (fundo, segundo tom, tinta e destaque, as mesmas regras dos fundos parados). Com O fundo segue o tema, mudar de tema troca as cores da cena logo, sem pintar imagens. As cores da cena passam ao Android (Material You e Paleta da One UI). Aplicar ao telefone, com este fundo activo, muda as cores sem trocar de fundo.

Aplicar: Fundo do Android abre o ecrã do Android para definir o fundo animado (já escolhido); até a pessoa confirmar lá, o NOTHING desenha a cena no seu ecrã inicial. Só no NOTHING usa só a vista do ecrã inicial. Os toques no ecrã inicial do NOTHING chegam à cena sem tirar o gesto aos ícones, aos widgets nem à gaveta.

Verificação: `scripts/kotlin/check-fundo-animado.sh` (67 verificações da lógica pura na JVM e, com ANDROID_JAR, os tipos do motor, do serviço e da vista contra o Android) e `__tests__/fundo-animado.test.ts` (modelo, espelho das constantes, manifesto, apps autónomas, sem rede).

