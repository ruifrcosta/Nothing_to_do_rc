-- NOTHING, Conversas: cifra ponta a ponta, mensagens temporárias, número de telefone e denúncias.
-- Projecto Neon "FDAIE" (Postgres 18), base de dados neondb. Aplicar depois de 001_chat.sql e 004_realtime.sql.
-- APLICAR SÓ COM A APROVAÇÃO DO RUI. Depois de aplicar: Consola, Data API, Refresh schema cache.
--
-- Enquanto este ficheiro não for aplicado, a app continua a funcionar como antes (sem cifra): detecta
-- a tabela device_keys e só então liga a cifra, o telefone, as temporárias e as denúncias.
--
-- Segurança:
-- * device_keys guarda só chaves públicas X25519 (32 bytes em Base64). Cada pessoa lê a sua e as de quem
--   partilha uma conversa consigo (a app só precisa dessas, e assim a tabela não serve de lista de contas);
--   só o dono escreve a sua (RLS e função publish_key). As chaves privadas nunca saem do telefone.
-- * messages.e2e guarda o envelope cifrado (crypto.ts). Com e2e, o corpo fica vazio: o servidor não
--   tem o texto. O envelope não pode ser alterado depois de enviado; ao apagar, é limpo.
-- * Mensagens temporárias: o servidor fixa expires_at a partir da definição da conversa, esconde as
--   expiradas (RLS) e apaga-as aos poucos em cada envio. Para apagar com hora certa, agendar
--   public.purge_expired_messages() (por exemplo com pg_cron) se estiver disponível.
-- * Telefone: só um resumo. A app envia SHA-256 de um prefixo fixo mais o número E.164; o servidor
--   guarda HMAC-SHA-256 desse resumo com um segredo próprio (chat_private.settings), que não está
--   exposto ao Data API. A procura por número tem limite por hora e só encontra quem o permitiu.
--   Os números não são verificados (seria preciso um fornecedor de SMS, com custo): verified fica false.
-- * Denúncias: só por função, entre pessoas que partilham uma conversa, com limite diário. As mensagens
--   juntas (evidence) são as que quem denuncia decidiu revelar, já decifradas no telefone dele.

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Chaves públicas
-- ---------------------------------------------------------------------------

create table if not exists public.device_keys (
  user_id text primary key default auth.user_id() references public.profiles(id) on delete cascade,
  public_key text not null check (public_key ~ '^[A-Za-z0-9+/]{43}=$'),
  updated_at timestamptz not null default now()
);

alter table public.device_keys enable row level security;

drop policy if exists device_keys_select on public.device_keys;
create policy device_keys_select on public.device_keys for select to authenticated
  using (user_id = (select auth.user_id()) or public.shares_conversation(user_id));
drop policy if exists device_keys_insert on public.device_keys;
create policy device_keys_insert on public.device_keys for insert to authenticated
  with check (user_id = (select auth.user_id()));
drop policy if exists device_keys_update on public.device_keys;
create policy device_keys_update on public.device_keys for update to authenticated
  using (user_id = (select auth.user_id())) with check (user_id = (select auth.user_id()));
drop policy if exists device_keys_delete on public.device_keys;
create policy device_keys_delete on public.device_keys for delete to authenticated
  using (user_id = (select auth.user_id()));

-- A hora só muda quando a chave muda; quem escreve é sempre quem chama.
create or replace function public.device_keys_before_write() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  new.user_id := auth.user_id();
  if tg_op = 'UPDATE' and new.public_key = old.public_key then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end $$;

-- Quando a chave muda, avisa as conversas da pessoa pelo Realtime (se 004_realtime.sql estiver aplicado).
create or replace function public.device_keys_after_write() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  conv uuid;
begin
  if tg_op = 'UPDATE' and new.public_key = old.public_key then return null; end if;
  if to_regprocedure('chat_rt.bump(uuid)') is null then return null; end if;
  for conv in select m.conversation_id from public.members m where m.user_id = new.user_id loop
    perform chat_rt.bump(conv);
  end loop;
  return null;
end $$;

drop trigger if exists device_keys_bw on public.device_keys;
create trigger device_keys_bw before insert or update on public.device_keys for each row execute function public.device_keys_before_write();
drop trigger if exists device_keys_aw on public.device_keys;
create trigger device_keys_aw after insert or update on public.device_keys for each row execute function public.device_keys_after_write();

create or replace function public.publish_key(p_public_key text) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  r timestamptz;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_public_key is null or p_public_key !~ '^[A-Za-z0-9+/]{43}=$' then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = uid) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  insert into public.device_keys (user_id, public_key) values (uid, p_public_key)
  on conflict (user_id) do update set public_key = excluded.public_key
  returning updated_at into r;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Mensagens cifradas e temporárias
-- ---------------------------------------------------------------------------

alter table public.conversations add column if not exists disappear_seconds int;
alter table public.conversations drop constraint if exists conversations_disappear_check;
alter table public.conversations add constraint conversations_disappear_check
  check (disappear_seconds is null or disappear_seconds in (300, 3600, 86400, 604800));

alter table public.messages add column if not exists e2e text;
alter table public.messages add column if not exists expires_at timestamptz;

alter table public.messages drop constraint if exists messages_e2e_len;
alter table public.messages add constraint messages_e2e_len
  check (e2e is null or (char_length(e2e) between 16 and 65536 and left(e2e, 5) = 'e2e1:'));

-- Corpo: vazio quando apagada ou cifrada; senão, entre 1 e 4000 caracteres.
-- NOT VALID: vale para as linhas novas e alteradas, sem rever as antigas (que já cumprem a regra anterior).
alter table public.messages drop constraint if exists messages_body_len;
alter table public.messages add constraint messages_body_len check (
  (deleted_at is not null and body = '')
  or (deleted_at is null and e2e is not null and body = '')
  or (deleted_at is null and e2e is null and char_length(btrim(body)) between 1 and 4000)
) not valid;

create index if not exists messages_expires_idx on public.messages (expires_at) where expires_at is not null;

create or replace function public.messages_before_insert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  recent int;
  conv_group boolean;
  conv_ttl int;
begin
  new.sender_id := auth.user_id();
  new.created_at := now();
  new.edited_at := null;
  new.deleted_at := null;
  new.body := btrim(new.body);
  if new.e2e is not null then new.body := ''; end if;
  -- Ritmo: no máximo 20 mensagens em 10 segundos por pessoa.
  select count(*) into recent from public.messages
   where sender_id = new.sender_id and created_at > now() - interval '10 seconds';
  if recent >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'Espere uns segundos.';
  end if;
  select is_group, disappear_seconds into conv_group, conv_ttl from public.conversations where id = new.conversation_id;
  -- Mensagens temporárias: a hora de expirar vem da conversa, não de quem envia.
  new.expires_at := case when conv_ttl is null then null else now() + make_interval(secs => conv_ttl) end;
  -- Conversa directa: se o outro membro bloqueou quem envia, recusa.
  if conv_group is false and exists (
    select 1 from public.members m join public.blocks b on b.blocker_id = m.user_id
     where m.conversation_id = new.conversation_id and m.user_id <> new.sender_id and b.blocked_id = new.sender_id
  ) then
    raise exception 'blocked' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.messages_after_insert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  update public.members set last_read_at = greatest(last_read_at, new.created_at)
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  -- Apaga aos poucos as mensagens temporárias já expiradas.
  delete from public.messages where id in (
    select id from public.messages where expires_at is not null and expires_at < now() limit 200
  );
  return null;
end $$;

create or replace function public.messages_before_update() returns trigger
language plpgsql set search_path = pg_catalog, public
as $$
begin
  if old.deleted_at is not null then
    raise exception 'message_deleted' using errcode = 'P0001';
  end if;
  new.id := old.id;
  new.conversation_id := old.conversation_id;
  new.sender_id := old.sender_id;
  new.created_at := old.created_at;
  new.client_id := old.client_id;
  new.expires_at := old.expires_at;
  if new.deleted_at is not null then
    new.deleted_at := now();
    new.body := '';
    new.e2e := null;
    new.edited_at := old.edited_at;
  else
    -- O envelope cifrado não muda depois de enviado, e uma mensagem cifrada não se edita em claro.
    new.e2e := old.e2e;
    if old.e2e is not null then
      new.body := old.body;
    elsif new.body is distinct from old.body then
      new.body := btrim(new.body);
      new.edited_at := now();
    end if;
  end if;
  return new;
end $$;

-- As expiradas deixam de ser visíveis mesmo antes de serem apagadas.
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (public.is_member(conversation_id) and (expires_at is null or expires_at > now()));

create or replace function public.purge_expired_messages() returns int
language sql security definer set search_path = pg_catalog, public
as $$
  with d as (delete from public.messages where expires_at is not null and expires_at < now() returning 1)
  select count(*)::int from d
$$;

create or replace function public.set_disappearing(conv uuid, seconds int) returns int
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if auth.user_id() is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not public.is_member(conv) then raise exception 'not_member' using errcode = '42501'; end if;
  if seconds is not null and seconds not in (300, 3600, 86400, 604800) then
    raise exception 'invalid_value' using errcode = 'P0001';
  end if;
  update public.conversations set disappear_seconds = seconds where id = conv;
  if to_regprocedure('chat_rt.bump(uuid)') is not null then perform chat_rt.bump(conv); end if;
  return seconds;
end $$;

-- Caixa de entrada: igual à de 001_chat.sql, sem as mensagens expiradas.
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
           where u.conversation_id = c.id and u.created_at > m.last_read_at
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
-- 3. Número de telefone (só resumos)
-- ---------------------------------------------------------------------------

create schema if not exists chat_private;
revoke all on schema chat_private from public;

create table if not exists chat_private.settings (
  name text primary key,
  value bytea not null
);
revoke all on chat_private.settings from public;
insert into chat_private.settings (name, value) values ('phone_pepper', gen_random_bytes(32)) on conflict (name) do nothing;

create table if not exists chat_private.phone_lookups (
  user_id text not null,
  at timestamptz not null default now()
);
create index if not exists phone_lookups_user_idx on chat_private.phone_lookups (user_id, at desc);
revoke all on chat_private.phone_lookups from public;

do $$ begin
  execute 'revoke all on schema chat_private from anonymous, authenticated';
  execute 'revoke all on all tables in schema chat_private from anonymous, authenticated';
exception when undefined_object then null;
end $$;

create table if not exists public.phone_numbers (
  user_id text primary key references public.profiles(id) on delete cascade,
  phone_hmac text not null check (phone_hmac ~ '^[0-9a-f]{64}$'),
  discoverable boolean not null default false,
  verified boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists phone_numbers_hmac_idx on public.phone_numbers (phone_hmac) where discoverable;

alter table public.phone_numbers enable row level security;
drop policy if exists phone_numbers_own on public.phone_numbers;
create policy phone_numbers_own on public.phone_numbers for select to authenticated
  using (user_id = (select auth.user_id()));

-- HMAC do resumo enviado pela app, com o segredo do servidor.
create or replace function chat_private.phone_hmac(p_hash text) returns text
language sql stable security definer set search_path = pg_catalog, public, extensions
as $$
  select encode(hmac(decode(lower(p_hash), 'hex'), (select value from chat_private.settings where name = 'phone_pepper'), 'sha256'), 'hex')
$$;
revoke all on function chat_private.phone_hmac(text) from public;

create or replace function public.set_phone(p_hash text, p_discoverable boolean)
returns table (discoverable boolean, verified boolean, updated_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  uid text := auth.user_id();
  h text;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_hash is null or lower(p_hash) !~ '^[0-9a-f]{64}$' then raise exception 'invalid_value' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'user_not_found' using errcode = 'P0001'; end if;
  h := chat_private.phone_hmac(p_hash);
  insert into public.phone_numbers as p (user_id, phone_hmac, discoverable, verified, updated_at)
  values (uid, h, coalesce(p_discoverable, false), false, now())
  on conflict (user_id) do update set
    phone_hmac = excluded.phone_hmac,
    discoverable = excluded.discoverable,
    -- Um número novo nunca herda a verificação do anterior.
    verified = case when p.phone_hmac = excluded.phone_hmac then p.verified else false end,
    updated_at = now();
  return query select n.discoverable, n.verified, n.updated_at from public.phone_numbers n where n.user_id = uid;
end $$;

create or replace function public.clear_phone() returns void
language sql security definer set search_path = pg_catalog, public
as $$ delete from public.phone_numbers where user_id = auth.user_id() $$;

create or replace function public.my_phone()
returns table (discoverable boolean, verified boolean, updated_at timestamptz)
language sql stable security definer set search_path = pg_catalog, public
as $$ select n.discoverable, n.verified, n.updated_at from public.phone_numbers n where n.user_id = auth.user_id() $$;

-- Procura por número: no máximo 3 contas (os números não são verificados), 20 procuras por hora.
-- Não mostra quem bloqueou quem procura nem quem pediu a eliminação da conta.
create or replace function public.find_by_phone(p_hash text)
returns table (id text, display_name text, colour smallint, code text, verified boolean)
language plpgsql security definer set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  uid text := auth.user_id();
  recent int;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_hash is null or lower(p_hash) !~ '^[0-9a-f]{64}$' then raise exception 'invalid_value' using errcode = 'P0001'; end if;
  select count(*) into recent from chat_private.phone_lookups l where l.user_id = uid and l.at > now() - interval '1 hour';
  if recent >= 20 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  insert into chat_private.phone_lookups (user_id) values (uid);
  delete from chat_private.phone_lookups where at < now() - interval '1 day';
  return query
    select p.id, p.display_name, p.colour, p.code, n.verified
      from public.phone_numbers n
      join public.profiles p on p.id = n.user_id
     where n.discoverable
       and n.phone_hmac = chat_private.phone_hmac(p_hash)
       and p.id <> uid
       and p.deletion_requested_at is null
       and not exists (select 1 from public.blocks b where b.blocker_id = p.id and b.blocked_id = uid)
     order by n.verified desc, n.updated_at asc
     limit 3;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Denúncias
-- ---------------------------------------------------------------------------

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id text not null references public.profiles(id) on delete cascade,
  reported_id text not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  reason text not null check (reason in ('spam', 'assedio', 'conteudo', 'fraude', 'outro')),
  note text check (note is null or char_length(note) <= 500),
  evidence jsonb check (evidence is null or (jsonb_typeof(evidence) = 'array' and jsonb_array_length(evidence) <= 5 and octet_length(evidence::text) <= 12000)),
  status text not null default 'novo' check (status in ('novo', 'visto', 'fechado')),
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_id)
);
create index if not exists reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index if not exists reports_status_idx on public.reports (status, created_at);

alter table public.reports enable row level security;
drop policy if exists reports_own on public.reports;
create policy reports_own on public.reports for select to authenticated
  using (reporter_id = (select auth.user_id()));

create or replace function public.report_user(p_reported text, p_conversation uuid, p_reason text, p_note text, p_evidence jsonb)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  recent int;
  rid uuid;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_reported is null or p_reported = uid or not exists (select 1 from public.profiles where id = p_reported) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  -- Só se denuncia quem partilha (ou partilhou nesta conversa) uma conversa com quem denuncia.
  if not public.shares_conversation(p_reported) and not (p_conversation is not null and public.is_member(p_conversation)) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  select count(*) into recent from public.reports where reporter_id = uid and created_at > now() - interval '1 day';
  if recent >= 10 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  insert into public.reports (reporter_id, reported_id, conversation_id, reason, note, evidence)
  values (uid, p_reported, case when p_conversation is not null and public.is_member(p_conversation) then p_conversation end,
          p_reason, nullif(left(btrim(coalesce(p_note, '')), 500), ''), p_evidence)
  returning id into rid;
  return rid;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Privilégios
-- ---------------------------------------------------------------------------

revoke all on public.device_keys, public.phone_numbers, public.reports from public, anonymous, authenticated;
grant select on public.device_keys, public.phone_numbers, public.reports to authenticated;
grant insert (public_key) on public.device_keys to authenticated;
grant update (public_key) on public.device_keys to authenticated;
grant delete on public.device_keys to authenticated;

-- Mensagens: as colunas novas lêem-se com as restantes (grant select de 001); escreve-se e2e ao enviar.
grant insert (conversation_id, body, client_id, e2e) on public.messages to authenticated;

revoke all on function public.publish_key(text), public.set_disappearing(uuid, int), public.purge_expired_messages(),
  public.set_phone(text, boolean), public.clear_phone(), public.my_phone(), public.find_by_phone(text),
  public.report_user(text, uuid, text, text, jsonb),
  public.device_keys_before_write(), public.device_keys_after_write()
  from public, anonymous;
grant execute on function public.publish_key(text), public.set_disappearing(uuid, int),
  public.set_phone(text, boolean), public.clear_phone(), public.my_phone(), public.find_by_phone(text),
  public.report_user(text, uuid, text, text, jsonb)
  to authenticated;
revoke all on function public.purge_expired_messages() from authenticated;

commit;
