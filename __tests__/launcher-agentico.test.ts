/// <reference types="jest" />
import type { Tool } from '@nothing/services/agente/tools';
import {
  actionWeights, candidateActions, emptySignals, glyphState, litDots, minutesText, rankActions, snoozed, type HomeSignals, type NextAction, type ToolInfo,
} from '../launcher/agentico/contexto';
import { barSuggestions, barTools, intentOf, nameScore, type BarSources } from '../launcher/agentico/barra';
import { actionTitle, appActions, riskText, searchActions, toolLabel, WIDGET_APPS } from '../launcher/agentico/pesquisa';
import { CATEGORY_LABEL, categoriesIn, categoryOf, filterSections, groupSections, homeCards, type HomeCard } from '../launcher/agentico/organizar';
import { mergeActions, registerSearchActions, searchActions as coreSearchActions, type SearchAction } from '@nothing/core/search';
import { SETTINGS_GROUPS, SETTINGS_SECTIONS } from '../launcher/settingsSections';

const tool = (p: Partial<Tool> & { name: string }): Tool => ({
  app: 'teste', description: p.name, params: {}, risk: 'read', run: async () => ({ ok: true, text: 'feito' }), ...p,
});

/** Data local a uma hora certa, para as regras por hora do dia. */
const at = (h: number, m = 0) => { const d = new Date(2026, 11, 29, h, m, 0, 0); return d.getTime(); };
const info = (name: string, risk: ToolInfo['risk'] = 'read', extra: Partial<ToolInfo> = {}): ToolInfo => ({ name, app: name.split('.')[0], risk, ...extra });

const ALL_TOOLS: ToolInfo[] = [
  info('fdaie.agenda'), info('fdaie.tempo'), info('mapas.rota.calcular'), info('saude.agua.adicionar', 'write'), info('saude.jejum.ver'),
  info('saude.jejum.terminar', 'write'), info('musica.leitor.pausar', 'write'), info('musica.leitor.seguinte', 'write'), info('conversas.conversa.listar'),
  info('tarefas.tarefa.listar'), info('telefone.battery'), info('saude.hoje.resumir'), info('telefone.dnd', 'write'), info('saude.treino.ver'), info('telefone.show_alarms'),
];

const sig = (p: Partial<HomeSignals> & { now: number }): HomeSignals => ({ ...emptySignals(p.now), ...p });

describe('acções seguintes: candidatas pelo momento', () => {
  test('de manhã, resumo, tempo e agenda; à noite, Não incomodar e alarmes', () => {
    const morning = candidateActions(sig({ now: at(8) }), ALL_TOOLS).map((a) => a.id);
    expect(morning).toEqual(expect.arrayContaining(['resumo', 'tempo', 'agenda']));
    expect(morning).not.toContain('noite');
    const night = candidateActions(sig({ now: at(23) }), ALL_TOOLS).map((a) => a.id);
    expect(night).toEqual(expect.arrayContaining(['noite', 'alarmes']));
    expect(night).not.toContain('resumo');
  });

  test('jejum em curso: água com 250 ml e terminar só depois da meta', () => {
    const before = candidateActions(sig({ now: at(14), fast: { active: true, hours: 10, goalHours: 16 } }), ALL_TOOLS);
    const agua = before.find((a) => a.id === 'agua')!;
    expect(agua.tool).toBe('saude.agua.adicionar');
    expect(agua.args).toEqual({ ml: 250 });
    expect(agua.risk).toBe('write');
    expect(before.some((a) => a.id === 'jejum-fim')).toBe(false);
    const after = candidateActions(sig({ now: at(14), fast: { active: true, hours: 16.2, goalHours: 16 } }), ALL_TOOLS);
    expect(after.some((a) => a.id === 'jejum-fim')).toBe(true);
    expect(after.find((a) => a.id === 'jejum')!.label).toBe('Jejum há 16 h');
  });

  test('música, mensagens, tarefas, bateria baixa e evento com local', () => {
    const list = candidateActions(sig({
      now: at(15), music: { playing: true, title: 'x' }, unread: 3, tasksToday: 1, battery: 12, charging: false,
      event: { title: 'Treino de judo', minutes: 25, location: 'Dojo Central' },
    }), ALL_TOOLS);
    const ids = list.map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['pausa', 'seguinte', 'mensagens', 'tarefas', 'bateria', 'evento', 'rota']));
    expect(list.find((a) => a.id === 'mensagens')!.label).toBe('3 mensagens por ler');
    expect(list.find((a) => a.id === 'tarefas')!.label).toBe('1 tarefa para hoje');
    expect(list.find((a) => a.id === 'rota')!.args).toEqual({ destino: 'Dojo Central' });
    expect(list.find((a) => a.id === 'evento')!.label).toBe('Treino de judo em 25 min');
  });

  test('a carregar, a bateria baixa não aparece; eventos longe também não', () => {
    const ids = candidateActions(sig({ now: at(15), battery: 10, charging: true, event: { title: 'X', minutes: 300, location: null } }), ALL_TOOLS).map((a) => a.id);
    expect(ids).not.toContain('bateria');
    expect(ids).not.toContain('evento');
  });

  test('nunca ferramentas internas, externas ou que não existem', () => {
    const tools = [info('fdaie.tempo', 'read', { internal: true }), info('conversas.conversa.listar', 'external')];
    const list = candidateActions(sig({ now: at(8), unread: 2 }), tools);
    expect(list).toHaveLength(0);
  });

  test('leituras dos dados e apps previstas abrem ecrãs; filtradas pelos módulos que existem', () => {
    const s = sig({ now: at(13), insight: { id: 'i1', text: 'Dormiu mais esta semana do que na anterior', open: { module: 'dados', screen: 'metrica', params: { id: 'sono' } } }, nextApps: [{ id: 'news', label: 'Notícias' }, { id: 'nada', label: 'Nada' }] });
    const list = candidateActions(s, [], ['dados', 'news']);
    expect(list.map((a) => a.id)).toEqual(['insight:i1', 'app:news']);
    expect(list[0].label.endsWith('...')).toBe(true);
    expect(list[1].open).toEqual({ module: 'news' });
  });

  test('texto dos minutos', () => {
    expect(minutesText(0)).toBe('agora');
    expect(minutesText(45)).toBe('em 45 min');
    expect(minutesText(60)).toBe('em 1 h');
    expect(minutesText(95)).toBe('em 1 h 35 min');
  });
});

describe('acções seguintes: ordem e aprendizagem', () => {
  const a = (id: string, base: number, extra: Partial<NextAction> = {}): NextAction => ({ id, label: id, reason: '', base, score: base, tool: `t.${id}`, args: {}, ...extra });

  test('ordena pela base vezes o peso, até 5, sem repetidas nem escondidas', () => {
    const list = [a('a', 3), a('b', 2), a('c', 1), a('d', 0.5), a('e', 0.4), a('f', 0.3), a('dup', 2.5, { tool: 't.a' })];
    const r = rankActions(list, { c: 2.5 }, new Set(['b']));
    expect(r.map((x) => x.id)).toEqual(['a', 'c', 'd', 'e', 'f']);
    expect(r[1].score).toBeCloseTo(2.5);
    expect(rankActions(list, {}, new Set(), { limit: 3 })).toHaveLength(3);
  });

  test('toques sobem, dispensas descem, com esquecimento e limites', () => {
    const now = at(12);
    const w = actionWeights([
      { at: now, id: 'agua', kind: 'toque' }, { at: now, id: 'agua', kind: 'toque' },
      { at: now, id: 'tempo', kind: 'dispensa' },
      { at: now - 21 * 86400000, id: 'velha', kind: 'toque' },
      ...Array.from({ length: 30 }, () => ({ at: now, id: 'muito', kind: 'toque' as const })),
    ], now);
    expect(w.agua).toBeCloseTo(1.4);
    expect(w.tempo).toBeCloseTo(0.7);
    expect(w.velha).toBeCloseTo(1.1);
    expect(w.muito).toBe(2.5);
  });

  test('dispensadas ficam escondidas umas horas', () => {
    const now = at(12);
    const rows = [{ at: now - 3600000, id: 'x', kind: 'dispensa' as const }, { at: now - 7 * 3600000, id: 'y', kind: 'dispensa' as const }, { at: now, id: 'z', kind: 'toque' as const }];
    expect([...snoozed(rows, now)]).toEqual(['x']);
  });
});

describe('anel de pontos', () => {
  test('prioridade: agente, carga, música, jejum, repouso', () => {
    const base = { agentBusy: false, charging: false, battery: 50, musicPlaying: false, fast: null };
    expect(glyphState({ ...base, agentBusy: true, charging: true }).kind).toBe('agente');
    expect(glyphState({ ...base, charging: true, musicPlaying: true })).toEqual({ kind: 'carga', progress: 0.5, label: 'A carregar, 50%' });
    expect(glyphState({ ...base, musicPlaying: true }).kind).toBe('musica');
    expect(glyphState({ ...base, fast: { active: true, hours: 8, goalHours: 16 } })).toEqual({ kind: 'jejum', progress: 0.5, label: 'Jejum há 8 h' });
    expect(glyphState(base).kind).toBe('repouso');
  });
  test('pontos acesos', () => {
    expect(litDots(null, 12)).toBe(0);
    expect(litDots(0.5, 12)).toBe(6);
    expect(litDots(2, 12)).toBe(12);
    expect(litDots(-1, 12)).toBe(0);
  });
});

// Ferramentas de teste parecidas com as reais.
const volume = tool({ name: 'telefone.volume', app: 'assistant', description: 'Mudar o volume da música', risk: 'write', params: { value: { type: 'number', description: '0 a 100', required: true } }, match: (t) => { const m = t.match(/^volume (\d+)$/i); return m ? { value: Number(m[1]) } : null; } });
const bateria = tool({ name: 'telefone.battery', app: 'assistant', description: 'Dizer o nível da bateria', match: (t) => (/^bateria$/i.test(t.trim()) ? {} : null) });
const agua = tool({ name: 'saude.agua.adicionar', app: 'wellbeing', description: 'Regista água bebida hoje, em mililitros.', risk: 'write', params: { ml: { type: 'number', description: 'Mililitros' } }, match: (t) => (/bebi um copo/i.test(t) ? { ml: 250 } : null) });
const enviar = tool({ name: 'conversas.mensagem.enviar', app: 'chat', description: 'Envia uma mensagem numa conversa. Pede confirmação antes.', risk: 'external', params: { conversa: { type: 'string', description: 'Nome', required: true }, texto: { type: 'string', description: 'Texto', required: true } }, examples: ['envia ao Pedro que já vou'] });
const tocar = tool({ name: 'telefone.tap', app: 'assistant', description: 'Tocar num botão do ecrã', risk: 'external', internal: true, params: { query: { type: 'string', description: 'texto', required: true } }, match: (t) => (/^toca em (.+)$/i.test(t) ? { query: t.slice(8) } : null) });
const listar = tool({ name: 'conversas.conversa.listar', app: 'chat', description: 'Lista as conversas com mensagens por ler.' });
const TOOLS = [volume, bateria, agua, enviar, tocar, listar];

const sources = (p: Partial<BarSources> = {}): BarSources => ({
  tools: TOOLS,
  apps: [{ key: 'm:audio', label: 'Música' }, { key: 'm:maps', label: 'Mapas' }, { key: 'a:com.x:main', label: 'Mensagens SMS' }],
  contacts: [{ id: 'c1', name: 'Pedro Silva', unread: 2 }],
  settings: SETTINGS_SECTIONS.map((s) => ({ id: s.id, title: s.title, keywords: `${s.desc} ${s.keywords ?? ''}` })),
  modelReady: false,
  ...p,
});

describe('barra FDAIE', () => {
  test('intenção: comando, objectivo por regras, objectivo com modelo, texto', () => {
    expect(intentOf('', TOOLS, false)).toBe('vazio');
    expect(intentOf('volume 30', TOOLS, false)).toBe('comando');
    expect(intentOf('volume 30 e depois bateria', TOOLS, false)).toBe('objectivo');
    expect(intentOf('prepara o meu dia', TOOLS, false)).toBe('objectivo');
    expect(intentOf('abre o mapa e procura farmácias', TOOLS, false)).toBe('texto');
    expect(intentOf('abre o mapa e procura farmácias', TOOLS, true)).toBe('objectivo');
    expect(intentOf('quem foi Agostinho Neto', TOOLS, false)).toBe('texto');
  });

  test('ferramentas internas ficam fora da barra', () => {
    expect(barTools(TOOLS).some((t) => t.internal)).toBe(false);
    expect(intentOf('toca em Aceitar', TOOLS, false)).toBe('texto');
    expect(barSuggestions('toca em Aceitar', sources()).some((i) => i.tool === 'telefone.tap')).toBe(false);
  });

  test('frase reconhecida fica em primeiro, pronta a correr', () => {
    const r = barSuggestions('volume 30', sources());
    expect(r[0]).toMatchObject({ kind: 'fazer', tool: 'telefone.volume', args: { value: 30 }, risk: 'write', title: 'Mudar o volume da música: 30' });
    expect(r[r.length - 2].kind).toBe('perguntar');
    expect(r[r.length - 1].kind).toBe('pesquisar');
  });

  test('objectivo em vários passos mostra os passos antes de correr', () => {
    const r = barSuggestions('volume 30 e depois bateria', sources());
    expect(r[0].kind).toBe('objectivo');
    expect(r[0].title).toBe('Fazer 2 passos');
    expect(r[0].steps).toEqual(['Mudar o volume da música: 30', 'Dizer o nível da bateria']);
  });

  test('ferramenta que precisa de dados põe um exemplo na barra', () => {
    const r = barSuggestions('mensagem', sources());
    const f = r.find((i) => i.tool === 'conversas.mensagem.enviar')!;
    expect(f.kind).toBe('ferramenta');
    expect(f.example).toBe('envia ao Pedro que já vou');
  });

  test('apps, contactos e Definições pelo nome', () => {
    const music = barSuggestions('mus', sources());
    expect(music.some((i) => i.kind === 'app' && i.appKey === 'm:audio')).toBe(true);
    const pedro = barSuggestions('ped', sources());
    expect(pedro.find((i) => i.kind === 'contacto')).toMatchObject({ contactId: 'c1', subtitle: '2 por ler nas Conversas' });
    const tecl = barSuggestions('teclado', sources());
    expect(tecl.find((i) => i.kind === 'definicao')?.settingId).toBe('teclado');
  });

  test('limite respeitado e sempre perguntar e procurar no fim', () => {
    const r = barSuggestions('m', sources(), 4);
    expect(r.length).toBeLessThanOrEqual(4);
    expect(r.slice(-2).map((i) => i.kind)).toEqual(['perguntar', 'pesquisar']);
    expect(barSuggestions('   ', sources())).toEqual([]);
  });

  test('pontuação dos nomes', () => {
    expect(nameScore('Música', 'música')).toBe(34);
    expect(nameScore('Música', 'mus')).toBe(30);
    expect(nameScore('Pedro Silva', 'sil')).toBe(22);
    expect(nameScore('Mensagens', 'sag')).toBe(12);
    expect(nameScore('Mapas', 'zz')).toBe(0);
  });
});

describe('Fazer na pesquisa e acções de uma app', () => {
  test('frase reconhecida primeiro, depois as parecidas que correm sem dados, nunca internas', () => {
    const r = searchActions('volume 30', TOOLS);
    expect(r[0]).toMatchObject({ id: 'fazer:telefone.volume', title: 'Fazer: Mudar o volume da música: 30', direct: true });
    expect(searchActions('toca em Aceitar', TOOLS).some((a) => a.tool === 'telefone.tap')).toBe(false);
    expect(searchActions('mensagem conversa', TOOLS).every((a) => a.tool !== 'conversas.mensagem.enviar')).toBe(true);
    expect(searchActions('a', TOOLS)).toEqual([]);
  });

  test('acções de uma app: as que correm já primeiro, ler antes de externo, peso aprendido conta', () => {
    const chat = appActions('chat', TOOLS);
    expect(chat.map((a) => a.tool)).toEqual(['conversas.conversa.listar', 'conversas.mensagem.enviar']);
    expect(chat[1]).toMatchObject({ direct: false, example: 'envia ao Pedro que já vou' });
    expect(appActions('assistant', TOOLS).some((a) => a.tool === 'telefone.tap')).toBe(false);
    const w = appActions('assistant', TOOLS, { 'telefone.battery': 0.3 }, 4);
    expect(w[0].tool).toBe('telefone.battery');
    expect(appActions(['chat', 'wellbeing'], TOOLS, {}, 1)).toHaveLength(1);
    expect(WIDGET_APPS.music).toContain('audio');
  });

  test('nomes curtos e risco em palavras', () => {
    expect(toolLabel(agua)).toBe('Regista água bebida hoje, em mililitros');
    expect(toolLabel(enviar)).toBe('Envia uma mensagem numa conversa');
    expect(actionTitle(agua, { ml: 250 })).toBe('Regista água bebida hoje, em mililitros: 250');
    expect(actionTitle(tool({ name: 'x', description: 'Lanterna', params: { on: { type: 'boolean', description: '' } } }), { on: true })).toBe('Lanterna: ligar');
    expect(riskText('read')).toBe('Só lê');
    expect(riskText('external')).toMatch(/confirmação/);
  });
});

describe('pesquisa universal com acções (núcleo)', () => {
  const act = (id: string): SearchAction => ({ id, title: id, run: () => {} });
  test('junta pela ordem, sem repetir, até ao limite', () => {
    expect(mergeActions([[act('a'), act('b')], [act('b'), act('c')]], 3).map((a) => a.id)).toEqual(['a', 'b', 'c']);
    expect(mergeActions([[act('a'), act('b')], [act('c')]], 2).map((a) => a.id)).toEqual(['a', 'b']);
  });
  test('fornecedores registados, um que falha não estraga os outros, e retirar', () => {
    const off1 = registerSearchActions(() => { throw new Error('x'); });
    const off2 = registerSearchActions((q) => [act(`fazer:${q}`)]);
    expect(coreSearchActions('volume').map((a) => a.id)).toEqual(['fazer:volume']);
    expect(coreSearchActions('v')).toEqual([]);
    off2(); off1();
    expect(coreSearchActions('volume')).toEqual([]);
  });
});

describe('cartões, Definições e categorias', () => {
  const card = (id: string, agent: string, at: number): HomeCard => ({ id, agent, title: agent, text: id, at, suggestions: [] });
  test('cartões: recentes, o último de cada agente, sem dispensados, até ao limite', () => {
    const now = at(12);
    const r = homeCards([card('a1', 'manha', now - 3600000), card('a2', 'manha', now - 600000), card('b1', 'agua', now - 7200000), card('c1', 'ia', now - 13 * 3600000), card('d1', 'x', now - 100)], ['d1'], now);
    expect(r.map((c) => c.id)).toEqual(['a2', 'b1']);
    expect(homeCards([card('a', 'm', now)], [], now, { enabled: new Set(['outro']) })).toEqual([]);
    expect(homeCards([card('f', 'm', now + 3600000)], [], now)).toEqual([]);
  });

  test('pesquisa nas Definições pelo título, descrição e palavras-chave', () => {
    expect(filterSections(SETTINGS_SECTIONS, 'tecl')[0].id).toBe('teclado');
    expect(filterSections(SETTINGS_SECTIONS, 'publicidade').map((s) => s.id)).toEqual(['anuncios']);
    expect(filterSections(SETTINGS_SECTIONS, 'tema escuro')[0].id).toBe('personalizar');
    expect(filterSections(SETTINGS_SECTIONS, 'personalizar')[0].id).toBe('personalizar');
    expect(filterSections(SETTINGS_SECTIONS, 'zzzz')).toEqual([]);
    expect(filterSections(SETTINGS_SECTIONS, '')).toHaveLength(SETTINGS_SECTIONS.length);
  });

  test('grupos pela ordem e todas as secções num grupo', () => {
    const g = groupSections(SETTINGS_SECTIONS, SETTINGS_GROUPS);
    expect(g.map((x) => x.group)).toEqual(SETTINGS_GROUPS);
    expect(g.reduce((n, x) => n + x.items.length, 0)).toBe(SETTINGS_SECTIONS.length);
  });

  test('categorias da gaveta', () => {
    expect(categoryOf('fasting')).toBe('saude');
    expect(categoryOf('desconhecida')).toBe('ferramentas');
    expect(categoriesIn(['audio', 'fasting', 'news'])).toEqual(['saude', 'media', 'leitura']);
    expect(CATEGORY_LABEL.media).toBe('Música e vídeo');
  });
});
