import { tSaude } from '../i18n';
/*
 * Lógica pura da app Jejum: planos, fases, tempos, notificações, pontos, níveis, séries por dia,
 * análises sem modelo e factos para o modelo local. Sem módulos nativos nem React Native:
 * testada em __tests__/jejum.test.ts e __tests__/jejum-completo.test.ts.
 * Ideias de funcionalidades inspiradas em apps de jejum intermitente; texto e código próprios do FDAIE.
 *
 * As funções snapshot, currentStage, nextStageAt e progressOf servem também o FDAIE Watch:
 * recebem só o jejum em curso e a hora, e não dependem de nada do telefone.
 */

export type PlanId = '12:12' | '14:10' | '16:8' | '18:6' | '20:4' | 'omad' | '5:2' | 'custom';
export type Plan = { id: PlanId; name: string; fastHours: number; eatHours: number; level: 'Iniciação' | 'Intermédio' | 'Avançado'; hint: string };

export const PLANS: Plan[] = [
  { id: '12:12', name: '12:12', fastHours: 12, eatHours: 12, level: 'Iniciação', get hint() { return tSaude('fasting_logic.doze_horas_sem_comer'); } },
  { id: '14:10', name: '14:10', fastHours: 14, eatHours: 10, level: 'Iniciação', get hint() { return tSaude('fasting_logic.jantar_mais_cedo_ou'); } },
  { id: '16:8', name: '16:8', fastHours: 16, eatHours: 8, level: 'Intermédio', get hint() { return tSaude('fasting_logic.plano_mais_usado_oito'); } },
  { id: '18:6', name: '18:6', fastHours: 18, eatHours: 6, level: 'Intermédio', get hint() { return tSaude('fasting_logic.seis_horas_refeicoes_exige'); } },
  { id: '20:4', name: '20:4', fastHours: 20, eatHours: 4, level: 'Avançado', get hint() { return tSaude('fasting_logic.quatro_horas_refeicoes_so'); } },
  { id: 'omad', name: 'Uma refeição', fastHours: 23, eatHours: 1, level: 'Avançado', get hint() { return tSaude('fasting_logic.refeicao_completa_dia_dificil'); } },
  { id: '5:2', name: '5:2', fastHours: 24, eatHours: 0, level: 'Intermédio', get hint() { return tSaude('fasting_logic.cinco_dias_normais_dois'); } },
  { id: 'custom', name: 'À medida', fastHours: 13, eatHours: 11, level: 'Iniciação', get hint() { return tSaude('fasting_logic.escolha_horas_jejum_entre'); } },
];

export const CUSTOM_MIN = 12;
export const CUSTOM_MAX = 24;
export const clampCustom = (h: number) => Math.max(CUSTOM_MIN, Math.min(CUSTOM_MAX, Math.round(Number.isFinite(h) ? h : 13)));

export function planOf(id: PlanId | string, customH = 13): Plan {
  const p = PLANS.find((x) => x.id === id) ?? PLANS[2];
  if (p.id !== 'custom') return p;
  const h = clampCustom(customH);
  return { ...p, fastHours: h, eatHours: 24 - h, name: `${h}:${24 - h}` };
}

// ---------------------------------------------------------------- fases

export type Stage = {
  id: string;
  /** Hora em que a fase começa (aproximada). */
  from: number;
  /** Hora em que acaba (null na última). */
  to: number | null;
  title: string;
  /** Uma frase, para a notificação e para o relógio. */
  short: string;
  /** Explicação completa. */
  text: string;
  /** Conselho prático para esta fase. */
  tip: string;
};

/**
 * Informação geral e aproximada, com base no que a literatura descreve para adultos saudáveis.
 * Os tempos variam com a pessoa, a última refeição, o sono e a actividade física.
 */
export const STAGES: Stage[] = [
  {
    id: 'digestao', from: 0, to: 4, get title() { return tSaude('fasting_logic.digestao'); },
    short: 'O corpo ainda usa a energia da última refeição.',
    text: 'O corpo digere e absorve a última refeição. A glicemia e a insulina sobem depois de comer e começam a descer nas horas seguintes. A energia vem sobretudo do que acabou de comer.',
    tip: 'Água, chá e café sem açúcar não quebram o jejum.',
  },
  {
    id: 'glicose', from: 4, to: 8, get title() { return tSaude('fasting_logic.glicose_baixar'); },
    short: 'A absorção termina e a insulina desce.',
    text: 'A absorção da refeição termina e a insulina desce. O fígado começa a libertar glicose a partir das reservas de glicogénio para manter a glicemia estável.',
    tip: 'Se costuma comer a esta hora, a fome pode aparecer por hábito e passar ao fim de alguns minutos.',
  },
  {
    id: 'transicao', from: 8, to: 12, get title() { return tSaude('fasting_logic.transicao'); },
    short: 'O corpo começa a usar mais gordura como energia.',
    text: 'As reservas de glicogénio do fígado vão baixando e o corpo passa a usar uma parte maior de gordura como fonte de energia. A fome costuma vir em ondas, à hora habitual das refeições.',
    tip: 'Um copo de água ou uma caminhada curta ajudam a passar as ondas de fome.',
  },
  {
    id: 'cetose-inicio', from: 12, to: 16, get title() { return tSaude('fasting_logic.inicio_cetose'); },
    short: 'Em muitas pessoas começa a produção de corpos cetónicos.',
    text: 'Em muitas pessoas, o fígado começa a produzir corpos cetónicos em pequenas quantidades a partir da gordura. Estudos indicam que o momento varia muito com a última refeição, a actividade física e o metabolismo de cada pessoa.',
    tip: 'Mantenha a água. Se sentir tonturas, fraqueza ou mal-estar, termine o jejum.',
  },
  {
    id: 'cetose', from: 16, to: 24, get title() { return tSaude('fasting_logic.cetose'); },
    short: 'A gordura passa a ser uma fonte de energia importante.',
    text: 'A produção de corpos cetónicos tende a aumentar e a gordura passa a ser uma fonte de energia importante. Estudos em pessoas indicam efeitos na sensibilidade à insulina, mas os resultados variam e o jejum não substitui nenhum tratamento.',
    tip: 'Termine o jejum com uma refeição equilibrada e sem pressa, com proteína e legumes.',
  },
  {
    id: 'autofagia', from: 24, to: 48, get title() { return tSaude('fasting_logic.autofagia_aumentada'); },
    short: 'Jejuns com mais de 24 horas só com acompanhamento médico.',
    text: 'Estudos, sobretudo em animais, indicam que a autofagia (a reciclagem de componentes das células) aumenta com jejuns longos. Em pessoas, o momento e o efeito ainda não estão bem estabelecidos. Jejuns com mais de 24 horas só devem ser feitos com acompanhamento de um profissional de saúde.',
    tip: 'A app não propõe planos com mais de 24 horas.',
  },
  {
    id: 'prolongado', from: 48, to: null, get title() { return tSaude('fasting_logic.jejum_prolongado'); },
    short: 'Só com acompanhamento médico.',
    text: 'Jejuns com mais de 48 horas aumentam o risco de desidratação, alterações dos sais minerais e quebras de tensão. Só com acompanhamento médico. Se sentir tonturas, fraqueza, palpitações ou confusão, termine o jejum e procure ajuda.',
    tip: 'Termine o jejum e fale com um profissional de saúde.',
  },
];

export const STAGES_NOTE = (): string => tSaude('fasting_logic.nota_fases');
export const MEDICAL_NOTE = (): string => tSaude('fasting_logic.nota_medica');

export function stageIndex(hours: number): number {
  let i = 0;
  for (let k = 0; k < STAGES.length; k++) if (hours >= STAGES[k].from) i = k;
  return i;
}
export const stageAt = (hours: number) => STAGES[stageIndex(hours)];

/** Fracção percorrida dentro da fase actual (0 a 1; a última fase fica em 1). */
export function stageFraction(hours: number): number {
  const s = stageAt(hours);
  if (s.to === null) return 1;
  return Math.max(0, Math.min(1, (hours - s.from) / (s.to - s.from)));
}

// ---------------------------------------------------------------- jejuns

export type Fast = { id: string; start: number; end: number; targetH: number; plan: PlanId; mood?: number; note?: string };
export type Active = { start: number; targetH: number; plan: PlanId };

export const HOUR = 3600000;
export const DAY = 86400000;
const H = HOUR;
export const hoursBetween = (a: number, b: number) => Math.max(0, (b - a) / H);
export const progressOf = (a: Active, now: number) => (a.targetH > 0 ? Math.min(1, hoursBetween(a.start, now) / a.targetH) : 0);
/** Um jejum conta como cumprido quando chega à meta, com dez minutos de tolerância. */
export const isComplete = (f: Pick<Fast, 'start' | 'end' | 'targetH'>) => f.end - f.start >= f.targetH * H - 10 * 60000;

export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Chave do dia n dias antes (ou depois, com n negativo), sem erros nas mudanças de hora. */
export const shiftDay = (k: string, n: number) => { const [y, m, d] = k.split('-').map(Number); return dayKey(new Date(y, (m || 1) - 1, (d || 1) - n, 12).getTime()); };

/** Duração em texto: "15 h 42 min". */
export function fmtHours(h: number): string {
  const total = Math.max(0, Math.round(h * 60));
  const hh = Math.floor(total / 60), mm = total % 60;
  return hh ? (mm ? `${hh} h ${mm} min` : `${hh} h`) : `${mm} min`;
}
/** Relógio: "15:42:07". */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
const p2 = (n: number) => String(n).padStart(2, '0');
/** Hora do dia: "08:30". */
export const fmtTime = (ms: number) => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
/** Hora com o dia: "hoje às 08:30", "amanhã às 08:30", "ontem às 20:00" ou "27/12 às 08:30". */
export function fmtWhen(ms: number, now: number): string {
  const k = dayKey(ms), t = dayKey(now);
  const d = new Date(ms);
  const day = k === t ? 'hoje' : k === shiftDay(t, -1) ? 'amanhã' : k === shiftDay(t, 1) ? 'ontem' : `${d.getDate()}/${d.getMonth() + 1}`;
  return `${day} às ${fmtTime(ms)}`;
}

/** Valida um jejum editado à mão: início antes do fim, no máximo 48 horas, não no futuro. */
export function validFast(start: number, end: number, now: number): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'Datas inválidas.';
  if (end <= start) return 'O fim tem de ser depois do início.';
  if (end > now + 60000) return 'O fim não pode ser no futuro.';
  if (end - start > 48 * H) return 'Um jejum registado não pode passar de 48 horas.';
  return null;
}

/** Valida uma nova hora de início do jejum em curso: não no futuro e no máximo 48 horas antes. */
export function validStart(start: number, now: number): string | null {
  if (!Number.isFinite(start)) return 'Hora inválida.';
  if (start > now + 60000) return 'O início não pode ser no futuro.';
  if (now - start > 48 * H) return 'O início não pode ser há mais de 48 horas.';
  return null;
}

// ---------------------------------------------------------------- relógio e FDAIE Watch

export type FastSnapshot = {
  elapsedH: number;
  /** Horas que faltam para a meta (0 depois de a cumprir). */
  remainingH: number;
  /** Progresso até à meta, de 0 a 1. */
  fraction: number;
  stage: Stage;
  stageIndex: number;
  /** Progresso dentro da fase actual, de 0 a 1. */
  stageFraction: number;
  next: Stage | null;
  /** Quando começa a fase seguinte (ms), ou null. */
  nextAt: number | null;
  goalAt: number;
  reached: boolean;
};

/** Estado do jejum em curso num dado momento. */
export function snapshot(a: Active, now: number): FastSnapshot {
  const elapsedH = hoursBetween(a.start, now);
  const i = stageIndex(elapsedH);
  const next = STAGES[i + 1] ?? null;
  const goalAt = a.start + a.targetH * H;
  return {
    elapsedH,
    remainingH: Math.max(0, a.targetH - elapsedH),
    fraction: progressOf(a, now),
    stage: STAGES[i],
    stageIndex: i,
    stageFraction: stageFraction(elapsedH),
    next,
    nextAt: next ? a.start + next.from * H : null,
    goalAt,
    reached: now >= goalAt,
  };
}
export const currentStage = (a: Active, now: number) => stageAt(hoursBetween(a.start, now));
export const nextStageAt = (a: Active, now: number) => snapshot(a, now).nextAt;

/** Posições (0 a 1) das mudanças de fase no anel, até à meta. */
export function stageMarks(targetH: number): { id: string; f: number; title: string }[] {
  if (!(targetH > 0)) return [];
  return STAGES.filter((s) => s.from > 0 && s.from < targetH).map((s) => ({ id: s.id, f: s.from / targetH, title: s.title }));
}

// ---------------------------------------------------------------- notificações

export type NotifKind = 'stage' | 'goal' | 'after-goal';
export type NotifItem = { key: string; kind: NotifKind; at: number; title: string; body: string };
export type NotifPrefs = { stages: boolean; goal: boolean };
export const AFTER_GOAL_H = 3;

/**
 * Avisos a agendar para um jejum: um por mudança de fase até à meta (nunca depois, para não incentivar
 * jejuns mais longos do que o plano), um na meta e um lembrete neutro três horas depois da meta, para
 * acertar o registo. Só os que ainda estão no futuro.
 */
export function notificationPlan(a: Active, now: number, prefs: NotifPrefs): NotifItem[] {
  const out: NotifItem[] = [];
  const goalAt = a.start + a.targetH * H;
  if (prefs.stages) {
    for (const s of STAGES) {
      if (s.from <= 0 || s.from >= a.targetH) continue;
      out.push({ key: `stage-${s.id}`, kind: 'stage', at: a.start + s.from * H, title: `Jejum: ${s.title.toLowerCase()}`, body: `${s.from} horas de jejum. ${s.short}` });
    }
  }
  if (prefs.goal) {
    const s = stageAt(a.targetH);
    const sameAsStage = prefs.stages && s.from === a.targetH ? ` Nova fase: ${s.title.toLowerCase()}.` : '';
    out.push({ key: 'goal', kind: 'goal', at: goalAt, get title() { return tSaude('fasting_logic.meta_jejum_cumprida'); }, body: `Chegou às ${a.targetH} horas do plano.${sameAsStage} Pode terminar o jejum quando quiser, com uma refeição equilibrada.` });
    out.push({ key: 'after-goal', kind: 'after-goal', at: goalAt + AFTER_GOAL_H * H, get title() { return tSaude('fasting_logic.jejum_continua_contar'); }, body: 'Se já comeu, termine o jejum na app para o registo ficar certo.' });
  }
  return out.filter((n) => n.at > now + 5000).sort((x, y) => x.at - y.at);
}

// ---------------------------------------------------------------- sequências e séries por dia

/** Dias (por data de fim) com pelo menos um jejum cumprido. */
function completeDays(history: Fast[]): Set<string> {
  return new Set(history.filter(isComplete).map((f) => dayKey(f.end)));
}

/** Sequência de dias seguidos com jejum cumprido. Hoje ainda pode ser cumprido, por isso conta a partir de ontem. */
export function streak(history: Fast[], now: number): number {
  const days = completeDays(history);
  let k = dayKey(now);
  if (!days.has(k)) k = shiftDay(k, 1);
  let n = 0;
  while (days.has(k)) { n++; k = shiftDay(k, 1); }
  return n;
}

export function bestStreak(history: Fast[]): number {
  const days = [...completeDays(history)].sort();
  let best = 0, run = 0;
  let prev: string | null = null;
  for (const k of days) {
    run = prev !== null && shiftDay(k, 1) === prev ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

export type DayPoint = { day: string; hours: number; done: boolean; today: boolean; live: boolean; targetH: number | null };

/**
 * Série por dia (do mais antigo para hoje): horas do maior jejum terminado em cada dia (o jejum conta no dia em
 * que acaba, como a meta e a sequência). Com um jejum em curso, o dia de hoje mostra as horas já feitas.
 */
export function daySeries(history: Fast[], now: number, days = 7, active?: Active | null): DayPoint[] {
  const by = new Map<string, Fast[]>();
  for (const f of history) { const k = dayKey(f.end); by.set(k, [...(by.get(k) ?? []), f]); }
  const today = dayKey(now);
  const out: DayPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = shiftDay(today, i);
    const of = by.get(k) ?? [];
    let hours = of.reduce((m, f) => Math.max(m, hoursBetween(f.start, f.end)), 0);
    let live = false;
    const best = of.reduce<Fast | null>((b, f) => (!b || f.end - f.start > b.end - b.start ? f : b), null);
    let targetH: number | null = best ? best.targetH : null;
    if (i === 0 && active) {
      const h = hoursBetween(active.start, now);
      if (h > hours) { hours = h; live = true; targetH = active.targetH; }
    }
    out.push({ day: k, hours, done: of.some(isComplete), today: i === 0, live, targetH });
  }
  return out;
}

/** Últimos 7 dias (do mais antigo para hoje): maior jejum terminado em cada dia e se cumpriu a meta. */
export function week(history: Fast[], now: number): { day: string; hours: number; done: boolean; today: boolean }[] {
  return daySeries(history, now, 7).map(({ day, hours, done, today }) => ({ day, hours, done, today }));
}

export type SeriesStats = { daysWithFast: number; daysDone: number; avgH: number; longestH: number };
/** Média (só dos dias com jejum), maior jejum e dias cumpridos de uma série. */
export function seriesStats(series: DayPoint[]): SeriesStats {
  const withFast = series.filter((d) => d.hours > 0);
  const total = withFast.reduce((a, d) => a + d.hours, 0);
  return {
    daysWithFast: withFast.length,
    daysDone: series.filter((d) => d.done).length,
    avgH: withFast.length ? total / withFast.length : 0,
    longestH: series.reduce((m, d) => Math.max(m, d.hours), 0),
  };
}

export type WaterLog = Record<string, number[]>;
export const waterOnDay = (log: WaterLog | null | undefined, k: string) => (log?.[k] ?? []).reduce((a, b) => a + (Number(b) || 0), 0);
/** Água por dia (ml), do mais antigo para hoje. */
export function waterSeries(log: WaterLog | null | undefined, now: number, days = 7): { day: string; ml: number; today: boolean }[] {
  const t = dayKey(now);
  return Array.from({ length: days }, (_, j) => { const k = shiftDay(t, days - 1 - j); return { day: k, ml: waterOnDay(log, k), today: j === days - 1 }; });
}

/** Calorias por dia, a partir dos totais de cada dia (dia para kcal), do mais antigo para hoje. */
export function kcalSeries(byDay: Record<string, number>, now: number, days = 7): { day: string; kcal: number; today: boolean }[] {
  const t = dayKey(now);
  return Array.from({ length: days }, (_, j) => { const k = shiftDay(t, days - 1 - j); return { day: k, kcal: Math.max(0, byDay[k] ?? 0), today: j === days - 1 }; });
}

export type Stats = { count: number; completed: number; rate: number; avgH: number; longestH: number; totalH: number };
/** Estatísticas dos últimos dias (30 por omissão). */
export function stats(history: Fast[], now: number, days = 30): Stats {
  const from = now - days * DAY;
  const list = history.filter((f) => f.end >= from);
  const hours = list.map((f) => hoursBetween(f.start, f.end));
  const completed = list.filter(isComplete).length;
  const totalH = hours.reduce((a, b) => a + b, 0);
  return {
    count: list.length, completed, rate: list.length ? completed / list.length : 0,
    avgH: list.length ? totalH / list.length : 0, longestH: hours.reduce((a, b) => Math.max(a, b), 0), totalH,
  };
}

// ---------------------------------------------------------------- segurança

export type Flags = { pregnant: boolean; diabetes: boolean; under18: boolean; eatingDisorder: boolean };
export const NO_FLAGS: Flags = { pregnant: false, diabetes: false, under18: false, eatingDisorder: false };
export const FLAG_LABEL: Record<keyof Flags, string> = {
  pregnant: 'Estou grávida ou a amamentar',
  diabetes: 'Tenho diabetes',
  under18: 'Tenho menos de 18 anos',
  eatingDisorder: 'Tenho ou tive uma perturbação do comportamento alimentar',
};

/** Com qualquer uma destas situações, a app não propõe planos de jejum e sugere falar com um profissional de saúde. */
export const mayOfferPlans = (f: Flags | null | undefined) => !!f && !f.pregnant && !f.diabetes && !f.under18 && !f.eatingDisorder;

/**
 * Pontos, níveis e sequências só aparecem quando a pessoa pode usar os planos, não marcou uma perturbação do
 * comportamento alimentar e não os desligou nas definições.
 */
export const mayShowPoints = (f: Flags | null | undefined, pointsOn: boolean) => !!pointsOn && mayOfferPlans(f) && !f?.eatingDisorder;

// ---------------------------------------------------------------- pontos e níveis

/**
 * Regras dos pontos. Nunca há pontos negativos nem perda de pontos: terminar antes da meta dá pontos
 * proporcionais às horas feitas. Conta só o melhor jejum de cada dia, para não premiar jejuns repetidos.
 */
export const POINTS = {
  /** Pontos de um jejum que chega à meta. */
  fastMax: 10,
  /** Jejuns com menos de uma hora não contam. */
  minFastH: 1,
  /** Dia com a meta de água cumprida. */
  water: 3,
  /** Dia cumprido logo a seguir a outro dia cumprido. */
  consistency: 2,
} as const;

/** Pontos de um jejum: proporcionais à parte da meta feita, até ao máximo (passar da meta não dá mais). */
export function fastPoints(f: Pick<Fast, 'start' | 'end' | 'targetH'>): number {
  const h = hoursBetween(f.start, f.end);
  if (h < POINTS.minFastH || !(f.targetH > 0)) return 0;
  return isComplete(f) ? POINTS.fastMax : Math.max(0, Math.min(POINTS.fastMax, Math.floor(POINTS.fastMax * (h / f.targetH))));
}

export type DayPoints = { day: string; fast: number; water: number; consistency: number; total: number };

/** Pontos por dia, do mais antigo para o mais recente, para todos os dias com jejum ou meta de água. */
export function pointsByDay(history: Fast[], water: WaterLog | null | undefined, waterGoal: number): DayPoints[] {
  const fastBy = new Map<string, number>();
  for (const f of history) { const k = dayKey(f.end); fastBy.set(k, Math.max(fastBy.get(k) ?? 0, fastPoints(f))); }
  const done = completeDays(history);
  const days = new Set<string>([...fastBy.keys()]);
  const metWater = (k: string) => waterGoal > 0 && waterOnDay(water, k) >= waterGoal;
  for (const k of Object.keys(water ?? {})) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && metWater(k)) days.add(k);
  return [...days].sort().map((k) => {
    const fast = fastBy.get(k) ?? 0;
    const w = metWater(k) ? POINTS.water : 0;
    const consistency = done.has(k) && done.has(shiftDay(k, 1)) ? POINTS.consistency : 0;
    return { day: k, fast, water: w, consistency, total: fast + w + consistency };
  }).filter((d) => d.total > 0);
}

export const totalPoints = (days: DayPoints[]) => days.reduce((a, d) => a + d.total, 0);
/** Pontos entre dois dias (chaves inclusivas). */
export const pointsBetween = (days: DayPoints[], fromKey: string, toKey: string) => totalPoints(days.filter((d) => d.day >= fromKey && d.day <= toKey));

export type Level = { id: 'bronze' | 'prata' | 'ouro' | 'platina'; name: string; min: number };
/** Níveis pelos pontos acumulados. Os pontos nunca descem, por isso o nível também não. */
export const LEVELS: Level[] = [
  { id: 'bronze', name: 'Bronze', min: 0 },
  { id: 'prata', name: 'Prata', min: 150 },
  { id: 'ouro', name: 'Ouro', min: 500 },
  { id: 'platina', name: 'Platina', min: 1200 },
];

export function levelOf(total: number): { level: Level; next: Level | null; toNext: number; fraction: number } {
  const t = Math.max(0, Math.floor(Number.isFinite(total) ? total : 0));
  let i = 0;
  for (let k = 0; k < LEVELS.length; k++) if (t >= LEVELS[k].min) i = k;
  const level = LEVELS[i], next = LEVELS[i + 1] ?? null;
  return { level, next, toNext: next ? next.min - t : 0, fraction: next ? (t - level.min) / (next.min - level.min) : 1 };
}

export type WeekSummary = {
  fromKey: string; toKey: string;
  fasts: number; completed: number; totalH: number; avgH: number; longestH: number;
  waterDays: number; points: number;
  /** Pontos a mais do que nos 7 dias anteriores (só quando há mais; nunca uma comparação negativa). */
  morePoints: number | null;
};

/** Resumo dos últimos 7 dias, hoje incluído. */
export function weeklySummary(history: Fast[], water: WaterLog | null | undefined, waterGoal: number, now: number): WeekSummary {
  const toKey = dayKey(now), fromKey = shiftDay(toKey, 6);
  const list = history.filter((f) => { const k = dayKey(f.end); return k >= fromKey && k <= toKey; });
  const hours = list.map((f) => hoursBetween(f.start, f.end));
  const totalH = hours.reduce((a, b) => a + b, 0);
  const days = pointsByDay(history, water, waterGoal);
  const points = pointsBetween(days, fromKey, toKey);
  const before = pointsBetween(days, shiftDay(toKey, 13), shiftDay(toKey, 7));
  let waterDays = 0;
  for (let i = 0; i < 7; i++) if (waterGoal > 0 && waterOnDay(water, shiftDay(toKey, i)) >= waterGoal) waterDays++;
  return {
    fromKey, toKey, fasts: list.length, completed: list.filter(isComplete).length, totalH,
    avgH: list.length ? totalH / list.length : 0, longestH: hours.reduce((a, b) => Math.max(a, b), 0),
    waterDays, points, morePoints: points > before && before > 0 ? points - before : null,
  };
}

// ---------------------------------------------------------------- hábitos e análises sem modelo

/** Minutos do dia em que o jejum começou, contados a partir do meio-dia (os jejuns começam quase sempre à noite). */
const startMinute = (ms: number) => { const d = new Date(ms); const m = d.getHours() * 60 + d.getMinutes(); return m < 720 ? m + 1440 : m; };

/** Minuto do dia (0 a 1439) em que costuma começar, pela mediana dos últimos 14 jejuns, arredondado a 15 minutos. */
export function usualStartMinute(history: Fast[]): number | null {
  if (history.length < 3) return null;
  const ms = [...history].sort((a, b) => a.start - b.start).slice(-14).map((f) => startMinute(f.start)).sort((a, b) => a - b);
  const med = ms[Math.floor(ms.length / 2)];
  return (Math.round(med / 15) * 15) % 1440;
}

/** Hora do dia (0 a 23) em que costuma começar os jejuns, pela mediana. */
export function usualStartHour(history: Fast[]): number | null {
  const m = usualStartMinute(history);
  return m === null ? null : Math.floor(m / 60);
}

/**
 * Faixa de duas horas em que os jejuns mais chegam à meta. Precisa de pelo menos 6 jejuns e de 2 na faixa.
 * Devolve a hora de início da faixa (0 a 23) e quantos cumpriu.
 */
export function bestStartHour(history: Fast[]): { hour: number; done: number; count: number } | null {
  if (history.length < 6) return null;
  const by = new Map<number, { done: number; count: number }>();
  for (const f of history) {
    const slot = Math.floor((startMinute(f.start) % 1440) / 120) * 2;
    const v = by.get(slot) ?? { done: 0, count: 0 };
    v.count++; if (isComplete(f)) v.done++;
    by.set(slot, v);
  }
  let best: { hour: number; done: number; count: number } | null = null;
  for (const [hour, v] of by) {
    if (v.count < 2) continue;
    const r = v.done / v.count, br = best ? best.done / best.count : -1;
    if (!best || r > br || (r === br && v.count > best.count)) best = { hour, ...v };
  }
  return best && best.done > 0 ? best : null;
}

const WEEKDAY = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** Dia da semana com mais jejuns cumpridos (pelo menos 8 jejuns e 2 cumpridos nesse dia, sem empate). */
export function bestWeekday(history: Fast[]): { day: number; name: string; done: number } | null {
  if (history.length < 8) return null;
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const f of history) if (isComplete(f)) c[new Date(f.end).getDay()]++;
  const max = Math.max(...c);
  if (max < 2 || c.filter((x) => x === max).length > 1) return null;
  const day = c.indexOf(max);
  return { day, name: WEEKDAY[day], done: max };
}

export type Insight = { id: string; text: string };

/** Análises do próprio histórico, sem modelo. Frases neutras: nunca culpam por terminar antes. */
export function ruleInsights(o: { history: Fast[]; now: number; water?: WaterLog | null; waterGoal?: number; targetH: number }): Insight[] {
  const out: Insight[] = [];
  const recent = o.history.filter((f) => f.end >= o.now - 30 * DAY);
  if (recent.length < 3) {
    out.push({ id: 'pouco', text: 'Ainda há poucos jejuns registados. Com mais alguns, a app mostra a hora a que os jejuns lhe correm melhor e a sua regularidade.' });
  }
  const best = bestStartHour(recent);
  if (best) out.push({ id: 'hora', text: `Os jejuns que começou entre as ${p2(best.hour)}:00 e as ${p2((best.hour + 2) % 24)}:00 foram os que mais chegaram à meta (${best.done} de ${best.count}).` });
  const last14 = daySeries(o.history, o.now, 14);
  const done14 = last14.filter((d) => d.done).length;
  if (recent.length >= 3) out.push({ id: 'regularidade', text: `Nos últimos 14 dias chegou à meta em ${done14} ${done14 === 1 ? 'dia' : 'dias'}.` });
  const wd = bestWeekday(recent);
  if (wd) out.push({ id: 'dia', text: `${wd.day === 0 || wd.day === 6 ? 'É ao' : 'É à'} ${wd.name} que mais jejuns chegam à meta.` });
  const s = stats(o.history, o.now, 14);
  if (s.count >= 5 && s.avgH < o.targetH * 0.8) out.push({ id: 'media', text: `A média dos últimos jejuns é de ${fmtHours(s.avgH)}, para uma meta de ${o.targetH} horas. Um plano mais curto pode ser mais confortável e é igualmente válido.` });
  if (o.waterGoal && o.waterGoal > 0) {
    const fastDays = last14.filter((d) => d.hours > 0 && !d.today).map((d) => waterOnDay(o.water, d.day));
    const avg = fastDays.length ? fastDays.reduce((a, b) => a + b, 0) / fastDays.length : 0;
    if (fastDays.length >= 3 && avg < o.waterGoal * 0.7) out.push({ id: 'agua', text: `Nos dias de jejum bebeu em média ${Math.round(avg)} ml de água, para uma meta de ${Math.round(o.waterGoal)} ml.` });
  }
  if (recent.some((f) => hoursBetween(f.start, f.end) > 24)) out.push({ id: 'longos', text: 'Teve jejuns com mais de 24 horas. Jejuns longos devem ser feitos com acompanhamento de um profissional de saúde.' });
  return out.slice(0, 4);
}

export type FastWindow = { start: number; end: number; reason: string };

/**
 * Sugestão suave da próxima janela de jejum: começa à hora habitual (ou no meio da faixa em que mais cumpre) e
 * dura o plano escolhido, nunca mais. Sem histórico, propõe começar depois do jantar, às 20:00.
 */
export function suggestWindow(history: Fast[], plan: Plan, now: number, active?: Active | null): FastWindow | null {
  if (active || !(plan.fastHours > 0)) return null;
  const best = bestStartHour(history.filter((f) => f.end >= now - 30 * DAY));
  const usual = usualStartMinute(history);
  const minute = best ? (best.hour * 60 + 60) % 1440 : usual ?? 20 * 60;
  const reason = best ? 'É a faixa em que os seus jejuns mais chegam à meta.' : usual !== null ? 'É a hora a que costuma começar.' : 'Depois do jantar, para que a maior parte do jejum coincida com o sono.';
  const d = new Date(now);
  const at = (plusDays: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plusDays, Math.floor(minute / 60), minute % 60).getTime();
  let start = at(0);
  if (start < now - 30 * 60000) start = at(1);
  return { start, end: start + plan.fastHours * H, reason };
}

// ---------------------------------------------------------------- treinador local

const ORDER: PlanId[] = ['12:12', '14:10', '16:8', '18:6'];

/**
 * Sugestão de ajuste do plano a partir dos últimos jejuns. Nunca sugere passar além de 18:6 nem planos
 * avançados: esses ficam à escolha da própria pessoa. Precisa de pelo menos 5 jejuns registados.
 */
export function suggestPlan(history: Fast[], current: PlanId, now: number): { plan: PlanId; reason: string } | null {
  const recent = history.filter((f) => f.end >= now - 14 * DAY).sort((a, b) => b.end - a.end).slice(0, 7);
  if (recent.length < 5) return null;
  const rate = recent.filter(isComplete).length / recent.length;
  const i = ORDER.indexOf(current);
  if (rate < 0.5) {
    const down = i > 0 ? ORDER[i - 1] : i < 0 && current !== 'custom' ? '16:8' : null;
    if (!down || down === current) return null;
    return { plan: down, reason: `Cumpriu ${Math.round(rate * 100)} por cento dos últimos jejuns. Um plano mais curto pode ser mais fácil de manter.` };
  }
  if (rate >= 0.85 && i >= 0 && i < ORDER.length - 1) {
    return { plan: ORDER[i + 1], reason: `Cumpriu ${Math.round(rate * 100)} por cento dos últimos jejuns. Se se sentir bem, pode experimentar o plano ${ORDER[i + 1]}.` };
  }
  return null;
}

/** Factos do próprio histórico, para o modelo local. Nada sai do telefone. */
export function coachFacts(o: {
  history: Fast[]; plan: Plan; active: Active | null; now: number;
  waterToday?: number; waterGoal?: number; weightTrendKg?: number | null; kcalToday?: number | null; showStreak?: boolean;
}): string[] {
  const s = stats(o.history, o.now);
  const facts = [`Plano actual: ${o.plan.name} (${o.plan.fastHours} horas de jejum).`];
  if (o.active) {
    const sn = snapshot(o.active, o.now);
    facts.push(`Jejum em curso há ${fmtHours(sn.elapsedH)}, meta de ${o.active.targetH} horas${sn.reached ? ', já cumprida' : `, faltam ${fmtHours(sn.remainingH)}`}.`);
    facts.push(`Fase actual: ${sn.stage.title} (a partir das ${sn.stage.from} horas). ${sn.stage.short}`);
  } else facts.push('Sem jejum em curso.');
  facts.push(s.count ? `Nos últimos 30 dias: ${s.count} jejuns, ${s.completed} chegaram à meta, média de ${fmtHours(s.avgH)}, o mais longo com ${fmtHours(s.longestH)}.` : 'Ainda sem jejuns registados.');
  const st = streak(o.history, o.now);
  if (st && o.showStreak !== false) facts.push(`Dias seguidos com a meta cumprida: ${st}.`);
  const m = usualStartMinute(o.history);
  if (m !== null) facts.push(`Costuma começar o jejum por volta das ${p2(Math.floor(m / 60))}:${p2(m % 60)}.`);
  if (o.waterGoal) facts.push(`Água hoje: ${Math.round(o.waterToday ?? 0)} ml de ${Math.round(o.waterGoal)} ml.`);
  if (typeof o.kcalToday === 'number' && o.kcalToday > 0) facts.push(`Calorias registadas hoje no diário: cerca de ${Math.round(o.kcalToday)} kcal.`);
  if (typeof o.weightTrendKg === 'number') facts.push(`Variação de peso nas últimas semanas: ${o.weightTrendKg > 0 ? '+' : ''}${o.weightTrendKg.toFixed(1).replace('.', ',')} kg.`);
  return facts;
}

export const COACH_SYSTEM = [
  'És o FDAIE, o assistente da app Jejum do FDAIE. Respondes em português europeu, com a ortografia anterior ao Acordo Ortográfico de 1990, de forma curta, clara e prudente.',
  'Usa só os factos dados sobre a pessoa e conhecimento geral aceite. Diz "estudos indicam" quando falares de efeitos ainda em estudo. Não fazes diagnósticos, não prometes perda de peso nem benefícios médicos.',
  'Nunca incentivas jejuns mais longos do que o plano da pessoa nem jejuns com mais de 24 horas. Terminar antes da meta é sempre aceitável.',
  'Se a pessoa disser que está grávida ou a amamentar, tem diabetes, tem menos de 18 anos, toma medicação ou tem uma perturbação alimentar, ou se sentir tonturas, desmaios, palpitações ou mal-estar, recomendas parar e falar com um profissional de saúde.',
  'Lembra que a informação é geral e não substitui aconselhamento médico quando falares de saúde.',
].join(' ');

/** Pedido ao modelo para a análise do dia. */
export const INSIGHT_PROMPT = 'Com base apenas nestes factos, escreve uma análise curta do dia, no máximo três frases: um padrão do histórico e uma sugestão prática e prudente para o próximo jejum, sem prolongar o plano. Sem introdução nem listas.';

/** Dicas sem modelo: regras simples sobre o próprio histórico. */
export function localTips(o: { history: Fast[]; active: Active | null; now: number; waterToday: number; waterGoal: number }): string[] {
  const tips: string[] = [];
  const s = stats(o.history, o.now, 14);
  if (o.active) {
    const h = hoursBetween(o.active.start, o.now);
    if (o.waterGoal > 0 && o.waterToday < o.waterGoal * 0.5) tips.push('Beba água ao longo do jejum. Água, chá e café sem açúcar não quebram o jejum.');
    if (h >= o.active.targetH) tips.push('Chegou à meta. Termine o jejum com uma refeição equilibrada, sem pressa.');
    else if (o.active.targetH - h <= 2) tips.push(`Faltam ${fmtHours(o.active.targetH - h)}. Se sentir tonturas ou mal-estar, termine o jejum.`);
    else tips.push(stageAt(h).tip);
  }
  if (s.count >= 3 && s.rate < 0.5) tips.push('Vários jejuns terminaram antes da meta. Um plano mais curto, cumprido com regularidade, costuma resultar melhor.');
  if (s.count >= 5 && s.rate >= 0.85) tips.push('Está a cumprir quase todos os jejuns. Mantenha o plano ou ajuste devagar, uma hora de cada vez.');
  const h = usualStartHour(o.history);
  if (h !== null && h >= 22) tips.push('Costuma começar o jejum tarde. Jantar mais cedo encurta a parte do jejum feita acordado.');
  if (!tips.length) tips.push('Escolha um plano que caiba na sua rotina e registe cada jejum. As dicas ficam mais úteis com o histórico.');
  return tips.slice(0, 3);
}
