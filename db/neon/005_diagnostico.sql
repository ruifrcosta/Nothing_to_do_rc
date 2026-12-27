-- 005: diagnóstico da app NOTHING (erros e desempenho), projecto Neon "FDAIE" (sweet-mouse-89340748).
--
-- O que entra: relatórios técnicos que a app envia só depois de a pessoa tocar em "Enviar"
-- (Definições > Sobre > Registo de erros). Cada linha tem um identificador aleatório da instalação
-- (não ligado a contas), versão da app, modelo do telefone, versão do Android, tipo, app do NOTHING
-- onde aconteceu, mensagem, pilha e números de desempenho. Nunca: ids de utilizador, emails, texto
-- de mensagens ou notas, localização, endereços IP (os registos de pedidos do Neon são à parte).
--
-- Caminho de escrita: a app envia para a Neon Function "diag" (db/neon/functions/diag), que insere
-- com o papel diag_writer (só INSERT). O Data API não serve para isto: pedidos sem JWT são recusados
-- com 401 e o papel anonymous exige um token do Neon Auth. O esquema diag não está exposto no Data API
-- e os papéis anonymous e authenticated não têm qualquer permissão aqui.
--
-- Leitura: só o dono da base (neondb_owner), pelas vistas diag.summary e diag.recent.

create schema if not exists diag;
revoke all on schema diag from public;

create table if not exists diag.events (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  install_id text not null check (length(install_id) between 8 and 64 and install_id ~ '^[A-Za-z0-9-]+$'),
  app_version text check (length(app_version) <= 40),
  build text check (length(build) <= 40),
  device text check (length(device) <= 120),
  android text check (length(android) <= 40),
  kind text not null check (kind in ('js_error','js_fatal','native_crash','anr','perf','screen_slow','startup','api_error')),
  module text check (length(module) <= 60),
  message text check (length(message) <= 2000),
  stack text check (length(stack) <= 8000),
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 16000))
);
create index if not exists events_install_recent on diag.events (install_id, received_at desc);
create index if not exists events_recent on diag.events (received_at desc);
revoke all on diag.events from public;

-- Papel de escrita usado pela função (sem login próprio: a função entra como dono e faz SET LOCAL ROLE).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'diag_writer') then
    create role diag_writer nologin;
  end if;
end $$;
grant diag_writer to neondb_owner with set true, inherit false;
grant usage on schema diag to diag_writer;
grant insert (install_id, app_version, build, device, android, kind, module, message, stack, data) on diag.events to diag_writer;

-- RLS ligada com uma única política de inserção: nem diag_writer nem ninguém lê linhas pela API.
alter table diag.events enable row level security;
drop policy if exists diag_insert_only on diag.events;
create policy diag_insert_only on diag.events for insert to diag_writer with check (true);

-- Limite de ritmo: no máximo 60 eventos por instalação em 10 minutos e 3000 por hora no total.
-- O que passa do limite é descartado em silêncio (a app não precisa de saber).
create or replace function diag.rate_limit() returns trigger
language plpgsql security definer set search_path = pg_catalog, diag as $$
begin
  if (select count(*) from diag.events
      where install_id = new.install_id and received_at > now() - interval '10 minutes') >= 60 then
    return null;
  end if;
  if (select count(*) from diag.events where received_at > now() - interval '1 hour') >= 3000 then
    return null;
  end if;
  new.id := gen_random_uuid();
  new.received_at := now();
  return new;
end $$;
revoke all on function diag.rate_limit() from public;
drop trigger if exists events_rate_limit on diag.events;
create trigger events_rate_limit before insert on diag.events for each row execute function diag.rate_limit();

-- Retenção: apaga eventos com mais de 30 dias. A função chama-a de vez em quando.
create or replace function diag.prune() returns integer
language sql security definer set search_path = pg_catalog, diag as $$
  with gone as (delete from diag.events where received_at < now() - interval '30 days' returning 1)
  select count(*)::int from gone
$$;
revoke all on function diag.prune() from public;
grant execute on function diag.prune() to diag_writer;

-- Vistas de leitura (só o dono).
create or replace view diag.summary as
  select kind, coalesce(module, '') as module, coalesce(app_version, '') as app_version,
         count(*) as events, count(distinct install_id) as installs,
         min(received_at) as first_seen, max(received_at) as last_seen
  from diag.events
  where received_at > now() - interval '7 days'
  group by 1, 2, 3
  order by events desc;

create or replace view diag.recent as
  select received_at, kind, module, app_version, build, device, android, message, left(stack, 1200) as stack, data, install_id
  from diag.events
  order by received_at desc
  limit 200;

revoke all on diag.summary, diag.recent from public;
