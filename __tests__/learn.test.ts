/// <reference types="jest" />
import {
  commandCategory, compactRows, contextSuggestions, dayWeight, daysPhrase, decay, detectRoutines, feedbackWeight, hashText, hourDistance,
  inferPreferences, keywords, minuteText, norm, predictNext, prefixBoost, prefixKeys, relevantFacts, replyOk, scoreFrequency, styleHint,
  timeWeight, transitionProbs, type Ev, type SuggestCtx,
} from '@nothing/core/learn';
import { rankGroups } from '@nothing/core/search';
import { dueRoutines, proposalText } from '../launcher/apps/assistant/agent';

const DAY = 86400000;
/** Data local: ano, mês (1 a 12), dia, hora, minuto. */
const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
// 7 de Dezembro de 2026 é segunda-feira.
const MON = (h = 12, mi = 0) => at(2026, 12, 7, h, mi);

describe('hash e texto', () => {
  test('hash estável, de 8 dígitos hexadecimais, diferente para textos diferentes', () => {
    expect(hashText('musica')).toBe(hashText('musica'));
    expect(hashText('musica')).toMatch(/^[0-9a-f]{8}$/);
    expect(hashText('musica')).not.toBe(hashText('música'));
  });
  test('norm tira acentos e espaços a mais', () => {
    expect(norm('  Música   Clássica ')).toBe('musica classica');
  });
  test('keywords ignora palavras vazias e curtas', () => {
    expect(keywords('O meu ginásio é no Kilamba')).toEqual(['ginasio', 'kilamba']);
  });
});

describe('pesos de tempo', () => {
  test('distância de horas é circular', () => {
    expect(hourDistance(23, 1)).toBe(2);
    expect(hourDistance(6, 18)).toBe(12);
  });
  test('a mesma hora pesa 1 e o peso desce com a distância', () => {
    expect(timeWeight(8, 8)).toBe(1);
    expect(timeWeight(8, 9)).toBeGreaterThan(timeWeight(8, 10));
    expect(timeWeight(0, 23)).toBeCloseTo(timeWeight(8, 9));
  });
  test('dia igual, mesmo tipo de dia e outro tipo', () => {
    expect(dayWeight(1, 1)).toBe(1);
    expect(dayWeight(1, 3)).toBe(0.6);
    expect(dayWeight(0, 6)).toBe(0.6);
    expect(dayWeight(1, 6)).toBe(0.3);
  });
  test('esquecimento: metade a cada meia-vida', () => {
    expect(decay(0)).toBe(1);
    expect(decay(14 * DAY)).toBeCloseTo(0.5);
    expect(decay(28 * DAY, 14)).toBeCloseTo(0.25);
    expect(decay(-5)).toBe(1);
  });
});

describe('previsão das próximas apps', () => {
  const now = MON(8);
  test('a app usada a esta hora ganha à usada à noite', () => {
    const events = [
      ...[1, 2, 3, 4, 5].map((d) => ({ at: now - d * DAY, target: 'music' })),
      ...[1, 2, 3, 4, 5, 6].map((d) => ({ at: now - d * DAY + 13 * 3600000, target: 'app:com.whatsapp' })),
    ];
    const s = scoreFrequency(events, [], now);
    expect(s.music).toBeGreaterThan(s['app:com.whatsapp']);
    expect(predictNext({ events, now })[0].id).toBe('music');
  });
  test('uso recente pesa mais do que uso antigo', () => {
    const events = [{ at: now - 7 * DAY, target: 'a' }, { at: now - 63 * DAY, target: 'b' }];
    const s = scoreFrequency(events, [], now);
    expect(s.a).toBeGreaterThan(s.b * 10);
  });
  test('resumos antigos contam, mas pouco', () => {
    const s = scoreFrequency([], [{ kind: 'open', target: 'x', wd: 1, hr: 8, n: 10, last: now - 100 * DAY }], now);
    expect(s.x).toBeGreaterThan(0);
    expect(s.x).toBeLessThan(10);
  });
  test('sequência: P(seguinte | anterior) com alisamento e sem a própria app', () => {
    const p = transitionProbs({ mail: { calendar: 3, notes: 1, mail: 9 } }, 'mail');
    expect(p.mail).toBeUndefined();
    expect(p.calendar).toBeGreaterThan(p.notes);
    expect(p.calendar + p.notes).toBeLessThan(1);
    expect(transitionProbs({}, 'x')).toEqual({});
    expect(transitionProbs({ a: { b: 1 } }, null)).toEqual({});
  });
  test('a sequência desempata quando a última app foi aberta agora', () => {
    const events = [{ at: now - DAY, target: 'notes' }, { at: now - DAY, target: 'calendar' }];
    const trans = { mail: { calendar: 5 } };
    const r = predictNext({ events, trans, last: 'mail', lastAt: now - 60000, now });
    expect(r[0].id).toBe('calendar');
    expect(predictNext({ events, trans, last: 'mail', lastAt: now - 60000, now, exclude: ['calendar'] })[0].id).toBe('notes');
  });
  test('devolve no máximo n e nada sem dados', () => {
    const events = 'abcdef'.split('').map((t) => ({ at: now - DAY, target: t }));
    expect(predictNext({ events, now, n: 4 })).toHaveLength(4);
    expect(predictNext({ events: [], now })).toEqual([]);
  });
});

describe('pesquisa por prefixo', () => {
  test('chaves: até 4 prefixos e o termo inteiro, sem texto à vista', () => {
    const k = prefixKeys('Música');
    expect(k).toHaveLength(5);
    k.forEach((x) => expect(x).toMatch(/^[0-9a-f]{8}$/));
    expect(prefixKeys('  ')).toEqual([]);
    expect(prefixKeys('wh')).toHaveLength(3);
  });
  test('bónus para o que foi escolhido antes com o mesmo começo', () => {
    const map: Record<string, Record<string, number>> = {};
    for (const k of prefixKeys('whatsapp')) map[k] = { 'app:com.whatsapp': 4, 'app:com.weather': 1 };
    expect(prefixBoost(map, 'wh', 'app:com.whatsapp')).toBeGreaterThan(prefixBoost(map, 'wh', 'app:com.weather'));
    expect(prefixBoost(map, 'zz', 'app:com.whatsapp')).toBe(0);
    expect(prefixBoost(map, 'wh', 'app:com.whatsapp')).toBeLessThanOrEqual(1);
  });
  test('rankGroups põe primeiro o módulo com mais bónus e deixa os erros no fim', () => {
    const groups = [
      { moduleId: 'books', title: 'Livros', results: [] },
      { moduleId: 'music', title: 'Música', results: [] },
      { moduleId: 'maps', title: 'Mapas', results: [], error: 'Fonte indisponível' },
    ];
    const r = rankGroups('ja', groups, (_q, id) => (id === 'music' ? 1 : 0));
    expect(r.map((g) => g.moduleId)).toEqual(['music', 'books', 'maps']);
  });
});

describe('rotinas aprendidas', () => {
  const now = at(2026, 12, 26, 20); // sábado
  test('abrir Música nos dias úteis por volta das 07:30', () => {
    const events: Ev[] = [];
    for (let d = 1; d <= 21; d++) {
      const t = now - d * DAY;
      const wd = new Date(t).getDay();
      if (wd === 0 || wd === 6) continue;
      const day = new Date(t);
      events.push({ at: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 7, 25 + (d % 3) * 5).getTime(), kind: 'open', target: 'music', ctx: 0 });
    }
    const r = detectRoutines(events, now);
    expect(r).toHaveLength(1);
    expect(r[0].days).toEqual([1, 2, 3, 4, 5]);
    expect(r[0].minute).toBe(450);
    expect(r[0].kind).toBe('open');
  });
  test('alarme às 22:00 aos domingos (comando que correu bem)', () => {
    const events: Ev[] = [1, 2, 3, 4].map((w) => {
      const sunday = at(2026, 12, 20 - (w - 1) * 7, 22, 0);
      return { at: sunday, kind: 'command', target: 'alarme', detail: 'alarme 7', ok: 1, ctx: 0 };
    });
    const r = detectRoutines(events, now);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'command', target: 'alarme 7', days: [0], minute: 1320 });
  });
  test('ignora conversa, comandos falhados e uso disperso', () => {
    const events: Ev[] = [
      ...[1, 2, 3, 4, 5, 6].map((d) => ({ at: now - d * DAY, kind: 'command' as const, target: 'conversa', detail: null, ok: 1, ctx: 0 })),
      ...[1, 2, 3, 4, 5, 6].map((d) => ({ at: now - d * DAY, kind: 'command' as const, target: 'alarme', detail: 'alarme 7', ok: 0, ctx: 0 })),
      ...[1, 2, 3, 4, 5, 6].map((d) => ({ at: now - d * DAY + d * 3 * 3600000, kind: 'open' as const, target: 'books', ctx: 0 })),
    ];
    expect(detectRoutines(events, now)).toEqual([]);
  });
  test('texto da proposta e frases dos dias', () => {
    expect(daysPhrase([1, 2, 3, 4, 5])).toBe('nos dias úteis');
    expect(daysPhrase([0, 6])).toBe('aos fins-de-semana');
    expect(daysPhrase([0])).toBe('aos domingos');
    expect(minuteText(450)).toBe('07:30');
    expect(proposalText({ kind: 'open', days: [1, 2, 3, 4, 5], minute: 450 }, 'Música'))
      .toBe('Reparei que abre Música nos dias úteis por volta das 07:30. Quer que eu faça isto sozinho?');
  });
  test('rotina aprendida corre só no dia certo, até 15 minutos depois e uma vez por dia', () => {
    const list = [{ name: 'musica 07:30', steps: ['abrir Música'], when: { days: [1, 2, 3, 4, 5], minute: 450 } }, { name: 'bom dia', steps: [] }];
    expect(dueRoutines(list, new Date(MON(7, 35)), {}).map((r) => r.name)).toEqual(['musica 07:30']);
    expect(dueRoutines(list, new Date(MON(7, 20)), {})).toEqual([]);
    expect(dueRoutines(list, new Date(MON(7, 50)), {})).toEqual([]);
    expect(dueRoutines(list, new Date(MON(7, 35)), { 'musica 07:30': new Date(MON()).toDateString() })).toEqual([]);
    expect(dueRoutines(list, new Date(at(2026, 12, 6, 7, 35)), {})).toEqual([]);
  });
});

describe('memória e tom', () => {
  test('factos relevantes pela pergunta, com preferências gerais', () => {
    const facts = ['O ginásio da pessoa é o Kilamba Fitness', 'A pessoa prefere respostas curtas', 'A cor preferida é azul', 'O carro é um Toyota'];
    const r = relevantFacts(facts, 'A que horas abre o ginásio?', 2);
    expect(r[0]).toBe('O ginásio da pessoa é o Kilamba Fitness');
    expect(r).toContain('A pessoa prefere respostas curtas');
    expect(relevantFacts(facts, 'olá', 6).length).toBeGreaterThan(0);
  });
  test('respostas longas marcadas como não úteis pedem respostas curtas', () => {
    expect(styleHint([{ len: 500, value: -1 }, { len: 600, value: -1 }, { len: 90, value: 1 }, { len: 80, value: 1 }])).toBe('Prefere respostas curtas');
    expect(styleHint([{ len: 500, value: 1 }, { len: 600, value: 1 }, { len: 90, value: -1 }, { len: 80, value: -1 }, { len: 60, value: -1 }])).toBe('Prefere respostas mais completas');
    expect(styleHint([{ len: 500, value: -1 }])).toBeNull();
  });
  test('peso das sugestões pelos botões útil e não útil', () => {
    const fb = [{ key: 'chip:tempo', value: 1 as const }, { key: 'chip:tempo', value: 1 as const }, { key: 'chip:agenda', value: -1 as const }];
    expect(feedbackWeight(fb, 'chip:tempo')).toBe(1.5);
    expect(feedbackWeight(fb, 'chip:agenda')).toBe(0.75);
    expect(feedbackWeight(fb, 'chip:outra')).toBe(1);
    expect(feedbackWeight(Array(20).fill({ key: 'k', value: -1 }), 'k')).toBe(0.2);
  });
  test('categorias de pedido e sucesso', () => {
    expect(commandCategory('Põe o volume a 30')).toBe('som');
    expect(commandCategory('acorda-me às 7')).toBe('alarme');
    expect(commandCategory('que tempo faz')).toBe('tempo');
    expect(commandCategory('escreve um poema')).toBe('conversa');
    expect(replyOk('Volume a 30%.')).toBe(true);
    expect(replyOk('Não consegui fazer isso no telefone.')).toBe(false);
    expect(replyOk(null)).toBe(false);
  });
  test('preferências inferidas a partir do uso', () => {
    const now = MON(20);
    const opens = Array.from({ length: 12 }, (_, i) => ({ at: now - i * DAY, target: 'music' }));
    const prefs = inferPreferences({ opens, media: Array(6).fill({ detail: 'Bonga' }), feedback: [], now, names: (id) => (id === 'music' ? 'Música' : null) });
    expect(prefs.find((p) => p.id === 'pref:apps')?.text).toBe('Usa muito Música');
    expect(prefs.find((p) => p.id === 'pref:musica')?.text).toBe('Ouve muito Bonga');
  });
});

describe('sugestões do FDAIE', () => {
  const base: SuggestCtx = { hour: 8, charging: false, headphones: null, mediaActive: false, event: null, feedback: [], habits: {} };
  test('de manhã: agenda e tempo', () => {
    const ids = contextSuggestions(base).map((s) => s.id);
    expect(ids.slice(0, 2)).toEqual(['agenda', 'tempo']);
  });
  test('com auscultadores: música primeiro', () => {
    expect(contextSuggestions({ ...base, hour: 15, headphones: true })[0].id).toBe('musica');
  });
  test('à noite: boa noite e tema escuro', () => {
    const ids = contextSuggestions({ ...base, hour: 22 }).map((s) => s.id);
    expect(ids).toContain('boanoite');
    expect(ids).toContain('temaescuro');
  });
  test('antes de um evento com local: mapa primeiro', () => {
    const r = contextSuggestions({ ...base, hour: 15, event: { title: 'Reunião', location: 'Talatona', minutes: 40 } });
    expect(r[0]).toMatchObject({ id: 'mapa', map: 'Talatona' });
    expect(contextSuggestions({ ...base, hour: 15, event: { title: 'Reunião', location: 'Talatona', minutes: 300 } })[0].id).not.toBe('mapa');
  });
  test('não útil baixa uma sugestão; sem repetidos', () => {
    const fb = Array(4).fill({ key: 'chip:agenda', value: -1 });
    const ids = contextSuggestions({ ...base, feedback: fb }).map((s) => s.id);
    expect(ids[0]).toBe('tempo');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('compactação', () => {
  test('junta eventos por tipo, alvo, dia e hora', () => {
    const rows = [
      { at: MON(8, 5), kind: 'open' as const, target: 'music' },
      { at: MON(8, 40), kind: 'open' as const, target: 'music' },
      { at: MON(9, 1), kind: 'open' as const, target: 'music' },
    ];
    const a = compactRows(rows);
    expect(a).toHaveLength(2);
    expect(a.find((x) => x.hr === 8)).toMatchObject({ n: 2, wd: 1, last: MON(8, 40) });
  });
});
