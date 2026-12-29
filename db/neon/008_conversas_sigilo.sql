-- NOTHING, Conversas: pré-chaves para o sigilo futuro (catraca dupla nas conversas a dois e chaves de remetente
-- nos grupos). Projecto Neon "FDAIE" (Postgres 18), base de dados neondb.
-- APLICAR SÓ COM A APROVAÇÃO DO RUI, depois de 006_e2e_telefone.sql. Depois de aplicar: Consola, Data API,
-- Refresh schema cache.
--
-- Enquanto este ficheiro não for aplicado, a app continua com o envelope e2e1 (uma chave por mensagem embrulhada
-- para cada destinatário, sem sigilo futuro): detecta a tabela prekey_bundles e só então passa a usar e2e2 e e2g1.
--
-- O que o servidor guarda e vê:
-- * prekey_bundles: por pessoa, a chave pública de assinatura (Ed25519), a pré-chave assinada (X25519) e a
--   assinatura. Tudo público por natureza; só legível por quem partilha uma conversa com a pessoa.
-- * one_time_prekeys: pré-chaves de uso único (X25519, públicas). Cada uma é entregue uma só vez e apagada
--   (claim_prekey_bundle). As chaves privadas correspondentes nunca saem do telefone.
-- * O servidor não consegue ler mensagens nem calcular as chaves: falta-lhe sempre uma chave privada.
--   Pode, no máximo, esgotar as pré-chaves de uso único (a sessão continua, só sem a 4.ª troca DH) ou
--   recusar entregar. Trocar a pré-chave assinada nota-se: a assinatura falha no telefone.
-- * Limite: cada pessoa pode pedir o pacote de outra no máximo 30 vezes por hora (chat_private.prekey_claims).

begin;

create table if not exists public.prekey_bundles (
  user_id text primary key default auth.user_id() references public.profiles(id) on delete cascade,
  sign_key text not null check (sign_key ~ '^[A-Za-z0-9+/]{43}=$'),
  spk_id bigint not null check (spk_id >= 0 and spk_id < 4294967296),
  spk text not null check (spk ~ '^[A-Za-z0-9+/]{43}=$'),
  spk_sig text not null check (spk_sig ~ '^[A-Za-z0-9+/]{86}==$'),
  updated_at timestamptz not null default now()
);

create table if not exists public.one_time_prekeys (
  user_id text not null references public.profiles(id) on delete cascade,
  key_id bigint not null check (key_id >= 0 and key_id < 4294967296),
  pub text not null check (pub ~ '^[A-Za-z0-9+/]{43}=$'),
  created_at timestamptz not null default now(),
  primary key (user_id, key_id)
);

create schema if not exists chat_private;
revoke all on schema chat_private from public;

create table if not exists chat_private.prekey_claims (
  claimer text not null,
  target text not null,
  at timestamptz not null default now()
);
create index if not exists prekey_claims_idx on chat_private.prekey_claims (claimer, at);

alter table public.prekey_bundles enable row level security;
alter table public.one_time_prekeys enable row level security;

drop policy if exists prekey_bundles_select on public.prekey_bundles;
create policy prekey_bundles_select on public.prekey_bundles for select to authenticated
  using (user_id = (select auth.user_id()) or public.shares_conversation(user_id));

-- As pré-chaves de uso único não se lêem directamente: só por claim_prekey_bundle (que as apaga).
drop policy if exists one_time_prekeys_own on public.one_time_prekeys;
create policy one_time_prekeys_own on public.one_time_prekeys for select to authenticated
  using (user_id = (select auth.user_id()));

-- Publica (ou roda) a pré-chave assinada e junta pré-chaves de uso único novas.
create or replace function public.publish_prekeys(p_sign_key text, p_spk_id bigint, p_spk text, p_spk_sig text, p_opks jsonb)
returns int
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  k jsonb;
  n int;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.device_keys where user_id = uid) then
    raise exception 'no_identity_key' using errcode = 'P0001';
  end if;
  if p_opks is not null and (jsonb_typeof(p_opks) <> 'array' or jsonb_array_length(p_opks) > 100) then
    raise exception 'invalid_prekeys' using errcode = 'P0001';
  end if;
  insert into public.prekey_bundles (user_id, sign_key, spk_id, spk, spk_sig, updated_at)
  values (uid, p_sign_key, p_spk_id, p_spk, p_spk_sig, now())
  on conflict (user_id) do update set sign_key = excluded.sign_key, spk_id = excluded.spk_id, spk = excluded.spk,
    spk_sig = excluded.spk_sig, updated_at = now();
  for k in select * from jsonb_array_elements(coalesce(p_opks, '[]'::jsonb)) loop
    insert into public.one_time_prekeys (user_id, key_id, pub) values (uid, (k->>'id')::bigint, k->>'pub')
    on conflict (user_id, key_id) do nothing;
  end loop;
  -- No máximo 200 guardadas por pessoa (as mais antigas saem).
  delete from public.one_time_prekeys o where o.user_id = uid and o.key_id in (
    select key_id from public.one_time_prekeys where user_id = uid order by created_at desc offset 200
  );
  select count(*) into n from public.one_time_prekeys where user_id = uid;
  return n;
end $$;

-- Quantas pré-chaves de uso único ainda tenho no servidor.
create or replace function public.prekey_count() returns int
language sql stable security definer set search_path = pg_catalog, public
as $$ select count(*)::int from public.one_time_prekeys where user_id = auth.user_id() $$;

-- Pacote de pré-chaves de outra pessoa (só de quem partilha uma conversa comigo). Gasta uma de uso único.
create or replace function public.claim_prekey_bundle(p_user text)
returns table (identity_key text, sign_key text, spk_id bigint, spk text, spk_sig text, opk_id bigint, opk text)
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  uid text := auth.user_id();
  o_id bigint;
  o_pub text;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_user = uid or not public.shares_conversation(p_user) then return; end if;
  if (select count(*) from chat_private.prekey_claims c where c.claimer = uid and c.at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into chat_private.prekey_claims (claimer, target) values (uid, p_user);
  delete from chat_private.prekey_claims where at < now() - interval '1 day';
  delete from public.one_time_prekeys t
   where (t.user_id, t.key_id) = (select x.user_id, x.key_id from public.one_time_prekeys x where x.user_id = p_user order by x.created_at limit 1 for update skip locked)
  returning t.key_id, t.pub into o_id, o_pub;
  return query
    select d.public_key, b.sign_key, b.spk_id, b.spk, b.spk_sig, o_id, o_pub
      from public.prekey_bundles b join public.device_keys d on d.user_id = b.user_id
     where b.user_id = p_user;
end $$;

-- Quem, desta lista, já publicou pré-chaves (tem a versão que entende e2e2 e e2g1). Só pessoas das minhas conversas.
create or replace function public.has_prekeys(p_users text[]) returns setof text
language sql stable security definer set search_path = pg_catalog, public
as $$
  select b.user_id from public.prekey_bundles b
   where b.user_id = any (p_users[1:64]) and public.shares_conversation(b.user_id)
$$;

-- Ao trocar a chave de identidade (device_keys), as pré-chaves antigas deixam de valer.
create or replace function public.prekeys_on_identity_change() returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and new.public_key = old.public_key then return null; end if;
  delete from public.prekey_bundles where user_id = new.user_id;
  delete from public.one_time_prekeys where user_id = new.user_id;
  return null;
end $$;
drop trigger if exists device_keys_prekeys on public.device_keys;
create trigger device_keys_prekeys after update on public.device_keys for each row execute function public.prekeys_on_identity_change();

revoke all on public.prekey_bundles, public.one_time_prekeys from public, anonymous, authenticated;
grant select on public.prekey_bundles, public.one_time_prekeys to authenticated;

revoke all on function public.publish_prekeys(text, bigint, text, text, jsonb), public.prekey_count(), public.claim_prekey_bundle(text),
  public.has_prekeys(text[]), public.prekeys_on_identity_change() from public, anonymous;
grant execute on function public.publish_prekeys(text, bigint, text, text, jsonb), public.prekey_count(), public.claim_prekey_bundle(text),
  public.has_prekeys(text[]) to authenticated;

commit;
