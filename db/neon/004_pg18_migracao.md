# 004: Migração das Conversas para Postgres 18 e Neon Realtime

Estado a 2026-12-27. Nenhum segredo neste ficheiro: palavras-passe da base de dados, segredo do
Realtime e chaves do Neon Auth ficam só na Consola Neon e nas variáveis secretas da função.

## O que foi criado

| Item | Valor |
| --- | --- |
| Projecto Neon novo | "FDAIE", id `sweet-mouse-89340748`, Postgres 18.7, aws-eu-central-1, plano gratuito |
| Ramo principal | `main`, id `br-sweet-resonance-bh9jjgaa` |
| Projecto antigo | id `odd-dream-36446645`, renomeado para "FDAIE antigo (PG17)". Não foi apagado; fica a aguardar confirmação do Rui. As tabelas estavam vazias. |
| Neon Auth | Better Auth gerido, base `https://ep-fancy-brook-bhww3rr0.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth` |
| Data API | `https://ep-fancy-brook-bhww3rr0.apirest.c-10.eu-central-1.aws.neon.tech/neondb/rest/v1`, autenticação Neon Auth, esquema exposto `public`, OpenAPI desligado, sem permissões por omissão |
| Realtime | activo no ramo `main`, `wss://ep-fancy-brook-bhww3rr0.rt.c-10.eu-central-1.aws.neon.tech/`, sem restrição de origens (a autorização vem da consulta selada) |
| Função | `chatrt` (Node 24), `https://br-sweet-resonance-bh9jjgaa-chatrt.compute.c-10.eu-central-1.aws.neon.tech`, ponto `POST /seal` |

O Realtime liga a replicação lógica de todo o projecto novo (não se desliga). Não há recursos pagos
nem alterações ao limite de gastos. fdeai-web e primevmo não foram tocados.

### Neon Auth: mesma configuração do projecto antigo

Lida com `get_neon_auth_config` nos dois projectos e igual: email e palavra-passe activos, registo
aberto, verificação por código (OTP) sem ser obrigatória, entrada automática depois de verificar,
localhost permitido, Google com credenciais partilhadas da Neon, fornecedor de email partilhado,
plugin de organizações activo (10 organizações, 100 membros), magic link e telefone desligados.

Contas criadas no projecto antigo não passam para o novo: quem já tinha conta tem de a criar de novo
(o projecto antigo tinha 0 perfis).

### Esquema

1. `001_chat.sql` e `002_sync.sql` aplicados sem alterações (nada mudou com o Postgres 18).
2. Permissões comparadas com o projecto antigo por resumo md5 das ACL: tabelas (27), colunas (8),
   funções (19) e políticas de RLS (32) são iguais. O papel `authenticated` continua sem USAGE no
   esquema `auth`.
3. `004_realtime.sql` aplicado: esquema `chat_rt`, tabela `chat_rt.feed (user_id, conversation_id, seq)`
   sem RLS e sem permissões para `public`, `anonymous` ou `authenticated`, e gatilhos:
   - `members`: inserir, apagar ou mudar `last_read_at` incrementa `seq` de todos os membros da
     conversa; quem sai perde a sua linha;
   - `messages`: inserir ou editar (incluindo apagar) incrementa `seq` de todos os membros.
   A tabela guarda só identificadores e contadores, nunca texto, nomes ou emails.

## Testes de RLS (2026-12-27)

Feitos numa transacção com três perfis falsos (`rlstest-a`, `rlstest-b`, `rlstest-c`), simulando o
JWT com `request.jwt.claims` e o papel `authenticated`. No fim as linhas de teste foram apagadas e a
contagem confirmada a zero (perfis, mensagens, membros, feed, sync).

| Teste | Resultado |
| --- | --- |
| B abre conversa directa com A e envia mensagem | ok, `sender_id` = B |
| C (fora da conversa) lê mensagens, conversas, membros, inbox | 0 linhas; vê só o próprio perfil |
| C insere mensagem na conversa de A e B | recusado (42501, política de RLS) |
| C apaga membros da conversa alheia | 0 linhas afectadas; A continua membro |
| C forja `sender_id` de A | recusado (42501, sem permissão na coluna) |
| C lê `chat_rt.feed` | recusado (42501, sem permissão no esquema) |
| A lê a conversa | 1 mensagem, 2 perfis visíveis, 1 não lida |
| A edita a mensagem de B | 0 linhas afectadas, texto igual |
| A bloqueia B; B envia | recusado (`blocked`) |
| A envia dados para sync; B puxa | B recebe 0 linhas e não lê `sync.notes_items` de A |
| Papel `anonymous` lê perfis, `inbox()`, feed | recusado nos três |
| Feed depois do teste | linhas só para A e B (seq 4), nenhuma para C |

## Como funciona a autorização do tempo real

O Realtime não aceita consultas sobre tabelas com RLS, por isso as mensagens nunca passam por ele.

1. A app obtém o JWT do Neon Auth (15 minutos) e chama `POST /seal` da função `chatrt` com
   `Authorization: Bearer <JWT>`.
2. A função verifica a assinatura com o JWKS do Neon Auth do ramo (variável `NEON_AUTH_JWKS_URL`,
   injectada pela Neon), a validade (`exp`, `nbf`) e o emissor (origem ou base de `NEON_AUTH_BASE_URL`).
   Sem JWT válido responde 401.
3. Sela com o segredo do Realtime (variável secreta `REALTIME_SECRET` da função, só de escrita) a
   consulta `SELECT conversation_id, seq FROM chat_rt.feed WHERE user_id = $1`, com `$1` igual ao
   `sub` do JWT. A consulta selada dura cerca de 60 segundos; a app não lê o SQL, não muda o
   parâmetro e nunca recebe o segredo.
4. A app subscreve com `@neon/realtime/client` (versão 0.3.1) e renova a consulta antes de expirar,
   chamando de novo `/seal`. Só recebe linhas de conversas de que é membro, porque as linhas só
   existem para membros e o utilizador vem do JWT verificado.
5. Quando o `seq` de uma conversa muda, a app volta a ler pelo Data API, onde a RLS decide o que vê.

Na app (`src/modules/chat/realtime.ts` e `watch()` em `backend.ts`): com a ligação activa há uma
consulta de segurança de 60 em 60 segundos; sem ligação, volta a consultar de 4 em 4 segundos numa
conversa e de 30 em 30 segundos na caixa de entrada, e tenta religar com espera de 2 s até 60 s.
Em segundo plano a ligação fecha. Ao sair da conta a ligação é fechada.

## Código da função

Fonte em `db/neon/functions/chatrt/index.mjs`. Empacotado com esbuild num único `index.mjs`
(cerca de 15 KB), só com a parte de selar de `@neon/realtime/server`; o cliente directo e `ws` não
entram no pacote porque a função não subscreve nada. Para voltar a publicar: empacotar, comprimir em
zip com `index.mjs` na raiz e publicar com `neon functions deploy chatrt` ou pela API, mantendo a
variável secreta `REALTIME_SECRET` (valor na página Realtime da Consola). Se o segredo for rodado,
é preciso publicar a função de novo com o valor novo.

## Pontos por verificar

- Não foi possível chamar a função, o Neon Auth nem o Realtime a partir deste ambiente (rede
  bloqueada para os domínios neon.tech). A função foi testada localmente com chaves Ed25519 falsas
  (sem token, token expirado, emissor errado e chave errada dão 401; token válido devolve a consulta
  selada) e a publicação ficou "completed". Falta o teste ponta a ponta num telefone.
- O emissor (`iss`) dos JWT do Neon Auth é aceite como origem ou como URL base; se for outro valor,
  `/seal` responde 401 e a app fica na consulta periódica. Ver os registos da função.
- A consulta selada sobre `chat_rt.feed` ainda não foi aceite por um servidor Realtime real.
