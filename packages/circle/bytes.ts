// FDAIE Circle: byte helpers and canonical JSON. No cryptography here: encodings and comparisons only.
// Constant-time comparison comes from the audited library through primitives.ts.

export const utf8 = (s: string): Uint8Array => {
  // TextEncoder exists in Hermes (React Native 0.74 and later), Node and browsers.
  return new TextEncoder().encode(s);
};

export const fromUtf8 = (b: Uint8Array): string => new TextDecoder('utf-8', { fatal: true }).decode(b);

export function concat(...parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const HEX = '0123456789abcdef';

export function toHex(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += HEX[b[i] >> 4] + HEX[b[i] & 15];
  return s;
}

/** Lower or upper case hex, even length. Throws on anything else. */
export function fromHex(s: string): Uint8Array {
  if (typeof s !== 'string' || s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error('invalid hex');
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const B64U = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64U_INDEX = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64U.length; i++) t[B64U.charCodeAt(i)] = i;
  return t;
})();

/** Base64url without padding (RFC 4648 section 5). */
export function toB64u(b: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += B64U[(n >> 18) & 63] + B64U[(n >> 12) & 63] + B64U[(n >> 6) & 63] + B64U[n & 63];
  }
  const rest = b.length - i;
  if (rest === 1) {
    const n = b[i] << 16;
    out += B64U[(n >> 18) & 63] + B64U[(n >> 12) & 63];
  } else if (rest === 2) {
    const n = (b[i] << 16) | (b[i + 1] << 8);
    out += B64U[(n >> 18) & 63] + B64U[(n >> 12) & 63] + B64U[(n >> 6) & 63];
  }
  return out;
}

/** Strict base64url decoder: no padding, no whitespace, canonical trailing bits. Throws on invalid input. */
export function fromB64u(s: string): Uint8Array {
  if (typeof s !== 'string' || s.length % 4 === 1) throw new Error('invalid base64url');
  const full = Math.floor(s.length / 4);
  const rest = s.length % 4;
  const out = new Uint8Array(full * 3 + (rest === 0 ? 0 : rest - 1));
  const val = (i: number) => {
    const c = s.charCodeAt(i);
    const x = c < 128 ? B64U_INDEX[c] : -1;
    if (x < 0) throw new Error('invalid base64url');
    return x;
  };
  let o = 0;
  for (let i = 0; i < full * 4; i += 4) {
    const n = (val(i) << 18) | (val(i + 1) << 12) | (val(i + 2) << 6) | val(i + 3);
    out[o++] = (n >> 16) & 255; out[o++] = (n >> 8) & 255; out[o++] = n & 255;
  }
  const i = full * 4;
  if (rest === 2) {
    const a = val(i), b = val(i + 1);
    if (b & 15) throw new Error('invalid base64url');
    out[o++] = ((a << 2) | (b >> 4)) & 255;
  } else if (rest === 3) {
    const a = val(i), b = val(i + 1), c = val(i + 2);
    if (c & 3) throw new Error('invalid base64url');
    out[o++] = ((a << 2) | (b >> 4)) & 255;
    out[o++] = ((b << 4) | (c >> 2)) & 255;
  }
  return out;
}

/** Unsigned 64-bit big-endian encoding of a safe integer. */
export function u64be(n: number): Uint8Array {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('invalid u64');
  const out = new Uint8Array(8);
  let hi = Math.floor(n / 2 ** 32);
  let lo = n >>> 0;
  for (let i = 7; i >= 4; i--) { out[i] = lo & 255; lo >>>= 8; }
  for (let i = 3; i >= 0; i--) { out[i] = hi & 255; hi >>>= 8; }
  return out;
}

export function readU64be(b: Uint8Array, off: number): number {
  let hi = 0, lo = 0;
  for (let i = 0; i < 4; i++) hi = hi * 256 + b[off + i];
  for (let i = 4; i < 8; i++) lo = lo * 256 + b[off + i];
  const n = hi * 2 ** 32 + lo;
  if (!Number.isSafeInteger(n)) throw new Error('u64 out of range');
  return n;
}

// ---------------------------------------------------------------------------
// Canonical JSON: the bytes that are signed and hashed.
// Objects with keys sorted by UTF-16 code units, no whitespace, strings escaped by JSON.stringify,
// integers only (safe range), booleans, null and arrays. Anything else (floats, undefined, functions,
// non-plain objects) is rejected, so two implementations cannot disagree about the encoding.
// ---------------------------------------------------------------------------

export type Canonical = null | boolean | number | string | Canonical[] | { [k: string]: Canonical };

export function canonicalJson(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new Error('canonical JSON: only safe integers');
    return String(v);
  }
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(o[k])).join(',') + '}';
  }
  throw new Error('canonical JSON: unsupported value');
}

export const canonicalBytes = (v: unknown): Uint8Array => utf8(canonicalJson(v));

/** Parses JSON and checks that it is already in canonical form (rejects duplicate keys, floats, spacing). */
export function parseCanonical(bytes: Uint8Array): unknown {
  const text = fromUtf8(bytes);
  const v = JSON.parse(text) as unknown;
  if (canonicalJson(v) !== text) throw new Error('not canonical JSON');
  return v;
}
