#!/usr/bin/env node
/*
 * Merges English translations into a namespace's en.ts, keeping the order of pt.ts.
 * Usage: node scripts/i18n/juntar-en.mjs --dir <dir> <file.json>   (the JSON is { key: "English text" } or
 * { key: { one, other } } for plurals). Keys that pt does not have are refused.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCatalogue, writeCatalogue } from './extrair.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const dir = args[args.indexOf('--dir') + 1];
const json = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--dir');
const ptFile = join(ROOT, dir, 'i18n', 'pt.ts');
const enFile = join(ROOT, dir, 'i18n', 'en.ts');
const pt = readCatalogue(ptFile);
const en = readCatalogue(enFile);
const add = JSON.parse(readFileSync(json, 'utf8'));
const unknown = Object.keys(add).filter((k) => !pt.has(k));
if (unknown.length) { console.error(`Keys not in pt: ${unknown.join(', ')}`); process.exit(1); }
for (const [k, v] of Object.entries(add)) en.set(k, v);
const ordered = new Map([...pt.keys()].filter((k) => en.has(k)).map((k) => [k, en.get(k)]));
const src = readFileSync(enFile, 'utf8');
const header = src.split('\nexport const en')[0];
writeCatalogue(enFile, 'en', ordered, header, 'export const en: Partial<Record<keyof typeof pt, Message>> = {');
const missing = [...pt.keys()].filter((k) => !ordered.has(k));
console.log(`${Object.keys(add).length} merged, ${missing.length} still without English${missing.length ? ': ' + missing.slice(0, 20).join(', ') : ''}`);
