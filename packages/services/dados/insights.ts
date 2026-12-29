import { useCallback, useEffect, useRef, useState } from 'react';
import { safeAll, safeRun } from '@nothing/core/db';
import { load, save } from '@nothing/core/storage';
import { chat, refreshLlm } from '@nothing/core/llm';
import { listMetrics, onMetricsChange, readMetric, type Metric, type Point } from './metrics';
import {
  CORRELATION_CAUTION, aggregateDaily, anomalies, backtest, correlate, daysBetween, detectChange, forecast, goalForecastToday,
  goalProbability, lastDays, mean, startOfDay, summarize, trend, weekdaySeasonality, type Daily,
} from './models';
import { capitalise, fmtNumber, fmtPct, fmtValue, fmtWhen, weekdayPlural } from './format';
import './store';

/*
 * Motor de leituras dos dados: corre os modelos sobre todas as métricas registadas, ordena as leituras
 * pelo tamanho do efeito e pela confiança, escreve o texto em português, tira repetidos e guarda o
 * resultado do dia. Aprende com a pessoa: leituras abertas dão mais peso ao seu tipo, dispensadas dão menos
 * (com esquecimento de metade a cada 30 dias) e uma leitura dispensada não volta durante 7 dias.
 * Com o modelo local do FDAIE, as primeiras leituras podem ser reescritas de forma mais natural; a nova frase
 * só é aceite se não trouxer números novos. Sem modelo, fica o texto feito por regras.
 * Tudo no telefone: nenhum valor sai do aparelho.
 */

export type InsightType = 'tendencia' | 'mudanca' | 'anomalia' | 'previsao' | 'semana' | 'correlacao' | 'objectivo';
export const INSIGHT_TYPES: InsightType[] = ['tendencia', 'mudanca', 'anomalia', 'previsao', 'semana', 'correlacao', 'objectivo'];
export const TYPE_LABEL: Record<InsightType, string> = {
  tendencia: 'Tendência', mudanca: 'Mudança', anomalia: 'Fora do habitual', previsao: 'Previsão', semana: 'Dia da semana', correlacao: 'Relação', objectivo: 'Objectivo',
};

export type Tone = 'bom' | 'mau' | 'neutro';
export type Insight = {
  id: string; type: InsightType; metricIds: string[]; title: string; text: string;
  /** Tamanho do efeito, de 0 a 1. */
  magnitude: number;
  /** Confiança estatística, de 0 a 1. */
  confidence: number;
  /** Ordem final: tamanho x confiança x peso aprendido do tipo. */
  score: number;
  tone: Tone; at: number;
  /** Texto reescrito pelo modelo local (mesmos factos). */
  byModel?: boolean;
};

export type MetricMeta = Pick<Metric, 'id' | 'label' | 'unit' | 'daily' | 'higherIsBetter' | 'app'>;
export type SeriesInput = { metric: MetricMeta; daily: Daily[]; raw: Point[]; goal?: number | null };
export type FeedbackRow = { at: number; insight: string; type: string; action: 'aberto' | 'dispensado' };

const DAY = 86400000;
const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

function toneOf(dir: number, higher: boolean | undefined): Tone {
  if (higher == null || dir === 0) return 'neutro';
  return (dir > 0) === higher ? 'bom' : 'mau';
}

// ======================================================================= aprendizagem com a pessoa (puro)

/** Peso de cada tipo de leitura pelo que a pessoa abriu e dispensou: (1 + abertas) / (1 + dispensadas), entre 0,3 e 2. */
export function typeWeights(rows: FeedbackRow[], now: number, halfLifeDays = 30): Record<InsightType, number> {
  const out = {} as Record<InsightType, number>;
  for (const t of INSIGHT_TYPES) {
    let o = 0, d = 0;
    for (const r of rows) {
      if (r.type !== t) continue;
      const w = Math.pow(0.5, Math.max(0, now - r.at) / (halfLifeDays * DAY));
      if (r.action === 'aberto') o += w; else if (r.action === 'dispensado') d += w;
    }
    out[t] = Math.max(0.3, Math.min(2, (1 + o) / (1 + d)));
  }
  return out;
}

/** Leituras dispensadas nos últimos `days` dias: não voltam a aparecer até lá. */
export function hiddenIds(rows: FeedbackRow[], now: number, days = 7): Set<string> {
  return new Set(rows.filter((r) => r.action === 'dispensado' && now - r.at < days * DAY).map((r) => r.insight));
}

// ======================================================================= leituras de uma métrica (puro)

/** Leituras de uma métrica: tendência, mudança recente, dia fora do habitual, previsão, dia da semana e objectivo. */
export function insightsFor(s: SeriesInput, now: number): Insight[] {
  const { metric: m, daily } = s;
  const out: Insight[] = [];
  const add = (i: Omit<Insight, 'score' | 'at'>) => out.push({ ...i, score: 0, at: now });
  const v = (x: number) => fmtValue(x, m.unit);
  const past = daily.filter((d) => d.t <= startOfDay(now));

  const tr = trend(past);
  if (tr.ok && tr.direction !== 'estavel') {
    const week = tr.slopePerDay * 7;
    // Quantas vezes o declive cabe na meia largura do intervalo de 95% (acima de 1 é significativo).
    const zr = Math.abs(tr.slopePerDay) / Math.max(1e-12, (tr.slopeHi - tr.slopeLo) / 2);
    add({
      id: `tendencia:${m.id}`, type: 'tendencia', metricIds: [m.id], title: `${m.label} a ${tr.direction === 'sobe' ? 'subir' : 'descer'}`,
      text: `${m.label}: a ${tr.direction === 'sobe' ? 'subir' : 'descer'} cerca de ${v(Math.abs(week))} por semana, nos últimos ${tr.n} dias com dados.`,
      magnitude: tr.changePct == null ? 0.3 : clamp01(Math.abs(tr.changePct) / 50), confidence: clamp01(0.5 + (zr - 1) / 2),
      tone: toneOf(Math.sign(tr.slopePerDay), m.higherIsBetter),
    });
  }

  const ch = detectChange(past.slice(-42));
  if (ch.ok && ch.change && daysBetween(ch.change.at, now) <= 21) {
    const c = ch.change;
    const rel = Math.abs(c.after - c.before) / Math.max(Math.abs(c.before), 1e-9);
    add({
      id: `mudanca:${m.id}`, type: 'mudanca', metricIds: [m.id], title: `Mudança de nível em ${m.label.toLowerCase()}`,
      text: `${m.label}: mudou de nível ${fmtWhen(c.at, now)}, com média de ${v(c.before)} antes e ${v(c.after)} depois.`,
      magnitude: clamp01(rel / 0.5), confidence: clamp01(Math.abs(c.t) / 8), tone: toneOf(Math.sign(c.after - c.before), m.higherIsBetter),
    });
  }

  const an = anomalies(past);
  if (an.ok) {
    const recent = an.items.filter((a) => daysBetween(a.t, now) <= 1).pop();
    if (recent) {
      const rel = Math.abs(recent.v - recent.expected) / Math.max(Math.abs(recent.expected), 1e-9);
      add({
        id: `anomalia:${m.id}:${recent.t}`, type: 'anomalia', metricIds: [m.id], title: `${m.label} fora do habitual`,
        text: `${capitalise(fmtWhen(recent.t, now))}, valor muito ${recent.direction === 'alto' ? 'acima' : 'abaixo'} do habitual em ${m.label.toLowerCase()}: ${v(recent.v)}, quando o costume é ${v(recent.expected)}.`,
        magnitude: clamp01(rel), confidence: clamp01(Math.abs(recent.z) / 7), tone: toneOf(recent.direction === 'alto' ? 1 : -1, m.higherIsBetter),
      });
    }
  }

  const fc = forecast(past, { from: now });
  if (fc.ok) {
    const bt = backtest(past);
    const conf = bt.ok ? clamp01(0.3 + 0.7 * bt.skill) : 0.3;
    const sm = summarize(past, now);
    const perDay = m.daily === 'sum';
    const ref = perDay ? mean(fc.points.map((p) => p.y)) : fc.points[fc.points.length - 1].y;
    const lo = perDay ? mean(fc.points.map((p) => p.lo)) : fc.points[fc.points.length - 1].lo;
    const hi = perDay ? mean(fc.points.map((p) => p.hi)) : fc.points[fc.points.length - 1].hi;
    const base = sm.mean7 ?? ref;
    const rel = Math.abs(ref - base) / Math.max(Math.abs(base), 1e-9);
    add({
      id: `previsao:${m.id}`, type: 'previsao', metricIds: [m.id], title: `Previsão de ${m.label.toLowerCase()}`,
      text: perDay
        ? `Previsão para os próximos 7 dias: ${m.label.toLowerCase()} perto de ${v(ref)} por dia, provavelmente entre ${v(lo)} e ${v(hi)}.`
        : `Previsão para daqui a 7 dias: ${m.label.toLowerCase()} perto de ${v(ref)}, provavelmente entre ${v(lo)} e ${v(hi)}.`,
      magnitude: Math.max(0.15, clamp01(rel / 0.3)), confidence: conf, tone: toneOf(Math.sign(ref - base), m.higherIsBetter),
    });
  }

  const wk = weekdaySeasonality(past);
  if (wk.ok && wk.strength >= 0.25 && wk.best !== wk.worst) {
    const spread = (wk.effects[wk.best] ?? 0) - (wk.effects[wk.worst] ?? 0);
    add({
      id: `semana:${m.id}`, type: 'semana', metricIds: [m.id], title: `${m.label} ao longo da semana`,
      text: `${m.label}: valores mais altos ${weekdayPlural(wk.best)} (${v(wk.mean + (wk.effects[wk.best] ?? 0))}) e mais baixos ${weekdayPlural(wk.worst)} (${v(wk.mean + (wk.effects[wk.worst] ?? 0))}).`,
      magnitude: clamp01(spread / Math.max(Math.abs(wk.mean), 1e-9)), confidence: clamp01(wk.strength * 1.5), tone: 'neutro',
    });
  }

  if (s.goal != null && Number.isFinite(s.goal)) {
    const goal = s.goal;
    const higher = m.higherIsBetter !== false;
    const today = m.daily === 'sum' ? goalForecastToday(s.raw, goal, { now }) : null;
    if (today && today.ok && higher) {
      add({
        id: `objectivo:${m.id}`, type: 'objectivo', metricIds: [m.id], title: `Objectivo de ${m.label.toLowerCase()} hoje`,
        text: `Hoje já leva ${v(today.soFar)} de ${m.label.toLowerCase()}. Ao ritmo habitual chega a cerca de ${v(today.projected)}: probabilidade de ${fmtPct(today.p)} de atingir ${v(goal)}.`,
        magnitude: 0.6, confidence: clamp01(today.n / 28), tone: today.p >= 0.5 ? 'bom' : 'mau',
      });
    } else {
      const gp = goalProbability(past, goal, { higherIsBetter: higher, now });
      if (gp.ok) {
        add({
          id: `objectivo:${m.id}`, type: 'objectivo', metricIds: [m.id], title: `Objectivo de ${m.label.toLowerCase()} hoje`,
          text: `Probabilidade de ${fmtPct(gp.p)} de atingir ${v(goal)} hoje (entre ${fmtPct(gp.lo)} e ${fmtPct(gp.hi)}), pelo histórico de ${gp.n} dias.`,
          magnitude: 0.6, confidence: clamp01(1 - (gp.hi - gp.lo)), tone: gp.p >= 0.5 ? 'bom' : 'mau',
        });
      }
    }
  }
  return out;
}

/**
 * Relações entre métricas (mesmo dia ou dia seguinte). Para não ver padrões no acaso, o limiar de p
 * divide 0,05 pelo número de pares comparados, e a relação tem de ser pelo menos moderada.
 */
export function correlationInsights(series: SeriesInput[], now: number): Insight[] {
  const usable = series.filter((s) => s.daily.length >= 14);
  const pairs: [SeriesInput, SeriesInput][] = [];
  for (let i = 0; i < usable.length; i++) for (let j = i + 1; j < usable.length; j++) pairs.push([usable[i], usable[j]]);
  if (!pairs.length) return [];
  const alpha = 0.05 / (pairs.length * 2);
  const out: Insight[] = [];
  for (const [a, b] of pairs) {
    let best: (ReturnType<typeof correlate> & { ok: true }) | null = null;
    for (const lag of [0, 1]) {
      const c = correlate(lastDays(a.daily, 90, now), lastDays(b.daily, 90, now), { lag });
      if (c.ok && (!best || Math.abs(c.rho) > Math.abs(best.rho))) best = c;
    }
    if (!best || best.p >= alpha || best.strength === 'fraca') continue;
    const la = a.metric.label.toLowerCase(), lb = b.metric.label.toLowerCase();
    const when = best.lag === 1 ? 'no dia seguinte, ' : '';
    out.push({
      id: `correlacao:${[a.metric.id, b.metric.id].sort().join('|')}`, type: 'correlacao', metricIds: [a.metric.id, b.metric.id],
      title: `${capitalise(la)} e ${lb}`,
      text: `Nos dias com valores mais altos de ${la}, ${when}os valores de ${lb} tendem a ser mais ${best.rho > 0 ? 'altos' : 'baixos'} (relação ${best.strength}, ${best.n} dias, Spearman ${fmtNumber(best.rho, 2)}). ${CORRELATION_CAUTION}`,
      magnitude: clamp01(Math.abs(best.rho)), confidence: clamp01(1 - best.p / alpha), tone: 'neutro', score: 0, at: now,
    });
  }
  return out;
}

/** Ordena por tamanho x confiança x peso do tipo, tira dispensadas e repetidas, no máximo perMetric por métrica. */
export function rankInsights(list: Insight[], weights: Partial<Record<InsightType, number>>, hidden: Set<string>, o: { limit?: number; perMetric?: number; minScore?: number } = {}): Insight[] {
  const seen = new Set<string>();
  const perMetric = new Map<string, number>();
  const scored = list
    .filter((i) => !hidden.has(i.id))
    .map((i) => ({ ...i, score: i.magnitude * (0.25 + 0.75 * i.confidence) * (weights[i.type] ?? 1) }))
    .filter((i) => i.score >= (o.minScore ?? 0.02))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const out: Insight[] = [];
  for (const i of scored) {
    if (seen.has(i.id)) continue;
    if (i.type !== 'correlacao' && i.metricIds.some((m) => (perMetric.get(m) ?? 0) >= (o.perMetric ?? 2))) continue;
    seen.add(i.id);
    if (i.type !== 'correlacao') i.metricIds.forEach((m) => perMetric.set(m, (perMetric.get(m) ?? 0) + 1));
    out.push(i);
    if (out.length >= (o.limit ?? 12)) break;
  }
  return out;
}

/** Todas as leituras, ordenadas. */
export function buildInsights(series: SeriesInput[], feedback: FeedbackRow[], now: number, o: { limit?: number } = {}): Insight[] {
  const all = [...series.flatMap((s) => insightsFor(s, now)), ...correlationInsights(series, now)];
  return rankInsights(all, typeWeights(feedback, now), hiddenIds(feedback, now), o);
}

// ======================================================================= reescrita pelo modelo local (validação pura)

const NUM = /\d+(?:[ \u00a0]\d{3})*(?:,\d+)?/g;
/** Números de um texto, normalizados ("8 500" e "8500" contam igual). */
export const numbersIn = (s: string) => (s.match(NUM) ?? []).map((n) => n.replace(/[ \u00a0]/g, ''));

/**
 * Aceita a frase do modelo só se: não estiver vazia nem muito mais longa, não tiver números que não estão
 * no original, não tiver travessões nem aspas angulares, e mantiver o aviso de que correlação não é causa.
 * Devolve a frase limpa, ou null para ficar com o texto original.
 */
export function safeRewrite(original: string, candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  let c = candidate.trim().replace(/^["']|["']$/g, '').replace(/\s+/g, ' ');
  if (!c || c.length > original.length * 1.6 + 40 || c.length < 20) return null;
  if (/[\u2013\u2014\u00b7\u00ab\u00bb]/.test(c)) return null;
  const allowed = new Set(numbersIn(original));
  if (numbersIn(c).some((n) => !allowed.has(n))) return null;
  if (original.includes(CORRELATION_CAUTION) && !/n[ãa]o quer dizer causa|n[ãa]o (é|significa) causa/i.test(c)) c = `${c} ${CORRELATION_CAUTION}`;
  return c;
}

// ======================================================================= objectivos

const GOALS_KEY = 'dados:objectivos';
let goalsCache: Record<string, number> | null = null;

/** Objectivos definidos pela pessoa no ecrã Dados (por métrica). */
export async function getGoals(): Promise<Record<string, number>> {
  if (!goalsCache) goalsCache = await load<Record<string, number>>(GOALS_KEY, {});
  return { ...goalsCache };
}
export async function setGoal(metricId: string, value: number | null) {
  const g = await getGoals();
  if (value == null || !Number.isFinite(value)) delete g[metricId]; else g[metricId] = value;
  goalsCache = g;
  await save(GOALS_KEY, g);
  await save(CACHE_KEY, null);
}
/** Objectivo de uma métrica: o da pessoa, ou o que a app indicar no registo (campo opcional goal). */
export function goalOf(m: Metric, goals: Record<string, number>): number | null {
  if (goals[m.id] != null) return goals[m.id];
  const g = (m as Metric & { goal?: number | (() => number | null) }).goal;
  try { const v = typeof g === 'function' ? g() : g; return typeof v === 'number' && Number.isFinite(v) ? v : null; } catch { return null; }
}

// ======================================================================= leitura, cache diária e registo do que a pessoa faz

export type LoadedSeries = SeriesInput & { metric: Metric };

/** Lê todas as métricas registadas (nunca lança erro). */
export async function loadSeries(days = 120): Promise<LoadedSeries[]> {
  const goals = await getGoals();
  const out: LoadedSeries[] = [];
  for (const m of listMetrics()) {
    const raw = await readMetric(m.id, days);
    out.push({ metric: m, raw, daily: aggregateDaily(raw, m.daily), goal: goalOf(m, goals) });
  }
  return out;
}

export async function feedbackRows(days = 120): Promise<FeedbackRow[]> {
  return safeAll<FeedbackRow>('select at, insight, type, action from dados_feedback where at >= ? order by at desc limit 2000', [Date.now() - days * DAY]);
}

/** Regista que a pessoa abriu ou dispensou uma leitura. */
export async function recordInsightFeedback(i: Pick<Insight, 'id' | 'type'>, action: 'aberto' | 'dispensado') {
  await safeRun('insert into dados_feedback (at, insight, type, action) values (?, ?, ?, ?)', [Date.now(), i.id, i.type, action]);
  if (action === 'dispensado') await save(CACHE_KEY, null);
}

/** Apaga o que foi aprendido com as leituras abertas e dispensadas. */
export async function clearInsightFeedback() {
  await safeRun('delete from dados_feedback');
  await save(CACHE_KEY, null);
}

const CACHE_KEY = 'dados:leituras';
const REWRITE_KEY = 'dados:reescritas';
type Cache = { day: number; sig: string; list: Insight[] };

/** Leituras de hoje: da cache se já foram calculadas hoje com as mesmas métricas, senão calculadas agora. */
export async function getInsights(o: { force?: boolean; now?: number } = {}): Promise<{ list: Insight[]; fromCache: boolean; series: LoadedSeries[] }> {
  const now = o.now ?? Date.now();
  const series = await loadSeries();
  const sig = series.map((s) => `${s.metric.id}:${s.goal ?? ''}`).sort().join(',');
  const day = startOfDay(now);
  if (!o.force) {
    const c = await load<Cache | null>(CACHE_KEY, null);
    if (c && c.day === day && c.sig === sig && Array.isArray(c.list)) return { list: c.list, fromCache: true, series };
  }
  const list = buildInsights(series, await feedbackRows(), now);
  await save<Cache>(CACHE_KEY, { day, sig, list });
  return { list, fromCache: false, series };
}

/**
 * Com o modelo local pronto, reescreve as n primeiras leituras de forma mais natural, sem acrescentar factos.
 * Sem modelo, ou se a frase do modelo não passar na validação, fica o texto original.
 */
export async function rewriteInsights(list: Insight[], n = 3): Promise<Insight[]> {
  let ready = false;
  try { ready = (await refreshLlm()).status === 'ready'; } catch {}
  if (!ready) return list;
  const memo = await load<Record<string, string>>(REWRITE_KEY, {});
  const out = [...list];
  for (let k = 0; k < Math.min(n, out.length); k++) {
    const i = out[k];
    let text: string | null = memo[i.text] ?? null;
    if (!text) {
      try {
        const reply = await chat([
          { role: 'system', content: 'Reescreve a frase em português europeu, com a ortografia anterior ao Acordo de 1990, de forma natural e curta. Usa só os factos e os números da frase. Não acrescentes conselhos, causas nem números novos. Sem travessões. Responde só com a frase.' },
          { role: 'user', content: i.text },
        ], undefined, { maxTokens: 120, temperature: 0.2 });
        text = safeRewrite(i.text, reply);
      } catch { text = null; }
      if (text) memo[i.text] = text;
    }
    if (text) out[k] = { ...i, text, byModel: true };
  }
  const keys = Object.keys(memo);
  if (keys.length > 100) for (const kk of keys.slice(0, keys.length - 100)) delete memo[kk];
  await save(REWRITE_KEY, memo);
  return out;
}

export type InsightsState = { status: 'loading' | 'ready' | 'error'; list: Insight[]; series: LoadedSeries[]; error: string | null };

/** Leituras para o ecrã: calcula ao abrir, volta a calcular quando as métricas mudam. */
export function useInsights() {
  const [st, setSt] = useState<InsightsState>({ status: 'loading', list: [], series: [], error: null });
  const alive = useRef(true);
  const run = useCallback(async (force = false) => {
    try {
      const r = await getInsights({ force });
      if (!alive.current) return;
      setSt({ status: 'ready', list: r.list, series: r.series, error: null });
      const rewritten = await rewriteInsights(r.list);
      if (alive.current && rewritten.some((x) => x.byModel)) setSt((s) => ({ ...s, list: rewritten }));
    } catch (e) {
      if (alive.current) setSt((s) => ({ ...s, status: 'error', error: e instanceof Error ? e.message : 'Erro desconhecido' }));
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    run().catch(() => {});
    const off = onMetricsChange(() => { run().catch(() => {}); });
    return () => { alive.current = false; off(); };
  }, [run]);
  const dismiss = useCallback(async (i: Insight) => {
    setSt((s) => ({ ...s, list: s.list.filter((x) => x.id !== i.id) }));
    await recordInsightFeedback(i, 'dispensado');
  }, []);
  const open = useCallback((i: Insight) => { recordInsightFeedback(i, 'aberto').catch(() => {}); }, []);
  return { ...st, refresh: () => run(true), dismiss, open };
}
