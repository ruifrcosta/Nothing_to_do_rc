// Imagem do resumo do treino em pontos (estilo NOTHING), gerada no telefone sem bibliotecas: uma grelha de pontos
// desenhada numa imagem PNG de 4 cores (2 bits por pixel, sem compressão), devolvida em base64 para partilhar.

const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'], J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], N: ['10001', '10001', '11001', '10101', '10011', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'], V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'], X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'], '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'], ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'], '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'], '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
};

export const foldUpper = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 .,:\-+/%]/g, ' ');
export const glyph = (ch: string) => FONT[ch] ?? FONT[' '];

/** Tela de pixels com 4 cores (índices 0 a 3). */
export class Canvas {
  px: Uint8Array;
  constructor(public w: number, public h: number, bg = 0) { this.px = new Uint8Array(w * h).fill(bg); }
  dot(cx: number, cy: number, r: number, c: number) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = x + 0.5 - cx, dy = y + 0.5 - cy; if (dx * dx + dy * dy <= r2) this.px[y * this.w + x] = c; }
  }
  /** Texto em pontos: cada pixel da letra 5x7 é um ponto com `pitch` píxeis de lado. Devolve a largura. */
  text(s: string, x: number, y: number, pitch: number, c: number, dim = -1, maxW = Infinity): number {
    let cx = x;
    for (const ch of foldUpper(s)) {
      if (cx - x + 6 * pitch > maxW) break;
      const g = glyph(ch);
      for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) {
        const on = g[gy][gx] === '1';
        if (on) this.dot(cx + gx * pitch + pitch / 2, y + gy * pitch + pitch / 2, pitch * 0.42, c);
        else if (dim >= 0) this.dot(cx + gx * pitch + pitch / 2, y + gy * pitch + pitch / 2, pitch * 0.16, dim);
      }
      cx += 6 * pitch;
    }
    return cx - x;
  }
}
export const textWidth = (s: string, pitch: number) => foldUpper(s).length * 6 * pitch;

// ---------------------------------------------------------------- PNG

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function adler32(bytes: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 65521; b = (b + a) % 65521; }
  return ((b << 16) | a) >>> 0;
}
/** zlib sem compressão (blocos guardados), válido para qualquer leitor de PNG. */
export function zlibStore(raw: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78; out[1] = 0x01;
  let o = 2;
  for (let b = 0; b < blocks; b++) {
    const s = b * 65535, len = Math.min(65535, raw.length - s);
    out[o++] = b === blocks - 1 ? 1 : 0;
    out[o++] = len & 0xff; out[o++] = len >>> 8; out[o++] = ~len & 0xff; out[o++] = (~len >>> 8) & 0xff;
    out.set(raw.subarray(s, s + len), o); o += len;
  }
  const ad = adler32(raw);
  out[o++] = ad >>> 24; out[o++] = (ad >>> 16) & 0xff; out[o++] = (ad >>> 8) & 0xff; out[o++] = ad & 0xff;
  return out;
}
const hex = (h: string) => { const v = h.replace('#', ''); const f = v.length === 3 ? v.split('').map((x) => x + x).join('') : v.slice(0, 6); const n = parseInt(f, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** PNG indexado de 2 bits a partir da tela e de 4 cores (hexadecimal). */
export function encodePng(cv: Canvas, colors: [string, string, string, string]): Uint8Array {
  const rowBytes = Math.ceil(cv.w / 4);
  const raw = new Uint8Array((rowBytes + 1) * cv.h);
  for (let y = 0; y < cv.h; y++) {
    const o = y * (rowBytes + 1);
    raw[o] = 0;
    for (let x = 0; x < cv.w; x++) raw[o + 1 + (x >> 2)] |= (cv.px[y * cv.w + x] & 3) << (6 - 2 * (x & 3));
  }
  const idat = zlibStore(raw);
  const chunks: [string, Uint8Array][] = [
    ['IHDR', new Uint8Array([cv.w >>> 24, (cv.w >>> 16) & 255, (cv.w >>> 8) & 255, cv.w & 255, cv.h >>> 24, (cv.h >>> 16) & 255, (cv.h >>> 8) & 255, cv.h & 255, 2, 3, 0, 0, 0])],
    ['PLTE', new Uint8Array(colors.flatMap(hex))],
    ['IDAT', idat],
    ['IEND', new Uint8Array(0)],
  ];
  const total = 8 + chunks.reduce((a, [, d]) => a + 12 + d.length, 0);
  const out = new Uint8Array(total);
  out.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  let o = 8;
  for (const [type, data] of chunks) {
    const len = data.length;
    out[o++] = len >>> 24; out[o++] = (len >>> 16) & 255; out[o++] = (len >>> 8) & 255; out[o++] = len & 255;
    const start = o;
    for (let i = 0; i < 4; i++) out[o++] = type.charCodeAt(i);
    out.set(data, o); o += len;
    const c = crc32(out, start, o);
    out[o++] = c >>> 24; out[o++] = (c >>> 16) & 255; out[o++] = (c >>> 8) & 255; out[o++] = c & 255;
  }
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (b === undefined ? '=' : B64[(n >> 6) & 63]) + (c === undefined ? '=' : B64[n & 63]);
  }
  return s;
}

// ---------------------------------------------------------------- cartão do resumo

export type SummaryCard = {
  title: string; date: string; minutes: number; volumeKg: number; sets: number; prs: number;
  lines: string[];
};

/** Cartão 1080 x 1350 em pontos: título, quatro números grandes e os exercícios. Cores: fundo, pontos apagados, tinta, destaque. */
export function summaryPng(card: SummaryCard, colors: [string, string, string, string]): Uint8Array {
  const W = 1080, H = 1350, M = 72;
  const cv = new Canvas(W, H, 0);
  // Grelha de fundo muito discreta.
  for (let y = 36; y < H; y += 36) for (let x = 36; x < W; x += 36) cv.dot(x, y, 2.2, 1);
  cv.text('NOTHING TREINO', M, M, 8, 3);
  cv.text(card.date, W - M - textWidth(card.date, 8), M, 8, 2);
  const title = foldUpper(card.title).trim() || 'TREINO';
  const pitch = Math.max(12, Math.min(26, Math.floor((W - 2 * M) / (Math.max(1, title.length) * 6))));
  cv.text(title, M, 190, pitch, 2, 1, W - 2 * M);
  const fmt = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const stats: [string, string][] = [[String(card.minutes), 'MINUTOS'], [fmt(card.volumeKg), 'KG DE VOLUME'], [String(card.sets), 'SERIES'], [String(card.prs), 'RECORDES']];
  stats.forEach(([v, l], i) => {
    const x = M + (i % 2) * ((W - 2 * M) / 2);
    const y = 400 + Math.floor(i / 2) * 230;
    cv.text(v, x, y, 20, i === 3 && card.prs > 0 ? 3 : 2);
    cv.text(l, x, y + 160, 6, 2);
  });
  let y = 900;
  for (const line of card.lines.slice(0, 6)) { cv.text(line, M, y, 6, 2, -1, W - 2 * M); y += 62; }
  for (let x = M; x < W - M; x += 24) cv.dot(x, H - M, 4, 3);
  return encodePng(cv, colors);
}
