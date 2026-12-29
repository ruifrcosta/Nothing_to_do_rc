// Conversas: escolha do esquema de cifra, sessões e cópia local decifrada.
//
// Esquemas (do mais forte para o de reserva):
// * e2e2: conversa a dois com catraca dupla (ratchet.ts). Usado quando o servidor tem a migração 008 e a
//   outra pessoa publicou pré-chaves (ou já há sessão).
// * e2g1: grupo com chaves de remetente (senderkeys.ts). Usado quando todos os membros publicaram pré-chaves
//   (sinal de que têm a versão que entende este formato).
// * e2e1: uma chave por mensagem embrulhada para cada destinatário (crypto.ts). Reserva para quem ainda não
//   tem a versão nova. Não tem sigilo futuro.
// Tudo o que é decifrado fica numa cópia local cifrada (armazem.ts), porque com e2e2 e e2g1 as chaves de
// cada mensagem são apagadas depois de usadas. As mensagens que este telefone envia ficam na cópia local
// no momento do envio (quem envia não consegue decifrar o que enviou com a catraca).
import { rpc } from '@nothing/services/neon';
import { serverCaps, type Message } from './backend';
import { buildInner, checkKey, isEnvelope, openMessage, readInner, sealMessage, toBase64, type KeyCheck, type Pins, type Recipient } from './crypto';
import {
  decryptFrom, emptyPrekeys, encryptFor, isRatchetEnvelope, rotatePrekeys, signingKeyPair, cleanBook,
  type PrekeyBundle, type PrekeyStore, type SessionBook, RatchetError,
} from './ratchet';
import { groupDecrypt, groupEncrypt, isGroupEnvelope, needsRotation, newChain, type OwnChain, type PeerChain } from './senderkeys';
import { sealedLoad, sealedSave, withLock } from './armazem';
import { parseContent, type Content } from './conteudo';
import type { Identity } from './keys';

export type Scheme = 'e2e1' | 'e2e2' | 'e2g1' | 'plain';

/** Uma mensagem como foi lida (decifrada ou não). */
export type Plain = { i: string; t: string; x?: unknown; ts: number; from: string; k?: string; s: Scheme; /** Mensagem temporária: some da cópia local a esta hora (ms). */ e?: number };

export type Readable =
  | { kind: 'plain'; text: string; content: Content }
  | { kind: 'e2e'; text: string; content: Content; senderKey: string; innerId: string; check: KeyCheck; sentAt: number; scheme: Scheme }
  | { kind: 'fail'; reason: string; text: string }
  | { kind: 'pending' };

// ---------------------------------------------------------------------------
// Cópia local decifrada (por conversa)
// ---------------------------------------------------------------------------

const PLAIN_MAX = 4000;
const plainMem = new Map<string, Record<string, Plain>>();
const plainKey = (cid: string) => `plain:${cid}`;

export async function plainFor(uid: string, cid: string): Promise<Record<string, Plain>> {
  const k = `${uid}:${cid}`;
  const mem = plainMem.get(k);
  const v = mem ?? (await sealedLoad<Record<string, Plain>>(uid, plainKey(cid), {}));
  // Mensagens temporárias expiradas saem também da cópia local (pesquisa, galeria, pré-visualizações).
  const now = Date.now();
  const expired = Object.keys(v).filter((id) => v[id].e && v[id].e! <= now);
  if (expired.length) {
    const next = { ...v };
    for (const id of expired) delete next[id];
    plainMem.set(k, next);
    sealedSave(uid, plainKey(cid), next).catch(() => {});
    return next;
  }
  if (!mem) plainMem.set(k, v);
  return v;
}

/**
 * Acerta a cópia local com o que o servidor diz de uma mensagem: apagada para todos sai; temporária ganha a hora
 * a que expira (as que este telefone enviou só sabem a hora quando o servidor a devolve).
 */
export async function syncPlainWith(uid: string, cid: string, msgs: Pick<Message, 'id' | 'client_id' | 'sender_id' | 'deleted_at' | 'expires_at'>[]) {
  const cache = await plainFor(uid, cid);
  const drop: string[] = [];
  const patch: Record<string, Plain> = {};
  for (const m of msgs) {
    const keys = [m.id, ...(m.sender_id === uid && m.client_id ? [`client:${m.client_id}`] : [])].filter((k) => cache[k]);
    for (const k of keys) {
      if (m.deleted_at) drop.push(k);
      else if (m.expires_at && !cache[k].e) patch[k] = { ...cache[k], e: Date.parse(m.expires_at) };
    }
  }
  if (drop.length) await forgetPlain(uid, cid, drop);
  if (Object.keys(patch).length) await remember(uid, cid, patch);
}

async function remember(uid: string, cid: string, entries: Record<string, Plain>) {
  await withLock(`plain:${uid}:${cid}`, async () => {
    const cur = { ...(await plainFor(uid, cid)), ...entries };
    const keys = Object.keys(cur);
    if (keys.length > PLAIN_MAX) {
      const sorted = keys.sort((a, b) => cur[a].ts - cur[b].ts);
      for (const old of sorted.slice(0, keys.length - PLAIN_MAX)) delete cur[old];
    }
    plainMem.set(`${uid}:${cid}`, cur);
    await sealedSave(uid, plainKey(cid), cur);
  });
}

/** Guarda o que este telefone enviou (antes de o enviar), para o poder mostrar e pesquisar depois. */
export const rememberSent = (uid: string, cid: string, clientId: string, p: Plain) => remember(uid, cid, { [`client:${clientId}`]: p });

/** Apaga a cópia local de uma conversa (mensagens temporárias expiradas, sair da conversa). */
export async function forgetPlain(uid: string, cid: string, ids?: string[]) {
  await withLock(`plain:${uid}:${cid}`, async () => {
    const cur = { ...(await plainFor(uid, cid)) };
    if (ids) for (const id of ids) delete cur[id]; else for (const id of Object.keys(cur)) delete cur[id];
    plainMem.set(`${uid}:${cid}`, cur);
    await sealedSave(uid, plainKey(cid), cur);
  });
}

export function clearPlainMemory() { plainMem.clear(); }

// ---------------------------------------------------------------------------
// Pré-chaves (migração 008)
// ---------------------------------------------------------------------------

let prekeysReadyFor = '';

/** Roda e publica as pré-chaves deste telefone, quando o servidor as aceita. Silencioso se falhar. */
export async function ensurePrekeys(id: Identity, force = false): Promise<boolean> {
  const caps = await serverCaps();
  if (!caps.prekeys) return false;
  if (prekeysReadyFor === id.userId && !force) return true;
  return withLock(`ratchet:${id.userId}`, async () => {
    const store = await sealedLoad<PrekeyStore>(id.userId, 'ratchet:prekeys', emptyPrekeys());
    const remaining = await rpc<number | null>('prekey_count').catch(() => null);
    // O servidor pode ter gasto pré-chaves: se tiver menos do que este telefone pensa, repõe.
    const base = typeof remaining === 'number' && remaining < store.opk.length ? { ...store, opk: store.opk.slice(store.opk.length - remaining) } : store;
    const r = rotatePrekeys(base, id.keys.secretKey);
    if (r.changed || force || remaining === 0 || remaining === null) {
      await sealedSave(id.userId, 'ratchet:prekeys', r.store);
      await rpc('publish_prekeys', {
        p_sign_key: toBase64(signingKeyPair(id.keys.secretKey).publicKey),
        p_spk_id: r.spk.id, p_spk: r.spk.pub, p_spk_sig: r.spk.sig,
        p_opks: r.newOpks.map((k) => ({ id: k.id, pub: k.pub })),
      });
    }
    prekeysReadyFor = id.userId;
    return true;
  }).catch(() => false);
}

type BundleRow = { identity_key: string; sign_key: string; spk_id: number; spk: string; spk_sig: string; opk_id: number | null; opk: string | null };

async function claimBundle(peerId: string): Promise<PrekeyBundle | null> {
  const rows = await rpc<BundleRow[]>('claim_prekey_bundle', { p_user: peerId });
  const r = rows?.[0];
  if (!r) return null;
  return { identityKey: r.identity_key, signKey: r.sign_key, spkId: r.spk_id, spk: r.spk, spkSig: r.spk_sig, opkId: r.opk_id, opk: r.opk };
}

/** Quem, desta lista, já publicou pré-chaves (tem a versão que entende e2e2 e e2g1). */
async function withPrekeys(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await rpc<string[] | { user_id: string }[]>('has_prekeys', { p_users: ids }).catch(() => [] as string[]);
  return new Set((rows ?? []).map((r: any) => (typeof r === 'string' ? r : r.user_id)));
}

// ---------------------------------------------------------------------------
// Cifrar
// ---------------------------------------------------------------------------

export type SealIn = {
  id: Identity; conversationId: string; isGroup: boolean;
  /** Restantes membros e as suas chaves públicas (já conferidas com as fixadas). */
  recipients: Recipient[];
  text: string; content?: Content; innerId: string; sentAt: number;
};

export class KeyMismatch extends Error { constructor(public userId: string) { super('key-changed'); } }

export async function sealOutgoing(input: SealIn): Promise<{ envelope: string; scheme: Scheme }> {
  const { id, conversationId, recipients } = input;
  const caps = await serverCaps();
  const inner = buildInner({ text: input.text, conversationId, senderId: id.userId, sentAt: input.sentAt, innerId: input.innerId, content: input.content });
  const fallback = () => ({ envelope: sealMessage({ text: input.text, conversationId, senderId: id.userId, sender: id.keys, recipients, sentAt: input.sentAt, innerId: input.innerId, content: input.content }), scheme: 'e2e1' as Scheme });
  if (!caps.prekeys || !recipients.length) return fallback();

  if (!input.isGroup && recipients.length === 1) {
    const peer = recipients[0];
    return withLock(`ratchet:${id.userId}`, async () => {
      const book = cleanBook(await sealedLoad<SessionBook>(id.userId, 'ratchet:book', {}));
      const has = (book[peer.userId] ?? []).some((s) => !!s.cks && s.remote === peer.publicKey);
      let bundle: PrekeyBundle | null = null;
      if (!has) {
        try { bundle = await claimBundle(peer.userId); } catch { bundle = null; }
        if (!bundle) return fallback();
        // A chave do pacote tem de ser a mesma que está fixada e publicada em device_keys.
        if (bundle.identityKey !== peer.publicKey) throw new KeyMismatch(peer.userId);
      }
      // Sessões de uma identidade antiga não servem para enviar.
      const usable: SessionBook = { ...book, [peer.userId]: (book[peer.userId] ?? []).filter((s) => s.remote === peer.publicKey) };
      try {
        const r = encryptFor(usable, peer.userId, id.keys, inner, bundle);
        await sealedSave(id.userId, 'ratchet:book', r.book);
        return { envelope: r.envelope, scheme: 'e2e2' as Scheme };
      } catch (e) {
        if (e instanceof RatchetError) return fallback();
        throw e;
      }
    });
  }

  const ready = await withPrekeys(recipients.map((r) => r.userId));
  if (recipients.some((r) => !ready.has(r.userId))) return fallback();
  return withLock(`sk:${id.userId}`, async () => {
    const own = await sealedLoad<Record<string, OwnChain>>(id.userId, 'sk:own', {});
    let chain = own[conversationId] ?? null;
    const members = recipients.map((r) => r.userId);
    if (needsRotation(chain, members)) chain = newChain();
    const r = groupEncrypt({ chain: chain!, text: inner, conversationId, senderId: id.userId, me: id.keys, recipients });
    await sealedSave(id.userId, 'sk:own', { ...own, [conversationId]: r.chain });
    return { envelope: r.envelope, scheme: 'e2g1' as Scheme };
  });
}

// ---------------------------------------------------------------------------
// Decifrar
// ---------------------------------------------------------------------------

const FAIL: Record<string, string> = {
  format: 'Mensagem cifrada que não foi possível ler.',
  'not-for-me': 'Mensagem cifrada para outro telefone. Se mudou de telefone, as mensagens anteriores não podem ser lidas aqui.',
  tampered: 'Mensagem alterada pelo caminho. Não é mostrada.',
  mismatch: 'Mensagem fora do sítio. Não é mostrada.',
  'no-key': 'Mensagem cifrada. A chave deste telefone ainda não está pronta.',
  'no-chain': 'Mensagem de grupo à espera da chave de quem a enviou. Aparece quando essa pessoa voltar a escrever.',
  'no-prekey': 'Mensagem cifrada com uma chave que este telefone já não tem.',
  'own-elsewhere': 'Mensagem enviada por si noutro telefone ou antes de reinstalar a app. Não pode ser lida aqui.',
  duplicate: 'Mensagem repetida.',
  decrypt: 'Mensagem cifrada que não foi possível abrir.',
  'too-many-skipped': 'Mensagem cifrada demasiado adiantada. Peça para a reenviar.',
};

const toReadable = (p: Plain, myId: string, pins: Pins, myKey: string): Readable => {
  const content = parseContent(p.x) ?? { k: 'texto', t: p.t };
  if (p.s === 'plain') return { kind: 'plain', text: p.t, content };
  const check: KeyCheck = p.from === myId ? (p.k && p.k !== myKey ? 'old' : 'verified') : p.k ? checkKey(pins[p.from], p.k) : 'same';
  return { kind: 'e2e', text: p.t, content, senderKey: p.k ?? '', innerId: p.i, check, sentAt: p.ts, scheme: p.s };
};

export function failReadable(reason: string): Readable { return { kind: 'fail', reason, text: FAIL[reason] ?? FAIL.format }; }

/** Leitura imediata a partir da cópia local (sem decifrar). */
export function readCached(m: Pick<Message, 'id' | 'body' | 'e2e' | 'sender_id' | 'client_id' | 'created_at'>, cache: Record<string, Plain>, myId: string, pins: Pins, myKey: string): Readable | null {
  if (!m.e2e) return { kind: 'plain', text: m.body, content: { k: 'texto', t: m.body } };
  const p = cache[m.id] ?? (m.sender_id === myId && m.client_id ? cache[`client:${m.client_id}`] : undefined);
  return p ? toReadable(p, myId, pins, myKey) : null;
}

/** Decifra uma mensagem (com a sessão certa) e guarda-a na cópia local. */
export async function openIncoming(m: Message, id: Identity, pins: Pins): Promise<Readable> {
  const cid = m.conversation_id;
  const cache = await plainFor(id.userId, cid);
  const cached = readCached(m, cache, id.userId, pins, id.publicKey);
  if (cached) return cached;
  const raw = m.e2e;
  const expires = m.expires_at ? Date.parse(m.expires_at) : undefined;
  const save = async (p: Plain) => { const q = expires ? { ...p, e: expires } : p; await remember(id.userId, cid, { [m.id]: q }); return toReadable(q, id.userId, pins, id.publicKey); };

  if (isEnvelope(raw)) {
    const r = openMessage(raw, { myUserId: id.userId, me: id.keys, conversationId: cid, senderId: m.sender_id });
    if (!r.ok) return failReadable(r.reason);
    return save({ i: r.innerId, t: r.text, ...(r.content !== undefined ? { x: r.content } : {}), ts: r.sentAt, from: m.sender_id, k: r.senderKey, s: 'e2e1' });
  }
  if (m.sender_id === id.userId) return failReadable('own-elsewhere');

  if (isRatchetEnvelope(raw)) {
    return withLock(`ratchet:${id.userId}`, async () => {
      const again = readCached(m, await plainFor(id.userId, cid), id.userId, pins, id.publicKey);
      if (again) return again;
      const book = cleanBook(await sealedLoad<SessionBook>(id.userId, 'ratchet:book', {}));
      const pre = await sealedLoad<PrekeyStore>(id.userId, 'ratchet:prekeys', emptyPrekeys());
      const r = decryptFrom(book, pre, m.sender_id, id.keys, raw);
      if (!r.ok) return failReadable(r.reason);
      const inner = readInner(r.text, cid, m.sender_id);
      if (!inner.ok) return failReadable(inner.reason);
      // Grava primeiro o texto e só depois a sessão: se a app fechar a meio, não se perde a mensagem.
      const out = await save({ i: inner.innerId, t: inner.text, ...(inner.content !== undefined ? { x: inner.content } : {}), ts: inner.sentAt, from: m.sender_id, k: r.senderKey, s: 'e2e2' });
      await sealedSave(id.userId, 'ratchet:book', r.book);
      if (r.prekeys !== pre) await sealedSave(id.userId, 'ratchet:prekeys', r.prekeys);
      return out;
    });
  }

  if (isGroupEnvelope(raw)) {
    return withLock(`sk:${id.userId}`, async () => {
      const again = readCached(m, await plainFor(id.userId, cid), id.userId, pins, id.publicKey);
      if (again) return again;
      const peers = await sealedLoad<Record<string, PeerChain>>(id.userId, 'sk:peers', {});
      const key = `${cid}:${m.sender_id}`;
      const r = groupDecrypt({ raw, chain: peers[key] ?? null, myUserId: id.userId, me: id.keys, conversationId: cid, senderId: m.sender_id, expectedSenderKey: pins[m.sender_id]?.key });
      if (!r.ok) return failReadable(r.reason);
      const inner = readInner(r.text, cid, m.sender_id);
      if (!inner.ok) return failReadable(inner.reason);
      const out = await save({ i: inner.innerId, t: inner.text, ...(inner.content !== undefined ? { x: inner.content } : {}), ts: inner.sentAt, from: m.sender_id, k: r.senderKey, s: 'e2g1' });
      await sealedSave(id.userId, 'sk:peers', { ...peers, [key]: r.chain });
      return out;
    });
  }
  return failReadable('format');
}

/** Quando a chave de um contacto muda e a pessoa aceita, as sessões antigas deixam de ser usadas. */
export async function resetPeer(uid: string, peerId: string) {
  await withLock(`ratchet:${uid}`, async () => {
    const book = cleanBook(await sealedLoad<SessionBook>(uid, 'ratchet:book', {}));
    delete book[peerId];
    await sealedSave(uid, 'ratchet:book', book);
  });
}

/** Estado da protecção para o ecrã de segurança. */
export async function protocolStatus(uid: string): Promise<{ prekeys: boolean; sessions: number; groups: number }> {
  const caps = await serverCaps();
  const book = cleanBook(await sealedLoad<SessionBook>(uid, 'ratchet:book', {}));
  const own = await sealedLoad<Record<string, OwnChain>>(uid, 'sk:own', {});
  return { prekeys: !!caps.prekeys, sessions: Object.keys(book).length, groups: Object.keys(own).length };
}

/** Todas as cópias locais (para a pesquisa). */
export async function allPlain(uid: string, cids: string[]): Promise<{ cid: string; id: string; p: Plain }[]> {
  const out: { cid: string; id: string; p: Plain }[] = [];
  for (const cid of cids) {
    const c = await plainFor(uid, cid);
    for (const [id, p] of Object.entries(c)) out.push({ cid, id, p });
  }
  return out;
}

