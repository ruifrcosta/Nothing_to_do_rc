#!/usr/bin/env node
// Monta a pasta do repositório F-Droid próprio (FDROID_DIR, por omissão uma pasta temporária, fora do repositório) a partir dos lançamentos do GitHub e da ficha das lojas.
// Corre no workflow Repositório F-Droid (.github/workflows/fdroid-repo.yml), antes de `fdroid update`.
//
// 1. Lê os lançamentos do GitHub e escolhe a versão estável mais recente do launcher (etiqueta v1.0.N, nothing.apk)
//    e de cada app (etiqueta <app>-v<versão>, nothing-<app>.apk).
// 2. Descarrega cada APK para <FDROID_DIR>/repo/<pacote>_<versão>.apk e confirma o SHA-256 publicado pelo GitHub.
// 3. Copia fastlane/fdroid/metadata/<pacote>.yml e os textos e ícones de fastlane/ para <FDROID_DIR>/metadata/<pacote>/<língua>/.
// 4. Escreve <FDROID_DIR>/config.yml. As palavras-passe ficam em variáveis de ambiente (FDROID_KEYSTORE_PASS, FDROID_KEY_PASS),
//    nunca no ficheiro.
//
// Variáveis: FDROID_DIR (pasta de trabalho), GITHUB_TOKEN (opcional, evita o limite de pedidos), FDROID_REPO_URL (endereço público do repositório),
// FDROID_MAX_MB (tamanho máximo de um APK, por omissão 1900).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = 'ruifrcosta/Nothing_to_do_rc';
const SAIDA = path.resolve(process.env.FDROID_DIR || path.join(os.tmpdir(), 'nothing-fdroid'));
const MAX = Number(process.env.FDROID_MAX_MB || 1900) * 1e6;
const URL_REPO = process.env.FDROID_REPO_URL || `https://github.com/${REPO}/releases/download/repo`;

function cabecalhos() {
  const h = { Accept: 'application/vnd.github+json', 'User-Agent': 'nothing-fdroid' };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

async function lancamentos() {
  const todos = [];
  for (let pagina = 1; pagina <= 10; pagina++) {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100&page=${pagina}`, { headers: cabecalhos() });
    if (!r.ok) throw new Error(`GitHub respondeu ${r.status} ao listar lançamentos`);
    const lote = await r.json();
    todos.push(...lote);
    if (lote.length < 100) break;
  }
  return todos.filter((l) => !l.draft && !l.prerelease);
}

function numero(v) {
  return v.split('.').map((n) => parseInt(n, 10) || 0).reduce((a, n) => a * 100000 + n, 0);
}

/** Escolhe, para cada entrada, o lançamento mais recente com o ficheiro esperado. Puro, para testar. */
export function escolher(lista, entradas) {
  const out = [];
  for (const e of entradas) {
    const re = e.id === 'launcher' ? /^v(\d+\.\d+\.\d+)$/ : new RegExp(`^${e.id}-v(\\d+\\.\\d+\\.\\d+)$`);
    const ficheiro = e.id === 'launcher' ? 'nothing.apk' : `nothing-${e.id}.apk`;
    let melhor = null;
    for (const l of lista) {
      const m = re.exec(l.tag_name || '');
      const a = m && (l.assets || []).find((x) => x.name === ficheiro);
      if (a && (!melhor || numero(m[1]) > numero(melhor.versao))) melhor = { ...e, versao: m[1], asset: a };
    }
    if (melhor) out.push(melhor);
  }
  return out;
}

async function descarregar(asset, destino) {
  const r = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'nothing-fdroid' }, redirect: 'follow' });
  if (!r.ok) throw new Error(`Falhou a descarga de ${asset.name}: ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  const esperado = /^sha256:([a-f0-9]{64})$/.exec(asset.digest || '')?.[1];
  const obtido = createHash('sha256').update(b).digest('hex');
  if (esperado && esperado !== obtido) throw new Error(`SHA-256 diferente em ${asset.name}`);
  writeFileSync(destino, b);
  return { obtido, confirmado: Boolean(esperado) };
}

function entradas() {
  const out = [{ id: 'launcher', pacote: 'com.osam.nothingapp', fastlane: path.join(RAIZ, 'fastlane', 'metadata', 'android') }];
  for (const a of readdirSync(path.join(RAIZ, 'apps')).sort()) {
    const f = path.join(RAIZ, 'apps', a, 'package.json');
    if (!existsSync(f)) continue;
    const pj = JSON.parse(readFileSync(f, 'utf8'));
    if (pj.nothing?.publicar !== true || !pj.nothing.android) continue;
    out.push({ id: a, pacote: pj.nothing.android, fastlane: path.join(RAIZ, 'fastlane', 'apps', a, 'metadata', 'android') });
  }
  return out;
}

function config() {
  return [
    '# Gerado por scripts/lojas/preparar-fdroid.mjs. As palavras-passe vêm de variáveis de ambiente.',
    `repo_url: ${URL_REPO}`,
    'repo_name: NOTHING',
    'repo_description: >-',
    '  Apps NOTHING e o ecrã inicial NOTHING, compilados a partir do código público',
    `  em https://github.com/${REPO}. Assinados pelo programador.`,
    'archive_older: 0',
    'keystore: keystore.p12',
    'repo_keyalias: nothing-fdroid',
    'keystorepass: {env: FDROID_KEYSTORE_PASS}',
    'keypass: {env: FDROID_KEY_PASS}',
    'keydname: CN=NOTHING F-Droid, OU=FDAIE',
    '',
  ].join('\n');
}

async function main() {
  const todas = entradas();
  const lista = await lancamentos();
  const escolhidas = escolher(lista, todas);
  rmSync(path.join(SAIDA, 'repo'), { recursive: true, force: true });
  rmSync(path.join(SAIDA, 'metadata'), { recursive: true, force: true });
  mkdirSync(path.join(SAIDA, 'repo'), { recursive: true });
  mkdirSync(path.join(SAIDA, 'metadata'), { recursive: true });
  writeFileSync(path.join(SAIDA, 'config.yml'), config());

  const resumo = [];
  for (const e of escolhidas) {
    if (e.asset.size > MAX) { resumo.push(`${e.pacote} ${e.versao}: ignorado (${Math.round(e.asset.size / 1e6)} MB acima do limite)`); continue; }
    const nome = `${e.pacote}_${e.versao}.apk`;
    const { confirmado } = await descarregar(e.asset, path.join(SAIDA, 'repo', nome));
    const yml = path.join(RAIZ, 'fastlane', 'fdroid', 'metadata', `${e.pacote}.yml`);
    if (existsSync(yml)) cpSync(yml, path.join(SAIDA, 'metadata', `${e.pacote}.yml`));
    if (existsSync(e.fastlane)) cpSync(e.fastlane, path.join(SAIDA, 'metadata', e.pacote), { recursive: true });
    resumo.push(`${e.pacote} ${e.versao}: ${nome}${confirmado ? ', SHA-256 confirmado' : ', sem resumo SHA-256 no GitHub'}`);
  }
  for (const e of todas) if (!escolhidas.some((x) => x.id === e.id)) resumo.push(`${e.pacote}: sem lançamento`);
  console.log(resumo.join('\n'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
