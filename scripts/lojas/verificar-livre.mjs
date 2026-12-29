#!/usr/bin/env node
// Lista as bibliotecas proprietárias (serviços Google Play, Firebase) que entram na compilação Android.
// O F-Droid e o IzzyOnDroid pedem uma compilação sem elas (ver docs/DISTRIBUICAO-LOJAS.md, "Sabor livre").
// Lê os build.gradle das dependências nativas declaradas no package.json da raiz e o do módulo local modules/ponto.
//
// Uso: node scripts/lojas/verificar-livre.mjs [--json]
// Sai com 0 sempre: é um relatório, não um bloqueio. Com --json escreve [{ origem, biblioteca, linha }].
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PADRAO = /['"]((com\.google\.android\.gms|com\.google\.firebase|com\.google\.android\.play|com\.android\.installreferrer|com\.crashlytics)[^'"]*)['"]/g;

export function proprietarias(texto) {
  const out = [];
  texto.split('\n').forEach((linha, i) => {
    if (/^\s*\/\//.test(linha)) return;
    for (const m of linha.matchAll(PADRAO)) out.push({ biblioteca: m[1], linha: i + 1 });
  });
  return out;
}

function main() {
  const pj = JSON.parse(readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
  const origens = Object.keys(pj.dependencies || {}).map((d) => [d, path.join(RAIZ, 'node_modules', d, 'android', 'build.gradle')]);
  origens.push(['modules/ponto', path.join(RAIZ, 'modules', 'ponto', 'android', 'build.gradle')]);
  const achados = [];
  for (const [origem, f] of origens) {
    if (!existsSync(f)) continue;
    for (const a of proprietarias(readFileSync(f, 'utf8'))) achados.push({ origem, ...a });
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(achados, null, 2));
  else if (!achados.length) console.log('Sem bibliotecas proprietárias conhecidas.');
  else for (const a of achados) console.log(`${a.origem}: ${a.biblioteca} (linha ${a.linha})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
