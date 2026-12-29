/// <reference types="jest" />
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

/*
 * Ciclo de auto-análise no servidor: as vistas SQL (escritas, não aplicadas), o script do relatório
 * e o workflow. Verifica que tudo é só de leitura e que o relatório sai sem base de dados (ficheiro de teste).
 */

const ROOT = path.resolve(__dirname, '..');
const SQL = fs.readFileSync(path.join(ROOT, 'db/neon/007_diag_analise.sql'), 'utf8');
const SCRIPT = path.join(ROOT, 'scripts/diagnostico.mjs');
const WF = fs.readFileSync(path.join(ROOT, '.github/workflows/diagnostico.yml'), 'utf8');
const code = SQL.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

describe('007_diag_analise.sql', () => {
  it('não altera nem apaga dados', () => {
    expect(code).not.toMatch(/\b(insert\s+into|update\s+\w|delete\s+from|truncate|drop\s+(table|schema)|alter\s+table)\b/i);
  });
  it('o papel de leitura só recebe as vistas, nunca a tabela de eventos', () => {
    expect(code).toMatch(/create role diag_leitor nologin/);
    expect(code).not.toMatch(/grant[^;]*diag\.events[^;]*to diag_leitor/i);
    expect(code).not.toMatch(/grant[^;]*diag\.(recent|summary)[^;]*to diag_leitor/i);
    expect(code).not.toMatch(/password/i);
  });
  it('as vistas não mostram identificadores de instalação nem aparelhos', () => {
    const selects = [...code.matchAll(/create or replace view (diag\.\w+) as([\s\S]*?);\n/g)];
    expect(selects.length).toBe(6);
    for (const [, , body] of selects) {
      const outer = body.split(/\bfrom diag\.events\b/)[0];
      expect(outer).not.toMatch(/(^|[\s,(])(install_id|device|android|stack)\s*(,|$|\n)/m);
    }
  });
  it('todas as vistas lidas pelo script existem no SQL', () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    const used = [...src.matchAll(/from (diag\.\w+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThanOrEqual(6);
    for (const v of used) expect(code).toContain(`create or replace view ${v} as`);
  });
});

describe('workflow Diagnóstico', () => {
  const yaml = require('js-yaml');
  const wf = yaml.load(WF);
  it('corre por dia e à mão, com permissões mínimas', () => {
    expect(Object.keys(wf.on).sort()).toEqual(['schedule', 'workflow_dispatch']);
    expect(wf.permissions).toEqual({ contents: 'read', issues: 'write' });
  });
  it('sem o segredo não consulta nada', () => {
    const steps = wf.jobs.relatorio.steps as { if?: string; run?: string }[];
    expect(wf.jobs.relatorio.env.NEON_DIAG_URL).toBe('${{ secrets.NEON_DIAG_URL }}');
    const run = steps.find((s) => s.run?.includes('scripts/diagnostico.mjs'))!;
    expect(run.if).toBe("env.NEON_DIAG_URL != ''");
  });
  it('não escreve no repositório', () => {
    expect(WF).not.toMatch(/contents:\s*write|git push|git commit/);
  });
});

describe('script do relatório', () => {
  const fixture = {
    versoes: [{ versao: '1.0.31', instalacoes: 40, falhas: 6, pct_sem_falhas: 90, anr: 1, erros_globais: 2 }, { versao: '1.0.30', instalacoes: 50, falhas: 1, pct_sem_falhas: 98, anr: 0, erros_globais: 1 }],
    regressoes: [{ modulo: 'musica', versao_nova: '1.0.31', versao_anterior: '1.0.30', falhas_nova: 5, falhas_anterior: 0, taxa_nova: 0.125, taxa_anterior: 0, regressao: true }],
    erros: [{ assinatura: 'undefined is not an object | at Player (app.js)', tipo: 'js_error', modulo: 'musica', ocorrencias: 5, instalacoes: 4, versoes: ['1.0.31'] }],
    ecras: [], lentos: [{ ecra: 'mapas:index', versao: '1.0.31', lentos: 9, mediana_ms: 2100, p90_ms: 4200 }],
    arranque: [{ versao: '1.0.31', arranques: 30, mediana_ms: 1500, p90_ms: 2500 }, { versao: '1.0.30', arranques: 30, mediana_ms: 1000, p90_ms: 1800 }],
  };
  const run = (args: string[], env: Record<string, string> = {}) => {
    const clean = { ...process.env };
    delete clean.NEON_DIAG_URL; delete clean.GITHUB_STEP_SUMMARY; delete clean.GITHUB_TOKEN;
    return execFileSync('node', [SCRIPT, ...args], { encoding: 'utf8', env: { ...clean, ...env } });
  };
  it('gera o relatório com propostas a partir de um ficheiro, sem base de dados nem GitHub', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-'));
    const f = path.join(dir, 'f.json');
    fs.writeFileSync(f, JSON.stringify(fixture));
    const out = run(['--fixture', f]);
    expect(out).toContain('# Diagnóstico diário do NOTHING');
    expect(out).toContain('Este relatório não altera código');
    expect(out).toMatch(/Versão 1\.0\.31: só 90% das instalações sem falhas/);
    expect(out).toMatch(/Regressão em musica: 5 falhas na 1\.0\.31 contra 0 na 1\.0\.30/);
    expect(out).toMatch(/musica \(5 vezes\): valor em falta/);
    expect(out).toMatch(/Ecrã mapas:index lento/);
    expect(out).toMatch(/Arranque mais lento na 1\.0\.31/);
    // As barras da assinatura não partem a tabela.
    expect(out).toContain('undefined is not an object \\| at Player (app.js)');
    expect(out).not.toMatch(/[\u2013\u2014]/);
  });
  it('sem segredo termina sem erro e explica porquê', () => {
    const out = run([]);
    expect(out).toContain('O segredo NEON_DIAG_URL não está configurado');
  });
});
