import { contrast, ensureContrast, mix } from './cor';
import type { Modo, Tema } from './modelo';
import { paletaDe } from './tokens';

/*
 * Cores do teclado tiradas do tema, para o teclado do NOTHING ficar igual ao resto do sistema.
 * O formato é o do JSON lido por KbSettings e Palette (modules/ponto/android/.../keyboard/KeyboardPrefs.kt)
 * no modo "tema": bg, key, keyText, special, specialText, accent, accentText e border.
 */

export type CoresTeclado = {
  bg: string; key: string; keyPressed: string; keyText: string;
  special: string; specialText: string; accent: string; accentText: string; border: string;
  shape: 'arredondado' | 'quadrado' | 'pilula' | 'contorno'; font: 'sistema' | 'ponto';
};

export function coresTeclado(t: Tema, modo: Modo): CoresTeclado {
  const p = paletaDe(t, modo);
  const dark = modo === 'dark';
  const bg = dark ? p.bg : mix(p.bg, p.line, 0.45);
  const key = dark ? mix(p.bg, p.ink, 0.1) : p.card;
  const special = dark ? mix(p.bg, p.ink, 0.19) : mix(p.bg, p.ink, 0.16);
  const keyText = ensureContrast(p.ink, [key, bg], 7);
  const specialText = ensureContrast(p.ink, [special], 4.5);
  const contorno = t.superficie === 'contorno';
  const shape: CoresTeclado['shape'] = contorno ? 'contorno' : t.raio === 'recto' ? 'quadrado' : t.raio === 'amplo' ? 'pilula' : 'arredondado';
  const accentText = contrast(p.accentInk, p.accent) >= 4.5 ? p.accentInk : ensureContrast(p.accentInk, [p.accent], 4.5);
  return {
    bg, key: contorno ? bg : key, keyPressed: mix(key, keyText, 0.22), keyText,
    special, specialText, accent: p.accent, accentText,
    border: contorno ? ensureContrast(p.line, [bg], 1.6) : '',
    shape, font: t.icones === 'pontos' || t.titulos === 'pontos' ? 'ponto' : 'sistema',
  };
}

/**
 * Junta as cores do tema às definições do teclado (o resto do JSON vem de keyboardPayload, em
 * modules/ponto/keyboard.ts). Só se aplica quando o tema do teclado escolhido é "Seguir o NOTHING".
 */
export function juntarCoresTeclado(payload: Record<string, string | boolean>, c: CoresTeclado): Record<string, string | boolean> {
  if (payload.themeMode !== 'nothing') return payload;
  return {
    ...payload, themeMode: 'tema',
    bg: c.bg, key: c.key, keyText: c.keyText, special: c.special, specialText: c.specialText,
    accent: c.accent, accentText: c.accentText, border: c.border, shape: c.shape, font: c.font,
  };
}
