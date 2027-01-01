# Academia FDAIE

Versão 1.0.0, 1 de Janeiro de 2027. App autónoma `apps/academia` (pacote `com.osam.nothing.academia`, módulo `academy`).

Jogos curtos, de 2 a 5 minutos e para uma mão, para dominar as tecnologias e as compatibilidades que o Rui usa, arquitectura de sistemas e de agentes empresariais, e para explicar tudo isto como FDAIE. Funciona toda no telefone; com conta, as rondas contam para rankings validados no servidor.

## O que a investigação diz, e o que a Academia promete

Treinar uma tarefa melhora essa tarefa e as muito parecidas. A revisão mais completa até hoje (Simons e outros, 2016, *Psychological Science in the Public Interest*, doi 10.1177/1529100616661983) concluiu que os programas de treino cerebral melhoram as tarefas treinadas, menos as tarefas próximas, e que não há prova de que melhorem a inteligência geral nem o desempenho no dia a dia. As meta-análises do dual n-back (Melby-Lervåg e Hulme, 2013; Melby-Lervåg, Redick e Hulme, 2016) chegam ao mesmo: ganhos na memória de trabalho treinada, sem transferência fiável para o QI. O estudo de Owen e outros (*Nature*, 2010, com 11 430 participantes) não encontrou transferência para tarefas não treinadas.

Por isso a Academia não promete subir o QI. Promete o que a evidência sustenta: saber mais, lembrar-se por mais tempo, decidir melhor em arquitectura e explicar com clareza. O Raciocínio e a Memória dupla estão lá como treino de atenção e de padrões, com esta nota à vista no ecrã principal, no ecrã da Memória dupla e nas Fontes e licenças.

## Ciência da aprendizagem usada

| Princípio | Evidência | Onde está na Academia |
|---|---|---|
| Prática de recuperação (testar em vez de reler) | Roediger e Karpicke, 2006 | Todos os jogos são perguntas; a explicação só aparece depois da resposta |
| Repetição espaçada | Cepeda e outros, 2006; algoritmo FSRS | A Revisão traz cada pergunta falhada pouco antes de ser esquecida |
| Intercalar temas | Rohrer e Taylor, 2007 | Cada ronda mistura geradores e competências, em vez de blocos de um só tema |
| Dificuldade desejável | Bjork, 1994 | O nível escolhido pelo Glicko-2 fica perto dos 70% de acerto |
| Técnica de Feynman (explicar para perceber) | Fiorella e Mayer, 2016 (aprender a ensinar) | Explica como FDAIE, com público escolhido e pontos-chave |
| Retorno imediato e específico | Hattie e Timperley, 2007 | Explicação, fonte e, nos cenários, a regra que falhou |

Revisão geral destas técnicas: Dunlosky e outros, 2013, *Psychological Science in the Public Interest*.

## Investigação: projectos abertos estudados

Estudei a estrutura e as mecânicas destes projectos. Nenhum código foi copiado: os algoritmos foram escritos a partir das descrições públicas, e o conteúdo (perguntas, cenários, temas) é todo nosso.

| Projecto | Licença | O que aproveitámos |
|---|---|---|
| Anki e AnkiDroid | AGPL-3.0 e GPL-3.0 | Só ideias: cartões, notas Errei, Difícil, Bem e Fácil, fila de revisões do dia |
| FSRS (open-spaced-repetition: fsrs4anki, ts-fsrs, py-fsrs) | MIT | Algoritmo FSRS-5 escrito a partir do wiki "The Algorithm"; pesos por omissão publicados pelo ts-fsrs (atribuição em THIRD_PARTY_NOTICES.md) |
| Lichess, problemas de xadrez | AGPL-3.0 | Só ideias: cada problema tem classificação e é um adversário; o jogador ganha ou perde contra ele (Glicko-2) |
| Glicko-2 (Mark Glickman) | Descrição pública | Algoritmo escrito a partir do documento "Example of the Glicko-2 system"; o teste reproduz o exemplo do documento |
| LibreLingo (aprendizagem ao estilo Duolingo) | AGPL-3.0 | Só ideias: árvore de competências, série de dias, rondas curtas |
| Brain Workshop (dual n-back) | GPL | Só ideias: posição e letra, cerca de 30% de alvos por modalidade |
| Open Trivia Database | CC BY-SA 4.0 | Nada do conteúdo; só o formato de escolha múltipla com quatro opções |
| Exercism | MIT e AGPL | Só ideias: excertos de código com um problema a encontrar (Diagnóstico) |
| system-design-primer | CC BY-SA 4.0 | Só ideias: blocos de sistema e compromissos; cenários e regras escritos de raiz |

## Os jogos

| Jogo | Id | Ranking | Como funciona |
|---|---|---|---|
| Compatibilidades | `compat` | Sim | Perguntas geradas das tabelas verificadas: versões que andam juntas, Node.js mínimo, fim de suporte, caminho de actualização, ordem dos passos, regras do Android, Python do Django |
| Arquitectura | `arq` | Sim | Um cenário real (entregas no Kilamba, gateway de WhatsApp, facturação certificada, processo clínico...). A pessoa junta blocos e escolhe instâncias; as regras dão nota a requisitos, resiliência, custo e latência |
| Agentes empresariais | `agentes` | Sim | Desenhar uma organização de agentes: estrutura, papéis, ferramentas, aprovação humana, memória, conteúdo de fora, casos de teste, auditoria e limites. Nota de segurança, completude e eficiência |
| Explica como FDAIE | `feynman` | Não | Explicar um tema ou um projecto próprio a um cliente, engenheiro ou investidor, por escrito ou a ditar. Nota por rubrica (precisão, estrutura, clareza, público) e lacunas |
| Diagnóstico | `diag` | Sim | Encontrar o erro ou o gargalo num excerto de código, registo ou desenho (hooks, N+1, RLS, idempotência, cache stampede, injecção de instruções...) |
| Raciocínio | `raciocinio` | Sim | Sequências numéricas, matrizes 3 por 3 e grelhas lógicas com solução única, geradas pela semente |
| Memória dupla | `nback` | Sim | Dual n-back com posição e letra, n de 1 a 5 |
| Revisão | `revisao` | Não | As perguntas falhadas, na altura que o FSRS calcula |

Nenhuma ronda tem relógio a correr contra a pessoa, excepto a Memória dupla, onde o ritmo é a própria tarefa.

## Pacotes de conteúdo

Em `apps/academia/conteudo/`, JSON com versão (`AAAA.MM.n`). A versão de todos junta-se em `VERSAO_CONTEUDO` (`logica/ronda.ts`); o servidor só aceita rondas jogadas com a mesma versão.

| Pacote | O que tem |
|---|---|
| `compatibilidades.json` | Tabelas de factos, cada linha com a fonte e a data: Expo SDK 52 a 58 (React Native, React, Node.js mínimo, API do Android), Nova Arquitectura (React Native 0.82, Expo SDK 55), Next.js 14 a 16, calendário do Node.js 18 a 26, Django 5.2 e 6.0, Android 13 a 16, campo engines dos pacotes instalados |
| `diagnostico.json` | 19 excertos escritos de raiz, com a opção certa e a explicação |
| `arquitectura.json` | 19 blocos e 8 cenários, com requisitos, pesos e uma solução de referência |
| `agentes.json` | 6 casos com tarefas, riscos e um desenho de referência |
| `temas.json` | 9 temas para explicar, com os pontos-chave, e a lista de jargão por público |

Fontes dos factos de compatibilidade, verificadas a 1 de Janeiro de 2027 pelo Context7 e pelos package.json instalados:

- Expo: `sdk-compatibility.json` do repositório do Expo (SDK 58: React Native 0.88, React 19.3.0, Node.js 22.13.0, compileSdk 37, targetSdk 36, Android 7), CHANGELOG do pacote expo, diferenças do modelo entre o SDK 57 e o 58 (React Native 0.86.3 para 0.88.0, React 19.2.3 para 19.3.0), guia da Nova Arquitectura (SDK 55 usa o React Native 0.83).
- React Native 0.82: Nova Arquitectura sempre ligada.
- Next.js: guias de actualização das versões 14 (Node.js 18.17), 15 (Node.js 18.18) e 16 (Node.js 20.9, TypeScript 5.1) e o engines do pacote.
- Node.js: calendário de versões e o anúncio da evolução do calendário (o Node.js 26 é o último no modelo antigo; do 27 em diante, uma versão por ano, todas com suporte longo).
- Django: tabela de versões do Python no FAQ de instalação.
- Android Developers: autorização de notificações (13), tipos de serviço em primeiro plano (14), margem a margem (15).
- Este repositório: expo 58.1.5, react-native 0.88.2, react 19.3.0, @supabase/supabase-js 2.121.0 (Node.js 22 ou superior). O teste `academia-logica` falha se o pacote deixar de bater com o que está instalado.

Para actualizar: `node scripts/academia/actualizar-compatibilidades.mjs` (pacotes instalados), com `--rede` para ler o `sdk-compatibility.json` do Expo e o engines do Next.js, e `--escrever` para gravar e subir a versão. As datas do Node.js, o Python do Django e as regras do Android confirmam-se à mão nas páginas listadas em `fontes`.

## Progressão

- **Experiência e níveis.** Os pontos de cada ronda somam experiência; o nível L começa em 50 x (L - 1) x L.
- **Dias seguidos sem pressão.** Não jogar hoje não parte a série até ao fim do dia seguinte, e cada 7 dias jogados guardam um dia de descanso que tapa uma falha. Sem avisos a insistir.
- **Mestria por competência** (Frontend, Mobile, Backend, Dados, Cloud e DevOps, Arquitectura, Agentes, Segurança, Negócio e Raciocínio): média móvel das respostas (peso 0,15). Iniciante, Aprendiz, Praticante, Avançado e, com 30 ou mais respostas e 80% ou mais, Especialista.
- **Classificação Glicko-2 por jogo.** Cada pergunta tem a classificação do seu nível (1100 a 1900); acertar é ganhar. A próxima ronda usa o nível com acerto esperado mais perto de 70%.
- **Conquistas.** Dez, todas ligadas a aprender (não a abrir a app): primeira ronda, sete dias, cem respostas, ronda perfeita, arquitecto, portão humano, cinco temas explicados, cinquenta revisões, especialista, n-back 3.

## Treinador FDAIE

Lógica em `logica/treinador.ts` (pura, testada) e ligação ao modelo em `ia.ts`, pelo `packages/services/ai.ts` (funções novas `askStructured` e `rewrite`).

- **Plano de hoje.** Revisões em atraso, as competências mais fracas (ou ainda por avaliar) e um jogo de raciocínio, cada passo com o porquê. Sem modelo.
- **Explicar melhor.** Com o modelo, explica a resposta a partir só do contexto verificado: a pergunta, a resposta certa, a explicação do pacote e, nas compatibilidades, a lista de factos. É o `askAbout` do ai.ts, que responde só com base no texto dado.
- **Perguntas novas sem factos novos.** O modelo só reescreve o enunciado; opções e resposta certa vêm do gerador. `validarReformulacao` recusa a reformulação se trouxer números que o original não tem, se perder os nomes de tecnologias, se revelar a resposta ou se tiver travessões.
- **Avaliar explicações.** Com o modelo, rubrica de 0 a 4 por esquema JSON fixo, só contra os pontos-chave do tema. `validarRubricaModelo` anula valores fora do esquema, aceita só lacunas que são pontos-chave e não deixa a precisão passar mais de um ponto acima do que as palavras do texto mostram. Sem modelo, `avaliarLocal` dá a nota por regras e pela auto-avaliação.
- Numa app autónoma não há modelo (fica no ecrã inicial NOTHING, como nas outras apps); tudo tem alternativa por regras.

### Ferramentas do agente (`apps/academia/tools.ts`)

| Ferramenta | Risco | O que faz |
|---|---|---|
| `academia.treino.comecar` | read, final | Abre um jogo no nível recomendado; sem jogo, o primeiro passo do plano. Leitura determinística ("treinar arquitectura") |
| `academia.progresso.ver` | read | Nível, experiência, série, mestria e revisões |
| `academia.plano.ver` | read | O plano de hoje com o porquê |

## Contas e rankings

- **Local primeiro.** Sem conta, tudo funciona; as rondas ficam como treino, com os mesmos pontos no telefone.
- **Conta.** A mesma do NOTHING no Neon Auth (Conversas e Família): código por email, palavra-passe ou conta nova (`packages/services/neon.ts`). O Neon Auth já está ligado no projecto FDAIE (`auth.user_id()` nas migrações 001 a 012); não foi preciso nada novo.
- **Privacidade.** Nos rankings só aparece a alcunha (3 a 20 caracteres), nunca o nome nem o email. Perfil público ou só para amigos. Amigos por código de 8 caracteres. Apagar o perfil apaga tudo no servidor.
- **Rankings.** Semana (segunda a domingo, hora de Luanda), sempre, por jogo (classificação Glicko-2, a partir de 5 rondas), por competência (pontos da semana) e só amigos. A própria linha vem sempre, mesmo fora do top 50.

### Validação das pontuações no servidor

1. A app pede uma ronda à função `academia` (`POST /v1/ronda`). O servidor gera a semente (128 bits aleatórios), guarda quem a pediu, o jogo, o nível, a versão dos pacotes e a hora, e aplica o limite de 40 rondas por hora e 300 por dia.
2. A app cria a ronda com essa semente (`criarRonda`), a pessoa joga e a app envia só as respostas (`POST /v1/resultado`).
3. O servidor recria a ronda com o mesmo código (`apps/academia/logica`, empacotado na função), recalcula os pontos, actualiza a classificação Glicko-2 e grava tudo numa só transacção. Recusa rondas de outra pessoa, já usadas, com mais de 30 minutos, de outra versão dos pacotes ou terminadas abaixo do tempo mínimo (2 segundos por pergunta ou passo, 20 segundos por cenário). Pontos enviados pela app são ignorados.

Limite honesto: o código é aberto e as rondas são deterministas, por isso uma app modificada consegue calcular as respostas certas de uma semente. A validação impede escolher sementes fáceis, repetir rondas, inventar pontos e jogar mais depressa do que é possível; não impede esse cálculo. Os rankings servem para motivar, não para prémios. Um passo seguinte seria um banco de perguntas privado no servidor.

## Base de dados e função (por aplicar)

- `db/neon/013_academia.sql`: esquema `academia` (perfis, amigos, rondas, resultados, classificações), funções do papel `academia_rw` (`ronda_emitir`, `ronda_ler`, `classificacao_ler`, `resultado_gravar`, `limpar`) e funções do Data API (`academia_perfil`, `academia_perfil_guardar`, `academia_perfil_apagar`, `academia_amigo_juntar`, `academia_amigo_retirar`, `academia_ranking`). Testada num Postgres 16 local com um `auth.user_id()` de substituição; não foi aplicada ao Neon.
- `db/neon/functions/academia`: `handler.ts` (puro, testado em `__tests__/academia-funcao.test.ts`) e `index.ts` (SQL por HTTP com o papel `academia_rw`, JWT verificado com o JWKS do Neon Auth, como na função chatrt).

Passos de publicação, só com a aprovação do Rui:

1. Aplicar `013_academia.sql` no projecto Neon FDAIE, ramo principal; na consola, Data API, Refresh schema cache.
2. Empacotar: `npx esbuild db/neon/functions/academia/index.ts --bundle --platform=neutral --format=esm --target=es2022 --outfile=dist/academia/index.mjs`.
3. Publicar a função `academia` com as variáveis que a Neon injecta (`DATABASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_AUTH_BASE_URL`). Sem segredos próprios.
4. Pôr o endereço em `EXPO_PUBLIC_NEON_ACADEMIA_URL` (ver `.env.example`) e compilar. Sem esta variável, a Academia joga sem ranking e diz porquê.
5. Opcional: agendar `select academia.limpar()` uma vez por dia.

## Interface

- Marca FDE/AI: preto, osso e um vermelho (só o agora e a acção principal), letra do tema, três barras na barra da ronda e no ecrã principal, mira na célula em falta da matriz e no ícone, cantos à volta da pontuação final.
- Letra grande nos enunciados (destaque 17), opções com alvo de 56, letras A a D e estado escrito (Certa, Errada) além da cor.
- Vibração: escolher, acertar (sucesso) e falhar (aviso), pelos componentes.
- Menos movimento: a contagem dos pontos e as entradas seguem `useReduceMotion` pelos componentes; a Memória dupla não anima nada.
- TalkBack: cada opção diz a letra, o texto e o estado; a matriz lê as células; a Memória dupla anuncia o quadrado e a letra de cada passo.

## Ficheiros

```
apps/academia/
  index.tsx          módulo academy, cartão do ecrã inicial, pesquisa, fontes
  inicio.tsx         ecrã principal: nível, série, plano, jogos
  jogar.tsx          perguntas (Compatibilidades, Diagnóstico, Raciocínio) e Revisão
  arq.tsx agentes.tsx feynman.tsx nback.tsx
  progresso.tsx ranking.tsx conta.tsx resultado.tsx comum.tsx
  estado.ts          estado no telefone (AsyncStorage)
  partida.ts         começar e terminar rondas (oficial ou treino)
  servidor.ts        Neon: perfil, rankings, rondas oficiais
  ia.ts              Treinador com o modelo do telefone
  voz.ts             ditado pelo módulo nativo
  tools.ts           ferramentas do agente
  logica/            puro, partilhado com o servidor: rng, glicko2, fsrs, compat, arquitectura, agentes,
                     raciocinio, ronda, progresso, treinador, tipos
  conteudo/          pacotes JSON com versão
db/neon/013_academia.sql
db/neon/functions/academia/handler.ts, index.ts
scripts/academia/actualizar-compatibilidades.mjs
__tests__/academia-logica.test.ts, academia-funcao.test.ts
```
