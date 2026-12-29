// Recordes, 1RM estimado e sobrecarga progressiva. Regras primeiro: o modelo local só explica, nunca decide a carga.
import type { ExKind, Progression, Routine, RoutineItem, SetLog, WorkoutSession } from './tipos';

/** 1RM estimado: média de Epley e Brzycki entre 2 e 10 repetições; sem estimativa acima de 12 (pouco fiável). */
export function oneRm(kg: number, reps: number): number {
  if (!(kg > 0) || !(reps > 0) || reps > 12) return 0;
  if (reps === 1) return kg;
  const epley = kg * (1 + reps / 30);
  const brzycki = kg * 36 / (37 - reps);
  return Math.round(((epley + brzycki) / 2) * 10) / 10;
}

/** Carga para um número de repetições a partir do 1RM (inverso de Epley), arredondada ao passo dado. */
export function loadFor(rm: number, reps: number, stepKg = 2.5): number {
  if (!(rm > 0) || !(reps > 0)) return 0;
  const raw = reps === 1 ? rm : rm / (1 + reps / 30);
  return Math.max(0, Math.floor(raw / stepKg) * stepKg);
}

/** Séries que contam para recordes e progressão: feitas e não de aquecimento. */
export const workSets = (sets: SetLog[]) => sets.filter((s) => s.done && s.type !== 'aquecimento');

export type Records = { kg: number; rm: number; reps: number; seconds: number; volume: number; km: number };
export const NO_RECORDS: Records = { kg: 0, rm: 0, reps: 0, seconds: 0, volume: 0, km: 0 };

export function recordsFor(exId: string, sessions: WorkoutSession[], excludeId?: string): Records {
  const r: Records = { ...NO_RECORDS };
  for (const s of sessions) {
    if (s.id === excludeId) continue;
    for (const e of s.exercises) {
      if (e.ex.id !== exId) continue;
      let vol = 0;
      for (const st of workSets(e.sets)) {
        r.kg = Math.max(r.kg, st.kg);
        r.rm = Math.max(r.rm, oneRm(st.kg, st.reps));
        if (!st.kg) r.reps = Math.max(r.reps, st.reps);
        r.seconds = Math.max(r.seconds, st.seconds);
        r.km = Math.max(r.km, st.km);
        vol += st.kg * st.reps;
      }
      r.volume = Math.max(r.volume, vol);
    }
  }
  return r;
}

const hasAny = (r: Records) => r.kg > 0 || r.reps > 0 || r.seconds > 0 || r.km > 0;

/** Uma série feita agora bate um recorde anterior? A primeira vez num exercício não conta como recorde. */
export function isPr(st: SetLog, kind: ExKind, prev: Records): boolean {
  if (!st.done || st.type === 'aquecimento' || !hasAny(prev)) return false;
  if (kind === 'tempo') return st.seconds > 0 && st.seconds > prev.seconds;
  if (kind === 'cardio') return st.km > 0 && st.km > prev.km;
  if (st.kg > 0) return st.kg > prev.kg || oneRm(st.kg, st.reps) > prev.rm + 0.05;
  return st.reps > 0 && st.reps > prev.reps;
}

/** Que recorde é (para a mensagem). */
export function prKind(st: SetLog, kind: ExKind, prev: Records): 'carga' | '1rm' | 'reps' | 'tempo' | 'distancia' | null {
  if (!isPr(st, kind, prev)) return null;
  if (kind === 'tempo') return 'tempo';
  if (kind === 'cardio') return 'distancia';
  if (st.kg > 0) return st.kg > prev.kg ? 'carga' : '1rm';
  return 'reps';
}

/** Treinos anteriores com este exercício, do mais recente para o mais antigo (só as séries de trabalho). */
export function historyOf(exId: string, sessions: WorkoutSession[], limit = 6): SetLog[][] {
  const out: SetLog[][] = [];
  for (let i = sessions.length - 1; i >= 0 && out.length < limit; i--) {
    const e = sessions[i].exercises.find((x) => x.ex.id === exId);
    const w = e ? workSets(e.sets) : [];
    if (w.length) out.push(w);
  }
  return out;
}

/** Últimas séries feitas (com aquecimento), para mostrar "anterior" ao lado de cada série. */
export function lastSetsFor(exId: string, sessions: WorkoutSession[]): SetLog[] | null {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const e = sessions[i].exercises.find((x) => x.ex.id === exId && x.sets.some((s) => s.done));
    if (e) return e.sets.filter((s) => s.done);
  }
  return null;
}

export type Target = { kg: number; reps: number; seconds: number; sets: number; reason: string; kind: 'subir' | 'manter' | 'aliviar' | 'primeira' };

/** Esforço relatado alto: RIR 0 ou RPE 9,5 ou mais em alguma série de trabalho. */
const veryHard = (sets: SetLog[]) => sets.some((s) => (s.rir !== undefined && s.rir !== null && s.rir <= 0) || (s.rpe !== undefined && s.rpe !== null && s.rpe >= 9.5));
/** Esforço relatado baixo: todas as séries com RIR 3 ou mais (ou RPE 7 ou menos). */
const easy = (sets: SetLog[]) => sets.length > 0 && sets.every((s) => (s.rir !== undefined && s.rir !== null && s.rir >= 3) || (s.rpe !== undefined && s.rpe !== null && s.rpe <= 7));
const fmt = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

/**
 * Próximo alvo de um exercício de uma rotina, a partir do histórico:
 *  linear: cumpriu todas as séries e repetições, sobe o passo; falhou três vezes seguidas, alivia 10%.
 *  dupla: sobe uma repetição até ao limite (reps + 4 por omissão); no limite em todas as séries, sobe a carga e volta ao início.
 *  tempo: sobe 5 segundos quando cumpre o tempo em todas as séries.
 * O esforço relatado ajusta: muito difícil mantém; muito fácil permite subir mesmo sem cumprir a última repetição.
 */
export function nextTarget(it: RoutineItem, progression: Progression, step: number, sessions: WorkoutSession[]): Target {
  const hist = historyOf(it.ex.id, sessions, 4);
  const base: Target = { kg: it.kg, reps: it.reps, seconds: it.seconds, sets: it.sets, reason: 'Primeira vez: comece leve e com boa técnica.', kind: 'primeira' };
  if (!hist.length) return base;
  const last = hist[0];
  const lastKg = Math.max(...last.map((s) => s.kg));
  const lastMinReps = Math.min(...last.map((s) => s.reps));
  const lastMinSec = Math.min(...last.map((s) => s.seconds));
  const hit = (sets: SetLog[], kg: number) => sets.length >= it.sets && sets.every((s) => s.reps >= it.reps && s.kg >= kg - 0.01);
  const kg0 = lastKg || it.kg;
  const stepKg = step > 0 ? step : 2.5;
  const keep: Target = { kg: kg0, reps: it.reps, seconds: it.ex.kind === 'forca' ? 0 : Math.max(it.seconds, lastMinSec), sets: it.sets, reason: 'Mantenha a carga e procure todas as repetições.', kind: 'manter' };

  if (it.ex.kind !== 'forca' || progression === 'tempo') {
    const secHit = last.length >= it.sets && last.every((s) => s.seconds >= it.seconds);
    if (progression === 'nenhuma' || !secHit) return { ...keep, seconds: Math.max(it.seconds, lastMinSec), reason: secHit ? 'Mantenha.' : 'Mantenha o tempo até o cumprir em todas as séries.' };
    return { ...keep, seconds: Math.max(it.seconds, lastMinSec) + 5, reason: 'Cumpriu o tempo: mais 5 segundos.', kind: 'subir' };
  }
  if (progression === 'nenhuma') return { ...keep, reps: Math.max(it.reps, lastMinReps), reason: 'Sem progressão automática nesta rotina.' };

  // Três falhas seguidas com a mesma carga: alívio de 10%.
  const fails = hist.slice(0, 3);
  if (fails.length === 3 && fails.every((h) => !hit(h, kg0) && Math.abs(Math.max(...h.map((s) => s.kg)) - kg0) < 0.01) && kg0 > 0) {
    const kg = Math.max(0, Math.floor((kg0 * 0.9) / stepKg) * stepKg);
    return { ...keep, kg, reason: `Três treinos sem cumprir ${it.reps} repetições: alivie para ${fmt(kg)} kg e volte a subir.`, kind: 'aliviar' };
  }
  if (veryHard(last) && !hit(last, kg0)) return { ...keep, reason: 'Esforço máximo no último treino: mantenha a carga.' };

  if (progression === 'linear') {
    if ((hit(last, kg0) || (easy(last) && lastMinReps >= it.reps - 1)) && kg0 > 0) return { ...keep, kg: kg0 + stepKg, reason: `Cumpriu tudo com ${fmt(kg0)} kg: mais ${fmt(stepKg)} kg.`, kind: 'subir' };
    if (hit(last, kg0) && kg0 === 0) return { ...keep, reps: it.reps + 1, reason: 'Cumpriu tudo: mais uma repetição.', kind: 'subir' };
    return keep;
  }
  // Dupla.
  const top = it.repsMax && it.repsMax > it.reps ? it.repsMax : it.reps + 4;
  const allTop = last.length >= it.sets && last.every((s) => s.reps >= top);
  if (allTop) {
    if (kg0 > 0) return { ...keep, kg: kg0 + stepKg, reps: it.reps, reason: `Chegou às ${top} repetições: mais ${fmt(stepKg)} kg e volte a ${it.reps}.`, kind: 'subir' };
    return { ...keep, reps: top, sets: it.sets + (it.sets < 5 ? 1 : 0), reason: it.sets < 5 ? `Chegou às ${top} repetições: mais uma série.` : 'Chegou ao limite: experimente uma variação mais difícil.', kind: 'subir' };
  }
  const allHit = last.length >= it.sets && last.every((s) => s.reps >= Math.max(it.reps, lastMinReps));
  const reps = Math.max(it.reps, Math.min(top, lastMinReps + (allHit ? 1 : 0)));
  return { ...keep, reps, reason: reps > lastMinReps ? `Procure ${reps} repetições em todas as séries.` : `Repita ${reps} repetições até as cumprir todas.`, kind: reps > lastMinReps ? 'subir' : 'manter' };
}

/** Séries de aquecimento para uma carga de trabalho com barra: 40%, 60% e 80%, arredondadas ao passo. */
export function warmupSets(workKg: number, barKg = 20, count = 3, stepKg = 2.5): SetLog[] {
  if (!(workKg > barKg) || count <= 0) return [];
  const pcts = count === 1 ? [0.6] : count === 2 ? [0.5, 0.75] : [0.4, 0.6, 0.8];
  const reps = count === 1 ? [5] : count === 2 ? [8, 4] : [8, 5, 3];
  return pcts.map((p, i) => ({ kg: Math.max(barKg, Math.round((workKg * p) / stepKg) * stepKg), reps: reps[i], seconds: 0, km: 0, done: false, type: 'aquecimento' as const }));
}

/** Séries iniciais de um item de rotina, com o alvo e (opcionalmente) aquecimento. */
export function setsForItem(it: RoutineItem, r: Pick<Routine, 'progression' | 'step'> | null, sessions: WorkoutSession[], barKg = 20): { sets: SetLog[]; target: Target } {
  const target = nextTarget(it, r?.progression ?? 'nenhuma', r?.step ?? 2.5, sessions);
  const work: SetLog[] = Array.from({ length: Math.max(1, target.sets) }, () => ({ reps: target.reps, kg: target.kg, seconds: it.ex.kind === 'forca' ? 0 : target.seconds, km: 0, done: false, type: 'normal' as const }));
  const warm = it.warmup && it.ex.kind === 'forca' ? warmupSets(target.kg, it.ex.equipment === 'barbell' ? barKg : 0, it.warmup) : [];
  return { sets: [...warm, ...work], target };
}

/** Série de 1RM estimado por treino (o melhor de cada treino), para o gráfico de evolução. */
export function rmSeries(exId: string, sessions: WorkoutSession[]): { t: number; rm: number; kg: number }[] {
  const out: { t: number; rm: number; kg: number }[] = [];
  for (const s of sessions) {
    const e = s.exercises.find((x) => x.ex.id === exId);
    if (!e) continue;
    const w = workSets(e.sets);
    if (!w.length) continue;
    out.push({ t: s.startedAt, rm: Math.max(0, ...w.map((x) => oneRm(x.kg, x.reps))), kg: Math.max(0, ...w.map((x) => x.kg)) });
  }
  return out.sort((a, b) => a.t - b.t);
}
