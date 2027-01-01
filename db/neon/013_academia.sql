-- 013_academia.sql: perfis, rondas, resultados, classificações e rankings da Academia FDAIE (apps/academia,
-- docs/ACADEMIA.md). Projecto Neon "FDAIE" (Postgres 18), base de dados neondb, ramo principal.
-- NÃO APLICADA: aplicar só com a aprovação do Rui, depois de 001_chat.sql (Neon Auth e auth.user_id()).
-- Número 013: 010 está reservado por outro trabalho e 011 e 012 já existem. Não depende de 010, 011 nem 012.
-- Depois de aplicar: Consola, Data API, Refresh schema cache; publicar a função db/neon/functions/academia.
--
-- O que o servidor guarda, e só isto:
-- * a alcunha que a pessoa escolhe (nunca o nome nem o email), se aparece nos rankings públicos e um código de
--   amigo; os amigos que juntou por código;
-- * cada ronda emitida (jogo, nível, semente, versão dos pacotes, hora) e, depois de validada, os pontos, a nota e os
--   pontos por competência; a classificação Glicko-2 de cada jogo. Nenhuma resposta, texto ou explicação.
--
-- Regras que o servidor faz cumprir, mesmo que uma app modificada tente outra coisa:
-- * pontos só entram pela função academia (papel academia_rw), que recalcula a pontuação a partir da semente;
-- * cada ronda serve uma vez, expira em 30 minutos e não pode terminar abaixo do tempo mínimo;
-- * no máximo 40 rondas por hora e 300 por dia por pessoa;
-- * os rankings só mostram alcunhas de perfis públicos, ou de amigos no ranking de amigos;
-- * apagar o perfil apaga rondas, resultados, classificações e amizades.

begin;

create schema if not exists academia;
revoke all on schema academia from public;

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------

create table if not exists academia.perfis (
  user_id text primary key,
  alcunha text not null check (alcunha ~ '^[A-Za-zÀ-ÿ0-9_. -]{3,20}$'),
  publico boolean not null default true,
  codigo text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  criado timestamptz not null default now()
);
create unique index if not exists perfis_alcunha on academia.perfis (lower(alcunha));

create table if not exists academia.amigos (
  user_id text not null references academia.perfis(user_id) on delete cascade,
  amigo_id text not null references academia.perfis(user_id) on delete cascade,
  criado timestamptz not null default now(),
  primary key (user_id, amigo_id),
  check (user_id <> amigo_id)
);

create table if not exists academia.rondas (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references academia.perfis(user_id) on delete cascade,
  jogo text not null check (jogo in ('compat', 'arq', 'agentes', 'diag', 'raciocinio', 'nback')),
  nivel smallint not null check (nivel between 1 and 5),
  semente text not null check (semente ~ '^[0-9a-f]{32}$'),
  versao text not null check (char_length(versao) between 3 and 80),
  emitida timestamptz not null default now(),
  usada boolean not null default false
);
create index if not exists rondas_user_emitida on academia.rondas (user_id, emitida desc);

create table if not exists academia.resultados (
  id bigint generated always as identity primary key,
  ronda_id uuid not null unique references academia.rondas(id) on delete cascade,
  user_id text not null references academia.perfis(user_id) on delete cascade,
  jogo text not null,
  pontos integer not null check (pontos between 0 and 2000),
  nota smallint not null check (nota between 0 and 100),
  certas smallint not null check (certas >= 0),
  total smallint not null check (total >= 0 and certas <= total),
  por_competencia jsonb not null default '{}'::jsonb,
  -- Segunda-feira da semana ISO, em Luanda (UTC+1), para o ranking semanal.
  semana date not null default date_trunc('week', now() at time zone 'Africa/Luanda')::date,
  criado timestamptz not null default now()
);
create index if not exists resultados_semana on academia.resultados (semana, user_id);
create index if not exists resultados_user on academia.resultados (user_id, criado desc);

create table if not exists academia.classificacoes (
  user_id text not null references academia.perfis(user_id) on delete cascade,
  jogo text not null,
  r double precision not null,
  rd double precision not null,
  vol double precision not null,
  jogos integer not null default 0,
  actualizada timestamptz not null default now(),
  primary key (user_id, jogo)
);
create index if not exists classificacoes_jogo on academia.classificacoes (jogo, r desc);

-- ---------------------------------------------------------------------------
-- 2. Funções da função academia (papel academia_rw). Recebem o user_id já verificado pelo JWT.
-- ---------------------------------------------------------------------------

create or replace function academia.ronda_emitir(p_user text, p_jogo text, p_nivel int, p_semente text, p_versao text)
returns table (id text, user_id text, jogo text, nivel int, semente text, versao text, emitida timestamptz, usada boolean)
language plpgsql security definer set search_path = pg_catalog, academia
as $$
declare
  n_hora int;
  n_dia int;
begin
  if not exists (select 1 from academia.perfis p where p.user_id = p_user) then
    return query select 'sem-perfil'::text, null::text, null::text, null::int, null::text, null::text, null::timestamptz, null::boolean;
    return;
  end if;
  select count(*) filter (where r.emitida > now() - interval '1 hour'), count(*) into n_hora, n_dia
    from academia.rondas r where r.user_id = p_user and r.emitida > now() - interval '1 day';
  if n_hora >= 40 or n_dia >= 300 then
    return query select null::text, null::text, null::text, null::int, null::text, null::text, null::timestamptz, null::boolean;
    return;
  end if;
  return query
    insert into academia.rondas as r (user_id, jogo, nivel, semente, versao)
    values (p_user, p_jogo, p_nivel, p_semente, p_versao)
    returning r.id::text, r.user_id, r.jogo, r.nivel::int, r.semente, r.versao, r.emitida, r.usada;
end $$;

create or replace function academia.ronda_ler(p_user text, p_id uuid)
returns table (id text, user_id text, jogo text, nivel int, semente text, versao text, emitida timestamptz, usada boolean)
language sql stable security definer set search_path = pg_catalog, academia
as $$
  select r.id::text, r.user_id, r.jogo, r.nivel::int, r.semente, r.versao, r.emitida, r.usada
  from academia.rondas r where r.id = p_id and r.user_id = p_user
$$;

create or replace function academia.classificacao_ler(p_user text, p_jogo text)
returns table (r double precision, rd double precision, vol double precision)
language sql stable security definer set search_path = pg_catalog, academia
as $$
  select c.r, c.rd, c.vol from academia.classificacoes c where c.user_id = p_user and c.jogo = p_jogo
$$;

-- Marca a ronda como usada e grava o resultado e a classificação numa só transacção. O prazo de 30 minutos volta
-- a ser verificado aqui, pela hora da base de dados; o tempo mínimo verifica-o a função academia.
create or replace function academia.resultado_gravar(
  p_user text, p_ronda uuid, p_pontos int, p_nota int, p_certas int, p_total int, p_por jsonb,
  p_r double precision, p_rd double precision, p_vol double precision
) returns boolean
language plpgsql security definer set search_path = pg_catalog, academia
as $$
declare
  g academia.rondas;
begin
  update academia.rondas r set usada = true
    where r.id = p_ronda and r.user_id = p_user and not r.usada and r.emitida > now() - interval '30 minutes'
    returning * into g;
  if not found then return false; end if;
  if jsonb_typeof(p_por) <> 'object' or pg_column_size(p_por) > 2048 then raise exception 'bad_payload'; end if;
  insert into academia.resultados (ronda_id, user_id, jogo, pontos, nota, certas, total, por_competencia)
    values (g.id, p_user, g.jogo, p_pontos, p_nota, p_certas, p_total, p_por);
  insert into academia.classificacoes as c (user_id, jogo, r, rd, vol, jogos)
    values (p_user, g.jogo, p_r, p_rd, p_vol, 1)
    on conflict (user_id, jogo) do update set r = excluded.r, rd = excluded.rd, vol = excluded.vol, jogos = c.jogos + 1, actualizada = now();
  return true;
end $$;

-- Limpeza: rondas por usar com mais de 2 dias. Correr por uma tarefa agendada (pg_cron) ou pela função.
create or replace function academia.limpar() returns void
language sql security definer set search_path = pg_catalog, academia
as $$ delete from academia.rondas r where not r.usada and r.emitida < now() - interval '2 days' $$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'academia_rw') then
    create role academia_rw nologin;
  end if;
end $$;
revoke all on all tables in schema academia from public, academia_rw;
revoke all on all functions in schema academia from public;
grant usage on schema academia to academia_rw;
grant execute on function academia.ronda_emitir(text, text, int, text, text), academia.ronda_ler(text, uuid),
  academia.classificacao_ler(text, text), academia.resultado_gravar(text, uuid, int, int, int, int, jsonb, double precision, double precision, double precision),
  academia.limpar() to academia_rw;
-- O papel do DATABASE_URL da função (neondb_owner) passa a academia_rw só por SET ROLE, como em 011_catalogo.sql.
grant academia_rw to neondb_owner with set true, inherit false;

-- ---------------------------------------------------------------------------
-- 3. Funções para a app pelo Data API (papel authenticated, identidade pelo JWT)
-- ---------------------------------------------------------------------------

create or replace function public.academia_perfil() returns table (alcunha text, publico boolean, codigo text)
language sql stable security definer set search_path = pg_catalog, academia
as $$ select p.alcunha, p.publico, p.codigo from academia.perfis p where p.user_id = auth.user_id() $$;

create or replace function public.academia_perfil_guardar(p_alcunha text, p_publico boolean)
returns table (alcunha text, publico boolean, codigo text)
language plpgsql security definer set search_path = pg_catalog, academia
as $$
declare uid text := auth.user_id();
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_alcunha !~ '^[A-Za-zÀ-ÿ0-9_. -]{3,20}$' then raise exception 'bad_nickname'; end if;
  if exists (select 1 from academia.perfis p where lower(p.alcunha) = lower(btrim(p_alcunha)) and p.user_id <> uid) then raise exception 'nickname_taken'; end if;
  insert into academia.perfis as p (user_id, alcunha, publico) values (uid, btrim(p_alcunha), coalesce(p_publico, true))
    on conflict (user_id) do update set alcunha = excluded.alcunha, publico = excluded.publico;
  return query select p.alcunha, p.publico, p.codigo from academia.perfis p where p.user_id = uid;
end $$;

-- Apaga tudo o que a Academia guarda desta pessoa.
create or replace function public.academia_perfil_apagar() returns boolean
language plpgsql security definer set search_path = pg_catalog, academia
as $$
begin
  if auth.user_id() is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  delete from academia.perfis p where p.user_id = auth.user_id();
  return true;
end $$;

-- Junta um amigo pelo código (a amizade fica nos dois sentidos).
create or replace function public.academia_amigo_juntar(p_codigo text) returns text
language plpgsql security definer set search_path = pg_catalog, academia
as $$
declare uid text := auth.user_id(); outro academia.perfis;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from academia.perfis p where p.user_id = uid) then raise exception 'no_profile'; end if;
  select * into outro from academia.perfis p where p.codigo = upper(btrim(p_codigo));
  if not found or outro.user_id = uid then raise exception 'friend_not_found'; end if;
  if (select count(*) from academia.amigos a where a.user_id = uid) >= 100 then raise exception 'too_many_friends'; end if;
  insert into academia.amigos (user_id, amigo_id) values (uid, outro.user_id), (outro.user_id, uid) on conflict do nothing;
  return outro.alcunha;
end $$;

create or replace function public.academia_amigo_retirar(p_alcunha text) returns boolean
language sql security definer set search_path = pg_catalog, academia
as $$
  with o as (select p.user_id from academia.perfis p where lower(p.alcunha) = lower(btrim(p_alcunha)))
  delete from academia.amigos a using o
  where (a.user_id = auth.user_id() and a.amigo_id = o.user_id) or (a.user_id = o.user_id and a.amigo_id = auth.user_id())
  returning true
$$;

-- Ranking. p_tipo: 'semana' (pontos desta semana), 'global' (pontos de sempre), 'jogo' (classificação Glicko-2 do
-- jogo p_chave, só com 5 ou mais rondas), 'competencia' (pontos desta semana na competência p_chave).
-- p_amigos: só a pessoa e os seus amigos. Mostra só alcunhas; a própria linha vem sempre, mesmo fora do top.
create or replace function public.academia_ranking(p_tipo text, p_chave text default null, p_amigos boolean default false, p_limite int default 50)
returns table (posicao bigint, alcunha text, valor double precision, eu boolean)
language sql stable security definer set search_path = pg_catalog, academia
as $$
  with eu as (select auth.user_id() as uid),
  visiveis as (
    select p.user_id, p.alcunha from academia.perfis p, eu
    where p.user_id = eu.uid
       or (not p_amigos and p.publico)
       or (p_amigos and exists (select 1 from academia.amigos a where a.user_id = eu.uid and a.amigo_id = p.user_id))
  ),
  semana as (select date_trunc('week', now() at time zone 'Africa/Luanda')::date as s),
  valores as (
    select v.user_id, v.alcunha,
      case p_tipo
        when 'semana' then (select coalesce(sum(r.pontos), 0) from academia.resultados r, semana where r.user_id = v.user_id and r.semana = semana.s)
        when 'global' then (select coalesce(sum(r.pontos), 0) from academia.resultados r where r.user_id = v.user_id)
        when 'jogo' then (select c.r from academia.classificacoes c where c.user_id = v.user_id and c.jogo = p_chave and c.jogos >= 5)
        when 'competencia' then (select coalesce(sum((r.por_competencia ->> p_chave)::int), 0) from academia.resultados r, semana where r.user_id = v.user_id and r.semana = semana.s)
      end::double precision as valor
    from visiveis v
  ),
  ordenados as (
    select rank() over (order by x.valor desc) as posicao, x.alcunha, x.valor, x.user_id = (select uid from eu) as eu
    from valores x where x.valor is not null and x.valor > 0
  )
  select o.posicao, o.alcunha, round(o.valor::numeric, 0)::double precision, o.eu from ordenados o
  where o.posicao <= least(greatest(p_limite, 1), 100) or o.eu
  order by o.posicao
$$;

revoke all on function public.academia_perfil(), public.academia_perfil_guardar(text, boolean), public.academia_perfil_apagar(),
  public.academia_amigo_juntar(text), public.academia_amigo_retirar(text), public.academia_ranking(text, text, boolean, int) from public, anonymous;
grant execute on function public.academia_perfil(), public.academia_perfil_guardar(text, boolean), public.academia_perfil_apagar(),
  public.academia_amigo_juntar(text), public.academia_amigo_retirar(text), public.academia_ranking(text, text, boolean, int) to authenticated;

commit;
