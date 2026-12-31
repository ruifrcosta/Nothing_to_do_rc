# Ícones do FDAIE

Uma só família de ícones para o launcher, a gaveta, a barra de baixo, as pastas, os widgets, as definições e as apps do NOTHING. Os desenhos são próprios (nada de logótipos de marcas nem de ícones de terceiros) e seguem a identidade FDAIE (docs/os/IDENTIDADE-FDAIE.md, elemento Traço).

## Regras do desenho

| Regra | Valor |
| --- | --- |
| Grelha | 24 unidades, desenho dentro de 0,5 a 23,5 (arcos: o centro dentro da grelha) |
| Traço | Uma só espessura por ícone: 1,3 unidades a 24 pt, entre 1 e 2,2 pt no ecrã; pontas e cantos redondos |
| Cantos | Rectângulos com raio de 2 a 4 unidades, conforme o tamanho da peça |
| Destaque | No máximo um ponto (ou traço) na cor de destaque por ícone; os outros pontos levam a tinta do traço |
| Peças | Linha, círculo, arco por quartos, rectângulo de cantos redondos e ponto cheio |
| Movimento | Uma animação curta (até 280 ms) ao aparecer: pulsar, rodar, acenar, deslizar, cair, virar, desenhar ou equalizador. Com menos movimento, fica parado |
| Função, não marca | Os desenhos das apps instaladas descrevem a função (auscultador, balão, câmara), nunca o logótipo |

O código está em `packages/ui/hairline.tsx` (`HAIRLINE`, `HairIcon`, `hairlineFor`, `appGlyphFor`). Cada app do NOTHING tem o desenho com o seu id de módulo; nomes em português e ids antigos passam por `ALIAS` (por exemplo familia, saude, jejum, radio).

Ids históricos: a app Música tem o id `audio` e mostra uma nota musical; a app Rádio tem o id `music` e mostra um rádio. Até 31/12/2026 os dois desenhos estavam trocados.

## Desenhos novos (31/12/2026)

- Saúde (`health`): coração com a linha do pulso.
- Jejum (`fasting`): cronómetro com o ponteiro e o ponto de destaque ao centro.
- Família (`family`): dois adultos e uma criança, ponto de destaque por cima da criança. Pronto para a app Família.
- Telefone (`phone`): auscultador clássico, redesenhado.
- Conversas, balões, teclado e Mais: só um dos pontos na cor de destaque.

## Formas da placa

Definições, Ecrã inicial, Ícones das apps, Forma dos ícones (`launcher/home/iconSettings.tsx`). Vale para o ecrã inicial, a gaveta, a barra de baixo, as pastas (que ficam com o quadrado suave quando a escolha é Sem forma) e o anel de largada ao arrastar.

| Forma | Raio da placa | Desenho |
| --- | --- | --- |
| Círculo (origem) | 50% do lado | 56% do lado |
| Quadrado suave | 36% do lado (aproxima a superelipse) | 56% |
| Quadrado arredondado | 24% do lado | 56% |
| Sem forma | sem placa | 70% do lado (um quarto maior, para o mesmo peso visual) |

Lógica em `packages/ui/themedIcons.ts` (`ICON_SHAPES`, `iconPlate`, `useIconShape`); a escolha fica em `icons:prefs` com o estilo e o pacote de ícones, e entra no código de partilha dos ambientes.

## Apps instaladas

- Estilos: Monocromático (silhueta feita no telefone por `IconPacks.kt`, pintada com a cor do tema), Traço fino (desenhos do NOTHING para as apps mais comuns, as outras em monocromático) e Original.
- Pacotes de ícones no formato ADW e Nova instalados no telefone: o `IconPacks.kt` lê o `appfilter.xml` de cada pacote e usa o desenho do pacote para cada componente ou pacote. As apps que o pacote não tem seguem o estilo escolhido.
- Os pedidos ao Kotlin vão em lotes numa fila de fundo, com cache LRU em memória (700 ícones).

## Ícones das apps do NOTHING no telefone

Cada app do NOTHING tem um alias na gaveta do Android (`plugins/withModuleIcons.js`) com ícone adaptativo de três camadas, geradas a partir dos mesmos desenhos da gaveta:

- `assets/module-icons/<id>.png`: camada da frente (traço branco, ponto na cor de destaque), 432 px, com o desenho na zona segura central;
- `<id>-mono.png`: camada monocromática, para os ícones temáticos do Android 13 ou superior (o Android pinta-a com as cores do fundo);
- `<id>-legacy.png`: ícone quadrado de cantos redondos para Android 7, 192 px;
- fundo grafite `#111111`.

Para gerar de novo depois de mudar um desenho ou de juntar uma app (por exemplo a Família):

```
python3 scripts/icones-modulos.py
```

## Folha de contacto

```
python3 scripts/icones-modulos.py --folha /tmp/icons-shots
```

Grava `traco-escuro.png` e `traco-claro.png` (todos os desenhos de traço fino, com o nome) e `apps-formas.png` (cada app do NOTHING nas quatro formas e no ícone temático). Rever à vista depois de cada mudança.

## Verificação

`__tests__/icones.test.ts`: todas as apps do NOTHING têm desenho; todos ficam na grelha; no máximo um destaque por desenho; Música e Rádio com o desenho certo; desenhos pela função das apps instaladas comuns; ícones do telefone gerados para todas as apps visíveis com as três camadas e a camada monocromática no XML adaptativo; formas da placa; textos sem travessões.

## No telefone falta confirmar

- Formas da placa na grelha, na gaveta, na barra e nas pastas, com os três estilos.
- Ícones temáticos do Android 13 ou superior nas apps do NOTHING (Definições do Android, Fundo e estilo, Ícones temáticos).
- Um pacote de ícones ADW ou Nova instalado (por exemplo Arcticons).
