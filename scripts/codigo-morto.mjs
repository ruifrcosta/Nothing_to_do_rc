// Procura código morto no monorepo, sem compilar:
//   1. ficheiros .ts/.tsx que nenhum outro ficheiro importa (fora das entradas conhecidas);
//   2. exportações que nenhum outro ficheiro usa (nome não aparece fora do ficheiro que o define).
// O registo dinâmico (registerTool, registerWidget, registerMetric, registerModule) corre no corpo dos módulos e
// não depende de exportações; os ficheiros que só registam contam como usados quando são importados.
// Uso: node scripts/codigo-morto.mjs [--json] [pasta ...]. Por omissão: apps packages launcher solo.
// É um aviso, não uma prova: nomes usados por texto (testes, documentação, eval) aparecem como usados.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (f) => relative(ROOT, f).split(sep).join('/');
const args = process.argv.slice(2);
const json = args.includes('--json');
const dirs = args.filter((a) => !a.startsWith('--'));
const SCOPE = dirs.length ? dirs : ['apps', 'packages', 'launcher', 'solo'];
/** Onde se procuram os usos: o código, os testes e as entradas da app. */
const USE_DIRS = ['apps', 'packages', 'launcher', 'solo', 'os', 'watch', '__tests__', 'App.tsx', 'index.ts', 'metro.config.js', 'app.config.js'];

function walk(p, out = []) {
  if (!existsSync(p)) return out;
  const st = statSync(p);
  if (st.isFile()) { if (/\.(tsx?|jsx?|mjs)$/.test(p)) out.push(p); return out; }
  for (const e of readdirSync(p)) {
    if (e === 'node_modules' || e.startsWith('.') || e === 'android' || e === 'ios' || e === 'build') continue;
    walk(join(p, e), out);
  }
  return out;
}

const scopeFiles = SCOPE.flatMap((d) => walk(join(ROOT, d))).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts'));
const allFiles = [...new Set(USE_DIRS.flatMap((d) => walk(join(ROOT, d))))];
const src = new Map(allFiles.map((f) => [f, readFileSync(f, 'utf8')]));

// ------------------------------------------------------------ ficheiros sem importação
const EXT = ['.ts', '.tsx', '.js', '.jsx'];
function fileOf(base) {
  if (existsSync(base) && statSync(base).isFile()) return base;
  for (const e of EXT) if (existsSync(base + e)) return base + e;
  for (const e of EXT) if (existsSync(join(base, 'index' + e))) return join(base, 'index' + e);
  return null;
}
function pkgRoot(name) {
  if (name.startsWith('@nothing/app-')) return join(ROOT, 'apps', name.slice('@nothing/app-'.length));
  const m = name.match(/^@nothing\/(core|ui|services|native)$/);
  return m ? join(ROOT, 'packages', m[1]) : null;
}
function resolveSpec(from, spec) {
  if (spec.startsWith('.')) return fileOf(resolve(dirname(from), spec));
  const m = spec.match(/^(@nothing\/[a-z-]+)(?:\/(.+))?$/);
  if (!m) return null;
  const root = pkgRoot(m[1]);
  if (!root) return null;
  return fileOf(m[2] ? join(root, m[2]) : root);
}
const imported = new Set();
const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[^'"`;]*?\s+from\s+)?['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)|import\(\s*['"]([^'"]+)['"]\s*\)|jest\.mock\(\s*['"]([^'"]+)['"]/g;
for (const [f, s] of src) {
  for (const m of s.matchAll(IMPORT_RE)) {
    const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
    const r = spec && resolveSpec(f, spec);
    if (r) imported.add(r);
  }
  // require(`@nothing/app-${a}`) nos testes: todas as entradas das apps.
  if (/require\(`@nothing\/app-\$\{/.test(s)) for (const d of readdirSync(join(ROOT, 'apps'))) { const e = fileOf(join(ROOT, 'apps', d)); if (e) imported.add(e); }
}
const ENTRY = (f) => /(^|\/)(index|shell)\.tsx?$/.test(rel(f)) || /^apps\/[^/]+\/index\.tsx?$/.test(rel(f));
const orphanFiles = scopeFiles.filter((f) => !imported.has(f) && !ENTRY(f)).map(rel).sort();

// ------------------------------------------------------------ exportações sem uso
const EXPORT_RE = /^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
const unused = [];
const wordIndex = new Map();
for (const [f, s] of src) for (const w of new Set(s.match(/[A-Za-z_$][\w$]*/g) ?? [])) { if (!wordIndex.has(w)) wordIndex.set(w, []); wordIndex.get(w).push(f); }
for (const f of scopeFiles) {
  const s = src.get(f);
  if (!s) continue;
  for (const m of s.matchAll(EXPORT_RE)) {
    const name = m[1];
    const users = (wordIndex.get(name) ?? []).filter((x) => x !== f);
    if (users.length) continue;
    // Usado dentro do próprio ficheiro? Então só a palavra export está a mais.
    const inside = (s.match(new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`, 'g')) ?? []).length > 1;
    unused.push({ file: rel(f), name, line: s.slice(0, m.index).split('\n').length, inside });
  }
}

const report = { orphanFiles, unusedExports: unused };
if (json) { process.stdout.write(JSON.stringify(report, null, 1)); process.exit(0); }
console.log(`Ficheiros que ninguém importa (${orphanFiles.length}):`);
for (const f of orphanFiles) console.log(`  ${f}`);
const dead = unused.filter((u) => !u.inside), local = unused.filter((u) => u.inside);
console.log(`\nExportações sem uso em nenhum lado (${dead.length}):`);
for (const u of dead) console.log(`  ${u.file}:${u.line} ${u.name}`);
console.log(`\nExportações só usadas no próprio ficheiro (${local.length}): podem perder o export.`);
for (const u of local) console.log(`  ${u.file}:${u.line} ${u.name}`);
