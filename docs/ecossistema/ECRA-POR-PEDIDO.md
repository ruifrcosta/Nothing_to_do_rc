# Ecrã por pedido

A pessoa descreve o que quer ver ("jejum e água lado a lado", "próximos 3 eventos e tarefas", "música e tempo") e o NOTHING monta um widget vivo, ou um painel, com os dados e as acções do próprio telefone. Funciona com o modelo local do FDAIE e sem ele. É a primeira peça do ecossistema FDAIE (ECOSSISTEMA.md, secção 10).

## O que a pessoa vê

1. **Criar widget por pedido.** No módulo Ecrã por pedido, no convite do widget "Widget por pedido" no início, ou com "cria um widget com..." na barra FDAIE. Uma folha com uma caixa de texto e o microfone.
2. **Pré-visualização ao vivo.** Enquanto escreve, o widget aparece à escala real da grelha do início (4 colunas, com os pontos da grelha por trás), já com os dados verdadeiros. Por baixo: o que foi percebido e o que falta neste telefone.
3. **Exemplos** quando a caixa está vazia, e **sugestões para si** quando um padrão se repete (secção Aprender).
4. **Compor com o modelo do telefone**, quando o modelo está instalado: para pedidos livres que as regras não percebem.
5. **Ajustar.** Tocar numa peça da pré-visualização escolhe-a: mudar o tipo (número, anel, barras, tendência, lista, texto), trocar a métrica, retirar a peça. Mudar o tamanho (só os tamanhos em que o conteúdo cabe).
6. **Pôr no ecrã inicial**, **Guardar** na biblioteca e **Partilhar** um código curto (só a forma do widget, nunca os dados).
7. **Painel por pedido**: "mostra-me o meu dia" na barra FDAIE abre um painel com o mesmo formato e mais espaço, cada parte num cartão; dá para o guardar como widget.

## Formato (versão 1)

Uma especificação é JSON e não leva dados nem código. Exemplo real do compositor para "jejum e água lado a lado":

```json
{
  "v": 1,
  "titulo": "Jejum e água",
  "tamanho": { "w": 4, "h": 2 },
  "raiz": { "t": "linha", "filhos": [
    { "t": "coluna", "filhos": [
      { "t": "anel", "fonte": { "k": "ferramenta", "nome": "saude.jejum.ver", "campo": "horas" }, "metaCampo": "metaHoras", "rotulo": "Jejum", "unidade": "h" },
      { "t": "interruptor", "rotulo": "Em jejum", "fonte": { "k": "ferramenta", "nome": "saude.jejum.ver", "campo": "activo" },
        "ligar": { "ferramenta": "saude.jejum.comecar" }, "desligar": { "ferramenta": "saude.jejum.terminar" } }
    ] },
    { "t": "coluna", "filhos": [
      { "t": "anel", "fonte": { "k": "ferramenta", "nome": "saude.agua.ver", "campo": "hoje" }, "metaCampo": "meta", "rotulo": "Água", "unidade": "ml" },
      { "t": "botao", "rotulo": "Mais 250 ml", "accao": { "ferramenta": "saude.agua.adicionar", "args": { "ml": 250 } } }
    ] }
  ] }
}
```

### Disposição

| `t` | Desenho |
|---|---|
| `linha` | Lado a lado, em partes iguais |
| `coluna` | Uns por baixo dos outros; anéis, números e gráficos ficam mais altos do que botões e interruptores |
| `grelha` | 2 ou 3 colunas (`colunas`) |
| `pilha` | Sobrepostos |

### Componentes

| `t` | Mostra | Fontes aceites | Mínimo (colunas x linhas) |
|---|---|---|---|
| `numero` | Número grande em matriz de pontos, com unidade | métrica, ferramenta (campo numérico), hora | 1 x 1 |
| `anel` | Anel de pontos acesos até à meta (`meta` fixa ou `metaCampo` do resultado) | métrica, ferramenta | 1 x 1 |
| `barras` | Colunas de pontos dos últimos 7 ou 14 dias, hoje em destaque | só métrica | 2 x 1 |
| `tendencia` | Pontos por dia (7, 14 ou 30), o último em destaque | só métrica | 2 x 1 |
| `lista` | Até 5 itens, com hora quando a há | só ferramenta | 2 x 2 |
| `texto` | Texto fixo ou o texto de uma fonte | qualquer | 1 x 1 |
| `botao` | Corre uma acção | (acção) | 1 x 1 |
| `interruptor` | Estado verdadeiro ou falso de um campo, com uma acção para ligar e outra para desligar | ferramenta | 2 x 1 |
| `temporizador` | Contagem local em minutos; com acção, inicia também o temporizador do Relógio, que toca com a app fechada | (acção opcional) | 1 x 1 |

### Fontes e acções

- `{ "k": "metrica", "id": "saude.agua.ml", "agg": "hoje" }`: métricas da camada de dados (`hoje`, `ultimo`, `media7`).
- `{ "k": "ferramenta", "nome": "agenda.eventos.listar", "args": { "periodo": "hoje" }, "campo": "eventos" }`: só ferramentas de risco `read` e não internas.
- `{ "k": "hora" }`, `{ "k": "data" }`.
- Acções: `{ "ferramenta": "saude.agua.adicionar", "args": { "ml": 250 } }`, de qualquer risco excepto internas.

### Limites

4 x 4 células, 3 níveis, 12 peças, 6 peças por contentor, 5 itens por lista, títulos até 40 caracteres, rótulos até 24, textos até 120, temporizador até 600 minutos, 6 argumentos por acção.

## Segurança

- **Validação de tudo** (`packages/services/gerador/validar.ts`), venha do modelo, das regras, de um código ou da biblioteca: esquema fechado, métricas e ferramentas que existem neste telefone, argumentos verificados pelos parâmetros da ferramenta (tipos, `enum`, obrigatórios, nenhum desconhecido), textos limpos (sem caracteres de controlo nem travessões) e cortados, tamanho dentro da grelha. Peças inválidas saem com aviso; peças desconhecidas são ignoradas, ao validar e ao desenhar.
- **Fontes só de leitura.** Uma ferramenta que muda dados ou é externa nunca alimenta um widget. No momento de correr, `launcher/gerador/dados.ts` volta a confirmar que a ferramenta é de leitura e que a app não está em modo seguro.
- **Acções pelo motor do agente** (`launcher/gerador/accoes.ts`, regra pura em `packages/services/gerador/accao.ts`):
  - leitura e escrita correm no sítio, por `runSteps`, com Desfazer no próprio widget durante 6 segundos e registo no ecrã Agentes;
  - **externas nunca correm a partir de um widget**: abrem o painel do FDAIE, onde a pessoa confirma ou recusa;
  - com "Agente pode agir" desligado, as escritas também vão para o FDAIE (ficam como sugestão);
  - internas e apps em modo seguro: recusadas;
  - nenhuma confirmação é dada em nome da pessoa: se o motor pedir confirmação a um passo no sítio, o passo passa para o painel.
- **O jejum respeita a app.** O interruptor do jejum só fica activo quando a ferramenta diz que o jejum está disponível para a pessoa (perguntas de segurança respondidas, sem indicação contrária); caso contrário mostra o texto da app.
- **O modelo não consegue inventar ligações**: só escolhe de listas fechadas (secção seguinte), e o resultado é validado.

## Gerar

### Sem modelo: compositor por regras

`packages/services/gerador/compor.ts`. Cada conceito tem uma receita feita só com o que existe no telefone:

| Conceito | Palavras (exemplos) | Peças |
|---|---|---|
| Água | água, beber, copos | anel até à meta, botão Mais 250 ml (no painel, barras da semana) |
| Jejum | jejum | anel até à meta, interruptor Em jejum |
| Agenda | eventos, agenda, reuniões | lista de hoje, amanhã ou da semana |
| Tarefas | tarefas, por fazer | lista de hoje, da semana ou atrasadas |
| Música | música, a tocar | título, interruptor A tocar, Anterior e Seguinte |
| Tempo | tempo, chuva, temperatura | texto do tempo de hoje |
| Hora, data | hora, relógio, data | número, texto |
| Passos, sono, treino, humor, peso, calorias | os nomes | número, barras ou tendência |
| Bateria, alarmes, carteira, notícias, conversas, frase do dia, leituras | os nomes | texto ou lista |
| Temporizador | temporizador, pomodoro, "25 min" | temporizador com a acção do Relógio |
| O meu dia, a minha manhã, saúde de hoje, foco | as frases | vários conceitos juntos |

Palavras de disposição ("lado a lado", "em coluna", "em grelha"), de tamanho ("pequeno", "grande", "largo", "alto") e de quantidade ("próximos 3", "as cinco tarefas") mudam o resultado. "Horas de jejum" não acrescenta o relógio e "quanto tempo de jejum" não acrescenta o tempo.

### Com modelo

`packages/services/gerador/modelo.ts`. Os modelos do telefone (0,5B a 3B) não desenham árvores fiáveis, por isso o modelo devolve só um **plano plano** com `structured()` e um esquema JSON estrito: título, disposição, tamanho e até 4 partes; cada parte tem um tipo, uma fonte e uma acção escolhidos de listas `enum` com o que existe neste telefone (até 24 fontes e 16 acções; acções com parâmetros obrigatórios sem valor conhecido não são oferecidas). O código transforma o plano em especificação e valida-a.

Quando há modelo: se as regras perceberam tudo, ganham (mais rápidas e previsíveis), salvo se a pessoa tocar em Compor com o modelo. Se o modelo falhar, demorar mais de 30 segundos ou devolver algo inválido, fica a versão por regras.

## Aprender

`packages/services/gerador/aprender.ts` e `store.ts`, só no telefone e só com a aprendizagem do NOTHING ligada:

- **O que mantém:** um widget no início há 3 dias ou mais conta como mantido; a biblioteca ordena pelos dias no início, pelo uso recente e pelas vezes que foi retirado.
- **Padrões:** consultas a menos de 15 minutos umas das outras, no mesmo período do dia (madrugada, manhã, tarde, noite), em pelo menos 3 dias distintos das últimas duas semanas, sugerem um widget que as junte, por exemplo "Vê água e jejum juntos de manhã em 4 dos últimos 14 dias". Fica de fora o que já está num widget mantido e o que a pessoa dispensou há menos de 7 dias.
- **De onde vêm as consultas:** passos feitos pelo agente (registo do ecrã Agentes), acções nos widgets gerados e painéis abertos. Guarda-se só o conceito e a hora, durante 21 dias. Nunca valores.
- "Esquecer o que aprendi" apaga as consultas e as dispensas; a biblioteca fica.

## Partilhar

`packages/services/gerador/partilha.ts`. `FDAIE1.<base64url do JSON com chaves abreviadas>.<verificação de 4 caracteres>`. Leva título, tamanho e árvore; nunca o pedido escrito nem valores. Até 2 400 caracteres. A verificação (FNV-1a) apanha cópias incompletas. Quem cola o código valida-o contra o próprio telefone: o que lá não existe fica de fora, com aviso.

## Ligações ao resto do NOTHING

| Peça | Ficheiro | Como |
|---|---|---|
| Módulo e ecrãs | `launcher/gerador/index.tsx` | `registerModule` com os ecrãs `index` (biblioteca e criação) e `painel` |
| Ecrã inicial | `launcher/gerador/inicio.tsx` | Tipo `gerado` no registo de widgets, com a especificação em cada instância (`opts.espec`), ou o pedido nas Definições do widget (`opts.pedido`), ou um widget da biblioteca (`opts.guardado`); e um tipo `gerado.<id>` por widget da biblioteca, com o seu nome, na folha de adicionar |
| Barra FDAIE e chat | `launcher/gerador/ferramentas.ts` | Ferramentas de leitura `gerador.painel.mostrar` ("mostra-me o meu dia") e `gerador.widget.criar` ("cria um widget com..."), que devolvem o ecrã a abrir (`data.open`) |
| Aprendizagem | `launcher/gerador/ferramentas.ts` | Lê as execuções novas do registo do agente quando ele muda |

Para ligar ao launcher basta `import './gerador';` em `launcher/apps.ts`. O botão Pôr no ecrã inicial usa `addWidget` de `launcher/home/widgets.tsx` (primeira página, primeiro espaço livre, especificação em `opts.espec`). O ecrã inicial pode trocar esta escolha pela página à vista com `definirJuntarAoInicio((tipo, opts, tamanho) => ...)`, exportado por `launcher/gerador`.

## Testes

`__tests__/gerador-espec.test.ts` (validação, limites, tamanhos, Ajustar, regra das acções), `gerador-compor.test.ts` (regras e exemplos), `gerador-modelo.test.ts` (esquema, prompt, plano, modelo falso que falha, demora ou responde lixo), `gerador-ligacoes.test.ts` (leituras, agregação por dia, valores de cada peça, leitor de ecrã), `gerador-partilha.test.ts` (ida e volta, adulteração, validação no telefone de quem recebe), `gerador-aprender.test.ts` (padrões, mantidos, biblioteca), `gerador-ligar.test.ts` (ferramentas, registo de widgets, textos).

## Limites

- Só mostra o que as apps registam como métricas e ferramentas de leitura. Um campo que uma ferramenta não devolve em `data` aparece como texto.
- O temporizador local não sobrevive ao fecho da app; com a acção do Relógio, o Relógio toca na mesma.
- O modelo pequeno escolhe bem entre poucas opções e mal entre muitas: por isso as listas fechadas e o corte a 24 fontes.
- As metas de referência ao mudar um número para anel (2 l de água, 8 000 passos) são pontos de partida, não conselhos.
