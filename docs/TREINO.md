# Treino 2.0

O Treino passou a ser uma app própria do NOTHING (`apps/treino`, pacote Android `com.osam.nothing.treino`, versão 2.0.0). Antes era um módulo dentro da Saúde. O id do módulo continua `workout`, para os dados guardados, as ligações, os widgets e as ferramentas do FDAIE continuarem a funcionar.

As funcionalidades partem do estudo do openGym. O openGym é AGPL-3.0 e o NOTHING é MIT: do openGym vieram só ideias de funcionalidades e de experiência. Nenhum código, texto ou imagem foi copiado. As imagens dos exercícios são do free-exercise-db (domínio público) e as instruções em português foram escritas para o NOTHING.

## 1. O que o openGym faz

Fontes lidas a 29 de Dezembro de 2026:

- Original: https://github.com/DuarteSantos8/openGym (README, árvore de pastas, licença).
- Fork com treinador: https://github.com/alexpcosta/opengym (README, árvore de pastas, licença). O README diz que, com o treinador desligado, a app é igual à original.

| Área | O que o openGym tem | Onde se vê |
|---|---|---|
| Plano semanal | Uma rotina por dia da semana; mover um treino para outro dia sem mudar o plano; semana a começar à segunda ou ao domingo; modo de rotação A, B, C sem dias fixos | README do original, secção Planning |
| Planos de arranque | Push/Pull/Legs, Upper/Lower, Full Body e 5x5 | README do original |
| Biblioteca | Mais de 5.600 exercícios (1.324 no fork) com demonstração animada, pesquisa, mapa do corpo e filtro pelo equipamento que a pessoa tem | READMEs |
| Exercícios próprios | Só nome e parte do corpo, descrição opcional; no original, com imagem própria sem localização | READMEs |
| Sessão guiada | Começa o treino de hoje, pede o peso corporal, pré-preenche as cargas do último treino, temporizador de descanso, detecção de recordes, ecrã aceso | READMEs |
| Tipos de série | Superconjuntos (descanso só depois do par), aquecimento, drop, rest-pause, séries por tempo e cardio (tempo e velocidade) | READMEs |
| Esforço | RIR ou RPE por série, desligado por omissão, sem entrar na progressão nem no 1RM | README do fork |
| Discos | Contas de discos para barra, barra EZ, trap bar e Smith, com os discos que a pessoa tem, por ginásio | README do original |
| Trocar exercício | Exercício de reserva a um toque quando a máquina está ocupada | README do original |
| Progressão | Uma regra por rotina, por exercício se quiser: linear, Greyskull, dupla, tripla, mais tempo; alívio quando estagna; repetições falhadas não sobem a carga | READMEs |
| Recordes e 1RM | 1RM estimado por exercício, com calculadora e sem estimar acima de 12 repetições | README do fork |
| Progresso | Gráfico de peso com meta, mapa de calor do ano, mapa muscular (frente e costas) com volume por semana, mês ou sempre, músculos por treinar, fotografias de progresso, força em percentagem do peso | READMEs |
| Histórico | Editar treinos passados, registar treinos de papel | README do original |
| Treinador com IA (fork) | Desenha o plano semanal a partir de poucas perguntas e revê-o com os dados (estagnação, esforço, adesão, peso); propõe mudanças explicadas, aceites uma a uma, com versão anterior guardada; corre num modelo na nuvem (modelo na nuvem); o motor de progressão continua a decidir as cargas | README do fork |
| Outros | Contas com chaves de acesso, sincronização, importar de Strong, Hevy e outros, exportar JSON e CSV, avisos do descanso, 26 línguas, relógio Apple e Wear OS | READMEs |

As apps de referência do mercado seguem um fluxo parecido: o Hevy e o Strong põem a sessão no centro (tabela de séries com a coluna "anterior", visto por série, descanso automático, treino minimizado numa barra); o Fitbod gera o treino do dia pelo equipamento e pela recuperação muscular, com mapa do corpo; o JEFIT dá planos prontos e biblioteca extensa; o Nike Training Club e o Apple Fitness apostam em sessões guiadas com demonstração grande e pouca decisão a meio do treino.

## 2. O que o Treino reproduz

- Plano semanal com uma rotina por dia e trocas só para um dia (sem mudar o plano).
- Biblioteca com pesquisa, filtros por músculo, local e equipamento, demonstração em duas posições, exercícios próprios.
- Sessão guiada com valores anteriores pré-preenchidos, descanso automático, recordes e ecrã aceso.
- Superconjuntos e circuitos com descanso só no fim da volta; séries de aquecimento, normais, até à falha e descendentes; séries por tempo e cardio com tempo e distância.
- RIR ou RPE opcionais, fora do cálculo de recordes.
- Calculadora de discos com a barra e os discos que a pessoa tem.
- Exportar o histórico em CSV (uma linha por série feita, ponto e vírgula e vírgula decimal), no Histórico.
- Trocar o exercício a meio do treino, com alternativas para o mesmo músculo.
- Progressão linear, dupla e por tempo, com alívio de 10% após três treinos falhados.
- 1RM estimado (sem estimar acima de 12 repetições), recordes por exercício.
- Peso corporal com meta, medidas, mapa do corpo com volume por semana, 30 dias ou sempre, músculos por treinar, calendário.
- Treinador: plano a partir de perguntas, ajustes do próximo treino a partir do desempenho, perguntas de técnica.

## 3. O que o Treino faz melhor

| Tema | No openGym | No Treino |
|---|---|---|
| Treinador | Modelo na nuvem, ligado pelo dono do servidor | Modelo local do FDAIE, no telefone; nada sai do aparelho. Sem modelo, as regras e o catálogo respondem e há um botão para descarregar o modelo (no launcher abre o gestor; na app autónoma explica onde vive) |
| Decisões do modelo | Propõe mudanças que a pessoa aceita | As cargas vêm sempre das regras; o modelo só explica. Um plano proposto pelo modelo só aceita exercícios do catálogo e números dentro de limites; se falhar, fica o plano das regras |
| Começar | Criar perfil e plano | Três perguntas (objectivo, onde, semana) e o primeiro treino a um toque. Quem salta as perguntas tem "Treino rápido" a um toque no Hoje |
| Objectivos | Planos de força e hipertrofia | Sete objectivos (força, massa muscular, resistência, perder peso, mobilidade, judo e jiu-jitsu, corrida) em quatro locais (ginásio, casa sem material, halteres, elásticos), de 1 a 6 dias e de 30 a 75 minutos |
| Artes marciais | Não tem | Força para o tatami, condição de luta (sprawl, uchi komi com elástico, fuga de anca, gatinhar como urso, ponte de fuga) e mobilidade da anca, com quedas só em tapete |
| Instruções | Inglês e outras línguas, em falta em português (está no roteiro) | 141 exercícios com instruções próprias em português e um cuidado de segurança por exercício |
| Sequência | Mapa de calor | Sequência semanal sem pressão: a semana conta quando cumpre o alvo; a semana em curso nunca quebra a sequência; faltar não apaga o que fez |
| Mapa do corpo | Figura desenhada | Mapa em pontos (frente e costas), no estilo NOTHING, sem imagens |
| Partilha | Plano em ficheiro ou PDF | Imagem do resumo do treino em pontos, gerada no telefone (PNG próprio, sem bibliotecas) e partilhada pela folha do Android |
| Segurança | Aviso geral | Texto prudente em todo o lado; perguntas com dor, lesão ou sintomas encaminham para um médico ou fisioterapeuta; sem números do corpo quando a pessoa marcou no Jejum uma perturbação do comportamento alimentar; o Treino não mostra calorias |
| Integração | Health Connect e Apple Health | Saúde Hoje, relógio, widgets, métricas e agentes do NOTHING, sem uma app importar a outra (ponte em `packages/services/treino/ponte.ts`) |

## 4. Princípios de experiência

1. **Uma decisão de cada vez.** O Hoje mostra só o treino do dia e um botão. A sessão mostra só a série actual em grande; a tabela completa fica por baixo, para quem quer corrigir ou saltar.
2. **Polegar primeiro.** O botão principal da sessão (Concluir série, Começar já, Começar o tempo) fica sempre em baixo, com 60 pontos de altura; mais e menos com 56 pontos; acções secundárias numa linha por baixo.
3. **Nada para escrever a meio do treino.** Os valores anteriores já vêm preenchidos; mais e menos mudam a carga pelo passo do equipamento (2,5 kg na barra, 1 kg nos halteres); toque longo muda quatro passos; tocar no número abre o teclado só se for preciso.
4. **Hierarquia pela tipografia.** Números grandes na letra de pontos do tema (Doto no tema NOTHING), etiquetas pequenas em maiúsculas, texto corrido simples. Poucas caixas: listas com linhas finas e um só painel por ecrã.
5. **Só tokens do tema.** Cores, cantos, traço e densidade vêm de `packages/core/temas`; superfícies com `surfaceStyle`. O Treino fica bem nos 42 temas.
6. **Calma.** Sem contagens decrescentes de culpa, sem "falhou". Recordes celebrados com uma faixa curta e vibração; descanso num anel de pontos que se apaga.
7. **Movimento com propósito.** Esqueletos de carregamento, demonstração animada e entradas suaves param com "menos movimento". Vibração ao tocar, ao concluir e no fim do descanso.
8. **Acessível.** Etiquetas para leitores de ecrã em todos os controlos, reordenar rotinas também pelas acções de acessibilidade (subir e descer), contraste do tema.
9. **Navegação curta.** Quatro separadores em baixo (Hoje, Planos, Exercícios, Progresso); o treino em curso fica numa barra por cima deles e volta à sessão com um toque.

## 5. Arquitectura

```
apps/treino/
  index.tsx         módulo 'workout', separadores, rotas (incluindo as da versão 1)
  store.ts          dados (mesmas chaves workout:* e tabelas workout_* da versão 1) e acções
  catalogo.ts       141 exercícios em português, com imagens do free-exercise-db
  ponte.ts          entrega à ponte de packages/services o que as outras apps lêem
  metrics.ts        saude.treino.min (mesmo id), treino.volume.kg, treino.series, treino.sessoes
  tools.ts          treino.hoje.ver, treino.sessao.comecar, treino.progressao.ver, treino.recordes.ver, treino.tecnica.explicar
  avisos.ts         aviso do fim do descanso (canal Treino)
  logica/           regras puras: migração, progressão e 1RM, volume e mapa, discos, planos, descanso, registos, PNG, treinador
  ui/               ecrãs: Hoje, Planos, Exercícios, Progresso, sessão, construtor, treinador, perguntas iniciais
packages/services/treino/ponte.ts   ponte Treino e Saúde (estado, plano de hoje, peso, Health Connect, segurança dos números)
```

- **Migração**: `logica/migracao.ts` lê os dados da versão 1 com as mesmas chaves e tabelas, completa os registos (tipo de série, grupos dos superconjuntos, preferências novas, perfil) e grava uma vez. É idempotente. Quem já tinha rotinas ou treinos não vê as perguntas iniciais.
- **Saúde**: o Saúde Hoje, o Jejum, a visão 360, as ferramentas e as métricas lêem o Treino pela ponte. A Saúde regista na ponte quem escreve no Health Connect e se os números do corpo podem aparecer. A ferramenta `saude.treino.ver` da versão 1 continua na Saúde, pela ponte.
- **App autónoma**: `NOTHING_APP=treino` leva só o Treino. O modelo não vem na app autónoma; o botão do modelo explica onde o obter.
- **Nativo**: `keepScreenOn` (PontoExtraModule) mantém o ecrã aceso durante o treino; precisa de uma compilação nova da app para funcionar.

## 6. O que falta testar no telefone

- Arrastar para reordenar no construtor dentro da lista que rola.
- Aviso do fim do descanso com o ecrã apagado (autorização de avisos no Android 13 ou seguinte).
- Ecrã aceso durante o treino (função nativa nova).
- Partilha da imagem do resumo para outras apps.
- Velocidade do modelo local nas propostas de plano (JSON com esquema).
