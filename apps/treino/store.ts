// Dados do Treino: rotinas, plano semanal, treinos, peso e medidas, perfil e preferências. Guardado no telefone
// (SQLite, com cópia na nuvem opcional). As chaves e tabelas são as da versão 1 (dentro da Saúde): ao abrir, a
// migração (logica/migracao.ts) completa os registos antigos sem mudar ids, e grava uma vez a forma nova.
// Funcionalidades inspiradas no openGym (AGPL), reescritas de raiz para o NOTHING: nenhum código copiado.
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { loadBound, onAreaChange, persistBound, prepareArea, writesIdle, type Binding } from '@nothing/core/db';
import { startAutoSync } from '@nothing/services/sync';
import { circuitsToRows, measuresToRows, rowsToCircuits, rowsToMeasures, type MeasureRow } from '@nothing/core/schema';
import { healthWriter } from '@nothing/services/treino/ponte';
import { isoOf, parseISO, todayISO, uid } from '@nothing/services/productivity/shared';
import { catById, refOfCat } from './catalogo';
import { migrate, type RawWorkout } from './logica/migracao';
import { isPr, lastSetsFor, prKind, recordsFor, setsForItem } from './logica/progressao';
import { gerarPrograma } from './logica/planos';
import {
  DEFAULT_PREFS, PERFIL_PADRAO,
  type BodyEntry, type CircuitLog, type ExRef, type Measure, type Perfil, type Routine, type RoutineItem, type SessionEx, type SetLog, type WeekPlan, type WorkoutPrefs, type WorkoutSession, type WorkoutState,
} from './logica/tipos';

export * from './logica/tipos';
export { cleanSessions, cleanRoutines } from './logica/migracao';

type State = WorkoutState;
let state: State = { ready: false, routines: [], plan: { days: {}, overrides: {} }, sessions: [], active: null, body: [], measures: [], custom: [], prefs: DEFAULT_PREFS, circuits: [], perfil: PERFIL_PADRAO };
const subs = new Set<(s: State) => void>();
let loading: Promise<void> | null = null;
const KEYS: Partial<Record<keyof State, string>> = {
  routines: 'workout:routines', plan: 'workout:plan', sessions: 'workout:sessions', active: 'workout:active',
  body: 'workout:body', measures: 'workout:measures', custom: 'workout:custom', prefs: 'workout:prefs', circuits: 'workout:history', perfil: 'workout:perfil',
};

// Base local (SQLite). Peso e medidas partilham a tabela workout_measurements (kind peso ou medidas).
// Se a base falhar, o Treino continua com o armazenamento antigo (KEYS).
let useSql = false;
type Persisted = Omit<State, 'ready' | 'body' | 'measures'> & { meas: MeasureRow[] };
const BIND: Binding<Persisted> = {
  routines: { table: 'workout_routines' }, sessions: { table: 'workout_sessions' }, custom: { table: 'workout_exercises' },
  circuits: { table: 'workout_circuits', toRows: circuitsToRows, fromRows: rowsToCircuits },
  meas: { table: 'workout_measurements' },
  plan: { setting: 'workout:plan' }, prefs: { setting: 'workout:prefs' }, perfil: { setting: 'workout:perfil' }, active: { local: 'workout:active' },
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

async function readRaw(): Promise<RawWorkout> {
  if (useSql) {
    const v = await loadBound(BIND);
    const m = rowsToMeasures(v.meas ?? []);
    return { ...v, body: m.body, measures: m.measures };
  }
  const [routines, plan, sessions, active, body, measures, custom, prefs, circuits, perfil] = await Promise.all([
    load<unknown>('workout:routines', []), load<unknown>('workout:plan', null), load<unknown>('workout:sessions', []),
    load<unknown>('workout:active', null), load<unknown>('workout:body', []), load<unknown>('workout:measures', []),
    load<unknown>('workout:custom', []), load<unknown>('workout:prefs', null), load<unknown>('workout:history', []), load<unknown>('workout:perfil', null),
  ]);
  return { routines, plan, sessions, active, body, measures, custom, prefs, circuits, perfil };
}

function apply(raw: RawWorkout, persistMigration: boolean) {
  const { changed, ...m } = migrate(raw);
  state = { ...m, ready: true };
  subs.forEach((f) => f(state));
  // Grava a forma nova uma vez (rotinas com grupos, séries com tipo, perfil e versão).
  if (changed && persistMigration) emit({ routines: m.routines, sessions: m.sessions, prefs: m.prefs, perfil: m.perfil });
}

export function ensureWorkout() {
  if (!loading) {
    loading = (async () => {
      useSql = await prepareArea('workout');
      if (useSql) startAutoSync();
      try {
        apply(await readRaw(), true);
        if (useSql) onAreaChange('workout', reloadWorkout);
      } catch {
        useSql = false;
        try { apply(await readRaw(), true); } catch { state = { ...state, ready: true }; subs.forEach((f) => f(state)); }
      }
    })();
  }
  return loading;
}
async function reloadWorkout() {
  await writesIdle();
  // O treino em curso é só deste telefone: não muda com a sincronização.
  try { const { changed: _c, ...m } = migrate(await readRaw()); emit({ ...m, active: state.active }, false); } catch {}
}
export const getWorkout = async () => { await ensureWorkout(); return state; };
export const workoutNow = () => state;
export function onWorkout(fn: () => void) { const f = () => fn(); subs.add(f); return () => { subs.delete(f); }; }
export function useWorkout() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); ensureWorkout(); setS(state); return () => { subs.delete(setS); }; }, []);
  return s;
}

// Nomes em português dos exercícios do free-exercise-db que não estão no catálogo próprio.
export const PT_NAMES: Record<string, string> = {
  Running_Outdoor: 'Corrida ao ar livre', Bicycling: 'Bicicleta', 'Wide-Grip_Lat_Pulldown': 'Puxada à frente, pega larga',
};
export const displayName = (ex: { id: string; name: string }) => catById(ex.id)?.nome ?? PT_NAMES[ex.id] ?? ex.name;

export function newItem(ex: ExRef, p: Partial<RoutineItem> = {}): RoutineItem {
  return { uid: uid(), ex, sets: ex.kind === 'cardio' ? 1 : 3, reps: 10, kg: 0, seconds: ex.kind === 'tempo' ? 40 : ex.kind === 'cardio' ? 1200 : 0, rest: state.prefs.defaultRest, group: null, ...p };
}

/** Modelos rápidos (rotinas soltas, sem plano), a partir do catálogo. */
const TEMPLATES: { name: string; progression: Routine['progression']; step: number; items: [string, number, number, number?][] }[] = [
  { name: 'Corpo inteiro em casa', progression: 'dupla', step: 0, items: [['Pushups', 3, 10], ['Bodyweight_Squat', 3, 15], ['nt-remada-mesa', 3, 8], ['Bodyweight_Walking_Lunge', 3, 10], ['Plank', 3, 0, 40], ['Superman', 3, 12]] },
  { name: 'Força 5x5 A', progression: 'linear', step: 2.5, items: [['Barbell_Squat', 5, 5], ['Barbell_Bench_Press_-_Medium_Grip', 5, 5], ['Bent_Over_Barbell_Row', 5, 5]] },
  { name: 'Força 5x5 B', progression: 'linear', step: 2.5, items: [['Barbell_Squat', 5, 5], ['Standing_Military_Press', 5, 5], ['Barbell_Deadlift', 1, 5]] },
  { name: 'Halteres 30 minutos', progression: 'dupla', step: 2, items: [['Goblet_Squat', 3, 10], ['Dumbbell_Bench_Press', 3, 10], ['One-Arm_Dumbbell_Row', 3, 10], ['Stiff-Legged_Dumbbell_Deadlift', 3, 10], ['Dumbbell_Shoulder_Press', 3, 10]] },
  { name: 'Judo e jiu-jitsu em casa', progression: 'dupla', step: 0, items: [['nt-sprawl', 3, 10], ['nt-uchikomi-elastico', 3, 15], ['nt-fuga-anca', 3, 0, 40], ['nt-urso', 3, 0, 30], ['nt-upa', 3, 10], ['Side_Bridge', 2, 0, 30]] },
  { name: 'Mobilidade 15 minutos', progression: 'tempo', step: 0, items: [['Cat_Stretch', 2, 0, 40], ['nt-90-90', 2, 0, 40], ['Kneeling_Hip_Flexor', 2, 0, 40], ['nt-agachamento-profundo', 2, 0, 40], ['Arm_Circles', 2, 0, 30]] },
];
export const templateNames = () => TEMPLATES.map((t) => t.name);
export function createFromTemplate(name: string) {
  const t = TEMPLATES.find((x) => x.name === name);
  if (!t) return null;
  const items = t.items.map(([id, sets, reps, seconds]) => { const e = catById(id); return e ? newItem(refOfCat(e), { sets, reps, seconds: seconds ?? (e.kind === 'forca' ? 0 : 40) }) : null; }).filter(Boolean) as RoutineItem[];
  const r: Routine = { id: uid(), name: t.name, progression: t.progression, step: t.step, createdAt: Date.now(), items };
  saveRoutine(r);
  return r;
}

export const saveRoutine = (r: Routine) => emit({ routines: state.routines.some((x) => x.id === r.id) ? state.routines.map((x) => (x.id === r.id ? r : x)) : [...state.routines, r] });
export function removeRoutine(id: string) {
  const days = Object.fromEntries(Object.entries(state.plan.days).map(([k, v]) => [k, v === id ? null : v]));
  const overrides = Object.fromEntries(Object.entries(state.plan.overrides).map(([k, v]) => [k, v === id ? null : v]));
  emit({ routines: state.routines.filter((r) => r.id !== id), plan: { days, overrides } });
}
export function duplicateRoutine(id: string) {
  const r = state.routines.find((x) => x.id === id);
  if (!r) return null;
  const copy: Routine = { ...r, id: uid(), name: `${r.name} (cópia)`, createdAt: Date.now(), items: r.items.map((it) => ({ ...it, uid: uid() })) };
  saveRoutine(copy);
  return copy;
}
export const setPlanDay = (day: number, routineId: string | null) => emit({ plan: { ...state.plan, days: { ...state.plan.days, [day]: routineId } } });
export function setOverride(date: string, routineId: string | null | undefined) {
  const o = { ...state.plan.overrides };
  if (routineId === undefined) delete o[date]; else o[date] = routineId;
  const cut = isoOf(new Date(Date.now() - 14 * 86400000));
  Object.keys(o).forEach((k) => { if (k < cut) delete o[k]; });
  emit({ plan: { ...state.plan, overrides: o } });
}
/** Rotina planeada para uma data: troca dessa data, senão o dia da semana. */
export function plannedFor(date: string, s: Pick<State, 'plan' | 'routines'> = state): Routine | null {
  const id = date in s.plan.overrides ? s.plan.overrides[date] : s.plan.days[String(parseISO(date).getDay())];
  return id ? s.routines.find((r) => r.id === id) ?? null : null;
}
export const setPrefs = (p: Partial<WorkoutPrefs>) => emit({ prefs: { ...state.prefs, ...p } });
export const setPerfil = (p: Partial<Perfil>) => emit({ perfil: { ...state.perfil, ...p } });
export const saveCustom = (e: ExRef) => emit({ custom: state.custom.some((x) => x.id === e.id) ? state.custom.map((x) => (x.id === e.id ? e : x)) : [e, ...state.custom] });
export const removeCustom = (id: string) => emit({ custom: state.custom.filter((x) => x.id !== id) });

/**
 * Adopta um programa gerado: grava as rotinas e o plano semanal. As rotinas de programas anteriores ficam (podem ter
 * histórico), mas saem do plano. Devolve a rotina de hoje, se houver.
 */
export function adoptProgram(perfil: Perfil, routines?: Routine[]) {
  const p = gerarPrograma(perfil, uid);
  const list = routines?.length ? routines.map((r) => ({ ...r, programId: p.id })) : p.routines;
  // Se as rotinas vieram do treinador, o plano semanal usa-as pela mesma ordem.
  const days: Record<string, string | null> = {};
  const usedIds = [...new Set(Object.values(p.semana).filter(Boolean) as string[])];
  for (const [d, rid] of Object.entries(p.semana)) {
    if (!rid) { days[d] = null; continue; }
    const idx = usedIds.indexOf(rid);
    days[d] = routines?.length ? list[idx % list.length].id : rid;
  }
  emit({ routines: [...state.routines, ...list], plan: { days, overrides: {} }, perfil: { ...perfil, feito: true } });
  return { programa: p, routines: list, today: plannedFor(todayISO()) };
}

// Peso corporal e medidas.
export function addBody(kg: number, date = todayISO()) {
  if (!(kg > 0 && kg < 500)) return;
  emit({ body: [...state.body.filter((b) => b.date !== date), { date, kg }].sort((a, b) => a.date.localeCompare(b.date)) });
  // Com a opção ligada na Saúde, o peso de hoje vai também para o Health Connect.
  if (date === todayISO()) healthWriter()?.writeWeight(kg).catch(() => {});
}
export const removeBody = (date: string) => emit({ body: state.body.filter((b) => b.date !== date) });
export function addMeasure(m: Measure) { emit({ measures: [...state.measures.filter((x) => x.date !== m.date), m].sort((a, b) => a.date.localeCompare(b.date)) }); }
export const removeMeasure = (date: string) => emit({ measures: state.measures.filter((x) => x.date !== date) });

// Treino em curso: guardado a cada alteração, para sobreviver a sair da app.
export function startSession(r: Routine | null, name?: string) {
  if (state.active) return state.active;
  const bar = state.prefs.barKg ?? 20;
  const s: WorkoutSession = {
    id: uid(), routineId: r?.id ?? null, name: r?.name ?? name ?? 'Treino livre', startedAt: Date.now(),
    exercises: (r?.items ?? []).map((it) => ({ uid: uid(), ex: it.ex, rest: it.rest, superset: it.superset, group: it.group ?? null, note: it.note, sets: setsForItem(it, r, state.sessions, bar).sets })),
  };
  emit({ active: s });
  return s;
}
export const updateActive = (s: WorkoutSession) => emit({ active: s });
export function setsFor(ex: ExRef): SetLog[] {
  const last = lastSetsFor(ex.id, state.sessions);
  return last?.length ? last.map((s) => ({ ...s, done: false, pr: false, rir: null, rpe: null }))
    : Array.from({ length: ex.kind === 'cardio' ? 1 : 3 }, () => ({ reps: 10, kg: 0, seconds: ex.kind === 'tempo' ? 40 : ex.kind === 'cardio' ? 1200 : 0, km: 0, done: false, type: 'normal' as const }));
}
export function addToActive(ex: ExRef) {
  if (!state.active) startSession(null);
  const a = state.active!;
  emit({ active: { ...a, exercises: [...a.exercises, { uid: uid(), ex, rest: state.prefs.defaultRest, group: null, sets: setsFor(ex) }] } });
}
/** Troca o exercício de uma posição do treino em curso (máquina ocupada, dor, falta de material). */
export function swapInActive(exUid: string, ex: ExRef) {
  const a = state.active;
  if (!a) return;
  const i = a.exercises.findIndex((e) => e.uid === exUid);
  if (i < 0) return;
  const e = a.exercises[i];
  const base = setsFor(ex);
  const pending = e.sets.filter((s) => !s.done);
  const fresh: SetLog[] = (pending.length ? pending : e.sets).map((s, k) => ({ ...(base[k] ?? base[base.length - 1]), type: s.type ?? 'normal', done: false }));
  const repl: SessionEx = { ...e, uid: uid(), ex, swappedFrom: e.swappedFrom ?? e.ex.id, sets: fresh };
  // Com séries já feitas, o exercício original fica com elas e o novo entra a seguir com as que faltam.
  const list = e.sets.some((s) => s.done) ? [{ ...e, sets: e.sets.filter((s) => s.done) }, repl] : [repl];
  emit({ active: { ...a, exercises: [...a.exercises.slice(0, i), ...list, ...a.exercises.slice(i + 1)] } });
}
/** Marca uma série como feita (ou desfeita) e calcula o recorde. Devolve o tipo de recorde batido. */
export function completeSet(ei: number, si: number, patch: Partial<SetLog> = {}) {
  const a = state.active;
  if (!a) return null;
  const e = a.exercises[ei];
  if (!e || !e.sets[si]) return null;
  const st = { ...e.sets[si], ...patch };
  const done = patch.done ?? !e.sets[si].done;
  const others: WorkoutSession = { ...a, exercises: a.exercises.map((x, i) => (i === ei ? { ...x, sets: x.sets.filter((_, j) => j !== si) } : x)) };
  const prev = recordsFor(e.ex.id, [...state.sessions, others]);
  const next: SetLog = { ...st, done, pr: false };
  const kind = done ? prKind(next, e.ex.kind, prev) : null;
  next.pr = done && isPr(next, e.ex.kind, prev);
  emit({ active: { ...a, exercises: a.exercises.map((x, i) => (i !== ei ? x : { ...x, sets: x.sets.map((y, j) => (j === si ? next : y)) })) } });
  return kind;
}
export function finishActive(extra: Partial<WorkoutSession> = {}) {
  const a = state.active;
  if (!a) return null;
  const done: WorkoutSession = { ...a, ...extra, endedAt: Date.now(), exercises: a.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length) };
  if (a.bodyWeight) addBody(a.bodyWeight, isoOf(new Date(a.startedAt)));
  emit({ active: null, sessions: done.exercises.length ? [...state.sessions, done] : state.sessions });
  if (done.exercises.length && done.endedAt) healthWriter()?.writeWorkout(done.startedAt, done.endedAt, done.name).catch(() => {});
  return done;
}
export const discardActive = () => emit({ active: null });
export const updateSession = (s: WorkoutSession) => emit({ sessions: state.sessions.map((x) => (x.id === s.id ? s : x)) });
export const removeSession = (id: string) => { const s = state.sessions.find((x) => x.id === id); emit({ sessions: state.sessions.filter((x) => x.id !== id) }); return s; };
export const restoreSession = (s: WorkoutSession) => emit({ sessions: [...state.sessions, s].sort((a, b) => a.startedAt - b.startedAt) });

/** Série registada fora de um treino (na ficha do exercício): entra no treino livre de hoje. */
export function quickLog(ex: ExRef, st: Omit<SetLog, 'done'>) {
  const today = todayISO();
  const idx = state.sessions.findIndex((s) => s.routineId === null && s.name === 'Treino livre' && isoOf(new Date(s.startedAt)) === today);
  const prev = recordsFor(ex.id, state.sessions);
  const set: SetLog = { type: 'normal', ...st, done: true };
  set.pr = isPr(set, ex.kind, prev);
  if (idx >= 0) {
    const s = state.sessions[idx];
    const e = s.exercises.find((x) => x.ex.id === ex.id);
    const exercises: SessionEx[] = e ? s.exercises.map((x) => (x === e ? { ...x, sets: [...x.sets, set] } : x)) : [...s.exercises, { uid: uid(), ex, rest: state.prefs.defaultRest, sets: [set] }];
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

// Selecção de exercício a partir da biblioteca: para o treino em curso, para uma rotina ou para trocar.
export type PickTarget = { kind: 'session' } | { kind: 'routine'; routineId: string } | { kind: 'swap'; exUid: string };
export function pickExercise(target: PickTarget, ex: ExRef) {
  if (target.kind === 'session') { addToActive(ex); return; }
  if (target.kind === 'swap') { swapInActive(target.exUid, ex); return; }
  const r = state.routines.find((x) => x.id === target.routineId);
  if (r) saveRoutine({ ...r, items: [...r.items, newItem(ex)] });
}

export async function logCircuit(planId: string, startedAt: number, partial: boolean) {
  await ensureWorkout();
  const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
  emit({ circuits: [...state.circuits, { at: new Date().toISOString(), planId, minutes, ...(partial ? { partial: true } : {}) }] });
  healthWriter()?.writeWorkout(startedAt, Date.now(), 'Circuito guiado do NOTHING').catch(() => {});
}

export type { BodyEntry, CircuitLog, WeekPlan };
