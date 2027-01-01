/// <reference types="jest" />
/**
 * Ferramentas do FDAIE dentro das apps NOTHING (apps/<nome>/tools.ts, importado uma vez pelo index de cada app).
 * Verifica o registo (nomes únicos, app válida, descrições em português, parâmetros válidos, risco honesto),
 * que nenhuma ferramenta lança erro, que as de leitura não mudam dados e que as de escrita se desfazem.
 */
import fs from 'fs';
import path from 'path';
import { getModule } from '@nothing/core/registry';
import { listTools, getTool, grantConfirmation, runTool, type Tool, type ToolResult } from '@nothing/services/agente/tools';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getNotes } from '@nothing/services/productivity/notesStore';
import { getTasks } from '@nothing/app-tarefas/store';
import { getFasting, setFlags, cancelFast } from '@nothing/app-saude/fasting/store';
import { NO_FLAGS } from '@nothing/app-saude/fasting/logic';
import { KEYS, read } from '@nothing/app-saude/wellbeing/store';
import { getWallet } from '@nothing/app-carteira/store';
import { setPlayerForTests as setMusicPlayer } from '@nothing/app-musica/tools';
import { setPlayerForTests as setRadioPlayer } from '@nothing/app-radio/tools';

// Módulos nativos que os ecrãs das apps importam e que não existem fora do Android.
jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('@neon/realtime/client', () => ({ createRealtimeClient: jest.fn(() => ({ close: jest.fn() })) }));

const ROOT = path.resolve(__dirname, '..');
const APPS = fs.readdirSync(path.join(ROOT, 'apps')).filter((a) => fs.existsSync(path.join(ROOT, 'apps', a, 'package.json'))).sort();
const modulesOf = (app: string): string[] => JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', app, 'package.json'), 'utf8')).nothing?.modulos ?? [];
/** Prefixo dos nomes das ferramentas de cada app (o nome da app em português). */
const PREFIX: Record<string, string> = { chat: 'conversas' };
const prefixOf = (app: string) => PREFIX[app] ?? app;

// As apps registam os módulos e as ferramentas ao serem importadas, uma única vez.
for (const a of APPS) require(`@nothing/app-${a}`);

// Sem rede nos testes: qualquer pedido falha logo, e as ferramentas têm de responder com ok: false.
const realFetch = global.fetch;
beforeAll(() => { global.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); }) as any; });
afterAll(() => { global.fetch = realFetch; });

const tools = () => listTools().filter((t) => APPS.some((a) => t.name.startsWith(`${prefixOf(a)}.`)));
const toolsOfApp = (app: string) => tools().filter((t) => t.name.startsWith(`${prefixOf(app)}.`));
// Com o bilhete de confirmação: estes testes vêem o que a própria ferramenta faz depois de a pessoa dizer que sim.
const run = (name: string, args: Record<string, unknown> = {}) => runTool(name, args, { origin: 'agent', confirmation: grantConfirmation(name, args) });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** Texto em português de Portugal e Angola, sem travessões, ponto médio nem aspas angulares, nem palavras inglesas comuns. */
const BAD_CHARS = /[\u2013\u2014\u00b7\u00ab\u00bb]/;
const ENGLISH = /\b(the|and|with|for|returns?|list|get|set|search|open|play|pause|next|send|create|read|update|user|today|week)\b/i;
const NEW_ORTHOGRAPHY = /\b(ação|ações|direção|ótimo|atualiz\w*|atual|atuais|coleção|seleção|proteção|fatura)\b/i;

describe('registo das ferramentas das apps', () => {
  it('cada app tem tools.ts, importado uma só vez pelo seu index', () => {
    for (const a of APPS) {
      const dir = path.join(ROOT, 'apps', a);
      expect(fs.existsSync(path.join(dir, 'tools.ts'))).toBe(true);
      const index = ['index.tsx', 'index.ts'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f))!;
      const src = fs.readFileSync(index, 'utf8');
      const imports = src.match(/^import (?:\{[^}]*\} from )?'\.\/tools';$/gm) ?? [];
      expect([a, imports.length]).toEqual([a, 1]);
    }
  });

  it('cada app regista pelo menos duas ferramentas', () => {
    for (const a of APPS) expect([a, toolsOfApp(a).length >= 2]).toEqual([a, true]);
  });

  it('os nomes são únicos e seguem <app>.<objecto>.<acção>', () => {
    // O registo é um Map: um nome repetido apagaria o anterior. Os nomes escritos nos ficheiros têm de bater com o registo.
    const written = APPS.flatMap((a) => [...fs.readFileSync(path.join(ROOT, 'apps', a, 'tools.ts'), 'utf8').matchAll(/^\s+name: '([^']+)',$/gm)].map((m) => m[1]));
    expect(new Set(written).size).toBe(written.length);
    const names = tools().map((t) => t.name);
    expect(names.length).toBe(written.length);
    for (const n of written) expect(names).toContain(n);
    for (const n of names) expect(n).toMatch(/^[a-z]+\.[a-z]+\.[a-z]+$/);
  });

  it('a app de cada ferramenta é um módulo registado da própria app', () => {
    for (const a of APPS) {
      for (const t of toolsOfApp(a)) {
        expect([t.name, modulesOf(a)]).toEqual([t.name, expect.arrayContaining([t.app])]);
        expect(getModule(t.app)).toBeDefined();
      }
    }
  });

  it('descrições curtas e em português', () => {
    const check = (where: string, s: string, max: number) => {
      expect([where, typeof s === 'string' && s.trim().length > 8]).toEqual([where, true]);
      expect([where, s.length <= max]).toEqual([where, true]);
      expect([where, BAD_CHARS.test(s)]).toEqual([where, false]);
      expect([where, ENGLISH.test(s)]).toEqual([where, false]);
      expect([where, NEW_ORTHOGRAPHY.test(s)]).toEqual([where, false]);
      expect([where, /[.?)]$/.test(s.trim())]).toEqual([where, true]);
    };
    for (const t of tools()) {
      check(t.name, t.description, 160);
      for (const [k, p] of Object.entries(t.params)) check(`${t.name}.${k}`, p.description, 160);
    }
  });

  it('parâmetros válidos', () => {
    for (const t of tools()) {
      for (const [k, p] of Object.entries(t.params)) {
        expect(k).toMatch(/^[a-z][a-zA-Z]*$/);
        expect(['string', 'number', 'boolean']).toContain(p.type);
        if (p.required !== undefined) expect(typeof p.required).toBe('boolean');
        if (p.enum) {
          expect(p.type).toBe('string');
          expect(p.enum.length).toBeGreaterThan(0);
          for (const v of p.enum) expect(typeof v).toBe('string');
        }
      }
      expect(typeof t.run).toBe('function');
    }
  });

  it('risco honesto: enviar é externo, consultar é leitura, nenhuma app paga nada', () => {
    const READ_VERBS = /\.(procurar|listar|ver|ler|resumir|abrir|calcular|verificar|explicar)$/;
    for (const t of tools()) {
      expect(['read', 'write', 'external']).toContain(t.risk);
      if (/\.enviar$/.test(t.name)) expect([t.name, t.risk]).toEqual([t.name, 'external']);
      if (READ_VERBS.test(t.name)) expect([t.name, t.risk]).toEqual([t.name, 'read']);
      if (t.risk === 'external') expect([t.name, /\.enviar$/.test(t.name)]).toEqual([t.name, true]);
      expect(t.name).not.toMatch(/pagar|transferir|comprar/);
    }
    expect(getTool('conversas.mensagem.enviar')?.risk).toBe('external');
    expect(getTool('correio.mensagem.enviar')?.risk).toBe('external');
  });
});

describe('as ferramentas nunca lançam erro', () => {
  const sample = (t: Tool): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, p] of Object.entries(t.params)) {
      if (!p.required) continue;
      out[k] = p.enum ? p.enum[0] : p.type === 'number' ? 1 : p.type === 'boolean' ? false : 'teste';
    }
    return out;
  };

  it('sem argumentos obrigatórios, respondem com o parâmetro em falta', async () => {
    for (const t of tools()) {
      if (!Object.values(t.params).some((p) => p.required)) continue;
      const r = await run(t.name, {});
      expect([t.name, r.ok, /^Falta o parâmetro/.test(r.text)]).toEqual([t.name, false, true]);
    }
  });

  it('sem rede e sem módulos nativos, cada uma devolve um resultado com texto', async () => {
    for (const t of tools()) {
      let r: ToolResult | undefined;
      let threw: unknown = null;
      try { r = await t.run(sample(t)); } catch (e) { threw = e; }
      expect([t.name, threw]).toEqual([t.name, null]);
      expect([t.name, typeof r?.ok, typeof r?.text === 'string' && r.text.length > 0]).toEqual([t.name, 'boolean', true]);
      expect([t.name, BAD_CHARS.test(r!.text)]).toEqual([t.name, false]);
      if (r?.undo) await r.undo();
    }
  }, 120000);

  it('as ferramentas externas não enviam nada sem conta nem módulo nativo', async () => {
    const mail = await run('correio.mensagem.enviar', { para: 'pessoa@exemplo.ao', assunto: 'Olá', texto: 'Teste' });
    expect(mail.ok).toBe(false);
    expect(mail.text).toMatch(/Nada foi enviado|conta/);
    const chat = await run('conversas.mensagem.enviar', { conversa: 'Ana', texto: 'Olá' });
    expect(chat.ok).toBe(false);
  });
});

describe('leitura não muda dados', () => {
  it('Notas, Tarefas, Saúde e Carteira ficam iguais depois de ler', async () => {
    await run('notas.nota.criar', { titulo: 'Compras', texto: 'pão e leite' });
    await run('tarefas.tarefa.criar', { titulo: 'Ligar ao banco' });
    const reads = ['notas.nota.procurar', 'tarefas.tarefa.listar', 'saude.agua.ver', 'saude.jejum.ver', 'saude.hoje.resumir', 'saude.treino.ver', 'carteira.saldo.ver', 'carteira.despesas.resumir', 'motivacao.intencao.ver'];
    // Primeira volta: aquece as leituras iniciais (sementes e cópias locais).
    for (const n of reads) await run(n, {});
    await run('notas.nota.ler', { titulo: 'Compras' });
    await new Promise((r) => setTimeout(r, 50));

    const before = {
      notes: clone((await getNotes()).notes), tasks: clone((await getTasks()).tasks), fasting: clone(await getFasting()),
      water: clone(await read(KEYS.water, {})), wallet: clone((await getWallet()).txs),
    };
    const setItem = jest.spyOn(AsyncStorage, 'setItem');
    for (const n of reads) await run(n, {});
    await run('notas.nota.ler', { titulo: 'Compras' });
    await run('notas.nota.procurar', { pesquisa: 'leite' });
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
    expect(clone((await getNotes()).notes)).toEqual(before.notes);
    expect(clone((await getTasks()).tasks)).toEqual(before.tasks);
    expect(clone(await getFasting())).toEqual(before.fasting);
    expect(clone(await read(KEYS.water, {}))).toEqual(before.water);
    expect(clone((await getWallet()).txs)).toEqual(before.wallet);
  });

  it('notas.nota.procurar e ler encontram a nota sem distinguir acentos', async () => {
    await run('notas.nota.criar', { titulo: 'Reunião de pais', texto: 'Levar o caderno.' });
    const found = await run('notas.nota.procurar', { pesquisa: 'reuniao' });
    expect(found.ok).toBe(true);
    expect(found.text).toContain('Reunião de pais');
    const r = await run('notas.nota.ler', { titulo: 'reuniao de pais' });
    expect(r.text).toContain('Levar o caderno.');
  });

  it('musica.leitor.ver não mexe no leitor', async () => {
    const p = { track: { id: 't', title: 'Semba', subtitle: 'Artista', uri: 'x', kind: 'track' }, queue: [], index: 0, playing: true, toggle: jest.fn(), next: jest.fn(), previous: jest.fn(), play: jest.fn(), playQueue: jest.fn(), stop: jest.fn() };
    setMusicPlayer(p as any);
    const r = await run('musica.leitor.ver');
    expect(r.ok).toBe(true);
    expect(r.text).toContain('Semba');
    for (const f of [p.toggle, p.next, p.previous, p.play, p.playQueue, p.stop]) expect(f).not.toHaveBeenCalled();
    setMusicPlayer(null);
  });
});

describe('escrita com desfazer', () => {
  it('notas: criar e juntar texto desfazem-se', async () => {
    const r = await run('notas.nota.criar', { titulo: 'Lista do mercado', texto: 'tomate' });
    expect(r.ok).toBe(true);
    const id = (r.data as { id: string }).id;
    expect((await getNotes()).notes.some((n) => n.id === id)).toBe(true);

    const j = await run('notas.nota.juntar', { id, texto: 'cebola' });
    expect(j.ok).toBe(true);
    expect((await getNotes()).notes.find((n) => n.id === id)?.body).toBe('tomate\ncebola');
    await j.undo!();
    expect((await getNotes()).notes.find((n) => n.id === id)?.body).toBe('tomate');

    await r.undo!();
    expect((await getNotes()).notes.some((n) => n.id === id)).toBe(false);
  });

  it('tarefas: criar, adiar e concluir desfazem-se', async () => {
    const c = await run('tarefas.tarefa.criar', { titulo: 'Pagar a luz', data: '2026-12-30', prioridade: 'alta' });
    expect(c.ok).toBe(true);
    const id = (c.data as { tarefa: { id: string } }).tarefa.id;
    expect((await getTasks()).tasks.find((t) => t.id === id)).toMatchObject({ title: 'Pagar a luz', due: '2026-12-30', priority: 3, done: false });

    const a = await run('tarefas.tarefa.adiar', { id, dias: 2 });
    expect(a.ok).toBe(true);
    expect((await getTasks()).tasks.find((t) => t.id === id)?.due).not.toBe('2026-12-30');
    await a.undo!();
    expect((await getTasks()).tasks.find((t) => t.id === id)?.due).toBe('2026-12-30');

    const d = await run('tarefas.tarefa.concluir', { titulo: 'pagar a luz' });
    expect(d.ok).toBe(true);
    expect((await getTasks()).tasks.find((t) => t.id === id)?.done).toBe(true);
    await d.undo!();
    expect((await getTasks()).tasks.find((t) => t.id === id)?.done).toBe(false);

    await c.undo!();
    expect((await getTasks()).tasks.some((t) => t.id === id)).toBe(false);
  });

  it('saúde: água e humor desfazem-se', async () => {
    const before = clone(await read<Record<string, number[]>>(KEYS.water, {}));
    const w = await run('saude.agua.adicionar', { ml: 300 });
    expect(w.ok).toBe(true);
    expect((w.data as { ml: number }).ml).toBe(300);
    expect(clone(await read(KEYS.water, {}))).not.toEqual(before);
    await w.undo!();
    const after = clone(await read<Record<string, number[]>>(KEYS.water, {}));
    for (const k of Object.keys(after)) expect(after[k]).toEqual(before[k] ?? []);

    expect((await run('saude.agua.adicionar', { ml: 5000 })).ok).toBe(false);

    const m = await run('saude.humor.registar', { humor: 4 });
    expect(m.ok).toBe(true);
    const id = (m.data as { id: string }).id;
    expect((await read<{ id: string }[]>(KEYS.journal, [])).some((e) => e.id === id)).toBe(true);
    await m.undo!();
    expect((await read<{ id: string }[]>(KEYS.journal, [])).some((e) => e.id === id)).toBe(false);
  });

  it('jejum: nunca começa sem as perguntas de segurança nem com uma situação marcada', async () => {
    cancelFast();
    // Perguntas por responder (estado inicial): recusa e não cria jejum.
    expect((await getFasting()).checked).toBe(false);
    const r = await run('saude.jejum.comecar');
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/perguntas de segurança/);
    expect((await getFasting()).active).toBeNull();

    // Perturbação do comportamento alimentar marcada: recusa, e o resumo fica sem pontuação nem calorias.
    setFlags({ ...NO_FLAGS, eatingDisorder: true });
    expect((await run('saude.jejum.comecar')).ok).toBe(false);
    expect((await getFasting()).active).toBeNull();
    const resumo = await run('saude.hoje.resumir');
    expect((resumo.data as { pontuacao: number | null }).pontuacao).toBeNull();
    expect(resumo.text).not.toMatch(/kcal|calorias|pontuação|de 100/i);

    // Diabetes marcada: recusa.
    setFlags({ ...NO_FLAGS, diabetes: true });
    expect((await run('saude.jejum.comecar')).ok).toBe(false);
    expect((await getFasting()).active).toBeNull();

    // Sem nenhuma situação marcada: começa, e desfazer cancela.
    setFlags(NO_FLAGS);
    const started = await run('saude.jejum.comecar', { haMinutos: 30 });
    expect(started.ok).toBe(true);
    expect((await getFasting()).active).not.toBeNull();
    expect((await run('saude.jejum.comecar')).ok).toBe(false);
    await started.undo!();
    expect((await getFasting()).active).toBeNull();

    // Terminar guarda no histórico; desfazer repõe o jejum em curso.
    await run('saude.jejum.comecar', { haMinutos: 60 });
    const n = (await getFasting()).history.length;
    const end = await run('saude.jejum.terminar');
    expect(end.ok).toBe(true);
    expect((await getFasting()).history.length).toBe(n + 1);
    await end.undo!();
    expect((await getFasting()).history.length).toBe(n);
    expect((await getFasting()).active).not.toBeNull();
    cancelFast();
  });

  it('leitor: pausar e seguinte desfazem-se; sem leitor, pausar recusa', async () => {
    const p = { track: { id: 't', title: 'Kizomba', subtitle: 'Rádio', uri: 'x', kind: 'radio' }, queue: [{}, {}], index: 0, playing: true, toggle: jest.fn(), next: jest.fn(), previous: jest.fn(), play: jest.fn(), playQueue: jest.fn(), stop: jest.fn() };
    setMusicPlayer(p as any);
    const pause = await run('musica.leitor.pausar');
    expect(pause.ok).toBe(true);
    expect(p.toggle).toHaveBeenCalledTimes(1);
    await pause.undo!();
    expect(p.toggle).toHaveBeenCalledTimes(2);
    const next = await run('musica.leitor.seguinte');
    expect(next.ok).toBe(true);
    expect(p.next).toHaveBeenCalledTimes(1);
    await next.undo!();
    expect(p.previous).toHaveBeenCalledTimes(1);
    setMusicPlayer(null);
    expect((await run('musica.leitor.pausar')).ok).toBe(false);

    setRadioPlayer(p as any);
    expect((await run('radio.leitor.pausar')).ok).toBe(true);
    expect(p.toggle).toHaveBeenCalledTimes(3);
    setRadioPlayer(null);
  });
});
