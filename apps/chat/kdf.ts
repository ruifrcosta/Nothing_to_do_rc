// Conversas: derivação de chaves (lógica pura, testável).
//
// HMAC-SHA-512 (RFC 2104) e HKDF-SHA-512 (RFC 5869) sobre o SHA-512 da TweetNaCl (nacl.hash).
// Usados pela catraca dupla (ratchet.ts), pelas chaves de remetente dos grupos (senderkeys.ts) e pela
// cifra dos anexos (mediaCripto.ts). Testados com os vectores do RFC 4231 e contra o crypto do Node.
import nacl from 'tweetnacl';
import { utf8Encode } from './crypto';

const BLOCK = 128;

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function hmacSha512(key: Uint8Array, data: Uint8Array): Uint8Array {
  let k: Uint8Array = key.length > BLOCK ? nacl.hash(key) : key;
  const padded = new Uint8Array(BLOCK);
  padded.set(k);
  const ipad = new Uint8Array(BLOCK);
  const opad = new Uint8Array(BLOCK);
  for (let i = 0; i < BLOCK; i++) { ipad[i] = padded[i] ^ 0x36; opad[i] = padded[i] ^ 0x5c; }
  const inner = nacl.hash(concatBytes(ipad, data));
  const out = nacl.hash(concatBytes(opad, inner));
  padded.fill(0); k = new Uint8Array(0);
  return out;
}

/** HKDF-SHA-512. Sem sal, usa 64 zeros (RFC 5869). */
export function hkdf(ikm: Uint8Array, salt: Uint8Array | null, info: Uint8Array | string, length: number): Uint8Array {
  if (length <= 0 || length > 255 * 64) throw new Error('comprimento HKDF inválido');
  const prk = hmacSha512(salt && salt.length ? salt : new Uint8Array(64), ikm);
  const inf = typeof info === 'string' ? utf8Encode(info) : info;
  const out = new Uint8Array(length);
  let t: Uint8Array = new Uint8Array(0);
  let o = 0;
  for (let i = 1; o < length; i++) {
    t = hmacSha512(prk, concatBytes(t, inf, Uint8Array.of(i)));
    const take = Math.min(t.length, length - o);
    out.set(t.subarray(0, take), o);
    o += take;
  }
  prk.fill(0);
  return out;
}

export const sha512 = (b: Uint8Array) => nacl.hash(b);

/** Compara sem atalhos de tempo. */
export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export const isAllZero = (b: Uint8Array) => b.every((x) => x === 0);

export function u32(n: number): Uint8Array {
  return Uint8Array.of((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
}
