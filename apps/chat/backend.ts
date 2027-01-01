// Conversas: dados (perfis, conversas, mensagens, bloqueios) sobre o Data API do Neon.
// Esquema e políticas de RLS em db/neon/001_chat.sql.
import { load, save } from '@nothing/core/storage';
import { ChatError, api, currentUser, refreshSession, rpc, type AuthUser } from '@nothing/services/neon';
import { onRealtime, realtimeConnected, stopRealtime } from './realtime';
import { tChat } from './i18n';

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
  /** Envelope cifrado ponta a ponta (crypto.ts). Sem ele, a mensagem é antiga e não cifrada. */
  e2e?: string | null;
  /** Mensagens temporárias: hora a partir da qual deixam de aparecer. */
  expires_at?: string | null;
};
export type Member = { conversation_id: string; user_id: string; role: 'owner' | 'member'; last_read_at: string; profiles?: { display_name: string; colour: number } | null };
export type Conversation = { id: string; is_group: boolean; title: string | null; created_by: string; created_at: string; disappear_seconds?: number | null };

export const BODY_MAX = 4000;
const enc = encodeURIComponent;

// ---------------------------------------------------------------------------
// O servidor já tem a migração 006 (cifra ponta a ponta, telefone, temporárias, denúncias)?
// Enquanto não tiver, a app continua a funcionar como antes, sem cifra.
// ---------------------------------------------------------------------------

/**
 * e2e: migração 006 (cifra, telefone, temporárias, denúncias);
 * prekeys: migração 008 (pré-chaves para a catraca dupla e chaves de remetente nos grupos);
 * media: migração 009 e função chatmedia (anexos cifrados); estados: migração 009 (estados de 24 horas).
 */
export type Caps = { e2e: boolean; prekeys?: boolean; media?: boolean; estados?: boolean };
const MISSING = new Set(['42P01', '42703', '42883', 'PGRST200', 'PGRST202', 'PGRST204', 'PGRST205']);
/** Erro de objecto inexistente no servidor (tabela, coluna ou função que ainda não foi criada). */
export const isMissing = (e: unknown) => e instanceof ChatError && !!e.code && MISSING.has(e.code);

let caps: Caps | null = null;
let capsLoading: Promise<Caps> | null = null;

/** Existe a tabela? true, false, ou null quando não foi possível saber (sem rede). */
async function probe(path: string): Promise<boolean | null> {
  try { await api(path); return true; } catch (e) { return isMissing(e) ? false : null; }
}

export function serverCaps(force = false): Promise<Caps> {
  if (caps && !force) return Promise.resolve(caps);
  if (capsLoading && !force) return capsLoading;
  capsLoading = (async () => {
    const [e2e, prekeys, media, estados] = await Promise.all([
      probe('/device_keys?select=user_id&limit=1'),
      probe('/prekey_bundles?select=user_id&limit=1'),
      probe('/media_objects?select=id&limit=1'),
      probe('/statuses?select=id&limit=1'),
    ]);
    if (e2e === null) {
      // Sem rede ou erro passageiro: usa o último valor conhecido neste telefone, sem o fixar.
      const last = await load<Caps | null>('chat:caps', null);
      capsLoading = null;
      return last ?? { e2e: false };
    }
    caps = { e2e, prekeys: e2e && !!prekeys, media: e2e && !!media, estados: e2e && !!estados };
    await save('chat:caps', caps);
    capsLoading = null;
    return caps;
  })();
  return capsLoading;
}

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
  const c = await serverCaps();
  const cols = `id,is_group,title,created_by,created_at${c.e2e ? ',disappear_seconds' : ''}`;
  const [convs, list] = await Promise.all([
    api<Conversation[]>(`/conversations?id=eq.${enc(id)}&select=${cols}`),
    members(id),
  ]);
  return { conv: convs?.[0] ?? null, members: list };
}

export async function members(id: string): Promise<Member[]> {
  return (await api<Member[]>(`/members?conversation_id=eq.${enc(id)}&select=conversation_id,user_id,role,last_read_at,profiles(display_name,colour)`)) ?? [];
}

const MSG_COLS_V1 = 'id,conversation_id,sender_id,body,client_id,created_at,edited_at,deleted_at';
const MSG_COLS_V2 = `${MSG_COLS_V1},e2e,expires_at`;
const msgCols = async () => ((await serverCaps()).e2e ? MSG_COLS_V2 : MSG_COLS_V1);

/** Tira as mensagens temporárias que já expiraram. */
export function alive(list: Message[], now = Date.now()): Message[] {
  return list.filter((m) => !m.expires_at || Date.parse(m.expires_at) > now);
}

/** Últimas mensagens (as mais recentes no fim). */
export async function history(id: string, limit = 60): Promise<Message[]> {
  const rows = (await api<Message[]>(`/messages?conversation_id=eq.${enc(id)}&select=${await msgCols()}&order=created_at.desc&limit=${limit}`)) ?? [];
  const list = alive(rows.reverse());
  // Guarda só o que veio do servidor: as mensagens cifradas ficam cifradas neste telefone.
  await save(`chat:msgs:${id}`, list);
  return list;
}
export const cachedHistory = async (id: string) => alive(await load<Message[]>(`chat:msgs:${id}`, []));

/** Mensagens mais antigas do que a data dada (para carregar mais ao subir). */
export async function older(id: string, before: string, limit = 60): Promise<Message[]> {
  const rows = (await api<Message[]>(`/messages?conversation_id=eq.${enc(id)}&created_at=lt.${enc(before)}&select=${await msgCols()}&order=created_at.desc&limit=${limit}`)) ?? [];
  return alive(rows.reverse());
}

/**
 * Envia; client_id evita duplicados quando se tenta de novo depois de uma falha de rede.
 * Com e2e, o texto vai só dentro do envelope cifrado e o corpo fica vazio no servidor.
 */
export async function send(id: string, body: string, clientId: string, e2e?: string | null): Promise<Message | null> {
  const cols = await msgCols();
  const payload = e2e ? { conversation_id: id, body: '', client_id: clientId, e2e } : { conversation_id: id, body: body.slice(0, BODY_MAX), client_id: clientId };
  try {
    const rows = await api<Message[]>(`/messages?select=${cols}`, { method: 'POST', body: payload, prefer: 'return=representation' });
    return rows?.[0] ?? null;
  } catch (e) {
    // Já tinha chegado ao servidor numa tentativa anterior: vai buscá-la.
    if (e instanceof ChatError && e.code === '23505') {
      const me = currentUser();
      const rows = await api<Message[]>(`/messages?client_id=eq.${enc(clientId)}${me ? `&sender_id=eq.${enc(me.id)}` : ''}&select=${cols}`);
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

export type Outgoing = {
  client_id: string; conversation_id: string; body: string; at: string; state: 'sending' | 'failed'; error?: string; offline?: boolean;
  /** Envelope já cifrado: no telefone guarda-se este e não o texto. */
  e2e?: string;
  /** A pessoa aceitou enviar sem cifra (alguém da conversa ainda não tem a versão com cifra). */
  plain?: boolean;
  /** Conteúdo rico (conteudo.ts). Fica guardado só na cópia local cifrada, não nesta fila. */
  x?: unknown;
  /** Identificador interno (dentro da cifra), escolhido antes de cifrar para as reacções e respostas. */
  inner?: string;
};
export const outbox = (id: string) => load<Outgoing[]>(`chat:outbox:${id}`, []);
/** Grava a fila; as mensagens já cifradas ficam sem o texto em claro. */
export const saveOutbox = (id: string, list: Outgoing[]) => save(`chat:outbox:${id}`, list.slice(-50).map((o) => (o.e2e ? { ...o, body: '', x: undefined } : o)));

// ---------------------------------------------------------------------------
// Mensagens temporárias, telefone e denúncias (precisam da migração 006).
// ---------------------------------------------------------------------------

export const DISAPPEAR_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, get label() { return tChat('backend.desligadas'); } },
  { value: 300, get label() { return tChat('backend.5_minutos'); } },
  { value: 3600, get label() { return tChat('backend.1_hora'); } },
  { value: 86400, get label() { return tChat('backend.1_dia'); } },
  { value: 604800, get label() { return tChat('backend.7_dias'); } },
];
export const disappearLabel = (s: number | null | undefined) => DISAPPEAR_OPTIONS.find((o) => o.value === (s ?? null))?.label ?? `${s} s`;

export const setDisappearing = (id: string, seconds: number | null) => rpc<number | null>('set_disappearing', { conv: id, seconds });

export type PhoneState = { discoverable: boolean; verified: boolean; updated_at: string };
export type PhoneFound = Found & { verified: boolean };

/** Guarda o resumo do número (nunca o número). O número em claro fica só neste telefone. */
export async function setPhone(userId: string, e164: string, hash: string, discoverable: boolean): Promise<PhoneState | null> {
  const rows = await rpc<PhoneState[]>('set_phone', { p_hash: hash, p_discoverable: discoverable });
  await save(`chat:phone:${userId}`, e164);
  return rows?.[0] ?? null;
}
export async function clearPhone(userId: string) {
  await rpc('clear_phone');
  await save(`chat:phone:${userId}`, '');
}
export async function myPhone(): Promise<PhoneState | null> {
  const rows = await rpc<PhoneState[]>('my_phone');
  return rows?.[0] ?? null;
}
export const localPhone = (userId: string) => load<string>(`chat:phone:${userId}`, '');

/** Procura por número (resumo). Pode haver mais do que uma conta, porque os números não estão verificados. */
export async function findByPhone(hash: string): Promise<PhoneFound[]> {
  return (await rpc<PhoneFound[]>('find_by_phone', { p_hash: hash })) ?? [];
}

export type ReportReason = 'spam' | 'assedio' | 'conteudo' | 'fraude' | 'outro';
export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'spam', get label() { return tChat('backend.publicidade_ou_mensagens_massa'); } },
  { value: 'assedio', get label() { return tChat('backend.assedio_ou_ameacas'); } },
  { value: 'conteudo', get label() { return tChat('backend.conteudo_improprio'); } },
  { value: 'fraude', get label() { return tChat('backend.burla_ou_fraude'); } },
  { value: 'outro', get label() { return tChat('backend.outro_motivo'); } },
];
export type Evidence = { at: string; text: string };

export const reportUser = (reported: string, conversationId: string | null, reason: ReportReason, note: string, evidence: Evidence[] | null) =>
  rpc<string>('report_user', {
    p_reported: reported,
    p_conversation: conversationId,
    p_reason: reason,
    p_note: note.trim().slice(0, 500) || null,
    p_evidence: evidence && evidence.length ? evidence.slice(-5).map((e) => ({ at: e.at, text: e.text.slice(0, 2000) })) : null,
  });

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

// ---------------------------------------------------------------------------
// "A escrever", leitura privada e estados (precisam da migração 009; sem ela, falham em silêncio).
// ---------------------------------------------------------------------------

/** Avisa que está a escrever (dura 6 segundos no servidor). */
export async function setTyping(conv: string): Promise<void> {
  try { await rpc('set_typing', { conv }); } catch (e) { if (!isMissing(e)) throw e; }
}

/** Quem está a escrever agora nesta conversa (sem a própria pessoa). */
export async function typingNow(conv: string): Promise<string[]> {
  try {
    const rows = (await rpc<{ user_id: string }[]>('typing_now', { conv })) ?? [];
    return rows.map((r) => r.user_id);
  } catch { return []; }
}

/**
 * Marca como lida. Com as confirmações de leitura desligadas e a migração 009, só actualiza a leitura
 * privada (conta para as "por ler", mas os outros não a vêem). Sem a 009, com as confirmações desligadas,
 * não marca (a conversa fica por ler neste telefone até as voltar a ligar).
 */
export async function markReadAs(conv: string, publicReceipt: boolean): Promise<void> {
  if (publicReceipt) { await markRead(conv); return; }
  try { await rpc('mark_seen', { conv }); } catch (e) { if (!isMissing(e)) throw e; }
}

export type StatusRow = { id: string; author_id: string; envelope: string; created_at: string; expires_at: string };

export async function statusFeed(): Promise<StatusRow[]> {
  return (await api<StatusRow[]>('/statuses?select=id,author_id,envelope,created_at,expires_at&order=created_at.asc&limit=300')) ?? [];
}

export async function postStatus(envelope: string, audience: string[], mediaKeys: string[]): Promise<string> {
  return rpc<string>('post_status', { p_envelope: envelope, p_audience: audience, p_media: mediaKeys });
}

export const deleteStatus = (id: string) => api(`/statuses?id=eq.${enc(id)}`, { method: 'DELETE', prefer: 'return=minimal' });
export const markStatusViewed = (id: string) => rpc('view_status', { p_status: id }).catch(() => {});
export async function statusViewers(id: string): Promise<{ viewer_id: string; viewed_at: string }[]> {
  return (await rpc<{ viewer_id: string; viewed_at: string }[]>('status_viewers', { p_status: id })) ?? [];
}
