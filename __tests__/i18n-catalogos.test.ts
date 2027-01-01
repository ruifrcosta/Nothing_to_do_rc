/*
 * Every message catalogue (packages/core/i18n/comum.ts and each <dir>/i18n/index.ts): English covers every
 * Portuguese key (a missing key falls back to pt at run time and is listed here), no leftover keys, the same
 * placeholders in both languages, and the writing rules of docs/I18N.md (no dashes used as punctuation, no middle
 * dot, no angle quotes, Portuguese before the 1990 agreement).
 */
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { extraKeys, missingKeys, namespaces, placeholders, type Message } from '@nothing/core/i18n/engine';

const ROOT = join(__dirname, '..');

function findCatalogues(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'android' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (!statSync(full).isDirectory()) continue;
    if (name === 'i18n' && existsSync(join(full, 'index.ts')) && existsSync(join(full, 'pt.ts'))) out.push(full);
    else findCatalogues(full, out);
  }
  return out;
}

const dirs = ['apps', 'launcher', 'packages', 'solo'].flatMap((d) => findCatalogues(join(ROOT, d)));
require('@nothing/core/i18n/comum');
for (const d of dirs) require(join(d, 'index.ts'));

const texts = (m: Message): string[] => (typeof m === 'string' ? [m] : Object.values(m).filter((x): x is string => typeof x === 'string'));

/** Spellings from the 1990 agreement that the NOTHING does not use (the pre-1990 form is in docs/I18N.md). */
const AO90 = /\b(a[cç]ão|ação|ações|atual|atuais|atualiz\w*|direção|direções|diretório|diretamente|efetu\w*|exceção|exceções|fatura\w*|ótimo|receção|receções|seleção|seleções|seleciona\w*|proteção|proteções|coleção|coleções|correção|correções|correto|correta|objetivo\w*|projeto\w*|arquitetura|espetáculo|adotar|adotado|conexão|perspetiva|ativ\w*|inativ\w*|interativ\w*|exato|exata|contato|contatos)\b/iu;

describe('i18n catalogues', () => {
  test('catalogues were found', () => {
    expect(namespaces().size).toBeGreaterThanOrEqual(1 + dirs.length);
  });

  test('English covers every Portuguese key', () => {
    const missing: Record<string, string[]> = {};
    for (const ns of namespaces().keys()) {
      if (ns === 'teste') continue;
      const m = missingKeys(ns);
      if (m.length) missing[ns] = m;
    }
    expect(missing).toEqual({});
  });

  test('no English key without a Portuguese one', () => {
    const extra: Record<string, string[]> = {};
    for (const ns of namespaces().keys()) { const e = extraKeys(ns); if (e.length) extra[ns] = e; }
    expect(extra).toEqual({});
  });

  test('placeholders match between languages', () => {
    const bad: string[] = [];
    for (const [ns, cat] of namespaces()) {
      for (const [k, m] of Object.entries(cat.pt)) {
        const en = cat.en[k];
        if (en === undefined) continue;
        if (placeholders(m).join() !== placeholders(en).join()) bad.push(`${ns}:${k}`);
        if (typeof m !== typeof en) bad.push(`${ns}:${k} (plural in one language only)`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('writing rules: no dashes, middle dots or angle quotes; pt without 1990 spellings', () => {
    const bad: string[] = [];
    for (const [ns, cat] of namespaces()) {
      for (const lang of ['pt', 'en'] as const) {
        for (const [k, m] of Object.entries(cat[lang])) {
          for (const t of texts(m as Message)) {
            if (/[\u2013\u2014\u00b7\u00ab\u00bb\u2039\u203a]/.test(t)) bad.push(`${ns}:${k} (${lang}) ${t}`);
            if (lang === 'pt' && AO90.test(t)) bad.push(`${ns}:${k} (1990 spelling) ${t}`);
            if (t !== t.trim()) bad.push(`${ns}:${k} (${lang}) spaces at the ends`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test('keys are namespaced section.name in lower case', () => {
    const bad: string[] = [];
    for (const [ns, cat] of namespaces()) for (const k of Object.keys(cat.pt)) if (!/^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(k)) bad.push(`${ns}:${k}`);
    expect(bad).toEqual([]);
  });

  test('catalogues only import the engine (standalone apps carry no other code for their text)', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const bad: string[] = [];
    for (const d of dirs) for (const f of ['pt.ts', 'en.ts']) {
      const src = fs.readFileSync(join(d, f), 'utf8');
      for (const m of src.matchAll(/from '([^']+)'/g)) if (m[1] !== '@nothing/core/i18n/engine' && m[1] !== './pt') bad.push(`${relative(ROOT, d)}/${f}: ${m[1]}`);
    }
    expect(bad).toEqual([]);
  });
});
