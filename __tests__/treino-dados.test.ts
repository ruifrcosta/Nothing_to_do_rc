// Treino 2.0: os dados gravados pela versão 1 (dentro da Saúde) abrem na app Treino com as mesmas chaves, ficam na
// forma nova depois de uma gravação, e a Saúde lê-os pela ponte sem importar o Treino.
import AsyncStorage from '@react-native-async-storage/async-storage';

// Sem SQLite: o Treino usa as chaves antigas (workout:*), como numa instalação sem a base local.
jest.mock('@nothing/core/db', () => ({
  prepareArea: jest.fn(async () => false), loadBound: jest.fn(async () => ({})), persistBound: jest.fn(), onAreaChange: jest.fn(), writesIdle: jest.fn(async () => {}),
  loadRows: jest.fn(async () => []), safeAll: jest.fn(async () => []), safeRun: jest.fn(async () => {}), defineMigrations: jest.fn(), db: jest.fn(async () => ({ getAllAsync: async () => [] })),
}));
jest.mock('@nothing/services/sync', () => ({ startAutoSync: jest.fn() }));

const P = 'nothing:';
const T0 = new Date(2026, 11, 1, 18).getTime();
const ex = { id: 'Barbell_Squat', name: 'Barbell Squat', muscles: ['quadriceps'], equipment: 'barbell', kind: 'forca' };

beforeAll(async () => {
  await AsyncStorage.multiSet([
    [`${P}workout:routines`, JSON.stringify([{ id: 'r1', name: 'Pernas', progression: 'linear', step: 2.5, createdAt: 1, items: [
      { uid: 'a', ex, sets: 3, reps: 5, kg: 100, seconds: 0, rest: 120, superset: true },
      { uid: 'b', ex: { ...ex, id: 'Leg_Press', name: 'Leg Press' }, sets: 3, reps: 10, kg: 150, seconds: 0, rest: 90 },
    ] }])],
    [`${P}workout:plan`, JSON.stringify({ days: { 1: 'r1' }, overrides: {} })],
    [`${P}workout:sessions`, JSON.stringify([{ id: 's1', routineId: 'r1', name: 'Pernas', startedAt: T0, endedAt: T0 + 50 * 60000, exercises: [{ uid: 'e', ex, rest: 120, sets: [{ reps: 5, kg: 100, seconds: 0, km: 0, done: true }] }] }])],
    [`${P}workout:body`, JSON.stringify([{ date: '2026-12-01', kg: 82 }])],
    [`${P}workout:prefs`, JSON.stringify({ defaultRest: 120, askWeight: true, goalWeight: null, effort: false })],
    [`${P}workout:history`, JSON.stringify([{ at: new Date(T0).toISOString(), planId: 'p', minutes: 15 }])],
  ]);
});

test('a versão 1 abre com os mesmos dados e grava a forma nova uma vez', async () => {
  const store = require('@nothing/app-treino/store');
  const w = await store.getWorkout();
  expect(w.routines.map((r: any) => r.id)).toEqual(['r1']);
  expect(w.routines[0].items[0].group).toBeTruthy();
  expect(w.routines[0].items[1].group).toBe(w.routines[0].items[0].group);
  expect(w.sessions[0].exercises[0].sets[0].type).toBe('normal');
  expect(w.body).toEqual([{ date: '2026-12-01', kg: 82 }]);
  expect(w.prefs.defaultRest).toBe(120);
  expect(w.perfil.feito).toBe(true);
  await new Promise((r) => setTimeout(r, 10));
  const saved = JSON.parse((await AsyncStorage.getItem(`${P}workout:prefs`))!);
  expect(saved.schema).toBe(2);
  const routines = JSON.parse((await AsyncStorage.getItem(`${P}workout:routines`))!);
  expect(routines[0].items[0].group).toBeTruthy();
  expect(JSON.parse((await AsyncStorage.getItem(`${P}workout:perfil`))!).feito).toBe(true);
});

test('a Saúde lê o Treino pela ponte', async () => {
  require('@nothing/app-treino/ponte');
  const ponte = require('@nothing/services/treino/ponte');
  expect(ponte.hasTreino()).toBe(true);
  const lite = await ponte.loadTreino();
  expect(lite.sessions).toEqual([{ startedAt: T0, endedAt: T0 + 50 * 60000, name: 'Pernas' }]);
  expect(lite.circuits).toHaveLength(1);
  expect(lite.body).toEqual([{ date: '2026-12-01', kg: 82 }]);
  // Segunda-feira tem a rotina Pernas no plano.
  expect(ponte.plannedTreino('2026-12-07')?.name).toBe('Pernas');
  expect(ponte.plannedTreino('2026-12-08')).toBeNull();
});

test('começar, concluir uma série com recorde e terminar', async () => {
  const store = require('@nothing/app-treino/store');
  const w = await store.getWorkout();
  const s = store.startSession(w.routines[0]);
  // Linear: cumpriu 1 série de 3 no último treino, mantém 100 kg.
  expect(s.exercises[0].sets.filter((x: any) => x.type === 'normal').every((x: any) => x.kg === 100)).toBe(true);
  store.updateActive({ ...store.workoutNow().active, exercises: store.workoutNow().active.exercises.map((e: any, i: number) => (i === 0 ? { ...e, sets: e.sets.map((x: any) => ({ ...x, kg: 105 })) } : e)) });
  const kind = store.completeSet(0, 0);
  expect(kind).toBe('carga');
  const done = store.finishActive();
  expect(done.exercises).toHaveLength(1);
  expect(store.workoutNow().active).toBeNull();
  expect(store.workoutNow().sessions).toHaveLength(2);
});

test('trocar um exercício guarda as séries feitas e passa as que faltam ao novo', async () => {
  const store = require('@nothing/app-treino/store');
  const w = await store.getWorkout();
  store.startSession(w.routines[0]);
  store.completeSet(0, 0);
  const uidOld = store.workoutNow().active.exercises[0].uid;
  store.swapInActive(uidOld, { ...ex, id: 'Goblet_Squat', name: 'Goblet Squat', equipment: 'dumbbell' });
  const list = store.workoutNow().active.exercises;
  expect(list[0].ex.id).toBe('Barbell_Squat');
  expect(list[0].sets.every((x: any) => x.done)).toBe(true);
  expect(list[1].ex.id).toBe('Goblet_Squat');
  expect(list[1].swappedFrom).toBe('Barbell_Squat');
  expect(list[1].sets.every((x: any) => !x.done)).toBe(true);
  store.discardActive();
});
