// Verifica as apps NOTHING autónomas (NOTHING_APP=<nome>) sem compilar: segue as importações a partir de
// App.tsx tal como o Metro as resolve numa compilação autónoma (metro.config.js troca ./launcher/shell por
// ./solo/shell e nothing-solo-app pela app) e confirma, para cada app:
//   1. nenhum ficheiro do launcher nem de outra app entra no pacote;
//   2. cada go('<id>'), replace('<id>') e switchTo('<id>') aponta para um módulo registado nesse pacote;
//   3. cada go(null, '<ecrã>') aponta para um ecrã que a app autónoma tem (Definições);
//   4. os módulos de "nothing.modulos" no package.json são os que a app regista.
// Uso: node scripts/verificar-autonomas.mjs [--json] [app ...]. Sai com código 1 se houver problemas.
// Uma navegação protegida com hasModule('<id>') na mesma linha ou nas duas anteriores não conta.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];
/** Ecrãs sem módulo (moduleId null) que a moldura autónoma conhece (solo/shell.tsx, resolveScreen). */
export const SOLO_NULL_SCREENS = ['settings', 'home', 'index'];

const rel = (f) => relative(ROOT, f).split(sep).join('/');

function fileOf(base) {
  if (existsSync(base) && statSync(base).isFile()) return base;
  for (const e of EXT) if (existsSync(base + e)) return base + e;
  for (const e of EXT) if (existsSync(join(base, 'index' + e))) return join(base, 'index' + e);
  return null;
}

/** Ficheiro de um pacote do monorepo (@nothing/core/x, @nothing/app-notas, ...); null para dependências externas. */
function resolveSpec(from, spec, app) {
  if (spec === 'nothing-solo-app') return appEntry(app);
  if (spec.startsWith('.')) {
    // A troca do metro.config.js: na compilação autónoma, App.tsx usa a moldura de solo/.
    if (rel(from) === 'App.tsx' && spec === './launcher/shell') return fileOf(join(ROOT, 'solo', 'shell'));
    return fileOf(resolve(dirname(from), spec));
  }
  const m = /^@nothing\/([^/]+)(?:\/(.+))?$/.exec(spec);
  if (!m) return null;
  const [, pkg, sub] = m;
  if (pkg.startsWith('app-')) {
    const dir = join(ROOT, 'apps', pkg.slice(4));
    return sub ? fileOf(join(dir, sub)) : appEntry(pkg.slice(4));
  }
  const dir = join(ROOT, 'packages', pkg);
  return sub ? fileOf(join(dir, sub)) : fileOf(join(dir, 'index'));
}

export function appEntry(app) {
  const dir = join(ROOT, 'apps', app);
  const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return fileOf(join(dir, (pj.main || 'index').replace(/\.(t|j)sx?$/, '')));
}

const IMPORT = /(?:^|[\s;])(?:import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;

/** Ficheiros que entram no pacote da app autónoma, a partir de App.tsx. */
export function reachable(app) {
  const seen = new Set();
  const stack = [join(ROOT, 'App.tsx')];
  while (stack.length) {
    const f = stack.pop();
    if (!f || seen.has(f)) continue;
    seen.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(IMPORT)) {
      if (m[1]) continue; // import type: não entra no pacote
      const spec = m[2] ?? m[3] ?? m[4];
      const to = resolveSpec(f, spec, app);
      if (to && !seen.has(to)) stack.push(to);
    }
  }
  return [...seen];
}

const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');

/** Módulos registados (registerModule({ id: '...' })) nos ficheiros dados. */
export function registeredIn(files) {
  const ids = new Set();
  for (const f of files) {
    const src = strip(readFileSync(f, 'utf8'));
    const consts = new Map([...src.matchAll(/\bconst\s+([A-Z_][A-Z0-9_]*)\s*=\s*'([a-z][a-z0-9-]*)'/g)].map((m) => [m[1], m[2]]));
    for (const m of src.matchAll(/registerModule\(\s*\{[\s\S]{0,200}?\bid:\s*(?:'([a-z][a-z0-9-]*)'|([A-Z_][A-Z0-9_]*)\b)/g)) {
      const id = m[1] ?? consts.get(m[2]);
      if (id) ids.add(id);
    }
  }
  return ids;
}

const NAV = /(?<![.\w$])(go|replace|switchTo|nav)\(\s*'([a-z][a-z0-9-]*)'\s*[,)]/g;
const NAV_NULL = /(?<![.\w$])(go|replace)\(\s*null\s*,\s*'([a-z][a-z0-9-]*)'/g;

/** Navegações com destino escrito no código: { file, line, kind: 'module'|'null', target }. */
export function navTargets(files) {
  const out = [];
  for (const f of files) {
    const lines = strip(readFileSync(f, 'utf8')).split('\n');
    lines.forEach((text, i) => {
      const guard = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
      for (const m of text.matchAll(NAV)) {
        if (guard.includes(`hasModule('${m[2]}')`)) continue;
        out.push({ file: rel(f), line: i + 1, kind: 'module', target: m[2] });
      }
      for (const m of text.matchAll(NAV_NULL)) out.push({ file: rel(f), line: i + 1, kind: 'null', target: m[2] });
    });
  }
  return out;
}

export function apps() {
  return readdirSync(join(ROOT, 'apps')).filter((a) => /^[a-z]{2,20}$/.test(a) && existsSync(join(ROOT, 'apps', a, 'package.json')));
}

/** Relatório de uma app: módulos que leva, ficheiros e problemas. */
export function check(app) {
  const files = reachable(app);
  const problems = [];
  const own = files.filter((f) => rel(f).startsWith(`apps/${app}/`));
  for (const f of files) {
    const r = rel(f);
    if (r.startsWith('launcher/')) problems.push(`leva um ficheiro do launcher: ${r}`);
    else if (r.startsWith('apps/') && !r.startsWith(`apps/${app}/`)) problems.push(`leva um ficheiro de outra app: ${r}`);
  }
  const modules = registeredIn(files);
  // registerWebViewer() só regista o visualizador 'web' quando o pacote não traz o Navegador.
  if (modules.has('browser')) modules.delete('web');
  const declared = JSON.parse(readFileSync(join(ROOT, 'apps', app, 'package.json'), 'utf8')).nothing?.modulos ?? [];
  const ownIds = registeredIn(own);
  for (const id of declared) if (!ownIds.has(id)) problems.push(`package.json declara o módulo ${id}, mas a app não o regista`);
  for (const id of ownIds) if (!declared.includes(id)) problems.push(`a app regista o módulo ${id}, que falta em nothing.modulos`);
  for (const t of navTargets(files)) {
    if (t.kind === 'module' && !modules.has(t.target)) problems.push(`${t.file}:${t.line} abre o módulo ${t.target}, que esta app não tem`);
    if (t.kind === 'null' && !SOLO_NULL_SCREENS.includes(t.target)) problems.push(`${t.file}:${t.line} abre o ecrã ${t.target} do launcher, que esta app não tem`);
  }
  return { app, modules: [...modules].sort(), files: files.length, problems };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const pick = args.filter((a) => !a.startsWith('--'));
  const list = pick.length ? pick : apps();
  const reports = list.map(check);
  if (json) process.stdout.write(JSON.stringify(reports, null, 2) + '\n');
  else {
    for (const r of reports) {
      console.log(`${r.app}: ${r.modules.join(', ')} (${r.files} ficheiros)${r.problems.length ? '' : ', sem problemas'}`);
      for (const p of r.problems) console.log(`  ${p}`);
    }
  }
  process.exit(reports.some((r) => r.problems.length) ? 1 : 0);
}
