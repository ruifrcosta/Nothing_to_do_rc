-- NOTHING, sincronização opcional dos dados das apps (Carteira, Tarefas, Notas, Bem-estar, Treino).
-- Projecto Neon "FDAIE" (aws-eu-central-1), base de dados neondb, ramo principal.
-- Os dados vivem no telefone (SQLite, src/core/schema.ts). Só chegam aqui quando a pessoa liga a
-- sincronização nas Definições e entra com a conta das Conversas (Neon Auth). Por omissão está desligada.
--
-- Desenho:
-- * Esquema sync, uma tabela por cada tabela sincronizada do telefone, com o mesmo nome.
--   Colunas: user_id (dono, auth.user_id() por omissão), id (texto), data (objecto completo em jsonb),
--   updated_at e deleted_at (milissegundos do telefone; apagar é marcar deleted_at), seq (número de
--   alteração crescente, usado como cursor ao puxar) e modified_at (hora do servidor, para consulta).
-- * RLS: cada pessoa só vê e escreve as suas linhas (user_id = auth.user_id()).
-- * O esquema sync não é exposto directamente no Data API. A app usa três funções em public
--   (POST /rpc/...), SECURITY INVOKER, por isso as políticas de RLS aplicam-se dentro delas:
--   sync_push (envia linhas; a escrita mais recente ganha), sync_pull (alterações depois de um cursor)
--   e sync_wipe (apaga tudo o que a pessoa tem na nuvem).
-- * Dentro das funções usa-se public.me() (de 001_chat.sql, SECURITY DEFINER) porque o papel
--   authenticated não tem USAGE no esquema auth.
-- * Depois de aplicar, actualizar a cache de esquema do Data API.

begin;

create schema if not exists sync;
revoke all on schema sync from public;
grant usage on schema sync to authenticated;

create sequence if not exists sync.change_seq;
revoke all on sequence sync.change_seq from public;
grant usage on sequence sync.change_seq to authenticated;

-- Tabelas sincronizadas (iguais a SYNC_TABLES em src/core/schema.ts).
create or replace function public.sync_tables() returns text[]
language sql immutable set search_path = pg_catalog
as $$
  select array[
    'app_settings',
    'wallet_accounts', 'wallet_transactions', 'wallet_budgets', 'wallet_bills',
    'tasks_lists', 'tasks_items',
    'notes_folders', 'notes_items',
    'wellbeing_habits', 'wellbeing_checkins', 'wellbeing_water', 'wellbeing_sleep', 'wellbeing_breathing', 'wellbeing_diary', 'wellbeing_steps',
    'workout_routines', 'workout_sessions', 'workout_exercises', 'workout_measurements', 'workout_circuits'
  ]::text[]
$$;

-- Gatilho comum: número de alteração novo em cada escrita, e nunca volta atrás no tempo do telefone.
create or replace function sync.touch() returns trigger
language plpgsql set search_path = pg_catalog, sync
as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return null; -- versão mais antiga do que a guardada: ignora
    end if;
    new.user_id := old.user_id;
    new.id := old.id;
  end if;
  new.seq := nextval('sync.change_seq');
  new.modified_at := clock_timestamp();
  return new;
end $$;

do $do$
declare t text;
begin
  foreach t in array public.sync_tables() loop
    execute format($f$
      create table if not exists sync.%1$I (
        user_id text not null default auth.user_id(),
        id text not null check (char_length(id) between 1 and 200),
        data jsonb not null check (octet_length(data::text) <= 262144),
        updated_at bigint not null,
        deleted_at bigint,
        seq bigint not null default nextval('sync.change_seq'),
        modified_at timestamptz not null default clock_timestamp(),
        primary key (user_id, id)
      )$f$, t);
    execute format('create index if not exists %I on sync.%I (user_id, seq)', t || '_user_seq_idx', t);
    execute format('drop trigger if exists touch on sync.%I', t);
    execute format('create trigger touch before insert or update on sync.%I for each row execute function sync.touch()', t);
    execute format('alter table sync.%I enable row level security', t);
    execute format('alter table sync.%I force row level security', t);
    execute format('drop policy if exists own_rows on sync.%I', t);
    execute format('create policy own_rows on sync.%I for all to authenticated using (user_id = (select auth.user_id())) with check (user_id = (select auth.user_id()))', t);
    execute format('revoke all on sync.%I from public, anonymous, authenticated', t);
    execute format('grant select, insert, update, delete on sync.%I to authenticated', t);
  end loop;
end $do$;

-- Envia até 500 linhas de uma tabela. Devolve quantas ficaram gravadas (as mais antigas do que a
-- versão da nuvem são ignoradas pelo gatilho).
create or replace function public.sync_push(p_table text, p_rows jsonb) returns integer
language plpgsql security invoker set search_path = pg_catalog, public
as $$
declare n integer;
begin
  if public.me() is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not (p_table = any(public.sync_tables())) then raise exception 'unknown_table' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'bad_rows' using errcode = 'P0001';
  end if;
  execute format($f$
    insert into sync.%1$I as t (id, data, updated_at, deleted_at)
    select r.id, r.data, r.updated_at, r.deleted_at
      from jsonb_to_recordset($1) as r(id text, data jsonb, updated_at bigint, deleted_at bigint)
     where r.id is not null and r.data is not null and r.updated_at is not null
    on conflict (user_id, id) do update
      set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
      where t.updated_at <= excluded.updated_at
  $f$, p_table) using p_rows;
  get diagnostics n = row_count;
  return n;
end $$;

-- Alterações depois do cursor p_since (seq), de todas as tabelas, por ordem, no máximo p_limit.
create or replace function public.sync_pull(p_since bigint default 0, p_limit integer default 500)
returns table (tbl text, id text, data jsonb, updated_at bigint, deleted_at bigint, seq bigint)
language plpgsql stable security invoker set search_path = pg_catalog, public
as $$
declare
  uid text := public.me();
  q text;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select string_agg(format('select %L::text as tbl, s.id, s.data, s.updated_at, s.deleted_at, s.seq from sync.%I s where s.user_id = $1 and s.seq > $2', t, t), ' union all ')
    into q from unnest(public.sync_tables()) as t;
  return query execute 'select * from (' || q || ') x order by x.seq limit $3'
    using uid, coalesce(p_since, 0), least(greatest(coalesce(p_limit, 500), 1), 1000);
end $$;

-- Apaga todas as linhas da pessoa na nuvem. Devolve quantas apagou.
create or replace function public.sync_wipe() returns integer
language plpgsql security invoker set search_path = pg_catalog, public
as $$
declare
  uid text := public.me();
  t text;
  n integer;
  total integer := 0;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  foreach t in array public.sync_tables() loop
    execute format('delete from sync.%I where user_id = $1', t) using uid;
    get diagnostics n = row_count;
    total := total + n;
  end loop;
  return total;
end $$;

revoke all on function public.sync_tables(), public.sync_push(text, jsonb), public.sync_pull(bigint, integer), public.sync_wipe(), sync.touch()
  from public, anonymous;
grant execute on function public.sync_tables(), public.sync_push(text, jsonb), public.sync_pull(bigint, integer), public.sync_wipe()
  to authenticated;
grant execute on function sync.touch() to authenticated;

commit;
