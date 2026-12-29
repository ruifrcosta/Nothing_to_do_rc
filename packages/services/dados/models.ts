import type { Metric, Point } from './metrics';

/*
 * Modelos de dados do NOTHING, em TypeScript puro e só no telefone.
 * Agregação diária, tendência (EWMA e regressão), detecção de mudança, anomalias robustas (mediana e MAD),
 * previsão a 7 dias com intervalo de confiança, sazonalidade por dia da semana, correlação de Pearson e de
 * Spearman, regressão logística pequena (descida do gradiente com L2) e previsão de objectivos.
 * Regra comum: com poucos dados, cada modelo devolve { ok: false, reason: 'dados insuficientes' } e nunca inventa.
 */

const DAY = 86400000;

export type Daily = { t: number; v: number; n: number };
export type Insufficient = { ok: false; reason: 'dados insuficientes'; have: number; need: number };
export type Result<T> = ({ ok: true } & T) | Insufficient;

export const insufficient = (have: number, need: number): Insufficient => ({ ok: false, reason: 'dados insuficientes', have, need });

// ======================================================================= estatística básica

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : NaN);

export function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export const median = (xs: number[]) => quantile(xs, 0.5);

/** Desvio padrão amostral (n - 1). */
export function std(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}

/** Desvio absoluto mediano. */
export function mad(xs: number[]): number {
  if (!xs.length) return NaN;
  const m = median(xs);
  return median(xs.map((x) => Math.abs(x - m)));
}

/** Função de distribuição da normal padrão (aproximação de Abramowitz e Stegun, erro abaixo de 1e-7). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-(z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - p : p;
}

/** Quantil 97,5% da t de Student (intervalos de 95%). Tabela para gl pequenos, aproximação para os restantes. */
export function t975(df: number): number {
  const table = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086,
    2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
  if (df < 1) return Infinity;
  if (df <= 30) return table[Math.floor(df) - 1];
  return 1.96 + 2.4 / df;
}

// ======================================================================= agregação diária

/** Início do dia local de um instante. */
export function startOfDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
/** Início do dia local n dias depois (seguro nas mudanças de hora). */
export function addDays(dayStart: number, n: number): number {
  const d = new Date(dayStart);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}
/** Número de dias inteiros entre dois inícios de dia. */
export const daysBetween = (a: number, b: number) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
/** "2026-12-29" no fuso local. */
export function dayLabel(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Agrega os pontos por dia local, conforme Metric.daily. Dias sem pontos ficam de fora (não são zero). */
export function aggregateDaily(points: Point[], how: Metric['daily']): Daily[] {
  const groups = new Map<number, Point[]>();
  for (const p of points) {
    if (!p || !Number.isFinite(p.t) || !Number.isFinite(p.v)) continue;
    const k = startOfDay(p.t);
    const g = groups.get(k);
    if (g) g.push(p); else groups.set(k, [p]);
  }
  const out: Daily[] = [];
  for (const [t, g] of groups) {
    const vs = g.map((p) => p.v);
    let v: number;
    if (how === 'sum') v = sum(vs);
    else if (how === 'mean') v = mean(vs);
    else if (how === 'max') v = Math.max(...vs);
    else v = g.reduce((a, b) => (b.t >= a.t ? b : a)).v;
    out.push({ t, v, n: g.length });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Série contínua entre dois dias, com null nos dias sem dados. */
export function fillDays(daily: Daily[], from: number, to: number): { t: number; v: number | null }[] {
  const m = new Map(daily.map((d) => [d.t, d.v]));
  const out: { t: number; v: number | null }[] = [];
  for (let t = startOfDay(from); t <= startOfDay(to); t = addDays(t, 1)) out.push({ t, v: m.has(t) ? m.get(t)! : null });
  return out;
}

/** Só os dias dentro dos últimos `days` dias (inclui hoje). */
export function lastDays(daily: Daily[], days: number, now: number): Daily[] {
  const from = addDays(startOfDay(now), -(days - 1));
  return daily.filter((d) => d.t >= from && d.t <= startOfDay(now));
}

// ======================================================================= tendência e mudança

/** Média móvel exponencial. */
export function ewma(xs: number[], alpha = 0.3): number[] {
  const out: number[] = [];
  let s = NaN;
  for (const x of xs) { s = Number.isNaN(s) ? x : alpha * x + (1 - alpha) * s; out.push(s); }
  return out;
}

export type Fit = { slope: number; intercept: number; r2: number; se: number; n: number; xbar: number; sxx: number; slopeSe: number };

/** Regressão linear por mínimos quadrados. null com menos de 3 pontos ou x constante. */
export function linearRegression(xs: number[], ys: number[]): Fit | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const xbar = mean(xs.slice(0, n)), ybar = mean(ys.slice(0, n));
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - xbar) ** 2; sxy += (xs[i] - xbar) * (ys[i] - ybar); syy += (ys[i] - ybar) ** 2; }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = ybar - slope * xbar;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i] - (intercept + slope * xs[i])) ** 2;
  const se = Math.sqrt(sse / Math.max(1, n - 2));
  return { slope, intercept, r2: syy === 0 ? 1 : 1 - sse / syy, se, n, xbar, sxx, slopeSe: se / Math.sqrt(sxx) };
}

/** Previsão num ponto x, com intervalo de previsão de 95%. */
export function predictInterval(f: Fit, x: number): { y: number; lo: number; hi: number } {
  const y = f.intercept + f.slope * x;
  const half = t975(f.n - 2) * f.se * Math.sqrt(1 + 1 / f.n + (x - f.xbar) ** 2 / f.sxx);
  return { y, lo: y - half, hi: y + half };
}

export type Trend = {
  /** Nível actual (EWMA). */
  level: number;
  /** Variação média por dia (regressão nos últimos dias). */
  slopePerDay: number;
  /** Intervalo de 95% da variação por dia. */
  slopeLo: number; slopeHi: number;
  direction: 'sobe' | 'desce' | 'estavel';
  /** Variação em percentagem do nível ao longo da janela (null se o nível é perto de zero). */
  changePct: number | null;
  n: number;
};

/** Tendência: EWMA para o nível e regressão para a direcção. Só diz que sobe ou desce se o intervalo de 95% não incluir zero. */
export function trend(daily: Daily[], o: { window?: number; minN?: number; alpha?: number } = {}): Result<Trend> {
  const minN = o.minN ?? 7;
  const pts = daily.slice(-(o.window ?? 28));
  if (pts.length < minN) return insufficient(pts.length, minN);
  const x0 = pts[0].t;
  const xs = pts.map((p) => daysBetween(x0, p.t));
  const ys = pts.map((p) => p.v);
  const f = linearRegression(xs, ys);
  if (!f) return insufficient(pts.length, minN);
  const level = ewma(ys, o.alpha ?? 0.3).pop()!;
  const half = t975(f.n - 2) * f.slopeSe;
  const lo = f.slope - half, hi = f.slope + half;
  const direction = lo > 0 ? 'sobe' : hi < 0 ? 'desce' : 'estavel';
  const span = xs[xs.length - 1] - xs[0];
  const base = Math.abs(mean(ys));
  const changePct = base > 1e-9 ? (f.slope * span) / base * 100 : null;
  return { ok: true, level, slopePerDay: f.slope, slopeLo: lo, slopeHi: hi, direction, changePct, n: pts.length };
}

export type Change = { at: number; before: number; after: number; t: number; index: number };

/**
 * Detecção de uma mudança de nível: procura o ponto que melhor separa a série em dois blocos com médias
 * diferentes (estatística t de Welch). Só aceita |t| acima do limiar e blocos com pelo menos minSeg dias.
 * Devolve { change: null } quando não há mudança clara.
 */
export function detectChange(daily: Daily[], o: { minSeg?: number; threshold?: number } = {}): Result<{ change: Change | null }> {
  const minSeg = o.minSeg ?? 5;
  const thr = o.threshold ?? 3.5;
  const n = daily.length;
  if (n < minSeg * 2) return insufficient(n, minSeg * 2);
  const ys = daily.map((d) => d.v);
  let best: Change | null = null;
  for (let k = minSeg; k <= n - minSeg; k++) {
    const a = ys.slice(0, k), b = ys.slice(k);
    const va = std(a) ** 2 / a.length, vb = std(b) ** 2 / b.length;
    const diff = mean(b) - mean(a);
    // Variância mínima para séries constantes por blocos: evita divisão por zero e certezas falsas.
    const floor = (Math.abs(mean(ys)) * 0.01 + 1e-9) ** 2;
    const t = diff / Math.sqrt(Math.max(va + vb, floor));
    if (!best || Math.abs(t) > Math.abs(best.t)) best = { at: daily[k].t, before: mean(a), after: mean(b), t, index: k };
  }
  return { ok: true, change: best && Math.abs(best.t) >= thr ? best : null };
}

// ======================================================================= anomalias

/** z robusto: 0,6745 (x - mediana) / MAD. Com MAD zero usa o desvio absoluto médio; com tudo igual devolve zeros. */
export function robustZ(xs: number[]): number[] {
  if (!xs.length) return [];
  const m = median(xs);
  let scale = mad(xs) / 0.6745;
  if (!(scale > 0)) scale = mean(xs.map((x) => Math.abs(x - m))) * 1.2533;
  if (!(scale > 0)) return xs.map(() => 0);
  return xs.map((x) => (x - m) / scale);
}

export type Anomaly = { t: number; v: number; z: number; direction: 'alto' | 'baixo'; expected: number };

/** Dias fora do habitual (|z robusto| acima do limiar). Precisa de pelo menos minN dias. */
export function anomalies(daily: Daily[], o: { threshold?: number; minN?: number; window?: number } = {}): Result<{ items: Anomaly[]; median: number }> {
  const minN = o.minN ?? 10;
  const pts = daily.slice(-(o.window ?? 60));
  if (pts.length < minN) return insufficient(pts.length, minN);
  const ys = pts.map((p) => p.v);
  const z = robustZ(ys);
  const m = median(ys);
  const thr = o.threshold ?? 3.5;
  const items = pts.map((p, i) => ({ t: p.t, v: p.v, z: z[i], direction: (z[i] > 0 ? 'alto' : 'baixo') as Anomaly['direction'], expected: m })).filter((a) => Math.abs(a.z) >= thr);
  return { ok: true, items, median: m };
}

// ======================================================================= sazonalidade semanal

export type Weekday = { effects: (number | null)[]; strength: number; best: number; worst: number; mean: number };

/** Efeito de cada dia da semana (diferença para a média). Precisa de minPerDay dias de cada um em pelo menos 5 dias da semana. */
export function weekdaySeasonality(daily: Daily[], o: { minPerDay?: number; window?: number } = {}): Result<Weekday> {
  const minPer = o.minPerDay ?? 3;
  const pts = daily.slice(-(o.window ?? 84));
  const by: number[][] = [[], [], [], [], [], [], []];
  for (const p of pts) by[new Date(p.t).getDay()].push(p.v);
  const okDays = by.filter((g) => g.length >= minPer).length;
  if (okDays < 5) return insufficient(Math.min(...by.map((g) => g.length)), minPer);
  const all = pts.map((p) => p.v);
  const m = mean(all);
  const effects = by.map((g) => (g.length >= minPer ? mean(g) - m : null));
  // Força: parte da variância explicada pelo dia da semana (0 a 1).
  const total = sum(all.map((v) => (v - m) ** 2));
  const between = sum(by.map((g, i) => (effects[i] == null ? 0 : g.length * effects[i]! ** 2)));
  const strength = total > 0 ? Math.min(1, between / total) : 0;
  const valid = effects.map((e, i) => ({ e, i })).filter((x) => x.e != null) as { e: number; i: number }[];
  const best = valid.reduce((a, b) => (b.e > a.e ? b : a)).i;
  const worst = valid.reduce((a, b) => (b.e < a.e ? b : a)).i;
  return { ok: true, effects, strength, best, worst, mean: m };
}

// ======================================================================= previsão

export type ForecastPoint = { t: number; y: number; lo: number; hi: number };
export type Forecast = { points: ForecastPoint[]; method: 'regressao' | 'regressao+semana' | 'media'; n: number };

/**
 * Previsão para os próximos dias: regressão linear nos últimos `window` dias, com efeito do dia da semana
 * quando há dados para isso, e intervalo de previsão de 95%. Sem tendência clara usa a média com intervalo.
 * Com valores sempre positivos o intervalo não desce abaixo de zero.
 */
export function forecast(daily: Daily[], o: { horizon?: number; window?: number; minN?: number; from?: number } = {}): Result<Forecast> {
  const minN = o.minN ?? 7;
  const pts = daily.slice(-(o.window ?? 28));
  if (pts.length < minN) return insufficient(pts.length, minN);
  const horizon = o.horizon ?? 7;
  const x0 = pts[0].t;
  const last = o.from != null ? startOfDay(o.from) : pts[pts.length - 1].t;
  const season = weekdaySeasonality(pts, { minPerDay: 3 });
  const useSeason = season.ok && season.strength >= 0.2;
  const eff = (t: number) => (useSeason && season.ok ? season.effects[new Date(t).getDay()] ?? 0 : 0);
  const xs = pts.map((p) => daysBetween(x0, p.t));
  const ys = pts.map((p) => p.v - eff(p.t));
  const f = linearRegression(xs, ys);
  const nonNeg = pts.every((p) => p.v >= 0);
  const out: ForecastPoint[] = [];
  let method: Forecast['method'] = useSeason ? 'regressao+semana' : 'regressao';
  // Tendência sem significado (intervalo do declive inclui zero): a média é mais honesta e mais estável.
  const flat = !f || Math.abs(f.slope) < t975(f.n - 2) * f.slopeSe;
  for (let h = 1; h <= horizon; h++) {
    const t = addDays(last, h);
    const x = daysBetween(x0, t);
    let p: { y: number; lo: number; hi: number };
    if (flat) {
      const m = mean(ys), s = std(ys);
      const half = t975(ys.length - 1) * s * Math.sqrt(1 + 1 / ys.length);
      p = { y: m, lo: m - half, hi: m + half };
      if (!useSeason) method = 'media';
    } else p = predictInterval(f!, x);
    const e = eff(t);
    let y = p.y + e, lo = p.lo + e, hi = p.hi + e;
    if (nonNeg) { y = Math.max(0, y); lo = Math.max(0, lo); hi = Math.max(0, hi); }
    out.push({ t, y, lo, hi });
  }
  return { ok: true, points: out, method, n: pts.length };
}

export type Backtest = { mae: number; naiveMae: number; skill: number; n: number; errors: number[] };

/**
 * Qualidade da previsão: para cada um dos últimos `days` dias, prevê esse dia só com os anteriores e mede
 * o erro absoluto. Compara com a previsão ingénua (o valor do dia anterior). skill > 0 quer dizer melhor que a ingénua.
 */
export function backtest(daily: Daily[], o: { days?: number; minTrain?: number; window?: number } = {}): Result<Backtest> {
  const days = o.days ?? 14;
  const minTrain = o.minTrain ?? 7;
  if (daily.length < days + minTrain) return insufficient(daily.length, days + minTrain);
  const errors: number[] = [];
  const naive: number[] = [];
  for (let i = daily.length - days; i < daily.length; i++) {
    const train = daily.slice(0, i);
    const target = daily[i];
    const gap = daysBetween(train[train.length - 1].t, target.t);
    const f = forecast(train, { horizon: Math.max(1, gap), window: o.window ?? 28, minN: minTrain });
    if (!f.ok) continue;
    const p = f.points[f.points.length - 1];
    errors.push(Math.abs(p.y - target.v));
    naive.push(Math.abs(train[train.length - 1].v - target.v));
  }
  if (errors.length < Math.ceil(days / 2)) return insufficient(errors.length, Math.ceil(days / 2));
  const mae = mean(errors), naiveMae = mean(naive);
  return { ok: true, mae, naiveMae, skill: naiveMae > 0 ? 1 - mae / naiveMae : mae === 0 ? 1 : 0, n: errors.length, errors };
}

// ======================================================================= correlação

/** Correlação de Pearson. NaN com menos de 3 pares ou variância zero. */
export function pearson(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 3) return NaN;
  const mx = mean(x.slice(0, n)), my = mean(y.slice(0, n));
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  if (sxx === 0 || syy === 0) return NaN;
  return sxy / Math.sqrt(sxx * syy);
}

/** Postos com média nos empates (1 = menor). */
export function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const r = new Array<number>(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1].v === idx[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k].i] = avg;
    i = j + 1;
  }
  return r;
}

/** Correlação de Spearman (Pearson sobre os postos). */
export const spearman = (x: number[], y: number[]) => pearson(ranks(x), ranks(y));

export const CORRELATION_CAUTION = 'Correlação não quer dizer causa: as duas coisas podem variar juntas por outro motivo.';

export type Correlation = { r: number; rho: number; n: number; p: number; strength: 'fraca' | 'moderada' | 'forte'; lag: number; caution: string };

/**
 * Correlação entre duas séries diárias, alinhadas por dia (com desfasamento opcional: lag = 1 compara
 * a com b do dia seguinte). Precisa de minN dias em comum. p aproximado pela transformação de Fisher.
 */
export function correlate(a: Daily[], b: Daily[], o: { minN?: number; lag?: number } = {}): Result<Correlation> {
  const minN = o.minN ?? 14;
  const lag = o.lag ?? 0;
  const mb = new Map(b.map((d) => [d.t, d.v]));
  const xs: number[] = [], ys: number[] = [];
  for (const d of a) {
    const k = addDays(d.t, lag);
    if (mb.has(k)) { xs.push(d.v); ys.push(mb.get(k)!); }
  }
  if (xs.length < minN) return insufficient(xs.length, minN);
  const r = pearson(xs, ys), rho = spearman(xs, ys);
  if (!Number.isFinite(r) || !Number.isFinite(rho)) return insufficient(xs.length, minN);
  const n = xs.length;
  const z = Math.atanh(Math.max(-0.999999, Math.min(0.999999, rho))) * Math.sqrt(n - 3);
  const p = 2 * (1 - normalCdf(Math.abs(z)));
  const m = Math.abs(rho);
  const strength = m >= 0.6 ? 'forte' : m >= 0.35 ? 'moderada' : 'fraca';
  return { ok: true, r, rho, n, p, strength, lag, caution: CORRELATION_CAUTION };
}

// ======================================================================= regressão logística

export type Logistic = { w: number[]; b: number; mu: number[]; sigma: number[]; n: number; loss: number };

export const sigmoid = (z: number) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

/**
 * Regressão logística pequena: variáveis normalizadas, descida do gradiente em lote com penalização L2.
 * Precisa de minN exemplos e das duas classes presentes.
 */
export function trainLogistic(X: number[][], y: number[], o: { lr?: number; epochs?: number; l2?: number; minN?: number } = {}): Result<{ model: Logistic }> {
  const minN = o.minN ?? 20;
  const n = Math.min(X.length, y.length);
  if (n < minN) return insufficient(n, minN);
  const pos = y.slice(0, n).filter((v) => v === 1).length;
  if (pos === 0 || pos === n) return insufficient(Math.min(pos, n - pos), 1);
  const d = X[0].length;
  const mu = Array.from({ length: d }, (_, j) => mean(X.slice(0, n).map((r) => r[j])));
  const sigma = Array.from({ length: d }, (_, j) => std(X.slice(0, n).map((r) => r[j])) || 1);
  const Z = X.slice(0, n).map((r) => r.map((v, j) => (v - mu[j]) / sigma[j]));
  const w = new Array<number>(d).fill(0);
  let b = Math.log(pos / (n - pos));
  const lr = o.lr ?? 0.3, l2 = o.l2 ?? 0.05, epochs = o.epochs ?? 400;
  let loss = 0;
  for (let e = 0; e < epochs; e++) {
    const gw = new Array<number>(d).fill(0);
    let gb = 0;
    loss = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * Z[i][j];
      const p = sigmoid(z);
      const err = p - y[i];
      gb += err;
      for (let j = 0; j < d; j++) gw[j] += err * Z[i][j];
      loss -= y[i] * Math.log(Math.max(p, 1e-12)) + (1 - y[i]) * Math.log(Math.max(1 - p, 1e-12));
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
    b -= lr * (gb / n);
    loss = loss / n + (l2 / 2) * sum(w.map((v) => v * v));
  }
  return { ok: true, model: { w, b, mu, sigma, n, loss } };
}

export function predictLogistic(m: Logistic, x: number[]): number {
  let z = m.b;
  for (let j = 0; j < m.w.length; j++) z += m.w[j] * ((x[j] - m.mu[j]) / m.sigma[j]);
  return sigmoid(z);
}

/** Intervalo de Wilson a 95% para uma proporção p com n observações. */
export function wilson(p: number, n: number): { lo: number; hi: number } {
  if (n <= 0) return { lo: 0, hi: 1 };
  const z = 1.96, z2 = z * z;
  const c = (p + z2 / (2 * n)) / (1 + z2 / n);
  const h = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
}

// ======================================================================= objectivos

export type GoalProbability = { p: number; lo: number; hi: number; n: number; method: 'logistica' | 'frequencia'; hits: number };

const reached = (v: number, goal: number, higher: boolean) => (higher ? v >= goal : v <= goal);

/** Variáveis de um dia para o modelo de objectivo: ontem atingiu, taxa dos 7 dias anteriores, fim-de-semana, ontem em relação ao objectivo. */
export function goalFeatures(series: { t: number; v: number | null }[], i: number, goal: number, higher: boolean): number[] {
  const prev = series[i - 1]?.v;
  const week = series.slice(Math.max(0, i - 7), i).filter((d) => d.v != null) as { t: number; v: number }[];
  const rate = week.length ? week.filter((d) => reached(d.v, goal, higher)).length / week.length : 0.5;
  const wd = new Date(series[i].t).getDay();
  return [prev != null && reached(prev, goal, higher) ? 1 : 0, rate, wd === 0 || wd === 6 ? 1 : 0, prev != null && goal ? Math.min(3, prev / goal) : 1];
}

/**
 * Probabilidade de atingir o objectivo num dia (por omissão, hoje) a partir do histórico da pessoa.
 * Com 21 ou mais dias e as duas classes: regressão logística. Com 7 a 20 dias: frequência alisada.
 * Abaixo de 7 dias: dados insuficientes.
 */
export function goalProbability(daily: Daily[], goal: number, o: { higherIsBetter?: boolean; now?: number; window?: number } = {}): Result<GoalProbability> {
  const higher = o.higherIsBetter !== false;
  const today = startOfDay(o.now ?? Date.now());
  const hist = daily.filter((d) => d.t < today).slice(-(o.window ?? 90));
  if (hist.length < 7) return insufficient(hist.length, 7);
  const hits = hist.filter((d) => reached(d.v, goal, higher)).length;
  const freq = (hits + 1) / (hist.length + 2);
  const series = fillDays(hist, hist[0].t, today);
  if (hist.length >= 21 && hits > 0 && hits < hist.length) {
    const X: number[][] = [], y: number[] = [];
    for (let i = 1; i < series.length - 1; i++) {
      if (series[i].v == null) continue;
      X.push(goalFeatures(series, i, goal, higher));
      y.push(reached(series[i].v!, goal, higher) ? 1 : 0);
    }
    const tr = trainLogistic(X, y, { minN: 20 });
    if (tr.ok) {
      const p = predictLogistic(tr.model, goalFeatures(series, series.length - 1, goal, higher));
      const ci = wilson(p, X.length);
      return { ok: true, p, lo: ci.lo, hi: ci.hi, n: X.length, method: 'logistica', hits };
    }
  }
  const ci = wilson(freq, hist.length);
  return { ok: true, p: freq, lo: ci.lo, hi: ci.hi, n: hist.length, method: 'frequencia', hits };
}

export type GoalForecast = { soFar: number; projected: number; lo: number; hi: number; p: number; n: number };

/**
 * Para métricas somadas no dia (passos, água): quanto falta e a probabilidade de chegar ao objectivo hoje,
 * pelo que a pessoa costuma juntar depois desta hora nos dias anteriores. Precisa de 7 dias com dados.
 */
export function goalForecastToday(points: Point[], goal: number, o: { now?: number; days?: number } = {}): Result<GoalForecast> {
  const now = o.now ?? Date.now();
  const today = startOfDay(now);
  const tod = now - today;
  const soFar = sum(points.filter((p) => p.t >= today && p.t <= now).map((p) => p.v));
  const byDay = new Map<number, Point[]>();
  for (const p of points) {
    const k = startOfDay(p.t);
    if (k >= today) continue;
    const g = byDay.get(k);
    if (g) g.push(p); else byDay.set(k, [p]);
  }
  const days = [...byDay.entries()].sort((a, b) => a[0] - b[0]).slice(-(o.days ?? 28));
  if (days.length < 7) return insufficient(days.length, 7);
  // O que cada dia anterior juntou depois desta hora do dia.
  const rest = days.map(([k, g]) => sum(g.filter((p) => p.t - k > tod).map((p) => p.v)));
  const projected = soFar + median(rest);
  const lo = soFar + quantile(rest, 0.1), hi = soFar + quantile(rest, 0.9);
  const ok = rest.filter((r) => soFar + r >= goal).length;
  return { ok: true, soFar, projected, lo, hi, p: (ok + 1) / (rest.length + 2), n: rest.length };
}

// ======================================================================= resumo de uma métrica

export type Summary = { last: number | null; lastAt: number | null; mean7: number | null; prev7: number | null; change7Pct: number | null; days: number };

/** Últimos valores: média dos últimos 7 dias, dos 7 anteriores e a variação. */
export function summarize(daily: Daily[], now: number): Summary {
  const last = daily[daily.length - 1] ?? null;
  const cur = lastDays(daily, 7, now).map((d) => d.v);
  const prev = daily.filter((d) => d.t >= addDays(startOfDay(now), -13) && d.t < addDays(startOfDay(now), -6)).map((d) => d.v);
  const m7 = cur.length ? mean(cur) : null;
  const p7 = prev.length ? mean(prev) : null;
  return {
    last: last ? last.v : null, lastAt: last ? last.t : null, mean7: m7, prev7: p7,
    change7Pct: m7 != null && p7 != null && Math.abs(p7) > 1e-9 && cur.length >= 3 && prev.length >= 3 ? ((m7 - p7) / Math.abs(p7)) * 100 : null,
    days: daily.length,
  };
}
