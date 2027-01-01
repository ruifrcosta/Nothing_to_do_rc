#!/usr/bin/env node
/*
 * i18n coverage: lists user-visible strings that are still written by hand in the source instead of coming from a
 * message catalogue (packages/core/i18n, docs/I18N.md).
 *
 * What counts as a hard-coded user-visible string (parsed with the TypeScript compiler, not with regular expressions):
 *   jsx     JSX text with at least one letter (<T>Guardar</T>)
 *   prop    a string or template literal in one of the props in PROPS (accessibilityLabel, title, placeholder, ...)
 *   call    a string or template literal argument of alerta, confirmar or aviso (or a literal field of the
 *           object passed to confirmar)
 * Strings that are only a URL, a number, punctuation, a product name in KEEP or an identifier-like value
 * (no space and no capital letter, for example 'settings') are not counted.
 *
 * Usage: node scripts/i18n/cobertura.mjs [--json] [--files] [--list <area>] [--area <prefix>]
 *   --json          machine-readable result
 *   --files         per-file totals below each area
 *   --list <area>   every finding of one area (for example apps/chat or launcher), with file and line
 * Areas: apps/<id>, launcher, packages/ui, packages/services/<folder>, packages/core, solo.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const ts = require(join(ROOT, 'node_modules', 'typescript'));

const FOLDERS = ['apps', 'launcher', 'packages/ui', 'packages/services', 'packages/core', 'solo'];
const SKIP = /(^|\/)(node_modules|__tests__|android|ios|i18n)(\/|$)|\.d\.ts$|\.test\.tsx?$/;
export const PROPS = new Set(['accessibilityLabel', 'accessibilityHint', 'title', 'subtitle', 'placeholder', 'label', 'helper', 'hint', 'emptyText', 'message', 'description']);
/** Calls whose text arguments are shown: dialogs, toasts and the error line of a screen (setError, setErro). */
export const CALLS = new Set(['alerta', 'confirmar', 'aviso', 'setError', 'setErro']);
/** Names that stay the same in every language. */
const KEEP = new Set(['Think. Engineer. Execute.', 'FDAIE', 'NOTHING', 'OK', 'Ponto', 'GitHub', 'Neon', 'Android', 'Wi-Fi', 'Bluetooth', 'PDF', 'TalkBack', 'FDE/AI', 'NOTHING Store']);

/** Is this literal something a person reads? */
export function visible(text) {
  const s = text.replace(/\s+/g, ' ').trim();
  if (!s || !/\p{L}/u.test(s)) return false;
  if (KEEP.has(s)) return false;
  if (/^(https?:|mailto:|tel:|geo:|intent:|content:|file:)/.test(s)) return false;
  // Identifier-like values: one word in lower case, keys, routes, ids, colours, units.
  if (!/\s/.test(s) && !/\p{Lu}/u.test(s) && !/[áéíóúâêôãõç]/i.test(s)) return false;
  if (/^[A-Z0-9_]+$/.test(s) && s.length <= 4) return false;
  // Colours, CSS functions, reverse domain names.
  if (/^#[0-9A-Fa-f]{3,8}$/.test(s) || /^(rgba?|hsla?)\(/.test(s) || /^[a-z]+(\.[A-Za-z0-9_]+){2,}$/.test(s)) return false;
  // camelCase identifiers and locale tags (onHome, pt-PT).
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(s) || /^[a-z]{2}-[A-Z]{2}$/.test(s)) return false;
  // Symbols drawn as text (Aa, A+, A-, x2): fewer than three letters and no space.
  if (!/\s/.test(s) && (s.match(/\p{L}/gu) ?? []).length < 3) return false;
  return true;
}

function areaOf(rel) {
  const p = rel.split('/');
  if (p[0] === 'apps') return `apps/${p[1]}`;
  if (p[0] === 'packages' && p[1] === 'services') return p.length > 3 ? `packages/services/${p[2]}` : 'packages/services';
  if (p[0] === 'packages') return `packages/${p[1]}`;
  return p[0];
}

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(ROOT, full);
    if (SKIP.test(rel)) continue;
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

function literalText(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ');
  return null;
}

/** Literals reachable from an expression (a ? 'A' : 'B', 'A' + x, ('A')). */
function literalsIn(node, acc = []) {
  if (!node) return acc;
  const t = literalText(node);
  if (t != null) { acc.push([node, t]); return acc; }
  if (ts.isConditionalExpression(node)) { literalsIn(node.whenTrue, acc); literalsIn(node.whenFalse, acc); }
  else if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.PlusToken || node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || node.operatorToken.kind === ts.SyntaxKind.BarBarToken)) { literalsIn(node.left, acc); literalsIn(node.right, acc); }
  else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) literalsIn(node.right, acc);
  else if (ts.isParenthesizedExpression(node)) literalsIn(node.expression, acc);
  else if (ts.isJsxExpression(node)) literalsIn(node.expression, acc);
  return acc;
}

function calleeName(expr) {
  if (ts.isIdentifier(expr)) return expr.text;
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  return null;
}

export function scanFile(file) {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const add = (node, kind, text) => {
    if (!visible(text)) return;
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    found.push({ kind, line: line + 1, text: text.replace(/\s+/g, ' ').trim().slice(0, 90) });
  };
  const visit = (node) => {
    if (ts.isJsxText(node)) add(node, 'jsx', node.text);
    else if (ts.isJsxAttribute(node) && PROPS.has(node.name.getText(sf)) && node.initializer) {
      for (const [n, t] of literalsIn(node.initializer)) add(n, 'prop', t);
    } else if (ts.isJsxExpression(node) && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      for (const [n, t] of literalsIn(node.expression)) add(n, 'jsx', t);
    } else if (ts.isCallExpression(node) && CALLS.has(calleeName(node.expression) ?? '')) {
      for (const a of node.arguments) {
        if (ts.isObjectLiteralExpression(a)) {
          for (const p of a.properties) if (ts.isPropertyAssignment(p)) for (const [n, t] of literalsIn(p.initializer)) add(n, 'call', t);
        } else if (ts.isArrayLiteralExpression(a)) {
          for (const el of a.elements) if (ts.isObjectLiteralExpression(el)) for (const p of el.properties) if (ts.isPropertyAssignment(p) && /^(text|label)$/.test(p.name.getText(sf))) for (const [n, t] of literalsIn(p.initializer)) add(n, 'call', t);
        } else for (const [n, t] of literalsIn(a)) add(n, 'call', t);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

export function coverage() {
  const areas = new Map();
  for (const folder of FOLDERS) {
    for (const file of walk(join(ROOT, folder), [])) {
      const rel = relative(ROOT, file);
      const items = scanFile(file);
      const area = areaOf(rel);
      if (!areas.has(area)) areas.set(area, { area, total: 0, jsx: 0, prop: 0, call: 0, files: {} });
      const a = areas.get(area);
      for (const it of items) { a.total++; a[it.kind]++; }
      if (items.length) a.files[rel] = items;
    }
  }
  const list = [...areas.values()].sort((x, y) => y.total - x.total || x.area.localeCompare(y.area));
  return { total: list.reduce((s, a) => s + a.total, 0), areas: list };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const res = coverage();
  const listArea = args.includes('--list') ? args[args.indexOf('--list') + 1] : null;
  if (args.includes('--json')) {
    console.log(JSON.stringify(listArea ? res.areas.find((a) => a.area === listArea) ?? null : { total: res.total, areas: res.areas.map(({ files, ...a }) => a) }, null, 2));
  } else if (listArea) {
    const a = res.areas.find((x) => x.area === listArea);
    if (!a) { console.error(`No area ${listArea}`); process.exit(1); }
    for (const [f, items] of Object.entries(a.files)) for (const it of items) console.log(`${f}:${it.line}  ${it.kind}  ${it.text}`);
    console.log(`${a.total} strings in ${listArea}`);
  } else {
    console.log('Hard-coded user-visible strings (jsx text, props, dialogs, toasts and setError calls)\n');
    console.log('area'.padEnd(34) + 'total'.padStart(7) + 'jsx'.padStart(7) + 'prop'.padStart(7) + 'call'.padStart(7));
    for (const a of res.areas) {
      if (!a.total) continue;
      console.log(a.area.padEnd(34) + String(a.total).padStart(7) + String(a.jsx).padStart(7) + String(a.prop).padStart(7) + String(a.call).padStart(7));
      if (args.includes('--files')) for (const [f, items] of Object.entries(a.files)) console.log(`    ${f} ${items.length}`);
    }
    console.log(`\ntotal ${res.total}`);
  }
}
