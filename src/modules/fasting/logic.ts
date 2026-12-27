/*
 * Lógica pura da app Jejum: planos, fases, estatísticas, segurança e sugestões do treinador local.
 * Ideias de funcionalidades inspiradas em apps de jejum intermitente; texto e código próprios do NOTHING.
 * Sem módulos nativos: testada em __tests__/jejum.test.ts.
 */

export type PlanId = '12:12' | '14:10' | '16:8' | '18:6' | '20:4' | 'omad' | '5:2' | 'custom';
export type Plan = { id: PlanId; name: string; fastHours: number; eatHours: number; level: 'Iniciação' | 'Intermédio' | 'Avançado'; hint: string };

export const PLANS: Plan[] = [
  { id: '12:12', name: '12:12', fastHours: 12, eatHours: 12, level: 'Iniciação', hint: 'Doze horas sem comer, quase todas durante o sono. Bom ponto de partida.' },
  { id: '14:10', name: '14:10', fastHours: 14, eatHours: 10, level: 'Iniciação', hint: 'Jantar mais cedo ou pequeno-almoço mais tarde, com dez horas para as refeições.' },
  { id: '16:8', name: '16:8', fastHours: 16, eatHours: 8, level: 'Intermédio', hint: 'O plano mais usado: oito horas para as refeições, por exemplo das 12:00 às 20:00.' },
  { id: '18:6', name: '18:6', fastHours: 18, eatHours: 6, level: 'Intermédio', hint: 'Seis horas para as refeições. Exige mais planeamento das refeições.' },
  { id: '20:4', name: '20:4', fastHours: 20, eatHours: 4, level: 'Avançado', hint: 'Quatro horas para as refeições. Só depois de vários meses com planos mais curtos.' },
  { id: 'omad', name: 'Uma refeição', fastHours: 23, eatHours: 1, level: 'Avançado', hint: 'Uma refeição completa por dia. Difícil de manter com equilíbrio nutricional.' },
  { id: '5:2', name: '5:2', fastHours: 24, eatHours: 0, level: 'Intermédio', hint: 'Cinco dias normais e dois dias, não seguidos, com cerca de um quarto da alimentação habitual.' },
  { id: 'custom', name: 'À medida', fastHours: 13, eatHours: 11, level: 'Iniciação', hint: 'Escolha as horas de jejum, entre 12 e 24.' },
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

export type Stage = { id: string; from: number; title: string; text: string };

/** Informação geral e aproximada. Os tempos variam com a pessoa, a última refeição e a actividade. */
export const STAGES: Stage[] = [
  { id: 'digestao', from: 0, title: 'Digestão', text: 'O corpo ainda usa a energia da última refeição. A glicemia e a insulina sobem depois de comer e voltam a descer nas horas seguintes.' },
  { id: 'estavel', from: 4, title: 'Glicemia a estabilizar', text: 'A absorção da refeição termina. O fígado vai libertando glicose a partir das reservas de glicogénio para manter a glicemia.' },
  { id: 'transicao', from: 12, title: 'Mais gordura como energia', text: 'As reservas de glicogénio do fígado vão baixando e o corpo passa a usar uma parte maior de gordura como fonte de energia.' },
  { id: 'cetose', from: 16, title: 'Cetose ligeira', text: 'Em muitas pessoas começa a produção de corpos cetónicos em pequenas quantidades. A fome costuma vir em ondas e passar.' },
  { id: 'longo', from: 24, title: 'Jejum prolongado', text: 'Jejuns com mais de 24 horas só devem ser feitos com acompanhamento de um profissional de saúde.' },
];
export const STAGES_NOTE = 'Informação geral, não substitui aconselhamento médico. Os tempos são aproximados e variam de pessoa para pessoa.';

export function stageIndex(hours: number): number {
  let i = 0;
  for (let k = 0; k < STAGES.length; k++) if (hours >= STAGES[k].from) i = k;
  return i;
}

// ---------------------------------------------------------------- jejuns

export type Fast = { id: string; start: number; end: number; targetH: number; plan: PlanId; mood?: number; note?: string };
export type Active = { start: number; targetH: number; plan: PlanId };

const H = 3600000;
const DAY = 86400000;
export const hoursBetween = (a: number, b: number) => Math.max(0, (b - a) / H);
export const progressOf = (a: Active, now: number) => (a.targetH > 0 ? Math.min(1, hoursBetween(a.start, now) / a.targetH) : 0);
/** Um jejum conta como cumprido quando chega à meta, com dez minutos de tolerância. */
export const isComplete = (f: Pick<Fast, 'start' | 'end' | 'targetH'>) => f.end - f.start >= f.targetH * H - 10 * 60000;

export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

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

/** Valida um jejum editado à mão: início antes do fim, no máximo 48 horas, não no futuro. */
export function validFast(start: number, end: number, now: number): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'Datas inválidas.';
  if (end <= start) return 'O fim tem de ser depois do início.';
  if (end > now + 60000) return 'O fim não pode ser no futuro.';
  if (end - start > 48 * H) return 'Um jejum registado não pode passar de 48 horas.';
  return null;
}

/** Dias (por data de fim) com pelo menos um jejum cumprido. */
function completeDays(history: Fast[]): Set<string> {
  return new Set(history.filter(isComplete).map((f) => dayKey(f.end)));
}

/** Sequência de dias seguidos com jejum cumprido. Hoje ainda pode ser cumprido, por isso conta a partir de ontem. */
export function streak(history: Fast[], now: number): number {
  const days = completeDays(history);
  let n = 0;
  let t = now;
  if (!days.has(dayKey(t))) t -= DAY;
  while (days.has(dayKey(t))) { n++; t -= DAY; }
  return n;
}

export function bestStreak(history: Fast[]): number {
  const days = [...completeDays(history)].sort();
  let best = 0, run = 0, prev: number | null = null;
  for (const k of days) {
    const [y, m, d] = k.split('-').map(Number);
    const t = new Date(y, m - 1, d).getTime();
    run = prev !== null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

/** Últimos 7 dias (do mais antigo para hoje): maior jejum terminado em cada dia e se cumpriu a meta. */
export function week(history: Fast[], now: number): { day: string; hours: number; done: boolean; today: boolean }[] {
  const out: { day: string; hours: number; done: boolean; today: boolean }[] = [];
  for (let i = 6; i >= 0; i--) {
    const k = dayKey(now - i * DAY);
    const of = history.filter((f) => dayKey(f.end) === k);
    out.push({ day: k, hours: of.reduce((m, f) => Math.max(m, hoursBetween(f.start, f.end)), 0), done: of.some(isComplete), today: i === 0 });
  }
  return out;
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

/** Hora do dia (0 a 23) em que costuma começar os jejuns, pela mediana. */
export function usualStartHour(history: Fast[]): number | null {
  if (history.length < 3) return null;
  const hs = history.slice(-14).map((f) => new Date(f.start).getHours()).sort((a, b) => a - b);
  return hs[Math.floor(hs.length / 2)];
}

/** Factos do próprio histórico, para o modelo local escrever dicas. Nada sai do telefone. */
export function coachFacts(o: { history: Fast[]; plan: Plan; active: Active | null; now: number; waterToday?: number; waterGoal?: number; weightTrendKg?: number | null }): string[] {
  const s = stats(o.history, o.now);
  const facts = [`Plano actual: ${o.plan.name} (${o.plan.fastHours} horas de jejum).`];
  if (o.active) facts.push(`Jejum em curso há ${fmtHours(hoursBetween(o.active.start, o.now))}, meta de ${o.active.targetH} horas.`);
  facts.push(s.count ? `Nos últimos 30 dias: ${s.count} jejuns, ${s.completed} cumpridos, média de ${fmtHours(s.avgH)}.` : 'Ainda sem jejuns registados.');
  const st = streak(o.history, o.now);
  if (st) facts.push(`Sequência actual: ${st} dias.`);
  const h = usualStartHour(o.history);
  if (h !== null) facts.push(`Costuma começar o jejum por volta das ${String(h).padStart(2, '0')}:00.`);
  if (o.waterGoal) facts.push(`Água hoje: ${Math.round(o.waterToday ?? 0)} ml de ${Math.round(o.waterGoal)} ml.`);
  if (typeof o.weightTrendKg === 'number') facts.push(`Variação de peso nas últimas semanas: ${o.weightTrendKg > 0 ? '+' : ''}${o.weightTrendKg.toFixed(1).replace('.', ',')} kg.`);
  return facts;
}

export const COACH_SYSTEM = [
  'És o treinador de jejum intermitente da app NOTHING. Respondes em português de Portugal, pré-acordo ortográfico, de forma curta, clara e prudente.',
  'Usa só os factos dados sobre a pessoa. Não fazes diagnósticos, não prometes perda de peso nem benefícios médicos.',
  'Não incentivas jejuns com mais de 24 horas. Se a pessoa disser que está grávida, tem diabetes, tem menos de 18 anos, toma medicação ou tem uma perturbação alimentar, ou se sentir tonturas, desmaios ou mal-estar, recomendas parar e falar com um profissional de saúde.',
  'Lembra que a informação é geral e não substitui aconselhamento médico quando falares de saúde.',
].join(' ');

/** Dicas sem modelo: regras simples sobre o próprio histórico. */
export function localTips(o: { history: Fast[]; active: Active | null; now: number; waterToday: number; waterGoal: number }): string[] {
  const tips: string[] = [];
  const s = stats(o.history, o.now, 14);
  if (o.active) {
    const h = hoursBetween(o.active.start, o.now);
    if (o.waterGoal > 0 && o.waterToday < o.waterGoal * 0.5) tips.push('Beba água ao longo do jejum. Água, chá e café sem açúcar não quebram o jejum.');
    if (h >= o.active.targetH) tips.push('Chegou à meta. Termine o jejum com uma refeição equilibrada, sem pressa.');
    else if (o.active.targetH - h <= 2) tips.push(`Faltam ${fmtHours(o.active.targetH - h)}. Se sentir tonturas ou mal-estar, termine o jejum.`);
  }
  if (s.count >= 3 && s.rate < 0.5) tips.push('Vários jejuns terminaram antes da meta. Um plano mais curto, cumprido com regularidade, costuma resultar melhor.');
  if (s.count >= 5 && s.rate >= 0.85) tips.push('Está a cumprir quase todos os jejuns. Mantenha o plano ou ajuste devagar, uma hora de cada vez.');
  const h = usualStartHour(o.history);
  if (h !== null && h >= 22) tips.push('Costuma começar o jejum tarde. Jantar mais cedo encurta a parte do jejum feita acordado.');
  if (!tips.length) tips.push('Escolha um plano que caiba na sua rotina e registe cada jejum. As dicas ficam mais úteis com o histórico.');
  return tips.slice(0, 3);
}
