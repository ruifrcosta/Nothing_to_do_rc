/// <reference types="jest" />
/// <reference types="node" />
import fs from 'fs';
import path from 'path';
import { filterThemes, READY_THEMES } from '../launcher/themes';
import { ACCENTS } from '@nothing/core/theme';
import { LOCK_STYLES } from '../launcher/system';
import { WIDGETS } from '../launcher/home/widgets';

const ROOT = path.join(__dirname, '..');
const SURFACES = ['claro', 'escuro', 'vidro-claro', 'vidro-escuro'];
const STYLES = ['widgets', 'grelha', 'inteligente', 'minimal', 'paginas', 'painel'];

describe('temas prontos', () => {
  test('há pelo menos 10 temas, com ids únicos', () => {
    expect(READY_THEMES.length).toBeGreaterThanOrEqual(10);
    const ids = READY_THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test.each(READY_THEMES.map((t) => [t.id, t] as const))('%s tem todos os campos obrigatórios', (_id, t) => {
    expect(t.name.trim().length).toBeGreaterThan(0);
    expect(t.note.trim().length).toBeGreaterThan(0);
    expect(['light', 'dark']).toContain(t.mode);
    expect(Object.keys(ACCENTS)).toContain(t.accent);
    expect(t.wallpaper).toBeTruthy();
    expect(STYLES).toContain(t.style);
    expect(['pequeno', 'medio', 'grande']).toContain(t.icon);
    expect(typeof t.labels).toBe('boolean');
    expect(SURFACES).toContain(t.surface);
    expect(t.opacity).toBeGreaterThan(0);
    expect(t.opacity).toBeLessThanOrEqual(1);
    expect(['auto', 'topo', 'baixo']).toContain(t.placement);
    expect(typeof t.colorful).toBe('boolean');
    expect(LOCK_STYLES.map((l) => l.id)).toContain(t.lock);
    expect(t.pages.length).toBeGreaterThan(0);
    for (const page of t.pages) {
      expect(page.length).toBeGreaterThan(0);
      for (const w of page) {
        expect(Object.keys(WIDGETS)).toContain(w.type);
        expect(['s', 'm', 'l']).toContain(w.size);
      }
    }
  });

  test('cada fundo referido existe em assets/temas', () => {
    const src = fs.readFileSync(path.join(ROOT, 'launcher/themes.ts'), 'utf8');
    const files = [...src.matchAll(/wallpaper:\s*require\('([^']+)'\)/g)].map((m) => m[1]);
    expect(files.length).toBe(READY_THEMES.length);
    for (const f of files) expect(fs.existsSync(path.join(ROOT, 'launcher', f))).toBe(true);
  });

  test('filtros dividem os temas sem perder nenhum', () => {
    expect(filterThemes('todos')).toHaveLength(READY_THEMES.length);
    expect(filterThemes('escuros').length + filterThemes('claros').length).toBe(READY_THEMES.length);
    expect(filterThemes('coloridos').every((t) => t.colorful)).toBe(true);
  });
});
