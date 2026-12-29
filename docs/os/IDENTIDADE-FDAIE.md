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
| Ícones | **Traço** | Traço fino de pontas redondas, um ponto de destaque no máximo. Alternativas: Cheios e Pontos | `icones`, `packages/ui/hairline.tsx` |
| Movimento | **Mola** | Três molas: rápida (resposta 0,35, sem ressalto) para interface, folha (0,32, amortecimento 0,86) e lançamento (0,38, 0,8). Sem animações decorativas em repetição. Reduzido: só transições curtas. Nenhum: tudo no lugar final | `packages/ui/motion.ts` (`SPRING`), `movimento` |
| Fundos | **Fundos FDAIE** | Gerados no telefone com as cores do tema: Cursor (assinatura), Gradiente com grão, Pontos, Linhas, Disco e Preto AMOLED | `packages/core/fundos/` |

## Temas da família FDAIE

| Tema | Para quê |
|---|---|
| FDAIE | Omissão. Grafite e brasa, Plex e Grotesca, Cursor, etiquetas em mono |
| Lista | Modo Lista: só nomes em letra grande, sem cartões, cantos amplos e espaço generoso |
| Papel FDAIE | Claro, contornos finos e cobalto, para leitura |
| Carvão | Preto AMOLED com superfícies planas |

Os 42 temas anteriores continuam no catálogo, nas suas famílias (incluindo NOTHING e Matriz de pontos).

## Personalização

Tudo em Temas, Editor de temas, com a pré-visualização fixa no topo (relógio, assinatura, etiquetas, cartão, ícones) e a grande por baixo:

- letra do texto, letra dos títulos (Pontos liga a matriz de pontos), cantos, traço, densidade;
- ícones, superfícies, movimento, modo claro ou escuro;
- assinatura (Cursor, Ponto ou Nenhuma) e etiquetas (Mono ou Como o texto);
- cor de destaque: 16 cores, qualquer matiz ou código, sempre ajustada ao contraste.

O código de partilha (`NT1-...`) passou a levar dez escolhas; os códigos antigos de oito continuam a ser aceites.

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
