import { ACCENTS, type AccentName } from '@nothing/core/theme';

/*
 * Contas de cor para ligar o tema do NOTHING ao tema do telefone (funções puras, testadas em
 * __tests__/launcher-sistema.test.ts).
 */

export function hexRgb(hex: string): [number, number, number] | null {
  const h = hex.trim().replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Saturação (HSL) de 0 a 1. */
export function saturation(hex: string): number {
  const c = hexRgb(hex);
  if (!c) return 0;
  const [r, g, b] = c.map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return 0;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

/**
 * Cor de destaque pouco viva (cinzento, areia): o Android ignora cores neutras ao escolher a cor de partida
 * do sistema e pode usar o azul de origem. Serve para avisar antes de aplicar.
 */
export const isMuted = (hex: string) => saturation(hex) < 0.3;

/** Distância entre duas cores, ponderada como a vista humana (fórmula "redmean"). */
export function colorDistance(a: string, b: string): number {
  const x = hexRgb(a), y = hexRgb(b);
  if (!x || !y) return Number.POSITIVE_INFINITY;
  const rm = (x[0] + y[0]) / 2;
  const dr = x[0] - y[0], dg = x[1] - y[1], db = x[2] - y[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

/** Cor de destaque do NOTHING mais próxima de uma cor do telefone. */
export function nearestAccent(hex: string): AccentName {
  let best: AccentName = 'vermelho';
  let d = Number.POSITIVE_INFINITY;
  for (const [name, value] of Object.entries(ACCENTS) as [AccentName, string][]) {
    const k = colorDistance(hex, value);
    if (k < d) { d = k; best = name; }
  }
  return best;
}

/** Cor de partida do telefone: a cor dinâmica principal (Android 12 ou superior) ou a cor viva do fundo. */
export function phoneSeed(dynamic: { a1_500?: string } | null | undefined, wallpaper: { vivid?: string; dominant?: string } | null | undefined): string | null {
  const d = dynamic?.a1_500;
  if (d && hexRgb(d)) return d;
  const w = wallpaper?.vivid ?? wallpaper?.dominant;
  return w && hexRgb(w) ? w : null;
}
