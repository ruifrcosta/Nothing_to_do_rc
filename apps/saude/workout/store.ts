// Dados do Treino: rotinas, plano semanal, treinos registados, peso e medidas. Guardado no telefone (SQLite; cópia na nuvem opcional).
// Funcionalidades inspiradas no openGym (AGPL), reescritas de raiz para o NOTHING: nenhum código copiado.
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { loadBound, onAreaChange, persistBound, prepareArea, writesIdle, type Binding } from '@nothing/core/db';
import { startAutoSync } from '@nothing/services/sync';
import { circuitsToRows, measuresToRows, rowsToCircuits, rowsToMeasures, type MeasureRow } from '@nothing/core/schema';
import { isoOf, parseISO, todayISO, uid } from '@nothing/services/productivity/shared';
import type { FreeEx } from './biblioteca';
import { hcWriteWeight, hcWriteWorkout } from '../health/connect';

export type ExKind = 'forca' | 'tempo' | 'cardio';
export type ExRef = { id: string; name: string; muscles: string[]; equipment: string | null; image?: string | null; kind: ExKind; custom?: boolean; description?: string };
export type RoutineItem = { uid: string; ex: ExRef; sets: number; reps: number; kg: number; seconds: number; rest: number; superset?: boolean };
export type Progression = 'nenhuma' | 'linear' | 'dupla';
export type Routine = { id: string; name: string; items: RoutineItem[]; progression: Progression; step: number; createdAt: number };
export type SetLog = { reps: number; kg: number; seconds: number; km: number; done: boolean; rir?: number | null; pr?: boolean };
export type SessionEx = { uid: string; ex: ExRef; sets: SetLog[]; rest: number; superset?: boolean };
export type WorkoutSession = { id: string; routineId: string | null; name: string; startedAt: number; endedAt?: number; bodyWeight?: number | null; exercises: SessionEx[] };
export type BodyEntry = { date: string; kg: number };
export type Measure = { date: string; waist?: number; chest?: number; hips?: number; arm?: number; thigh?: number; fat?: number };
export type WorkoutPrefs = { defaultRest: number; askWeight: boolean; goalWeight: number | null; effort: boolean };
/** Plano semanal: rotina por dia da semana (0 é domingo), e trocas só para uma data. */
export type WeekPlan = { days: Record<string, string | null>; overrides: Record<string, string | null> };
/** Treinos guiados antigos (circuitos), mantidos no histórico. */
export type CircuitLog = { at: string; planId: string; minutes: number; partial?: boolean };

export const KIND_LABEL: Record<ExKind, string> = { forca: 'Séries e carga', tempo: 'Tempo', cardio: 'Cardio' };
export const MEASURE_LABEL: Record<Exclude<keyof Measure, 'date'>, string> = { waist: 'Cintura (cm)', chest: 'Peito (cm)', hips: 'Anca (cm)', arm: 'Braço (cm)', thigh: 'Coxa (cm)', fat: 'Gordura corporal (%)' };

type State = {
  ready: boolean; routines: Routine[]; plan: WeekPlan; sessions: WorkoutSession[]; active: WorkoutSession | null;
  body: BodyEntry[]; measures: Measure[]; custom: ExRef[]; prefs: WorkoutPrefs; circuits: CircuitLog[];
};
const DEFAULT_PREFS: WorkoutPrefs = { defaultRest: 90, askWeight: true, goalWeight: null, effort: false };
let state: State = { ready: false, routines: [], plan: { days: {}, overrides: {} }, sessions: [], active: null, body: [], measures: [], custom: [], prefs: DEFAULT_PREFS, circuits: [] };
const subs = new Set<(s: State) => void>();
let loading: Promise<void> | null = null;
const KEYS: Partial<Record<keyof State, string>> = {
  routines: 'workout:routines', plan: 'workout:plan', sessions: 'workout:sessions', active: 'workout:active',
  body: 'workout:body', measures: 'workout:measures', custom: 'workout:custom', prefs: 'workout:prefs', circuits: 'workout:history',
};

// Base local (SQLite). Peso e medidas partilham a tabela workout_measurements (kind peso ou medidas).
// Se a base falhar, o Treino continua com o armazenamento antigo (KEYS).
let useSql = false;
type Persisted = Omit<State, 'ready' | 'body' | 'measures'> & { meas: MeasureRow[] };
const BIND: Binding<Persisted> = {
  routines: { table: 'workout_routines' }, sessions: { table: 'workout_sessions' }, custom: { table: 'workout_exercises' },
  circuits: { table: 'workout_circuits', toRows: circuitsToRows, fromRows: rowsToCircuits },
  meas: { table: 'workout_measurements' },
  plan: { setting: 'workout:plan' }, prefs: { setting: 'workout:prefs' }, active: { local: 'workout:active' },
};
const toPersisted = (s: Partial<State>, full: State): Partial<Persisted> => {
  const { body, measures, ready: _r, ...rest } = s;
  const out: Partial<Persisted> = rest;
  if (body !== undefined || measures !== undefined) out.meas = measuresToRows(full.body, full.measures);
  return out;
};

function emit(next: Partial<State>, persist = true) {
  const prev = state;
  state = { ...state, ...next };
  subs.forEach((f) => f(state));
  if (!persist) return;
  if (useSql) {
    const p = toPersisted(next, state);
    const before = { ...toPersisted(prev, prev), meas: measuresToRows(prev.body, prev.measures) } as Persisted;
    persistBound(BIND, before, p);
  } else (Object.keys(next) as (keyof State)[]).forEach((k) => { const key = KEYS[k]; if (key) save(key, state[k]); });
}

/** Protege contra linhas incompletas (cópias antigas ou vindas da nuvem): sem exercícios ou datas, o ecrã fechava. */
export function cleanSessions(list: unknown): WorkoutSession[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && Number.isFinite(x.startedAt))
    .map((x) => ({ ...x, name: typeof x.name === 'string' ? x.name : 'Treino', exercises: (Array.isArray(x.exercises) ? x.exercises : []).filter((e: any) => e && e.ex).map((e: any) => ({ ...e, sets: Array.isArray(e.sets) ? e.sets : [] })) }));
}
export function cleanRoutines(list: unknown): Routine[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x) => x && typeof x === 'object' && typeof x.id === 'string')
    .map((x) => ({ ...x, name: typeof x.name === 'string' ? x.name : 'Rotina', items: (Array.isArray(x.items) ? x.items : []).filter((i: any) => i && i.ex) }));
}

async function readSql(): Promise<Omit<State, 'ready'>> {
  const v = await loadBound(BIND);
  const m = rowsToMeasures(v.meas ?? []);
  return {
    routines: cleanRoutines(v.routines), plan: { days: v.plan?.days ?? {}, overrides: v.plan?.overrides ?? {} }, sessions: cleanSessions(v.sessions), active: cleanSessions(v.active ? [v.active] : [])[0] ?? null,
    body: m.body as BodyEntry[], measures: m.measures as Measure[], custom: v.custom ?? [], prefs: { ...DEFAULT_PREFS, ...(v.prefs ?? {}) }, circuits: v.circuits ?? [],
  };
}

export function ensureWorkout() {
  if (!loading) {
    loading = (async () => {
      useSql = await prepareArea('workout');
      if (useSql) startAutoSync();
      if (useSql) {
        try {
          state = { ...(await readSql()), ready: true };
          subs.forEach((f) => f(state));
          onAreaChange('workout', reloadWorkout);
          return;
        } catch { useSql = false; }
      }
      const [routines, plan, sessions, active, body, measures, custom, prefs, circuits] = await Promise.all([
        load<Routine[]>('workout:routines', []), load<WeekPlan>('workout:plan', { days: {}, overrides: {} }), load<WorkoutSession[]>('workout:sessions', []),
        load<WorkoutSession | null>('workout:active', null), load<BodyEntry[]>('workout:body', []), load<Measure[]>('workout:measures', []),
        load<ExRef[]>('workout:custom', []), load<WorkoutPrefs>('workout:prefs', DEFAULT_PREFS), load<CircuitLog[]>('workout:history', []),
      ]);
      const arr = <T,>(x: T[] | null | undefined) => (Array.isArray(x) ? x : []);
      state = {
        ready: true, routines: cleanRoutines(routines), plan: { days: plan?.days ?? {}, overrides: plan?.overrides ?? {} }, sessions: cleanSessions(sessions), active: cleanSessions(active ? [active] : [])[0] ?? null,
        body: arr(body), measures: arr(measures), custom: arr(custom), prefs: { ...DEFAULT_PREFS, ...(prefs ?? {}) }, circuits: arr(circuits),
      };
      subs.forEach((f) => f(state));
    })();
  }
  return loading;
}
async function reloadWorkout() {
  await writesIdle();
  // O treino em curso é só deste telefone: não muda com a sincronização.
  try { const v = await readSql(); emit({ ...v, active: state.active }, false); } catch {}
}
export const getWorkout = async () => { await ensureWorkout(); return state; };
export function useWorkout() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); ensureWorkout(); setS(state); return () => { subs.delete(setS); }; }, []);
  return s;
}

// Nomes em português para os exercícios mais comuns; os restantes ficam com o nome original.
export const PT_NAMES: Record<string, string> = {
  'Barbell_Bench_Press_-_Medium_Grip': 'Supino com barra', Dumbbell_Bench_Press: 'Supino com halteres', Barbell_Squat: 'Agachamento com barra',
  Bodyweight_Squat: 'Agachamento livre', Goblet_Squat: 'Agachamento cálice', Barbell_Deadlift: 'Peso morto', Romanian_Deadlift: 'Peso morto romeno',
  Pullups: 'Elevações', Pushups: 'Flexões', Dumbbell_Bicep_Curl: 'Rosca de bíceps com halteres', Standing_Military_Press: 'Press militar de pé',
  Dumbbell_Shoulder_Press: 'Press de ombros com halteres', Bent_Over_Barbell_Row: 'Remada curvada com barra', Seated_Cable_Rows: 'Remada sentada no cabo',
  Inverted_Row: 'Remada invertida', 'Wide-Grip_Lat_Pulldown': 'Puxada à frente, pega larga', Plank: 'Prancha', Dumbbell_Lunges: 'Afundos com halteres',
  Bodyweight_Walking_Lunge: 'Afundos a andar', 'Dips_-_Triceps_Version': 'Fundos para tríceps', Cable_Rope_Overhead_Triceps_Extension: 'Extensão de tríceps no cabo',
  Side_Lateral_Raise: 'Elevação lateral', Leg_Press: 'Prensa de pernas', Standing_Calf_Raises: 'Elevação de gémeos de pé', Barbell_Hip_Thrust: 'Impulso de anca com barra',
  Barbell_Glute_Bridge: 'Ponte de glúteos com barra', Cable_Crunch: 'Abdominal no cabo', Crunches: 'Abdominais', Superman: 'Super-homem', Flutter_Kicks: 'Batimento de pernas',
  Mountain_Climbers: 'Escalador', Burpees: 'Burpees', Jumping_Jacks: 'Polichinelos', Running_Treadmill: 'Corrida na passadeira', Running_Outdoor: 'Corrida ao ar livre',
  Bicycling: 'Bicicleta', Bicycling_Stationary: 'Bicicleta estática',
};
export const displayName = (ex: { id: string; name: string }) => PT_NAMES[ex.id] ?? ex.name;

const TIMED = /plank|hold|wall sit|hang|carry|farmer|isometric/i;
export function refOf(e: FreeEx): ExRef {
  const kind: ExKind = e.category === 'cardio' ? 'cardio' : TIMED.test(e.name) ? 'tempo' : 'forca';
  return { id: e.id, name: e.name, muscles: e.primaryMuscles, equipment: e.equipment, image: e.images[0] ?? null, kind };
}

export function newItem(ex: ExRef, p: Partial<RoutineItem> = {}): RoutineItem {
  return { uid: uid(), ex, sets: ex.kind === 'cardio' ? 1 : 3, reps: 10, kg: 0, seconds: ex.kind === 'tempo' ? 40 : ex.kind === 'cardio' ? 1200 : 0, rest: state.prefs.defaultRest, ...p };
}

// Modelos de rotina com exercícios do free-exercise-db.
type Tpl = { name: string; progression: Progression; step: number; items: [string, string, string[], string | null, ExKind, number, number, number?][] };
const TEMPLATES: Tpl[] = [
  { name: 'Corpo inteiro em casa', progression: 'dupla', step: 0, items: [
    ['Pushups', 'Pushups', ['chest'], 'body only', 'forca', 3, 10], ['Bodyweight_Squat', 'Bodyweight Squat', ['quadriceps'], 'body only', 'forca', 3, 15],
    ['Inverted_Row', 'Inverted Row', ['middle back'], 'other', 'forca', 3, 8], ['Bodyweight_Walking_Lunge', 'Bodyweight Walking Lunge', ['quadriceps'], 'body only', 'forca', 3, 10],
    ['Plank', 'Plank', ['abdominals'], 'body only', 'tempo', 3, 0, 40], ['Superman', 'Superman', ['lower back'], 'body only', 'forca', 3, 12],
  ] },
  { name: 'Força 5x5 A', progression: 'linear', step: 2.5, items: [
    ['Barbell_Squat', 'Barbell Squat', ['quadriceps'], 'barbell', 'forca', 5, 5], ['Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press - Medium Grip', ['chest'], 'barbell', 'forca', 5, 5],
    ['Bent_Over_Barbell_Row', 'Bent Over Barbell Row', ['middle back'], 'barbell', 'forca', 5, 5],
  ] },
  { name: 'Força 5x5 B', progression: 'linear', step: 2.5, items: [
    ['Barbell_Squat', 'Barbell Squat', ['quadriceps'], 'barbell', 'forca', 5, 5], ['Standing_Military_Press', 'Standing Military Press', ['shoulders'], 'barbell', 'forca', 5, 5],
    ['Barbell_Deadlift', 'Barbell Deadlift', ['glutes', 'hamstrings', 'quadriceps'], 'barbell', 'forca', 1, 5],
  ] },
  { name: 'Empurrar', progression: 'dupla', step: 2, items: [
    ['Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press - Medium Grip', ['chest'], 'barbell', 'forca', 4, 8], ['Dumbbell_Shoulder_Press', 'Dumbbell Shoulder Press', ['shoulders'], 'dumbbell', 'forca', 3, 10],
    ['Side_Lateral_Raise', 'Side Lateral Raise', ['shoulders'], 'dumbbell', 'forca', 3, 12], ['Dips_-_Triceps_Version', 'Dips - Triceps Version', ['triceps'], 'body only', 'forca', 3, 10],
    ['Cable_Rope_Overhead_Triceps_Extension', 'Cable Rope Overhead Triceps Extension', ['triceps'], 'cable', 'forca', 3, 12],
  ] },
  { name: 'Puxar', progression: 'dupla', step: 2, items: [
    ['Pullups', 'Pullups', ['lats'], 'body only', 'forca', 4, 6], ['Bent_Over_Barbell_Row', 'Bent Over Barbell Row', ['middle back'], 'barbell', 'forca', 3, 8],
    ['Wide-Grip_Lat_Pulldown', 'Wide-Grip Lat Pulldown', ['lats'], 'cable', 'forca', 3, 10], ['Seated_Cable_Rows', 'Seated Cable Rows', ['middle back'], 'cable', 'forca', 3, 10],
    ['Dumbbell_Bicep_Curl', 'Dumbbell Bicep Curl', ['biceps'], 'dumbbell', 'forca', 3, 12],
  ] },
  { name: 'Pernas', progression: 'dupla', step: 2.5, items: [
    ['Barbell_Squat', 'Barbell Squat', ['quadriceps'], 'barbell', 'forca', 4, 8], ['Romanian_Deadlift', 'Romanian Deadlift', ['hamstrings'], 'barbell', 'forca', 3, 10],
    ['Leg_Press', 'Leg Press', ['quadriceps'], 'machine', 'forca', 3, 12], ['Dumbbell_Lunges', 'Dumbbell Lunges', ['quadriceps'], 'dumbbell', 'forca', 3, 10],
    ['Standing_Calf_Raises', 'Standing Calf Raises', ['calves'], 'machine', 'forca', 4, 15],
  ] },
  { name: 'Cardio', progression: 'nenhuma', step: 0, items: [
    ['Running_Treadmill', 'Running, Treadmill', ['quadriceps'], 'machine', 'cardio', 1, 0, 1200], ['Mountain_Climbers', 'Mountain Climbers', ['quadriceps'], 'body only', 'tempo', 3, 0, 30],
    ['Jumping_Jacks', 'Jumping Jacks', ['quadriceps'], 'body only', 'tempo', 3, 0, 45],
  ] },
];
export const templateNames = () => TEMPLATES.map((t) => t.name);
export function createFromTemplate(name: string) {
  const t = TEMPLATES.find((x) => x.name === name);
  if (!t) return null;
  const r: Routine = {
    id: uid(), name: t.name, progression: t.progression, step: t.step, createdAt: Date.now(),
    items: t.items.map(([id, n, muscles, equipment, kind, sets, reps, seconds]) => newItem({ id, name: n, muscles, equipment, kind, image: `${id}/0.jpg` }, { sets, reps, seconds: seconds ?? 0 })),
  };
  saveRoutine(r);
  return r;
}

export const saveRoutine = (r: Routine) => emit({ routines: state.routines.some((x) => x.id === r.id) ? state.routines.map((x) => (x.id === r.id ? r : x)) : [...state.routines, r] });
export function removeRoutine(id: string) {
  const days = Object.fromEntries(Object.entries(state.plan.days).map(([k, v]) => [k, v === id ? null : v]));
  const overrides = Object.fromEntries(Object.entries(state.plan.overrides).map(([k, v]) => [k, v === id ? null : v]));
  emit({ routines: state.routines.filter((r) => r.id !== id), plan: { days, overrides } });
}
export const setPlanDay = (day: number, routineId: string | null) => emit({ plan: { ...state.plan, days: { ...state.plan.days, [day]: routineId } } });
export function setOverride(date: string, routineId: string | null | undefined) {
  const o = { ...state.plan.overrides };
  if (routineId === undefined) delete o[date]; else o[date] = routineId;
  // Trocas antigas deixam de interessar.
  const cut = isoOf(new Date(Date.now() - 14 * 86400000));
  Object.keys(o).forEach((k) => { if (k < cut) delete o[k]; });
  emit({ plan: { ...state.plan, overrides: o } });
}
/** Rotina planeada para uma data: troca dessa data, senão o dia da semana. */
export function plannedFor(date: string, s: State = state): Routine | null {
  const id = date in s.plan.overrides ? s.plan.overrides[date] : s.plan.days[String(parseISO(date).getDay())];
  return id ? s.routines.find((r) => r.id === id) ?? null : null;
}
export const setPrefs = (p: Partial<WorkoutPrefs>) => emit({ prefs: { ...state.prefs, ...p } });
export const saveCustom = (e: ExRef) => emit({ custom: state.custom.some((x) => x.id === e.id) ? state.custom.map((x) => (x.id === e.id ? e : x)) : [e, ...state.custom] });
export const removeCustom = (id: string) => emit({ custom: state.custom.filter((x) => x.id !== id) });

// Peso corporal e medidas.
export function addBody(kg: number, date = todayISO()) {
  emit({ body: [...state.body.filter((b) => b.date !== date), { date, kg }].sort((a, b) => a.date.localeCompare(b.date)) });
  // Com a opção ligada na app Saúde, o peso de hoje vai também para o Health Connect.
  if (date === todayISO()) hcWriteWeight(kg).catch(() => {});
}
export const removeBody = (date: string) => emit({ body: state.body.filter((b) => b.date !== date) });
export function addMeasure(m: Measure) { emit({ measures: [...state.measures.filter((x) => x.date !== m.date), m].sort((a, b) => a.date.localeCompare(b.date)) }); }
export const removeMeasure = (date: string) => emit({ measures: state.measures.filter((x) => x.date !== date) });

// Recordes e estimativas.
/** 1RM estimado (fórmula de Epley). Sem estimativa acima de 12 repetições, por ser pouco fiável. */
export const oneRm = (kg: number, reps: number) => (kg > 0 && reps > 0 && reps <= 12 ? (reps === 1 ? kg : kg * (1 + reps / 30)) : 0);
export type Records = { kg: number; rm: number; reps: number; seconds: number; volume: number; km: number };
export function recordsFor(exId: string, sessions: WorkoutSession[], excludeId?: string): Records {
  const r: Records = { kg: 0, rm: 0, reps: 0, seconds: 0, volume: 0, km: 0 };
  for (const s of sessions) {
    if (s.id === excludeId) continue;
    for (const e of s.exercises) {
      if (e.ex.id !== exId) continue;
      let vol = 0;
      for (const st of e.sets) {
        if (!st.done) continue;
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
/** Um conjunto feito agora bate algum recorde anterior? */
export function isPr(st: SetLog, kind: ExKind, prev: Records) {
  if (!st.done) return false;
  if (kind === 'tempo') return st.seconds > 0 && st.seconds > prev.seconds;
  if (kind === 'cardio') return st.km > 0 && st.km > prev.km;
  if (st.kg > 0) return st.kg > prev.kg || oneRm(st.kg, st.reps) > prev.rm + 0.01;
  return st.reps > 0 && st.reps > prev.reps;
}
export const sessionVolume = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + e.sets.reduce((b, st) => b + (st.done ? st.kg * st.reps : 0), 0), 0);
export const sessionSets = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + e.sets.filter((st) => st.done).length, 0);
export const sessionMinutes = (s: WorkoutSession) => Math.max(1, Math.round(((s.endedAt ?? Date.now()) - s.startedAt) / 60000));

/** Últimas séries feitas de um exercício, para pré-preencher. */
export function lastSetsFor(exId: string, sessions: WorkoutSession[]) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const e = sessions[i].exercises.find((x) => x.ex.id === exId && x.sets.some((s) => s.done));
    if (e) return e.sets.filter((s) => s.done);
  }
  return null;
}

/** Séries iniciais de uma rotina: aplica a progressão a partir do último treino. */
function setsFromItem(it: RoutineItem, r: Routine | null, sessions: WorkoutSession[]): SetLog[] {
  const last = lastSetsFor(it.ex.id, sessions);
  let kg = it.kg;
  let reps = it.reps;
  if (last?.length) {
    const lastKg = Math.max(...last.map((s) => s.kg));
    const lastReps = Math.min(...last.map((s) => s.reps));
    const allHit = last.length >= it.sets && last.every((s) => s.reps >= it.reps);
    kg = lastKg || kg;
    if (r?.progression === 'linear' && allHit && kg > 0) kg += r.step || 2.5;
    if (r?.progression === 'dupla') {
      const top = it.reps + 4;
      if (last.every((s) => s.reps >= top)) { kg = kg > 0 ? kg + (r.step || 2) : kg; reps = it.reps; }
      else reps = Math.max(it.reps, Math.min(top, lastReps + (allHit ? 1 : 0)));
    }
  }
  return Array.from({ length: Math.max(1, it.sets) }, () => ({ reps, kg, seconds: it.ex.kind === 'forca' ? 0 : it.seconds, km: 0, done: false }));
}

// Treino em curso: guardado a cada alteração, para sobreviver a sair da app.
export function startSession(r: Routine | null, name?: string) {
  if (state.active) return state.active;
  const s: WorkoutSession = {
    id: uid(), routineId: r?.id ?? null, name: r?.name ?? name ?? 'Treino livre', startedAt: Date.now(),
    exercises: (r?.items ?? []).map((it) => ({ uid: uid(), ex: it.ex, rest: it.rest, superset: it.superset, sets: setsFromItem(it, r, state.sessions) })),
  };
  emit({ active: s });
  return s;
}
export const updateActive = (s: WorkoutSession) => emit({ active: s });
export function addToActive(ex: ExRef) {
  if (!state.active) startSession(null);
  const a = state.active!;
  const last = lastSetsFor(ex.id, state.sessions);
  const sets: SetLog[] = last?.length ? last.map((s) => ({ ...s, done: false, pr: false })) : Array.from({ length: ex.kind === 'cardio' ? 1 : 3 }, () => ({ reps: 10, kg: 0, seconds: ex.kind === 'tempo' ? 40 : ex.kind === 'cardio' ? 1200 : 0, km: 0, done: false }));
  emit({ active: { ...a, exercises: [...a.exercises, { uid: uid(), ex, rest: state.prefs.defaultRest, sets }] } });
}
export function finishActive() {
  const a = state.active;
  if (!a) return null;
  const done: WorkoutSession = { ...a, endedAt: Date.now(), exercises: a.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length) };
  if (a.bodyWeight) addBody(a.bodyWeight, isoOf(new Date(a.startedAt)));
  emit({ active: null, sessions: done.exercises.length ? [...state.sessions, done] : state.sessions });
  if (done.exercises.length && done.endedAt) hcWriteWorkout(done.startedAt, done.endedAt, done.name).catch(() => {});
  return done;
}
export const discardActive = () => emit({ active: null });
export const removeSession = (id: string) => { const s = state.sessions.find((x) => x.id === id); emit({ sessions: state.sessions.filter((x) => x.id !== id) }); return s; };
export const restoreSession = (s: WorkoutSession) => emit({ sessions: [...state.sessions, s].sort((a, b) => a.startedAt - b.startedAt) });

/** Série registada fora de um treino (na ficha do exercício): entra no treino livre de hoje. */
export function quickLog(ex: ExRef, st: Omit<SetLog, 'done'>) {
  const today = todayISO();
  const idx = state.sessions.findIndex((s) => s.routineId === null && s.name === 'Treino livre' && isoOf(new Date(s.startedAt)) === today);
  const prev = recordsFor(ex.id, state.sessions);
  const set: SetLog = { ...st, done: true };
  set.pr = isPr(set, ex.kind, prev);
  if (idx >= 0) {
    const s = state.sessions[idx];
    const e = s.exercises.find((x) => x.ex.id === ex.id);
    const exercises = e ? s.exercises.map((x) => (x === e ? { ...x, sets: [...x.sets, set] } : x)) : [...s.exercises, { uid: uid(), ex, rest: state.prefs.defaultRest, sets: [set] }];
    emit({ sessions: state.sessions.map((x, i) => (i === idx ? { ...s, exercises, endedAt: Date.now() } : x)) });
  } else {
    emit({ sessions: [...state.sessions, { id: uid(), routineId: null, name: 'Treino livre', startedAt: Date.now(), endedAt: Date.now() + 60000, exercises: [{ uid: uid(), ex, rest: state.prefs.defaultRest, sets: [set] }] }] });
  }
  return set.pr;
}
export function removeLoggedSet(sessionId: string, exUid: string, index: number) {
  emit({
    sessions: state.sessions
      .map((s) => (s.id !== sessionId ? s : { ...s, exercises: s.exercises.map((e) => (e.uid !== exUid ? e : { ...e, sets: e.sets.filter((_, i) => i !== index) })).filter((e) => e.sets.length) }))
      .filter((s) => s.exercises.length),
  });
}

// Selecção de exercício a partir da biblioteca: para o treino em curso ou para uma rotina.
export type PickTarget = { kind: 'session' } | { kind: 'routine'; routineId: string };
export function pickExercise(target: PickTarget, ex: ExRef) {
  if (target.kind === 'session') { addToActive(ex); return; }
  const r = state.routines.find((x) => x.id === target.routineId);
  if (r) saveRoutine({ ...r, items: [...r.items, newItem(ex)] });
}

/** Dias com treino (circuitos antigos e treinos registados), para a sequência e o calendário. */
export function trainingDays(s: State = state) {
  const m = new Map<string, number>();
  for (const x of s.sessions) { const d = isoOf(new Date(x.startedAt)); m.set(d, (m.get(d) ?? 0) + sessionMinutes(x)); }
  for (const c of s.circuits) { const d = isoOf(new Date(c.at)); m.set(d, (m.get(d) ?? 0) + c.minutes); }
  return m;
}
export function streakOf(days: Map<string, number>) {
  let streak = 0;
  const d = new Date();
  if (!days.has(isoOf(d))) d.setDate(d.getDate() - 1);
  while (days.has(isoOf(d))) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}
export async function logCircuit(planId: string, startedAt: number, partial: boolean) {
  await ensureWorkout();
  const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
  emit({ circuits: [...state.circuits, { at: new Date().toISOString(), planId, minutes, ...(partial ? { partial: true } : {}) }] });
  hcWriteWorkout(startedAt, Date.now(), 'Circuito guiado do NOTHING', false).catch(() => {});
}
