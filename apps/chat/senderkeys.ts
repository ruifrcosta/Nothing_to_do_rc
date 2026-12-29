// Conversas: chaves de remetente para grupos (lógica pura, testável).
//
// Como os grupos da Signal e do WhatsApp: cada pessoa tem, em cada grupo, uma cadeia própria.
// * Cadeia: ck avança com HMAC (0x02) a cada mensagem; a chave da mensagem é HMAC(ck, 0x01). Quem tem a
//   cadeia na posição n não consegue recuar: mensagens anteriores ficam protegidas (sigilo para trás).
// * Assinatura: cada cadeia tem um par Ed25519. Só o dono assina; os outros membros verificam. Assim
//   ninguém do grupo se faz passar por outro membro, apesar de todos terem a mesma cadeia.
// * Distribuição: a cadeia (posição actual, ck e chave pública de assinatura) vai cifrada para cada
//   membro com nacl.box entre as chaves de identidade (autenticada), dentro da própria mensagem, só para
//   quem ainda não a tem. A cada REshare_EVERY mensagens volta a ir para todos.
// * Rotação: cadeia nova quando alguém sai do grupo, a cada ROTATE_MESSAGES mensagens ou ROTATE_MS.
//   Quem saiu não recebe a cadeia nova e deixa de ler (sigilo para a frente em relação a quem sai).
import nacl from 'tweetnacl';
import { fromBase64, toBase64, utf8Decode, utf8Encode, type KeyPair } from './crypto';
import { concatBytes, hkdf, hmacSha512, sha512, u32 } from './kdf';

export const GROUP_PREFIX = 'e2g1:';
export const GROUP_MAX_SKIP = 2000;
export const ROTATE_MESSAGES = 1000;
export const ROTATE_MS = 7 * 86400_000;
export const RESHARE_EVERY = 100;
const INFO_GROUP = 'NOTHING-Conversas-GRUPO';

export type OwnChain = {
  g: string; n: number; ck: string; sigPub: string; sigSec: string; created: number;
  /** Membros que já receberam esta cadeia. */
  sentTo: string[];
};
export type PeerChain = { g: string; n: number; ck: string; sigPub: string; skipped: { n: number; mk: string }[] };

const bb = (s: string, len?: number): Uint8Array | null => {
  const v = fromBase64(s);
  return !v || (len !== undefined && v.length !== len) ? null : v;
};

export function newChain(now = Date.now()): OwnChain {
  const sig = nacl.sign.keyPair();
  return { g: toBase64(nacl.randomBytes(9)), n: 0, ck: toBase64(nacl.randomBytes(32)), sigPub: toBase64(sig.publicKey), sigSec: toBase64(sig.secretKey), created: now, sentTo: [] };
}

/** Precisa de cadeia nova? (sem cadeia, alguém saiu, velha ou muito usada) */
export function needsRotation(chain: OwnChain | null, members: string[], now = Date.now()): boolean {
  if (!chain) return true;
  if (chain.sentTo.some((u) => !members.includes(u))) return true;
  return chain.n >= ROTATE_MESSAGES || now - chain.created > ROTATE_MS;
}

function groupKeys(mk: Uint8Array, header: Uint8Array) {
  const okm = hkdf(mk, null, concatBytes(utf8Encode(INFO_GROUP), sha512(header)), 56);
  return { key: okm.slice(0, 32), nonce: okm.slice(32, 56) };
}

const step = (ck: Uint8Array) => ({ mk: hmacSha512(ck, Uint8Array.of(1)).slice(0, 32), ck: hmacSha512(ck, Uint8Array.of(2)).slice(0, 32) });

function headerOf(conversationId: string, senderId: string, g: string, n: number) {
  return concatBytes(utf8Encode(`${conversationId}\u0000${senderId}\u0000${g}\u0000`), u32(n));
}

export type GroupEnvelope = { v: 1; s: string; g: string; n: number; c: string; sig: string; d?: Record<string, string> };
type Distribution = { g: string; n: number; ck: string; sp: string; cid: string; from: string };

export type GroupRecipient = { userId: string; publicKey: string };

/**
 * Cifra para o grupo. Devolve a cadeia avançada (a antiga não pode voltar a ser usada).
 * recipients: membros do grupo com chave pública (sem o próprio remetente).
 */
export function groupEncrypt(input: {
  chain: OwnChain; text: string; conversationId: string; senderId: string; me: KeyPair; recipients: GroupRecipient[]; now?: number;
}): { chain: OwnChain; envelope: string } {
  const { chain, text, conversationId, senderId, me, recipients } = input;
  const ck = bb(chain.ck, 32);
  const sigSec = bb(chain.sigSec, 64);
  if (!ck || !sigSec) throw new Error('cadeia inválida');
  const h = headerOf(conversationId, senderId, chain.g, chain.n);
  const { mk, ck: next } = step(ck);
  const { key, nonce } = groupKeys(mk, h);
  const c = nacl.secretbox(utf8Encode(text), nonce, key);
  const sig = nacl.sign.detached(concatBytes(h, c), sigSec);
  // Distribui a cadeia (na posição desta mensagem) a quem ainda não a tem, ou a todos de tempos a tempos.
  const reshare = chain.n > 0 && chain.n % RESHARE_EVERY === 0;
  const targets = recipients.filter((r) => reshare || !chain.sentTo.includes(r.userId));
  let d: Record<string, string> | undefined;
  if (targets.length) {
    d = {};
    const payload = utf8Encode(JSON.stringify({ g: chain.g, n: chain.n, ck: chain.ck, sp: chain.sigPub, cid: conversationId, from: senderId } satisfies Distribution));
    for (const r of targets) {
      const pk = bb(r.publicKey, 32);
      if (!pk) continue;
      const n = nacl.randomBytes(24);
      d[r.userId] = `${toBase64(n)}.${toBase64(nacl.box(payload, n, pk, me.secretKey))}`;
    }
  }
  const env: GroupEnvelope = { v: 1, s: toBase64(me.publicKey), g: chain.g, n: chain.n, c: toBase64(c), sig: toBase64(sig), ...(d ? { d } : {}) };
  const sentTo = [...new Set([...chain.sentTo.filter((u) => recipients.some((r) => r.userId === u)), ...targets.map((t) => t.userId)])];
  return { chain: { ...chain, n: chain.n + 1, ck: toBase64(next), sentTo }, envelope: GROUP_PREFIX + JSON.stringify(env) };
}

export const isGroupEnvelope = (s: unknown): s is string => typeof s === 'string' && s.startsWith(GROUP_PREFIX);

export function decodeGroupEnvelope(raw: unknown): GroupEnvelope | null {
  if (!isGroupEnvelope(raw) || raw.length > 65536) return null;
  let o: any;
  try { o = JSON.parse(raw.slice(GROUP_PREFIX.length)); } catch { return null; }
  if (!o || o.v !== 1 || typeof o.s !== 'string' || typeof o.g !== 'string' || !Number.isInteger(o.n) || o.n < 0 || typeof o.c !== 'string' || typeof o.sig !== 'string') return null;
  if (o.d !== undefined && (typeof o.d !== 'object' || Array.isArray(o.d))) return null;
  return o as GroupEnvelope;
}

export type GroupOpen =
  | { ok: true; text: string; chain: PeerChain; senderKey: string }
  | { ok: false; reason: 'format' | 'no-chain' | 'signature' | 'too-old' | 'too-far' | 'decrypt' | 'mismatch'; chain?: PeerChain };

/**
 * Abre uma mensagem de grupo. chain: a cadeia guardada deste remetente (ou null). Se a mensagem trouxer a
 * cadeia para mim, aceita-a quando for de outra geração ou mais recente.
 */
export function groupDecrypt(input: {
  raw: unknown; chain: PeerChain | null; myUserId: string; me: KeyPair; conversationId: string; senderId: string;
  /** Chave de identidade esperada do remetente (fixada), para recusar distribuições de outra chave. */
  expectedSenderKey?: string;
}): GroupOpen {
  const env = decodeGroupEnvelope(input.raw);
  if (!env) return { ok: false, reason: 'format' };
  if (input.expectedSenderKey && env.s !== input.expectedSenderKey) return { ok: false, reason: 'mismatch' };
  let chain = input.chain && input.chain.g === env.g ? input.chain : null;
  const dist = env.d?.[input.myUserId];
  if (typeof dist === 'string') {
    const [nB, cB] = dist.split('.');
    const n = bb(nB, 24); const c = bb(cB); const spk = bb(env.s, 32);
    if (n && c && spk) {
      const p = nacl.box.open(c, n, spk, input.me.secretKey);
      let o: Distribution | null = null;
      try { o = p ? JSON.parse(utf8Decode(p) ?? '') : null; } catch { o = null; }
      if (o && o.g === env.g && o.cid === input.conversationId && o.from === input.senderId && bb(o.ck, 32) && bb(o.sp, 32) && Number.isInteger(o.n)) {
        // Só aceita quando ainda não tem esta cadeia: voltar atrás reabria chaves já apagadas.
        if (!chain) chain = { g: o.g, n: o.n, ck: o.ck, sigPub: o.sp, skipped: [] };
      }
    }
  }
  if (!chain) return { ok: false, reason: 'no-chain' };
  const h = headerOf(input.conversationId, input.senderId, env.g, env.n);
  const c = bb(env.c); const sig = bb(env.sig, 64); const sp = bb(chain.sigPub, 32);
  if (!c || !sig || !sp) return { ok: false, reason: 'format' };
  if (!nacl.sign.detached.verify(concatBytes(h, c), sig, sp)) return { ok: false, reason: 'signature' };
  let mk: Uint8Array | null = null;
  const next: PeerChain = { ...chain, skipped: [...chain.skipped] };
  if (env.n < chain.n) {
    const i = next.skipped.findIndex((s) => s.n === env.n);
    if (i < 0) return { ok: false, reason: 'too-old' };
    mk = bb(next.skipped[i].mk, 32);
    next.skipped.splice(i, 1);
  } else {
    if (env.n - chain.n > GROUP_MAX_SKIP) return { ok: false, reason: 'too-far' };
    let ck = bb(chain.ck, 32)!;
    let n = chain.n;
    while (n < env.n) {
      const s = step(ck);
      next.skipped.push({ n, mk: toBase64(s.mk) });
      ck = s.ck; n += 1;
    }
    const s = step(ck);
    mk = s.mk;
    next.ck = toBase64(s.ck);
    next.n = env.n + 1;
    if (next.skipped.length > GROUP_MAX_SKIP) next.skipped = next.skipped.slice(-GROUP_MAX_SKIP);
  }
  if (!mk) return { ok: false, reason: 'format' };
  const { key, nonce } = groupKeys(mk, h);
  const p = nacl.secretbox.open(c, nonce, key);
  if (!p) return { ok: false, reason: 'decrypt' };
  const text = utf8Decode(p);
  if (text == null) return { ok: false, reason: 'format' };
  return { ok: true, text, chain: next, senderKey: env.s };
}
