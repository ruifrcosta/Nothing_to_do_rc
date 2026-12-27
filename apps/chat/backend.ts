// Conversas: dados (perfis, conversas, mensagens, bloqueios) sobre o Data API do Neon.
// Esquema e políticas de RLS em db/neon/001_chat.sql.
import { load, save } from '@nothing/core/storage';
import { ChatError, api, currentUser, refreshSession, rpc, type AuthUser } from '@nothing/services/neon';
import { onRealtime, realtimeConnected, stopRealtime } from './realtime';

export type Profile = { id: string; display_name: string; colour: number; code: string; deletion_requested_at?: string | null };
export type Found = { id: string; display_name: string; colour: number; code: string };
export type InboxItem = {
  conversation_id: string; is_group: boolean; title: string | null;
  other_id: string | null; other_name: string | null; other_colour: number | null;
  member_count: number; last_body: string | null; last_sender_id: string | null; last_deleted: boolean;
  last_at: string; unread: number; blocked: boolean;
};
export type Message = {
  id: string; conversation_id: string; sender_id: string; body: string; client_id: string | null;
  created_at: string; edited_at: string | null; deleted_at: string | null;
};
export type Member = { conversation_id: string; user_id: string; role: 'owner' | 'member'; last_read_at: string; profiles?: { display_name: string; colour: number } | null };
export type Conversation = { id: string; is_group: boolean; title: string | null; created_by: string; created_at: string };

export const BODY_MAX = 4000;
const enc = encodeURIComponent;

// ---------------------------------------------------------------------------
// Sessão e perfil
// ---------------------------------------------------------------------------

export type Session = { user: AuthUser; profile: Profile | null };

/** Sessão actual com o perfil, ou null se ninguém entrou. */
export async function loadSession(): Promise<Session | null> {
  const u = currentUser() ?? (await refreshSession());
  if (!u) return null;
  const rows = await api<Profile[]>(`/profiles?id=eq.${enc(u.id)}&select=id,display_name,colour,code,deletion_requested_at`);
  const profile = rows?.[0] ?? null;
  if (profile) await save('chat:me', profile);
  return { user: u, profile };
}

export async function saveProfile(displayName: string, colour?: number): Promise<Profile> {
  const p = await rpc<Profile>('ensure_profile', { p_display_name: displayName.trim().slice(0, 40), p_colour: colour ?? null });
  if (!p?.id) throw new ChatError('Não foi possível guardar o perfil. Tente de novo.');
  await save('chat:me', p);
  return p;
}

export const cachedMe = () => load<Profile | null>('chat:me', null);

export async function requestDeletion(): Promise<string | null> {
  return rpc<string | null>('request_account_deletion');
}

/** Apaga o que as Conversas guardaram neste telefone (ao sair da conta). */
export async function clearLocal() {
  stopRealtime();
  const inboxRows = await load<InboxItem[]>('chat:inbox', []);
  await Promise.all(inboxRows.flatMap((r) => [save(`chat:msgs:${r.conversation_id}`, []), save(`chat:outbox:${r.conversation_id}`, [])]));
  await Promise.all([save('chat:me', null), save('chat:inbox', []), save('chat:hidden', []), save('chat:blockedNames', {})]);
}

// ---------------------------------------------------------------------------
// Caixa de entrada
// ---------------------------------------------------------------------------

export async function inbox(): Promise<InboxItem[]> {
  const rows = (await rpc<InboxItem[]>('inbox')) ?? [];
  await save('chat:inbox', rows);
  return rows;
}
export const cachedInbox = () => load<InboxItem[]>('chat:inbox', []);

/** Conversas escondidas só neste telefone (por exemplo, depois de bloquear). */
export const hiddenConversations = () => load<string[]>('chat:hidden', []);
export async function hideConversation(id: string, hide = true) {
  const cur = await hiddenConversations();
  const next = hide ? [...new Set([...cur, id])] : cur.filter((x) => x !== id);
  await save('chat:hidden', next);
  return next;
}

// ---------------------------------------------------------------------------
// Contactos
// ---------------------------------------------------------------------------

/** Procura por email exacto ou código curto. Não há lista pública de pessoas. */
export async function findUser(q: string): Promise<Found | null> {
  const v = q.trim();
  if (!v) return null;
  const rows = await rpc<Found[]>('find_user', { q: v });
  return rows?.[0] ?? null;
}

export const startDirect = (otherId: string) => rpc<string>('start_direct', { other: otherId });
export const createGroup = (title: string, memberIds: string[]) => rpc<string>('create_group', { p_title: title.trim().slice(0, 60), member_ids: memberIds });
export const leaveConversation = (id: string) => rpc('leave_conversation', { conv: id });
export const markRead = (id: string) => rpc('mark_read', { conv: id });

export type Blocked = { blocked_id: string; created_at: string; name?: string };
export async function blockUser(id: string, name: string) {
  try {
    await api('/blocks', { method: 'POST', body: { blocked_id: id }, prefer: 'return=minimal' });
  } catch (e) {
    if (!(e instanceof ChatError && e.code === '23505')) throw e;
  }
  const names = await load<Record<string, string>>('chat:blockedNames', {});
  await save('chat:blockedNames', { ...names, [id]: name });
}
export async function unblockUser(id: string) {
  await api(`/blocks?blocked_id=eq.${enc(id)}`, { method: 'DELETE', prefer: 'return=minimal' });
}
export async function blockedList(): Promise<Blocked[]> {
  const rows = (await api<Blocked[]>('/blocks?select=blocked_id,created_at&order=created_at.desc')) ?? [];
  const names = await load<Record<string, string>>('chat:blockedNames', {});
  return rows.map((r) => ({ ...r, name: names[r.blocked_id] }));
}

// ---------------------------------------------------------------------------
// Conversa
// ---------------------------------------------------------------------------

export async function conversation(id: string): Promise<{ conv: Conversation | null; members: Member[] }> {
  const [convs, list] = await Promise.all([
    api<Conversation[]>(`/conversations?id=eq.${enc(id)}&select=id,is_group,title,created_by,created_at`),
    members(id),
  ]);
  return { conv: convs?.[0] ?? null, members: list };
}

export async function members(id: string): Promise<Member[]> {
  return (await api<Member[]>(`/members?conversation_id=eq.${enc(id)}&select=conversation_id,user_id,role,last_read_at,profiles(display_name,colour)`)) ?? [];
}

const MSG_COLS = 'id,conversation_id,sender_id,body,client_id,created_at,edited_at,deleted_at';

/** Últimas mensagens (as mais recentes no fim). */
export async function history(id: string, limit = 60): Promise<Message[]> {
  const rows = (await api<Message[]>(`/messages?conversation_id=eq.${enc(id)}&select=${MSG_COLS}&order=created_at.desc&limit=${limit}`)) ?? [];
  const list = rows.reverse();
  await save(`chat:msgs:${id}`, list);
  return list;
}
export const cachedHistory = (id: string) => load<Message[]>(`chat:msgs:${id}`, []);

/** Mensagens mais antigas do que a data dada (para carregar mais ao subir). */
export async function older(id: string, before: string, limit = 60): Promise<Message[]> {
  const rows = (await api<Message[]>(`/messages?conversation_id=eq.${enc(id)}&created_at=lt.${enc(before)}&select=${MSG_COLS}&order=created_at.desc&limit=${limit}`)) ?? [];
  return rows.reverse();
}

/** Envia; client_id evita duplicados quando se tenta de novo depois de uma falha de rede. */
export async function send(id: string, body: string, clientId: string): Promise<Message | null> {
  try {
    const rows = await api<Message[]>(`/messages?select=${MSG_COLS}`, { method: 'POST', body: { conversation_id: id, body: body.slice(0, BODY_MAX), client_id: clientId }, prefer: 'return=representation' });
    return rows?.[0] ?? null;
  } catch (e) {
    // Já tinha chegado ao servidor numa tentativa anterior: vai buscá-la.
    if (e instanceof ChatError && e.code === '23505') {
      const me = currentUser();
      const rows = await api<Message[]>(`/messages?client_id=eq.${enc(clientId)}${me ? `&sender_id=eq.${enc(me.id)}` : ''}&select=${MSG_COLS}`);
      return rows?.[0] ?? null;
    }
    throw e;
  }
}

export async function deleteMessage(messageId: string) {
  await api(`/messages?id=eq.${enc(messageId)}`, { method: 'PATCH', body: { deleted_at: new Date().toISOString() }, prefer: 'return=minimal' });
}

// ---------------------------------------------------------------------------
// Mensagens por enviar, guardadas no telefone para sobreviverem a fechar a app.
// ---------------------------------------------------------------------------

export type Outgoing = { client_id: string; conversation_id: string; body: string; at: string; state: 'sending' | 'failed'; error?: string; offline?: boolean };
export const outbox = (id: string) => load<Outgoing[]>(`chat:outbox:${id}`, []);
export const saveOutbox = (id: string, list: Outgoing[]) => save(`chat:outbox:${id}`, list.slice(-50));

// ---------------------------------------------------------------------------
// Novidades em tempo real.
// Com o Neon Realtime ligado (realtime.ts), cada aviso de "conversa mudou" chama onTick logo, e fica
// só uma consulta de segurança de 60 em 60 segundos. Sem ligação (rede em baixo, serviço indisponível
// ou a voltar a ligar), a app consulta o servidor como antes: de 4 em 4 segundos com uma conversa
// aberta e de 30 em 30 segundos na caixa de entrada. Pára enquanto a app está em segundo plano.
// ---------------------------------------------------------------------------

export const POLL_CONVERSATION_MS = 4000;
export const POLL_INBOX_MS = 30000;
export const POLL_SAFETY_MS = 60000;
const COALESCE_MS = 150;

/**
 * Chama onTick quando há novidades. intervalMs é o intervalo sem tempo real.
 * Com conversationId, só os avisos dessa conversa contam; sem ele, qualquer conversa conta.
 */
export function watch(
  intervalMs: number,
  onTick: () => Promise<void> | void,
  isActive: () => boolean = () => true,
  conversationId?: string,
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let soon: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let again = false;

  const run = async () => {
    if (stopped || !isActive()) return;
    if (running) { again = true; return; }
    running = true;
    try { await onTick(); } catch {}
    running = false;
    if (again && !stopped) { again = false; run(); }
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    if (stopped) return;
    timer = setTimeout(async () => { await run(); schedule(); }, realtimeConnected() ? POLL_SAFETY_MS : intervalMs);
  };
  const runSoon = () => {
    if (soon) return;
    soon = setTimeout(() => { soon = null; run(); }, COALESCE_MS);
  };

  const off = onRealtime((e) => {
    if (stopped) return;
    if (e.type === 'state') { schedule(); return; }
    if (e.type === 'all' || !conversationId || e.ids.includes(conversationId)) { runSoon(); schedule(); }
  });
  schedule();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (soon) clearTimeout(soon);
    off();
  };
}
