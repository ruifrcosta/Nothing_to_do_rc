#!/usr/bin/env node
// Relatório diário do diagnóstico do NOTHING.
//
// Lê as vistas de db/neon/007_diag_analise.sql com um utilizador só de leitura (segredo NEON_DIAG_URL),
// escreve um relatório em Markdown no resumo da execução do GitHub Actions e numa issue com a etiqueta
// "diagnóstico" (actualiza a issue aberta em vez de criar uma nova por dia).
// Nunca altera código: o relatório propõe correcções, e as alterações passam sempre por revisão.
//
// Uso:
//   node scripts/diagnostico.mjs                      no workflow (NEON_DIAG_URL, GITHUB_TOKEN, GITHUB_REPOSITORY)
//   node scripts/diagnostico.mjs --fixture f.json     gera o relatório a partir de um ficheiro, sem base de dados nem GitHub
//   node scripts/diagnostico.mjs --sem-issue          não mexe nas issues (só o resumo)

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const LABEL = 'diagnóstico';
const TITLE = 'Diagnóstico diário do NOTHING';
const VIEWS = {
  versoes: 'select * from diag.falhas_versao limit 10',
  ecras: 'select * from diag.falhas_ecra limit 15',
  erros: 'select assinatura, tipo, modulo, ocorrencias, instalacoes, versoes, ultimo from diag.erros_principais limit 10',
  regressoes: 'select * from diag.regressoes limit 15',
  lentos: 'select * from diag.ecras_lentos limit 10',
  arranque: 'select * from diag.arranque_versao limit 6',
};

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

// ------------------------------------------------------------------ leitura

/** Corre uma consulta só de leitura com psql e devolve as linhas em JSON. */
function query(url, sql) {
  // Transacção só de leitura, além do papel ser só de leitura.
  const wrapped = `begin read only; select coalesce(jsonb_agg(t), '[]'::jsonb) from (${sql}) t; commit;`;
  const out = execFileSync('psql', [url, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', wrapped], {
    encoding: 'utf8', timeout: 60_000, env: { ...process.env, PGCONNECT_TIMEOUT: '20' },
  });
  const a = out.indexOf('['), b = out.lastIndexOf(']');
  return a >= 0 && b > a ? JSON.parse(out.slice(a, b + 1)) : [];
}

// ------------------------------------------------------------------ relatório (puro)

const n = (v) => (v == null ? '' : typeof v === 'number' ? String(v) : String(v));
const cell = (v) => n(Array.isArray(v) ? v.join(', ') : v === true ? 'sim' : v === false ? 'não' : v).replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 160);
const num = (v) => (v == null || v === '' ? null : Number(v));

export function table(rows, cols) {
  if (!rows?.length) return '_Sem dados._\n';
  const head = `| ${cols.map((c) => c[1]).join(' | ')} |\n| ${cols.map(() => '---').join(' | ')} |\n`;
  return head + rows.map((r) => `| ${cols.map((c) => cell(r[c[0]])).join(' | ')} |`).join('\n') + '\n';
}

/** Propostas de correcção por regras simples. Cada proposta diz onde olhar; nenhuma é aplicada sozinha. */
export function proposals(d) {
  const out = [];
  const latest = d.versoes?.[0];
  if (latest && num(latest.pct_sem_falhas) != null && num(latest.pct_sem_falhas) < 99 && num(latest.instalacoes) >= 5) {
    out.push(`Versão ${latest.versao}: só ${latest.pct_sem_falhas}% das instalações sem falhas (objectivo: 99%). Rever as falhas abaixo antes da próxima publicação.`);
  }
  for (const r of d.regressoes ?? []) {
    if (r.regressao === true || r.regressao === 't') {
      out.push(`Regressão em ${r.modulo || 'sistema'}: ${r.falhas_nova} falhas na ${r.versao_nova} contra ${r.falhas_anterior} na ${r.versao_anterior}. Comparar as alterações entre as duas versões nessa app e, se for grave, voltar atrás nessa alteração por pull request.`);
    }
  }
  for (const e of (d.erros ?? []).slice(0, 5)) {
    const s = String(e.assinatura ?? '');
    const where = `${e.modulo || 'sistema'} (${Number(e.ocorrencias) === 1 ? '1 vez' : `${e.ocorrencias} vezes`})`;
    if (/undefined is not an object|cannot read propert|null is not an object|is not a function|undefined/i.test(s)) out.push(`${where}: valor em falta, "${s.slice(0, 90)}". Validar o valor antes de o usar (por exemplo ?. e um valor por omissão) na função indicada pela pilha.`);
    else if (/network request failed|timeout|abort|fetch/i.test(s)) out.push(`${where}: falha de rede, "${s.slice(0, 90)}". Confirmar que o pedido passa por packages/core/http.ts (tempo limite, nova tentativa, cache) e que o ecrã mostra o estado sem ligação.`);
    else if (/outofmemory|out of memory|oom|low_memory/i.test(s)) out.push(`${where}: falta de memória. Reduzir imagens e listas em memória e libertar o modelo local quando não está em uso.`);
    else if (e.tipo === 'anr') out.push(`${where}: a app deixou de responder. Tirar trabalho pesado da thread principal (leitura de ficheiros, JSON grande, ciclos longos).`);
    else if (e.tipo === 'native_crash') out.push(`${where}: falha nativa, "${s.slice(0, 90)}". Ver a pilha completa em diag.recent (só o dono) e rever o módulo nativo ou a biblioteca indicada.`);
  }
  for (const l of d.lentos ?? []) {
    if (num(l.p90_ms) >= 3000) out.push(`Ecrã ${l.ecra} lento na ${l.versao}: 90% das aberturas abaixo de ${l.p90_ms} ms, mediana ${l.mediana_ms} ms. Adiar o trabalho pesado para depois do primeiro fotograma e usar listas virtualizadas.`);
  }
  const [a, b] = d.arranque ?? [];
  if (a && b && num(a.mediana_ms) > 1.2 * num(b.mediana_ms)) out.push(`Arranque mais lento na ${a.versao}: mediana de ${a.mediana_ms} ms contra ${b.mediana_ms} ms na ${b.versao}. Ver o que passou a correr no arranque.`);
  return out;
}

export function report(d, now = new Date()) {
  const p = proposals(d);
  const date = now.toISOString().slice(0, 10);
  return [
    `# ${TITLE}`,
    '',
    `Gerado a ${date} a partir das vistas de diagnóstico do Neon (últimos 7 a 30 dias), com um utilizador só de leitura.`,
    'Este relatório não altera código. As propostas abaixo são pontos de partida: cada alteração passa por pull request e revisão.',
    '',
    '## Propostas',
    '',
    p.length ? p.map((x) => `- ${x}`).join('\n') : '- Nada a propor: sem regressões, erros frequentes nem ecrãs muito lentos.',
    '',
    '## Falhas por versão (30 dias)',
    '',
    table(d.versoes, [['versao', 'Versão'], ['instalacoes', 'Instalações'], ['falhas', 'Falhas'], ['pct_sem_falhas', '% sem falhas'], ['anr', 'ANR'], ['erros_globais', 'Erros globais']]),
    '## Regressões entre as duas últimas versões',
    '',
    table(d.regressoes, [['modulo', 'App'], ['versao_anterior', 'Anterior'], ['falhas_anterior', 'Falhas'], ['versao_nova', 'Nova'], ['falhas_nova', 'Falhas'], ['taxa_nova', 'Taxa nova'], ['taxa_anterior', 'Taxa anterior'], ['regressao', 'Regressão']]),
    '## Erros mais frequentes (7 dias)',
    '',
    table(d.erros, [['assinatura', 'Assinatura'], ['tipo', 'Tipo'], ['modulo', 'App'], ['ocorrencias', 'Ocorrências'], ['instalacoes', 'Instalações'], ['versoes', 'Versões']]),
    '## Falhas por app e ecrã (7 dias)',
    '',
    table(d.ecras, [['modulo', 'App'], ['ecra', 'Ecrã'], ['versao', 'Versão'], ['falhas', 'Falhas'], ['instalacoes', 'Instalações']]),
    '## Ecrãs lentos (7 dias)',
    '',
    table(d.lentos, [['ecra', 'Ecrã'], ['versao', 'Versão'], ['lentos', 'Aberturas lentas'], ['mediana_ms', 'Mediana (ms)'], ['p90_ms', 'P90 (ms)']]),
    '## Arranque por versão (30 dias)',
    '',
    table(d.arranque, [['versao', 'Versão'], ['arranques', 'Arranques'], ['mediana_ms', 'Mediana (ms)'], ['p90_ms', 'P90 (ms)']]),
  ].join('\n');
}

// ------------------------------------------------------------------ GitHub

async function gh(method, path, body) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'nothing-diagnostico' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status} a ${method} ${path}`);
  return res.status === 204 ? {} : res.json();
}

async function upsertIssue(body) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo || !process.env.GITHUB_TOKEN) { console.log('Sem GITHUB_TOKEN ou GITHUB_REPOSITORY: a issue fica por actualizar.'); return; }
  const label = encodeURIComponent(LABEL);
  if (!(await gh('GET', `/repos/${repo}/labels/${label}`))) {
    await gh('POST', `/repos/${repo}/labels`, { name: LABEL, color: 'E5322D', description: 'Relatório diário do diagnóstico (gerado pelo workflow Diagnóstico)' });
  }
  const open = (await gh('GET', `/repos/${repo}/issues?state=open&labels=${label}&per_page=10`)) ?? [];
  const mine = open.find((i) => !i.pull_request && i.title === TITLE) ?? open.find((i) => !i.pull_request);
  if (mine) {
    await gh('PATCH', `/repos/${repo}/issues/${mine.number}`, { body });
    console.log(`Issue #${mine.number} actualizada.`);
  } else {
    const created = await gh('POST', `/repos/${repo}/issues`, { title: TITLE, body, labels: [LABEL] });
    console.log(`Issue #${created?.number} criada.`);
  }
}

// ------------------------------------------------------------------ principal

function summary(text) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  else console.log(text);
}

async function main() {
  const fixture = opt('--fixture');
  let data;
  if (fixture) data = JSON.parse(readFileSync(fixture, 'utf8'));
  else {
    const url = process.env.NEON_DIAG_URL;
    if (!url) {
      summary('## Diagnóstico\n\nO segredo NEON_DIAG_URL não está configurado: o relatório não correu. Ver docs/DADOS.md, secção O que o Rui tem de fazer.');
      return;
    }
    data = {};
    for (const [k, sql] of Object.entries(VIEWS)) {
      try { data[k] = query(url, sql); } catch (e) {
        // Não repete a mensagem do psql: pode conter partes da cadeia de ligação.
        summary(`## Diagnóstico\n\nNão consegui ler a vista de ${k}. Confirme que db/neon/007_diag_analise.sql foi aplicado e que o utilizador tem o papel diag_leitor.`);
        process.exitCode = 1;
        return;
      }
    }
  }
  const md = report(data);
  const out = opt('--out');
  if (out) writeFileSync(out, md);
  summary(md);
  if (!fixture && !flag('--sem-issue')) await upsertIssue(md);
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) main().catch((e) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
