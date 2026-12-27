# 003: Neon Realtime para as Conversas (desenho original)

Actualização a 2026-12-27: o desenho foi aplicado num projecto novo em Postgres 18 ("FDAIE",
`sweet-mouse-89340748`). Ver `004_pg18_migracao.md` e `004_realtime.sql`. Diferença em relação ao
desenho abaixo: a função `chatrt` não reencaminha avisos por WebSocket; verifica o JWT e devolve a
consulta selada, e a app subscreve o Realtime directamente com `@neon/realtime/client`.

O texto seguinte descreve o estado do projecto antigo, agora "FDAIE antigo (PG17)" (`odd-dream-36446645`).

## Porque não foi aplicado

1. O Realtime exige Postgres 18 ou 19 (documentação Neon, Realtime > Overview e Quickstart).
   O FDAIE corre Postgres 17.12 (`select version()`). O Neon não actualiza a versão principal no
   mesmo projecto: é preciso um projecto novo em Postgres 18 e migrar.
2. Activar o Realtime liga a replicação lógica de todo o projecto para sempre e reinicia os computes.
   Num projecto em Postgres 17 isso deixaria a alteração permanente sem o Realtime funcionar, por isso
   `enable_realtime` não foi chamado.

## Outras restrições que o desenho tem de respeitar (documentação actual, beta)

- Uma live query sobre uma tabela com RLS é recusada (`upstream_rejected`). As tabelas profiles,
  conversations, members, messages e blocks têm RLS, e o Data API depende dela. Não se desliga a RLS.
- O cliente não envia SQL: o servidor sela a consulta com `NEON_REALTIME_SECRET` (SDK `@neon/realtime`,
  selos de 60 segundos, renovados). O segredo nunca vai para o telefone.
- O protocolo WebSocket ainda não é estável; a Neon recomenda usar o SDK e não falar o protocolo à mão.
  A app não tem o SDK instalado.

## Desenho previsto (para quando houver um projecto em Postgres 18)

1. Tabela de sinais sem RLS, num esquema que o Data API não expõe e sem permissões para
   `authenticated` nem `anonymous`:

   ```sql
   create schema if not exists chat_rt;
   create table chat_rt.feed (
     user_id text not null,
     conversation_id uuid not null,
     seq bigint not null default 0,
     primary key (user_id, conversation_id)
   );
   revoke all on schema chat_rt from public;
   ```

   Gatilhos em public.members (inserir e apagar linhas do feed) e em public.messages e
   public.conversations (incrementar `seq` para todos os membros da conversa). O feed só guarda
   identificadores e contadores, nunca o texto das mensagens.
2. Uma Neon Function (`chatrt`, Node 24) que:
   - verifica o JWT do Neon Auth (JWKS em `NEON_AUTH_JWKS_URL`, emissor = origem de `NEON_AUTH_BASE_URL`);
   - usa o `sub` do JWT como único parâmetro da consulta
     `SELECT conversation_id, seq FROM chat_rt.feed WHERE user_id = $1`;
   - subscreve no servidor (`createRealtime({ url, secret, db: 'neondb' }).subscribe(...)`) e envia à app,
     por WebSocket (`?token=<jwt>`), apenas "a conversa X mudou";
   - tem `NEON_REALTIME_SECRET` como variável secreta da função (environment), nunca em ficheiros.
   A pessoa só recebe sinais das conversas de que é membro, porque as linhas do feed só existem para
   membros e o filtro vem do JWT verificado.
3. A app (apps/chat/backend.ts, watch()) abre o WebSocket da função, e a cada sinal volta a ler
   pelo Data API, onde a RLS continua a decidir o que vê. Com a ligação em baixo, mantém a consulta
   periódica actual (4 s numa conversa, 30 s na caixa de entrada); com a ligação activa, consulta de
   segurança de 60 em 60 segundos. Só o URL público da função vai para packages/core/env.ts.

## Decisão necessária

Criar um projecto Neon novo em Postgres 18 na mesma região (as tabelas das Conversas estão vazias:
0 perfis, 0 mensagens a 2026-12-27), voltar a aplicar 001 e 002, ligar Neon Auth e Data API, actualizar
os dois URLs em packages/core/env.ts e só então aplicar este desenho. Até lá a app continua com a consulta
periódica.
