#!/usr/bin/env node
/*
 * Auditoria da interface do FDAIE: procura nos ecrãs (apps/, launcher/, packages/services/) valores que deviam
 * vir do sistema de desenho (packages/ui/componentes) e do tema:
 *   cor   cores hexadecimais escritas à mão ('#E5322D')
 *   letra famílias de letra escritas à mão (fontFamily: 'monospace')
 *   espaco espaçamentos fora da escala de 4 pontos (padding: 10, gap: 6, theme.sp(14))
 * Na escala ficam 0, 1, 2 e os múltiplos de 4 (4, 8, 12, 16, 20, 24, 32...). Os valores negativos contam pelo módulo.
 * Uma linha pode ser dispensada com o comentário `ui-auditoria: permitido` e a razão (cores de dados, por exemplo
 * as cores de uma marca ou de um gráfico, que não são do tema).
 *
 * Uso: node scripts/ui-auditoria.mjs [--json] [--todos] [--estrito]
 *   --json    resultado em JSON (usado pelo teste)
 *   --todos   lista todas as linhas, não só o total por ficheiro
 *   --estrito falha com qualquer achado, ignorando a lista de permitidos
 *   --actualizar baixa os números da lista de permitidos para os actuais (nunca os sobe) e retira ficheiros limpos
 * Sem --estrito, falha só quando um ficheiro passa do número que scripts/ui-auditoria-permitidos.json lhe dá.
 */
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASTAS = ['apps', 'launcher', 'packages/services'];
const IGNORAR = /(^|\/)(node_modules|__tests__|android|ios)(\/|$)/;

const ESPACO_CHAVES = 'padding|paddingTop|paddingBottom|paddingLeft|paddingRight|paddingHorizontal|paddingVertical|paddingStart|paddingEnd|margin|marginTop|marginBottom|marginLeft|marginRight|marginHorizontal|marginVertical|marginStart|marginEnd|gap|rowGap|columnGap';
const RE_ESPACO = new RegExp(`\\b(${ESPACO_CHAVES})\\s*:\\s*(-?\\d+(?:\\.\\d+)?)(?![\\d.\\w])`, 'g');
const RE_SP = /\bsp\(\s*(\d+(?:\.\d+)?)\s*\)/g;
const RE_COR = /['"`](#[0-9A-Fa-f]{3,8})['"`]/g;
const RE_LETRA = /\bfontFamily\s*:\s*['"`]/g;
const DISPENSA = /ui-auditoria:\s*permitido/;

/** Na escala: 0, 1 e 2 (afinações de linha) e os múltiplos de 4. */
export function naEscala(n) {
  const v = Math.abs(n);
  if (!Number.isInteger(v)) return false;
  return v <= 2 || v % 4 === 0;
}

function ficheiros(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    const rel = relative(ROOT, p);
    if (IGNORAR.test(rel)) continue;
    const st = statSync(p);
    if (st.isDirectory()) ficheiros(p, out);
    else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}

/** Tira os comentários de bloco e de linha, mantendo as quebras de linha para os números de linha. */
function semComentarios(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, a) => a + ' '.repeat(m.length - a.length));
}

export function auditarTexto(src) {
  const achados = [];
  const original = src.split('\n');
  const linhas = semComentarios(src).split('\n');
  linhas.forEach((l, i) => {
    if (DISPENSA.test(original[i] ?? '') || DISPENSA.test(original[i - 1] ?? '')) return;
    for (const m of l.matchAll(RE_COR)) achados.push({ tipo: 'cor', linha: i + 1, valor: m[1] });
    for (const m of l.matchAll(RE_LETRA)) achados.push({ tipo: 'letra', linha: i + 1, valor: l.slice(m.index, m.index + 40).trim() });
    for (const m of l.matchAll(RE_ESPACO)) if (!naEscala(Number(m[2]))) achados.push({ tipo: 'espaco', linha: i + 1, valor: `${m[1]}: ${m[2]}` });
    for (const m of l.matchAll(RE_SP)) if (!naEscala(Number(m[1]))) achados.push({ tipo: 'espaco', linha: i + 1, valor: `sp(${m[1]})` });
  });
  return achados;
}

export function auditar() {
  const porFicheiro = {};
  const total = { cor: 0, letra: 0, espaco: 0 };
  for (const pasta of PASTAS) {
    for (const f of ficheiros(join(ROOT, pasta))) {
      const achados = auditarTexto(readFileSync(f, 'utf8'));
      if (!achados.length) continue;
      const rel = relative(ROOT, f).split('\\').join('/');
      const c = { cor: 0, letra: 0, espaco: 0 };
      for (const a of achados) { c[a.tipo]++; total[a.tipo]++; }
      porFicheiro[rel] = { ...c, achados };
    }
  }
  return { total, porFicheiro };
}

export function permitidos() {
  const p = join(ROOT, 'scripts', 'ui-auditoria-permitidos.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
}

/**
 * Ficheiros que passam do permitido (ou que não estão na lista e têm achados). As pastas em `_emCurso` (trabalho de
 * outra frente ainda a meio) aparecem no relatório mas não falham; saem da lista quando o trabalho fechar.
 */
export function excessos(res, lista = permitidos()) {
  const out = [];
  const emCurso = Array.isArray(lista._emCurso) ? lista._emCurso : [];
  for (const [f, c] of Object.entries(res.porFicheiro)) {
    if (emCurso.some((d) => f.startsWith(d))) continue;
    const max = lista[f] ?? { cor: 0, letra: 0, espaco: 0 };
    for (const t of ['cor', 'letra', 'espaco']) if (c[t] > (max[t] ?? 0)) out.push({ ficheiro: f, tipo: t, tem: c[t], permitido: max[t] ?? 0 });
  }
  return out;
}

const corre = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (corre) {
  const args = new Set(process.argv.slice(2));
  const res = auditar();
  if (args.has('--actualizar')) {
    const lista = permitidos();
    const nova = {};
    for (const [k, v] of Object.entries(lista)) {
      if (k.startsWith('_')) { nova[k] = v; continue; }
      const c = res.porFicheiro[k];
      if (!c) continue;
      nova[k] = { cor: Math.min(v.cor ?? 0, c.cor), letra: Math.min(v.letra ?? 0, c.letra), espaco: Math.min(v.espaco ?? 0, c.espaco) };
    }
    writeFileSync(join(ROOT, 'scripts', 'ui-auditoria-permitidos.json'), `${JSON.stringify(nova, null, 2)}\n`);
  }
  const exc = args.has('--estrito') ? Object.entries(res.porFicheiro).map(([f]) => ({ ficheiro: f })) : excessos(res);
  if (args.has('--json')) {
    process.stdout.write(JSON.stringify({ total: res.total, ficheiros: Object.keys(res.porFicheiro).length, excessos: exc, porFicheiro: Object.fromEntries(Object.entries(res.porFicheiro).map(([f, c]) => [f, { cor: c.cor, letra: c.letra, espaco: c.espaco }])) }, null, 1));
  } else {
    const lista = Object.entries(res.porFicheiro).sort((a, b) => (b[1].cor + b[1].letra + b[1].espaco) - (a[1].cor + a[1].letra + a[1].espaco));
    for (const [f, c] of lista) {
      console.log(`${f}  cor ${c.cor}  letra ${c.letra}  espaço ${c.espaco}`);
      if (args.has('--todos')) for (const a of c.achados) console.log(`  ${a.linha}: ${a.tipo} ${a.valor}`);
    }
    console.log(`\nTotal: cor ${res.total.cor}, letra ${res.total.letra}, espaço ${res.total.espaco}, em ${lista.length} ficheiros.`);
    if (exc.length) {
      console.log(`\n${exc.length} excesso(s) em relação a scripts/ui-auditoria-permitidos.json:`);
      for (const e of exc.slice(0, 40)) console.log(`  ${e.ficheiro}${e.tipo ? `: ${e.tipo} ${e.tem} (permitido ${e.permitido})` : ''}`);
    }
  }
  process.exit(exc.length ? 1 : 0);
}
