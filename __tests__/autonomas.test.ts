/**
 * Apps NOTHING autónomas: cada app (apps/<nome>) compila sozinha com NOTHING_APP=<nome> e tem de funcionar sem o
 * launcher. scripts/verificar-autonomas.mjs segue as importações como o Metro numa compilação autónoma
 * (metro.config.js) e falha se uma app levar código do launcher ou de outra app, ou se puder abrir um módulo que
 * não traz. A regra: uma app nunca depende de módulos do launcher; o que é de outra app abre-se com hasModule.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
type Report = { app: string; modules: string[]; files: number; problems: string[] };

function run(): Report[] {
  let out: string;
  try {
    out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'verificar-autonomas.mjs'), '--json'], { cwd: ROOT, encoding: 'utf8' });
  } catch (e: any) {
    // Sai com 1 quando há problemas, mas o relatório continua no stdout.
    out = String(e?.stdout ?? '');
    if (!out.trim()) throw e;
  }
  return JSON.parse(out);
}

const reports = run();
const apps = fs.readdirSync(path.join(ROOT, 'apps')).filter((a) => fs.existsSync(path.join(ROOT, 'apps', a, 'package.json')));

describe('apps autónomas', () => {
  it('verifica todas as apps', () => {
    expect(reports.map((r) => r.app).sort()).toEqual(apps.sort());
  });

  it.each(reports.map((r) => [r.app, r] as const))('%s funciona sem o launcher', (_app, r) => {
    expect(r.problems).toEqual([]);
  });

  it.each(reports.map((r) => [r.app, r] as const))('%s leva os seus módulos e um visualizador de páginas', (app, r) => {
    const declared: string[] = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', app, 'package.json'), 'utf8')).nothing?.modulos ?? [];
    for (const id of declared) expect(r.modules).toContain(id);
    expect(r.modules.includes('web') || r.modules.includes('browser')).toBe(true);
    // Nada do launcher: nem o FDAIE, nem o Ponto, nem os dados do launcher.
    for (const id of ['assistant', 'ponto', 'dados']) expect(r.modules).not.toContain(id);
  });

  it('a moldura autónoma troca o launcher pela pasta solo', () => {
    const metro = fs.readFileSync(path.join(ROOT, 'metro.config.js'), 'utf8');
    expect(metro).toContain("'./launcher/shell'");
    expect(metro).toContain("'nothing-solo-app'");
    const app = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
    expect(app).toMatch(/from '\.\/launcher\/shell'/);
    // App.tsx não importa o launcher por outro caminho: tudo passa por launcher/shell.
    const direct = [...app.matchAll(/from '(\.\/launcher\/[^']+)'/g)].map((m) => m[1]).filter((s) => s !== './launcher/shell');
    expect(direct).toEqual([]);
    expect(app).not.toMatch(/import '\.\/launcher\//);
  });

  it('a moldura autónoma exporta o mesmo que a do launcher', () => {
    const names = (file: string) => {
      const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const out = new Set<string>();
      for (const m of src.matchAll(/export\s+\{([^}]+)\}/g)) for (const n of m[1].split(',')) out.add(n.trim().split(/\s+as\s+/).pop()!.replace(/^type\s+/, ''));
      for (const m of src.matchAll(/export\s+(?:const|function)\s+(\w+)/g)) out.add(m[1]);
      out.delete('');
      return [...out].sort();
    };
    expect(names('solo/shell.tsx')).toEqual(names('launcher/shell.ts'));
  });
});
