// Treino 2.0 (apps/treino): lógica pura. Migração dos dados da versão 1, progressão, 1RM, volume, discos,
// planos, descanso, sequência, imagem do resumo e treinador por regras.
import zlib from 'zlib';
import { CATALOGO, catById, fitsPlace, locaisOf } from '@nothing/app-treino/catalogo';
import { SCHEMA, chainsToGroups, cleanSessions, cleanRoutines, migrate } from '@nothing/app-treino/logica/migracao';
import { isPr, loadFor, nextTarget, oneRm, prKind, recordsFor, rmSeries, setsForItem, warmupSets, workSets } from '@nothing/app-treino/logica/progressao';
import { bodyCells, BODY_COLS, BODY_ROWS, levelOf, mapLevels, muscleSets, sessionSets, sessionVolume, untrained } from '@nothing/app-treino/logica/volume';
import { plates, platesText } from '@nothing/app-treino/logica/discos';
import { doseFor, exercisesFor, gerarPrograma, pick, splitFor, weekDays } from '@nothing/app-treino/logica/planos';
import { adjust, blocksOf, nextPending, order, progressOf, remaining, restAfter, restFor, shouldNotify, startTimer } from '@nothing/app-treino/logica/descanso';
import { monthGrid, personalRecords, trainingDays, weekStart, weeklyStreak, dayKey } from '@nothing/app-treino/logica/registos';
import { adler32, base64, Canvas, crc32, encodePng, summaryPng, zlibStore } from '@nothing/app-treino/logica/png';
import { allowedIds, exerciseIn, mentionsInjury, routinesFromModel, ruleAnswer } from '@nothing/app-treino/logica/treinador';
import type { ExRef, Perfil, Routine, RoutineItem, SessionEx, SetLog, WorkoutSession } from '@nothing/app-treino/logica/tipos';

const DAY = 86400000;
const T0 = new Date(2026, 11, 1, 18, 0).getTime(); // terça, 1 de Dezembro de 2026
const ex = (id: string, kind: ExRef['kind'] = 'forca', muscles = ['chest'], secondary: string[] = []): ExRef => ({ id, name: id, muscles, secondary, equipment: 'barbell', kind });
const set = (kg: number, reps: number, p: Partial<SetLog> = {}): SetLog => ({ kg, reps, seconds: 0, km: 0, done: true, type: 'normal', ...p });
const sess = (id: string, at: number, exercises: SessionEx[], endMin = 45): WorkoutSession => ({ id, routineId: null, name: 'T', startedAt: at, endedAt: at + endMin * 60000, exercises });
const sx = (e: ExRef, sets: SetLog[], p: Partial<SessionEx> = {}): SessionEx => ({ uid: `u-${e.id}-${Math.random()}`, ex: e, rest: 90, sets, ...p });
const item = (e: ExRef, p: Partial<RoutineItem> = {}): RoutineItem => ({ uid: `i-${e.id}`, ex: e, sets: 3, reps: 8, kg: 60, seconds: 0, rest: 120, ...p });
let n = 0;
const nid = () => `id${++n}`;

describe('migração da versão 1', () => {
  const v1 = {
    routines: [{ id: 'r1', name: 'Empurrar', progression: 'dupla', step: 2, createdAt: 1, items: [
      { uid: 'a', ex: ex('Supino'), sets: 3, reps: 8, kg: 60, seconds: 0, rest: 90, superset: true },
      { uid: 'b', ex: ex('Remada'), sets: 3, reps: 8, kg: 50, seconds: 0, rest: 90 },
      { uid: 'c', ex: ex('Prancha', 'tempo'), sets: 3, reps: 0, kg: 0, seconds: 40, rest: 60 },
    ] }, { nome: 'sem id' }],
    plan: { days: { 1: 'r1', 3: null }, overrides: { '2026-12-01': 'r1', x: 5 } },
    sessions: [{ id: 's1', startedAt: T0, name: 'Empurrar', exercises: [{ uid: 'e1', ex: ex('Supino'), rest: 90, sets: [{ reps: 8, kg: 60, seconds: 0, km: 0, done: true, rir: 2 }] }] }, { id: 'mau' }],
    active: null,
    body: [{ date: '2026-12-01', kg: 80 }, { date: 'x' }, { kg: 3 }],
    measures: [{ date: '2026-12-01', waist: 85 }],
    custom: [{ id: 'custom-1', name: 'Meu', muscles: ['chest'], equipment: 'body only', kind: 'forca', custom: true }],
    prefs: { defaultRest: 120, askWeight: true, goalWeight: 78, effort: true },
    circuits: [{ at: new Date(T0).toISOString(), planId: 'p1', minutes: 20 }],
  };

  it('mantém ids, rotinas, treinos, peso e preferências', () => {
    const m = migrate(v1);
    expect(m.routines.map((r) => r.id)).toEqual(['r1']);
    expect(m.routines[0].items.map((i) => i.uid)).toEqual(['a', 'b', 'c']);
    expect(m.sessions.map((s) => s.id)).toEqual(['s1']);
    expect(m.sessions[0].exercises[0].sets[0]).toMatchObject({ reps: 8, kg: 60, done: true, rir: 2, type: 'normal' });
    expect(m.body).toEqual([{ date: '2026-12-01', kg: 80 }]);
    expect(m.measures).toHaveLength(1);
    expect(m.custom.map((c) => c.id)).toEqual(['custom-1']);
    expect(m.prefs).toMatchObject({ defaultRest: 120, askWeight: true, goalWeight: 78, effort: true, schema: SCHEMA, barKg: 20 });
    expect(m.circuits).toHaveLength(1);
    expect(m.plan).toEqual({ days: { 1: 'r1', 3: null }, overrides: { '2026-12-01': 'r1' } });
  });

  it('converte o superconjunto antigo num grupo e não volta a mostrar as perguntas a quem já treinava', () => {
    const m = migrate(v1);
    const [a, b, c] = m.routines[0].items;
    expect(a.group).toBeTruthy();
    expect(b.group).toBe(a.group);
    expect(c.group).toBeNull();
    expect(a.superset).toBe(true);
    expect(b.superset).toBe(false);
    expect(m.perfil.feito).toBe(true);
    expect(m.changed).toBe(true);
  });

  it('é idempotente', () => {
    const m1 = migrate(v1);
    const m2 = migrate({ ...m1 });
    expect(m2.routines).toEqual(m1.routines);
    expect(m2.sessions).toEqual(m1.sessions);
    expect(m2.prefs).toEqual(m1.prefs);
    expect(m2.perfil).toEqual(m1.perfil);
    expect(m2.changed).toBe(false);
  });

  it('estado vazio: perguntas por responder e valores por omissão', () => {
    const m = migrate({});
    expect(m.perfil.feito).toBe(false);
    expect(m.routines).toEqual([]);
    expect(m.prefs.schema).toBe(SCHEMA);
    expect(m.active).toBeNull();
  });

  it('protege contra dados incompletos vindos da nuvem', () => {
    expect(cleanSessions(null)).toEqual([]);
    expect(cleanSessions([{ id: 'a', startedAt: 1, exercises: [{ ex: null }, { ex: ex('X'), sets: 'x' }] }])[0].exercises).toHaveLength(1);
    expect(cleanRoutines([{ id: 'r', items: [{ ex: { id: '' } }, { ex: ex('Y') }] }])[0].items).toHaveLength(1);
  });

  it('cadeias de três itens formam um circuito', () => {
    const g = chainsToGroups<{ uid: string; superset?: boolean; group?: string | null }>([{ uid: '1', superset: true }, { uid: '2', superset: true }, { uid: '3' }, { uid: '4' }]);
    expect(new Set(g.slice(0, 3).map((x) => x.group)).size).toBe(1);
    expect(g[3].group).toBeFalsy();
  });
});

describe('1RM e recordes', () => {
  it('estima o 1RM entre 1 e 12 repetições', () => {
    expect(oneRm(100, 1)).toBe(100);
    expect(oneRm(100, 5)).toBeCloseTo(114.5, 0);
    expect(oneRm(100, 13)).toBe(0);
    expect(oneRm(0, 5)).toBe(0);
    expect(loadFor(120, 5)).toBe(102.5);
  });

  it('ignora o aquecimento nos recordes e não conta a primeira vez', () => {
    const e = ex('Supino');
    const s1 = sess('a', T0, [sx(e, [set(40, 10, { type: 'aquecimento' }), set(60, 8)])]);
    const r = recordsFor('Supino', [s1]);
    expect(r.kg).toBe(60);
    expect(workSets(s1.exercises[0].sets)).toHaveLength(1);
    expect(isPr(set(65, 5), 'forca', r)).toBe(true);
    expect(prKind(set(65, 5), 'forca', r)).toBe('carga');
    expect(prKind(set(60, 10), 'forca', r)).toBe('1rm');
    expect(isPr(set(100, 1, { type: 'aquecimento' }), 'forca', r)).toBe(false);
    expect(isPr(set(60, 8), 'forca', recordsFor('Supino', []))).toBe(false);
    expect(isPr({ ...set(0, 0), seconds: 50 }, 'tempo', { kg: 0, rm: 0, reps: 0, seconds: 40, volume: 0, km: 0 })).toBe(true);
  });

  it('série de 1RM por treino', () => {
    const e = ex('Agach');
    const s = [sess('a', T0, [sx(e, [set(80, 5)])]), sess('b', T0 + DAY, [sx(e, [set(85, 5)])])];
    expect(rmSeries('Agach', s).map((x) => x.kg)).toEqual([80, 85]);
  });
});

describe('sobrecarga progressiva', () => {
  const e = ex('Supino');
  it('primeira vez usa a rotina', () => {
    expect(nextTarget(item(e), 'linear', 2.5, []).kind).toBe('primeira');
  });
  it('linear: cumpriu, sobe o passo', () => {
    const s = [sess('a', T0, [sx(e, [set(60, 8), set(60, 8), set(60, 8)])])];
    const t = nextTarget(item(e), 'linear', 2.5, s);
    expect(t.kg).toBe(62.5);
    expect(t.kind).toBe('subir');
  });
  it('linear: falhou, mantém; três falhas seguidas, alivia 10%', () => {
    const fail = (id: string, d: number) => sess(id, T0 + d * DAY, [sx(e, [set(60, 8), set(60, 6), set(60, 5)])]);
    expect(nextTarget(item(e), 'linear', 2.5, [fail('a', 0)]).kg).toBe(60);
    const t = nextTarget(item(e), 'linear', 2.5, [fail('a', 0), fail('b', 2), fail('c', 4)]);
    expect(t.kind).toBe('aliviar');
    expect(t.kg).toBe(52.5);
  });
  it('dupla: sobe repetições e depois a carga', () => {
    const it = item(e, { reps: 8, repsMax: 12 });
    const mid = [sess('a', T0, [sx(e, [set(60, 9), set(60, 9), set(60, 9)])])];
    expect(nextTarget(it, 'dupla', 2, mid).reps).toBe(10);
    const top = [sess('a', T0, [sx(e, [set(60, 12), set(60, 12), set(60, 12)])])];
    const t = nextTarget(it, 'dupla', 2, top);
    expect(t).toMatchObject({ kg: 62, reps: 8, kind: 'subir' });
  });
  it('esforço máximo relatado mantém a carga', () => {
    const s = [sess('a', T0, [sx(e, [set(60, 8, { rir: 0 }), set(60, 7, { rir: 0 }), set(60, 6, { rir: 0 })])])];
    expect(nextTarget(item(e), 'linear', 2.5, s).kg).toBe(60);
  });
  it('tempo: mais 5 segundos quando cumpre', () => {
    const p = ex('Prancha', 'tempo');
    const s = [sess('a', T0, [sx(p, [{ ...set(0, 0), seconds: 40 }, { ...set(0, 0), seconds: 40 }, { ...set(0, 0), seconds: 41 }])])];
    expect(nextTarget(item(p, { seconds: 40, kg: 0, reps: 0 }), 'tempo', 0, s).seconds).toBe(45);
  });
  it('aquecimento com barra a 40, 60 e 80%', () => {
    expect(warmupSets(100, 20).map((s) => s.kg)).toEqual([40, 60, 80]);
    expect(warmupSets(15, 20)).toEqual([]);
    const { sets } = setsForItem(item({ ...e, equipment: 'barbell' }, { warmup: 2, kg: 100 }), null, []);
    expect(sets.filter((s) => s.type === 'aquecimento')).toHaveLength(2);
    expect(sets.filter((s) => s.type === 'normal')).toHaveLength(3);
  });
});

describe('volume e mapa do corpo', () => {
  const e1 = ex('Supino', 'forca', ['chest'], ['triceps', 'shoulders']);
  const e2 = ex('Agach', 'forca', ['quadriceps'], ['glutes']);
  const s = [sess('a', T0, [sx(e1, [set(60, 8), set(60, 8), set(40, 10, { type: 'aquecimento' }), set(60, 8, { done: false })]), sx(e2, [set(100, 5)])])];
  it('conta séries de trabalho: principal 1, secundário meia', () => {
    expect(muscleSets(s)).toEqual({ chest: 2, triceps: 1, shoulders: 1, quadriceps: 1, glutes: 0.5 });
    expect(sessionVolume(s[0])).toBe(60 * 8 * 2 + 500);
    expect(sessionSets(s[0])).toBe(3);
    expect(muscleSets(s, T0 + 1)).toEqual({});
  });
  it('níveis e músculos por treinar', () => {
    expect([0, 2, 6, 15, 25].map(levelOf)).toEqual([0, 1, 2, 3, 4]);
    expect(untrained({ chest: 3 })).not.toContain('chest');
    expect(untrained({})).toContain('lats');
    expect(mapLevels({ chest: 12, abductors: 4 }).glutes).toBe(2);
  });
  it('grelha do corpo tem frente e costas do mesmo tamanho', () => {
    for (const side of ['frente', 'costas'] as const) {
      const c = bodyCells(side);
      expect(c).toHaveLength(BODY_ROWS);
      c.forEach((row) => expect(row).toHaveLength(BODY_COLS));
    }
    expect(bodyCells('frente').flat().some((c) => c.muscle === 'chest')).toBe(true);
    expect(bodyCells('costas').flat().some((c) => c.muscle === 'lats')).toBe(true);
  });
});

describe('calculadora de discos', () => {
  it('monta 100 kg com barra de 20', () => {
    const r = plates(100);
    expect(r.perSide).toEqual([20, 20]);
    expect(r.total).toBe(100);
    expect(r.missing).toBe(0);
    expect(platesText(r)).toBe('2 x 20 de cada lado');
  });
  it('usa o menor número de discos e diz o que falta', () => {
    expect(plates(60, 20, [20, 10, 5]).perSide).toEqual([20]);
    const r = plates(63, 20, [20, 10, 5, 2.5]);
    expect(r.total).toBe(60);
    expect(r.missing).toBe(3);
    expect(plates(10).belowBar).toBe(true);
    expect(platesText(plates(20))).toBe('Só a barra.');
    expect(plates(71.25, 20, [20, 1.25, 5, 0.5]).total).toBeCloseTo(71, 5);
  });
  it('respeita quantos pares há de cada disco', () => {
    expect(plates(100, 20, [20, 10], { 20: 1, 10: 4 }).perSide).toEqual([20, 10, 10]);
  });
});

describe('planos por regras', () => {
  const base: Perfil = { objectivo: 'hipertrofia', local: 'ginasio', nivel: 'intermedio', dias: 4, minutos: 50, feito: true };
  it('divisões pela frequência', () => {
    expect(splitFor({ ...base, dias: 4 })).toEqual(['superior', 'inferior', 'superior', 'inferior']);
    expect(splitFor({ ...base, dias: 3, nivel: 'iniciante' })).toEqual(['fullA', 'fullB', 'fullC']);
    expect(splitFor({ ...base, dias: 3 })).toEqual(['empurrar', 'puxar', 'pernas']);
    expect(splitFor({ ...base, objectivo: 'artes', dias: 3 })).toEqual(['lutaForca', 'lutaCond', 'mobilidade']);
    expect(weekDays(3)).toEqual([1, 3, 5]);
    expect(exercisesFor(30)).toBe(4);
    expect(exercisesFor(200)).toBe(7);
  });
  it('em casa sem material só escolhe exercícios de peso corporal e sem barra fixa', () => {
    const p = gerarPrograma({ ...base, local: 'casa', dias: 3, nivel: 'iniciante' }, nid, T0);
    const all = p.routines.flatMap((r) => r.items);
    expect(all.length).toBeGreaterThan(8);
    for (const it of all) expect(['body only', 'other', null]).toContain(it.ex.equipment);
    expect(all.some((it) => it.ex.id === 'Pullups')).toBe(false);
    expect(Object.values(p.semana).filter(Boolean)).toHaveLength(3);
  });
  it('com elásticos prefere exercícios com elástico', () => {
    const p = gerarPrograma({ ...base, local: 'elasticos', dias: 2 }, nid, T0);
    expect(p.routines.flatMap((r) => r.items).filter((it) => it.ex.equipment === 'bands').length).toBeGreaterThan(3);
  });
  it('sem exercícios repetidos dentro de uma rotina e rotinas iguais reutilizadas', () => {
    const p = gerarPrograma(base, nid, T0);
    for (const r of p.routines) expect(new Set(r.items.map((i) => i.ex.id)).size).toBe(r.items.length);
    expect(p.routines).toHaveLength(2);
    expect(new Set(Object.values(p.semana).filter(Boolean)).size).toBe(2);
  });
  it('força: linear, poucas repetições, aquecimento nos compostos com barra', () => {
    const p = gerarPrograma({ ...base, objectivo: 'forca', dias: 3 }, nid, T0);
    const r = p.routines[0];
    expect(r.progression).toBe('linear');
    expect(r.items[0].reps).toBe(5);
    expect(p.routines.flatMap((x) => x.items).some((i) => (i.warmup ?? 0) > 0)).toBe(true);
  });
  it('perda de peso e resistência fazem circuitos', () => {
    const p = gerarPrograma({ ...base, objectivo: 'perda', local: 'casa', dias: 3 }, nid, T0);
    const r = p.routines[0];
    expect(new Set(r.items.map((i) => i.group)).size).toBe(1);
    expect(r.items[0].group).toBeTruthy();
    expect(r.items.slice(0, -1).every((i) => i.rest === 0)).toBe(true);
    expect(doseFor('resistencia', 'iniciante').circuit).toBe(true);
  });
  it('corrida e artes marciais', () => {
    const run = gerarPrograma({ ...base, objectivo: 'corrida', dias: 4 }, nid, T0);
    expect(run.routines.map((r) => r.name)).toEqual(expect.arrayContaining(['Corrida fácil', 'Séries de corrida', 'Corrida longa', 'Força para correr']));
    const art = gerarPrograma({ ...base, objectivo: 'artes', local: 'casa', dias: 3 }, nid, T0);
    expect(art.routines.flatMap((r) => r.items).some((i) => i.ex.id.startsWith('nt-'))).toBe(true);
    expect(art.descricao).toContain('tatami');
  });
  it('escolha previsível e dentro do nível', () => {
    const c = { local: 'ginasio' as const, nivel: 'iniciante' as const, usados: new Set<string>(), variante: 0 };
    const e = pick({ p: 'peito', comp: true }, c);
    expect(e?.nivel).toBe(1);
    expect(pick({ p: 'peito', comp: true }, c)?.id).toBe(e?.id);
  });
});

describe('catálogo', () => {
  it('ids únicos, instruções em português e onde se faz', () => {
    expect(new Set(CATALOGO.map((e) => e.id)).size).toBe(CATALOGO.length);
    expect(CATALOGO.length).toBeGreaterThanOrEqual(120);
    for (const e of CATALOGO) {
      expect(e.passos.length).toBeGreaterThanOrEqual(2);
      expect(e.musc.length).toBeGreaterThan(0);
      expect(e.nome + e.passos.join(' ')).not.toMatch(/[\u2013\u2014\u00b7\u00ab\u00bb]/);
    }
    expect(locaisOf('body only')).toContain('casa');
    expect(fitsPlace(catById('Barbell_Squat')!, 'casa')).toBe(false);
    expect(fitsPlace(catById('nt-uchikomi-elastico')!, 'elasticos')).toBe(true);
  });
});

describe('descanso e ordem do treino guiado', () => {
  const a = sx(ex('A'), [set(10, 10, { done: false }), set(10, 10, { done: false })], { group: 'g1', rest: 60 });
  const b = sx(ex('B'), [set(10, 10, { done: false }), set(10, 10, { done: false })], { group: 'g1', rest: 90 });
  const c = sx(ex('C'), [set(10, 10, { done: false }), set(10, 10, { done: false, type: 'drop' })], { rest: 120 });
  const s = { exercises: [a, b, c] };
  it('descanso por tipo de série', () => {
    expect(restFor('normal', 90)).toBe(90);
    expect(restFor('aquecimento', 120)).toBe(45);
    expect(restFor('drop', 90)).toBe(0);
    expect(restFor('falha', 90)).toBe(120);
  });
  it('superconjunto alterna exercícios e só descansa no fim da volta', () => {
    expect(blocksOf(s.exercises)).toEqual([[0, 1], [2]]);
    expect(order(s)).toEqual([{ ei: 0, si: 0 }, { ei: 1, si: 0 }, { ei: 0, si: 1 }, { ei: 1, si: 1 }, { ei: 2, si: 0 }, { ei: 2, si: 1 }]);
    expect(restAfter(s, { ei: 0, si: 0 })).toBe(0);
    expect(restAfter(s, { ei: 1, si: 0 })).toBe(90);
    expect(restAfter(s, { ei: 2, si: 1 })).toBe(0);
    expect(nextPending(s, { ei: 0, si: 0 })).toEqual({ ei: 1, si: 0 });
    expect(nextPending(s)).toEqual({ ei: 0, si: 0 });
  });
  it('temporizador: restante, ajuste e aviso', () => {
    const t = startTimer(90, 'Supino', 1000)!;
    expect(remaining(t, 1000)).toBe(90);
    expect(remaining(t, 61000)).toBe(30);
    expect(progressOf(t, 46000)).toBeCloseTo(0.5, 2);
    const longer = adjust(t, 15, 1000)!;
    expect(remaining(longer, 1000)).toBe(105);
    expect(adjust(t, -200, 1000)).toBeNull();
    expect(startTimer(0, 'x')).toBeNull();
    expect(shouldNotify(t, true, 1000)).toBe(true);
    expect(shouldNotify(t, false, 1000)).toBe(false);
    expect(shouldNotify(t, true, 88000)).toBe(false);
  });
});

describe('sequência semanal e calendário', () => {
  it('conta semanas com o alvo cumprido sem quebrar a semana em curso', () => {
    const now = new Date(2026, 11, 16, 12).getTime(); // quarta
    const days = new Map<string, number>();
    for (const d of ['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-08', '2026-12-10', '2026-12-11', '2026-12-14']) days.set(d, 40);
    const s = weeklyStreak(days, 3, now);
    expect(s.thisWeek).toBe(1);
    expect(s.weeks).toBe(2);
    expect(weeklyStreak(days, 1, now).weeks).toBe(3);
    expect(weekStart(now)).toBe('2026-12-14');
  });
  it('dias de treino somam treinos e circuitos', () => {
    const e = ex('X');
    const m = trainingDays([sess('a', T0, [sx(e, [set(1, 1)])], 30)], [{ at: new Date(T0 + 3600000).toISOString(), planId: 'p', minutes: 15 }]);
    expect(m.get(dayKey(T0))).toBe(45);
  });
  it('grelha do mês começa à segunda', () => {
    const g = monthGrid(2026, 11);
    expect(g[0].slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
  it('recordes pessoais pela melhor marca', () => {
    const e = ex('Supino');
    const r = personalRecords([sess('a', T0, [sx(e, [set(60, 8)])]), sess('b', T0 + DAY, [sx(e, [set(50, 5)])])]);
    expect(r[0]).toMatchObject({ kg: 60, reps: 8, sessions: 2 });
  });
});

describe('imagem do resumo', () => {
  it('PNG válido com cabeçalho, CRC e dados que o zlib lê', () => {
    const cv = new Canvas(9, 3, 0);
    cv.dot(4, 1, 1.5, 2);
    const png = encodePng(cv, ['#000000', '#333333', '#FFFFFF', '#FF0000']);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const buf = Buffer.from(png);
    expect(buf.readUInt32BE(16)).toBe(9);
    expect(buf.readUInt32BE(20)).toBe(3);
    expect(buf[24]).toBe(2);
    expect(buf[25]).toBe(3);
    // CRC do IHDR
    expect(buf.readUInt32BE(29)).toBe(crc32(png, 12, 29));
    const idatAt = buf.indexOf('IDAT');
    const len = buf.readUInt32BE(idatAt - 4);
    const raw = zlib.inflateSync(buf.subarray(idatAt + 4, idatAt + 4 + len));
    expect(raw.length).toBe((Math.ceil(9 / 4) + 1) * 3);
  });
  it('zlib guardado em vários blocos e base64', () => {
    const big = new Uint8Array(140000).map((_, i) => i % 251);
    expect(Buffer.compare(zlib.inflateSync(Buffer.from(zlibStore(big))), Buffer.from(big))).toBe(0);
    expect(adler32(new TextEncoder().encode('Wikipedia'))).toBe(0x11e60398);
    const bytes = new Uint8Array([1, 2, 3, 4, 250]);
    expect(base64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
  it('cartão do treino', () => {
    const png = summaryPng({ title: 'Empurrar', date: '1 DEZ 2026', minutes: 52, volumeKg: 8450, sets: 18, prs: 2, lines: ['Supino 3 x 8 com 60 kg'] }, ['#0A0A0A', '#2A2A2A', '#F5F5F5', '#E5322D']);
    expect(Buffer.from(png).readUInt32BE(16)).toBe(1080);
    expect(png.length).toBeGreaterThan(300000);
  });
});

describe('treinador por regras', () => {
  it('encaminha dor e lesões para um profissional', () => {
    expect(mentionsInjury('Tenho dor no ombro no supino')).toBe(true);
    expect(ruleAnswer('Magoei o joelho, o que faço?').injury).toBe(true);
    expect(ruleAnswer('Magoei o joelho').text).toMatch(/médico ou fisioterapeuta/);
  });
  it('explica a técnica pelo catálogo e temas conhecidos', () => {
    expect(exerciseIn('como faço o agachamento búlgaro?')?.id).toBe('Split_Squat_with_Dumbbells');
    expect(ruleAnswer('Como se faz o peso morto romeno').exercise?.id).toBe('Romanian_Deadlift');
    expect(ruleAnswer('quanto tempo devo descansar?').text).toMatch(/minutos/);
    expect(ruleAnswer('o que é RIR').text).toMatch(/reserva/);
  });
  it('aceita do modelo só exercícios do catálogo e números dentro dos limites', () => {
    const base: Routine[] = [{ id: 'b', name: 'Base', items: [], progression: 'dupla', step: 2, createdAt: 0 }];
    const r = routinesFromModel({ nome: 'X', treinos: [{ nome: 'Dia 1', exercicios: [{ id: 'Pushups', series: 50, reps: 10 }, { id: 'inventado', series: 3 }, { id: 'Plank', series: 3, segundos: 5 }] }, { nome: 'curto', exercicios: [{ id: 'Pushups', series: 3 }] }] }, base, nid, T0)!;
    expect(r).toHaveLength(1);
    expect(r[0].items.map((i) => i.ex.id)).toEqual(['Pushups', 'Plank']);
    expect(r[0].items[0].sets).toBe(8);
    expect(r[0].items[1].seconds).toBe(10);
    expect(routinesFromModel(null, base, nid)).toBeNull();
    expect(allowedIds({ objectivo: 'forca', local: 'casa', nivel: 'iniciante', dias: 3, minutos: 30, feito: true }).some((s) => s.startsWith('Barbell_Squat'))).toBe(false);
  });
});
