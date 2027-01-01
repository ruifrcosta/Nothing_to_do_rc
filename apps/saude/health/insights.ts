import { tSaude } from '../i18n';
import { formatNumber } from '@nothing/core/i18n';
/*
 * Visão 360: tendências e observações simples calculadas no telefone a partir dos dados do próprio
 * utilizador no FDAIE. Funções puras, sem módulos nativos: testadas em __tests__/saude.test.ts.
 * Nada daqui sai do telefone; o modelo local só reescreve as frases, se a pessoa pedir.
 */

export type MeArea = 'saude' | 'treino' | 'jejum' | 'sono' | 'habitos' | 'financas' | 'tarefas' | 'leitura' | 'musica' | 'telefone';
export const ME_AREAS: MeArea[] = ['saude', 'treino', 'jejum', 'sono', 'habitos', 'financas', 'tarefas', 'leitura', 'musica', 'telefone'];
export const ME_AREA_LABEL: Record<MeArea, string> = {
  saude: 'Saúde e relógio', treino: 'Treino', jejum: 'Jejum', sono: 'Sono', habitos: 'Hábitos e humor', financas: 'Finanças (Carteira)',
  tarefas: 'Tarefas', leitura: 'Leitura', musica: 'Música', telefone: 'Uso do telefone',
};
export const ME_AREA_SOURCE: Record<MeArea, string> = {
  saude: 'Passos, água, coração e peso do Bem-estar, do sensor do telefone e do Health Connect',
  treino: 'Treinos e circuitos registados no Treino',
  jejum: 'Jejuns registados na app Jejum',
  sono: 'Noites registadas no Bem-estar e sono do Health Connect',
  habitos: 'Hábitos marcados e humor do diário (o texto do diário não é usado)',
  financas: 'Totais de despesas da Carteira (sem descrições nem contas)',
  tarefas: 'Número de tarefas concluídas',
  leitura: 'Livros e textos abertos recentemente',
  musica: 'Artistas mais ouvidos registados pelo FDAIE',
  telefone: 'Apps do FDAIE mais abertas, aprendidas pelo FDAIE',
};

export type Num = number | null;
export type MeSnapshot = {
  /** Últimos 14 dias, do mais antigo para hoje (AAAA-MM-DD). */
  days: string[];
  steps: Num[]; sleepMin: Num[]; waterMl: Num[]; waterGoal: number; restingHr: Num[]; weightKg: Num[];
  workouts: number[]; workoutMin: number[]; fastingH: number[]; fastsDone: number[];
  habitsFrac: Num[]; mood: Num[]; tasksDone: number[];
  spending: { month: number; prevMonthSameDays: number; currency: string } | null;
  reading: { books: number; texts: number; last: string | null } | null;
  music: { topArtist: string | null; plays: number } | null;
  phone: { top: { name: string; n: number }[]; events: number } | null;
};

export type Insight = { id: string; area: MeArea; title: string; text: string; tone: 'bom' | 'atencao' | 'neutro' };

const ok = (v: Num): v is number => typeof v === 'number' && Number.isFinite(v);
export function avg(list: Num[]): number | null {
  const v = list.filter(ok);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
export const sum = (list: Num[]) => list.filter(ok).reduce((a, b) => a + b, 0);
const last7 = <T,>(l: T[]) => l.slice(-7);
const prev7 = <T,>(l: T[]) => l.slice(-14, -7);

/** Comparação da última semana com a anterior: médias e variação relativa (null sem dados nas duas). */
export function weekChange(list: Num[]): { now: number | null; before: number | null; change: number | null } {
  const now = avg(last7(list));
  const before = avg(prev7(list));
  const change = now !== null && before !== null && before > 0 ? (now - before) / before : null;
  return { now, before, change };
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)} por cento`;
const int = (n: number) => formatNumber(Math.round(n));
const hm = (min: number) => { const h = Math.floor(min / 60); const m = Math.round(min % 60); return m ? `${h} h ${m} min` : `${h} h`; };
const dec = (n: number) => n.toFixed(1).replace('.', ',');

/** Média de y nos dias em que x cumpre a condição, contra os restantes (pares com os dois valores). */
export function splitMean(x: Num[], y: Num[], cond: (v: number) => boolean): { yes: number | null; no: number | null; n: number } {
  const yes: number[] = [], no: number[] = [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const a = x[i], b = y[i];
    if (!ok(a) || !ok(b)) continue;
    (cond(a) ? yes : no).push(b);
  }
  const m = (l: number[]) => (l.length ? l.reduce((p, q) => p + q, 0) / l.length : null);
  return { yes: m(yes), no: m(no), n: yes.length + no.length };
}

/** Observações da semana, por ordem de interesse. Só usa as áreas pedidas. */
export function insights(s: MeSnapshot, areas: MeArea[] = ME_AREAS): Insight[] {
  const on = new Set(areas);
  const out: Insight[] = [];

  if (on.has('saude')) {
    const st = weekChange(s.steps);
    if (st.now !== null) {
      const ch = st.change;
      out.push({
        id: 'passos', area: 'saude', get title() { return tSaude('health_insights.passos'); },
        text: `Média de ${int(st.now)} passos por dia nos últimos 7 dias${ch !== null && Math.abs(ch) >= 0.1 ? `, ${ch > 0 ? 'mais' : 'menos'} ${pct(ch)} do que na semana anterior` : ''}.`,
        tone: ch !== null && ch <= -0.2 ? 'atencao' : ch !== null && ch >= 0.1 ? 'bom' : 'neutro',
      });
    }
    const w = last7(s.waterMl);
    const hit = w.filter((v) => ok(v) && s.waterGoal > 0 && v >= s.waterGoal).length;
    if (w.some(ok)) out.push({ id: 'agua', area: 'saude', get title() { return tSaude('health_insights.agua'); }, text: `Cumpriu a meta de água em ${hit} dos últimos 7 dias.`, tone: hit >= 5 ? 'bom' : hit <= 2 ? 'atencao' : 'neutro' });
    const hr = weekChange(s.restingHr);
    if (hr.now !== null && hr.before !== null && Math.abs(hr.now - hr.before) >= 3) {
      out.push({ id: 'coracao', area: 'saude', get title() { return tSaude('health_insights.frequencia_repouso'); }, text: `Média de ${Math.round(hr.now)} batimentos por minuto, ${hr.now > hr.before ? 'acima' : 'abaixo'} da semana anterior (${Math.round(hr.before)}). Cansaço, doença ou pouco sono podem subi-la.`, tone: hr.now > hr.before ? 'atencao' : 'bom' });
    }
    const kg = s.weightKg.filter(ok);
    if (kg.length >= 2 && Math.abs(kg[kg.length - 1] - kg[0]) >= 0.5) {
      const d = kg[kg.length - 1] - kg[0];
      out.push({ id: 'peso', area: 'saude', get title() { return tSaude('health_insights.peso'); }, text: `${d > 0 ? 'Subiu' : 'Desceu'} ${dec(Math.abs(d))} kg nos registos dos últimos 14 dias.`, tone: 'neutro' });
    }
  }

  if (on.has('sono')) {
    const sl = avg(last7(s.sleepMin));
    if (sl !== null) {
      out.push({
        id: 'sono', area: 'sono', get title() { return tSaude('health_insights.sono'); },
        text: sl < 420 ? `Dormiu em média ${hm(sl)} por noite. A referência para adultos é de 7 a 9 horas.` : `Dormiu em média ${hm(sl)} por noite nos últimos 7 dias.`,
        tone: sl < 420 ? 'atencao' : 'bom',
      });
    }
    if (on.has('habitos')) {
      const r = splitMean(s.sleepMin, s.mood, (v) => v >= 420);
      if (r.n >= 6 && r.yes !== null && r.no !== null && r.yes - r.no >= 0.5) {
        out.push({ id: 'sono-humor', area: 'sono', get title() { return tSaude('health_insights.sono_humor'); }, text: 'Nos dias depois de dormir 7 horas ou mais, o humor registado no diário foi melhor.', tone: 'neutro' });
      }
    }
  }

  if (on.has('treino')) {
    const n = sum(last7(s.workouts)), before = sum(prev7(s.workouts));
    const min = sum(last7(s.workoutMin));
    if (n || before) out.push({ id: 'treino', area: 'treino', get title() { return tSaude('health_insights.treino'); }, text: `${n} ${n === 1 ? 'treino' : 'treinos'} nos últimos 7 dias${min ? `, ${int(min)} minutos` : ''}${before ? ` (${before} na semana anterior)` : ''}.`, tone: n >= before && n > 0 ? 'bom' : n === 0 ? 'atencao' : 'neutro' });
    if (on.has('habitos')) {
      const r = splitMean(s.workouts, s.mood, (v) => v > 0);
      if (r.n >= 6 && r.yes !== null && r.no !== null && r.yes - r.no >= 0.5) {
        out.push({ id: 'treino-humor', area: 'treino', get title() { return tSaude('health_insights.treino_humor'); }, text: 'Nos dias com treino, o humor registado no diário foi melhor do que nos outros.', tone: 'neutro' });
      }
    }
  }

  if (on.has('jejum')) {
    const done = sum(last7(s.fastsDone)), hours = last7(s.fastingH).filter((v) => v > 0);
    if (hours.length) out.push({ id: 'jejum', area: 'jejum', get title() { return tSaude('health_insights.jejum'); }, text: `${done} ${done === 1 ? 'jejum cumprido' : 'jejuns cumpridos'} nos últimos 7 dias, com média de ${dec(hours.reduce((a, b) => a + b, 0) / hours.length)} horas.`, tone: done >= 4 ? 'bom' : 'neutro' });
  }

  if (on.has('habitos')) {
    const h = weekChange(s.habitsFrac);
    if (h.now !== null) out.push({ id: 'habitos', area: 'habitos', get title() { return tSaude('health_insights.habitos'); }, text: `Cumpriu ${Math.round(h.now * 100)} por cento dos hábitos previstos nos últimos 7 dias.`, tone: h.now >= 0.7 ? 'bom' : h.now < 0.4 ? 'atencao' : 'neutro' });
    const m = avg(last7(s.mood));
    if (m !== null) out.push({ id: 'humor', area: 'habitos', get title() { return tSaude('health_insights.humor'); }, text: `Humor médio de ${dec(m)} em 5 nos dias com entrada no diário.`, tone: m >= 3.5 ? 'bom' : m < 2.5 ? 'atencao' : 'neutro' });
  }

  if (on.has('tarefas')) {
    const t = sum(last7(s.tasksDone)), b = sum(prev7(s.tasksDone));
    if (t || b) out.push({ id: 'tarefas', area: 'tarefas', get title() { return tSaude('health_insights.tarefas'); }, text: `${t} ${t === 1 ? 'tarefa concluída' : 'tarefas concluídas'} nos últimos 7 dias${b ? ` (${b} na semana anterior)` : ''}.`, tone: t >= b ? 'bom' : 'neutro' });
  }

  if (on.has('financas') && s.spending && (s.spending.month > 0 || s.spending.prevMonthSameDays > 0)) {
    const { month, prevMonthSameDays: prev, currency } = s.spending;
    const ch = prev > 0 ? (month - prev) / prev : null;
    out.push({
      id: 'gastos', area: 'financas', get title() { return tSaude('health_insights.despesas_mes'); },
      text: `${int(month)} ${currency} gastos este mês${ch !== null && Math.abs(ch) >= 0.1 ? `, ${ch > 0 ? 'mais' : 'menos'} ${pct(ch)} do que no mesmo período do mês passado` : ''}.`,
      tone: ch !== null && ch >= 0.2 ? 'atencao' : 'neutro',
    });
  }

  if (on.has('leitura') && s.reading && (s.reading.books || s.reading.texts)) {
    out.push({ id: 'leitura', area: 'leitura', get title() { return tSaude('health_insights.leitura'); }, text: `${s.reading.books + s.reading.texts} leituras recentes${s.reading.last ? `, a última: ${s.reading.last}` : ''}.`, tone: 'neutro' });
  }
  if (on.has('musica') && s.music?.topArtist) {
    out.push({ id: 'musica', area: 'musica', get title() { return tSaude('health_insights.musica'); }, text: `Artista mais ouvido: ${s.music.topArtist}.`, tone: 'neutro' });
  }
  if (on.has('telefone') && s.phone && s.phone.top.length) {
    out.push({ id: 'telefone', area: 'telefone', get title() { return tSaude('health_insights.uso_telefone'); }, text: `Apps do FDAIE mais abertas nos últimos 30 dias: ${s.phone.top.slice(0, 3).map((x) => x.name).join(', ')}.`, tone: 'neutro' });
  }

  const rank = { atencao: 0, bom: 1, neutro: 2 } as const;
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

/** Pontuação do dia, de 0 a 100, a partir das metas disponíveis (passos, água, sono, hábitos, treino ou jejum). */
export function dayScore(o: { steps?: number | null; stepGoal: number; waterMl?: number | null; waterGoal: number; sleepMin?: number | null; sleepGoal: number; habitsFrac?: number | null; moved?: boolean }): number {
  const parts: number[] = [];
  if (ok(o.steps ?? null)) parts.push(Math.min(1, (o.steps as number) / Math.max(1, o.stepGoal)));
  parts.push(Math.min(1, (o.waterMl ?? 0) / Math.max(1, o.waterGoal)));
  if (ok(o.sleepMin ?? null)) parts.push(Math.min(1, (o.sleepMin as number) / Math.max(60, o.sleepGoal)));
  if (ok(o.habitsFrac ?? null)) parts.push(Math.max(0, Math.min(1, o.habitsFrac as number)));
  if (o.moved !== undefined) parts.push(o.moved ? 1 : 0);
  return parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) : 0;
}

/** Texto para o modelo local reescrever as observações de forma natural (sem inventar dados). */
export function phrasePrompt(list: Insight[]): string {
  return [
    'Reescreve estas observações num parágrafo curto, em português de Portugal pré-acordo, tom calmo e directo.',
    'Não acrescentes números nem conselhos médicos. Não uses travessões.',
    ...list.slice(0, 6).map((i) => `- ${i.title}: ${i.text}`),
  ].join('\n');
}

/** Cópia em JSON legível do que a Visão 360 usa, para a pessoa guardar. */
export function exportSnapshot(s: MeSnapshot, areas: MeArea[], at = new Date()): string {
  const on = new Set(areas);
  const pick = <T,>(a: MeArea, v: T) => (on.has(a) ? v : undefined);
  return JSON.stringify({
    exportado: at.toISOString(),
    nota: 'Visão 360 do FDAIE: dados calculados neste telefone. Nada foi enviado para servidores.',
    dias: s.days,
    saude: pick('saude', { passos: s.steps, agua_ml: s.waterMl, meta_agua_ml: s.waterGoal, frequencia_repouso: s.restingHr, peso_kg: s.weightKg }),
    sono: pick('sono', { minutos: s.sleepMin }),
    treino: pick('treino', { treinos: s.workouts, minutos: s.workoutMin }),
    jejum: pick('jejum', { horas: s.fastingH, cumpridos: s.fastsDone }),
    habitos: pick('habitos', { fraccao: s.habitsFrac, humor: s.mood }),
    tarefas: pick('tarefas', { concluidas: s.tasksDone }),
    financas: pick('financas', s.spending),
    leitura: pick('leitura', s.reading),
    musica: pick('musica', s.music),
    telefone: pick('telefone', s.phone),
    observacoes: insights(s, areas),
  }, null, 2);
}
