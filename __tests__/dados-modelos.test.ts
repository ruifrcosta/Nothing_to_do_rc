/// <reference types="jest" />
import {
  addDays, aggregateDaily, anomalies, backtest, correlate, daysBetween, detectChange, ewma, fillDays, forecast, goalForecastToday,
  goalProbability, linearRegression, mad, median, normalCdf, pearson, predictInterval, predictLogistic, quantile, ranks, robustZ,
  spearman, startOfDay, std, summarize, t975, trainLogistic, trend, weekdaySeasonality, wilson, CORRELATION_CAUTION, type Daily,
} from '@nothing/services/dados/models';

// Dias em hora local, ao meio-dia, a partir de 1 de Dezembro de 2026 (uma terça-feira).
const D0 = new Date(2026, 11, 1, 12).getTime();
const day = (i: number, h = 12) => { const d = new Date(D0); d.setDate(d.getDate() + i); d.setHours(h, 0, 0, 0); return d.getTime(); };
const series = (vals: number[], start = 0): Daily[] => vals.map((v, i) => ({ t: startOfDay(day(start + i)), v, n: 1 }));
// Gerador pseudo-aleatório determinista (para ruído reprodutível).
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const noise = (n: number, amp: number, seed = 1) => { const r = rng(seed); return Array.from({ length: n }, () => (r() - 0.5) * 2 * amp); };

describe('estatística básica', () => {
  it('mediana, quantis, desvio padrão e MAD', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(quantile([1, 2, 3, 4, 5], 0.9)).toBeCloseTo(4.6);
    expect(std([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(mad([1, 1, 2, 2, 4, 6, 9])).toBe(1);
    expect(Number.isNaN(median([]))).toBe(true);
  });
  it('normal e t de Student', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
    expect(t975(1)).toBeCloseTo(12.706);
    expect(t975(10)).toBeCloseTo(2.228);
    expect(t975(1000)).toBeCloseTo(1.962, 2);
  });
  it('intervalo de Wilson fica dentro de 0 e 1 e aperta com mais dados', () => {
    const a = wilson(0.5, 10), b = wilson(0.5, 1000);
    expect(a.lo).toBeGreaterThanOrEqual(0);
    expect(a.hi).toBeLessThanOrEqual(1);
    expect(b.hi - b.lo).toBeLessThan(a.hi - a.lo);
    expect(wilson(0, 0)).toEqual({ lo: 0, hi: 1 });
  });
});

describe('agregação diária', () => {
  const pts = [
    { t: day(0, 8), v: 2 }, { t: day(0, 20), v: 4 }, { t: day(1, 9), v: 10 }, { t: day(3, 23), v: 1 }, { t: day(3, 1), v: 7 },
  ];
  it('respeita Metric.daily: soma, média, máximo e último', () => {
    expect(aggregateDaily(pts, 'sum').map((d) => d.v)).toEqual([6, 10, 8]);
    expect(aggregateDaily(pts, 'mean').map((d) => d.v)).toEqual([3, 10, 4]);
    expect(aggregateDaily(pts, 'max').map((d) => d.v)).toEqual([4, 10, 7]);
    expect(aggregateDaily(pts, 'last').map((d) => d.v)).toEqual([4, 10, 1]);
    expect(aggregateDaily(pts, 'sum').map((d) => d.n)).toEqual([2, 1, 2]);
  });
  it('dias sem dados ficam de fora e fillDays mostra-os como null', () => {
    const d = aggregateDaily(pts, 'sum');
    expect(d).toHaveLength(3);
    const f = fillDays(d, d[0].t, d[2].t);
    expect(f.map((x) => x.v)).toEqual([6, 10, null, 8]);
  });
  it('ignora pontos inválidos', () => {
    expect(aggregateDaily([{ t: NaN, v: 1 }, { t: day(0), v: Infinity }, { t: day(0), v: 5 }], 'sum').map((d) => d.v)).toEqual([5]);
  });
  it('dias seguem o calendário local, também nas mudanças de hora', () => {
    const a = startOfDay(new Date(2026, 2, 28, 12).getTime());
    expect(new Date(addDays(a, 1)).getDate()).toBe(29);
    expect(new Date(addDays(a, 2)).getDate()).toBe(30);
    expect(daysBetween(a, addDays(a, 10))).toBe(10);
  });
});

describe('tendência e mudança', () => {
  it('EWMA segue a série com atraso', () => {
    const e = ewma([0, 10, 10, 10], 0.5);
    expect(e).toEqual([0, 5, 7.5, 8.75]);
  });
  it('regressão linear recupera declive e ordenada', () => {
    const f = linearRegression([0, 1, 2, 3, 4], [1, 3, 5, 7, 9])!;
    expect(f.slope).toBeCloseTo(2);
    expect(f.intercept).toBeCloseTo(1);
    expect(f.r2).toBeCloseTo(1);
    expect(linearRegression([1, 1, 1], [1, 2, 3])).toBeNull();
    expect(linearRegression([1, 2], [1, 2])).toBeNull();
  });
  it('o intervalo de previsão alarga longe dos dados', () => {
    const xs = Array.from({ length: 20 }, (_, i) => i);
    const f = linearRegression(xs, xs.map((x, i) => 2 * x + noise(20, 1)[i]))!;
    const near = predictInterval(f, 10), far = predictInterval(f, 40);
    expect(far.hi - far.lo).toBeGreaterThan(near.hi - near.lo);
    expect(near.lo).toBeLessThan(near.y);
  });
  it('tendência clara sobe; ruído sem tendência fica estável', () => {
    const up = trend(series(Array.from({ length: 21 }, (_, i) => 100 + 5 * i + noise(21, 3)[i])));
    expect(up.ok && up.direction).toBe('sobe');
    if (up.ok) expect(up.slopePerDay).toBeGreaterThan(3);
    const flat = trend(series(Array.from({ length: 21 }, (_, i) => 50 + noise(21, 10, 7)[i])));
    expect(flat.ok && flat.direction).toBe('estavel');
    const down = trend(series(Array.from({ length: 14 }, (_, i) => 10 - 0.5 * i)));
    expect(down.ok && down.direction).toBe('desce');
  });
  it('com poucos dias diz dados insuficientes', () => {
    const r = trend(series([1, 2, 3]));
    expect(r).toEqual({ ok: false, reason: 'dados insuficientes', have: 3, need: 7 });
  });
  it('detecta mudança de nível e o dia em que aconteceu', () => {
    const vals = [...Array(10).fill(5), ...Array(10).fill(9)].map((v, i) => v + noise(20, 0.5, 3)[i]);
    const r = detectChange(series(vals));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.change).not.toBeNull();
      expect(r.change!.index).toBe(10);
      expect(r.change!.after).toBeGreaterThan(r.change!.before);
    }
  });
  it('sem mudança devolve change null; com poucos dados, insuficiente', () => {
    const r = detectChange(series(Array.from({ length: 20 }, (_, i) => 7 + noise(20, 1, 5)[i])));
    expect(r.ok && r.change).toBeNull();
    expect(detectChange(series([1, 2, 3])).ok).toBe(false);
  });
});

describe('anomalias robustas', () => {
  it('z robusto ignora o próprio valor extremo', () => {
    const z = robustZ([10, 11, 9, 10, 12, 10, 100]);
    expect(Math.abs(z[0])).toBeLessThan(1);
    expect(z[6]).toBeGreaterThan(10);
  });
  it('série constante não tem anomalias', () => {
    expect(robustZ([5, 5, 5, 5])).toEqual([0, 0, 0, 0]);
  });
  it('MAD zero usa o desvio absoluto médio', () => {
    const z = robustZ([5, 5, 5, 5, 5, 5, 20]);
    expect(z[6]).toBeGreaterThan(3);
  });
  it('encontra o dia fora do habitual, alto ou baixo', () => {
    const vals = Array.from({ length: 20 }, (_, i) => 8000 + noise(20, 300, 9)[i]);
    vals[15] = 20000; vals[18] = 500;
    const r = anomalies(series(vals));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.items.map((a) => a.direction)).toEqual(['alto', 'baixo']);
      expect(r.items[0].v).toBe(20000);
    }
    expect(anomalies(series([1, 2, 3])).ok).toBe(false);
  });
});

describe('sazonalidade semanal e previsão', () => {
  // Fins-de-semana com mais 4000 passos.
  const weekly = Array.from({ length: 42 }, (_, i) => { const wd = new Date(day(i)).getDay(); return 6000 + (wd === 0 || wd === 6 ? 4000 : 0) + noise(42, 200, 11)[i]; });
  it('efeito do dia da semana', () => {
    const r = weekdaySeasonality(series(weekly));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect([0, 6]).toContain(r.best);
      expect([0, 6]).not.toContain(r.worst);
      expect(r.strength).toBeGreaterThan(0.8);
    }
    expect(weekdaySeasonality(series(weekly.slice(0, 10))).ok).toBe(false);
  });
  it('previsão com semana acerta o fim-de-semana e o intervalo contém o valor', () => {
    const r = forecast(series(weekly));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.method).toBe('regressao+semana');
      expect(r.points).toHaveLength(7);
      for (const p of r.points) {
        const wd = new Date(p.t).getDay();
        const expected = 6000 + (wd === 0 || wd === 6 ? 4000 : 0);
        expect(Math.abs(p.y - expected)).toBeLessThan(800);
        expect(p.lo).toBeLessThanOrEqual(p.y);
        expect(p.hi).toBeGreaterThanOrEqual(p.y);
      }
    }
  });
  it('tendência linear continua; sem tendência usa a média; nunca abaixo de zero', () => {
    const lin = forecast(series(Array.from({ length: 14 }, (_, i) => 10 + 2 * i)));
    expect(lin.ok && lin.method).toBe('regressao');
    if (lin.ok) expect(lin.points[0].y).toBeCloseTo(38, 0);
    const flat = forecast(series(Array.from({ length: 14 }, (_, i) => 3 + noise(14, 2, 4)[i])));
    expect(flat.ok && flat.method).toBe('media');
    const fall = forecast(series(Array.from({ length: 14 }, (_, i) => 30 - 2 * i)), { horizon: 14 });
    expect(fall.ok).toBe(true);
    if (fall.ok) expect(Math.min(...fall.points.map((p) => p.lo))).toBe(0);
    expect(forecast(series([1, 2])).ok).toBe(false);
  });
  it('backtest dos últimos 14 dias mede o erro e compara com a previsão ingénua', () => {
    const r = backtest(series(weekly));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.n).toBe(14);
      expect(r.mae).toBeLessThan(r.naiveMae);
      expect(r.skill).toBeGreaterThan(0);
    }
    expect(backtest(series(weekly.slice(0, 15))).ok).toBe(false);
  });
});

describe('correlação', () => {
  it('Pearson e Spearman, com empates', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1);
    expect(Number.isNaN(pearson([1, 1, 1], [1, 2, 3]))).toBe(true);
    expect(ranks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
    // Relação monótona mas não linear: Spearman 1, Pearson abaixo de 1.
    const x = [1, 2, 3, 4, 5, 6], y = x.map((v) => v ** 4);
    expect(spearman(x, y)).toBeCloseTo(1);
    expect(pearson(x, y)).toBeLessThan(0.97);
  });
  it('alinha por dia, exige amostra mínima e avisa que não é causa', () => {
    const a = series(Array.from({ length: 30 }, (_, i) => i + noise(30, 2, 21)[i]));
    const b = series(Array.from({ length: 30 }, (_, i) => 2 * i + noise(30, 3, 22)[i]));
    const r = correlate(a, b);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.n).toBe(30);
      expect(r.rho).toBeGreaterThan(0.9);
      expect(r.strength).toBe('forte');
      expect(r.p).toBeLessThan(0.001);
      expect(r.caution).toBe(CORRELATION_CAUTION);
    }
    expect(correlate(a.slice(0, 10), b.slice(0, 10)).ok).toBe(false);
    // Só 5 dias em comum.
    expect(correlate(a, series(Array(20).fill(1), 25)).ok).toBe(false);
  });
  it('desfasamento de um dia', () => {
    const base = Array.from({ length: 30 }, (_, i) => Math.sin(i) * 10 + noise(30, 1, 31)[i]);
    const a = series(base);
    const b = series(base.map((v) => v * 3), 1); // b repete a com um dia de atraso
    const r1 = correlate(a, b, { lag: 1 }), r0 = correlate(a, b, { lag: 0 });
    expect(r1.ok && r1.rho).toBeGreaterThan(0.95);
    expect(r0.ok && Math.abs(r0.rho)).toBeLessThan(0.7);
  });
});

describe('regressão logística', () => {
  it('aprende uma fronteira simples e dá probabilidades coerentes', () => {
    const r = rng(41);
    const X: number[][] = [], y: number[] = [];
    for (let i = 0; i < 200; i++) { const a = r() * 10, b = r() * 10; X.push([a, b]); y.push(a + b > 10 ? 1 : 0); }
    const m = trainLogistic(X, y, { epochs: 600 });
    expect(m.ok).toBe(true);
    if (m.ok) {
      expect(predictLogistic(m.model, [9, 9])).toBeGreaterThan(0.9);
      expect(predictLogistic(m.model, [1, 1])).toBeLessThan(0.1);
      const acc = X.filter((x, i) => (predictLogistic(m.model, x) > 0.5 ? 1 : 0) === y[i]).length / X.length;
      expect(acc).toBeGreaterThan(0.9);
    }
  });
  it('L2 mais forte encolhe os pesos', () => {
    const X = Array.from({ length: 40 }, (_, i) => [i]);
    const y = X.map(([v]) => (v >= 20 ? 1 : 0));
    const a = trainLogistic(X, y, { l2: 0.001 }), b = trainLogistic(X, y, { l2: 1 });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(Math.abs(b.model.w[0])).toBeLessThan(Math.abs(a.model.w[0]));
  });
  it('poucos exemplos ou uma só classe: dados insuficientes', () => {
    expect(trainLogistic([[1], [2]], [0, 1]).ok).toBe(false);
    expect(trainLogistic(Array.from({ length: 30 }, (_, i) => [i]), Array(30).fill(1)).ok).toBe(false);
  });
});

describe('objectivos', () => {
  it('menos de 7 dias: dados insuficientes', () => {
    expect(goalProbability(series([1, 2, 3]), 2, { now: day(3) }).ok).toBe(false);
  });
  it('7 a 20 dias: frequência alisada', () => {
    const d = series([10, 0, 10, 10, 0, 10, 10, 10, 0, 10]);
    const r = goalProbability(d, 5, { now: day(10) });
    expect(r.ok && r.method).toBe('frequencia');
    if (r.ok) { expect(r.p).toBeCloseTo(8 / 12); expect(r.lo).toBeLessThan(r.p); expect(r.hi).toBeGreaterThan(r.p); }
  });
  it('com historial longo usa a logística: quem atingiu ontem tende a atingir hoje', () => {
    // Blocos de 5 dias a atingir e 5 sem atingir.
    const vals = Array.from({ length: 60 }, (_, i) => (Math.floor(i / 5) % 2 === 0 ? 10 : 2));
    const yes = goalProbability(series(vals.slice(0, 52)), 5, { now: day(52) }); // ontem (dia 51) atingiu
    const no = goalProbability(series(vals.slice(0, 57)), 5, { now: day(57) }); // ontem (dia 56) não atingiu
    expect(yes.ok && yes.method).toBe('logistica');
    if (yes.ok && no.ok) expect(yes.p).toBeGreaterThan(no.p);
  });
  it('objectivo de menos é melhor (por exemplo, falhas)', () => {
    const r = goalProbability(series(Array(10).fill(0)), 0, { now: day(10), higherIsBetter: false });
    expect(r.ok && r.p).toBeGreaterThan(0.8);
  });
  it('previsão para hoje pelo que costuma juntar depois desta hora', () => {
    const pts = [];
    for (let i = 0; i < 10; i++) { pts.push({ t: day(i, 9), v: 3000 }, { t: day(i, 18), v: 5000 }); }
    pts.push({ t: day(10, 9), v: 3000 });
    const r = goalForecastToday(pts, 7000, { now: day(10, 12) });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.soFar).toBe(3000); expect(r.projected).toBe(8000); expect(r.p).toBeGreaterThan(0.8); }
    expect(goalForecastToday(pts.slice(0, 6), 7000, { now: day(3, 12) }).ok).toBe(false);
  });
});

describe('resumo', () => {
  it('média de 7 dias, dos 7 anteriores e variação', () => {
    const d = series([...Array(7).fill(10), ...Array(7).fill(15)]);
    const s = summarize(d, day(13));
    expect(s.mean7).toBe(15);
    expect(s.prev7).toBe(10);
    expect(s.change7Pct).toBeCloseTo(50);
    expect(summarize([], day(0)).last).toBeNull();
  });
});
