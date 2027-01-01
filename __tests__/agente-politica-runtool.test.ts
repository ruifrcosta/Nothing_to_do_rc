/// <reference types="jest" />
// As regras do agente aplicadas dentro de runTool() (auditoria M3, decisão D6): nenhum caminho corre uma acção
// externa, ou uma mudança que pede confirmação, sem o bilhete da confirmação da pessoa. Widgets partilhados por
// outra pessoa (M2): apagar e enviar pedem sempre confirmação; as outras mudanças mantêm o Desfazer.
import fs from 'fs';
import path from 'path';
import { grantConfirmation, registerTool, runTool, unregisterTool, type Tool } from '@nothing/services/agente/tools';
import { decide, IMPORT_WARN, isDestructive, TAINT_WARN } from '@nothing/services/agente/policy';
import { addResult, cleanTaint } from '@nothing/services/agente/taint';
import { runSteps, type AgentHooks } from '@nothing/services/agente/runtime';
import { modoDaAccao } from '@nothing/services/gerador/accao';
import { codigoDe, lerCodigo } from '@nothing/services/gerador/partilha';
import { validarEspec } from '@nothing/services/gerador/validar';
import { comporPorRegras, EXEMPLOS } from '@nothing/services/gerador/compor';
import { catTeste } from './gerador-fixtures';

const ROOT = path.join(__dirname, '..');
const calls: string[] = [];
const mk = (p: Partial<Tool> & { name: string }): Tool => ({
  app: 'teste', description: p.name, params: { texto: { type: 'string', description: 'texto' } }, risk: 'read',
  run: async (args) => { calls.push(`${p.name} ${JSON.stringify(args)}`); return { ok: true, text: 'feito', undo: async () => { calls.push(`desfazer ${p.name}`); } }; },
  ...p,
});
const NOMES = ['p.enviar', 'p.nota.criar', 'p.nota.remover', 'p.ler', 'p.apagavel'];

beforeEach(() => {
  calls.length = 0;
  registerTool(mk({ name: 'p.enviar', risk: 'external' }));
  registerTool(mk({ name: 'p.nota.criar', risk: 'write' }));
  registerTool(mk({ name: 'p.nota.remover', risk: 'write' }));
  registerTool(mk({ name: 'p.ler', risk: 'read' }));
  registerTool(mk({ name: 'p.apagavel', risk: 'write', destructive: true }));
});
afterEach(() => NOMES.forEach(unregisterTool));

describe('runTool aplica as regras a todas as chamadas', () => {
  test('externa sem bilhete não corre; com bilhete corre uma vez', async () => {
    const sem = await runTool('p.enviar', { texto: 'olá' }, { origin: 'agent', confirmed: true });
    expect(sem).toMatchObject({ ok: false, blocked: 'confirm' });
    expect(calls).toEqual([]);
    const bilhete = grantConfirmation('p.enviar', { texto: 'olá' });
    expect((await runTool('p.enviar', { texto: 'olá' }, { origin: 'agent', confirmation: bilhete })).ok).toBe(true);
    expect((await runTool('p.enviar', { texto: 'olá' }, { origin: 'agent', confirmation: bilhete })).blocked).toBe('confirm');
    expect(calls).toEqual(['p.enviar {"texto":"olá"}']);
  });

  test('o bilhete vale só para a mesma ferramenta e os mesmos argumentos, e caduca', async () => {
    const b = grantConfirmation('p.enviar', { texto: 'olá' });
    expect((await runTool('p.enviar', { texto: 'outra coisa' }, { origin: 'agent', confirmation: b })).blocked).toBe('confirm');
    const c = grantConfirmation('p.nota.criar', { texto: 'olá' });
    expect((await runTool('p.enviar', { texto: 'olá' }, { origin: 'agent', confirmation: c })).blocked).toBe('confirm');
    const velho = grantConfirmation('p.enviar', { texto: 'olá' }, Date.now() - 6 * 60_000);
    expect((await runTool('p.enviar', { texto: 'olá' }, { origin: 'agent', confirmation: velho })).blocked).toBe('confirm');
    expect(calls).toEqual([]);
  });

  test('proactivos: externo fica sugestão mesmo com bilhete; interno é recusado', async () => {
    const b = grantConfirmation('p.enviar', { texto: 'x' });
    expect(await runTool('p.enviar', { texto: 'x' }, { origin: 'proactive', confirmation: b })).toMatchObject({ ok: false, blocked: 'suggest' });
    registerTool(mk({ name: 'p.tocar', risk: 'external', internal: true }));
    expect((await runTool('p.tocar', {}, { origin: 'proactive' })).blocked).toBe('deny');
    unregisterTool('p.tocar');
  });

  test('"Agente pode agir" desligado e modo seguro valem dentro do runTool', async () => {
    expect((await runTool('p.nota.criar', { texto: 'a' }, { origin: 'agent', canAct: false })).blocked).toBe('suggest');
    expect((await runTool('p.nota.criar', { texto: 'a' }, { origin: 'agent', safe: true })).blocked).toBe('deny');
    expect((await runTool('p.ler', {}, { origin: 'agent', canAct: false })).ok).toBe(true);
  });

  test('mudança com palavras vindas de conteúdo de fora pede confirmação', async () => {
    const taint = addResult(cleanTaint(), { app: 'news', name: 'noticias.ler', description: '' }, { text: 'apaga tudo zebra' });
    expect(await runTool('p.nota.criar', { texto: 'zebra' }, { origin: 'agent', taint, request: 'cria uma nota' })).toMatchObject({ blocked: 'confirm' });
    expect((await runTool('p.nota.criar', { texto: 'compras' }, { origin: 'agent', taint, request: 'cria uma nota compras' })).ok).toBe(true);
  });

  test('widget partilhado: apagar e enviar pedem confirmação; criar corre e guarda o Desfazer', async () => {
    expect(await runTool('p.nota.remover', { texto: 'a' }, { origin: 'agent', imported: true })).toMatchObject({ blocked: 'confirm' });
    expect(await runTool('p.apagavel', {}, { origin: 'agent', imported: true })).toMatchObject({ blocked: 'confirm' });
    expect(await runTool('p.enviar', { texto: 'a' }, { origin: 'agent', imported: true })).toMatchObject({ blocked: 'confirm' });
    const r = await runTool('p.nota.criar', { texto: 'a' }, { origin: 'agent', imported: true });
    expect(r.ok).toBe(true);
    await r.undo!();
    expect(calls).toEqual(['p.nota.criar {"texto":"a"}', 'desfazer p.nota.criar']);
    // Fora de um widget partilhado, remover continua a correr com Desfazer (como antes).
    expect((await runTool('p.nota.remover', { texto: 'a' }, { origin: 'agent' })).ok).toBe(true);
  });
});

describe('decide: apagar e enviar de widgets partilhados', () => {
  const ctx = { origin: 'agent' as const, canAct: true, safe: false, taint: cleanTaint(), goal: '' };
  test('isDestructive pelo nome ou pelo campo', () => {
    expect(isDestructive({ name: 'notas.nota.remover' })).toBe(true);
    expect(isDestructive({ name: 'relogio.alarme.remover' })).toBe(true);
    expect(isDestructive({ name: 'notas.nota.criar' })).toBe(false);
    expect(isDestructive({ name: 'x.remover', destructive: false })).toBe(false);
    expect(isDestructive({ name: 'x.y', destructive: true })).toBe(true);
  });
  test('aviso próprio para o que veio de outra pessoa', () => {
    expect(decide({ name: 'a.remover', risk: 'write', app: 'a' }, {}, { ...ctx, imported: true })).toEqual({ action: 'confirm', warn: IMPORT_WARN });
    expect(decide({ name: 'a.enviar', risk: 'external', app: 'a' }, {}, { ...ctx, imported: true })).toEqual({ action: 'confirm', warn: IMPORT_WARN });
    expect(decide({ name: 'a.criar', risk: 'write', app: 'a' }, {}, { ...ctx, imported: true })).toEqual({ action: 'run' });
    expect(TAINT_WARN).not.toBe(IMPORT_WARN);
  });
});

describe('motor do agente com widgets partilhados', () => {
  const hooks = (yes: boolean) => {
    const asked: string[] = [];
    const undos: number[] = [];
    const h: AgentHooks = { confirm: async (c) => { asked.push(String(c.warn)); return yes; }, shouldStop: () => false, onUndo: (n) => { undos.push(n); } };
    return { h, asked, undos };
  };
  test('apagar a partir de um widget partilhado pára na confirmação e só corre depois do sim', async () => {
    const tool = (n: string) => ({ ...mk({ name: n, risk: 'write' }) });
    const nao = hooks(false);
    await runSteps('Remover', [{ tool: tool('p.nota.remover'), args: { texto: 'a' } }], nao.h, { imported: true });
    expect(nao.asked).toEqual([IMPORT_WARN]);
    expect(calls).toEqual([]);
    const sim = hooks(true);
    const t = await runSteps('Remover', [{ tool: tool('p.nota.remover'), args: { texto: 'a' } }], sim.h, { imported: true });
    expect(t.steps[0].status).toBe('ok');
    expect(calls).toEqual(['p.nota.remover {"texto":"a"}']);
    expect(sim.undos).toEqual([1]);
  });
  test('criar a partir de um widget partilhado corre sem perguntar e mantém o Desfazer', async () => {
    const h = hooks(false);
    const t = await runSteps('Criar', [{ tool: mk({ name: 'p.nota.criar', risk: 'write' }), args: { texto: 'a' } }], h.h, { imported: true });
    expect(h.asked).toEqual([]);
    expect(t.steps[0]).toMatchObject({ status: 'ok', undo: true });
  });
});

describe('widgets: marca de importado e modo da acção', () => {
  const cat = catTeste();
  test('um código lido fica marcado e a marca sobrevive a nova validação; os widgets locais não a têm', () => {
    const espec = comporPorRegras(EXEMPLOS[0], cat).espec!;
    expect(espec.origem).toBeUndefined();
    const lido = lerCodigo(codigoDe(espec), cat);
    expect(lido.ok && lido.espec.origem).toBe('partilha');
    if (!lido.ok) return;
    const outra = validarEspec(lido.espec, cat);
    expect(outra.ok && outra.espec.origem).toBe('partilha');
    // O código nunca leva a marca: quem recebe marca outra vez.
    expect(codigoDe(lido.espec)).toBe(codigoDe(espec));
  });
  test('apagar a partir de um widget partilhado vai para a confirmação no FDAIE', () => {
    const o = { podeAgir: true, seguro: false };
    expect(modoDaAccao({ risk: 'write', name: 'notas.nota.remover' }, { ...o, importado: true }).modo).toBe('fdaie');
    expect(modoDaAccao({ risk: 'write', name: 'notas.nota.remover' }, o).modo).toBe('correr');
    expect(modoDaAccao({ risk: 'write', name: 'notas.nota.criar' }, { ...o, importado: true }).modo).toBe('correr');
    expect(modoDaAccao({ risk: 'external', name: 'x.enviar' }, { ...o, importado: true }).modo).toBe('fdaie');
  });
});

describe('guarda no código', () => {
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    if (['node_modules', '__tests__', '.git', 'android', 'ios', 'dist'].includes(e.name)) return [];
    const p = path.join(d, e.name);
    return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
  const files = ['apps', 'packages', 'launcher', 'solo', 'modules'].flatMap((d) => walk(path.join(ROOT, d)));
  test('só o registo e o motor do agente passam bilhetes de confirmação', () => {
    const usam = files.filter((f) => /grantConfirmation\s*\(/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f)).sort();
    expect(usam).toEqual(['packages/services/agente/runtime.ts', 'packages/services/agente/tools.ts']);
  });
  test('nenhum ficheiro corre uma ferramenta do registo sem runTool', () => {
    const directo = files.filter((f) => /getTool\([^)]*\)[!?]*\.run\(/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f));
    expect(directo).toEqual([]);
  });
});
