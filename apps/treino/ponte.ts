// O Treino entrega à ponte (packages/services/treino/ponte.ts) o que as outras apps precisam: treinos, circuitos,
// treino em curso, peso e o treino planeado. As outras apps nunca importam este pacote.
import { registerTreino, type TreinoLite } from '@nothing/services/treino/ponte';
import { todayISO } from '@nothing/services/productivity/shared';
import { addBody, ensureWorkout, getWorkout, onWorkout, plannedFor, removeBody, startSession, workoutNow, type WorkoutState } from './store';

const lite = (s: WorkoutState): TreinoLite => ({
  ready: s.ready,
  sessions: s.sessions.map((x) => ({ startedAt: x.startedAt, endedAt: x.endedAt, name: x.name })),
  circuits: s.circuits.map((c) => ({ at: c.at, minutes: c.minutes })),
  active: s.active ? { startedAt: s.active.startedAt, name: s.active.name } : null,
  body: s.body,
});

let cache: { from: WorkoutState; value: TreinoLite } | null = null;
const snap = () => { const s = workoutNow(); if (!cache || cache.from !== s) cache = { from: s, value: lite(s) }; return cache.value; };

registerTreino({
  snapshot: () => { ensureWorkout(); return snap(); },
  load: async () => { await getWorkout(); return snap(); },
  subscribe: (fn) => onWorkout(fn),
  plannedFor: (day) => {
    const r = plannedFor(day);
    return r ? { name: r.name, items: r.items.map((it) => ({ sets: it.sets, reps: it.reps, seconds: it.seconds, rest: it.rest, kind: it.ex.kind })) } : null;
  },
  startToday: () => {
    if (workoutNow().active) return false;
    startSession(plannedFor(todayISO()));
    return true;
  },
  addBody: (kg, day) => addBody(kg, day),
  removeBody: (day) => removeBody(day),
});
