#!/usr/bin/env node
/*
 * i18n codemod for dates and numbers: replaces toLocaleDateString('pt-PT', o), toLocaleTimeString('pt-PT', o) and
 * toLocaleString('pt-PT', o) with the helpers of @nothing/core/i18n (formatDate, formatTime, formatDateTime,
 * formatNumber), which follow the chosen language and write month names with a capital in Portuguese.
 *
 * Usage: node scripts/i18n/formatos.mjs [--dry] <files...>
 * toLocaleString without options is a date when the receiver is `new Date(...)`, a number otherwise; with number
 * options (fraction digits, style, currency...) it is a number.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const ts = require(join(ROOT, 'node_modules', 'typescript'));

const LOCALE = /^(pt-PT|pt-AO|pt|pt-BR)$/;

export function transform(file) {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const used = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const [loc, opts] = node.arguments;
      const isLocale = loc && ((ts.isStringLiteral(loc) && LOCALE.test(loc.text)) || (ts.isCallExpression(loc) && /pt_pt'\)$/.test(loc.getText(sf))));
      if (isLocale && ['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString'].includes(method)) {
        const recv = node.expression.expression.getText(sf);
        const o = opts ? opts.getText(sf) : null;
        const isDate = ts.isNewExpression(node.expression.expression) || /\b(Date|date|d|now|start|end|at)\b/.test(recv) && method !== 'toLocaleString' || (method === 'toLocaleString' && ts.isNewExpression(node.expression.expression));
        let text;
        if (method === 'toLocaleTimeString' && (!o || /^\{\s*hour: '2-digit', minute: '2-digit'\s*\}$/.test(o))) { text = `formatTime(${recv})`; used.add('formatTime'); }
        else if (method === 'toLocaleString' && !o && !ts.isNewExpression(node.expression.expression)) { text = `formatNumber(${recv})`; used.add('formatNumber'); }
        else if (method === 'toLocaleString' && o && !ts.isNewExpression(node.expression.expression) && /\b(maximumFractionDigits|minimumFractionDigits|maximumSignificantDigits|style|currency|useGrouping|notation|unit)\b/.test(o)) { text = `formatNumber(${recv.replace(/^\((.*)\)$/, '$1')}, ${o})`; used.add('formatNumber'); }
        else if (method === 'toLocaleString' && !o) { text = `formatDateTime(${recv}, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })`; used.add('formatDateTime'); }
        else if (method === 'toLocaleTimeString') { text = `formatDate(${recv}, ${o.replace(/\}\s*$/, ', hour12: false }')})`; used.add('formatDate'); }
        else { text = `formatDate(${recv}, ${o ?? "{ day: 'numeric', month: 'long', year: 'numeric' }"})`; used.add('formatDate'); }
        void isDate;
        edits.push([node.getStart(sf), node.getEnd(), text]);
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!edits.length) return null;
  let out = src;
  for (const [s, e, t] of edits.sort((a, b) => b[0] - a[0])) out = out.slice(0, s) + t + out.slice(e);
  const names = [...used].sort();
  const existing = /import \{([^}]*)\} from '@nothing\/core\/i18n';/.exec(out);
  if (existing) {
    const have = new Set(existing[1].split(',').map((x) => x.trim()).filter(Boolean));
    names.forEach((n) => have.add(n));
    out = out.replace(existing[0], `import { ${[...have].sort().join(', ')} } from '@nothing/core/i18n';`);
  } else {
    const imports = [...out.matchAll(/^import [^;]*;[ \t]*$/gm)];
    const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length : 0;
    out = at ? out.slice(0, at) + `\nimport { ${names.join(', ')} } from '@nothing/core/i18n';` + out.slice(at) : `import { ${names.join(', ')} } from '@nothing/core/i18n';\n` + out;
  }
  return { out, count: edits.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  for (const f of args.filter((a) => !a.startsWith('--'))) {
    const r = transform(join(ROOT, f));
    if (!r) continue;
    if (!dry) writeFileSync(join(ROOT, f), r.out);
    console.log(`${f}: ${r.count}`);
  }
}
