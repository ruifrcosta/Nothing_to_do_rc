-- NOTHING, Família: famílias, convites, consentimentos e dados partilhados cifrados ponta a ponta.
-- Projecto Neon "FDAIE" (Postgres 18), base de dados neondb. Aplicar depois de 001_chat.sql e 006_e2e_telefone.sql.
-- APLICAR SÓ COM A APROVAÇÃO DO RUI. Depois de aplicar: Consola, Data API, Refresh schema cache.
-- Número 012 porque 010 e 011 estão reservados por outros trabalhos em curso; não depende deles.
--
-- Enquanto este ficheiro não for aplicado, a app Família mostra "O servidor ainda não tem a Família" e não envia nada.
--
-- O que o servidor guarda (docs/FAMILIA.md, secção O que o servidor vê):
-- * quem pertence a que família e com que papel (organizador, adulto, criança), quando entrou e saiu, e a chave
--   pública da Família de cada um;
-- * o estado do consentimento de cada membro por função (aceite, recusado, pausado), escrito só pelo próprio membro;
-- * os dados partilhados só cifrados (family_items.ct, envelope fam1 de packages/services/familia/cripto.ts), com o
--   tipo (kind), quem enviou e quando. Sem localização, nomes de apps, textos ou nomes de lugares em claro;
-- * o resumo SHA-512 do segredo de cada convite (nunca o segredo), apagado depois de usado ou expirado.
--
-- Regras que o servidor faz cumprir, mesmo que uma app modificada tente outra coisa:
-- * só o próprio membro escreve o seu consentimento; a um adulto só se aplicam funções de adulto;
-- * localização, bateria, uso e avisos de lugares só entram se o remetente tiver essa função aceite e não em pausa;
-- * políticas, decisões, lugares e pedidos de localização só de organizador ou adulto; pedidos de autorização só de
--   crianças;
-- * cada membro só lê o que foi enviado depois de entrar, e nada depois de sair;
-- * a localização expira ao fim dos dias de retenção da família (7 por omissão, de 1 a 30); a bateria em 2 dias, o
--   uso em 3, o resto em 30. Sair apaga os dados enviados pelo próprio membro.

begin;

create extension if not exists pgcrypto;

create schema if not exists familia_private;
revoke all on schema familia_private from public;

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  created_by text not null default auth.user_id() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  retention_days int not null default 7 check (retention_days between 1 and 30)
);

create table if not exists public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('organizador', 'adulto', 'crianca')),
  status text not null default 'activo' check (status in ('activo', 'saiu')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  -- Chave pública X25519 da Família desta pessoa (Base64). Escrita só pela própria, por family_publish_key.
  public_key text check (public_key is null or public_key ~ '^[A-Za-z0-9+/]{43}=$'),
  primary key (family_id, user_id)
);
create index if not exists family_members_user on public.family_members (user_id) where status = 'activo';

create table if not exists familia_private.invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{128}$'),
  role text not null check (role in ('adulto', 'crianca')),
  created_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.family_consents (
  family_id uuid not null,
  user_id text not null default auth.user_id(),
  feature text not null check (feature in ('localizacao', 'bateria', 'lugares', 'checkin', 'uso', 'limites', 'deitar', 'filtro', 'aprovacoes')),
  -- "pedido" não existe aqui: os pedidos dos responsáveis viajam cifrados (kind proposta).
  state text not null check (state in ('nao_pedido', 'aceite', 'recusado', 'pausado', 'terminado')),
  paused_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (family_id, user_id, feature),
  foreign key (family_id, user_id) references public.family_members (family_id, user_id) on delete cascade
);

create table if not exists public.family_items (
  id bigint generated always as identity primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  sender_id text not null default auth.user_id(),
  kind text not null check (kind in ('loc', 'bat', 'uso', 'checkin', 'sos', 'pedido', 'decisao', 'politica', 'lugar', 'alerta', 'pedir_loc', 'pedir_checkin', 'proposta', 'familia')),
  ct text not null check (char_length(ct) between 16 and 65536 and left(ct, 5) = 'fam1:'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists family_items_feed on public.family_items (family_id, id);
create index if not exists family_items_expiry on public.family_items (expires_at);
create index if not exists family_items_rate on public.family_items (sender_id, created_at);

-- ---------------------------------------------------------------------------
-- 2. Funções auxiliares (SECURITY DEFINER com search_path fixo, como em 001_chat.sql)
-- ---------------------------------------------------------------------------

create or replace function public.is_family_member(fam uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (select 1 from public.family_members m where m.family_id = fam and m.user_id = auth.user_id() and m.status = 'activo')
$$;

create or replace function public.family_role(fam uuid) returns text
language sql stable security definer set search_path = pg_catalog, public
as $$
  select m.role from public.family_members m where m.family_id = fam and m.user_id = auth.user_id() and m.status = 'activo'
$$;

create or replace function public.family_joined_at(fam uuid) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public
as $$
  select m.joined_at from public.family_members m where m.family_id = fam and m.user_id = auth.user_id() and m.status = 'activo'
$$;

-- Duas pessoas activas na mesma família (para lerem o perfil e a chave pública uma da outra).
create or replace function public.shares_family(other text) returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.family_members a join public.family_members b on b.family_id = a.family_id
    where a.user_id = auth.user_id() and a.status = 'activo' and b.user_id = other and b.status = 'activo'
  )
$$;

create or replace function familia_private.consent_active(fam uuid, uid text, feat text) returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.family_consents c
    where c.family_id = fam and c.user_id = uid and c.feature = feat
      and (c.state = 'aceite' or (c.state = 'pausado' and c.paused_until is not null and c.paused_until <= now()))
  )
$$;

-- ---------------------------------------------------------------------------
-- 3. Gatilhos
-- ---------------------------------------------------------------------------

create or replace function familia_private.consents_before_write() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  r text;
begin
  new.user_id := auth.user_id();
  new.updated_at := now();
  r := public.family_role(new.family_id);
  if r is null then raise exception 'not_member' using errcode = '42501'; end if;
  if r <> 'crianca' and new.feature not in ('localizacao', 'bateria', 'lugares', 'checkin') then
    raise exception 'feature_not_for_adults' using errcode = '23514';
  end if;
  if new.state <> 'pausado' then new.paused_until := null; end if;
  if new.paused_until is not null and new.paused_until > now() + interval '7 days' then
    raise exception 'pause_too_long' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists family_consents_before_write on public.family_consents;
create trigger family_consents_before_write before insert or update on public.family_consents
  for each row execute function familia_private.consents_before_write();

create or replace function familia_private.items_before_insert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  r text;
  days int;
  recent int;
begin
  new.sender_id := auth.user_id();
  new.created_at := now();
  r := public.family_role(new.family_id);
  if r is null then raise exception 'not_member' using errcode = '42501'; end if;
  if new.kind in ('decisao', 'politica', 'lugar', 'pedir_loc', 'pedir_checkin', 'proposta', 'familia') and r = 'crianca' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if new.kind = 'pedido' and r <> 'crianca' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if new.kind = 'familia' and r <> 'organizador' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if (new.kind = 'loc' and not familia_private.consent_active(new.family_id, new.sender_id, 'localizacao'))
    or (new.kind = 'bat' and not familia_private.consent_active(new.family_id, new.sender_id, 'bateria'))
    or (new.kind = 'uso' and not familia_private.consent_active(new.family_id, new.sender_id, 'uso'))
    or (new.kind = 'alerta' and not (familia_private.consent_active(new.family_id, new.sender_id, 'lugares')
                                     and familia_private.consent_active(new.family_id, new.sender_id, 'localizacao'))) then
    raise exception 'no_consent' using errcode = '42501';
  end if;
  -- Limite: 400 envios por hora por pessoa (uma posição a cada 10 minutos usa 6).
  select count(*) into recent from public.family_items i where i.sender_id = new.sender_id and i.created_at > now() - interval '1 hour';
  if recent >= 400 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  select f.retention_days into days from public.families f where f.id = new.family_id;
  new.expires_at := now() + case
    when new.kind in ('loc', 'alerta', 'sos') then make_interval(days => coalesce(days, 7))
    when new.kind = 'bat' then interval '2 days'
    when new.kind = 'uso' then interval '3 days'
    else interval '30 days' end;
  -- Limpeza aos poucos: até 50 linhas expiradas em cada envio.
  delete from public.family_items where id in (select id from public.family_items where expires_at < now() limit 50);
  delete from familia_private.invites where expires_at < now();
  return new;
end $$;

drop trigger if exists family_items_before_insert on public.family_items;
create trigger family_items_before_insert before insert on public.family_items
  for each row execute function familia_private.items_before_insert();

-- ---------------------------------------------------------------------------
-- 4. Segurança ao nível das linhas
-- ---------------------------------------------------------------------------

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_consents enable row level security;
alter table public.family_items enable row level security;

drop policy if exists families_select on public.families;
create policy families_select on public.families for select to authenticated using (public.is_family_member(id));

drop policy if exists family_members_select on public.family_members;
create policy family_members_select on public.family_members for select to authenticated
  using (public.is_family_member(family_id) or user_id = (select auth.user_id()));

drop policy if exists family_consents_select on public.family_consents;
create policy family_consents_select on public.family_consents for select to authenticated using (public.is_family_member(family_id));
drop policy if exists family_consents_insert on public.family_consents;
create policy family_consents_insert on public.family_consents for insert to authenticated
  with check (user_id = (select auth.user_id()) and public.is_family_member(family_id));
drop policy if exists family_consents_update on public.family_consents;
create policy family_consents_update on public.family_consents for update to authenticated
  using (user_id = (select auth.user_id())) with check (user_id = (select auth.user_id()) and public.is_family_member(family_id));

drop policy if exists family_items_select on public.family_items;
create policy family_items_select on public.family_items for select to authenticated
  using (public.is_family_member(family_id) and created_at >= public.family_joined_at(family_id) and expires_at > now());
drop policy if exists family_items_insert on public.family_items;
create policy family_items_insert on public.family_items for insert to authenticated
  with check (sender_id = (select auth.user_id()) and public.is_family_member(family_id));
drop policy if exists family_items_delete on public.family_items;
create policy family_items_delete on public.family_items for delete to authenticated using (sender_id = (select auth.user_id()));

-- Perfis (o nome): também entre pessoas da mesma família (antes só entre quem partilha uma conversa).
-- As chaves da Família ficam em family_members.public_key; device_keys das Conversas não muda.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.user_id()) or public.shares_conversation(id) or public.shares_family(id));

grant select on public.families, public.family_members, public.family_consents, public.family_items to authenticated;
grant insert (family_id, feature, state, paused_until) on public.family_consents to authenticated;
grant update (state, paused_until) on public.family_consents to authenticated;
grant insert (family_id, kind, ct) on public.family_items to authenticated;
grant delete on public.family_items to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Funções chamadas pela app (Data API, /rpc/...)
-- ---------------------------------------------------------------------------

-- Cria uma família com quem chama como organizador. No máximo 3 famílias organizadas por pessoa.
create or replace function public.family_create() returns uuid
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  fid uuid;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no_profile' using errcode = 'P0001'; end if;
  if (select count(*) from public.family_members where user_id = uid and role = 'organizador' and status = 'activo') >= 3 then
    raise exception 'too_many_families' using errcode = 'P0001';
  end if;
  insert into public.families (created_by) values (uid) returning id into fid;
  insert into public.family_members (family_id, user_id, role) values (fid, uid, 'organizador');
  return fid;
end $$;

-- Guarda um convite (só o resumo do segredo). Só o organizador convida; no máximo 20 convites abertos por família.
create or replace function public.family_invite_create(p_family uuid, p_token_hash text, p_role text, p_minutes int default 2880) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  exp timestamptz := now() + make_interval(mins => least(greatest(coalesce(p_minutes, 2880), 10), 10080));
begin
  if public.family_role(p_family) is distinct from 'organizador' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_role not in ('adulto', 'crianca') then raise exception 'bad_role' using errcode = '23514'; end if;
  delete from familia_private.invites where expires_at < now();
  if (select count(*) from familia_private.invites where family_id = p_family) >= 20 then raise exception 'too_many_invites' using errcode = 'P0001'; end if;
  insert into familia_private.invites (family_id, token_hash, role, created_by, expires_at) values (p_family, lower(p_token_hash), p_role, auth.user_id(), exp);
  return exp;
end $$;

-- Entra com um convite. O segredo é conferido pelo resumo e apagado (uso único). No máximo 12 pessoas activas.
create or replace function public.family_join(p_family uuid, p_token text) returns text
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  inv familia_private.invites%rowtype;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no_profile' using errcode = 'P0001'; end if;
  select * into inv from familia_private.invites
    where family_id = p_family and token_hash = encode(digest(coalesce(p_token, ''), 'sha512'), 'hex') and expires_at > now()
    for update;
  if not found then raise exception 'invite_invalid' using errcode = 'P0001'; end if;
  if exists (select 1 from public.family_members where family_id = p_family and user_id = uid and status = 'activo') then
    delete from familia_private.invites where id = inv.id;
    return (select role from public.family_members where family_id = p_family and user_id = uid);
  end if;
  if (select count(*) from public.family_members where family_id = p_family and status = 'activo') >= 12 then
    raise exception 'family_full' using errcode = 'P0001';
  end if;
  insert into public.family_members (family_id, user_id, role, status, joined_at, left_at)
    values (p_family, uid, inv.role, 'activo', now(), null)
    on conflict (family_id, user_id) do update set role = excluded.role, status = 'activo', joined_at = now(), left_at = null, public_key = null;
  delete from public.family_consents where family_id = p_family and user_id = uid;
  delete from familia_private.invites where id = inv.id;
  return inv.role;
end $$;

-- Sai da família: estado "saiu", consentimentos terminados (ficam visíveis aos responsáveis) e dados próprios apagados.
-- Se o organizador sai, o adulto mais antigo passa a organizador; sem adultos, a família é apagada.
create or replace function public.family_leave(p_family uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  r text := public.family_role(p_family);
  heir text;
begin
  if r is null then return; end if;
  update public.family_consents set state = 'terminado', paused_until = null, updated_at = now() where family_id = p_family and user_id = uid;
  update public.family_members set status = 'saiu', left_at = now() where family_id = p_family and user_id = uid;
  delete from public.family_items where family_id = p_family and sender_id = uid;
  if r = 'organizador' then
    select user_id into heir from public.family_members where family_id = p_family and status = 'activo' and role = 'adulto' order by joined_at limit 1;
    if heir is null then delete from public.families where id = p_family;
    else update public.family_members set role = 'organizador' where family_id = p_family and user_id = heir; end if;
  end if;
end $$;

-- O organizador retira alguém da família (nunca a si próprio). Os dados dessa pessoa são apagados.
create or replace function public.family_remove_member(p_family uuid, p_user text) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if public.family_role(p_family) is distinct from 'organizador' or p_user = auth.user_id() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.family_consents set state = 'terminado', paused_until = null, updated_at = now() where family_id = p_family and user_id = p_user;
  update public.family_members set status = 'saiu', left_at = now() where family_id = p_family and user_id = p_user;
  delete from public.family_items where family_id = p_family and sender_id = p_user;
end $$;

-- Publica a chave pública da Família de quem chama em todas as famílias onde está activo.
create or replace function public.family_publish_key(p_key text) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if p_key is null or p_key !~ '^[A-Za-z0-9+/]{43}=$' then raise exception 'bad_key' using errcode = '23514'; end if;
  update public.family_members set public_key = p_key where user_id = auth.user_id() and status = 'activo';
end $$;

-- O próprio membro muda o seu consentimento (o gatilho confere o papel e fixa user_id = quem chama).
-- "terminado" só por family_leave ou family_remove_member.
create or replace function public.family_set_consent(p_family uuid, p_feature text, p_state text, p_until timestamptz default null) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if not public.is_family_member(p_family) then raise exception 'not_member' using errcode = '42501'; end if;
  if p_state not in ('nao_pedido', 'aceite', 'recusado', 'pausado') then raise exception 'bad_state' using errcode = '23514'; end if;
  insert into public.family_consents (family_id, user_id, feature, state, paused_until)
    values (p_family, auth.user_id(), p_feature, p_state, case when p_state = 'pausado' then p_until end)
    on conflict (family_id, user_id, feature) do update set state = excluded.state, paused_until = excluded.paused_until;
end $$;

create or replace function public.family_set_retention(p_family uuid, p_days int) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if public.family_role(p_family) is distinct from 'organizador' then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.families set retention_days = least(greatest(p_days, 1), 30) where id = p_family;
end $$;

-- Para agendar (por exemplo com pg_cron, se existir): apaga o que expirou.
create or replace function public.family_purge_expired() returns int
language sql security definer set search_path = pg_catalog, public
as $$
  with d as (delete from public.family_items where expires_at < now() returning 1) select count(*)::int from d
$$;

revoke all on function public.is_family_member(uuid), public.family_role(uuid), public.family_joined_at(uuid), public.shares_family(text),
  familia_private.consent_active(uuid, text, text), familia_private.consents_before_write(), familia_private.items_before_insert(),
  public.family_create(), public.family_invite_create(uuid, text, text, int), public.family_join(uuid, text), public.family_leave(uuid),
  public.family_remove_member(uuid, text), public.family_set_consent(uuid, text, text, timestamptz), public.family_set_retention(uuid, int),
  public.family_publish_key(text), public.family_purge_expired()
  from public, anonymous;
grant execute on function public.is_family_member(uuid), public.family_role(uuid), public.family_joined_at(uuid), public.shares_family(text),
  public.family_create(), public.family_invite_create(uuid, text, text, int), public.family_join(uuid, text), public.family_leave(uuid),
  public.family_remove_member(uuid, text), public.family_set_consent(uuid, text, text, timestamptz), public.family_set_retention(uuid, int),
  public.family_publish_key(text)
  to authenticated;

commit;
