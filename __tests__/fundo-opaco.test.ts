import fs from 'fs';
import path from 'path';

/*
 * Sobre a imagem de fundo do início, theme.bg é transparente para a imagem se ver. Tudo o que se abre por
 * cima (pastas, folhas, diálogos, menus) tem de pintar theme.solid, que é sempre opaco.
 */
jest.mock('react-native', () => ({ StyleSheet: { hairlineWidth: 1 }, Platform: { OS: 'android' }, Dimensions: { get: () => ({ width: 400, height: 800 }) } }));
jest.mock('expo-asset', () => ({ Asset: {} }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('@nothing/native', () => ({ Ponto: null }));
jest.mock('@nothing/native/fundos', () => ({ PontoFundos: null }));
jest.mock('@nothing/core/storage', () => ({ load: jest.fn(), save: jest.fn() }));

const raiz = path.join(__dirname, '..');
function ficheiros(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : ficheiros(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe('fundo opaco por cima da imagem de fundo', () => {
  it('o launcher e a biblioteca de componentes não pintam theme.bg (pode ser transparente)', () => {
    const maus = [...ficheiros(path.join(raiz, 'launcher')), ...ficheiros(path.join(raiz, 'packages/ui'))]
      .filter((f) => /theme\.bg\b/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(raiz, f));
    expect(maus).toEqual([]);
  });

  it('o tema da imagem de fundo traz uma cor opaca com contraste para a tinta', () => {
    const { wallTheme } = require('@nothing/core/wallpaper');
    const base = { accent: '#E10600' } as any;
    for (const mode of ['auto', 'manual']) {
      for (const surface of ['vidro-claro', 'vidro-escuro', 'claro', 'escuro']) {
        const t = wallTheme(base, { enabled: true, mode, surface, opacity: 0.6, analysis: { dominant: '#3A5A40', vivid: '#E0457B', bands: [{ busy: 0.8 }] } } as any);
        expect(t.bg).toBe('transparent');
        expect(t.solid).toMatch(/^#[0-9A-Fa-f]{6}$/);
        const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
        expect(Math.abs(lum(t.solid) - lum(t.ink))).toBeGreaterThan(0.45);
      }
    }
  });
});
