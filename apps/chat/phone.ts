// Conversas: número de telefone (lógica pura).
// O número fica escrito só neste telefone. Ao servidor vai apenas o SHA-256 do número normalizado
// (E.164) com um prefixo fixo da app; o servidor volta a misturá-lo com um segredo próprio (HMAC)
// antes de o guardar. A procura por número compara esses resumos e nunca o número em claro.
import { utf8Encode } from './crypto';

export const DEFAULT_COUNTRY = '244';
const HASH_PREFIX = 'nothing:conversas:telefone:v1:';

/** Indicativos com comprimento nacional conhecido; os restantes seguem a regra geral do E.164. */
const NATIONAL_LENGTH: Record<string, number> = { '244': 9, '351': 9, '258': 9, '238': 7, '239': 7, '245': 7 };

/**
 * Normaliza para E.164 (+ e só algarismos). Sem indicativo, assume Angola (+244).
 * Aceita espaços, hífenes, pontos, parênteses e 00 no início. Devolve null se não for um número válido.
 */
export function normalisePhone(input: string, defaultCountry = DEFAULT_COUNTRY): string | null {
  const raw = (input ?? '').trim();
  if (!raw || /[^0-9+\s().\-]/.test(raw)) return null;
  let s = raw.replace(/[\s().\-]/g, '');
  if (s.indexOf('+') > 0 || (s.match(/\+/g) ?? []).length > 1) return null;
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  let digits: string;
  if (s.startsWith('+')) digits = s.slice(1);
  else {
    const national = s.replace(/^0+/, '');
    const want = NATIONAL_LENGTH[defaultCountry];
    if (national.startsWith(defaultCountry) && want && national.length === defaultCountry.length + want) digits = national;
    else digits = defaultCountry + national;
  }
  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
  for (const [cc, len] of Object.entries(NATIONAL_LENGTH)) {
    if (digits.startsWith(cc)) {
      if (digits.length !== cc.length + len) return null;
      break;
    }
  }
  if (digits.startsWith('244') && !/^244[29]/.test(digits)) return null;
  return `+${digits}`;
}

/** Parece um número de telefone (pelo menos 9 algarismos, sem letras nem @). */
export function looksLikePhone(q: string): boolean {
  const v = (q ?? '').trim();
  if (!v || /[a-zA-Z@]/.test(v)) return false;
  return v.replace(/\D/g, '').length >= 9;
}

/** Mostra um número E.164 com espaços: +244 923 000 000. */
export function formatPhone(e164: string): string {
  const m = /^\+(\d+)$/.exec(e164 ?? '');
  if (!m) return e164 ?? '';
  const d = m[1];
  const cc = Object.keys(NATIONAL_LENGTH).find((c) => d.startsWith(c) && d.length === c.length + NATIONAL_LENGTH[c]);
  const ccLen = cc ? cc.length : Math.min(3, d.length - 6);
  const rest = d.slice(ccLen).replace(/(\d{3})(?=\d)/g, '$1 ');
  return `+${d.slice(0, ccLen)} ${rest}`.trim();
}

/** Esconde o meio do número, por exemplo +244 ******000. */
export function maskPhone(e164: string): string {
  const m = /^\+(\d+)$/.exec(e164 ?? '');
  if (!m) return '';
  const d = m[1];
  return `+${d.slice(0, 3)} ${'*'.repeat(Math.max(0, d.length - 6))}${d.slice(-3)}`;
}

// ---------------------------------------------------------------------------
// SHA-256 (FIPS 180-4), em JavaScript puro: a TweetNaCl só traz SHA-512.
// ---------------------------------------------------------------------------

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const total = Math.ceil((data.length + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(data);
  buf[data.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, Math.floor(bitLen / 2 ** 32));
  view.setUint32(total - 4, bitLen >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]);
  return out;
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const sha256Hex = (s: string) => toHex(sha256(utf8Encode(s)));

/** Resumo que vai ao servidor: SHA-256 de prefixo da app mais o número E.164. */
export function phoneHash(e164: string): string {
  if (!/^\+[1-9][0-9]{7,14}$/.test(e164)) throw new Error('número inválido');
  return sha256Hex(HASH_PREFIX + e164);
}

/**
 * Endereço para abrir o compositor de SMS do telefone com o texto (só quando a pessoa toca no botão).
 * A SMS é cobrada pelo operador conforme o tarifário.
 */
export function smsUri(body: string, to?: string | null): string {
  const n = to && /^\+?[0-9]{3,15}$/.test(to) ? to : '';
  return `sms:${n}?body=${encodeURIComponent(body.slice(0, 1000))}`;
}
