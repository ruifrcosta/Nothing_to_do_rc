# Movimento no FDAIE OS

Regras de animação do launcher e das apps, seguidas desde a revisão de 1 de janeiro de 2027. Baseiam-se nos princípios de desenho de interfaces de Emil Kowalski e nas regras da Apple para molas. Código: `packages/ui/motion.ts` (curvas, durações, molas, qualidade), `packages/ui/origem.ts` (geometria de abrir a partir do toque), `packages/ui/componentes/Expansao.tsx`, `Folha.tsx` e `Dialogo.tsx`.

## Primeiro: deve animar?

| Acção | Frequência | Animação |
| --- | --- | --- |
| Escrever, trocar de separador, mudar um interruptor, ordenar uma lista | Muitas vezes por minuto | Nenhuma, ou só a resposta ao toque |
| Trocar de tema, de cor ou de letra | Rara, mas sem origem nem destino no ecrã | Nenhuma: troca num só fotograma |
| Abrir a gaveta, abrir uma app | Dezenas de vezes por dia | Curta e interrompível, a seguir o dedo quando há gesto |
| Abrir uma pasta, uma categoria, uma folha, um diálogo | Algumas vezes por dia | A partir de onde veio, e de volta para lá |
| Primeira abertura, conquista, fim de um treino | Rara | Pode ter mais presença, sem passar de 500 ms |

Cada animação tem de responder a uma destas perguntas: de onde veio e para onde vai (continuidade espacial), o que mudou de estado, o toque foi recebido, ou evitar um salto brusco. Se não responde a nenhuma, não anima.

## Durações

| Peça | Duração | Símbolo |
| --- | --- | --- |
| Resposta ao toque (escala) | 100 a 160 ms | `DUR.press` (160) |
| Pequenas trocas, esbater o fundo | 180 ms | `DUR.small` |
| Entradas no ecrã | 220 ms | `DUR.enter` |
| Saídas (folha, pasta, categoria) | 200 ms | `DUR.exit` |
| Diálogo a sair | 150 ms | |
| Folhas a entrar | mola de 0,32 s sem ressalto | `SPRING.sheet` |
| Pastas e categorias a abrir | mola de 0,35 s sem ressalto | `SPRING.ui` |

A interface fica abaixo de 300 ms sempre que possível. As molas medem-se pela resposta (o tempo até chegar perto do fim), não por uma duração fixa.

## Curvas

- Entrar e sair: saída suave forte, `EASE_OUT` (0,23, 1, 0,32, 1).
- Mover no ecrã de um lugar para outro: `EASE_IN_OUT`.
- Nunca `ease-in` numa interface: começa devagar e parece atrasada.
- Gestos: mola, com a velocidade do dedo no fim do gesto, e sempre interrompível (um toque a meio pára e inverte a partir de onde está).

## Regras das peças

- **Nada nasce de escala 0.** As entradas começam perto do tamanho final (0,96) com opacidade, ou no tamanho real do que se tocou.
- **Pastas e categorias** crescem a partir do ícone ou do mosaico tocado e fecham de volta para lá (`Expansao`, `transformDaOrigem`). O conteúdo só aparece depois de o painel passar o tamanho do ícone (`OPACIDADE_CONTEUDO`), para parecer que o ícone se abre. Sem origem (aberta pelo assistente), crescem de 0,96 no centro.
- **Folhas** sobem a partir da sua própria altura medida (uma folha alta não aparece já a meio), seguem o dedo para baixo, resistem para cima (`rubberband`) e fecham com um gesto rápido ou depois de um quarto da altura (`deveFechar`). O fecho depois de um gesto continua à velocidade do dedo.
- **Diálogos** aparecem do centro (0,96 para 1) em 180 ms e saem da mesma forma em 150 ms. A acção escolhida corre logo, sem esperar pela animação.
- **Gaveta** segue o dedo, com resistência nas pontas, e abre ou fecha pela velocidade do gesto.
- **Botões, linhas e ícones** encolhem ao toque (0,97 nos cartões e botões, 0,92 nos redondos, 0,94 nos ícones) e voltam ao largar.
- **Troca de tema**: imediata. Uma película a esbater por cima escondia o conteúdo e parecia um fundo sobreposto às apps.
- **Superfícies por cima do início** são opacas (`theme.solid` e `Opaco`): com imagem de fundo, nada deixa a imagem aparecer por trás de texto, nem a meio de uma animação.
- **Texto directamente sobre a imagem** (data, relógio, nomes dos ícones) leva sombra na cor oposta à tinta (`sombraTexto`); a data e os botões do topo ficam numa pílula do material dos widgets.

## Menos movimento

`motion.ts` decide três níveis: Completa, Reduzida (opção do Android, poupança de bateria, Android antigo ou telefone lento) e Desligada. Em Reduzida não há escalas nem deslocações: as pastas, folhas e diálogos só esbatem, em 120 a 140 ms. Em Desligada, tudo salta para o fim. Todas as peças partilhadas leem `isReduced()` ou `motionQuality()`; ecrãs novos não escrevem durações próprias, usam estas.

## Verificar

- Lógica pura: `__tests__/origem.test.ts` (geometria, progresso, fecho a arrastar) e `__tests__/fundo-opaco.test.ts` (superfícies opacas, sombra do texto).
- Fotogramas a meio: exportação web com o relógio do Playwright parado (`page.clock.install()` e `runFor`), para capturar 16, 60, 120, 200 e 400 ms depois do toque.
