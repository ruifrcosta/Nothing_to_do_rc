#!/usr/bin/env node
// Ficha das lojas para o launcher e para cada app NOTHING, gerada a partir de apps/*/package.json e fastlane/textos/*.json.
//
// Escreve, no formato fastlane que o F-Droid, o IzzyOnDroid e a Play Store lêem:
//   fastlane/metadata/android/<língua>/            launcher (com.osam.nothingapp)
//   fastlane/apps/<nome>/metadata/android/<língua>/ cada app (com.osam.nothing.<nome>)
// e ainda:
//   fastlane/obtainium/<pacote>.json, todas.json e ligacoes.txt  configuração do Obtainium
//   fastlane/fdroid/metadata/<pacote>.yml                         ficha para o repositório F-Droid próprio
//
// Uso:
//   node scripts/lojas/gerar-metadados.mjs              escreve na raiz do repositório
//   node scripts/lojas/gerar-metadados.mjs --verificar  não escreve; sai com 1 se o que está no repositório não coincidir
//   opções: --saida <pasta>  --textos <pasta>  --json (relatório em JSON no stdout)
//
// Regras do texto (falham a geração): limites de caracteres das lojas, sem travessões, ponto médio ou aspas angulares,
// e, em pt-PT, sem grafias do Acordo de 1990 (acção, actualizar, óptimo, direcção).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = 'ruifrcosta/Nothing_to_do_rc';
const REPO_URL = `https://github.com/${REPO}`;
const LINGUAS = ['pt-PT', 'en-US'];
const LAUNCHER = { id: 'launcher', pacote: 'com.osam.nothingapp' };

// Limites: título 30 (Play Store; o F-Droid aceita 50), descrição curta 80, completa 4000, novidades 500.
export const LIMITES = { titulo: 30, curta: 80, completa: 4000, novidades: 500 };
const PROIBIDOS = [
  ['\u2014', 'travessão'],
  ['\u2013', 'travessão curto'],
  ['\u00B7', 'ponto médio'],
  ['\u00AB', 'aspas angulares'],
  ['\u00BB', 'aspas angulares'],
];
// Grafias do Acordo de 1990 que a ortografia do projecto não usa (só em pt-PT).
const AO90 = /(^|[^\p{L}])(aç(ão|ões)|atualiz|atual(mente)?(?![\p{L}])|ativ(o|a|os|as|ar|ado|ada|idade)(?![\p{L}])|objetiv|projet|direç|ótim|coleç|seleç|proteç|receç|exceç|fatur|eletr[óo]n|exat[oa]|adot|efetiv|perspetiv|infeç|notur)/iu;

const RODAPE = {
  'pt-PT': 'Faz parte do NOTHING, um conjunto de apps para Android. Funciona sozinha, sem o ecrã inicial NOTHING. Código aberto, licença MIT.',
  'en-US': 'Part of NOTHING, a family of Android apps. Works on its own, without the NOTHING home screen. Open source, MIT licence.',
};

/** versionCode a partir da versão semântica (igual a app.config.js): 1.2.3 dá 1002003. */
export function codeOf(version) {
  const [a, b, c] = String(version).split('.').map((n) => parseInt(n, 10) || 0);
  return a * 1000000 + b * 1000 + c;
}

function args(argv) {
  const o = { saida: RAIZ, textos: path.join(RAIZ, 'fastlane', 'textos'), apps: path.join(RAIZ, 'apps'), verificar: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--verificar') o.verificar = true;
    else if (a === '--json') o.json = true;
    else if (a === '--saida') o.saida = path.resolve(argv[++i]);
    else if (a === '--textos') o.textos = path.resolve(argv[++i]);
    else if (a === '--apps') o.apps = path.resolve(argv[++i]);
    else throw new Error(`Opção desconhecida: ${a}`);
  }
  return o;
}

function lerJson(f) {
  return JSON.parse(readFileSync(f, 'utf8'));
}

/** Verifica um texto e devolve a lista de problemas. */
export function verificarTexto(texto, { campo, limite, lingua, origem }) {
  const p = [];
  if (typeof texto !== 'string' || !texto.trim()) return [`${origem}: ${campo} (${lingua}) em falta`];
  const n = [...texto].length;
  if (limite && n > limite) p.push(`${origem}: ${campo} (${lingua}) tem ${n} caracteres, o limite é ${limite}`);
  for (const [c, nome] of PROIBIDOS) if (texto.includes(c)) p.push(`${origem}: ${campo} (${lingua}) tem ${nome}`);
  if (lingua === 'pt-PT') {
    const m = texto.match(AO90);
    if (m) p.push(`${origem}: ${campo} (pt-PT) usa a grafia do Acordo de 1990: "${m[0].trim()}"`);
  }
  return p;
}

/** Nome nas lojas: "NOTHING <nome>", sem repetir a marca quando o nome já a tem (NOTHING ou FDAIE, como Loja FDAIE). */
export function tituloDe(nome) {
  return /\b(NOTHING|FDAIE)\b/.test(nome) ? nome : `NOTHING ${nome}`;
}

function escaparRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Configuração do Obtainium para uma app (fonte GitHub, lançamentos partilhados pelo launcher e pelas apps). */
export function obtainiumDe({ id, pacote, nome, autor = 'ruifrcosta' }) {
  const launcher = id === 'launcher';
  const settings = {
    includePrereleases: false,
    fallbackToOlderReleases: true,
    filterReleaseTitlesByRegEx: launcher ? '^NOTHING \\d' : `^NOTHING ${escaparRegex(nome)} \\d`,
    filterReleaseNotesByRegEx: '',
    verifyLatestTag: false,
    apkFilterRegEx: launcher ? '^nothing\\.apk$' : `^nothing-${id}\\.apk$`,
    versionExtractionRegEx: '\\d+\\.\\d+\\.\\d+',
    matchGroupToUse: '',
    trackOnly: false,
    appName: launcher ? 'NOTHING' : tituloDe(nome),
  };
  return {
    id: pacote,
    url: REPO_URL,
    author: autor,
    name: settings.appName,
    preferredApkIndex: 0,
    additionalSettings: JSON.stringify(settings),
    overrideSource: 'GitHub',
  };
}

export function ligacaoObtainium(app) {
  return `https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/${encodeURIComponent(JSON.stringify(app))}`;
}

function yamlTexto(s) {
  return JSON.stringify(s);
}

/** Ficha F-Droid (metadata/<pacote>.yml) para o repositório próprio. Os textos vêm da pasta fastlane copiada ao lado. */
export function fdroidYml({ id, pacote, categorias, nome }) {
  const linhas = [
    '# Gerado por scripts/lojas/gerar-metadados.mjs. Não editar à mão.',
    'Categories:',
    ...categorias.map((c) => `  - ${yamlTexto(c)}`),
    'License: MIT',
    'AuthorName: FDAIE',
    `WebSite: ${REPO_URL}`,
    `SourceCode: ${REPO_URL}`,
    `IssueTracker: ${REPO_URL}/issues`,
    `Changelog: ${REPO_URL}/releases`,
    `Name: ${yamlTexto(id === 'launcher' ? 'NOTHING' : tituloDe(nome))}`,
    'AutoUpdateMode: None',
    'UpdateCheckMode: None',
    '',
  ];
  return linhas.join('\n');
}

/** Lê as apps e os textos e devolve { ficheiros: Map<caminho relativo, conteúdo|{copiar}>, problemas, avisos, apps }. */
export function gerar({ textos: pastaTextos, apps: pastaApps }) {
  const problemas = [];
  const avisos = [];
  const ficheiros = new Map();
  const apps = readdirSync(pastaApps)
    .filter((a) => /^[a-z]{2,20}$/.test(a) && existsSync(path.join(pastaApps, a, 'package.json')))
    .sort()
    .map((a) => ({ id: a, pj: lerJson(path.join(pastaApps, a, 'package.json')) }))
    .filter(({ pj }) => pj.nothing?.publicar === true);

  const textosDisponiveis = existsSync(pastaTextos) ? readdirSync(pastaTextos).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [];
  for (const t of textosDisponiveis) {
    if (t !== 'launcher' && !apps.some((a) => a.id === t)) problemas.push(`fastlane/textos/${t}.json não corresponde a nenhuma app publicada`);
  }

  const entradas = [{ ...LAUNCHER, nome: 'NOTHING', versao: null, descricao: '', modulo: null, base: 'fastlane/metadata/android' }];
  for (const { id, pj } of apps) {
    if (!pj.nothing.android) { problemas.push(`apps/${id}: falta nothing.android`); continue; }
    entradas.push({ id, pacote: pj.nothing.android, nome: pj.nothing.nome, versao: pj.version, descricao: pj.description || '', modulo: (pj.nothing.modulos || [])[0], base: `fastlane/apps/${id}/metadata/android` });
  }

  const obtainium = [];
  const ligacoes = [];
  for (const e of entradas) {
    const origem = `fastlane/textos/${e.id}.json`;
    const fTextos = path.join(pastaTextos, `${e.id}.json`);
    if (!existsSync(fTextos)) { problemas.push(`${origem} em falta`); continue; }
    let t;
    try { t = lerJson(fTextos); } catch (err) { problemas.push(`${origem}: JSON inválido (${err.message})`); continue; }
    const categorias = Array.isArray(t.categorias) && t.categorias.length ? t.categorias : [];
    if (!categorias.length) problemas.push(`${origem}: categorias em falta`);

    for (const lingua of LINGUAS) {
      const l = t[lingua] || {};
      const titulo = lingua === 'pt-PT' && e.id !== 'launcher' ? tituloDe(e.nome) : l.titulo;
      const curta = l.curta;
      const completa = e.id === 'launcher' ? l.completa : `${(l.completa || '').trim()}\n\n${RODAPE[lingua]}`;
      problemas.push(
        ...verificarTexto(titulo, { campo: 'título', limite: LIMITES.titulo, lingua, origem }),
        ...verificarTexto(curta, { campo: 'descrição curta', limite: LIMITES.curta, lingua, origem }),
        ...verificarTexto(l.completa, { campo: 'descrição completa', limite: LIMITES.completa, lingua, origem }),
        ...verificarTexto(completa, { campo: 'descrição completa com rodapé', limite: LIMITES.completa, lingua, origem }).filter((p) => p.includes('limite')),
      );
      const dir = `${e.base}/${lingua}`;
      ficheiros.set(`${dir}/title.txt`, `${titulo}\n`);
      ficheiros.set(`${dir}/short_description.txt`, `${curta}\n`);
      ficheiros.set(`${dir}/full_description.txt`, `${completa}\n`);

      // Novidades: as apps têm versionCode fixo pela versão; o launcher numera no CI, por isso usa default.txt.
      const notas = t.novidades || {};
      if (e.id === 'launcher') {
        const texto = notas.default?.[lingua] || (lingua === 'pt-PT' ? 'Correcções e melhorias.' : 'Fixes and improvements.');
        problemas.push(...verificarTexto(texto, { campo: 'novidades', limite: LIMITES.novidades, lingua, origem }));
        ficheiros.set(`${dir}/changelogs/default.txt`, `${texto}\n`);
      } else {
        const versoes = new Set([...Object.keys(notas), e.versao]);
        for (const v of versoes) {
          if (!/^\d+\.\d+\.\d+$/.test(v)) { problemas.push(`${origem}: versão inválida nas novidades: ${v}`); continue; }
          let texto = notas[v]?.[lingua];
          if (!texto) {
            if (v === e.versao && lingua === 'pt-PT') avisos.push(`${origem}: sem novidades para ${v}; usado texto genérico`);
            texto = lingua === 'pt-PT' ? `Versão ${v}. ${e.descricao}`.trim() : `Version ${v}.`;
          }
          problemas.push(...verificarTexto(texto, { campo: `novidades ${v}`, limite: LIMITES.novidades, lingua, origem }));
          ficheiros.set(`${dir}/changelogs/${codeOf(v)}.txt`, `${texto}\n`);
        }
      }

      // Ícone: o do módulo principal da app (o mesmo do ícone adaptativo em app.config.js) ou o do launcher.
      const icone = e.modulo && existsSync(path.join(RAIZ, 'assets', 'module-icons', `${e.modulo}.png`))
        ? path.join(RAIZ, 'assets', 'module-icons', `${e.modulo}.png`)
        : path.join(RAIZ, 'assets', 'icon.png');
      if (e.modulo && icone.endsWith(`${path.sep}icon.png`) && lingua === 'pt-PT') avisos.push(`${e.id}: sem ícone do módulo ${e.modulo}; usado o do launcher`);
      ficheiros.set(`${dir}/images/icon.png`, { copiar: icone });
    }

    const o = obtainiumDe(e);
    obtainium.push(o);
    ficheiros.set(`fastlane/obtainium/${e.pacote}.json`, `${JSON.stringify(o, null, 2)}\n`);
    ligacoes.push(`${o.name}\n${ligacaoObtainium(o)}\n`);
    ficheiros.set(`fastlane/fdroid/metadata/${e.pacote}.yml`, fdroidYml({ ...e, categorias }));
  }
  ficheiros.set('fastlane/obtainium/todas.json', `${JSON.stringify({ apps: obtainium }, null, 2)}\n`);
  ficheiros.set('fastlane/obtainium/ligacoes.txt', `# Ligações para adicionar cada app ao Obtainium (gerado; não editar).\n\n${ligacoes.join('\n')}`);
  return { ficheiros, problemas, avisos, apps: entradas.map((e) => ({ id: e.id, pacote: e.pacote, versao: e.versao, versionCode: e.versao ? codeOf(e.versao) : null })) };
}

function conteudo(v) {
  return typeof v === 'string' ? Buffer.from(v, 'utf8') : readFileSync(v.copiar);
}

function hash(b) {
  return createHash('sha256').update(b).digest('hex');
}

/** Ficheiros de texto gerados anteriormente que já não fazem parte da ficha (por exemplo, novidades de uma versão retirada). */
function orfaos(saida, ficheiros) {
  const raizes = new Set([...ficheiros.keys()].map((f) => f.split('/').slice(0, f.startsWith('fastlane/apps/') ? 3 : 2).join('/')));
  const out = [];
  const andar = (rel) => {
    const abs = path.join(saida, rel);
    if (!existsSync(abs)) return;
    for (const d of readdirSync(abs, { withFileTypes: true })) {
      const r = `${rel}/${d.name}`;
      if (d.isDirectory()) andar(r);
      else if (/\.(txt|json|yml)$/.test(d.name) && d.name !== 'video.txt' && !ficheiros.has(r)) out.push(r);
    }
  };
  for (const r of raizes) if (r !== 'fastlane/textos') andar(r);
  return out.filter((r) => !r.startsWith('fastlane/textos/'));
}

function main() {
  const o = args(process.argv.slice(2));
  const { ficheiros, problemas, avisos, apps } = gerar(o);
  const diferentes = [];
  if (!problemas.length) {
    for (const [rel, v] of ficheiros) {
      const abs = path.join(o.saida, rel);
      const novo = conteudo(v);
      const igual = existsSync(abs) && hash(readFileSync(abs)) === hash(novo);
      if (igual) continue;
      diferentes.push(rel);
      if (!o.verificar) { mkdirSync(path.dirname(abs), { recursive: true }); writeFileSync(abs, novo); }
    }
    for (const rel of orfaos(o.saida, ficheiros)) {
      diferentes.push(`${rel} (a retirar)`);
      if (!o.verificar) rmSync(path.join(o.saida, rel));
    }
  }
  const relatorio = { apps, ficheiros: ficheiros.size, alterados: diferentes, problemas, avisos };
  if (o.json) console.log(JSON.stringify(relatorio, null, 2));
  else {
    for (const a of avisos) console.error(`aviso: ${a}`);
    for (const p of problemas) console.error(`erro: ${p}`);
    if (!problemas.length) console.error(o.verificar ? (diferentes.length ? `Desactualizados: ${diferentes.length} ficheiros. Correr node scripts/lojas/gerar-metadados.mjs` : 'Ficha das lojas em dia.') : `Ficha das lojas: ${ficheiros.size} ficheiros, ${diferentes.length} alterados.`);
  }
  if (problemas.length || (o.verificar && diferentes.length)) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
