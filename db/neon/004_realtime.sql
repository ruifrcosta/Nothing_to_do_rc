-- NOTHING, Conversas: sinais para o Neon Realtime (projecto Neon "FDAIE", Postgres 18).
-- Aplicar depois de 001_chat.sql. Desenho em db/neon/003_realtime.md e db/neon/004_pg18_migracao.md.
--
-- O Realtime não aceita consultas sobre tabelas com RLS. Por isso as mensagens não são lidas pelo
-- Realtime: esta tabela guarda só um contador por pessoa e por conversa. Cada escrita em members ou
-- messages incrementa o contador de todos os membros da conversa. A função chatrt (Neon Function)
-- subscreve "SELECT conversation_id, seq FROM chat_rt.feed WHERE user_id = $1" com o sub do JWT
-- verificado e avisa a app; a app volta a ler pelo Data API, onde a RLS decide o que vê.
--
-- Segurança:
-- * O esquema chat_rt não está exposto no Data API e não dá nenhuma permissão a public, anonymous
--   nem authenticated. Só o dono da base de dados e o Realtime lêem a tabela.
-- * A tabela não guarda texto de mensagens, nomes nem emails: só identificadores e contadores.
-- * As funções de gatilho são SECURITY DEFINER com search_path fixo e não são executáveis por
--   ninguém fora dos gatilhos.

begin;

create schema if not exists chat_rt;
revoke all on schema chat_rt from public;

create table if not exists chat_rt.feed (
  user_id text not null,
  conversation_id uuid not null,
  seq bigint not null default 1,
  primary key (user_id, conversation_id)
);
revoke all on chat_rt.feed from public;
do $$ begin
  execute 'revoke all on schema chat_rt from anonymous, authenticated';
  execute 'revoke all on chat_rt.feed from anonymous, authenticated';
exception when undefined_object then null;
end $$;

-- Incrementa o contador de todos os membros actuais de uma conversa.
create or replace function chat_rt.bump(conv uuid) returns void
language sql security definer set search_path = pg_catalog, public, chat_rt
as $$
  insert into chat_rt.feed as f (user_id, conversation_id, seq)
  select m.user_id, m.conversation_id, 1 from public.members m where m.conversation_id = conv
  on conflict (user_id, conversation_id) do update set seq = f.seq + 1
$$;

create or replace function chat_rt.on_member() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, chat_rt
as $$
begin
  if tg_op = 'DELETE' then
    -- Quem sai deixa de receber sinais desta conversa; a remoção da linha avisa a app dessa pessoa.
    delete from chat_rt.feed where user_id = old.user_id and conversation_id = old.conversation_id;
    perform chat_rt.bump(old.conversation_id);
    return null;
  end if;
  perform chat_rt.bump(new.conversation_id);
  return null;
end $$;

create or replace function chat_rt.on_message() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, chat_rt
as $$
begin
  perform chat_rt.bump(new.conversation_id);
  return null;
end $$;

drop trigger if exists chat_rt_members on public.members;
create trigger chat_rt_members after insert or delete or update of last_read_at on public.members
  for each row execute function chat_rt.on_member();
drop trigger if exists chat_rt_messages on public.messages;
create trigger chat_rt_messages after insert or update on public.messages
  for each row execute function chat_rt.on_message();

revoke all on function chat_rt.bump(uuid), chat_rt.on_member(), chat_rt.on_message() from public;

-- Conversas que já existiam antes deste ficheiro.
insert into chat_rt.feed (user_id, conversation_id, seq)
select user_id, conversation_id, 1 from public.members
on conflict do nothing;

commit;
