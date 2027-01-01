-- 014_mapas.sql: trânsito da multidão e relatos dos Mapas (apps/mapas, docs/MAPAS.md). Projecto Neon "FDAIE"
-- (Postgres 18), base de dados neondb, ramo principal.
-- NÃO APLICADA: aplicar só com a aprovação do Rui, depois de 001_chat.sql (Neon Auth). Não depende de 010 a 013.
-- Depois de aplicar: publicar a função db/neon/functions/mapas (também por aprovar).
--
-- O que o servidor guarda, e só isto:
-- * amostras de velocidade anónimas: troço (hash de 8 hexadecimais), hora da semana, velocidade arredondada a 5 km/h,
--   chave de contagem H(token do dia, troço) e o dia. Nenhuma conta, aparelho, viagem, posição exacta nem hora ao
--   minuto. Apagadas ao fim de 56 dias;
-- * relatos: tipo, posição arredondada a cerca de 10 m, criação, validade e votos. Sem autor;
-- * quota: H(sal do dia, utilizador) e o número de envios do dia, para travar abusos. O sal muda todos os dias e
--   fica só na variável MAPAS_SAL da função; a tabela apaga-se ao fim de 2 dias.
-- Publicação: um troço e hora só aparece em mapas.transito com 5 ou mais chaves distintas (k-anonimato).

begin;

create schema if not exists mapas;
revoke all on schema mapas from public;

create table if not exists mapas.amostras (
  id bigint generated always as identity primary key,
  troco text not null check (troco ~ '^[0-9a-f]{8}$'),
  hora smallint not null check (hora between 0 and 167),
  kmh smallint not null check (kmh between 0 and 180 and kmh % 5 = 0),
  chave text not null check (chave ~ '^[0-9a-f]{8}$'),
  dia date not null default current_date
);
create unique index if not exists amostras_unica on mapas.amostras (troco, hora, chave, dia);
create index if not exists amostras_dia on mapas.amostras (dia);

create table if not exists mapas.relatos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('acidente', 'obra', 'buraco', 'controlo', 'inundacao', 'parado', 'perigo')),
  lat numeric(7, 4) not null check (lat between -90 and 90),
  lon numeric(8, 4) not null check (lon between -180 and 180),
  criado timestamptz not null default now(),
  expira timestamptz not null,
  sim int not null default 1 check (sim >= 0),
  nao int not null default 0 check (nao >= 0),
  check (expira > criado and expira <= criado + interval '31 days')
);
create index if not exists relatos_lugar on mapas.relatos (lat, lon);
create index if not exists relatos_expira on mapas.relatos (expira);

create table if not exists mapas.quota (
  chave text not null,
  dia date not null default current_date,
  n int not null default 0,
  primary key (chave, dia)
);

-- Trânsito publicado: mediana por troço e hora com k >= 5 nos últimos 56 dias.
create or replace view mapas.transito as
  select troco, hora, percentile_cont(0.5) within group (order by kmh) as kmh_mediana, count(distinct chave) as contribuicoes
  from mapas.amostras
  where dia >= current_date - 56
  group by troco, hora
  having count(distinct chave) >= 5;

-- ---------------------------------------------------------------------------
-- Funções da função mapas (papel mapas_rw). Recebem dados já validados pela função.
-- ---------------------------------------------------------------------------

-- Conta um envio na quota do dia; devolve false acima do limite.
create or replace function mapas.quota_usar(p_chave text, p_limite int)
returns boolean language plpgsql security definer set search_path = pg_catalog, mapas
as $$
declare v int;
begin
  insert into mapas.quota (chave, dia, n) values (p_chave, current_date, 1)
  on conflict (chave, dia) do update set n = mapas.quota.n + 1
  returning n into v;
  return v <= p_limite;
end $$;

-- Lote de amostras em JSON: [{troco, hora, kmh, chave}]. Repetidas no mesmo dia são ignoradas.
create or replace function mapas.amostras_gravar(p_lote jsonb)
returns int language plpgsql security definer set search_path = pg_catalog, mapas
as $$
declare v int;
begin
  insert into mapas.amostras (troco, hora, kmh, chave)
  select e->>'troco', (e->>'hora')::smallint, (e->>'kmh')::smallint, e->>'chave'
  from jsonb_array_elements(p_lote) e
  on conflict do nothing;
  get diagnostics v = row_count;
  return v;
end $$;

create or replace function mapas.transito_ler(p_trocos text[], p_hora int)
returns table (troco text, kmh double precision, contribuicoes bigint)
language sql security definer set search_path = pg_catalog, mapas stable
as $$ select t.troco, t.kmh_mediana, t.contribuicoes from mapas.transito t where t.troco = any(p_trocos) and t.hora = p_hora $$;

create or replace function mapas.relato_criar(p_tipo text, p_lat double precision, p_lon double precision, p_validade_min int)
returns uuid language plpgsql security definer set search_path = pg_catalog, mapas
as $$
declare v uuid;
begin
  insert into mapas.relatos (tipo, lat, lon, expira)
  values (p_tipo, round(p_lat::numeric, 4), round(p_lon::numeric, 4), now() + make_interval(mins => least(p_validade_min, 44640)))
  returning id into v;
  return v;
end $$;

create or replace function mapas.relato_votar(p_id uuid, p_sim boolean, p_prolongar_min int)
returns boolean language plpgsql security definer set search_path = pg_catalog, mapas
as $$
begin
  if p_sim then
    update mapas.relatos set sim = sim + 1, expira = least(greatest(expira, now() + make_interval(mins => p_prolongar_min)), criado + interval '31 days') where id = p_id and expira > now();
  else
    update mapas.relatos set nao = nao + 1 where id = p_id and expira > now();
  end if;
  return found;
end $$;

create or replace function mapas.relatos_ler(p_oeste double precision, p_sul double precision, p_este double precision, p_norte double precision)
returns table (id uuid, tipo text, lat double precision, lon double precision, criado timestamptz, expira timestamptz, sim int, nao int)
language sql security definer set search_path = pg_catalog, mapas stable
as $$
  select r.id, r.tipo, r.lat::double precision, r.lon::double precision, r.criado, r.expira, r.sim, r.nao
  from mapas.relatos r
  where r.lon between p_oeste and p_este and r.lat between p_sul and p_norte and r.expira > now() and not (r.nao >= 2 and r.nao > r.sim)
  order by r.criado desc limit 300
$$;

-- Limpeza diária (cron da Neon ou chamada da função): amostras com mais de 56 dias, relatos expirados há mais de
-- 7 dias, quotas com mais de 2 dias.
create or replace function mapas.limpar()
returns void language sql security definer set search_path = pg_catalog, mapas
as $$
  delete from mapas.amostras where dia < current_date - 56;
  delete from mapas.relatos where expira < now() - interval '7 days';
  delete from mapas.quota where dia < current_date - 2;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'mapas_rw') then
    create role mapas_rw nologin;
  end if;
end $$;
revoke all on all tables in schema mapas from public, mapas_rw;
revoke all on all functions in schema mapas from public;
grant usage on schema mapas to mapas_rw;
grant execute on function mapas.quota_usar(text, int), mapas.amostras_gravar(jsonb), mapas.transito_ler(text[], int),
  mapas.relato_criar(text, double precision, double precision, int), mapas.relato_votar(uuid, boolean, int),
  mapas.relatos_ler(double precision, double precision, double precision, double precision), mapas.limpar() to mapas_rw;
grant mapas_rw to neondb_owner with set true, inherit false;

commit;
