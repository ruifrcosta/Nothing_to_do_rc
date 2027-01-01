/**
 * Regras de dependência entre camadas (docs/ARQUITECTURA.md). Correm em cada compilação e em cada pull request:
 * uma importação proibida falha aqui antes de chegar ao telefone.
 *
 *   native   (modules/ponto, via @nothing/native)  não depende de nada do projecto
 *   core     só de native
 *   ui       de core e native
 *   services de core, ui e native
 *   circle   (círculo FDAIE, criptografia pura) só de native
 *   apps/*   de services, ui, core e native; nunca de outra app nem do launcher
 *   launcher (raiz, launcher/) pode usar tudo
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const ALLOWED: Record<string, string[]> = {
  native: [],
  core: ['native'],
  ui: ['core', 'native'],
  services: ['core', 'ui', 'native'],
  circle: ['native'],
};

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'android') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Camada de um ficheiro: core, ui, services, native ou app-<nome>. */
function layerOf(file: string): string {
  const rel = path.relative(ROOT, file).split(path.sep);
  if (rel[0] === 'packages') return rel[1];
  if (rel[0] === 'apps') return `app-${rel[1]}`;
  if (rel[0] === 'modules') return 'native';
  return 'launcher';
}

const IMPORT = /(?:from\s+|import\s*\(\s*|require\(\s*|import\s+)['"]([^'"]+)['"]/g;

function violations(): string[] {
  const bad: string[] = [];
  const files = [...walk(path.join(ROOT, 'packages')), ...walk(path.join(ROOT, 'apps'))];
  for (const f of files) {
    const from = layerOf(f);
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(IMPORT)) {
      const spec = m[1];
      let to: string | null = null;
      if (spec.startsWith('@nothing/')) to = spec.slice(9).split('/')[0];
      else if (spec.startsWith('.')) {
        const target = path.resolve(path.dirname(f), spec);
        if (path.relative(ROOT, target).startsWith('assets')) continue;
        to = layerOf(target);
        // Excepção única: a ponte packages/native reexporta modules/ponto.
        if (from === 'native' && to === 'native') continue;
        if (to !== from) { bad.push(`${path.relative(ROOT, f)}: caminho relativo para fora do pacote (${spec})`); continue; }
      }
      if (!to || to === from) continue;
      const ok = from.startsWith('app-') ? ['services', 'ui', 'core', 'native'].includes(to) : (ALLOWED[from] ?? []).includes(to);
      if (!ok) bad.push(`${path.relative(ROOT, f)}: ${from} não pode importar ${to} (${spec})`);
    }
  }
  return bad;
}

describe('arquitectura', () => {
  it('nenhum pacote importa uma camada acima da sua, e nenhuma app importa outra app', () => {
    expect(violations()).toEqual([]);
  });

  it('cada app NOTHING tem package.json com versão e manifesto', () => {
    for (const a of fs.readdirSync(path.join(ROOT, 'apps'))) {
      const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', a, 'package.json'), 'utf8'));
      expect(pj.name).toBe(`@nothing/app-${a}`);
      expect(pj.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(pj.nothing?.android).toMatch(/^com\.osam\.nothing\.[a-z]+$/);
      expect(Array.isArray(pj.nothing?.modulos) && pj.nothing.modulos.length > 0).toBe(true);
    }
  });

  it('o launcher inclui todas as apps NOTHING', () => {
    const apps = fs.readFileSync(path.join(ROOT, 'launcher', 'apps.ts'), 'utf8');
    for (const a of fs.readdirSync(path.join(ROOT, 'apps'))) expect(apps).toContain(`'@nothing/app-${a}'`);
  });
});
