/*
 * Lógica pura do Saúde Hoje: junta o Jejum, o Treino, o Bem-estar e as Calorias num só dia.
 * Pontuação do dia (com pesos que se renormalizam quando falta um dado), linha do tempo, regras entre apps,
 * plano do dia sem modelo, factos para o modelo local, semana e séries para o registo de métricas.
 * Sem React, sem módulos nativos e sem armazenamento: testada em __tests__/saude-hoje.test.ts.
 *
 * Segurança: com a pergunta de perturbação do comportamento alimentar marcada no Jejum, não há pontuação,
 * sequências nem metas de calorias, e nada sugere jejuns mais longos. Textos prudentes, sem diagnósticos.
 */
import {
  HOUR, STAGES, bestStartHour, dayKey, fmtHours, fmtTime, hoursBetween, isComplete, mayOfferPlans, shiftDay, snapshot, usualStartMinute,
  type Active, type Fast, type Flags, type Plan, type WaterLog,
} from '../fasting/logic';
import { tSaude } from '../i18n';

export { dayKey, shiftDay } from '../fasting/logic';

// ---------------------------------------------------------------- tipos de entrada

export type NightLite = { day: string; bed: number; wake: number; quality: number };
export type MoodLite = { day: string; at: number; mood: number };
export type SessionLite = { startedAt: number; endedAt?: number; name: string; sets?: number };
export type CircuitLite = { at: string; minutes: number };
export type MealLite = { at: number; day: string; kind: string; kcal: number };
export type RoutineItemLite = { sets: number; reps: number; seconds: number; rest: number; kind: 'forca' | 'tempo' | 'cardio' };
export type RoutineLite = { name: string; items: RoutineItemLite[] };
export type HcDayLite = { steps?: number; sleepMin?: number; exerciseMin?: number; waterMl?: number; weightKg?: number };
export type BodyLite = { date: string; kg: number };

/** O que cada parte do Saúde Hoje pode mostrar, a partir das respostas de segurança do Jejum e das preferências das Calorias. */
export type Safety = {
  /** A pergunta de segurança do Jejum foi respondida. */
  fastingChecked: boolean;
  /** O Jejum pode propor planos (pergunta respondida e nenhuma situação marcada). */
  fastingAllowed: boolean;
  /** Perturbação do comportamento alimentar marcada: sem pontuação, sequências nem metas de calorias. */
  ed: boolean;
  /** Pontuação do dia visível. */
  showScore: boolean;
  /** Calorias visíveis (a pessoa não escolheu registar sem números). */
  showKcal: boolean;
  /** Referência diária de calorias definida pela pessoa e visível. */
  kcalTarget: boolean;
};

export function safetyOf(o: { flags: Flags | null | undefined; checked: boolean; hideKcal: boolean; kcalReference: number | null }): Safety {
  const ed = !!o.flags?.eatingDisorder;
  const showKcal = !ed && !o.hideKcal;
  return {
    fastingChecked: !!o.checked,
    fastingAllowed: !!o.checked && mayOfferPlans(o.flags),
    ed,
    showScore: !ed,
    showKcal,
    kcalTarget: showKcal && typeof o.kcalReference === 'number' && o.kcalReference > 0,
  };
}

export type HubCtx = {
  now: number;
  safety: Safety;
  fasting: { active: Active | null; history: Fast[]; plan: Plan };
  water: { log: WaterLog; goal: number };
  /** Passos de hoje (o maior entre telefone e relógio), ou null sem leitura. */
  steps: { today: number | null; goal: number; source: 'telefone' | 'relógio' | null };
  workout: { sessions: SessionLite[]; circuits: CircuitLite[]; active: SessionLite | null; planned: RoutineLite | null };
  sleep: { nights: NightLite[]; goal: number; bedtime: number };
  moods: MoodLite[];
  /** Refeições do diário das Calorias; null quando o diário não abriu. */
  meals: MealLite[] | null;
  kcalReference: number | null;
  hcDays: Record<string, HcDayLite>;
  body: BodyLite[];
};

// ---------------------------------------------------------------- formatação

const p2 = (n: number) => String(n).padStart(2, '0');
export const fmtClockMin = (min: number) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`; };
export const fmtDuration = (min: number) => { const h = Math.floor(min / 60); const m = Math.round(min % 60); return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`; };
export const fmtMl = (ml: number) => (ml >= 1000 ? `${(Math.round(ml / 10) / 100).toString().replace('.', ',')} l` : `${Math.round(ml)} ml`);
const fmtInt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const MOOD_NAMES = ['Muito mal', 'Mal', 'Normal', 'Bem', 'Muito bem'];
export const moodName = (m: number) => MOOD_NAMES[Math.round(m) - 1] ?? 'Sem registo';

/** Meio-dia local de um dia AAAA-MM-DD, para pontos diários. */
export function noonOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12).getTime();
}
/** Início (00:00) do dia de um instante. */
export function startOfDay(ms: number): number { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
/** Os últimos n dias, mais antigos primeiro, terminando em `end` (AAAA-MM-DD). */
export const lastDays = (end: string, n: number) => Array.from({ length: n }, (_, i) => shiftDay(end, n - 1 - i));

// ---------------------------------------------------------------- dados do dia

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const sessionMin = (s: SessionLite, now: number) => Math.max(1, Math.round(((s.endedAt ?? now) - s.startedAt) / 60000));

/** Água registada num dia: o maior entre o Bem-estar e o Health Connect (o FDAIE escreve lá o mesmo registo). */
export function waterOn(ctx: Pick<HubCtx, 'water' | 'hcDays'>, day: string): number {
  const local = (ctx.water.log?.[day] ?? []).reduce((a, b) => a + (Number(b) || 0), 0);
  const hc = ctx.hcDays?.[day]?.waterMl;
  return Math.max(local, finite(hc) ? hc : 0);
}

/** Minutos de treino num dia: treinos registados, circuitos e o treino em curso; o Health Connect só quando é maior. */
export function workoutMinOn(ctx: Pick<HubCtx, 'workout' | 'hcDays' | 'now'>, day: string): number {
  let m = 0;
  for (const s of ctx.workout.sessions) if (dayKey(s.startedAt) === day) m += sessionMin(s, ctx.now);
  for (const c of ctx.workout.circuits) { const t = Date.parse(c.at); if (Number.isFinite(t) && dayKey(t) === day) m += Math.max(0, c.minutes || 0); }
  const a = ctx.workout.active;
  if (a && dayKey(a.startedAt) === day) m += sessionMin(a, ctx.now);
  const hc = ctx.hcDays?.[day]?.exerciseMin;
  return Math.max(m, finite(hc) ? Math.round(hc) : 0);
}

/** Sono da noite que acabou num dia (minutos): registo do Bem-estar ou, sem ele, o relógio. */
export function sleepOn(ctx: Pick<HubCtx, 'sleep' | 'hcDays'>, day: string): { min: number; quality: number | null; night: NightLite | null } | null {
  const n = ctx.sleep.nights.find((x) => x.day === day);
  if (n) return { min: nightMinutes(n.bed, n.wake), quality: finite(n.quality) ? n.quality : null, night: n };
  const hc = ctx.hcDays?.[day]?.sleepMin;
  return finite(hc) && hc > 0 ? { min: hc, quality: null, night: null } : null;
}
export const nightMinutes = (bed: number, wake: number) => ((wake - bed + 1440) % 1440) || 1440;

/** Sono da última noite: a que acabou hoje ou, sem registo, a de ontem. */
export function lastNight(ctx: Pick<HubCtx, 'sleep' | 'hcDays' | 'now'>) {
  const today = dayKey(ctx.now);
  return sleepOn(ctx, today) ?? sleepOn(ctx, shiftDay(today, 1));
}

/** Humor do dia: o último registo do dia (1 a 5), ou null. */
export function moodOn(ctx: Pick<HubCtx, 'moods'>, day: string): number | null {
  const list = ctx.moods.filter((m) => m.day === day && finite(m.mood)).sort((a, b) => b.at - a.at);
  return list.length ? list[0].mood : null;
}

export function mealsOn(ctx: Pick<HubCtx, 'meals'>, day: string): MealLite[] {
  return (ctx.meals ?? []).filter((m) => m.day === day).sort((a, b) => a.at - b.at);
}

/** Horas do maior jejum terminado no dia (como no gráfico do Jejum); hoje inclui o jejum em curso. */
export function fastHoursOn(ctx: Pick<HubCtx, 'fasting' | 'now'>, day: string): number {
  let h = 0;
  for (const f of ctx.fasting.history) if (dayKey(f.end) === day) h = Math.max(h, hoursBetween(f.start, f.end));
  const a = ctx.fasting.active;
  if (a && day === dayKey(ctx.now)) h = Math.max(h, hoursBetween(a.start, ctx.now));
  return h;
}

/** Passos de um dia passado: relógio ou histórico do telefone guardado; hoje usa a leitura actual. */
export function stepsOn(ctx: Pick<HubCtx, 'steps' | 'hcDays' | 'now'>, day: string, phoneHistory: Record<string, number> = {}): number | null {
  if (day === dayKey(ctx.now) && finite(ctx.steps.today) && ctx.steps.today > 0) return ctx.steps.today;
  const v = Math.max(finite(phoneHistory[day]) ? phoneHistory[day] : 0, finite(ctx.hcDays?.[day]?.steps) ? (ctx.hcDays[day].steps as number) : 0);
  return v > 0 ? v : null;
}

// ---------------------------------------------------------------- intensidade do treino

export type Intensity = 'leve' | 'moderado' | 'intenso';

/** Duração estimada de uma rotina, em minutos: tempo de cada série (3 s por repetição, ou o tempo marcado) mais descansos. */
export function routineMinutes(r: RoutineLite): number {
  let s = 0;
  for (const it of r.items) {
    const sets = Math.max(1, it.sets || 1);
    const work = it.kind === 'forca' ? Math.max(1, it.reps || 1) * 3 : Math.max(0, it.seconds || 0);
    s += sets * work + Math.max(0, sets - 1) * Math.max(0, it.rest || 0);
  }
  return Math.round(s / 60);
}

/** Intensidade estimada: exigente com 15 ou mais séries, cardio de 20 minutos ou mais, ou 45 minutos ou mais. */
export function routineIntensity(r: RoutineLite | null | undefined): Intensity | null {
  if (!r || !r.items.length) return null;
  const sets = r.items.reduce((a, it) => a + Math.max(1, it.sets || 1), 0);
  const longCardio = r.items.some((it) => it.kind === 'cardio' && (it.seconds || 0) * Math.max(1, it.sets || 1) >= 1200);
  const min = routineMinutes(r);
  if (sets >= 15 || longCardio || min >= 45) return 'intenso';
  if (sets >= 8 || min >= 25) return 'moderado';
  return 'leve';
}

// ---------------------------------------------------------------- pontuação do dia

export type ScorePartId = 'jejum' | 'movimento' | 'agua' | 'sono' | 'humor' | 'calorias';
/** Pesos de base. Quando falta um dado, a parte sai da conta e as restantes renormalizam-se. */
export const WEIGHTS: Record<ScorePartId, number> = { jejum: 20, movimento: 25, agua: 15, sono: 20, humor: 10, calorias: 10 };
export const PART_LABEL: Record<ScorePartId, string> = { jejum: 'Jejum', movimento: 'Movimento', agua: 'Água', sono: 'Sono', humor: 'Humor', calorias: 'Calorias' };
/** Minutos de treino que valem o movimento completo do dia. */
export const MOVE_MIN = 30;

export type ScorePart = {
  id: ScorePartId;
  label: string;
  /** Progresso de 0 a 1. */
  value: number;
  /** Peso de base. */
  weight: number;
  /** Peso depois de renormalizar (0 a 1, a soma é 1). */
  share: number;
  /** Pontos que esta parte dá ao total (0 a 100). */
  points: number;
  detail: string;
};
export type ScoreMissing = { id: ScorePartId; label: string; reason: string };
export type Score = { score: number | null; parts: ScorePart[]; missing: ScoreMissing[] };

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

/**
 * Pontuação de 0 a 100 com os dados da própria pessoa. Cada parte só entra com dados de hoje (ou, na água, com o
 * registo em uso nos últimos dias); sem ela, o peso redistribui-se. Com a perturbação alimentar marcada devolve null.
 */
export function dayScore(ctx: HubCtx): Score | null {
  if (!ctx.safety.showScore) return null;
  const today = dayKey(ctx.now);
  const raw: Omit<ScorePart, 'share' | 'points'>[] = [];
  const missing: ScoreMissing[] = [];
  const add = (id: ScorePartId, value: number, detail: string) => raw.push({ id, label: PART_LABEL[id], value: clamp01(value), weight: WEIGHTS[id], detail });
  const miss = (id: ScorePartId, reason: string) => missing.push({ id, label: PART_LABEL[id], reason });

  // Jejum: progresso do jejum em curso ou do maior jejum terminado hoje, face à meta do plano.
  if (ctx.safety.fastingAllowed) {
    const a = ctx.fasting.active;
    let best: { v: number; detail: string } | null = null;
    if (a && a.targetH > 0) {
      const h = hoursBetween(a.start, ctx.now);
      best = { v: h / a.targetH, detail: `Em curso: ${fmtHours(h)} de ${a.targetH} h.` };
    }
    for (const f of ctx.fasting.history) {
      if (dayKey(f.end) !== today || !(f.targetH > 0)) continue;
      const h = hoursBetween(f.start, f.end);
      const v = h / f.targetH;
      if (!best || v > best.v) best = { v, detail: `Terminado hoje: ${fmtHours(h)} de ${f.targetH} h.` };
    }
    if (best) add('jejum', best.v, best.detail);
    else miss('jejum', 'Sem jejum hoje.');
  } else miss('jejum', ctx.safety.fastingChecked ? 'O Jejum não está activo para si.' : 'O Jejum ainda não foi configurado.');

  // Movimento: o melhor entre os passos face à meta e os minutos de treino face a 30 minutos.
  const steps = finite(ctx.steps.today) && ctx.steps.today > 0 ? ctx.steps.today : null;
  const wmin = workoutMinOn(ctx, today);
  if (steps !== null || wmin > 0) {
    const sv = steps !== null ? steps / Math.max(1, ctx.steps.goal) : 0;
    const wv = wmin / MOVE_MIN;
    const bits = [steps !== null ? `${fmtInt(steps)} de ${fmtInt(ctx.steps.goal)} passos` : '', wmin > 0 ? `${wmin} min de treino` : ''].filter(Boolean);
    add('movimento', Math.max(sv, wv), `${bits.join(', ')}.`);
  } else miss('movimento', 'Sem passos nem treino registados hoje.');

  // Água: conta quando o registo está em uso (hoje ou nos 6 dias anteriores).
  const wToday = waterOn(ctx, today);
  const inUse = wToday > 0 || lastDays(shiftDay(today, 1), 6).some((d) => waterOn(ctx, d) > 0);
  if (inUse && ctx.water.goal > 0) add('agua', wToday / ctx.water.goal, `${fmtMl(wToday)} de ${fmtMl(ctx.water.goal)}.`);
  else miss('agua', 'O registo de água não está em uso.');

  // Sono da última noite face à meta.
  const sl = lastNight(ctx);
  if (sl && ctx.sleep.goal > 0) add('sono', sl.min / Math.max(60, ctx.sleep.goal), `${fmtDuration(sl.min)} de ${fmtDuration(ctx.sleep.goal)}.`);
  else miss('sono', 'Sem registo da última noite.');

  // Humor: peso pequeno e nunca abaixo de metade, para não penalizar um dia difícil.
  const mood = moodOn(ctx, today);
  if (mood !== null) add('humor', 0.5 + (Math.max(1, Math.min(5, mood)) - 1) / 8, `${moodName(mood)}.`);
  else miss('humor', 'Sem registo de humor hoje.');

  // Calorias: só com referência definida pela pessoa e refeições registadas hoje.
  if (ctx.safety.kcalTarget && ctx.kcalReference) {
    const meals = mealsOn(ctx, today);
    if (meals.length) {
      const kcal = meals.reduce((s, m) => s + (m.kcal || 0), 0);
      add('calorias', kcalValue(kcal, ctx.kcalReference), `Cerca de ${fmtInt(kcal)} de ${fmtInt(ctx.kcalReference)} kcal de referência.`);
    } else miss('calorias', 'Sem refeições registadas hoje.');
  } else miss('calorias', ctx.safety.showKcal ? 'Sem valor de referência definido nas Calorias.' : 'Calorias sem números, por escolha sua.');

  const total = raw.reduce((s, p) => s + p.weight, 0);
  if (!total) return { score: null, parts: [], missing };
  const parts: ScorePart[] = raw.map((p) => ({ ...p, share: p.weight / total, points: Math.round((p.weight / total) * p.value * 1000) / 10 }));
  const score = Math.round(parts.reduce((s, p) => s + p.share * p.value, 0) * 100);
  return { score, parts, missing };
}

/** Calorias face à referência: até 110% vale tudo; desce até zero aos 150%. Ficar abaixo não penaliza nem dá mais. */
export function kcalValue(kcal: number, reference: number): number {
  if (!(reference > 0)) return 0;
  const r = kcal / reference;
  if (r <= 1.1) return 1;
  if (r >= 1.5) return 0;
  return clamp01(Math.round((1 - (r - 1.1) / 0.4) * 1000) / 1000);
}

// ---------------------------------------------------------------- linha do tempo

export type TimelineKind = 'jejum' | 'fase' | 'refeicao' | 'agua' | 'treino' | 'sono' | 'humor';
export type TimelineItem = { id: string; at: number | null; kind: TimelineKind; title: string; detail?: string };

/** Acontecimentos de hoje por ordem. A água não tem hora no registo: fica numa linha do dia, no fim. */
export function timeline(ctx: HubCtx): TimelineItem[] {
  const today = dayKey(ctx.now);
  const from = startOfDay(ctx.now);
  const to = ctx.now;
  const inDay = (t: number) => t >= from && t <= to;
  const out: TimelineItem[] = [];

  // Sono: hora de acordar da noite que acabou hoje.
  const sl = sleepOn(ctx, today);
  if (sl?.night) {
    const wakeAt = from + sl.night.wake * 60000;
    if (wakeAt <= to) out.push({ id: 'acordar', at: wakeAt, kind: 'sono', get title() { return tSaude('hub_logic.acordou'); }, detail: `${fmtDuration(sl.min)} de sono` });
  } else if (sl) out.push({ id: 'sono-relogio', at: null, kind: 'sono', get title() { return tSaude('hub_logic.sono_ultima_noite'); }, detail: `${fmtDuration(sl.min)}, do relógio` });

  // Jejum: início, fases e fim. Com a pergunta de perturbação alimentar marcada, só início e fim.
  const fasts: (Fast | (Active & { id: string; end: null }))[] = [
    ...ctx.fasting.history.filter((f) => f.end >= from && f.start <= to),
    ...(ctx.fasting.active ? [{ ...ctx.fasting.active, id: 'activo', end: null }] : []),
  ];
  for (const f of fasts) {
    const end = f.end ?? ctx.now;
    if (inDay(f.start)) out.push({ id: `jejum-ini-${f.id}`, at: f.start, kind: 'jejum', get title() { return tSaude('hub_logic.comecou_jejum'); }, detail: `Meta de ${f.targetH} h` });
    if (ctx.safety.fastingAllowed) {
      for (const st of STAGES) {
        if (st.from <= 0 || st.from > f.targetH) continue;
        const at = f.start + st.from * HOUR;
        if (at <= end && inDay(at)) out.push({ id: `fase-${f.id}-${st.id}`, at, kind: 'fase', title: `Fase: ${st.title.toLowerCase()}`, detail: `${st.from} h de jejum` });
      }
    }
    if (f.end !== null && inDay(f.end)) {
      const h = hoursBetween(f.start, f.end);
      out.push({ id: `jejum-fim-${f.id}`, at: f.end, kind: 'jejum', get title() { return tSaude('hub_logic.terminou_jejum'); }, detail: `${fmtHours(h)}${isComplete(f as Fast) ? ', meta cumprida' : ''}` });
    }
  }

  for (const m of mealsOn(ctx, today)) {
    if (!inDay(m.at)) continue;
    out.push({ id: `refeicao-${m.at}`, at: m.at, kind: 'refeicao', title: MEAL_LABEL[m.kind] ?? 'Refeição', detail: ctx.safety.showKcal && m.kcal > 0 ? `Cerca de ${fmtInt(m.kcal)} kcal` : undefined });
  }

  for (const s of ctx.workout.sessions) {
    if (!inDay(s.startedAt)) continue;
    out.push({ id: `treino-${s.startedAt}`, at: s.startedAt, kind: 'treino', title: s.name || 'Treino', detail: `${sessionMin(s, ctx.now)} min` });
  }
  for (const c of ctx.workout.circuits) {
    const t = Date.parse(c.at);
    if (Number.isFinite(t) && inDay(t)) out.push({ id: `circuito-${t}`, at: t, kind: 'treino', get title() { return tSaude('hub_logic.circuito_guiado'); }, detail: `${c.minutes} min` });
  }
  const a = ctx.workout.active;
  if (a && inDay(a.startedAt)) out.push({ id: 'treino-activo', at: a.startedAt, kind: 'treino', title: `${a.name || 'Treino'}, em curso`, detail: `${sessionMin(a, ctx.now)} min até agora` });

  for (const m of ctx.moods) {
    if (m.day !== today || !inDay(m.at)) continue;
    out.push({ id: `humor-${m.at}`, at: m.at, kind: 'humor', title: `Humor: ${moodName(m.mood).toLowerCase()}` });
  }

  const sorted = out.sort((x, y) => (x.at ?? Infinity) - (y.at ?? Infinity));
  const glasses = (ctx.water.log?.[today] ?? []).filter((v) => Number(v) > 0).length;
  const ml = waterOn(ctx, today);
  if (ml > 0) sorted.push({ id: 'agua', at: null, kind: 'agua', get title() { return tSaude('hub_logic.agua_ao_longo_dia'); }, detail: glasses ? `${fmtMl(ml)} em ${plural(glasses, 'registo', 'registos')}` : fmtMl(ml) });
  return sorted;
}

export const MEAL_LABEL: Record<string, string> = { 'pequeno-almoco': 'Pequeno-almoço', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar', outro: 'Refeição' };

// ---------------------------------------------------------------- regras entre apps

export type AdviceAction = { label: string; go?: { module: string; screen?: string; params?: Record<string, unknown> }; do?: 'agua' | 'terminar-jejum' };
export type Advice = { id: string; title: string; text: string; tone: 'cuidado' | 'info'; action?: AdviceAction };

/** Horas a partir das quais um jejum conta como longo para as regras de treino. */
export const LONG_FAST_H = 14;

/** Fracção da água do dia que faz sentido ter bebido a esta hora (das 8:00 às 20:00). */
export function expectedWaterFraction(now: number): number {
  const d = new Date(now);
  const h = d.getHours() + d.getMinutes() / 60;
  return clamp01((h - 8) / 12);
}

/** Sono curto: menos de 6 horas, menos de três quartos da meta, ou qualidade má ou muito má. */
export function poorSleep(ctx: HubCtx): { min: number; quality: number | null } | null {
  const sl = lastNight(ctx);
  if (!sl) return null;
  const short = sl.min < 360 || (ctx.sleep.goal > 0 && sl.min < ctx.sleep.goal * 0.75);
  const bad = sl.quality !== null && sl.quality <= 2;
  return short || bad ? { min: sl.min, quality: sl.quality } : null;
}

export type FastWindowHint = { startMin: number; endMin: number; reason: string };

/** Melhor janela para começar o jejum, pelo próprio histórico (faixa que mais chega à meta, ou a hora habitual). */
export function bestWindow(history: Fast[], plan: Plan, now: number): FastWindowHint | null {
  const recent = history.filter((f) => f.end >= now - 30 * 24 * HOUR);
  const best = bestStartHour(recent);
  const fastMin = Math.round(plan.fastHours * 60);
  if (best) {
    const startMin = (best.hour * 60 + 60) % 1440;
    return { startMin, endMin: (startMin + fastMin) % 1440, reason: `Os jejuns que começou entre as ${p2(best.hour)}:00 e as ${p2((best.hour + 2) % 24)}:00 foram os que mais chegaram à meta (${best.done} de ${best.count}).` };
  }
  const usual = usualStartMinute(history);
  if (usual !== null) return { startMin: usual, endMin: (usual + fastMin) % 1440, reason: `É a hora a que costuma começar.` };
  return null;
}

/** Treino feito hoje (registado ou circuito, 10 minutos ou mais, sem contar o que está em curso). */
export function workedOutToday(ctx: HubCtx): number {
  const today = dayKey(ctx.now);
  return workoutMinOn({ ...ctx, workout: { ...ctx.workout, active: null } }, today);
}

/** Regras que cruzam as apps, por ordem de prioridade. Textos prudentes e sem culpa. */
export function rules(ctx: HubCtx): Advice[] {
  const out: Advice[] = [];
  const now = ctx.now;
  const today = dayKey(now);
  const a = ctx.safety.fastingAllowed ? ctx.fasting.active : null;
  const sn = a ? snapshot(a, now) : null;
  const done = workedOutToday(ctx);
  const planned = ctx.workout.planned;
  const intensity = routineIntensity(planned);
  const sleep = poorSleep(ctx);

  if (a && sn && sn.elapsedH > 24) {
    out.push({ id: 'jejum-24h', tone: 'cuidado', get title() { return tSaude('hub_logic.jejum_mais_24_horas'); },
      text: 'Jejuns longos devem ser feitos com acompanhamento de um profissional de saúde. Se sentir tonturas, fraqueza ou mal-estar, termine o jejum.',
      action: { get label() { return tSaude('hub_logic.terminar_jejum'); }, do: 'terminar-jejum' } });
  }

  if (a && sn && sn.elapsedH >= LONG_FAST_H && (ctx.workout.active || (planned && intensity === 'intenso' && done < 10))) {
    const what = ctx.workout.active ? `o treino em curso (${ctx.workout.active.name})` : `o treino previsto (${planned!.name})`;
    out.push({ id: 'treino-jejum-longo', tone: 'cuidado', get title() { return tSaude('hub_logic.treino_exigente_durante_jejum'); },
      text: `Leva ${fmtHours(sn.elapsedH)} de jejum. Para ${what}, prefira uma versão mais leve, ou termine o jejum e coma antes de treinar. Se sentir tonturas, pare.`,
      action: { get label() { return tSaude('hub_logic.ver_treino'); }, go: { module: 'workout', screen: ctx.workout.active ? 'agora' : 'index' } } });
  }

  if (a && sn && sn.reached && sn.elapsedH <= 24) {
    out.push({ id: 'meta-jejum', tone: 'info', get title() { return tSaude('hub_logic.meta_jejum_cumprida'); },
      text: 'Pode terminar quando quiser, com uma refeição equilibrada e sem pressa. Não é preciso ir além do plano.',
      action: { get label() { return tSaude('hub_logic.terminar_jejum'); }, do: 'terminar-jejum' } });
  }

  const fastingDay = ctx.safety.fastingAllowed && (!!ctx.fasting.active || ctx.fasting.history.some((f) => dayKey(f.end) === today));
  if (fastingDay && ctx.water.goal > 0) {
    const exp = expectedWaterFraction(now);
    const w = waterOn(ctx, today);
    if (exp >= 0.25 && w < ctx.water.goal * exp * 0.5) {
      out.push({ id: 'agua-jejum', tone: 'info', get title() { return tSaude('hub_logic.agua_num_dia_jejum'); },
        text: `Leva ${fmtMl(w)} de ${fmtMl(ctx.water.goal)}. Água, chá e café sem açúcar não quebram o jejum e ajudam a passar melhor as horas sem comer.`,
        action: { get label() { return tSaude('hub_logic.agua_250_ml'); }, do: 'agua' } });
    }
  }

  if (sleep) {
    const parts = ['um treino moderado ou uma caminhada'];
    if (ctx.safety.fastingAllowed) parts.push('um jejum mais curto, que é igualmente válido');
    out.push({ id: 'sono-curto', tone: 'info', get title() { return tSaude('hub_logic.noite_curta_plano_mais'); },
      text: `Dormiu ${fmtDuration(sleep.min)}${sleep.quality !== null && sleep.quality <= 2 ? ', com pouca qualidade' : ''}. Hoje faz sentido ${parts.join(' e ')}. Tente deitar-se por volta das ${fmtClockMin(ctx.sleep.bedtime)}.` });
  }

  if (!ctx.safety.ed && done >= 10) {
    out.push({ id: 'proteina', tone: 'info', get title() { return tSaude('hub_logic.depois_treino'); },
      text: ctx.safety.fastingAllowed && ctx.fasting.active
        ? 'Quando abrir a janela de refeições, inclua uma fonte de proteína, como ovos, peixe, frango, feijão ou iogurte, para ajudar a recuperação.'
        : 'Na próxima refeição, inclua uma fonte de proteína, como ovos, peixe, frango, feijão ou iogurte, para ajudar a recuperação.',
      action: { get label() { return tSaude('hub_logic.registar_refeicao'); }, go: { module: 'calories' } } });
  }

  if (ctx.safety.fastingAllowed && !ctx.fasting.active) {
    const win = bestWindow(ctx.fasting.history, ctx.fasting.plan, now);
    if (win) {
      out.push({ id: 'melhor-janela', tone: 'info', get title() { return tSaude('hub_logic.sua_melhor_janela_jejum'); },
        text: `Começar por volta das ${fmtClockMin(win.startMin)} e terminar por volta das ${fmtClockMin(win.endMin)}, com o plano ${ctx.fasting.plan.name}. ${win.reason}`,
        action: { get label() { return tSaude('hub_logic.abrir_jejum'); }, go: { module: 'fasting' } } });
    }
  }

  const wd = new Date(now).getDay();
  if (wd === 0 || wd === 1) {
    const lines = weekReview(ctx);
    if (lines.length) out.push({ id: 'revisao-semanal', tone: 'info', get title() { return tSaude('hub_logic.revisao_semana'); }, text: lines.join(' ') });
  }
  return out;
}

// ---------------------------------------------------------------- plano do dia sem modelo

export type PlanLine = { id: 'jejum' | 'agua' | 'movimento' | 'refeicoes' | 'sono' | 'humor'; text: string };

/** Plano de hoje feito por regras, com os dados das quatro apps. Nunca propõe jejuns além do plano. */
export function dayPlan(ctx: HubCtx): PlanLine[] {
  const out: PlanLine[] = [];
  const now = ctx.now;
  const today = dayKey(now);
  const sleep = poorSleep(ctx);
  const done = workedOutToday(ctx);

  if (ctx.safety.fastingAllowed) {
    const a = ctx.fasting.active;
    if (a) {
      const sn = snapshot(a, now);
      out.push({ id: 'jejum', text: sn.reached
        ? `Jejum: meta cumprida (${fmtHours(sn.elapsedH)}). Termine quando quiser, com uma refeição equilibrada.`
        : `Jejum: ${fmtHours(sn.elapsedH)} de ${a.targetH} h, meta às ${fmtTime(sn.goalAt)}. Terminar antes é sempre uma opção válida.` });
    } else {
      const win = bestWindow(ctx.fasting.history, ctx.fasting.plan, now);
      out.push({ id: 'jejum', text: win
        ? `Jejum: plano ${ctx.fasting.plan.name}, começar por volta das ${fmtClockMin(win.startMin)}.${sleep ? ' Depois de uma noite curta, um jejum mais curto é igualmente válido.' : ''}`
        : `Jejum: plano ${ctx.fasting.plan.name}. Começar depois do jantar faz coincidir a maior parte do jejum com o sono.` });
    }
  }

  const w = waterOn(ctx, today);
  const left = Math.max(0, ctx.water.goal - w);
  out.push({ id: 'agua', text: left > 0 ? `Água: faltam ${fmtMl(left)}. Um copo a cada hora ou duas chega.` : 'Água: meta de hoje cumprida.' });

  const planned = ctx.workout.planned;
  const intensity = routineIntensity(planned);
  const longFast = ctx.safety.fastingAllowed && ctx.fasting.active && hoursBetween(ctx.fasting.active.start, now) >= LONG_FAST_H;
  if (ctx.workout.active) out.push({ id: 'movimento', text: `Treino: ${ctx.workout.active.name} em curso. Beba água entre as séries.` });
  else if (done >= 10) out.push({ id: 'movimento', text: `Treino: ${done} min feitos hoje. O resto do dia pode ser de descanso activo.` });
  else if (planned) {
    const adapt = longFast && intensity === 'intenso' ? ' Com o jejum longo, faça uma versão mais leve ou treine depois de comer.' : sleep ? ' Com pouco sono, faça uma versão mais leve.' : '';
    out.push({ id: 'movimento', text: `Treino: previsto ${planned.name}${intensity === 'intenso' ? ', exigente' : ''}.${adapt}` });
  } else {
    const s = finite(ctx.steps.today) && ctx.steps.today > 0 ? ctx.steps.today : null;
    out.push({ id: 'movimento', text: s !== null && s >= ctx.steps.goal ? 'Movimento: meta de passos cumprida.' : `Movimento: uma caminhada de 20 a 30 minutos${s !== null ? `; leva ${fmtInt(s)} de ${fmtInt(ctx.steps.goal)} passos` : ''}.` });
  }

  if (!ctx.safety.ed && done >= 10) out.push({ id: 'refeicoes', text: 'Refeições: inclua proteína na próxima refeição, para a recuperação do treino.' });
  else if (ctx.safety.ed) out.push({ id: 'refeicoes', text: 'Refeições: refeições regulares, ao seu ritmo. Se precisar de apoio, fale com um profissional de saúde.' });

  out.push({ id: 'sono', text: `Sono: deitar por volta das ${fmtClockMin(ctx.sleep.bedtime)}, para ${fmtDuration(ctx.sleep.goal)} de sono.` });
  if (moodOn(ctx, today) === null) out.push({ id: 'humor', text: 'Humor: registe como se sente, leva menos de um minuto.' });
  return out;
}

// ---------------------------------------------------------------- semana

export type WeekDay = { day: string; fastH: number; workoutMin: number; waterMl: number; sleepH: number | null; steps: number | null; mood: number | null };

/** Sete dias (ou n), mais antigos primeiro, terminando em `end`. */
export function weekSeries(ctx: HubCtx, end = dayKey(ctx.now), n = 7, phoneSteps: Record<string, number> = {}): WeekDay[] {
  return lastDays(end, n).map((day) => {
    const sl = sleepOn(ctx, day);
    return {
      day,
      fastH: ctx.safety.fastingAllowed ? fastHoursOn(ctx, day) : 0,
      workoutMin: workoutMinOn(ctx, day),
      waterMl: waterOn(ctx, day),
      sleepH: sl ? sl.min / 60 : null,
      steps: stepsOn(ctx, day, phoneSteps),
      mood: moodOn(ctx, day),
    };
  });
}

const sumOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const meanOf = (xs: (number | null)[]) => { const v = xs.filter(finite); return v.length ? sumOf(v) / v.length : null; };

/** Revisão dos últimos 7 dias. Compara com a semana anterior só para assinalar o que aumentou; nunca culpa. */
export function weekReview(ctx: HubCtx, phoneSteps: Record<string, number> = {}): string[] {
  const today = dayKey(ctx.now);
  const now = weekSeries(ctx, today, 7, phoneSteps);
  const before = weekSeries(ctx, shiftDay(today, 7), 7, phoneSteps);
  const lines: string[] = [];
  if (ctx.safety.fastingAllowed) {
    const list = ctx.fasting.history.filter((f) => dayKey(f.end) >= now[0].day && dayKey(f.end) <= today);
    if (list.length) {
      const h = sumOf(list.map((f) => hoursBetween(f.start, f.end)));
      lines.push(`Jejum: ${plural(list.length, 'jejum', 'jejuns')}, ${fmtHours(h)} no total.`);
    }
  }
  const wm = sumOf(now.map((d) => d.workoutMin));
  const wmBefore = sumOf(before.map((d) => d.workoutMin));
  if (wm > 0) {
    const days = now.filter((d) => d.workoutMin > 0).length;
    lines.push(`Treino: ${wm} min em ${plural(days, 'dia', 'dias')}${wmBefore > 0 && wm > wmBefore ? `, mais ${wm - wmBefore} min do que na semana anterior` : ''}.`);
  }
  const waterDays = now.filter((d) => d.waterMl > 0);
  if (waterDays.length) {
    const avg = sumOf(waterDays.map((d) => d.waterMl)) / waterDays.length;
    lines.push(`Água: média de ${fmtMl(avg)} nos dias com registo, para uma meta de ${fmtMl(ctx.water.goal)}.`);
  }
  const sleepAvg = meanOf(now.map((d) => d.sleepH));
  if (sleepAvg !== null) lines.push(`Sono: média de ${fmtDuration(sleepAvg * 60)} por noite.`);
  return lines;
}

// ---------------------------------------------------------------- factos e pedidos para o modelo local

/** Factos do dia, para o modelo local. Só dados do próprio telefone; nada sai do aparelho. */
export function hubFacts(ctx: HubCtx, score: Score | null = dayScore(ctx)): string[] {
  const now = ctx.now;
  const today = dayKey(now);
  const d = new Date(now);
  const facts: string[] = [`Agora são ${fmtTime(now)} de ${['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][d.getDay()]}.`];
  if (ctx.safety.fastingAllowed) {
    const a = ctx.fasting.active;
    facts.push(`Plano de jejum: ${ctx.fasting.plan.name} (${ctx.fasting.plan.fastHours} horas).`);
    if (a) {
      const sn = snapshot(a, now);
      facts.push(`Jejum em curso há ${fmtHours(sn.elapsedH)}, meta de ${a.targetH} horas${sn.reached ? ', já cumprida' : `, faltam ${fmtHours(sn.remainingH)}`}. Fase: ${sn.stage.title}.`);
    } else facts.push('Sem jejum em curso.');
  } else if (ctx.safety.ed) facts.push('A pessoa indicou uma perturbação do comportamento alimentar: não falar de jejum, calorias, peso nem metas de alimentação.');
  else facts.push('A app Jejum não está activa para esta pessoa: não sugerir jejuns.');
  facts.push(`Água hoje: ${fmtMl(waterOn(ctx, today))} de ${fmtMl(ctx.water.goal)}.`);
  if (finite(ctx.steps.today) && ctx.steps.today > 0) facts.push(`Passos hoje: ${fmtInt(ctx.steps.today)} de ${fmtInt(ctx.steps.goal)}.`);
  const wmin = workoutMinOn(ctx, today);
  if (ctx.workout.active) facts.push(`Treino em curso: ${ctx.workout.active.name}.`);
  else if (wmin > 0) facts.push(`Treino hoje: ${wmin} minutos.`);
  if (ctx.workout.planned && !ctx.workout.active) facts.push(`Treino previsto para hoje: ${ctx.workout.planned.name}, intensidade ${routineIntensity(ctx.workout.planned) ?? 'leve'}.`);
  const sl = lastNight(ctx);
  if (sl) facts.push(`Sono da última noite: ${fmtDuration(sl.min)}, meta de ${fmtDuration(ctx.sleep.goal)}.`);
  const mood = moodOn(ctx, today);
  if (mood !== null) facts.push(`Humor registado hoje: ${moodName(mood).toLowerCase()}.`);
  if (ctx.safety.showKcal) {
    const meals = mealsOn(ctx, today);
    if (meals.length) {
      const kcal = sumOf(meals.map((m) => m.kcal || 0));
      facts.push(`Refeições registadas hoje: ${meals.length}, cerca de ${fmtInt(kcal)} kcal${ctx.safety.kcalTarget && ctx.kcalReference ? `, referência de ${fmtInt(ctx.kcalReference)} kcal definida pela pessoa` : ''}.`);
    }
  }
  if (score && score.score !== null) facts.push(`Pontuação do dia: ${score.score} de 100.`);
  for (const r of rules(ctx).slice(0, 4)) facts.push(`Observação: ${r.text}`);
  return facts;
}

const SAFE = 'Sê prudente: usa só estes factos e conhecimento geral aceite, não faças diagnósticos, não prometas resultados, nunca sugiras jejuns mais longos do que o plano nem com mais de 24 horas, e lembra que terminar um jejum antes da meta é sempre aceitável. Se a pessoa referir tonturas, desmaios, palpitações ou mal-estar, recomenda parar e falar com um profissional de saúde.';
const SAFE_ED = 'Sê prudente e acolhedor: não fales de jejum, calorias, peso, pontuações nem metas de alimentação, não faças diagnósticos e sugere falar com um profissional de saúde quando fizer sentido.';

/** Pedido para o plano de hoje com o modelo local. */
export function planPrompt(safety: Safety): string {
  return `Com base apenas nestes factos, escreve o plano de hoje em no máximo cinco frases curtas, sobre ${safety.fastingAllowed ? 'jejum, ' : ''}água, movimento, refeições e sono. Sem introdução nem listas. ${safety.ed ? SAFE_ED : SAFE}`;
}

/** Pergunta livre ao FDAIE com o contexto combinado, mais as regras de prudência. */
export function askPrompt(question: string, safety: Safety): string {
  return `${question.trim()}\n\nResponde de forma curta e clara. ${safety.ed ? SAFE_ED : SAFE}`;
}

/** Contexto que vai para askAbout: os factos do dia, uma linha cada. */
export const contextText = (facts: string[]) => `Factos do dia da pessoa (do próprio telefone):\n- ${facts.join('\n- ')}`;

// ---------------------------------------------------------------- séries para o registo de métricas

export type Pt = { t: number; v: number };
const since = (now: number, days: number) => startOfDay(now) - (Math.max(1, days) - 1) * 24 * HOUR;

/** Horas de cada jejum terminado, no instante em que terminou. */
export function fastingPoints(history: Fast[], now: number, days: number): Pt[] {
  const from = since(now, days);
  return history.filter((f) => f.end >= from && f.end <= now + 60000).map((f) => ({ t: f.end, v: Math.round(hoursBetween(f.start, f.end) * 100) / 100 }));
}

/** Água por dia (ml), ao meio-dia de cada dia com registo. */
export function waterPoints(log: WaterLog, hcDays: Record<string, HcDayLite>, now: number, days: number): Pt[] {
  return lastDays(dayKey(now), Math.max(1, days)).map((d) => ({ t: noonOf(d), v: waterOn({ water: { log, goal: 0 }, hcDays }, d) })).filter((p) => p.v > 0);
}

/** Minutos de cada treino e circuito, no início de cada um. */
export function workoutPoints(sessions: SessionLite[], circuits: CircuitLite[], now: number, days: number): Pt[] {
  const from = since(now, days);
  const out: Pt[] = [];
  for (const s of sessions) if (s.startedAt >= from && s.startedAt <= now) out.push({ t: s.startedAt, v: sessionMin(s, now) });
  for (const c of circuits) { const t = Date.parse(c.at); if (Number.isFinite(t) && t >= from && t <= now && c.minutes > 0) out.push({ t, v: c.minutes }); }
  return out.sort((a, b) => a.t - b.t);
}

/** Horas de sono por noite, à hora de acordar (registo do Bem-estar ou, sem ele, o relógio). */
export function sleepPoints(nights: NightLite[], hcDays: Record<string, HcDayLite>, now: number, days: number): Pt[] {
  const out: Pt[] = [];
  for (const d of lastDays(dayKey(now), Math.max(1, days))) {
    const sl = sleepOn({ sleep: { nights, goal: 0, bedtime: 0 }, hcDays }, d);
    if (!sl) continue;
    const t = sl.night ? startOfDay(noonOf(d)) + sl.night.wake * 60000 : noonOf(d);
    out.push({ t, v: Math.round((sl.min / 60) * 100) / 100 });
  }
  return out;
}

/** Humor de cada registo do diário (1 a 5). O texto do diário nunca é lido. */
export function moodPoints(moods: MoodLite[], now: number, days: number): Pt[] {
  const from = since(now, days);
  return moods.filter((m) => m.at >= from && m.at <= now && finite(m.mood) && m.mood >= 1 && m.mood <= 5).map((m) => ({ t: m.at, v: m.mood })).sort((a, b) => a.t - b.t);
}

/** Calorias de cada refeição registada. */
export function kcalPoints(meals: MealLite[], now: number, days: number): Pt[] {
  const from = since(now, days);
  return meals.filter((m) => m.at >= from && m.at <= now && finite(m.kcal) && m.kcal > 0).map((m) => ({ t: m.at, v: Math.round(m.kcal) })).sort((a, b) => a.t - b.t);
}

/** Passos por dia: o maior entre o histórico do telefone e o relógio. */
export function stepPoints(phone: Record<string, number>, hcDays: Record<string, HcDayLite>, now: number, days: number): Pt[] {
  return lastDays(dayKey(now), Math.max(1, days)).map((d) => ({ t: noonOf(d), v: Math.max(finite(phone[d]) ? phone[d] : 0, finite(hcDays[d]?.steps) ? (hcDays[d].steps as number) : 0) })).filter((p) => p.v > 0);
}

/** Peso por dia: registo do Treino ou, sem ele, o relógio. */
export function weightPoints(body: BodyLite[], hcDays: Record<string, HcDayLite>, now: number, days: number): Pt[] {
  const out: Pt[] = [];
  for (const d of lastDays(dayKey(now), Math.max(1, days))) {
    const b = body.find((x) => x.date === d);
    const kg = b ? b.kg : hcDays[d]?.weightKg;
    if (finite(kg) && kg > 20 && kg < 400) out.push({ t: noonOf(d), v: Math.round(kg * 10) / 10 });
  }
  return out;
}
