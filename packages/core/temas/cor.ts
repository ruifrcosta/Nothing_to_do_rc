/*
 * Contas de cor do sistema de temas (funções puras, sem React Native, testadas em __tests__/temas-*.test.ts).
 * Contraste segundo as WCAG 2.2: luminância relativa sRGB e razão (L1 + 0,05) / (L2 + 0,05).
 */

export type RGB = [number, number, number];
export type HSL = [number, number, number];

/** Lê #RGB ou #RRGGBB. Devolve null para texto que não é uma cor. */
export function parseHex(hex: string): RGB | null {
  if (typeof hex !== 'string') return null;
  const h = hex.trim().replace(/^#/, '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const isHex = (hex: unknown): hex is string => typeof hex === 'string' && parseHex(hex) !== null;

export function toHex([r, g, b]: RGB): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** Normaliza para #RRGGBB em maiúsculas; null se não for cor. */
export function normHex(hex: string): string | null {
  const c = parseHex(hex);
  return c ? toHex(c) : null;
}

/** Luminância relativa (0 a 1). */
export function luminance(hex: string): number {
  const c = parseHex(hex);
  if (!c) return 0;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste entre duas cores (1 a 21). */
export function contrast(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  const [hi, lo] = x > y ? [x, y] : [y, x];
  return (hi + 0.05) / (lo + 0.05);
}

export function rgbToHsl([r, g, b]: RGB): HSL {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  return [h, s, l];
}

export function hslToRgb([h, s, l]: HSL): RGB {
  const hh = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [f(hh + 1 / 3) * 255, f(hh) * 255, f(hh - 1 / 3) * 255];
}

/** Cor a partir de matiz (0 a 360), saturação e luminosidade (0 a 1). */
export const hsl = (h: number, s: number, l: number) => toHex(hslToRgb([h, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l))]));

export function hexToHsl(hex: string): HSL {
  const c = parseHex(hex);
  return c ? rgbToHsl(c) : [0, 0, 0];
}

/** Mistura a com b (t = 0 dá a, t = 1 dá b). */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a), y = parseHex(b);
  if (!x || !y) return normHex(a) ?? '#000000';
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as RGB);
}

/** #RRGGBBAA ou rgba() para transparências. */
export function withAlpha(hex: string, a: number): string {
  const c = parseHex(hex) ?? [0, 0, 0];
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, Math.min(1, a))})`;
}

/**
 * Ajusta a luminosidade de uma cor, mantendo a matiz, até ter pelo menos `ratio` de contraste com todos os fundos.
 * Afasta-se do fundo mais próximo (mais clara sobre fundos escuros, mais escura sobre fundos claros). Se não
 * conseguir, devolve preto ou branco, o que tiver mais contraste.
 */
export function ensureContrast(color: string, backgrounds: string[], ratio: number): string {
  const ok = (c: string) => backgrounds.every((b) => contrast(c, b) >= ratio);
  const start = normHex(color) ?? '#000000';
  if (ok(start)) return start;
  const [h, s, l0] = hexToHsl(start);
  const avgL = backgrounds.reduce((n, b) => n + luminance(b), 0) / Math.max(1, backgrounds.length);
  const dirs = avgL > 0.18 ? [-1, 1] : [1, -1];
  for (const dir of dirs) {
    for (let l = l0; l >= 0 && l <= 1; l += dir * 0.01) {
      const c = hsl(h, s, l);
      if (ok(c)) return c;
    }
  }
  const black = '#000000', white = '#FFFFFF';
  const min = (c: string) => Math.min(...backgrounds.map((b) => contrast(c, b)));
  return min(black) >= min(white) ? black : white;
}

/** Texto sobre uma cor: branco quando chega a 4,5:1, senão a cor escura indicada (ou preto). */
export function inkOn(bg: string, dark = '#111111', light = '#FFFFFF'): string {
  if (contrast(light, bg) >= 4.5) return light;
  if (contrast(dark, bg) >= 4.5) return dark;
  return contrast(light, bg) >= contrast(dark, bg) ? light : dark;
}
