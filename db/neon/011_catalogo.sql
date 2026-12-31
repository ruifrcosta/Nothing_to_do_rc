-- 011_catalogo.sql: cache e limite de pedidos da função catalogo (db/neon/functions/catalogo, docs/MUSICA.md).
-- NÃO APLICADA: aplicar só com a aprovação do Rui, no projecto Neon "FDAIE" (Postgres 18), ramo principal.
--
-- Guarda só respostas públicas das APIs abertas de música (metadados e endereços das fontes) com prazo,
-- e contadores por minuto de um resumo SHA-256 do endereço de quem pede. Nenhum dado pessoal, nenhum endereço IP.
-- A função liga-se com o DATABASE_URL injectado e passa ao papel catalogo_rw dentro de cada transacção;
-- esse papel só pode executar as quatro funções abaixo (sem SELECT, INSERT, UPDATE nem DELETE directos).

begin;

create schema if not exists catalogo;
revoke all on schema catalogo from public;

create table if not exists catalogo.cache (
  key        text primary key check (length(key) between 4 and 600),
  body       jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  hits       integer not null default 0
);
create index if not exists cache_expires_idx on catalogo.cache (expires_at);

create table if not exists catalogo.rate (
  bucket       text not null check (length(bucket) between 8 and 64),
  window_start timestamptz not null,
  n            integer not null default 0,
  primary key (bucket, window_start)
);
create index if not exists rate_window_idx on catalogo.rate (window_start);

alter table catalogo.cache enable row level security;
alter table catalogo.rate enable row level security;
-- Sem políticas: só as funções security definer (dono da migração) lêem e escrevem.

-- Resposta guardada, se ainda estiver no prazo.
create or replace function catalogo.cache_get(p_key text)
returns jsonb
language sql
security definer
set search_path = catalogo, pg_temp
as $$
  update catalogo.cache set hits = hits + 1
   where key = p_key and expires_at > now()
  returning body;
$$;

-- Guarda ou substitui uma resposta, com prazo entre 1 minuto e 2 dias, até 1 MB.
create or replace function catalogo.cache_put(p_key text, p_body jsonb, p_ttl integer)
returns void
language plpgsql
security definer
set search_path = catalogo, pg_temp
as $$
begin
  if p_key is null or length(p_key) < 4 or length(p_key) > 600 or p_body is null then
    return;
  end if;
  if pg_column_size(p_body) > 1048576 then
    return;
  end if;
  insert into catalogo.cache (key, body, expires_at)
  values (p_key, p_body, now() + make_interval(secs => greatest(60, least(coalesce(p_ttl, 1800), 172800))))
  on conflict (key) do update set body = excluded.body, expires_at = excluded.expires_at, created_at = now(), hits = 0;
end;
$$;

-- Conta um pedido na janela actual e diz se ainda está dentro do limite.
create or replace function catalogo.hit(p_bucket text, p_limit integer, p_window integer)
returns boolean
language plpgsql
security definer
set search_path = catalogo, pg_temp
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / greatest(10, least(p_window, 3600))) * greatest(10, least(p_window, 3600)));
  c integer;
begin
  if p_bucket is null or length(p_bucket) < 8 or length(p_bucket) > 64 then
    return false;
  end if;
  insert into catalogo.rate as r (bucket, window_start, n) values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set n = r.n + 1
  returning n into c;
  return c <= greatest(1, least(p_limit, 10000));
end;
$$;

-- Limpeza: respostas fora do prazo há mais de um dia, janelas com mais de uma hora, e cache acima de 50 000 linhas.
create or replace function catalogo.prune()
returns void
language plpgsql
security definer
set search_path = catalogo, pg_temp
as $$
begin
  delete from catalogo.cache where expires_at < now() - interval '1 day';
  delete from catalogo.rate where window_start < now() - interval '1 hour';
  delete from catalogo.cache where key in (
    select key from catalogo.cache order by expires_at asc offset 50000
  );
end;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'catalogo_rw') then
    create role catalogo_rw nologin;
  end if;
end;
$$;

revoke all on all tables in schema catalogo from public, catalogo_rw;
revoke all on all functions in schema catalogo from public;
grant usage on schema catalogo to catalogo_rw;
grant execute on function catalogo.cache_get(text), catalogo.cache_put(text, jsonb, integer), catalogo.hit(text, integer, integer), catalogo.prune() to catalogo_rw;
-- O papel do DATABASE_URL da função (neondb_owner, como na função diag) passa a catalogo_rw só por SET ROLE.
grant catalogo_rw to neondb_owner with set true, inherit false;

commit;
