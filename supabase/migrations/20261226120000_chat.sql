-- Chat do NOTHING: perfis, salas, membros e mensagens com Row Level Security.
-- Aplicar num projecto Supabase de teste primeiro (supabase db push ou SQL editor).
-- Requer "Anonymous sign-ins" activo em Authentication > Providers.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null check (char_length(name) between 1 and 60),
  is_public boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists messages_room_created_idx on public.messages (room_id, created_at desc);

-- Uma sala é legível se for pública ou se o utilizador for membro.
create or replace function public.can_read_room(r uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.rooms where id = r and (is_public or exists (
      select 1 from public.room_members m where m.room_id = r and m.user_id = auth.uid()
    ))
  );
$$;

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.messages enable row level security;

create policy "perfis visíveis a utilizadores autenticados" on public.profiles
  for select to authenticated using (true);
create policy "cada um cria o seu perfil" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "cada um altera o seu perfil" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "salas legíveis" on public.rooms
  for select to authenticated using (public.can_read_room(id));
create policy "criar salas privadas próprias" on public.rooms
  for insert to authenticated with check (created_by = auth.uid() and is_public = false);

create policy "ver membros das salas que pode ler" on public.room_members
  for select to authenticated using (public.can_read_room(room_id));
create policy "o criador adiciona membros" on public.room_members
  for insert to authenticated with check (
    exists (select 1 from public.rooms r where r.id = room_id and r.created_by = auth.uid())
  );

create policy "ler mensagens das salas que pode ler" on public.messages
  for select to authenticated using (public.can_read_room(room_id));
create policy "escrever como si próprio em salas que pode ler" on public.messages
  for insert to authenticated with check (user_id = auth.uid() and public.can_read_room(room_id));
create policy "apagar as próprias mensagens" on public.messages
  for delete to authenticated using (user_id = auth.uid());

-- Limite de ritmo: no máximo 5 mensagens por utilizador em 10 segundos.
create or replace function public.messages_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.messages where user_id = new.user_id and created_at > now() - interval '10 seconds') >= 5 then
    raise exception 'rate limit: demasiadas mensagens seguidas';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_rate_limit on public.messages;
create trigger messages_rate_limit before insert on public.messages
  for each row execute function public.messages_rate_limit();

-- Mensagens novas em tempo real.
alter publication supabase_realtime add table public.messages;

insert into public.rooms (slug, name, is_public) values
  ('geral', 'Geral', true), ('treino', 'Treino', true), ('leitura', 'Leitura', true)
on conflict (slug) do nothing;
