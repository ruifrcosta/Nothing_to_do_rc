/// <reference types="jest" />
import {
  buildInsights, correlationInsights, goalOf, hiddenIds, insightsFor, numbersIn, rankInsights, safeRewrite, typeWeights,
  type FeedbackRow, type Insight, type SeriesInput,
} from '@nothing/services/dados/insights';
import { aggregateDaily, startOfDay, CORRELATION_CAUTION } from '@nothing/services/dados/models';
import { csvCell, fmtNumber, fmtValue, fmtWhen } from '@nothing/services/dados/format';
import { toCsv } from '@nothing/services/dados/exportar';
import { zeroDays } from '@nothing/services/dados/fontes';
import type { Metric } from '@nothing/services/dados/metrics';

const D0 = new Date(2026, 11, 1, 12).getTime();
const day = (i: number, h = 12) => { const d = new Date(D0); d.setDate(d.getDate() + i); d.setHours(h, 0, 0, 0); return d.getTime(); };
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

const meta = (id: string, label: string, unit: string, o: Partial<Metric> = {}): SeriesInput['metric'] => ({ id, label, unit, daily: 'sum', app: 'saude', ...o });
function input(id: string, label: string, unit: string, vals: number[], o: Partial<Metric> = {}, goal?: number): SeriesInput {
  const raw = vals.map((v, i) => ({ t: day(i), v }));
  return { metric: meta(id, label, unit, o), raw, daily: aggregateDaily(raw, o.daily ?? 'sum'), goal };
}
const NOW = day(29, 20);

describe('formatação em português', () => {
  it('vírgula decimal, espaço nos milhares, sem ",0"', () => {
    expect(fmtNumber(7.5)).toBe('7,5');
    expect(fmtNumber(12500)).toBe('12 500');
    expect(fmtNumber(8500)).toBe('8500');
    expect(fmtNumber(10)).toBe('10');
    expect(fmtNumber(-0.001)).toBe('0');
    expect(fmtValue(3.25, '1-5')).toBe('3,25 em 5');
    expect(fmtValue(45, 'min')).toBe('45 min');
  });
  it('hoje, ontem e datas', () => {
    expect(fmtWhen(day(29, 8), NOW)).toBe('hoje');
    expect(fmtWhen(day(28, 8), NOW)).toBe('ontem');
    expect(fmtWhen(day(10), NOW)).toBe('a 11 de dezembro');
  });
  it('CSV com aspas quando é preciso', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('diz "olá"')).toBe('"diz ""olá"""');
    expect(csvCell(1.5)).toBe('1.5');
    expect(csvCell(null)).toBe('');
    const csv = toCsv([{ metric: { id: 'x', label: 'Água, total', unit: 'ml', app: 'saude' }, daily: [{ t: startOfDay(day(0)), v: 1500, n: 3 }] }]);
    expect(csv.split('\n')).toEqual(['metrica,nome,unidade,app,dia,valor,pontos', 'x,"Água, total",ml,saude,2026-12-01,1500,3']);
  });
  it('dias sem falhas contam como zero', () => {
    const z = zeroDays(day(0, 3), day(4, 23));
    expect(z).toHaveLength(5);
    expect(z.every((p) => p.v === 0)).toBe(true);
  });
});

describe('leituras de uma métrica', () => {
  it('poucos dados: nenhuma leitura inventada', () => {
    expect(insightsFor(input('a', 'Água', 'ml', [1000, 1200, 900]), day(2, 20))).toEqual([]);
  });
  it('tendência a subir com tom bom quando mais é melhor', () => {
    const r = rng(3);
    const s = input('passos', 'Passos', 'passos', Array.from({ length: 30 }, (_, i) => 4000 + 150 * i + (r() - 0.5) * 300), { higherIsBetter: true });
    const list = insightsFor(s, NOW);
    const t = list.find((i) => i.type === 'tendencia')!;
    expect(t).toBeDefined();
    expect(t.text).toMatch(/^Passos: a subir cerca de [\d ,]+ passos por semana/);
    expect(t.tone).toBe('bom');
    expect(t.confidence).toBeGreaterThan(0.5);
    expect(list.find((i) => i.type === 'previsao')).toBeDefined();
  });
  it('dia de hoje fora do habitual', () => {
    const r = rng(5);
    const vals = Array.from({ length: 30 }, () => 2000 + (r() - 0.5) * 200);
    vals[29] = 6000;
    const list = insightsFor(input('agua', 'Água', 'ml', vals, { higherIsBetter: true }), NOW);
    const a = list.find((i) => i.type === 'anomalia')!;
    expect(a.text).toMatch(/^Hoje, valor muito acima do habitual em água: 6000 ml/);
    expect(a.tone).toBe('bom');
  });
  it('mudança de nível recente', () => {
    const r = rng(9);
    const vals = Array.from({ length: 30 }, (_, i) => (i < 20 ? 7 : 5) + (r() - 0.5) * 0.4);
    const list = insightsFor(input('sono', 'Sono', 'h', vals, { daily: 'last', higherIsBetter: true }), NOW);
    const m = list.find((i) => i.type === 'mudanca')!;
    expect(m).toBeDefined();
    expect(m.tone).toBe('mau');
    expect(m.text).toMatch(/^Sono: mudou de nível a 21 de dezembro/);
  });
  it('objectivo de hoje com probabilidade', () => {
    const vals = Array.from({ length: 29 }, (_, i) => (i % 3 === 0 ? 1000 : 2500));
    const list = insightsFor(input('agua', 'Água', 'ml', vals, { higherIsBetter: true, daily: 'mean' }, 2000), NOW);
    const g = list.find((i) => i.type === 'objectivo')!;
    expect(g.text).toMatch(/^Probabilidade de \d+% de atingir 2000 ml hoje/);
  });
});

describe('relações entre métricas', () => {
  const r = rng(13);
  const base = Array.from({ length: 40 }, () => r());
  const a = input('treino', 'Treino', 'min', base.map((v) => 20 + v * 40));
  const b = input('humor', 'Humor', '1-5', base.map((v) => 2 + v * 2.5 + (r() - 0.5) * 0.2), { daily: 'mean' });
  const c = input('ruido', 'Ruído', 'x', Array.from({ length: 40 }, () => r() * 10));
  it('encontra a relação forte, avisa que não é causa e ignora o ruído', () => {
    const list = correlationInsights([a, b, c], day(39, 20));
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('correlacao:humor|treino');
    expect(list[0].text).toContain(CORRELATION_CAUTION);
    expect(list[0].text).toMatch(/os valores de humor tendem a ser mais altos/);
  });
  it('sem dias suficientes não há relações', () => {
    expect(correlationInsights([input('a', 'A', 'x', [1, 2, 3]), input('b', 'B', 'x', [1, 2, 3])], day(3))).toEqual([]);
  });
});

describe('aprender com o que a pessoa abre e dispensa', () => {
  const rows = (type: string, action: FeedbackRow['action'], n: number, at = NOW): FeedbackRow[] => Array.from({ length: n }, (_, i) => ({ at: at - i * 1000, insight: `${type}:${i}`, type, action }));
  it('pesos sobem com aberturas, descem com dispensas, com limites', () => {
    const w = typeWeights([...rows('previsao', 'aberto', 3), ...rows('semana', 'dispensado', 5)], NOW);
    expect(w.previsao).toBe(2);
    expect(w.semana).toBe(0.3);
    expect(w.tendencia).toBe(1);
  });
  it('o peso esquece com o tempo (metade a cada 30 dias)', () => {
    const old = typeWeights(rows('anomalia', 'dispensado', 1, NOW - 30 * 86400000), NOW);
    expect(old.anomalia).toBeCloseTo(1 / 1.5, 3);
  });
  it('dispensadas ficam escondidas 7 dias', () => {
    const fb: FeedbackRow[] = [{ at: NOW - 86400000, insight: 'x', type: 'tendencia', action: 'dispensado' }, { at: NOW - 8 * 86400000, insight: 'y', type: 'tendencia', action: 'dispensado' }];
    expect([...hiddenIds(fb, NOW)]).toEqual(['x']);
  });
  const mk = (id: string, type: Insight['type'], metric: string, magnitude: number, confidence = 1): Insight => ({ id, type, metricIds: [metric], title: id, text: id, magnitude, confidence, score: 0, tone: 'neutro', at: NOW });
  it('ordena por tamanho, confiança e peso; tira repetidas e limita por métrica', () => {
    const list = [mk('a', 'tendencia', 'm1', 0.9), mk('b', 'previsao', 'm1', 0.8), mk('c', 'semana', 'm1', 0.7), mk('d', 'anomalia', 'm2', 0.5), mk('a', 'tendencia', 'm1', 0.9)];
    const out = rankInsights(list, {}, new Set());
    expect(out.map((i) => i.id)).toEqual(['a', 'b', 'd']);
    const reweighted = rankInsights(list, { anomalia: 2 }, new Set(['a']));
    expect(reweighted.map((i) => i.id)).toEqual(['d', 'b', 'c']);
  });
  it('buildInsights junta tudo sem lançar erro com séries vazias', () => {
    expect(buildInsights([{ metric: meta('v', 'Vazia', 'x'), raw: [], daily: [] }], [], NOW)).toEqual([]);
  });
});

describe('reescrita pelo modelo local', () => {
  const orig = 'Previsão para os próximos 7 dias: passos perto de 8 500 passos por dia, provavelmente entre 6 000 e 11 000 passos.';
  it('aceita a frase com os mesmos números', () => {
    expect(safeRewrite(orig, 'Nos próximos 7 dias deve dar perto de 8500 passos por dia, entre 6000 e 11 000.')).toMatch(/^Nos próximos 7 dias/);
  });
  it('recusa números novos, travessões, frases vazias ou longas demais', () => {
    expect(safeRewrite(orig, 'Nos próximos 7 dias deve dar 9000 passos por dia, entre 6000 e 11 000.')).toBeNull();
    expect(safeRewrite(orig, 'Nos próximos 7 dias \u2014 perto de 8500 passos por dia.')).toBeNull();
    expect(safeRewrite(orig, '')).toBeNull();
    expect(safeRewrite(orig, 'x'.repeat(400))).toBeNull();
  });
  it('repõe o aviso de que correlação não é causa se o modelo o tirar', () => {
    const o = `Nos dias com mais treino, humor tende a ser mais alto (relação forte, 40 dias, Spearman 0,9). ${CORRELATION_CAUTION}`;
    const r = safeRewrite(o, 'Quando treina mais, o humor costuma estar mais alto, em 40 dias, Spearman 0,9.')!;
    expect(r).toContain(CORRELATION_CAUTION);
  });
  it('números normalizados', () => {
    expect(numbersIn('8 500 e 7,5 e 12')).toEqual(['8500', '7,5', '12']);
  });
});

describe('objectivos', () => {
  const m = { id: 'x', label: 'X', unit: 'u', app: 'a', daily: 'sum', read: async () => [] } as Metric;
  it('o da pessoa ganha ao da app; sem nenhum, null', () => {
    expect(goalOf(m, {})).toBeNull();
    expect(goalOf({ ...m, goal: 10 } as Metric, {})).toBe(10);
    expect(goalOf({ ...m, goal: () => 12 } as Metric, {})).toBe(12);
    expect(goalOf({ ...m, goal: 10 } as Metric, { x: 20 })).toBe(20);
  });
});
