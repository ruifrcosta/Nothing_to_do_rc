-- NOTHING, Conversas: esquema do chat entre utilizadores no Neon.
-- Projecto Neon "nothing" (aws-eu-central-1), base de dados neondb, ramo main.
-- Identidade: Neon Auth (Better Auth gerido). A app fala com o Data API com o JWT do utilizador;
-- nenhuma palavra-passe da base de dados chega ao telefone.
--
-- Notas de segurança:
-- * auth.user_id() devolve o "sub" do JWT do pedido (texto). As políticas comparam sempre
--   directamente com ele, por isso um pedido sem utilizador não vê nada.
-- * O papel "authenticated" não tem USAGE no esquema auth. As políticas e os valores por omissão
--   são analisados quando são criados (pelo dono), por isso funcionam. As funções auxiliares que
--   precisam de auth.user_id() são SECURITY DEFINER com search_path fixo.
-- * Sem directório público: só se encontra alguém por email exacto ou pelo código curto.
-- * Depois de aplicar, actualizar a cache de esquema do Data API (Consola: Data API, Refresh schema cache).

begin;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id text primary key default auth.user_id(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  colour smallint not null default 0 check (colour between 0 and 7),
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_at timestamptz not null default now(),
  deletion_requested_at timestamptz
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text check (title is null or char_length(btrim(title)) between 1 and 60),
  created_by text not null default auth.user_id(),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id text not null default auth.user_id() references public.profiles(id) on delete cascade,
  body text not null,
  client_id text check (client_id is null or char_length(client_id) <= 64),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  constraint messages_body_len check (
    (deleted_at is not null and body = '') or char_length(btrim(body)) between 1 and 4000
  ),
  constraint messages_client_unique unique (sender_id, client_id)
);

-- Bloqueios: quem bloqueia guarda a linha. Numa conversa directa, o bloqueado deixa de conseguir enviar.
create table if not exists public.blocks (
  blocker_id text not null default auth.user_id() references public.profiles(id) on delete cascade,
  blocked_id text not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists members_user_idx on public.members (user_id);
create index if not exists messages_conv_created_idx on public.messages (conversation_id, created_at desc);
create index if not exists messages_sender_created_idx on public.messages (sender_id, created_at desc);
create index if not exists conversations_last_idx on public.conversations (last_message_at desc);
create index if not exists blocks_blocked_idx on public.blocks (blocked_id);

-- ---------------------------------------------------------------------------
-- Funções auxiliares (SECURITY DEFINER, sem recursão de RLS)
-- ---------------------------------------------------------------------------

create or replace function public.me() returns text
language sql stable security definer set search_path = pg_catalog, public
as $$ select auth.user_id() $$;

create or replace function public.is_member(conv uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (select 1 from public.members m where m.conversation_id = conv and m.user_id = auth.user_id())
$$;

create or replace function public.shares_conversation(other text) returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.members a join public.members b on b.conversation_id = a.conversation_id
    where a.user_id = auth.user_id() and b.user_id = other
  )
$$;

-- ---------------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------------

create or replace function public.messages_before_insert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  recent int;
  conv_group boolean;
begin
  new.sender_id := auth.user_id();
  new.created_at := now();
  new.edited_at := null;
  new.deleted_at := null;
  new.body := btrim(new.body);
  -- Ritmo: no máximo 20 mensagens em 10 segundos por pessoa.
  select count(*) into recent from public.messages
   where sender_id = new.sender_id and created_at > now() - interval '10 seconds';
  if recent >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'Espere uns segundos.';
  end if;
  -- Conversa directa: se o outro membro bloqueou quem envia, recusa.
  select is_group into conv_group from public.conversations where id = new.conversation_id;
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
  if new.deleted_at is not null then
    new.deleted_at := now();
    new.body := '';
    new.edited_at := old.edited_at;
  elsif new.body is distinct from old.body then
    new.body := btrim(new.body);
    new.edited_at := now();
  end if;
  return new;
end $$;

drop trigger if exists messages_bi on public.messages;
create trigger messages_bi before insert on public.messages for each row execute function public.messages_before_insert();
drop trigger if exists messages_ai on public.messages;
create trigger messages_ai after insert on public.messages for each row execute function public.messages_after_insert();
drop trigger if exists messages_bu on public.messages;
create trigger messages_bu before update on public.messages for each row execute function public.messages_before_update();

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.members enable row level security;
alter table public.messages enable row level security;
alter table public.blocks enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.user_id()) or public.shares_conversation(id));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = (select auth.user_id()));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.user_id())) with check (id = (select auth.user_id()));

drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations for select to authenticated
  using (public.is_member(id));

drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated
  using (public.is_member(conversation_id));
drop policy if exists members_update_self on public.members;
create policy members_update_self on public.members for update to authenticated
  using (user_id = (select auth.user_id())) with check (user_id = (select auth.user_id()));
drop policy if exists members_delete_self on public.members;
create policy members_delete_self on public.members for delete to authenticated
  using (user_id = (select auth.user_id()));

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (public.is_member(conversation_id));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.user_id()) and public.is_member(conversation_id));
drop policy if exists messages_update_own on public.messages;
create policy messages_update_own on public.messages for update to authenticated
  using (sender_id = (select auth.user_id())) with check (sender_id = (select auth.user_id()));

drop policy if exists blocks_own on public.blocks;
create policy blocks_own on public.blocks for all to authenticated
  using (blocker_id = (select auth.user_id())) with check (blocker_id = (select auth.user_id()));

-- ---------------------------------------------------------------------------
-- Privilégios: nada para anonymous; authenticated só o necessário (colunas limitadas).
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.conversations, public.members, public.messages, public.blocks from public, anonymous, authenticated;
grant usage on schema public to authenticated;
grant select on public.profiles, public.conversations, public.members, public.messages, public.blocks to authenticated;
grant insert (display_name, colour) on public.profiles to authenticated;
grant update (display_name, colour) on public.profiles to authenticated;
grant update (last_read_at) on public.members to authenticated;
grant delete on public.members to authenticated;
grant insert (conversation_id, body, client_id) on public.messages to authenticated;
grant update (body, deleted_at) on public.messages to authenticated;
grant insert (blocked_id) on public.blocks to authenticated;
grant delete on public.blocks to authenticated;

-- ---------------------------------------------------------------------------
-- Funções expostas ao Data API (POST /rpc/<nome>)
-- ---------------------------------------------------------------------------

-- Cria ou actualiza o perfil de quem chama.
create or replace function public.ensure_profile(p_display_name text, p_colour int default null)
returns public.profiles
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  r public.profiles;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  insert into public.profiles (id, display_name, colour)
  values (uid, left(btrim(p_display_name), 40), coalesce(p_colour, (abs(hashtext(uid)) % 8)))
  on conflict (id) do update
    set display_name = left(btrim(excluded.display_name), 40),
        colour = coalesce(p_colour, public.profiles.colour)
  returning * into r;
  return r;
end $$;

-- Procura uma pessoa por email exacto ou código curto. Devolve no máximo uma linha.
create or replace function public.find_user(q text)
returns table (id text, display_name text, colour smallint, code text)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select p.id, p.display_name, p.colour, p.code
    from public.profiles p
   where auth.user_id() is not null
     and p.id <> auth.user_id()
     and p.deletion_requested_at is null
     and (
       p.code = upper(btrim(q))
       or p.id = (select u.id::text from neon_auth."user" u where lower(u.email) = lower(btrim(q)) limit 1)
     )
   limit 1
$$;

-- Abre (ou reutiliza) a conversa directa com outra pessoa.
create or replace function public.start_direct(other text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  conv uuid;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if other is null or other = uid or not exists (select 1 from public.profiles where id = other) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  select c.id into conv from public.conversations c
    join public.members a on a.conversation_id = c.id and a.user_id = uid
    join public.members b on b.conversation_id = c.id and b.user_id = other
   where c.is_group = false limit 1;
  if conv is not null then return conv; end if;
  insert into public.conversations (is_group, created_by) values (false, uid) returning id into conv;
  insert into public.members (conversation_id, user_id, role, last_read_at)
    values (conv, uid, 'owner', now()), (conv, other, 'member', 'epoch');
  return conv;
end $$;

-- Cria um grupo com título e membros (ids de perfis existentes).
create or replace function public.create_group(p_title text, member_ids text[]) returns uuid
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  conv uuid;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if coalesce(array_length(member_ids, 1), 0) > 50 then
    raise exception 'too_many_members' using errcode = 'P0001';
  end if;
  insert into public.conversations (is_group, title, created_by) values (true, left(btrim(p_title), 60), uid) returning id into conv;
  insert into public.members (conversation_id, user_id, role) values (conv, uid, 'owner');
  insert into public.members (conversation_id, user_id, role, last_read_at)
    select conv, p.id, 'member', 'epoch' from public.profiles p
     where p.id = any(member_ids) and p.id <> uid
    on conflict do nothing;
  return conv;
end $$;

-- Marca a conversa como lida até agora.
create or replace function public.mark_read(conv uuid) returns void
language sql security definer set search_path = pg_catalog, public
as $$
  update public.members set last_read_at = now() where conversation_id = conv and user_id = auth.user_id()
$$;

-- Sai da conversa. Quando não resta ninguém, a conversa é apagada.
create or replace function public.leave_conversation(conv uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  delete from public.members where conversation_id = conv and user_id = auth.user_id();
  if not exists (select 1 from public.members where conversation_id = conv) then
    delete from public.conversations where id = conv;
  end if;
end $$;

-- Pedido de eliminação da conta: marca o perfil; a eliminação é feita por quem gere o projecto.
create or replace function public.request_account_deletion() returns timestamptz
language sql security definer set search_path = pg_catalog, public
as $$
  update public.profiles set deletion_requested_at = coalesce(deletion_requested_at, now())
   where id = auth.user_id() returning deletion_requested_at
$$;

-- Caixa de entrada: uma linha por conversa, com a última mensagem e o número de não lidas.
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
             and u.sender_id <> me.uid and u.deleted_at is null),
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
       where z.conversation_id = c.id order by z.created_at desc limit 1
    ) lm on true
   order by coalesce(lm.created_at, c.created_at) desc
   limit 200
$$;

revoke all on function public.me(), public.is_member(uuid), public.shares_conversation(text),
  public.ensure_profile(text, int), public.find_user(text), public.start_direct(text),
  public.create_group(text, text[]), public.mark_read(uuid), public.leave_conversation(uuid),
  public.request_account_deletion(), public.inbox(),
  public.messages_before_insert(), public.messages_after_insert(), public.messages_before_update()
  from public, anonymous;
grant execute on function public.me(), public.is_member(uuid), public.shares_conversation(text),
  public.ensure_profile(text, int), public.find_user(text), public.start_direct(text),
  public.create_group(text, text[]), public.mark_read(uuid), public.leave_conversation(uuid),
  public.request_account_deletion(), public.inbox()
  to authenticated;

commit;
