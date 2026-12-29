import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { PontoMail, type MailAccountInfo, type MailHeader, type MailMessage, type MailPerson } from '@nothing/native/mail';

/*
 * Estado do Correio no JavaScript: só identificadores, endereços e nomes das contas, rascunhos
 * e a última lista de cabeçalhos de cada caixa de entrada (para abrir logo, mesmo sem rede).
 * As palavras-passe nunca passam por aqui: ficam no Android Keystore (MailModule.kt).
 */

export type Account = { id: string; email: string; name: string; provider: string };
export type Draft = {
  id: string;
  accountId: string | null;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
  updated: number;
};
/** Cabeçalho com a conta e a pasta de onde veio, para a caixa unificada. */
export type Item = MailHeader & { accountId: string; folder: string; key: string };

// ---------- contas ----------

let accounts: Account[] = [];
let accountsLoaded = false;
const accountListeners = new Set<(a: Account[]) => void>();
const emitAccounts = () => accountListeners.forEach((l) => l(accounts));

const fromNative = (a: MailAccountInfo): Account => ({ id: a.id, email: a.email, name: a.name, provider: a.provider });

const accountsReady = load<Account[]>('mail:accounts', []).then((a) => {
  if (!accountsLoaded) accounts = Array.isArray(a) ? a : [];
  emitAccounts();
});

/** Lê as contas guardadas no módulo nativo (a fonte de verdade) e actualiza a cópia local. */
export async function syncAccounts(): Promise<Account[]> {
  await accountsReady;
  if (!PontoMail) return accounts;
  try {
    const list = await PontoMail.listAccounts();
    accounts = list.map(fromNative);
    accountsLoaded = true;
    save('mail:accounts', accounts);
    emitAccounts();
  } catch {}
  return accounts;
}

export function setAccountLocal(a: MailAccountInfo) {
  accounts = [...accounts.filter((x) => x.id !== a.id), fromNative(a)];
  save('mail:accounts', accounts);
  emitAccounts();
}

export function removeAccountLocal(id: string) {
  accounts = accounts.filter((x) => x.id !== id);
  save('mail:accounts', accounts);
  save(`mail:inbox:${id}`, null);
  inboxes.delete(id);
  emitAccounts();
  emitInbox();
}

export function useAccounts(): Account[] {
  const [v, setV] = useState<Account[]>(accounts);
  useEffect(() => {
    accountListeners.add(setV);
    accountsReady.then(() => setV(accounts));
    return () => { accountListeners.delete(setV); };
  }, []);
  return v;
}

export const accountById = (id: string | null | undefined) => accounts.find((a) => a.id === id);
export const getAccounts = () => accounts;

// ---------- caixas de entrada ----------

type Inbox = { items: Item[]; unread: number; total: number; synced: number; error?: string };
const inboxes = new Map<string, Inbox>();
const inboxListeners = new Set<() => void>();
const emitInbox = () => inboxListeners.forEach((l) => l());

export const itemKey = (accountId: string, folder: string, uid: number) => `${accountId}:${folder}:${uid}`;
export const toItems = (accountId: string, folder: string, list: MailHeader[]): Item[] =>
  list.map((h) => ({ ...h, accountId, folder, key: itemKey(accountId, folder, h.uid) }));

async function cachedInbox(id: string): Promise<Inbox | undefined> {
  if (inboxes.has(id)) return inboxes.get(id);
  const c = await load<Inbox | null>(`mail:inbox:${id}`, null);
  if (c && Array.isArray(c.items)) inboxes.set(id, c);
  return c ?? undefined;
}

/** Actualiza a caixa de entrada de cada conta. maxAge evita pedidos repetidos (por exemplo, no cartão do início). */
export async function refreshInboxes(opts: { maxAge?: number; only?: string } = {}): Promise<void> {
  await accountsReady;
  const list = opts.only ? accounts.filter((a) => a.id === opts.only) : accounts;
  await Promise.all(list.map(async (a) => {
    const cur = await cachedInbox(a.id);
    if (opts.maxAge && cur && Date.now() - cur.synced < opts.maxAge) return;
    if (!PontoMail) return;
    try {
      const page = await PontoMail.listMessages(a.id, 'INBOX', 0, 40);
      const next: Inbox = { items: toItems(a.id, 'INBOX', page.items), unread: page.unread, total: page.total, synced: Date.now() };
      inboxes.set(a.id, next);
      save(`mail:inbox:${a.id}`, next);
    } catch (e) {
      const prev = inboxes.get(a.id);
      inboxes.set(a.id, { items: prev?.items ?? [], unread: prev?.unread ?? 0, total: prev?.total ?? 0, synced: prev?.synced ?? 0, error: e instanceof Error ? e.message : String(e) });
    }
  }));
  emitInbox();
}

/** Junta mais mensagens antigas à caixa de entrada de uma conta. */
export async function loadMoreInbox(id: string): Promise<boolean> {
  const cur = inboxes.get(id);
  if (!PontoMail || !cur) return false;
  const page = Math.floor(cur.items.length / 40);
  const res = await PontoMail.listMessages(id, 'INBOX', page, 40);
  const seen = new Set(cur.items.map((i) => i.key));
  const add = toItems(id, 'INBOX', res.items).filter((i) => !seen.has(i.key));
  inboxes.set(id, { ...cur, items: [...cur.items, ...add], total: res.total });
  emitInbox();
  return add.length > 0;
}

/** Muda uma mensagem na cópia local (lida, sinalizada) ou retira-a (arquivada, apagada). */
export function patchItem(key: string, patch: Partial<MailHeader> | null) {
  let changed = false;
  inboxes.forEach((box, id) => {
    const i = box.items.findIndex((x) => x.key === key);
    if (i < 0) return;
    const old = box.items[i];
    const items = patch ? box.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) : box.items.filter((_, j) => j !== i);
    let unread = box.unread;
    const wasUnread = !old.seen;
    const isUnread = patch ? !(patch.seen ?? old.seen) : false;
    if (wasUnread && !isUnread) unread = Math.max(0, unread - 1);
    if (!wasUnread && isUnread) unread += 1;
    const next = { ...box, items, unread };
    inboxes.set(id, next);
    save(`mail:inbox:${id}`, next);
    changed = true;
  });
  if (changed) emitInbox();
}

export function useInboxes(): { items: Item[]; unread: number; errors: { accountId: string; message: string }[]; synced: number } {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    inboxListeners.add(l);
    accountsReady.then(() => Promise.all(accounts.map((a) => cachedInbox(a.id)))).then(l);
    return () => { inboxListeners.delete(l); };
  }, []);
  const items: Item[] = [];
  const errors: { accountId: string; message: string }[] = [];
  let unread = 0;
  let synced = 0;
  accounts.forEach((a) => {
    const b = inboxes.get(a.id);
    if (!b) return;
    items.push(...b.items);
    unread += b.unread;
    synced = Math.max(synced, b.synced);
    if (b.error) errors.push({ accountId: a.id, message: b.error });
  });
  items.sort((x, y) => y.date - x.date);
  return { items, unread, errors, synced };
}

/** Caixa unificada sem React (para as ferramentas do FDAIE): a cópia do telefone, actualizada se tiver mais de maxAge. */
export async function readInboxes(maxAge?: number): Promise<{ items: Item[]; unread: number; errors: string[] }> {
  await accountsReady;
  if (maxAge !== undefined) await refreshInboxes({ maxAge }).catch(() => {});
  const items: Item[] = [];
  const errors: string[] = [];
  let unread = 0;
  for (const a of accounts) {
    const b = await cachedInbox(a.id);
    if (!b) continue;
    items.push(...b.items);
    unread += b.unread;
    if (b.error) errors.push(`${a.email}: ${b.error}`);
  }
  items.sort((x, y) => y.date - x.date);
  return { items, unread, errors };
}

// ---------- rascunhos ----------

let drafts: Draft[] = [];
const draftListeners = new Set<(d: Draft[]) => void>();
const draftsReady = load<Draft[]>('mail:drafts', []).then((d) => { drafts = Array.isArray(d) ? d : []; draftListeners.forEach((l) => l(drafts)); });

export async function saveDraft(d: Draft) {
  await draftsReady;
  drafts = [d, ...drafts.filter((x) => x.id !== d.id)].slice(0, 50);
  save('mail:drafts', drafts);
  draftListeners.forEach((l) => l(drafts));
}

export async function deleteDraft(id: string) {
  await draftsReady;
  drafts = drafts.filter((x) => x.id !== id);
  save('mail:drafts', drafts);
  draftListeners.forEach((l) => l(drafts));
}

export async function getDraft(id: string) {
  await draftsReady;
  return drafts.find((d) => d.id === id);
}

export function useDrafts(): Draft[] {
  const [v, setV] = useState<Draft[]>(drafts);
  useEffect(() => {
    draftListeners.add(setV);
    draftsReady.then(() => setV(drafts));
    return () => { draftListeners.delete(setV); };
  }, []);
  return v;
}

// ---------- remetentes de confiança (imagens remotas) ----------

let trusted: string[] = [];
const trustedReady = load<string[]>('mail:trusted', []).then((t) => { trusted = Array.isArray(t) ? t : []; });
export async function isTrusted(address: string) { await trustedReady; return trusted.includes(address.toLowerCase()); }
export async function trust(address: string) {
  await trustedReady;
  const a = address.toLowerCase();
  if (!trusted.includes(a)) { trusted = [...trusted, a].slice(-300); save('mail:trusted', trusted); }
}

// ---------- texto ----------

const MESES = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Data curta para listas: hora se for hoje, dia e mês se for deste ano, data completa nos outros casos. */
export function shortDate(ms: number) {
  if (!ms) return '';
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MESES[d.getMonth()]}`;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function longDate(ms: number) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const personName = (p: MailPerson | null | undefined) => (p ? p.name || p.address : 'Remetente desconhecido');
export const personFull = (p: MailPerson) => (p.name ? `${p.name} <${p.address}>` : p.address);

export function initials(p: MailPerson | null | undefined) {
  const base = (p?.name || p?.address || '?').replace(/["'<>]/g, '').trim();
  const words = base.split(/[\s._@-]+/).filter(Boolean);
  const two = words.length > 1 ? words[0][0] + words[1][0] : base.slice(0, 2);
  return two.toUpperCase();
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

/** Texto simples a partir de HTML, para citar numa resposta. */
export function htmlToText(html: string) {
  return html
    .replace(/<(style|head|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&([a-z]+|#\d+);/gi, (m, e: string) => ENTITIES[e.toLowerCase()] ?? (e.startsWith('#') ? String.fromCharCode(Number(e.slice(1))) : m))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const bodyText = (m: MailMessage) => (m.text && m.text.trim() ? m.text : m.html ? htmlToText(m.html) : '');

/** Lista de endereços sem repetidos nem os da própria conta. */
export function addressList(people: MailPerson[], exclude: string[]) {
  const out: string[] = [];
  const skip = new Set(exclude.map((e) => e.toLowerCase()));
  people.forEach((p) => {
    const a = p.address.toLowerCase();
    if (!a || skip.has(a)) return;
    skip.add(a);
    out.push(p.address);
  });
  return out.join(', ');
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function sizeLabel(n: number) {
  if (n < 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export const ROLE_LABEL: Record<string, string> = {
  inbox: 'Caixa de entrada', sent: 'Enviados', drafts: 'Rascunhos do servidor', trash: 'Lixo', junk: 'Spam', archive: 'Arquivo', all: 'Todo o correio', flagged: 'Sinalizados',
};
export const ROLE_ORDER = ['inbox', 'flagged', 'sent', 'drafts', 'archive', 'all', 'junk', 'trash'];
