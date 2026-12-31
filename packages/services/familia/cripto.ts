// Família: cifra ponta a ponta dos dados partilhados (lógica pura, testada em __tests__/familia-cripto.test.ts).
//
// O mesmo esquema das Conversas nos grupos (apps/chat/senderkeys.ts, docs/CONVERSAS.md, secção 5), com outro rótulo:
// * cada membro tem, em cada família, uma cadeia própria: ck avança com HMAC-SHA-512 (0x02) a cada envio e a chave
//   da mensagem é HMAC(ck, 0x01); quem tem a cadeia na posição n não consegue recuar (sigilo para trás);
// * cada cadeia tem um par Ed25519: só o dono assina, os outros verificam (ninguém se faz passar por outro membro);
// * a cadeia vai cifrada com nacl.box entre as chaves de identidade da Família (X25519, family_members.public_key)
//   para quem ainda não a tem, dentro do próprio envelope;
// * cadeia nova quando alguém sai, a cada 1000 envios ou 7 dias: quem saiu deixa de ler.
// O cabeçalho autenticado leva a família, o remetente, o tipo (kind, a única coisa que o servidor vê além de quem e
// quando), a geração e a posição: o servidor não pode mudar um envelope de família, de autor nem de tipo.
// As apps não importam outras apps, por isso HMAC, HKDF e Base64 estão aqui; os testes conferem que dão o mesmo
// resultado que os das Conversas e que o crypto do Node. Unificar num pacote comum fica proposto em docs/FAMILIA.md.
import nacl from 'tweetnacl';

// ---------------------------------------------------------------- bytes

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const IDX = (() => { const t = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i; return t; })();

export function toBase64(b: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  if (b.length - i === 1) { const n = b[i] << 16; out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '=='; }
  else if (b.length - i === 2) { const n = (b[i] << 16) | (b[i + 1] << 8); out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '='; }
  return out;
}

export function fromBase64(s: unknown): Uint8Array | null {
  if (typeof s !== 'string' || s.length % 4 !== 0) return null;
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  const len = (s.length / 4) * 3 - pad;
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    let n = 0;
    for (let j = 0; j < 4; j++) {
      const c = s.charCodeAt(i + j);
      let v = 0;
      if (c === 61 && i + j >= s.length - pad) v = 0;
      else { v = c < 128 ? IDX[c] : -1; if (v < 0) return null; }
      n = (n << 6) | v;
    }
    if (o < len) out[o++] = (n >> 16) & 255;
    if (o < len) out[o++] = (n >> 8) & 255;
    if (o < len) out[o++] = n & 255;
  }
  return out;
}

/** Base64 para ligações (sem + / =). */
export const toBase64Url = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function fromBase64Url(s: unknown): Uint8Array | null {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) return null;
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return fromBase64(t + '='.repeat((4 - (t.length % 4)) % 4));
}

export function utf8Encode(s: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; } else c = 0xfffd;
    } else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

export function utf8Decode(b: Uint8Array): string | null {
  let out = '';
  for (let i = 0; i < b.length;) {
    const c = b[i++];
    let cp: number;
    const cont = (k: number) => i + k < b.length && (b[i + k] & 0xc0) === 0x80;
    if (c < 0x80) cp = c;
    else if (c >= 0xc2 && c < 0xe0) { if (!cont(0)) return null; cp = ((c & 31) << 6) | (b[i++] & 63); }
    else if (c >= 0xe0 && c < 0xf0) {
      if (!cont(0) || !cont(1)) return null;
      cp = ((c & 15) << 12) | ((b[i] & 63) << 6) | (b[i + 1] & 63); i += 2;
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return null;
    } else if (c >= 0xf0 && c < 0xf5) {
      if (!cont(0) || !cont(1) || !cont(2)) return null;
      cp = ((c & 7) << 18) | ((b[i] & 63) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63); i += 3;
      if (cp < 0x10000 || cp > 0x10ffff) return null;
    } else return null;
    if (cp >= 0x10000) { cp -= 0x10000; out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023)); } else out += String.fromCharCode(cp);
  }
  return out;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export const u32 = (n: number) => Uint8Array.of((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------- HMAC e HKDF (SHA-512)

export function hmacSha512(key: Uint8Array, data: Uint8Array): Uint8Array {
  const k = key.length > 128 ? nacl.hash(key) : key;
  const ipad = new Uint8Array(128); const opad = new Uint8Array(128);
  for (let i = 0; i < 128; i++) { const x = i < k.length ? k[i] : 0; ipad[i] = x ^ 0x36; opad[i] = x ^ 0x5c; }
  return nacl.hash(concatBytes(opad, nacl.hash(concatBytes(ipad, data))));
}

export function hkdf(ikm: Uint8Array, salt: Uint8Array | null, info: Uint8Array | string, length: number): Uint8Array {
  if (length <= 0 || length > 255 * 64) throw new Error('comprimento HKDF inválido');
  const prk = hmacSha512(salt && salt.length ? salt : new Uint8Array(64), ikm);
  const inf = typeof info === 'string' ? utf8Encode(info) : info;
  const out = new Uint8Array(length);
  let t: Uint8Array = new Uint8Array(0);
  for (let i = 1, o = 0; o < length; i++) {
    t = hmacSha512(prk, concatBytes(t, inf, Uint8Array.of(i)));
    const take = Math.min(t.length, length - o);
    out.set(t.subarray(0, take), o);
    o += take;
  }
  return out;
}

/** SHA-512 de um texto, em hexadecimal (o servidor calcula o mesmo com digest(..., 'sha512')). */
export const sha512Hex = (s: string) => toHex(nacl.hash(utf8Encode(s)));

// ---------------------------------------------------------------- chaves de remetente da família

export const PREFIXO = 'fam1:';
export const MAX_SALTO = 2000;
export const RODAR_ENVIOS = 1000;
export const RODAR_MS = 7 * 86400_000;
export const REENVIAR_CADA = 100;
const INFO = 'NOTHING-Familia-GRUPO';

export type ParChaves = { publicKey: Uint8Array; secretKey: Uint8Array };
export type CadeiaPropria = { g: string; n: number; ck: string; sigPub: string; sigSec: string; criada: number; enviadaA: string[] };
export type CadeiaAlheia = { g: string; n: number; ck: string; sigPub: string; saltadas: { n: number; mk: string }[] };
export type Destinatario = { userId: string; publicKey: string };
type Envelope = { v: 1; s: string; g: string; n: number; c: string; sig: string; d?: Record<string, string> };
type Distribuicao = { g: string; n: number; ck: string; sp: string; fid: string; de: string };

const bytes = (s: unknown, len?: number): Uint8Array | null => {
  const v = fromBase64(s);
  return !v || (len !== undefined && v.length !== len) ? null : v;
};

export function novaCadeia(agora = Date.now()): CadeiaPropria {
  const sig = nacl.sign.keyPair();
  return { g: toBase64(nacl.randomBytes(9)), n: 0, ck: toBase64(nacl.randomBytes(32)), sigPub: toBase64(sig.publicKey), sigSec: toBase64(sig.secretKey), criada: agora, enviadaA: [] };
}

/** Precisa de cadeia nova? (sem cadeia, alguém que a tinha saiu, velha ou muito usada) */
export function precisaRodar(c: CadeiaPropria | null, membros: string[], agora = Date.now()): boolean {
  if (!c) return true;
  if (c.enviadaA.some((u) => !membros.includes(u))) return true;
  return c.n >= RODAR_ENVIOS || agora - c.criada > RODAR_MS;
}

const passo = (ck: Uint8Array) => ({ mk: hmacSha512(ck, Uint8Array.of(1)).slice(0, 32), ck: hmacSha512(ck, Uint8Array.of(2)).slice(0, 32) });
const cabecalho = (fid: string, de: string, tipo: string, g: string, n: number) => concatBytes(utf8Encode(`${fid}\u0000${de}\u0000${tipo}\u0000${g}\u0000`), u32(n));
function chaves(mk: Uint8Array, h: Uint8Array) {
  const okm = hkdf(mk, null, concatBytes(utf8Encode(INFO), nacl.hash(h)), 56);
  return { key: okm.slice(0, 32), nonce: okm.slice(32, 56) };
}

/** Preenche até múltiplos de 64 bytes, para o tamanho não revelar o conteúdo (por exemplo, o nome de uma app). */
function preencher(b: Uint8Array): Uint8Array {
  const total = Math.ceil((b.length + 4) / 64) * 64;
  const out = new Uint8Array(total);
  out.set(u32(b.length), 0);
  out.set(b, 4);
  return out;
}
function tirarPreenchimento(b: Uint8Array): Uint8Array | null {
  if (b.length < 4) return null;
  const n = ((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3];
  return n > b.length - 4 ? null : b.slice(4, 4 + n);
}

/** Cifra para a família. Devolve a cadeia avançada; a anterior não pode voltar a ser usada. */
export function cifrar(i: {
  cadeia: CadeiaPropria; texto: string; familia: string; de: string; tipo: string; eu: ParChaves; destinatarios: Destinatario[];
}): { cadeia: CadeiaPropria; envelope: string } {
  const ck = bytes(i.cadeia.ck, 32); const sigSec = bytes(i.cadeia.sigSec, 64);
  if (!ck || !sigSec) throw new Error('cadeia inválida');
  const h = cabecalho(i.familia, i.de, i.tipo, i.cadeia.g, i.cadeia.n);
  const s = passo(ck);
  const { key, nonce } = chaves(s.mk, h);
  const c = nacl.secretbox(preencher(utf8Encode(i.texto)), nonce, key);
  const sig = nacl.sign.detached(concatBytes(h, c), sigSec);
  const reenviar = i.cadeia.n > 0 && i.cadeia.n % REENVIAR_CADA === 0;
  const alvo = i.destinatarios.filter((r) => reenviar || !i.cadeia.enviadaA.includes(r.userId));
  let d: Record<string, string> | undefined;
  if (alvo.length) {
    d = {};
    const p = utf8Encode(JSON.stringify({ g: i.cadeia.g, n: i.cadeia.n, ck: i.cadeia.ck, sp: i.cadeia.sigPub, fid: i.familia, de: i.de } satisfies Distribuicao));
    for (const r of alvo) {
      const pk = bytes(r.publicKey, 32);
      if (!pk) continue;
      const n = nacl.randomBytes(24);
      d[r.userId] = `${toBase64(n)}.${toBase64(nacl.box(p, n, pk, i.eu.secretKey))}`;
    }
  }
  const env: Envelope = { v: 1, s: toBase64(i.eu.publicKey), g: i.cadeia.g, n: i.cadeia.n, c: toBase64(c), sig: toBase64(sig), ...(d ? { d } : {}) };
  const enviadaA = [...new Set([...i.cadeia.enviadaA.filter((u) => i.destinatarios.some((r) => r.userId === u)), ...alvo.map((t) => t.userId)])];
  return { cadeia: { ...i.cadeia, n: i.cadeia.n + 1, ck: toBase64(s.ck), enviadaA }, envelope: PREFIXO + JSON.stringify(env) };
}

function ler(raw: unknown): Envelope | null {
  if (typeof raw !== 'string' || !raw.startsWith(PREFIXO) || raw.length > 65536) return null;
  let o: any;
  try { o = JSON.parse(raw.slice(PREFIXO.length)); } catch { return null; }
  if (!o || o.v !== 1 || typeof o.s !== 'string' || typeof o.g !== 'string' || !Number.isInteger(o.n) || o.n < 0 || typeof o.c !== 'string' || typeof o.sig !== 'string') return null;
  if (o.d !== undefined && (typeof o.d !== 'object' || o.d === null || Array.isArray(o.d))) return null;
  return o as Envelope;
}

export type Abertura =
  | { ok: true; texto: string; cadeia: CadeiaAlheia }
  | { ok: false; motivo: 'formato' | 'sem-cadeia' | 'assinatura' | 'antiga' | 'longe' | 'decifrar' | 'chave' };

/** Abre um envelope. chaveEsperada: a chave de identidade fixada do remetente (recusa qualquer outra). */
export function decifrar(i: {
  raw: unknown; cadeia: CadeiaAlheia | null; eu: ParChaves; euId: string; familia: string; de: string; tipo: string; chaveEsperada: string;
}): Abertura {
  const env = ler(i.raw);
  if (!env) return { ok: false, motivo: 'formato' };
  if (env.s !== i.chaveEsperada) return { ok: false, motivo: 'chave' };
  let cadeia = i.cadeia && i.cadeia.g === env.g ? i.cadeia : null;
  const dist = env.d?.[i.euId];
  if (!cadeia && typeof dist === 'string') {
    const [nB, cB] = dist.split('.');
    const n = bytes(nB, 24); const c = bytes(cB); const spk = bytes(env.s, 32);
    if (n && c && spk) {
      const p = nacl.box.open(c, n, spk, i.eu.secretKey);
      let o: Distribuicao | null = null;
      try { o = p ? JSON.parse(utf8Decode(p) ?? '') : null; } catch { o = null; }
      if (o && o.g === env.g && o.fid === i.familia && o.de === i.de && bytes(o.ck, 32) && bytes(o.sp, 32) && Number.isInteger(o.n) && o.n >= 0) {
        cadeia = { g: o.g, n: o.n, ck: o.ck, sigPub: o.sp, saltadas: [] };
      }
    }
  }
  if (!cadeia) return { ok: false, motivo: 'sem-cadeia' };
  const h = cabecalho(i.familia, i.de, i.tipo, env.g, env.n);
  const c = bytes(env.c); const sig = bytes(env.sig, 64); const sp = bytes(cadeia.sigPub, 32);
  if (!c || !sig || !sp) return { ok: false, motivo: 'formato' };
  if (!nacl.sign.detached.verify(concatBytes(h, c), sig, sp)) return { ok: false, motivo: 'assinatura' };
  const prox: CadeiaAlheia = { ...cadeia, saltadas: [...cadeia.saltadas] };
  let mk: Uint8Array | null;
  if (env.n < cadeia.n) {
    const k = prox.saltadas.findIndex((x) => x.n === env.n);
    if (k < 0) return { ok: false, motivo: 'antiga' };
    mk = bytes(prox.saltadas[k].mk, 32);
    prox.saltadas.splice(k, 1);
  } else {
    if (env.n - cadeia.n > MAX_SALTO) return { ok: false, motivo: 'longe' };
    let ck = bytes(cadeia.ck, 32)!;
    for (let n = cadeia.n; n < env.n; n++) { const s = passo(ck); prox.saltadas.push({ n, mk: toBase64(s.mk) }); ck = s.ck; }
    const s = passo(ck);
    mk = s.mk;
    prox.ck = toBase64(s.ck);
    prox.n = env.n + 1;
    if (prox.saltadas.length > MAX_SALTO) prox.saltadas = prox.saltadas.slice(-MAX_SALTO);
  }
  if (!mk) return { ok: false, motivo: 'formato' };
  const { key, nonce } = chaves(mk, h);
  const p = nacl.secretbox.open(c, nonce, key);
  const sem = p ? tirarPreenchimento(p) : null;
  const texto = sem ? utf8Decode(sem) : null;
  if (texto == null) return { ok: false, motivo: 'decifrar' };
  return { ok: true, texto, cadeia: prox };
}

// ---------------------------------------------------------------- cópia local cifrada e verificação

/** Cifra a cópia local (dados recebidos, cadeias) com a chave local do cofre do telefone. */
export function selarLocal(texto: string, chave: Uint8Array): string {
  const n = nacl.randomBytes(24);
  return `l1.${toBase64(n)}.${toBase64(nacl.secretbox(utf8Encode(texto), n, chave))}`;
}
export function abrirLocal(raw: unknown, chave: Uint8Array): string | null {
  if (typeof raw !== 'string' || !raw.startsWith('l1.')) return null;
  const [, nB, cB] = raw.split('.');
  const n = bytes(nB, 24); const c = bytes(cB);
  if (!n || !c) return null;
  const p = nacl.secretbox.open(c, n, chave);
  return p ? utf8Decode(p) : null;
}

/**
 * Código de verificação de 6 algarismos entre duas pessoas: igual nos dois telefones quando as chaves são as
 * certas. Ao entrar por convite, comparam-no lado a lado (ou por chamada) para afastar um servidor que troque chaves.
 */
export function codigoVerificacao(a: { userId: string; chave: string }, b: { userId: string; chave: string }): string {
  const [x, y] = [a, b].sort((p, q) => (p.userId < q.userId ? -1 : 1));
  const h = nacl.hash(utf8Encode(`NOTHING-Familia-VERIFICAR\u0000${x.userId}\u0000${x.chave}\u0000${y.userId}\u0000${y.chave}`));
  const n = ((h[0] << 24) >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3];
  return String(n % 1_000_000).padStart(6, '0');
}
