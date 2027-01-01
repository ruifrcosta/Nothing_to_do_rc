// Conversas: cifra ponta a ponta (lógica pura, sem módulos nativos, para poder ser testada).
//
// Primitivas: TweetNaCl (porta auditada da NaCl). Cada telefone tem um par de chaves X25519 (nacl.box).
// A chave privada nunca sai do telefone (keys.ts guarda-a no cofre do Android Keystore).
//
// Mensagem (envelope e2e1):
// 1. Gera uma chave de conteúdo K e um nonce aleatórios para cada mensagem.
// 2. Cifra o conteúdo com secretbox (XSalsa20 e Poly1305) e K. O conteúdo leva o texto, a conversa,
//    o remetente, a hora e um identificador aleatório, e é preenchido até múltiplos de 64 bytes.
// 3. Para cada destinatário, incluindo o próprio remetente, cifra K com nacl.box (X25519, XSalsa20 e
//    Poly1305) entre a chave privada do remetente e a chave pública do destinatário, com nonce próprio.
// O nacl.box autentica o remetente: só quem tem a chave privada correspondente à chave pública "s"
// consegue produzir a caixa. Ao abrir, confirma-se que a conversa e o remetente dentro do conteúdo
// são os mesmos da linha no servidor, para o servidor não poder mudar a mensagem de sítio ou de autor.
// O servidor guarda só o envelope; não tem K nem chaves privadas.
import nacl from 'tweetnacl';
import { tChat } from './i18n';

// ---------------------------------------------------------------------------
// Bytes, Base64 e UTF-8
// ---------------------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return out;
}

/** Descodifica Base64 normal (com preenchimento). Devolve null se o texto não for Base64 válido. */
export function fromBase64(s: unknown): Uint8Array | null {
  if (typeof s !== 'string' || s.length % 4 !== 0) return null;
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  const len = (s.length / 4) * 3 - pad;
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const v = [0, 0, 0, 0];
    for (let j = 0; j < 4; j++) {
      const c = s.charCodeAt(i + j);
      const isPad = c === 61 && i + j >= s.length - pad;
      if (isPad) { v[j] = 0; continue; }
      const x = c < 128 ? B64_INDEX[c] : -1;
      if (x < 0) return null;
      v[j] = x;
    }
    const n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3];
    if (o < len) out[o++] = (n >> 16) & 255;
    if (o < len) out[o++] = (n >> 8) & 255;
    if (o < len) out[o++] = n & 255;
  }
  return out;
}

export function utf8Encode(s: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      else c = 0xfffd;
    } else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

/** Descodifica UTF-8. Devolve null se houver sequências inválidas. */
export function utf8Decode(b: Uint8Array): string | null {
  let out = '';
  for (let i = 0; i < b.length;) {
    const c = b[i++];
    let cp: number;
    if (c < 0x80) cp = c;
    else if (c >= 0xc2 && c < 0xe0) {
      if (i >= b.length || (b[i] & 0xc0) !== 0x80) return null;
      cp = ((c & 31) << 6) | (b[i++] & 63);
    } else if (c >= 0xe0 && c < 0xf0) {
      if (i + 1 >= b.length || (b[i] & 0xc0) !== 0x80 || (b[i + 1] & 0xc0) !== 0x80) return null;
      cp = ((c & 15) << 12) | ((b[i] & 63) << 6) | (b[i + 1] & 63);
      i += 2;
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return null;
    } else if (c >= 0xf0 && c < 0xf5) {
      if (i + 2 >= b.length || (b[i] & 0xc0) !== 0x80 || (b[i + 1] & 0xc0) !== 0x80 || (b[i + 2] & 0xc0) !== 0x80) return null;
      cp = ((c & 7) << 18) | ((b[i] & 63) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63);
      i += 3;
      if (cp < 0x10000 || cp > 0x10ffff) return null;
    } else return null;
    if (cp >= 0x10000) {
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    } else out += String.fromCharCode(cp);
  }
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ---------------------------------------------------------------------------
// Aleatoriedade
// ---------------------------------------------------------------------------

/** Liga um gerador seguro (por exemplo o SecureRandom do Android). Sem ele, a cifra fica desligada. */
export function setRandomSource(fill: (n: number) => Uint8Array) {
  nacl.setPRNG((x: Uint8Array, n: number) => {
    const b = fill(n);
    if (!(b instanceof Uint8Array) || b.length !== n) throw new Error('gerador aleatório inválido');
    x.set(b);
  });
}

/** Verdadeiro quando há um gerador aleatório seguro (nunca se usa Math.random para chaves). */
export function hasSecureRandom(): boolean {
  try { return nacl.randomBytes(1).length === 1; } catch { return false; }
}

export const randomBytes = (n: number) => nacl.randomBytes(n);

/** Identificador aleatório curto (16 bytes em Base64), para mensagens e tramas. */
export const randomId = () => toBase64(nacl.randomBytes(16));

// ---------------------------------------------------------------------------
// Chaves
// ---------------------------------------------------------------------------

export type KeyPair = { publicKey: Uint8Array; secretKey: Uint8Array };
export type StoredKeyPair = { pk: string; sk: string };

export const KEY_B64_LENGTH = 44;
const KEY_RE = /^[A-Za-z0-9+/]{43}=$/;

export function generateKeyPair(): KeyPair {
  const k = nacl.box.keyPair();
  return { publicKey: k.publicKey, secretKey: k.secretKey };
}

/** Uma chave pública em Base64 válida (32 bytes). */
export const validPublicKey = (s: unknown): s is string => typeof s === 'string' && KEY_RE.test(s) && fromBase64(s)?.length === 32;

export const serializeKeyPair = (k: KeyPair): StoredKeyPair => ({ pk: toBase64(k.publicKey), sk: toBase64(k.secretKey) });

/** Lê um par guardado e confirma que a chave pública corresponde à privada. */
export function parseKeyPair(v: unknown): KeyPair | null {
  const o = v as Partial<StoredKeyPair> | null;
  if (!o || typeof o !== 'object') return null;
  const sk = fromBase64(o.sk);
  const pk = fromBase64(o.pk);
  if (!sk || sk.length !== 32 || !pk || pk.length !== 32) return null;
  const derived = nacl.box.keyPair.fromSecretKey(sk).publicKey;
  if (!nacl.verify(derived, pk)) return null;
  return { publicKey: pk, secretKey: sk };
}

// ---------------------------------------------------------------------------
// Envelope das mensagens
// ---------------------------------------------------------------------------

export const ENVELOPE_PREFIX = 'e2e1:';
export const ENVELOPE_MAX = 65536;
export const MAX_RECIPIENTS = 64;
const PAD_BLOCK = 64;

export type Recipient = { userId: string; publicKey: string };
type EnvelopeV1 = { v: 1; s: string; n: string; c: string; k: Record<string, string> };
type Inner = { t: string; cid: string; from: string; ts: number; i: string; p?: string; x?: unknown };

export type SealInput = {
  text: string;
  conversationId: string;
  senderId: string;
  sender: KeyPair;
  recipients: Recipient[];
  sentAt?: number;
  /** Conteúdo rico (conteudo.ts): anexos, reacções, edições... Versões antigas mostram só "text". */
  content?: unknown;
  /** Identificador interno a usar (por omissão, um aleatório novo). */
  innerId?: string;
};

export const isEnvelope = (s: unknown): s is string => typeof s === 'string' && s.startsWith(ENVELOPE_PREFIX);

/** Preenche o JSON até múltiplos de 64 bytes, para o tamanho não revelar o comprimento exacto. */
function padded(inner: Omit<Inner, 'p'>): Uint8Array {
  const base = utf8Encode(JSON.stringify({ ...inner, p: '' }));
  const extra = (PAD_BLOCK - (base.length % PAD_BLOCK)) % PAD_BLOCK;
  return utf8Encode(JSON.stringify({ ...inner, p: ' '.repeat(extra) }));
}

/** Cifra uma mensagem para os destinatários dados. O remetente é sempre incluído para poder reler. */
export function sealMessage(input: SealInput): string {
  const { text, conversationId, senderId, sender } = input;
  const list = new Map<string, Uint8Array>();
  for (const r of [{ userId: senderId, publicKey: toBase64(sender.publicKey) }, ...input.recipients]) {
    const pk = fromBase64(r.publicKey);
    if (!r.userId || !pk || pk.length !== 32) throw new Error(`chave pública inválida para ${r.userId}`);
    list.set(r.userId, pk);
  }
  if (list.size > MAX_RECIPIENTS) throw new Error('destinatários a mais');
  const key = nacl.randomBytes(nacl.secretbox.keyLength);
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const inner = padded({ t: text, cid: conversationId, from: senderId, ts: input.sentAt ?? Date.now(), i: input.innerId ?? randomId(), ...(input.content !== undefined ? { x: input.content } : {}) });
  const c = nacl.secretbox(inner, nonce, key);
  const k: Record<string, string> = {};
  for (const [uid, pk] of list) {
    const n = nacl.randomBytes(nacl.box.nonceLength);
    k[uid] = `${toBase64(n)}.${toBase64(nacl.box(key, n, pk, sender.secretKey))}`;
  }
  const env: EnvelopeV1 = { v: 1, s: toBase64(sender.publicKey), n: toBase64(nonce), c: toBase64(c), k };
  const out = ENVELOPE_PREFIX + JSON.stringify(env);
  if (out.length > ENVELOPE_MAX) throw new Error('mensagem cifrada grande demais');
  return out;
}

export type OpenFailure = 'format' | 'not-for-me' | 'tampered' | 'mismatch';
export type OpenResult =
  | { ok: true; text: string; senderKey: string; sentAt: number; innerId: string; content?: unknown }
  | { ok: false; reason: OpenFailure; senderKey?: string };

export type OpenContext = {
  myUserId: string;
  me: KeyPair;
  conversationId: string;
  senderId: string;
  /** Cache opcional de chaves partilhadas (nacl.box.before), por chave pública do remetente. */
  shared?: Map<string, Uint8Array>;
};

function parseEnvelope(raw: unknown): EnvelopeV1 | null {
  if (!isEnvelope(raw) || raw.length > ENVELOPE_MAX) return null;
  let o: any;
  try { o = JSON.parse(raw.slice(ENVELOPE_PREFIX.length)); } catch { return null; }
  if (!o || o.v !== 1 || typeof o.s !== 'string' || typeof o.n !== 'string' || typeof o.c !== 'string') return null;
  if (!o.k || typeof o.k !== 'object' || Array.isArray(o.k)) return null;
  return o as EnvelopeV1;
}

/** Abre um envelope. Falha sem excepções: formato inválido, não é para mim, alterado ou fora de sítio. */
export function openMessage(raw: unknown, ctx: OpenContext): OpenResult {
  const env = parseEnvelope(raw);
  if (!env) return { ok: false, reason: 'format' };
  const senderPk = fromBase64(env.s);
  const nonce = fromBase64(env.n);
  const c = fromBase64(env.c);
  if (!senderPk || senderPk.length !== 32 || !nonce || nonce.length !== 24 || !c || c.length < nacl.secretbox.overheadLength) {
    return { ok: false, reason: 'format' };
  }
  const entry = env.k[ctx.myUserId];
  if (typeof entry !== 'string') return { ok: false, reason: 'not-for-me', senderKey: env.s };
  const [nB64, bB64, extra] = entry.split('.');
  const n = fromBase64(nB64);
  const b = fromBase64(bB64);
  if (extra !== undefined || !n || n.length !== 24 || !b) return { ok: false, reason: 'format', senderKey: env.s };
  let shared = ctx.shared?.get(env.s);
  if (!shared) {
    shared = nacl.box.before(senderPk, ctx.me.secretKey);
    ctx.shared?.set(env.s, shared);
  }
  const key = nacl.box.open.after(b, n, shared);
  if (!key || key.length !== 32) return { ok: false, reason: 'tampered', senderKey: env.s };
  const plain = nacl.secretbox.open(c, nonce, key);
  if (!plain) return { ok: false, reason: 'tampered', senderKey: env.s };
  const r = readInner(utf8Decode(plain), ctx.conversationId, ctx.senderId);
  return r.ok ? { ...r, senderKey: env.s } : { ok: false, reason: r.reason, senderKey: env.s };
}

/** Conteúdo interno (JSON preenchido) para os envelopes com catraca (e2e2) e de grupo (e2g1). */
export function buildInner(input: { text: string; conversationId: string; senderId: string; sentAt?: number; innerId?: string; content?: unknown }): string {
  const bytes = padded({ t: input.text, cid: input.conversationId, from: input.senderId, ts: input.sentAt ?? Date.now(), i: input.innerId ?? randomId(), ...(input.content !== undefined ? { x: input.content } : {}) });
  return utf8Decode(bytes) ?? '';
}

/** Lê e confere o conteúdo interno: a conversa e o remetente têm de ser os da linha no servidor. */
export function readInner(json: string | null, conversationId: string, senderId: string):
  | { ok: true; text: string; sentAt: number; innerId: string; content?: unknown }
  | { ok: false; reason: OpenFailure } {
  let inner: Inner;
  try { inner = JSON.parse(json ?? ''); } catch { return { ok: false, reason: 'format' }; }
  if (!inner || typeof inner.t !== 'string' || typeof inner.ts !== 'number' || typeof inner.i !== 'string') return { ok: false, reason: 'format' };
  if (inner.cid !== conversationId || inner.from !== senderId) return { ok: false, reason: 'mismatch' };
  return { ok: true, text: inner.t, sentAt: inner.ts, innerId: inner.i, ...(inner.x !== undefined ? { content: inner.x } : {}) };
}

/** Chave pública do remetente escrita no envelope (sem a verificar), ou null. */
export function envelopeSenderKey(raw: unknown): string | null {
  const env = parseEnvelope(raw);
  return env && validPublicKey(env.s) ? env.s : null;
}

// ---------------------------------------------------------------------------
// Caixa directa (Perto de mim): uma só pessoa do outro lado.
// ---------------------------------------------------------------------------

export function sealDirect(payload: string, peerPublicKey: string, me: KeyPair): { n: string; c: string } {
  const pk = fromBase64(peerPublicKey);
  if (!pk || pk.length !== 32) throw new Error('chave pública inválida');
  const n = nacl.randomBytes(nacl.box.nonceLength);
  return { n: toBase64(n), c: toBase64(nacl.box(utf8Encode(payload), n, pk, me.secretKey)) };
}

export function openDirect(box: { n: unknown; c: unknown }, peerPublicKey: string, me: KeyPair): string | null {
  const pk = fromBase64(peerPublicKey);
  const n = fromBase64(box.n);
  const c = fromBase64(box.c);
  if (!pk || pk.length !== 32 || !n || n.length !== 24 || !c) return null;
  const plain = nacl.box.open(c, n, pk, me.secretKey);
  return plain ? utf8Decode(plain) : null;
}

// ---------------------------------------------------------------------------
// Número de segurança (para confirmar uma pessoa ao vivo)
// ---------------------------------------------------------------------------

const FP_VERSION = utf8Encode('nothing-conversas-fp-v1');
export const FP_ITERATIONS = 1024;

/** 30 algarismos que resumem a chave pública de uma pessoa (SHA-512 repetido). */
export function fingerprintDigits(userId: string, publicKey: string, iterations = FP_ITERATIONS): string {
  const pk = fromBase64(publicKey);
  if (!pk || pk.length !== 32) throw new Error('chave pública inválida');
  let h = nacl.hash(concat(FP_VERSION, pk, utf8Encode(userId)));
  for (let i = 0; i < iterations; i++) h = nacl.hash(concat(h, pk));
  let out = '';
  for (let i = 0; i < 30; i += 5) {
    // 5 bytes (40 bits) cabem com folga num número de JavaScript.
    const v = h[i] * 2 ** 32 + h[i + 1] * 2 ** 24 + h[i + 2] * 2 ** 16 + h[i + 3] * 2 ** 8 + h[i + 4];
    out += String(v % 100000).padStart(5, '0');
  }
  return out;
}

/** Número de segurança de duas pessoas: igual nos dois telefones, porque a ordem é fixa. */
export function safetyNumber(a: { userId: string; publicKey: string }, b: { userId: string; publicKey: string }): string {
  const x = fingerprintDigits(a.userId, a.publicKey);
  const y = fingerprintDigits(b.userId, b.publicKey);
  return x < y ? x + y : y + x;
}

/** Divide em grupos de 5 algarismos, 4 grupos por linha. */
export function formatSafetyNumber(digits: string): string[] {
  const groups = digits.match(/.{1,5}/g) ?? [];
  const lines: string[] = [];
  for (let i = 0; i < groups.length; i += 4) lines.push(groups.slice(i, i + 4).join(' '));
  return lines;
}

/** Compara o que a pessoa escreveu com o número esperado, ignorando espaços. */
export const sameSafetyNumber = (typed: string, expected: string) => typed.replace(/\D/g, '') === expected.replace(/\D/g, '');

// ---------------------------------------------------------------------------
// Chaves conhecidas de cada contacto (confiança no primeiro uso, com aviso quando mudam)
// ---------------------------------------------------------------------------

export type Pin = { key: string; verified: boolean; known: string[]; changedAt?: number };
export type Pins = Record<string, Pin>;
/** new: nunca vista; same: igual; verified: igual e confirmada ao vivo; old: chave anterior; changed: mudou. */
export type KeyCheck = 'new' | 'same' | 'verified' | 'old' | 'changed';

export function checkKey(pin: Pin | undefined, key: string): KeyCheck {
  if (!pin) return 'new';
  if (pin.key === key) return pin.verified ? 'verified' : 'same';
  if (pin.known.includes(key)) return 'old';
  return 'changed';
}

/** Aceita uma chave (primeira vez ou depois de mudar). A verificação ao vivo perde-se quando a chave muda. */
export function acceptKey(pin: Pin | undefined, key: string, now = Date.now()): Pin {
  if (pin && pin.key === key) return pin;
  const known = [...new Set([...(pin?.known ?? []), ...(pin ? [pin.key] : [])])].filter((k) => k !== key).slice(-10);
  return pin ? { key, verified: false, known, changedAt: now } : { key, verified: false, known };
}

export function setVerified(pin: Pin | undefined, key: string, verified: boolean, now = Date.now()): Pin {
  const base = acceptKey(pin, key, now);
  return { ...base, verified };
}

/** Limpa o que veio do armazenamento: só entradas com chaves válidas. */
export function cleanPins(v: unknown): Pins {
  const out: Pins = {};
  if (!v || typeof v !== 'object') return out;
  for (const [uid, p] of Object.entries(v as Record<string, any>)) {
    if (!p || !validPublicKey(p.key)) continue;
    out[uid] = {
      key: p.key,
      verified: p.verified === true,
      known: Array.isArray(p.known) ? p.known.filter(validPublicKey).slice(-10) : [],
      ...(typeof p.changedAt === 'number' ? { changedAt: p.changedAt } : {}),
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Decisão antes de enviar numa conversa
// ---------------------------------------------------------------------------

export type SendPlan =
  | { kind: 'e2e'; recipients: Recipient[] }
  | { kind: 'needs-plain'; missing: string[] }
  | { kind: 'key-changed'; changed: string[] };

/**
 * Decide como enviar: cifrada para todos, ou parar porque falta a chave de alguém (versão antiga da app)
 * ou porque a chave de alguém mudou e ainda não foi aceite.
 */
export function planSend(otherIds: string[], serverKeys: Record<string, string | undefined>, pins: Pins): SendPlan {
  const missing = otherIds.filter((id) => !validPublicKey(serverKeys[id]));
  if (missing.length) return { kind: 'needs-plain', missing };
  const changed = otherIds.filter((id) => {
    const c = checkKey(pins[id], serverKeys[id] as string);
    return c === 'changed' || c === 'old';
  });
  if (changed.length) return { kind: 'key-changed', changed };
  return { kind: 'e2e', recipients: otherIds.map((id) => ({ userId: id, publicKey: serverKeys[id] as string })) };
}

/** Texto de uma notificação: nunca mostra o conteúdo (as mensagens cifradas não podem ser lidas pelo servidor). */
export function notificationText(count: number): { title: string; body: string } {
  return { get title() { return tChat('crypto.conversas'); }, body: tChat('crypto.mensagens_novas', { count: Math.max(1, count) }) };
}
