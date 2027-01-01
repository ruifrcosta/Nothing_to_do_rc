#!/usr/bin/env node
/*
 * i18n extraction codemod: moves the hard-coded user-visible strings of some files (the same ones
 * scripts/i18n/cobertura.mjs counts) into a namespace's Portuguese catalogue and replaces them with calls to the
 * namespace's translator. The English text is written afterwards (by a person) into <dir>/i18n/en.ts; the catalogue
 * test lists every key still without English.
 *
 * Usage:
 *   node scripts/i18n/extrair.mjs --ns setup --dir packages/services/setup [--fn tSetup] [--prefix ui] <files...>
 *     --ns      namespace (launcher, ui, setup, chat, ...)
 *     --dir     folder that holds i18n/ for this namespace (created with pt.ts, en.ts and index.ts when missing)
 *     --fn      translator name exported by <dir>/i18n (default t + namespace with a capital: tSetup)
 *     --prefix  key prefix (default: the file name without extension); keys are <prefix>.<words>
 *     --dry     print what would change, write nothing
 *     --dados   data mode: label-like fields of object literals become getters, [key, 'Label'] pairs become calls
 *               (a module-level constant holding pairs becomes a function)
 *     --tudo    every visible string inside a function, except identifier contexts (comparisons, keys, cases,
 *               lookups, logs, non-text props); review the diff, it can catch a string used as a value
 * New keys are also written to /tmp/i18n-novos/<ns>.json ({ key: pt }) as the list to translate.
 *
 * What it rewrites:
 *   <T>Guardar</T>                      -> <T>{tSetup('ui.guardar')}</T>
 *   <T>{n} de {total} prontas</T>       -> <T>{tSetup('ui.de_prontas', { n, total })}</T> (one message per element)
 *   label="Saltar" / label={a ? 'A' : 'B'}
 *   `Passo ${i + 1} de ${steps.length}` -> tSetup('ui.passo_de', { v1: i + 1, stepsLength: steps.length })
 *   alerta('Título', 'Mensagem', [{ text: 'Apagar' }]), confirmar({ titulo: '...' }), aviso('...')
 * Plurals are not detected: after extraction, turn "{n} apps" into { one, other } by hand.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, relative, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { visible, PROPS, CALLS } from './cobertura.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const ts = require(join(ROOT, 'node_modules', 'typescript'));

/** Fields of object literals rewritten in data mode. */
const DATA_PROPS = new Set(['label', 'title', 'subtitle', 'desc', 'hint', 'placeholder']);

// ---- catalogue files (one entry per line, JSON keys and values)

const ENTRY = /^\s*("(?:[^"\\]|\\.)*")\s*:\s*(.+?),\s*$/;

export function readCatalogue(file) {
  const out = new Map();
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = ENTRY.exec(line);
    if (!m) continue;
    try { out.set(JSON.parse(m[1]), JSON.parse(m[2])); } catch {}
  }
  return out;
}

export function writeCatalogue(file, name, entries, header, typeLine) {
  const body = [...entries].map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n');
  const head = typeLine ?? `export const ${name} = {`;
  const tail = typeLine ? '};' : '} as const;';
  writeFileSync(file, `${header}\n${head}\n${body}\n${tail}\n`);
}

function ensureNamespace(dir, ns, fn) {
  const d = join(ROOT, dir, 'i18n');
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  const pt = join(d, 'pt.ts');
  const en = join(d, 'en.ts');
  const idx = join(d, 'index.ts');
  if (!existsSync(pt)) writeCatalogue(pt, 'pt', new Map(), `/* Portuguese text of the ${ns} namespace (Angola, spelling before the 1990 agreement). Source of every key. */`);
  if (!existsSync(en)) writeCatalogue(en, 'en', new Map(), `/* English (British) text of the ${ns} namespace. A missing key falls back to pt and is listed by __tests__/i18n-catalogos.test.ts. */\nimport type { Message } from '@nothing/core/i18n/engine';\nimport type { pt } from './pt';\n`, 'export const en: Partial<Record<keyof typeof pt, Message>> = {');
  if (!existsSync(idx)) {
    writeFileSync(idx, `/* Translator of the ${ns} namespace (docs/I18N.md). Catalogues in pt.ts and en.ts. */\nimport { defineMessages } from '@nothing/core/i18n/engine';\nimport { useT } from '@nothing/core/i18n/react';\nimport { pt } from './pt';\nimport { en } from './en';\n\nexport const ${fn} = defineMessages('${ns}', pt, en);\n/** ${fn} inside a component that must follow a language change without being remounted. */\nexport const use${fn[0].toUpperCase()}${fn.slice(1)} = () => useT(${fn});\n`);
  }
  return { pt, en, idx: d };
}

// ---- keys

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function slug(text) {
  const words = fold(text.replace(/\{\w+\}/g, ' ')).toLowerCase().match(/[a-z0-9]+/g) ?? ['texto'];
  const stop = new Set(['a', 'o', 'as', 'os', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'um', 'uma', 'para', 'por', 'que', 'se', 'com']);
  const main = words.filter((w) => !stop.has(w));
  return (main.length ? main : words).slice(0, 4).join('_') || 'texto';
}

// ---- rewriting

function literalsIn(node, acc = []) {
  if (!node) return acc;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) { acc.push(node); return acc; }
  if (ts.isConditionalExpression(node)) { literalsIn(node.whenTrue, acc); literalsIn(node.whenFalse, acc); }
  else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.PlusToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(node.operatorToken.kind)) {
    if (node.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) literalsIn(node.left, acc);
    literalsIn(node.right, acc);
  } else if (ts.isParenthesizedExpression(node)) literalsIn(node.expression, acc);
  return acc;
}

function textOfLiteral(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ');
}

function calleeName(expr) {
  if (ts.isIdentifier(expr)) return expr.text;
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  return null;
}

function varName(expr, sf, used) {
  let base = 'v';
  if (ts.isIdentifier(expr)) base = expr.text;
  else if (ts.isPropertyAccessExpression(expr)) {
    const last = expr.name.text;
    const prev = ts.isIdentifier(expr.expression) ? expr.expression.text : ts.isPropertyAccessExpression(expr.expression) ? expr.expression.name.text : '';
    base = ['length', 'title', 'name', 'label', 'total', 'count'].includes(last) && prev ? prev + last[0].toUpperCase() + last.slice(1) : last;
  } else if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression)) {
    const obj = expr.expression.expression;
    base = ts.isIdentifier(obj) ? obj.text : ts.isPropertyAccessExpression(obj) ? obj.name.text : 'v';
  }
  base = base.replace(/[^A-Za-z0-9_]/g, '') || 'v';
  if (!/^[A-Za-z_]/.test(base)) base = 'v' + base;
  let name = base;
  let i = 2;
  while (used.has(name)) name = base + i++;
  used.add(name);
  return name;
}

export function transformFile(file, opts) {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const lazyConsts = new Set();
  const { catalogue, fn, prefix, added } = opts;

  const keyFor = (text) => {
    for (const [k, v] of catalogue) if (v === text && k.startsWith(prefix + '.')) return k;
    const base = `${prefix}.${slug(text)}`;
    let k = base;
    let i = 2;
    while (catalogue.has(k) && catalogue.get(k) !== text) k = `${base}_${i++}`;
    if (!catalogue.has(k)) { catalogue.set(k, text); added.set(k, text); }
    return k;
  };
  const q = (key) => `'${key}'`;
  const call = (key, vars) => (vars.length ? `${fn}(${q(key)}, { ${vars.map(([n, e]) => (n === e ? n : `${n}: ${e}`)).join(', ')} })` : `${fn}(${q(key)})`);

  /** Source of an expression with the visible literals inside it replaced. */
  const exprText = (node) => {
    const inner = [];
    const collect = (n) => {
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n))) {
        if (visible(textOfLiteral(n))) { inner.push(n); return; }
        if (ts.isTemplateExpression(n)) { n.templateSpans.forEach((s) => collect(s.expression)); return; }
        return;
      }
      if (ts.isCallExpression(n) && calleeName(n.expression) === fn) return;
      ts.forEachChild(n, collect);
    };
    collect(node);
    let text = node.getText(sf);
    const start = node.getStart(sf);
    for (const lit of inner.sort((a, b) => b.getStart(sf) - a.getStart(sf))) {
      const s = lit.getStart(sf) - start;
      const e = lit.getEnd() - start;
      text = text.slice(0, s) + literalCall(lit) + text.slice(e);
    }
    return text;
  };

  const literalCall = (lit) => {
    if (!ts.isTemplateExpression(lit)) return call(keyFor(lit.text.replace(/\s+/g, ' ').trim()), []);
    const used = new Set();
    const vars = [];
    let msg = lit.head.text;
    for (const span of lit.templateSpans) {
      const e = span.expression;
      const name = varName(e, sf, used);
      vars.push([name, exprText(e)]);
      msg += `{${name}}` + span.literal.text;
    }
    return call(keyFor(msg.replace(/\s+/g, ' ').trim()), vars);
  };

  const replace = (node, text) => edits.push([node.getStart(sf), node.getEnd(), text]);

  /** Children of an element made only of text and expressions with at least one visible text: one message. */
  const wholeElement = (el) => {
    const kids = el.children.filter((c) => !(ts.isJsxText(c) && c.containsOnlyTriviaWhiteSpaces));
    if (!kids.length || !kids.every((c) => ts.isJsxText(c) || (ts.isJsxExpression(c) && c.expression))) return false;
    if (!kids.some((c) => ts.isJsxText(c) && visible(c.text))) return false;
    if (kids.length === 1) return false;
    const used = new Set();
    const vars = [];
    let msg = '';
    for (const c of kids) {
      if (ts.isJsxText(c)) msg += c.text.replace(/\s+/g, ' ');
      else {
        const lits = literalsIn(c.expression);
        if (lits.length === 1 && lits[0] === c.expression) { msg += textOfLiteral(c.expression); continue; }
        const name = varName(c.expression, sf, used);
        vars.push([name, exprText(c.expression)]);
        msg += `{${name}}`;
      }
    }
    const first = kids[0];
    const last = kids[kids.length - 1];
    edits.push([first.getStart(sf), last.getEnd(), `{${call(keyFor(msg.replace(/\s+/g, ' ').trim()), vars)}}`]);
    return true;
  };

  const insideFunction = (node) => {
    for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return true;
    return false;
  };
  const insideCall = (node, name) => {
    for (let p = node.parent; p; p = p.parent) if (ts.isCallExpression(p) && calleeName(p.expression) === name) return true;
    return false;
  };

  /** Contexts where a string is an identifier, not text: comparisons, keys, cases, lookups, logs. */
  const identifierContext = (n) => {
    const p = n.parent;
    if (!p) return true;
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.InKeyword].includes(p.operatorToken.kind)) return true;
    if (ts.isCaseClause(p) || ts.isElementAccessExpression(p) || ts.isLiteralTypeNode(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return true;
    if (ts.isPropertyAssignment(p) && p.name === n) return true;
    if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && /^(id|key|keywords|icon|glyph|screen|route|module|moduleId|app|pkg|type|kind|tipo|url|uri|href|source|lang|locale|tag|name|nome|font|fontFamily|testID|nativeID|mime|ext|query|q|tool|intent|action)$/.test(p.name.text)) return true;
    if (ts.isCallExpression(p)) {
      const c = p.expression.getText(sf);
      if (/^(require|console\.\w+|recordError|track|markNav|markSubScreen|fold|foldTrim|load|save|go|replace|openScreen|setTimeout|RegExp|JSON\.\w+|Error|new Error|\w+\.(includes|startsWith|endsWith|indexOf|split|replace|replaceAll|match|test|join|getItem|setItem|removeItem|get|set|has|delete|add|emit|on|off|padStart|padEnd))$/.test(c)) return true;
      if (c === fn || /^t[A-Z]\w*(\.in)?$/.test(c)) return true;
    }
    if (ts.isNewExpression(p) && /^(RegExp|Error|Date|URL)$/.test(p.expression.getText(sf))) return true;
    if (ts.isJsxAttribute(p)) return true;
    if (ts.isJsxExpression(p) && p.parent && ts.isJsxAttribute(p.parent) && !PROPS.has(p.parent.name.getText(sf))) return true;
    return false;
  };

  const visit = (node) => {
    if (opts.all) {
      // Everything mode: visible strings inside functions, outside identifier contexts.
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) && insideFunction(node)) {
        const text = textOfLiteral(node);
        if (visible(text) && !identifierContext(node) && !(ts.isTaggedTemplateExpression(node.parent))) { replace(node, literalCall(node)); return; }
      }
      ts.forEachChild(node, visit);
      return;
    }
    if (opts.data) {
      // Data mode: label-like fields of object literals become getters (they follow the language when read, also
      // at module level); [key, 'Label'] pairs inside functions become calls. Pairs at module level are reported.
      if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && DATA_PROPS.has(node.name.text) && ts.isObjectLiteralExpression(node.parent)
        && (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer)) && visible(node.initializer.text) && !insideCall(node, 'registerModule')) {
        replace(node, `get ${node.name.text}() { return ${literalCall(node.initializer)}; }`);
        return;
      }
      if (ts.isArrayLiteralExpression(node) && (node.elements.length === 2 || node.elements.length === 3)
        && ts.isStringLiteral(node.elements[0]) && !visible(node.elements[0].text) && ts.isStringLiteral(node.elements[1]) && visible(node.elements[1].text)) {
        replace(node.elements[1], literalCall(node.elements[1]));
        if (!insideFunction(node)) {
          // A module-level constant: it becomes a function, so the labels are read in the current language.
          let decl = node.parent;
          while (decl && !ts.isVariableDeclaration(decl)) decl = decl.parent;
          if (decl && ts.isIdentifier(decl.name) && decl.initializer && ts.isVariableStatement(decl.parent.parent) && ts.isSourceFile(decl.parent.parent.parent)) lazyConsts.add(decl);
          else opts.report.push(`${relative(ROOT, file)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1} ${node.elements[1].text}`);
        }
        return;
      }
      ts.forEachChild(node, visit);
      return;
    }
    if (ts.isJsxElement(node) && wholeElement(node)) { ts.forEachChild(node.openingElement, visit); return; }
    if (ts.isJsxText(node) && visible(node.text)) {
      const raw = node.text;
      const lead = /^[ \t]+\S/.test(raw) ? "{' '}" : '';
      const trail = /\S[ \t]+$/.test(raw) ? "{' '}" : '';
      replace(node, `${lead}{${call(keyFor(raw.replace(/\s+/g, ' ').trim()), [])}}${trail}`);
      return;
    }
    if (ts.isJsxAttribute(node) && PROPS.has(node.name.getText(sf)) && node.initializer) {
      const init = node.initializer;
      if (ts.isStringLiteral(init)) { if (visible(init.text)) replace(init, `{${literalCall(init)}}`); return; }
      if (ts.isJsxExpression(init) && init.expression) {
        for (const lit of literalsIn(init.expression)) if (visible(textOfLiteral(lit))) replace(lit, literalCall(lit));
      }
      return;
    }
    if (ts.isJsxExpression(node) && node.expression && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      for (const lit of literalsIn(node.expression)) if (visible(textOfLiteral(lit))) replace(lit, literalCall(lit));
    }
    if (ts.isCallExpression(node) && CALLS.has(calleeName(node.expression) ?? '')) {
      for (const a of node.arguments) {
        if (ts.isObjectLiteralExpression(a)) {
          for (const p of a.properties) if (ts.isPropertyAssignment(p)) for (const lit of literalsIn(p.initializer)) if (visible(textOfLiteral(lit))) replace(lit, literalCall(lit));
        } else if (ts.isArrayLiteralExpression(a)) {
          for (const el of a.elements) if (ts.isObjectLiteralExpression(el)) for (const p of el.properties) if (ts.isPropertyAssignment(p) && /^(text|label)$/.test(p.name.getText(sf))) for (const lit of literalsIn(p.initializer)) if (visible(textOfLiteral(lit))) replace(lit, literalCall(lit));
        } else for (const lit of literalsIn(a)) if (visible(textOfLiteral(lit))) replace(lit, literalCall(lit));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  for (const decl of lazyConsts) {
    const name = decl.name.text;
    const typeText = decl.type ? `: ${decl.type.getText(sf)}` : '';
    // const NAME: T = init  ->  const NAME = (): T => (init)
    const from = decl.name.getEnd();
    edits.push([from, decl.initializer.getStart(sf), ` = ()${typeText} => (`]);
    edits.push([decl.initializer.getEnd(), decl.initializer.getEnd(), ')']);
    const uses = [];
    const find = (n) => { if (ts.isIdentifier(n) && n.text === name && n !== decl.name && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !ts.isTypeQueryNode(n.parent)) uses.push(n); ts.forEachChild(n, find); };
    find(sf);
    for (const u of uses) edits.push([u.getEnd(), u.getEnd(), '()']);
  }
  if (!edits.length) return { changed: false, count: 0 };

  // Innermost edits lose to the outer ones that contain them (the outer text already has them translated).
  edits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const kept = [];
  for (const e of edits) if (e[0] === e[1] || !kept.some((k) => k[0] !== k[1] && e[0] >= k[0] && e[1] <= k[1])) kept.push(e);
  let out = src;
  for (const [s, e, text] of kept.sort((a, b) => b[0] - a[0] || b[1] - a[1])) out = out.slice(0, s) + text + out.slice(e);

  // Import the translator after the last import.
  const rel = relative(dirname(file), opts.i18nDir).replace(/\\/g, '/');
  const spec = rel.startsWith('.') ? rel : `./${rel}`;
  const importLine = `import { ${fn} } from '${spec}';`;
  if (!new RegExp(`import \\{[^}]*\\b${fn}\\b[^}]*\\} from`).test(out)) {
    const imports = [...out.matchAll(/^import [^;]*;[ \t]*$/gm)];
    const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length : 0;
    out = out.slice(0, at) + (at ? '\n' : '') + importLine + (at ? '' : '\n') + out.slice(at);
  }
  return { changed: true, count: kept.length, out };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
  const ns = opt('--ns');
  const dir = opt('--dir');
  if (!ns || !dir) { console.error('Usage: extrair.mjs --ns <ns> --dir <dir> [--fn tX] [--prefix p] <files...>'); process.exit(1); }
  const fn = opt('--fn', 't' + ns[0].toUpperCase() + ns.slice(1).replace(/-(\w)/g, (_m, c) => c.toUpperCase()));
  const dry = args.includes('--dry');
  const data = args.includes('--dados');
  const all = args.includes('--tudo');
  const report = [];
  const valued = new Set(['--ns', '--dir', '--fn', '--prefix']);
  const files = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
  const paths = ensureNamespace(dir, ns, fn);
  const catalogue = readCatalogue(paths.pt);
  const added = new Map();
  let total = 0;
  for (const f of files) {
    const full = join(ROOT, f);
    const prefix = opt('--prefix', basename(f).replace(/\.(tsx?|mjs)$/, '').replace(/[^A-Za-z0-9]/g, '_').toLowerCase());
    const r = transformFile(full, { catalogue, fn, prefix, added, i18nDir: paths.idx, data, all, report });
    if (r.changed) { total += r.count; if (!dry) writeFileSync(full, r.out); }
    console.log(`${f}: ${r.count}`);
  }
  if (!dry) {
    const header = readFileSync(paths.pt, 'utf8').split('\nexport const')[0];
    writeCatalogue(paths.pt, 'pt', catalogue, header);
    mkdirSync('/tmp/i18n-novos', { recursive: true });
    const todo = `/tmp/i18n-novos/${ns}.json`;
    const prev = existsSync(todo) ? JSON.parse(readFileSync(todo, 'utf8')) : {};
    writeFileSync(todo, JSON.stringify({ ...prev, ...Object.fromEntries(added) }, null, 1));
  }
  if (report.length) console.log(`Pairs at module level, to do by hand:\n  ${report.join('\n  ')}`);
  console.log(`${total} replacements, ${added.size} new keys in ${ns}`);
}
