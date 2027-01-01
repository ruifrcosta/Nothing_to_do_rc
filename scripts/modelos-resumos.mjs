// Fixa a revisão (commit) e o SHA-256 de cada ficheiro de modelo (packages/core/llm.ts e vision.ts) em
// packages/core/modelos-resumos.json, a partir da API do Hugging Face (lfs.oid é o SHA-256 do ficheiro).
// Uso:
//   node scripts/modelos-resumos.mjs             escreve o catálogo (revisão actual de main)
//   node scripts/modelos-resumos.mjs --verificar confirma que cada entrada fixada ainda bate com o Hugging Face
// Precisa de internet (huggingface.co). Um HF_TOKEN no ambiente, se existir, é enviado para evitar limites.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'packages/core/modelos-resumos.json');

/** Pares repositório e ficheiro tirados do código (campos repo, file e mmproj). */
export function ficheirosDoCodigo() {
  const out = [];
  for (const f of ['packages/core/llm.ts', 'packages/core/vision.ts']) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/repo: '([^']+)',\s*file: '([^']+)'(?:[^\n]*\n\s*mmproj: '([^']+)')?/g)) {
      out.push({ repo: m[1], file: m[2] });
      if (m[3]) out.push({ repo: m[1], file: m[3] });
    }
  }
  return out;
}

async function get(url) {
  const headers = process.env.HF_TOKEN ? { Authorization: `Bearer ${process.env.HF_TOKEN}` } : {};
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

async function main() {
  const verificar = process.argv.includes('--verificar');
  const actual = JSON.parse(readFileSync(OUT, 'utf8'));
  const ficheiros = { ...(actual.ficheiros ?? {}) };
  const problemas = [];
  const revs = new Map();
  for (const { repo, file } of ficheirosDoCodigo()) {
    const chave = `${repo}/${file}`;
    const fix = ficheiros[chave];
    const rev = verificar && fix?.revision ? fix.revision : revs.get(repo) ?? (await get(`https://huggingface.co/api/models/${repo}/revision/main`)).sha;
    revs.set(repo, rev);
    const tree = await get(`https://huggingface.co/api/models/${repo}/tree/${rev}`);
    const item = tree.find((x) => x.type === 'file' && x.path === file);
    const sha = item?.lfs?.oid;
    if (!sha) { problemas.push(`${chave}: sem SHA-256 LFS na revisão ${rev}`); continue; }
    const novo = { revision: rev, sha256: sha, size: item.lfs.size ?? item.size };
    if (verificar) {
      if (!fix) problemas.push(`${chave}: sem entrada no catálogo`);
      else if (fix.sha256 !== novo.sha256 || fix.size !== novo.size) problemas.push(`${chave}: o catálogo diz ${fix.sha256}, o Hugging Face diz ${novo.sha256}`);
    } else ficheiros[chave] = novo;
    console.log(`${chave} ${rev.slice(0, 12)} ${sha}`);
  }
  if (!verificar) writeFileSync(OUT, JSON.stringify({ nota: actual.nota, ficheiros }, null, 2) + '\n');
  for (const p of problemas) console.error(`erro: ${p}`);
  if (problemas.length) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
