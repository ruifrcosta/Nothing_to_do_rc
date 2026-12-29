-- NOTHING, Conversas: anexos cifrados, estados de 24 horas, "a escrever" e leitura privada.
-- Projecto Neon "FDAIE" (Postgres 18), base de dados neondb.
-- APLICAR SÓ COM A APROVAÇÃO DO RUI, depois de 006_e2e_telefone.sql (e, de preferência, de 008).
-- Depois de aplicar: Consola, Data API, Refresh schema cache. Os anexos precisam também da função chatmedia
-- (db/neon/functions/chatmedia) e de um balde privado "conversas" no Neon Object Storage.
--
-- Enquanto este ficheiro não for aplicado, a app esconde os anexos e os estados, e "a escrever" fica desligado.
--
-- O que o servidor guarda e vê:
-- * media_objects: chave do objecto, quem o subiu, a conversa (ou "estado"), o tamanho cifrado e a hora.
--   O conteúdo está cifrado no telefone com uma chave aleatória que só vai dentro das mensagens cifradas.
--   O servidor não sabe se é uma fotografia, um vídeo ou um ficheiro.
-- * statuses: quem publicou, para quem (status_audience), quando e o envelope cifrado. Quem viu (status_views)
--   só é registado se quem vê o permitir; só o autor lê essa lista.
-- * chat_private.typing: quem está a escrever em que conversa, durante 6 segundos.
-- * chat_private.seen: até onde cada pessoa leu, quando desliga as confirmações de leitura (os outros não vêem).

begin;

create extension if not exists pgcrypto;
create schema if not exists chat_private;
revoke all on schema chat_private from public;

-- ---------------------------------------------------------------------------
-- 1. Anexos (só metadados; os bytes cifrados ficam no Object Storage)
-- ---------------------------------------------------------------------------

create table if not exists public.media_objects (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (length(key) <= 200),
  uploader text not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  size bigint not null check (size > 0 and size <= 110 * 1024 * 1024),
  ready boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '45 days'
);
create index if not exists media_objects_conv on public.media_objects (conversation_id);
create index if not exists media_objects_exp on public.media_objects (expires_at);

alter table public.media_objects enable row level security;
drop policy if exists media_objects_select on public.media_objects;
create policy media_objects_select on public.media_objects for select to authenticated
  using (uploader = (select auth.user_id()) or (conversation_id is not null and public.is_member(conversation_id)));

-- Pede autorização para subir um objecto. Devolve a chave a usar (gerada aqui, nunca escolhida pelo telefone).
create or replace function public.media_authorize_upload(p_conversation uuid, p_size bigint) returns text
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  k text;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_size is null or p_size <= 0 or p_size > 110 * 1024 * 1024 then raise exception 'too_large' using errcode = 'P0001'; end if;
  if p_conversation is not null and not public.is_member(p_conversation) then raise exception 'not_member' using errcode = '42501'; end if;
  if (select count(*) from public.media_objects where uploader = uid and created_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  k := case when p_conversation is null then 's/' || uid || '/' else 'c/' || p_conversation::text || '/' end
       || encode(gen_random_bytes(18), 'hex');
  insert into public.media_objects (key, uploader, conversation_id, size) values (k, uid, p_conversation, p_size);
  -- Objectos que nunca foram confirmados (envio cancelado) saem passada uma hora.
  delete from public.media_objects where uploader = uid and not ready and created_at < now() - interval '1 hour';
  return k;
end $$;

-- Confirma o envio (a função chatmedia confere o tamanho real no armazenamento antes de chamar).
create or replace function public.media_confirm(p_key text, p_size bigint) returns boolean
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  n int;
begin
  update public.media_objects set ready = true, size = p_size
   where key = p_key and uploader = uid and not ready and p_size > 0 and p_size <= size + 64;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- Pode ler este objecto? Membros da conversa, o próprio autor, ou o público de um estado que o usa.
create or replace function public.media_authorize_read(p_key text) returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.media_objects o
     where o.key = p_key and o.ready and o.expires_at > now()
       and (o.uploader = auth.user_id()
            or (o.conversation_id is not null and public.is_member(o.conversation_id))
            or (o.conversation_id is null and exists (
                  select 1 from public.statuses s join public.status_audience a on a.status_id = s.id
                   where p_key = any (s.media_keys) and a.user_id = auth.user_id() and s.expires_at > now())))
  )
$$;

-- Para a limpeza (só o dono da base): chaves a apagar do armazenamento.
create or replace function public.media_expired(p_limit int default 500) returns setof text
language sql security definer set search_path = pg_catalog, public
as $$
  delete from public.media_objects where id in (
    select id from public.media_objects where expires_at < now() order by expires_at limit greatest(1, least(p_limit, 5000))
  ) returning key
$$;

-- ---------------------------------------------------------------------------
-- 2. Estados de 24 horas
-- ---------------------------------------------------------------------------

create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  author_id text not null default auth.user_id() references public.profiles(id) on delete cascade,
  envelope text not null check (length(envelope) <= 65536 and envelope like 'e2e1:%'),
  media_keys text[] not null default '{}' check (cardinality(media_keys) <= 2),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists statuses_author on public.statuses (author_id, created_at);
create index if not exists statuses_exp on public.statuses (expires_at);

create table if not exists public.status_audience (
  status_id uuid not null references public.statuses(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  primary key (status_id, user_id)
);
create index if not exists status_audience_user on public.status_audience (user_id);

create table if not exists public.status_views (
  status_id uuid not null references public.statuses(id) on delete cascade,
  viewer_id text not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer_id)
);

alter table public.statuses enable row level security;
alter table public.status_audience enable row level security;
alter table public.status_views enable row level security;

drop policy if exists statuses_select on public.statuses;
create policy statuses_select on public.statuses for select to authenticated
  using (expires_at > now() and (author_id = (select auth.user_id())
         or exists (select 1 from public.status_audience a where a.status_id = id and a.user_id = (select auth.user_id()))));
drop policy if exists statuses_delete on public.statuses;
create policy statuses_delete on public.statuses for delete to authenticated using (author_id = (select auth.user_id()));
-- Público e vistos: sem leitura directa (só por funções).

create or replace function public.post_status(p_envelope text, p_audience text[], p_media text[]) returns uuid
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  sid uuid;
  u text;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_audience is null or cardinality(p_audience) = 0 or cardinality(p_audience) > 63 then raise exception 'invalid_audience' using errcode = 'P0001'; end if;
  if (select count(*) from public.statuses where author_id = uid and expires_at > now()) >= 30 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(coalesce(p_media, '{}')) k where not exists (
       select 1 from public.media_objects o where o.key = k and o.uploader = uid and o.conversation_id is null and o.ready)) then
    raise exception 'invalid_media' using errcode = 'P0001';
  end if;
  delete from public.statuses where expires_at < now() - interval '1 hour';
  insert into public.statuses (author_id, envelope, media_keys) values (uid, p_envelope, coalesce(p_media, '{}')) returning id into sid;
  -- Só pessoas com quem partilha uma conversa (não serve para escrever a desconhecidos).
  foreach u in array p_audience loop
    if u <> uid and public.shares_conversation(u) then
      insert into public.status_audience (status_id, user_id) values (sid, u) on conflict do nothing;
    end if;
  end loop;
  return sid;
end $$;

create or replace function public.view_status(p_status uuid) returns void
language sql security definer set search_path = pg_catalog, public
as $$
  insert into public.status_views (status_id, viewer_id)
  select s.id, auth.user_id() from public.statuses s join public.status_audience a on a.status_id = s.id
   where s.id = p_status and a.user_id = auth.user_id() and s.expires_at > now()
  on conflict do nothing
$$;

create or replace function public.status_viewers(p_status uuid) returns table (viewer_id text, viewed_at timestamptz)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select v.viewer_id, v.viewed_at from public.status_views v join public.statuses s on s.id = v.status_id
   where s.id = p_status and s.author_id = auth.user_id() order by v.viewed_at desc
$$;

-- ---------------------------------------------------------------------------
-- 3. "A escrever" e leitura privada
-- ---------------------------------------------------------------------------

create table if not exists chat_private.typing (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  until timestamptz not null,
  primary key (conversation_id, user_id)
);

create or replace function public.set_typing(conv uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  was timestamptz;
begin
  if not public.is_member(conv) then return; end if;
  select until into was from chat_private.typing where conversation_id = conv and user_id = auth.user_id();
  insert into chat_private.typing (conversation_id, user_id, until) values (conv, auth.user_id(), now() + interval '6 seconds')
  on conflict (conversation_id, user_id) do update set until = excluded.until;
  -- Avisa pelo Realtime só no início de cada vez que começa a escrever (não a cada tecla).
  if (was is null or was < now()) and to_regprocedure('chat_rt.bump(uuid)') is not null then
    perform chat_rt.bump(conv);
  end if;
end $$;

create or replace function public.typing_now(conv uuid) returns table (user_id text)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select t.user_id from chat_private.typing t
   where t.conversation_id = conv and t.until > now() and t.user_id <> auth.user_id() and public.is_member(conv)
$$;

create table if not exists chat_private.seen (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

-- Leitura privada: conta para as "por ler" de quem leu, mas os outros continuam a ver a última leitura pública.
create or replace function public.mark_seen(conv uuid) returns void
language sql security definer set search_path = pg_catalog, public
as $$
  insert into chat_private.seen (conversation_id, user_id, seen_at)
  select conv, auth.user_id(), now() where public.is_member(conv)
  on conflict (conversation_id, user_id) do update set seen_at = now()
$$;

-- Caixa de entrada: igual à de 006, com as "por ler" a partir da leitura mais recente (pública ou privada).
create or replace function public.inbox()
returns table (
  conversation_id uuid, is_group boolean, title text,
  other_id text, other_name text, other_colour smallint,
  member_count int, last_body text, last_sender_id text, last_deleted boolean,
  last_at timestamptz, unread int, blocked boolean
)
language sql stable security definer set search_path = pg_catalog, public
as $$
  with me as (select auth.user_id() as uid)
  select c.id, c.is_group, c.title,
         o.user_id, op.display_name, op.colour,
         (select count(*)::int from public.members x where x.conversation_id = c.id),
         lm.body, lm.sender_id, lm.deleted_at is not null,
         coalesce(lm.created_at, c.created_at),
         (select count(*)::int from public.messages u
           where u.conversation_id = c.id
             and u.created_at > greatest(m.last_read_at, coalesce((select s.seen_at from chat_private.seen s where s.conversation_id = c.id and s.user_id = me.uid), m.last_read_at))
             and u.sender_id <> me.uid and u.deleted_at is null
             and (u.expires_at is null or u.expires_at > now())),
         exists (select 1 from public.blocks b where b.blocker_id = me.uid and b.blocked_id = o.user_id)
    from me
    join public.members m on m.user_id = me.uid
    join public.conversations c on c.id = m.conversation_id
    left join lateral (
      select x.user_id from public.members x
       where x.conversation_id = c.id and x.user_id <> me.uid and not c.is_group limit 1
    ) o on true
    left join public.profiles op on op.id = o.user_id
    left join lateral (
      select z.body, z.sender_id, z.created_at, z.deleted_at from public.messages z
       where z.conversation_id = c.id and (z.expires_at is null or z.expires_at > now())
       order by z.created_at desc limit 1
    ) lm on true
   order by coalesce(lm.created_at, c.created_at) desc
   limit 200
$$;

-- ---------------------------------------------------------------------------

revoke all on public.media_objects, public.statuses, public.status_audience, public.status_views from public, anonymous, authenticated;
grant select on public.media_objects, public.statuses to authenticated;
grant delete on public.statuses to authenticated;

revoke all on function public.media_authorize_upload(uuid, bigint), public.media_confirm(text, bigint), public.media_authorize_read(text),
  public.media_expired(int), public.post_status(text, text[], text[]), public.view_status(uuid), public.status_viewers(uuid),
  public.set_typing(uuid), public.typing_now(uuid), public.mark_seen(uuid) from public, anonymous;
grant execute on function public.media_authorize_upload(uuid, bigint), public.media_confirm(text, bigint), public.media_authorize_read(text),
  public.post_status(text, text[], text[]), public.view_status(uuid), public.status_viewers(uuid),
  public.set_typing(uuid), public.typing_now(uuid), public.mark_seen(uuid) to authenticated;
revoke all on function public.media_expired(int) from authenticated;

commit;
