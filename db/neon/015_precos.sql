-- 015_precos.sql: preços da comunidade, listas dos comerciantes e anúncios de imóveis dos Mapas (apps/mapas,
-- docs/MAPAS.md, Procurar para comprar). Projecto Neon "FDAIE" (Postgres 18), base de dados neondb, ramo principal.
-- NÃO APLICADA: aplicar só com a aprovação do Rui, depois de 001_chat.sql (Neon Auth). Não depende de 014.
-- Depois de aplicar: publicar a função db/neon/functions/precos (também por aprovar) com a variável PRECOS_SAL.
--
-- O que o servidor guarda, e só isto:
-- * relatos de preço: produto (id do dicionário), preço pago, quantidade, unidade, preço por kg, litro ou unidade,
--   lugar do OpenStreetMap, posição da loja arredondada a 4 casas (cerca de 10 m), dia (sem hora) e o autor como
--   H(PRECOS_SAL, conta): um id anónimo e estável que serve para contar pessoas distintas e para a moderação. Sem
--   nome, telefone, correio, aparelho nem fotografia (a fotografia da etiqueta fica no telefone);
-- * listas dos comerciantes (formato em docs/MAPAS.md), em revisão até alguém as aprovar na consola;
-- * anúncios de imóveis feitos pelo proprietário ou com autorização dele, em revisão, com a posição pública
--   arredondada a cerca de 110 m salvo escolha do proprietário, expiram ao fim de 60 dias;
-- * denúncias (autor anónimo, motivo, data) e a quota diária H(sal do dia, tipo, conta), apagada ao fim de 2 dias.
-- Publicação: um preço por lugar só aparece com 3 ou mais pessoas distintas (K_PRECOS de precos.ts), depois de tirar
-- os atípicos pelo desvio absoluto mediano (igual a precos.ts e py/mapas/mapas/precos.py). Só relatos dos últimos
-- 30 dias; sem recentes, os dos últimos 180 marcados como antigos. Aqui a idade conta-se em dias, no telefone em ms.

begin;

create schema if not exists precos;
revoke all on schema precos from public;

create table if not exists precos.relatos (
  id uuid primary key default gen_random_uuid(),
  produto text not null check (produto ~ '^[a-z0-9-]{2,40}$'),
  preco numeric(14, 2) not null check (preco > 0 and preco <= 10000000),
  quantidade numeric(10, 3) not null check (quantidade > 0 and quantidade <= 1000),
  unidade text not null check (unidade in ('kg', 'g', 'l', 'ml', 'un')),
  base text not null check (base in ('kg', 'l', 'un')),
  preco_base numeric(14, 2) not null check (preco_base > 0),
  lugar text not null check (lugar ~ '^[nwr][0-9]{1,12}$'),
  lat numeric(7, 4) not null check (lat between -90 and 90),
  lon numeric(8, 4) not null check (lon between -180 and 180),
  dia date not null,
  autor text not null check (autor ~ '^[0-9a-f]{64}$'),
  estado text not null default 'visivel' check (estado in ('visivel', 'oculto')),
  criado timestamptz not null default now()
);
create index if not exists relatos_produto_lugar on precos.relatos (produto, lugar, dia);
create index if not exists relatos_posicao on precos.relatos (lat, lon);
-- Uma pessoa, um preço por produto, lugar e dia (repetir substitui).
create unique index if not exists relatos_um_por_dia on precos.relatos (autor, produto, lugar, dia);

create table if not exists precos.denuncias (
  alvo uuid not null,
  tipo text not null check (tipo in ('relato', 'anuncio', 'lista')),
  autor text not null check (autor ~ '^[0-9a-f]{64}$'),
  motivo text not null check (motivo ~ '^[a-z_]{2,20}$'),
  criado timestamptz not null default now(),
  primary key (alvo, autor)
);

create table if not exists precos.listas (
  id uuid primary key default gen_random_uuid(),
  autor text not null check (autor ~ '^[0-9a-f]{64}$'),
  nome text not null check (length(nome) between 1 and 120),
  lugar text check (lugar ~ '^[nwr][0-9]{1,12}$'),
  lat numeric(7, 4) not null,
  lon numeric(8, 4) not null,
  documento jsonb not null check (jsonb_typeof(documento) = 'object' and pg_column_size(documento) <= 262144),
  actualizado date not null,
  validade date not null check (validade >= actualizado and validade <= actualizado + 31),
  estado text not null default 'em_revisao' check (estado in ('em_revisao', 'publicada', 'recusada', 'retirada')),
  criado timestamptz not null default now()
);
create index if not exists listas_posicao on precos.listas (lat, lon) where estado = 'publicada';

create table if not exists precos.anuncios (
  id uuid primary key default gen_random_uuid(),
  autor text not null check (autor ~ '^[0-9a-f]{64}$'),
  negocio text not null check (negocio in ('venda', 'arrendamento')),
  imovel text not null check (imovel in ('apartamento', 'moradia', 'terreno', 'loja', 'escritorio', 'armazem', 'quarto')),
  titulo text not null check (length(titulo) between 6 and 90),
  preco numeric(16, 2) not null check (preco > 0),
  por_mes boolean not null default false,
  quartos smallint check (quartos between 0 and 30),
  casas_banho smallint check (casas_banho between 0 and 30),
  area_m2 numeric(10, 1) check (area_m2 > 0),
  bairro text not null check (length(bairro) between 1 and 80),
  municipio text not null check (length(municipio) between 1 and 80),
  lat numeric(8, 5) not null check (lat between -90 and 90),
  lon numeric(9, 5) not null check (lon between -180 and 180),
  ponto_exacto boolean not null default false,
  descricao text not null default '' check (length(descricao) <= 2000),
  consentimento_dia date not null,
  estado text not null default 'em_revisao' check (estado in ('em_revisao', 'publicado', 'recusado', 'retirado')),
  criado timestamptz not null default now(),
  expira timestamptz not null default now() + interval '60 days'
);
create index if not exists anuncios_posicao on precos.anuncios (lat, lon) where estado = 'publicado';

create table if not exists precos.quota (
  chave text not null,
  dia date not null default current_date,
  n int not null default 0,
  primary key (chave, dia)
);

-- Agregado por produto, lugar e base: atípicos fora por MAD, k >= 3 pessoas distintas, janela de 30 ou 180 dias.
create or replace view precos.por_lugar as
  with base as (
    select produto, lugar, base, preco_base::double precision as v, autor, dia, (dia >= current_date - 30) as recente
    from precos.relatos where estado = 'visivel' and dia >= current_date - 180
  ), janela as (
    select produto, lugar, base, bool_or(recente) as tem_recente from base group by 1, 2, 3
  ), usar as (
    select b.* from base b join janela j using (produto, lugar, base) where b.recente = j.tem_recente
  ), med as (
    select produto, lugar, base, percentile_cont(0.5) within group (order by v) as m, count(*) as n from usar group by 1, 2, 3
  ), dev as (
    select u.produto, u.lugar, u.base, percentile_cont(0.5) within group (order by abs(u.v - m.m)) as mad
    from usar u join med m using (produto, lugar, base) group by 1, 2, 3
  ), lim as (
    select m.produto, m.lugar, m.base, m.m, case when m.n < 3 then null else greatest(3 * 1.4826 * d.mad, 0.2 * m.m) end as limite
    from med m join dev d using (produto, lugar, base)
  )
  select u.produto, u.lugar, u.base,
    round(min(u.v)::numeric, 2) as min, round(max(u.v)::numeric, 2) as max,
    round((percentile_cont(0.5) within group (order by u.v))::numeric, 2) as mediana,
    count(*) as n, count(distinct u.autor) as relatores, max(u.dia) as recente, not bool_or(u.recente) as antigo
  from usar u join lim l using (produto, lugar, base)
  where l.limite is null or abs(u.v - l.m) <= l.limite + 1e-9
  group by u.produto, u.lugar, u.base
  having count(distinct u.autor) >= 3;

-- ---------------------------------------------------------------------------
-- Funções da função precos (papel precos_rw). Recebem dados já validados pela função.
-- ---------------------------------------------------------------------------

create or replace function precos.quota_usar(p_chave text, p_limite int)
returns boolean language plpgsql security definer set search_path = pg_catalog, precos
as $$
declare v int;
begin
  insert into precos.quota (chave, dia, n) values (p_chave, current_date, 1)
  on conflict (chave, dia) do update set n = precos.quota.n + 1
  returning n into v;
  return v <= p_limite;
end $$;

-- Grava um relato; a mesma pessoa no mesmo produto, lugar e dia substitui o anterior.
create or replace function precos.relato_gravar(p_produto text, p_preco numeric, p_quantidade numeric, p_unidade text, p_lugar text,
  p_lat double precision, p_lon double precision, p_dia date, p_autor text)
returns uuid language plpgsql security definer set search_path = pg_catalog, precos
as $$
declare
  v uuid;
  f numeric := case p_unidade when 'g' then 0.001 when 'ml' then 0.001 else 1 end;
  b text := case when p_unidade in ('kg', 'g') then 'kg' when p_unidade in ('l', 'ml') then 'l' else 'un' end;
begin
  if p_dia > current_date + 1 or p_dia < current_date - 180 then raise exception 'dia fora do intervalo'; end if;
  insert into precos.relatos (produto, preco, quantidade, unidade, base, preco_base, lugar, lat, lon, dia, autor)
  values (p_produto, p_preco, p_quantidade, p_unidade, b, round(p_preco / (p_quantidade * f), 2), p_lugar,
    round(p_lat::numeric, 4), round(p_lon::numeric, 4), p_dia, p_autor)
  on conflict (autor, produto, lugar, dia) do update set preco = excluded.preco, quantidade = excluded.quantidade,
    unidade = excluded.unidade, base = excluded.base, preco_base = excluded.preco_base, criado = now()
  returning id into v;
  return v;
end $$;

-- Preços por lugar de um produto numa caixa (oeste, sul, este, norte), só o que já passou o k e o MAD.
create or replace function precos.lugares_ler(p_produto text, p_oeste double precision, p_sul double precision, p_este double precision, p_norte double precision)
returns table (lugar text, base text, min numeric, max numeric, mediana numeric, n bigint, relatores bigint, recente date, antigo boolean)
language sql security definer set search_path = pg_catalog, precos stable
as $$
  select p.lugar, p.base, p.min, p.max, p.mediana, p.n, p.relatores, p.recente, p.antigo
  from precos.por_lugar p
  where p.produto = p_produto and exists (
    select 1 from precos.relatos r where r.lugar = p.lugar and r.produto = p.produto
      and r.lon between p_oeste and p_este and r.lat between p_sul and p_norte)
  limit 300
$$;

-- Denúncia de um relato, de uma lista ou de um anúncio; três pessoas escondem o relato ou o anúncio até revisão.
create or replace function precos.denunciar(p_tipo text, p_alvo uuid, p_autor text, p_motivo text)
returns boolean language plpgsql security definer set search_path = pg_catalog, precos
as $$
declare k int;
begin
  insert into precos.denuncias (alvo, tipo, autor, motivo) values (p_alvo, p_tipo, p_autor, p_motivo) on conflict do nothing;
  select count(*) into k from precos.denuncias where alvo = p_alvo;
  if p_tipo = 'relato' then
    if k >= 3 then update precos.relatos set estado = 'oculto' where id = p_alvo; end if;
    return exists (select 1 from precos.relatos where id = p_alvo);
  elsif p_tipo = 'anuncio' then
    if k >= 3 then update precos.anuncios set estado = 'em_revisao' where id = p_alvo and estado = 'publicado'; end if;
    return exists (select 1 from precos.anuncios where id = p_alvo);
  end if;
  return exists (select 1 from precos.listas where id = p_alvo);
end $$;

create or replace function precos.lista_gravar(p_autor text, p_nome text, p_lugar text, p_lat double precision, p_lon double precision,
  p_documento jsonb, p_actualizado date, p_validade date)
returns uuid language plpgsql security definer set search_path = pg_catalog, precos
as $$
declare v uuid;
begin
  insert into precos.listas (autor, nome, lugar, lat, lon, documento, actualizado, validade)
  values (p_autor, p_nome, p_lugar, round(p_lat::numeric, 4), round(p_lon::numeric, 4), p_documento, p_actualizado, p_validade)
  returning id into v;
  return v;
end $$;

create or replace function precos.listas_ler(p_oeste double precision, p_sul double precision, p_este double precision, p_norte double precision)
returns table (id uuid, documento jsonb)
language sql security definer set search_path = pg_catalog, precos stable
as $$
  select l.id, l.documento from precos.listas l
  where l.estado = 'publicada' and l.validade >= current_date
    and l.lon between p_oeste and p_este and l.lat between p_sul and p_norte
  order by l.actualizado desc limit 100
$$;

create or replace function precos.anuncio_gravar(p_autor text, p_negocio text, p_imovel text, p_titulo text, p_preco numeric, p_por_mes boolean,
  p_quartos int, p_casas_banho int, p_area numeric, p_bairro text, p_municipio text, p_lat double precision, p_lon double precision,
  p_exacto boolean, p_descricao text, p_consentimento date)
returns uuid language plpgsql security definer set search_path = pg_catalog, precos
as $$
declare v uuid;
begin
  insert into precos.anuncios (autor, negocio, imovel, titulo, preco, por_mes, quartos, casas_banho, area_m2, bairro, municipio, lat, lon,
    ponto_exacto, descricao, consentimento_dia)
  values (p_autor, p_negocio, p_imovel, p_titulo, p_preco, p_por_mes, p_quartos, p_casas_banho, p_area, p_bairro, p_municipio,
    round(p_lat::numeric, 5), round(p_lon::numeric, 5), p_exacto, p_descricao, p_consentimento)
  returning id into v;
  return v;
end $$;

-- Anúncios publicados e válidos numa caixa; a posição sai arredondada a 3 casas salvo escolha do proprietário.
create or replace function precos.anuncios_ler(p_oeste double precision, p_sul double precision, p_este double precision, p_norte double precision,
  p_negocio text, p_preco_max numeric, p_quartos_min int)
returns table (id uuid, negocio text, imovel text, titulo text, preco numeric, por_mes boolean, quartos smallint, casas_banho smallint,
  area_m2 numeric, bairro text, municipio text, lat double precision, lon double precision, descricao text, criado timestamptz, expira timestamptz)
language sql security definer set search_path = pg_catalog, precos stable
as $$
  select a.id, a.negocio, a.imovel, a.titulo, a.preco, a.por_mes, a.quartos, a.casas_banho, a.area_m2, a.bairro, a.municipio,
    (case when a.ponto_exacto then a.lat else round(a.lat, 3) end)::double precision,
    (case when a.ponto_exacto then a.lon else round(a.lon, 3) end)::double precision,
    a.descricao, a.criado, a.expira
  from precos.anuncios a
  where a.estado = 'publicado' and a.expira > now()
    and a.lon between p_oeste and p_este and a.lat between p_sul and p_norte
    and (p_negocio is null or a.negocio = p_negocio) and (p_preco_max is null or a.preco <= p_preco_max)
    and (p_quartos_min is null or coalesce(a.quartos, 0) >= p_quartos_min)
  order by a.preco limit 200
$$;

-- Moderação: só na consola da Neon, com o dono da base de dados (não é dada ao papel da função).
create or replace function precos.moderar(p_tipo text, p_id uuid, p_estado text)
returns boolean language plpgsql security definer set search_path = pg_catalog, precos
as $$
begin
  if p_tipo = 'relato' then update precos.relatos set estado = p_estado where id = p_id;
  elsif p_tipo = 'lista' then update precos.listas set estado = p_estado where id = p_id;
  elsif p_tipo = 'anuncio' then update precos.anuncios set estado = p_estado where id = p_id;
  else return false; end if;
  return found;
end $$;

-- Limpeza diária: relatos com mais de 180 dias, quotas com mais de 2 dias, listas caducadas há 30 dias, anúncios
-- expirados há 30 dias e as denúncias do que já saiu.
create or replace function precos.limpar()
returns void language sql security definer set search_path = pg_catalog, precos
as $$
  delete from precos.relatos where dia < current_date - 180;
  delete from precos.quota where dia < current_date - 2;
  delete from precos.listas where validade < current_date - 30;
  delete from precos.anuncios where expira < now() - interval '30 days';
  delete from precos.denuncias d where not exists (select 1 from precos.relatos r where r.id = d.alvo)
    and not exists (select 1 from precos.anuncios a where a.id = d.alvo) and not exists (select 1 from precos.listas l where l.id = d.alvo);
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'precos_rw') then
    create role precos_rw nologin;
  end if;
end $$;
revoke all on all tables in schema precos from public, precos_rw;
revoke all on all functions in schema precos from public;
grant usage on schema precos to precos_rw;
grant execute on function precos.quota_usar(text, int),
  precos.relato_gravar(text, numeric, numeric, text, text, double precision, double precision, date, text),
  precos.lugares_ler(text, double precision, double precision, double precision, double precision),
  precos.denunciar(text, uuid, text, text),
  precos.lista_gravar(text, text, text, double precision, double precision, jsonb, date, date),
  precos.listas_ler(double precision, double precision, double precision, double precision),
  precos.anuncio_gravar(text, text, text, text, numeric, boolean, int, int, numeric, text, text, double precision, double precision, boolean, text, date),
  precos.anuncios_ler(double precision, double precision, double precision, double precision, text, numeric, int),
  precos.limpar() to precos_rw;
grant precos_rw to neondb_owner with set true, inherit false;

commit;
