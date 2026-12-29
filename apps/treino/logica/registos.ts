// Dias de treino, sequência semanal sem pressão, calendário do mês e recordes pessoais.
import { oneRm, workSets } from './progressao';
import { sessionMinutes } from './volume';
import type { CircuitLog, ExRef, WorkoutSession } from './tipos';

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parse = (k: string) => { const [y, m, d] = k.split('-').map((x) => parseInt(x, 10)); return new Date(y, (m || 1) - 1, d || 1); };

/** Minutos de treino por dia (treinos registados e circuitos antigos). */
export function trainingDays(sessions: WorkoutSession[], circuits: CircuitLog[] = [], now = Date.now()): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of sessions) { const d = dayKey(s.startedAt); m.set(d, (m.get(d) ?? 0) + sessionMinutes(s, now)); }
  for (const c of circuits) { const t = Date.parse(c.at); if (Number.isFinite(t)) { const d = dayKey(t); m.set(d, (m.get(d) ?? 0) + Math.max(0, c.minutes || 0)); } }
  return m;
}

/** Segunda-feira da semana de um dia. */
export function weekStart(t: number): string {
  const d = new Date(t);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d.getTime());
}

/**
 * Sequência semanal: semanas seguidas com pelo menos `target` treinos. A semana actual só conta quando já cumpriu,
 * e nunca quebra a sequência enquanto não acabar (sem pressão a meio da semana).
 */
export function weeklyStreak(days: Map<string, number>, target: number, now = Date.now()): { weeks: number; thisWeek: number; target: number } {
  const per = new Map<string, number>();
  for (const d of days.keys()) { const w = weekStart(parse(d).getTime()); per.set(w, (per.get(w) ?? 0) + 1); }
  const t = Math.max(1, target);
  const cur = weekStart(now);
  const thisWeek = per.get(cur) ?? 0;
  let weeks = thisWeek >= t ? 1 : 0;
  const d = parse(cur);
  for (;;) {
    d.setDate(d.getDate() - 7);
    if ((per.get(dayKey(d.getTime())) ?? 0) >= t) weeks++; else break;
  }
  return { weeks, thisWeek, target: t };
}

/** Grelha do mês (semanas de segunda a domingo): null fora do mês. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  const out: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
  return out;
}

export type PersonalRecord = { ex: ExRef; kg: number; reps: number; rm: number; seconds: number; at: number; sessions: number };

/** Melhor marca de cada exercício (por 1RM estimado, carga, repetições ou tempo), do mais recente para o mais antigo. */
export function personalRecords(sessions: WorkoutSession[]): PersonalRecord[] {
  const m = new Map<string, PersonalRecord>();
  for (const s of sessions) {
    for (const e of s.exercises) {
      const w = workSets(e.sets);
      if (!w.length) continue;
      const cur = m.get(e.ex.id) ?? { ex: e.ex, kg: 0, reps: 0, rm: 0, seconds: 0, at: s.startedAt, sessions: 0 };
      cur.sessions++;
      for (const st of w) {
        const rm = oneRm(st.kg, st.reps);
        const better = rm > cur.rm + 0.01 || (rm === 0 && cur.rm === 0 && (st.kg > cur.kg || (st.kg === cur.kg && st.reps > cur.reps) || st.seconds > cur.seconds));
        if (better) { cur.rm = Math.max(cur.rm, rm); cur.kg = st.kg; cur.reps = st.reps; cur.seconds = Math.max(cur.seconds, st.seconds); cur.at = s.startedAt; }
      }
      cur.ex = e.ex;
      m.set(e.ex.id, cur);
    }
  }
  return [...m.values()].sort((a, b) => b.at - a.at);
}

/** Recordes batidos num treino (séries marcadas como recorde). */
export const prsIn = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done && x.pr).length, 0);
