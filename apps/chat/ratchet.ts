// Conversas: sigilo futuro nas conversas a dois (lógica pura, testável).
//
// Acordo inicial ao estilo X3DH (Signal) e catraca dupla (Double Ratchet), só com primitivas da TweetNaCl:
// * X25519 (nacl.scalarMult) para as trocas Diffie-Hellman;
// * HKDF e HMAC com SHA-512 (kdf.ts) para as cadeias de chaves;
// * XSalsa20 e Poly1305 (nacl.secretbox) para cifrar cada mensagem com uma chave usada uma só vez;
// * Ed25519 (nacl.sign) para assinar a pré-chave assinada.
//
// Acordo inicial (Alice começa, Bob publicou um pacote de pré-chaves):
//   DH1 = DH(IKa, SPKb), DH2 = DH(EKa, IKb), DH3 = DH(EKa, SPKb), DH4 = DH(EKa, OPKb) se houver.
//   SK = HKDF(0xFF x 32 || DH1 || DH2 || DH3 [|| DH4], sal de zeros, "NOTHING-Conversas-X3DH").
//   AD = IKa || IKb. IK é a chave X25519 já publicada em device_keys e fixada em cada telefone (crypto.ts).
// A segurança assenta na IK fixada: sem a chave privada de IKb ninguém calcula DH2. A assinatura da SPK
// (chave Ed25519 derivada da IK por HKDF) impede que o servidor troque a SPK sem se notar.
//
// Catraca dupla (especificação da Signal, secções 3 e 5):
//   KDF_RK(rk, dh) = HKDF(dh, sal rk, "NOTHING-Conversas-RK") -> rk', ck
//   KDF_CK(ck)     = HMAC(ck, 0x01) -> chave da mensagem; HMAC(ck, 0x02) -> ck'
//   Cifra: HKDF(mk, info = "NOTHING-Conversas-MSG" || SHA-512(AD || cabeçalho)) -> chave e nonce do secretbox.
//   O cabeçalho entra na derivação: qualquer alteração ao cabeçalho faz falhar a abertura.
// Mensagens fora de ordem: as chaves saltadas ficam guardadas (até MAX_SKIP por passo e MAX_STORED no total,
// e só durante SKIPPED_TTL_MS); cada uma é apagada logo que é usada.
// Corridas (as duas pessoas começam ao mesmo tempo): cada contacto pode ter até MAX_SESSIONS sessões;
// a que decifra com sucesso passa para a frente e é a usada para enviar.
import nacl from 'tweetnacl';
import { fromBase64, toBase64, utf8Decode, utf8Encode, type KeyPair } from './crypto';
import { concatBytes, equalBytes, hkdf, hmacSha512, isAllZero, sha512, u32 } from './kdf';

export const RATCHET_PREFIX = 'e2e2:';
export const MAX_SKIP = 1000;
export const MAX_STORED = 2000;
export const SKIPPED_TTL_MS = 30 * 86400_000;
export const MAX_SESSIONS = 3;

const INFO_X3DH = 'NOTHING-Conversas-X3DH';
const INFO_RK = 'NOTHING-Conversas-RK';
const INFO_MSG = 'NOTHING-Conversas-MSG';
const INFO_SIGN = 'NOTHING-Conversas-assinatura';
const SPK_LABEL = utf8Encode('NOTHING-SPK');

export class RatchetError extends Error {
  constructor(public code: 'format' | 'signature' | 'no-session' | 'no-prekey' | 'too-many-skipped' | 'decrypt' | 'low-order' | 'duplicate', msg?: string) {
    super(msg ?? code);
  }
}

// ---------------------------------------------------------------------------
// Primitivas
// ---------------------------------------------------------------------------

function dh(secret: Uint8Array, pub: Uint8Array): Uint8Array {
  const out = nacl.scalarMult(secret, pub);
  // Pontos de ordem baixa dão sempre zero: recusa, porque o segredo deixaria de depender da outra parte.
  if (isAllZero(out)) throw new RatchetError('low-order');
  return out;
}

const b = (s: string, len?: number): Uint8Array => {
  const v = fromBase64(s);
  if (!v || (len !== undefined && v.length !== len)) throw new RatchetError('format');
  return v;
};

export function kdfRk(rk: Uint8Array, dhOut: Uint8Array): { rk: Uint8Array; ck: Uint8Array } {
  const out = hkdf(dhOut, rk, INFO_RK, 64);
  return { rk: out.slice(0, 32), ck: out.slice(32, 64) };
}

export function kdfCk(ck: Uint8Array): { ck: Uint8Array; mk: Uint8Array } {
  return { mk: hmacSha512(ck, Uint8Array.of(1)).slice(0, 32), ck: hmacSha512(ck, Uint8Array.of(2)).slice(0, 32) };
}

/** Chave e nonce de uma mensagem, ligados ao AD e ao cabeçalho. */
export function messageKeys(mk: Uint8Array, ad: Uint8Array, header: Uint8Array): { key: Uint8Array; nonce: Uint8Array } {
  const okm = hkdf(mk, null, concatBytes(utf8Encode(INFO_MSG), sha512(concatBytes(ad, header))), 56);
  return { key: okm.slice(0, 32), nonce: okm.slice(32, 56) };
}

// ---------------------------------------------------------------------------
// Pré-chaves (lado de quem recebe a primeira mensagem)
// ---------------------------------------------------------------------------

/** Par Ed25519 para assinar pré-chaves, derivado da chave privada de identidade (não precisa de ser guardado). */
export function signingKeyPair(identitySecret: Uint8Array): nacl.SignKeyPair {
  return nacl.sign.keyPair.fromSeed(hkdf(identitySecret, null, INFO_SIGN, 32));
}

export type SignedPrekey = { id: number; pub: string; sec: string; sig: string; at: number };
export type OneTimePrekey = { id: number; pub: string; sec: string };

export function generateSignedPrekey(identitySecret: Uint8Array, id: number, now = Date.now()): SignedPrekey {
  const k = nacl.box.keyPair();
  const sig = nacl.sign.detached(concatBytes(SPK_LABEL, u32(id), k.publicKey), signingKeyPair(identitySecret).secretKey);
  return { id, pub: toBase64(k.publicKey), sec: toBase64(k.secretKey), sig: toBase64(sig), at: now };
}

export function generateOneTimePrekeys(startId: number, count: number): OneTimePrekey[] {
  const out: OneTimePrekey[] = [];
  for (let i = 0; i < count; i++) {
    const k = nacl.box.keyPair();
    out.push({ id: (startId + i) >>> 0, pub: toBase64(k.publicKey), sec: toBase64(k.secretKey) });
  }
  return out;
}

/** O que o servidor devolve ao pedir as pré-chaves de alguém (só chaves públicas). */
export type PrekeyBundle = {
  identityKey: string; signKey: string;
  spkId: number; spk: string; spkSig: string;
  opkId?: number | null; opk?: string | null;
};

export function verifyBundle(bundle: PrekeyBundle): boolean {
  try {
    const sig = b(bundle.spkSig, 64);
    const sk = b(bundle.signKey, 32);
    const spk = b(bundle.spk, 32);
    b(bundle.identityKey, 32);
    if (bundle.opk != null) b(bundle.opk, 32);
    return nacl.sign.detached.verify(concatBytes(SPK_LABEL, u32(bundle.spkId), spk), sig, sk);
  } catch { return false; }
}

// ---------------------------------------------------------------------------
// Acordo inicial
// ---------------------------------------------------------------------------

const F = new Uint8Array(32).fill(0xff);

export type InitHeader = { ik: string; ek: string; spk: number; opk?: number };

export function x3dhInitiate(me: KeyPair, bundle: PrekeyBundle, ephemeral = nacl.box.keyPair()): { sk: Uint8Array; ad: Uint8Array; init: InitHeader } {
  if (!verifyBundle(bundle)) throw new RatchetError('signature', 'assinatura da pré-chave inválida');
  const ikB = b(bundle.identityKey, 32);
  const spkB = b(bundle.spk, 32);
  const parts = [F, dh(me.secretKey, spkB), dh(ephemeral.secretKey, ikB), dh(ephemeral.secretKey, spkB)];
  if (bundle.opk) parts.push(dh(ephemeral.secretKey, b(bundle.opk, 32)));
  const sk = hkdf(concatBytes(...parts), null, INFO_X3DH, 32);
  const init: InitHeader = { ik: toBase64(me.publicKey), ek: toBase64(ephemeral.publicKey), spk: bundle.spkId, ...(bundle.opk && bundle.opkId != null ? { opk: bundle.opkId } : {}) };
  return { sk, ad: concatBytes(me.publicKey, ikB), init };
}

export function x3dhRespond(me: KeyPair, spkSecret: Uint8Array, opkSecret: Uint8Array | null, init: InitHeader): { sk: Uint8Array; ad: Uint8Array } {
  const ikA = b(init.ik, 32);
  const ekA = b(init.ek, 32);
  const parts = [F, dh(spkSecret, ikA), dh(me.secretKey, ekA), dh(spkSecret, ekA)];
  if (init.opk !== undefined) {
    if (!opkSecret) throw new RatchetError('no-prekey', 'pré-chave de uso único já usada ou desconhecida');
    parts.push(dh(opkSecret, ekA));
  }
  return { sk: hkdf(concatBytes(...parts), null, INFO_X3DH, 32), ad: concatBytes(ikA, me.publicKey) };
}

// ---------------------------------------------------------------------------
// Estado da catraca (tudo em Base64 para poder ser gravado como JSON)
// ---------------------------------------------------------------------------

export type Skipped = { dh: string; n: number; mk: string; at: number };
export type RatchetState = {
  v: 1;
  /** Chave de identidade da outra pessoa (X25519). */
  remote: string;
  ad: string;
  rk: string;
  dhs: { pub: string; sec: string };
  dhr: string | null;
  cks: string | null;
  ckr: string | null;
  ns: number; nr: number; pn: number;
  skipped: Skipped[];
  /** Enquanto não chega resposta, cada mensagem leva o cabeçalho inicial. */
  init?: InitHeader;
  created: number;
  used: number;
};

export type Header = { dh: string; pn: number; n: number };

export function headerBytes(h: Header): Uint8Array {
  return concatBytes(b(h.dh, 32), u32(h.pn), u32(h.n));
}

export function initAlice(sk: Uint8Array, ad: Uint8Array, remoteIdentity: string, remoteSpk: string, init: InitHeader, now = Date.now(), dhs = nacl.box.keyPair()): RatchetState {
  const r = kdfRk(sk, dh(dhs.secretKey, b(remoteSpk, 32)));
  return {
    v: 1, remote: remoteIdentity, ad: toBase64(ad), rk: toBase64(r.rk),
    dhs: { pub: toBase64(dhs.publicKey), sec: toBase64(dhs.secretKey) }, dhr: remoteSpk,
    cks: toBase64(r.ck), ckr: null, ns: 0, nr: 0, pn: 0, skipped: [], init, created: now, used: now,
  };
}

export function initBob(sk: Uint8Array, ad: Uint8Array, remoteIdentity: string, spk: { pub: string; sec: string }, now = Date.now()): RatchetState {
  return {
    v: 1, remote: remoteIdentity, ad: toBase64(ad), rk: toBase64(sk), dhs: { pub: spk.pub, sec: spk.sec }, dhr: null,
    cks: null, ckr: null, ns: 0, nr: 0, pn: 0, skipped: [], created: now, used: now,
  };
}

const clone = (s: RatchetState): RatchetState => ({ ...s, dhs: { ...s.dhs }, skipped: s.skipped.map((x) => ({ ...x })), ...(s.init ? { init: { ...s.init } } : {}) });

export type RatchetMessage = { h: Header; c: string; init?: InitHeader };

/** Cifra; devolve o estado novo (o antigo não deve voltar a ser usado). */
export function ratchetEncrypt(state: RatchetState, plaintext: Uint8Array, now = Date.now()): { state: RatchetState; msg: RatchetMessage } {
  if (!state.cks) throw new RatchetError('no-session', 'sem cadeia de envio');
  const s = clone(state);
  const { ck, mk } = kdfCk(b(s.cks!, 32));
  s.cks = toBase64(ck);
  const h: Header = { dh: s.dhs.pub, pn: s.pn, n: s.ns };
  s.ns += 1;
  s.used = now;
  const { key, nonce } = messageKeys(mk, b(s.ad), headerBytes(h));
  const c = nacl.secretbox(plaintext, nonce, key);
  mk.fill(0); key.fill(0);
  return { state: s, msg: { h, c: toBase64(c), ...(s.init ? { init: s.init } : {}) } };
}

function pruneSkipped(s: RatchetState, now: number) {
  s.skipped = s.skipped.filter((k) => now - k.at < SKIPPED_TTL_MS);
  if (s.skipped.length > MAX_STORED) s.skipped = s.skipped.slice(-MAX_STORED);
}

function skipTo(s: RatchetState, until: number, now: number) {
  if (!s.ckr) return;
  if (until - s.nr > MAX_SKIP) throw new RatchetError('too-many-skipped');
  let ck = b(s.ckr, 32);
  while (s.nr < until) {
    const r = kdfCk(ck);
    s.skipped.push({ dh: s.dhr!, n: s.nr, mk: toBase64(r.mk), at: now });
    ck = r.ck;
    s.nr += 1;
  }
  s.ckr = toBase64(ck);
}

function dhRatchet(s: RatchetState, h: Header) {
  s.pn = s.ns;
  s.ns = 0;
  s.nr = 0;
  s.dhr = h.dh;
  const r1 = kdfRk(b(s.rk, 32), dh(b(s.dhs.sec, 32), b(s.dhr, 32)));
  s.ckr = toBase64(r1.ck);
  const next = nacl.box.keyPair();
  s.dhs = { pub: toBase64(next.publicKey), sec: toBase64(next.secretKey) };
  const r2 = kdfRk(r1.rk, dh(next.secretKey, b(s.dhr, 32)));
  s.rk = toBase64(r2.rk);
  s.cks = toBase64(r2.ck);
}

/** Decifra; não altera o estado recebido. Em caso de falha lança RatchetError e o estado fica como estava. */
export function ratchetDecrypt(state: RatchetState, msg: RatchetMessage, now = Date.now()): { state: RatchetState; plaintext: Uint8Array } {
  const h = msg.h;
  if (!h || typeof h.dh !== 'string' || !Number.isInteger(h.n) || !Number.isInteger(h.pn) || h.n < 0 || h.pn < 0) throw new RatchetError('format');
  const c = b(msg.c);
  const hb = headerBytes(h);
  const ad = b(state.ad);
  const open = (mk: Uint8Array) => {
    const { key, nonce } = messageKeys(mk, ad, hb);
    return nacl.secretbox.open(c, nonce, key);
  };
  const s = clone(state);
  const idx = s.skipped.findIndex((k) => k.dh === h.dh && k.n === h.n);
  if (idx >= 0) {
    const p = open(b(s.skipped[idx].mk, 32));
    if (!p) throw new RatchetError('decrypt');
    s.skipped.splice(idx, 1);
    s.used = now;
    return { state: s, plaintext: p };
  }
  if (h.dh !== s.dhr) {
    if (s.dhr && h.pn - s.nr > MAX_SKIP) throw new RatchetError('too-many-skipped');
    if (s.dhr) skipTo(s, h.pn, now);
    dhRatchet(s, h);
  } else if (h.n < s.nr) {
    // Já usada e apagada: repetição.
    throw new RatchetError('duplicate');
  }
  skipTo(s, h.n, now);
  const r = kdfCk(b(s.ckr!, 32));
  const p = open(r.mk);
  if (!p) throw new RatchetError('decrypt');
  s.ckr = toBase64(r.ck);
  s.nr += 1;
  // A outra pessoa respondeu: o cabeçalho inicial deixa de ser preciso.
  delete s.init;
  pruneSkipped(s, now);
  s.used = now;
  return { state: s, plaintext: p };
}

// ---------------------------------------------------------------------------
// Envelope e2e2 (o que vai para o servidor em messages.e2e)
// ---------------------------------------------------------------------------

export type RatchetEnvelope = { v: 2; s: string; h: Header; c: string; i?: InitHeader };

export function encodeRatchetEnvelope(senderIdentity: string, msg: RatchetMessage): string {
  const env: RatchetEnvelope = { v: 2, s: senderIdentity, h: msg.h, c: msg.c, ...(msg.init ? { i: msg.init } : {}) };
  return RATCHET_PREFIX + JSON.stringify(env);
}

export const isRatchetEnvelope = (s: unknown): s is string => typeof s === 'string' && s.startsWith(RATCHET_PREFIX);

export function decodeRatchetEnvelope(raw: unknown): RatchetEnvelope | null {
  if (!isRatchetEnvelope(raw) || raw.length > 65536) return null;
  let o: any;
  try { o = JSON.parse(raw.slice(RATCHET_PREFIX.length)); } catch { return null; }
  if (!o || o.v !== 2 || typeof o.s !== 'string' || typeof o.c !== 'string' || !o.h || typeof o.h.dh !== 'string') return null;
  if (!Number.isInteger(o.h.n) || !Number.isInteger(o.h.pn)) return null;
  if (o.i && (typeof o.i.ik !== 'string' || typeof o.i.ek !== 'string' || !Number.isInteger(o.i.spk))) return null;
  if (o.i && o.i.ik !== o.s) return null;
  return o as RatchetEnvelope;
}

// ---------------------------------------------------------------------------
// Livro de sessões de um telefone (por contacto) e as pré-chaves privadas que publicou
// ---------------------------------------------------------------------------

export type PrekeyStore = { spk: SignedPrekey[]; opk: OneTimePrekey[]; nextOpkId: number; nextSpkId: number };
export type SessionBook = Record<string, RatchetState[]>;

export const emptyPrekeys = (): PrekeyStore => ({ spk: [], opk: [], nextOpkId: 1, nextSpkId: 1 });

/** Pré-chave assinada nova a cada 7 dias; as antigas ficam 30 dias para mensagens atrasadas. */
export const SPK_ROTATE_MS = 7 * 86400_000;
export const SPK_KEEP_MS = 30 * 86400_000;
export const OPK_TARGET = 50;
export const OPK_LOW = 15;

export function rotatePrekeys(store: PrekeyStore, identitySecret: Uint8Array, now = Date.now()): { store: PrekeyStore; changed: boolean; newOpks: OneTimePrekey[]; spk: SignedPrekey } {
  let s: PrekeyStore = { ...store, spk: [...store.spk], opk: [...store.opk] };
  let changed = false;
  let current = s.spk[s.spk.length - 1];
  if (!current || now - current.at > SPK_ROTATE_MS) {
    current = generateSignedPrekey(identitySecret, s.nextSpkId, now);
    s.spk.push(current);
    s.nextSpkId += 1;
    changed = true;
  }
  s.spk = s.spk.filter((k) => k === current || now - k.at < SPK_KEEP_MS);
  let newOpks: OneTimePrekey[] = [];
  if (s.opk.length < OPK_LOW) {
    newOpks = generateOneTimePrekeys(s.nextOpkId, OPK_TARGET - s.opk.length);
    s.opk.push(...newOpks);
    s.nextOpkId = (s.nextOpkId + newOpks.length) >>> 0;
    changed = true;
  }
  return { store: s, changed, newOpks, spk: current };
}

export type EncryptOut = { book: SessionBook; envelope: string };

/** Cifra para um contacto: usa a sessão da frente ou cria uma com o pacote de pré-chaves dado. */
export function encryptFor(book: SessionBook, peerId: string, me: KeyPair, plaintext: string, bundle: PrekeyBundle | null, now = Date.now()): EncryptOut {
  const list = book[peerId] ?? [];
  let state = list.find((x) => !!x.cks) ?? null;
  if (!state) {
    if (!bundle) throw new RatchetError('no-session', 'sem sessão nem pré-chaves');
    const { sk, ad, init } = x3dhInitiate(me, bundle);
    state = initAlice(sk, ad, bundle.identityKey, bundle.spk, init, now);
  }
  const { state: next, msg } = ratchetEncrypt(state, utf8Encode(plaintext), now);
  const rest = list.filter((x) => x !== state);
  return { book: { ...book, [peerId]: [next, ...rest].slice(0, MAX_SESSIONS) }, envelope: encodeRatchetEnvelope(toBase64(me.publicKey), msg) };
}

export type DecryptOut =
  | { ok: true; book: SessionBook; prekeys: PrekeyStore; text: string; senderKey: string; newSession: boolean }
  | { ok: false; reason: RatchetError['code'] };

/** Decifra uma mensagem de um contacto. Gasta a pré-chave de uso único quando a mensagem abre uma sessão. */
export function decryptFrom(book: SessionBook, prekeys: PrekeyStore, peerId: string, me: KeyPair, raw: unknown, now = Date.now()): DecryptOut {
  const env = decodeRatchetEnvelope(raw);
  if (!env) return { ok: false, reason: 'format' };
  const list = book[peerId] ?? [];
  const msg: RatchetMessage = { h: env.h, c: env.c };
  // 1. Sessões existentes (da outra pessoa com esta identidade).
  let lastErr: RatchetError['code'] = 'no-session';
  for (const st of list) {
    if (st.remote !== env.s) continue;
    const knows = st.dhr === env.h.dh || st.skipped.some((k) => k.dh === env.h.dh) || !env.i;
    if (!knows && env.i) continue;
    try {
      const r = ratchetDecrypt(st, msg, now);
      const text = utf8Decode(r.plaintext);
      if (text == null) return { ok: false, reason: 'format' };
      return { ok: true, book: { ...book, [peerId]: [r.state, ...list.filter((x) => x !== st)].slice(0, MAX_SESSIONS) }, prekeys, text, senderKey: env.s, newSession: false };
    } catch (e) { lastErr = e instanceof RatchetError ? e.code : 'decrypt'; }
  }
  // 2. Mensagem que abre uma sessão nova.
  if (!env.i) return { ok: false, reason: lastErr };
  const spk = prekeys.spk.find((k) => k.id === env.i!.spk);
  if (!spk) return { ok: false, reason: 'no-prekey' };
  const opk = env.i.opk !== undefined ? prekeys.opk.find((k) => k.id === env.i!.opk) ?? null : null;
  try {
    const { sk, ad } = x3dhRespond(me, b(spk.sec, 32), opk ? b(opk.sec, 32) : null, env.i);
    const fresh = initBob(sk, ad, env.s, { pub: spk.pub, sec: spk.sec }, now);
    const r = ratchetDecrypt(fresh, msg, now);
    const text = utf8Decode(r.plaintext);
    if (text == null) return { ok: false, reason: 'format' };
    const nextPrekeys = opk ? { ...prekeys, opk: prekeys.opk.filter((k) => k !== opk) } : prekeys;
    return { ok: true, book: { ...book, [peerId]: [r.state, ...list].slice(0, MAX_SESSIONS) }, prekeys: nextPrekeys, text, senderKey: env.s, newSession: true };
  } catch (e) {
    return { ok: false, reason: e instanceof RatchetError ? e.code : 'decrypt' };
  }
}

/** Esquece as sessões de um contacto (por exemplo quando a chave dele muda e a pessoa aceita a nova). */
export function dropSessions(book: SessionBook, peerId: string): SessionBook {
  const next = { ...book };
  delete next[peerId];
  return next;
}

/** Limpa o que veio do armazenamento. */
export function cleanBook(v: unknown): SessionBook {
  const out: SessionBook = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, list] of Object.entries(v as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const ok = list.filter((s: any) => s && s.v === 1 && typeof s.rk === 'string' && typeof s.ad === 'string' && s.dhs && typeof s.dhs.sec === 'string');
    if (ok.length) out[k] = ok.slice(0, MAX_SESSIONS) as RatchetState[];
  }
  return out;
}

export const sameKey = (a: Uint8Array, bb: Uint8Array) => equalBytes(a, bb);
