/// <reference types="jest" />
/**
 * Caminho rápido do agente: leitura de valores (slots.ts), normalização e catálogo de intenções (intencao.ts),
 * perguntas por valores em falta, ferramenta de métricas (dadosTools.ts), leituras em paralelo, plano do modelo
 * e tempo do modelo em memória.
 */
import fs from 'fs';
import '@nothing/app-tarefas/metrics';
import { Platform } from 'react-native';
import path from 'path';
import { registerApiTools } from '@nothing/services/agente/apiTools';
import { agregar, fraseMetricas, intervalo, metricasPara, registerDataTools } from '@nothing/services/agente/dadosTools';
import { completar, encaminhar, normalizar, pronta, candidatos } from '@nothing/services/agente/intencao';
import { diaDe, duracaoDe, duracaoTexto, enumDe, horaDe, limpar, numeroDe, periodoDe } from '@nothing/services/agente/slots';
import { finalFromResult, parsePlan, planFast, refinePart, runAgent, runSteps } from '@nothing/services/agente/runtime';
import { listTools, registerTool, runTool, unregisterTool, type Tool } from '@nothing/services/agente/tools';
import { registerMetric, type Metric } from '@nothing/services/dados/metrics';
import { IDLE_CHARGING_MS, IDLE_MS, fastModel, idleDelay, slowForAgent } from '@nothing/core/llm';
import { rotaRapida, routeFor, wantsTool } from '../launcher/apps/assistant/agentRoute';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('@neon/realtime/client', () => ({ createRealtimeClient: jest.fn(() => ({ close: jest.fn() })) }));

const ROOT = path.resolve(__dirname, '..');
for (const a of fs.readdirSync(path.join(ROOT, 'apps')).filter((x) => fs.existsSync(path.join(ROOT, 'apps', x, 'package.json')))) require(`@nothing/app-${a}`);
registerApiTools();
registerDataTools();

const rota = (q: string) => { const r = encaminhar(q, listTools()); return r ? { tool: r.tool.name, args: r.args, falta: r.falta ?? null } : null; };

describe('leitura de valores', () => {
  test('horas em português', () => {
    expect(['às 7', '7 e meia', '19:15', 'às 7 da tarde', '7h30', 'meio-dia', 'meia-noite', 'das 6', 'às oito e meia da noite', 'às 25'].map(horaDe))
      .toEqual(['07:00', '07:30', '19:15', '19:00', '07:30', '12:00', '00:00', '06:00', '20:30', null]);
  });
  test('durações, números, períodos, dias e listas', () => {
    expect(['10 minutos', '1h30', 'meia hora', '90 segundos', 'uma hora e meia', '2 horas e 15 minutos', 'nada'].map(duracaoDe)).toEqual([600, 5400, 1800, 90, 5400, 8100, null]);
    expect([600, 3600, 5400, 45].map(duracaoTexto)).toEqual(['10 minutos', '1 hora', '1h30', '45 segundos']);
    expect(['5 mil', '2,5', '1.500', 'dez', 'dois mil', 'nada'].map(numeroDe)).toEqual([5000, 2.5, 1500, 10, 2000, null]);
    expect(['hoje', 'ontem', 'esta semana', 'este mês', 'nos últimos 7 dias', 'sempre'].map(periodoDe)).toEqual(['hoje', 'ontem', 'semana', 'mes', '7dias', null]);
    expect(['amanhã', 'esta semana', 'hoje', 'logo'].map(diaDe)).toEqual(['amanha', 'semana', 'hoje', null]);
    expect(enumDe('notícias de desporto', ['angola', 'desporto'])).toBe('desporto');
    expect(limpar('o aeroporto, por favor')).toBe('aeroporto');
  });
  test('normalização tira cortesias sem perder acentos', () => {
    expect(normalizar('Podes pôr um alarme às 7, por favor?')).toEqual({ orig: 'pôr um alarme às 7', f: 'por um alarme as 7' });
    expect(normalizar('FDAIE, põe-me música de Bonga').orig).toBe('põe música de Bonga');
  });
});

describe('catálogo de intenções', () => {
  test.each([
    ['põe um alarme às 7', 'relogio.alarme.criar', { hora: '07:00' }],
    ['acorda-me às 6 e meia da manhã', 'relogio.alarme.criar', { hora: '06:30' }],
    ['alarme para as 7 nos dias úteis', 'relogio.alarme.criar', { hora: '07:00', dias: 'dias úteis' }],
    ['apaga o alarme das 6', 'relogio.alarme.remover', { hora: '06:00' }],
    ['temporizador de 10 minutos', 'relogio.temporizador.iniciar', { duracao: '10 minutos' }],
    ['quanto treinei esta semana', 'dados.metrica.ler', { metrica: 'treinei', periodo: 'semana' }],
    ['resume as notícias', 'noticias.principais.listar', {}],
    ['notícias de desporto', 'noticias.principais.listar', { seccao: 'desporto' }],
    ['manda mensagem à Ana a dizer que chego às 8', 'conversas.mensagem.enviar', { conversa: 'Ana', texto: 'chego às 8' }],
    ['diz ao Pedro que já saí', 'conversas.mensagem.enviar', { conversa: 'Pedro', texto: 'já saí' }],
    ['toca música de Bonga', 'musica.faixa.tocar', { pesquisa: 'Bonga' }],
    ['o que é a fotossíntese', 'estudo.termo.explicar', { termo: 'fotossíntese' }],
    ['como chego ao aeroporto', 'mapas.rota.calcular', { destino: 'aeroporto' }],
    ['farmácias perto de mim', 'mapas.local.procurar', { pesquisa: 'farmácias' }],
    ['gastei 5 mil em almoço', 'carteira.despesa.registar', { valor: 5000, nota: 'almoço' }],
    ['bebi 500 ml de água', 'saude.agua.adicionar', { ml: 500 }],
    ['nova tarefa ligar ao banco amanhã às 9', 'tarefas.tarefa.criar', { titulo: 'ligar ao banco amanhã às 9' }],
    ['agenda de amanhã', 'agenda.eventos.listar', { periodo: 'amanha' }],
    ['lê joão 3:16', 'biblia.passagem.ler', { referencia: 'joão 3:16' }],
    ['volume 30', 'telefone.volume', { value: 30 }],
    ['abre o site angop.ao', 'navegador.pagina.abrir', { endereco: 'angop.ao' }],
    ['pesquisa na web por preço do pão', 'navegador.pagina.abrir', { endereco: 'preço do pão' }],
    ['procura o filme Kiriku', 'streaming.titulo.procurar', { pesquisa: 'Kiriku' }],
    ['procura o livro de Pepetela', 'leitura.livro.procurar', { pesquisa: 'Pepetela' }],
    ['os meus pdf', 'pdf.documento.listar', {}],
    ['a minha intenção para hoje é ligar à mãe', 'motivacao.intencao.definir', { texto: 'ligar à mãe' }],
    ['frase do dia', 'motivacao.frase.ver', {}],
    ['quantas tarefas fiz esta semana', 'dados.metrica.ler', { metrica: 'tarefas fiz', periodo: 'semana' }],
  ])('%s', (q, tool, args) => {
    expect(rota(q)).toEqual({ tool, args, falta: null });
  });
  test('conversa e frases vagas ficam sem rota', () => {
    for (const q of ['olá', 'obrigado', 'escreve um poema sobre o mar', 'como estás?']) expect([q, rota(q)]).toEqual([q, null]);
  });
  test('valor em falta: pergunta, e a resposta seguinte completa o passo', () => {
    const r = encaminhar('manda mensagem à Ana', listTools())!;
    expect(r.falta).toEqual(['texto']);
    expect(r.pergunta).toBe('O que quer dizer a Ana?');
    expect(pronta(r)).toBe(false);
    const c = completar(r, 'chego às 8', listTools())!;
    expect(pronta(c)).toBe(true);
    expect(c.args).toEqual({ conversa: 'Ana', texto: 'chego às 8' });
    expect(completar(r, 'cancela', listTools())).toBeNull();
    // Outro pedido claro faz cair a pergunta.
    expect(completar(r, 'põe um alarme às 7', listTools())).toBeNull();
    const h = encaminhar('põe um alarme', listTools())!;
    expect(h.falta).toEqual(['hora']);
    expect(completar(h, 'às 6 e meia', listTools())!.args).toMatchObject({ hora: '06:30' });
  });
  test('lista sem verbos divide-se só quando cada parte tem rota', () => {
    const tools = listTools();
    expect(refinePart('prepara a manhã: agenda de hoje, tarefas de hoje e as notícias', tools)).toEqual(['agenda de hoje', 'tarefas de hoje', 'as notícias']);
    expect(refinePart('pão e manteiga', tools)).toEqual(['pão e manteiga']);
    expect(planFast('volume 30 e depois diz-me a bateria', tools).steps.map((s) => s.tool.name)).toEqual(['telefone.volume', 'telefone.battery']);
  });
  test('candidatos para o modelo começam pela rota encontrada', () => {
    expect(candidatos('quero ouvir rádio', listTools(), 5)[0].name).toBe('radio.estacao.tocar');
    expect(candidatos('quero ouvir rádio', listTools(), 5)).toHaveLength(5);
  });
});

describe('caminho no chat', () => {
  test('rota rápida: corre, pergunta ou deixa o caminho de sempre', () => {
    const tools = listTools();
    expect(rotaRapida('põe um alarme às 7', { tools })).toEqual({ kind: 'correr' });
    expect(rotaRapida('manda mensagem à Ana', { tools })?.kind).toBe('perguntar');
    expect(rotaRapida('volume 30', { tools })).toBeNull();
    expect(rotaRapida('bom dia', { tools, routines: ['bom dia'] })).toBeNull();
    expect(rotaRapida('lembra-te que gosto de kizomba', { tools })).toBeNull();
  });
  test('pedido livre de uma parte vai ao agente só se uma ferramenta servir', () => {
    const tools = listTools();
    expect(routeFor('apetece-me ouvir qualquer coisa calma', { tools, modelReady: true })).toBe('agent');
    expect(routeFor('apetece-me ouvir qualquer coisa calma', { tools, modelReady: false })).toBe('local');
    expect(routeFor('escreve um poema sobre o mar', { tools, modelReady: true })).toBe('local');
    expect(routeFor('volume 30', { tools, modelReady: true })).toBe('local');
    expect(wantsTool('olá, tudo bem?', tools)).toBe(false);
  });
});

describe('métricas de todas as apps', () => {
  const pts = [{ t: Date.now() - 3600_000, v: 2 }, { t: Date.now() - 1800_000, v: 3 }];
  const m: Metric = { id: 'teste.copos', label: 'Copos de teste', unit: 'copos', app: 'teste', daily: 'sum', read: async () => pts };
  beforeAll(() => registerMetric(m));
  test('escolha da métrica e agregação', () => {
    expect(metricasPara('quantos copos de teste').map((x) => x.id)).toEqual(['teste.copos']);
    expect(metricasPara('quanto treinei').map((x) => x.id)).toEqual(expect.arrayContaining(['treino.sessoes']));
    expect(agregar({ daily: 'sum' }, pts)).toBe(5);
    expect(agregar({ daily: 'last' }, pts)).toBe(3);
    expect(agregar({ daily: 'mean' }, pts)).toBe(2.5);
    expect(agregar({ daily: 'sum' }, [])).toBe(0);
    expect(agregar({ daily: 'mean' }, [])).toBeNull();
    const wed = new Date(2026, 11, 30, 15).getTime();
    const s = intervalo('semana', wed);
    expect(new Date(s.de).getDay()).toBe(1);
    expect(s.dias).toBe(3);
    expect(fraseMetricas('hoje', [{ label: 'Água', unit: 'ml', valor: 1500, media: false }])).toBe('Hoje, Água: 1500 ml.');
  });
  test('a ferramenta responde com os números', async () => {
    const r = await runTool('dados.metrica.ler', { metrica: 'copos de teste', periodo: 'hoje' });
    expect(r.ok).toBe(true);
    expect(r.text).toBe('Hoje, Copos de teste: 5 copos.');
    expect((await runTool('dados.metrica.ler', { metrica: 'unicórnios' })).ok).toBe(false);
  });
});

describe('motor: paralelo, plano e fim sem modelo', () => {
  const order: string[] = [];
  const slow = (name: string, ms: number): Tool => ({ name, app: 'teste', description: `Ler o relatório ${name === 't.a' ? 'alfa' : 'beta'}`, risk: 'read', params: {}, run: () => new Promise((r) => { order.push(`in:${name}`); setTimeout(() => { order.push(`out:${name}`); r({ ok: true, text: `${name} lido.` }); }, ms); }) });
  const A = slow('t.a', 60), B = slow('t.b', 10);
  beforeAll(() => { registerTool(A); registerTool(B); });
  afterAll(() => { unregisterTool('t.a'); unregisterTool('t.b'); });
  test('leituras seguidas correm ao mesmo tempo e ficam pela ordem', async () => {
    order.length = 0;
    const t = await runSteps('ler', [{ tool: A, args: {} }, { tool: B, args: {} }], { confirm: async () => true, shouldStop: () => false });
    expect(order.slice(0, 2)).toEqual(['in:t.a', 'in:t.b']);
    expect(t.steps.map((s) => [s.tool, s.status])).toEqual([['t.a', 'ok'], ['t.b', 'ok']]);
    expect(t.final).toBe('t.a lido. t.b lido.');
  });
  test('plano do modelo: só ferramentas oferecidas e argumentos válidos', () => {
    expect(parsePlan({ passos: [{ tool: 't.a', args: {} }, { tool: 'inventada', args: {} }, { tool: 't.b' }] }, [A, B]).map((x) => x.tool.name)).toEqual(['t.a', 't.b']);
    expect(parsePlan('texto {"passos":[{"tool":"t.b"}]}', [A, B]).map((x) => x.tool.name)).toEqual(['t.b']);
    expect(parsePlan('nada', [A, B])).toEqual([]);
  });
  test('pedido de uma parte termina com o resultado; resumo longo fica em três frases', () => {
    expect(finalFromResult('quanto é', { ok: true, text: 'Curto.' })).toBe('Curto.');
    const long = Array.from({ length: 12 }, (_, i) => `Frase número ${i} sobre economia de Angola e petróleo.`).join(' ');
    expect(finalFromResult('resume o artigo', { ok: true, text: long }).length).toBeLessThan(long.length);
  });
  test('objectivo em várias partes: uma só chamada ao modelo com o plano completo', async () => {
    let calls = 0;
    const t = await runAgent('lê o relatório alfa e depois lê o relatório beta com cuidado', { confirm: async () => true, shouldStop: () => false }, {
      tools: [A, B],
      model: async (_m, schema: any) => { calls++; return schema.properties.passos ? { passos: [{ tool: 't.a', args: {} }, { tool: 't.b', args: {} }] } : { tool: 'final', final: 'x' }; },
    });
    expect(calls).toBe(1);
    expect(t.modelCalls).toBe(1);
    expect(t.steps.map((s) => s.tool)).toEqual(['t.a', 't.b']);
  });
  test('valor em falta: a execução devolve a pergunta e o passo pendente', async () => {
    const t = await runAgent('manda mensagem à Ana', { confirm: async () => true, shouldStop: () => false }, {});
    expect(t.pending).toMatchObject({ tool: 'conversas.mensagem.enviar', args: { conversa: 'Ana' }, falta: ['texto'] });
    expect(t.final).toBe('O que quer dizer a Ana?');
  });
});

describe('modelo em memória e escolha por memória do telefone', () => {
  test('tempo até libertar o modelo', () => {
    expect(idleDelay(false)).toBe(IDLE_MS);
    expect(idleDelay(true)).toBe(IDLE_CHARGING_MS);
    expect(IDLE_CHARGING_MS).toBeGreaterThan(IDLE_MS);
  });
  test('modelo rápido para o agente conforme a memória', () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    const d = (gb: number, dotprod = true) => ({ native: true, arm64: true, dotprod, totalRam: gb * 1e9, availRam: gb * 0.5e9, lowMemory: false, lowRamDevice: false, bigCores: 4, cores: 8, freeStorage: 1e10 } as any);
    expect(fastModel(d(8))).toBe('qwen-1.5b');
    expect(fastModel(d(3))).toBe('qwen-0.5b');
    expect(fastModel(null)).toBe('qwen-0.5b');
    expect(slowForAgent('qwen-3b')).toBe(true);
    expect(slowForAgent('qwen-1.5b')).toBe(false);
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  });
});
