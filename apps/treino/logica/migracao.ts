// Migração dos dados do Treino da versão 1 (módulo dentro da app Saúde) para a versão 2 (app Treino).
// As chaves de armazenamento (workout:*) e as tabelas SQLite (workout_*) continuam as mesmas: a migração só
// completa a forma de cada registo, sem mudar ids. É idempotente: correr duas vezes dá o mesmo resultado.
import {
  DEFAULT_PREFS, PERFIL_PADRAO, SET_TYPES,
  type CircuitLog, type ExRef, type Perfil, type Routine, type RoutineItem, type SessionEx, type SetLog, type WeekPlan, type WorkoutPrefs, type WorkoutSession,
} from './tipos';

export const SCHEMA = 2;
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

export function cleanEx(e: unknown): ExRef | null {
  if (!isObj(e) || typeof e.id !== 'string' || !e.id) return null;
  const kind = e.kind === 'tempo' || e.kind === 'cardio' ? e.kind : 'forca';
  return {
    ...e, id: e.id, name: str(e.name, e.id), kind,
    muscles: Array.isArray(e.muscles) ? e.muscles.filter((m: unknown) => typeof m === 'string') : [],
    equipment: typeof e.equipment === 'string' ? e.equipment : null,
  } as ExRef;
}

export function cleanSet(s: unknown): SetLog | null {
  if (!isObj(s)) return null;
  const type = SET_TYPES.includes(s.type) ? s.type : 'normal';
  const out: SetLog = { reps: Math.max(0, num(s.reps)), kg: Math.max(0, num(s.kg)), seconds: Math.max(0, num(s.seconds)), km: Math.max(0, num(s.km)), done: !!s.done, type };
  if (s.rir !== undefined && s.rir !== null) out.rir = num(s.rir);
  if (s.rpe !== undefined && s.rpe !== null) out.rpe = num(s.rpe);
  if (s.pr) out.pr = true;
  return out;
}

/**
 * Converte as cadeias da versão 1 (superset: true liga ao seguinte) em grupos com id. Itens já com grupo
 * mantêm-no. O id do grupo é o uid do primeiro item da cadeia, para ser estável entre migrações.
 */
export function chainsToGroups<T extends { uid: string; superset?: boolean; group?: string | null }>(items: T[]): T[] {
  const out = items.map((x) => ({ ...x }));
  let i = 0;
  while (i < out.length) {
    if (out[i].group) { i++; continue; }
    if (!out[i].superset) { i++; continue; }
    const start = i;
    let j = i;
    while (j < out.length - 1 && out[j].superset && !out[j + 1].group) j++;
    if (j > start) {
      const id = `g-${out[start].uid}`;
      for (let k = start; k <= j; k++) out[k].group = id;
    }
    i = j + 1;
  }
  // `superset` passa a reflectir o grupo: ligado ao seguinte quando o seguinte tem o mesmo grupo.
  return out.map((x, k) => ({ ...x, superset: !!x.group && out[k + 1]?.group === x.group }));
}

export function cleanItem(x: unknown, defaultRest: number): RoutineItem | null {
  if (!isObj(x)) return null;
  const ex = cleanEx(x.ex);
  if (!ex) return null;
  return {
    ...x, uid: str(x.uid) || `i-${ex.id}-${Math.round(num(x.sets, 3))}`, ex,
    sets: Math.max(1, Math.round(num(x.sets, 3))), reps: Math.max(0, Math.round(num(x.reps, 10))), kg: Math.max(0, num(x.kg)),
    seconds: Math.max(0, num(x.seconds)), rest: Math.max(0, Math.round(num(x.rest, defaultRest))),
    group: typeof x.group === 'string' && x.group ? x.group : null,
  } as RoutineItem;
}

export function cleanRoutines(list: unknown, defaultRest = 90): Routine[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x) => isObj(x) && typeof x.id === 'string').map((x: any) => {
    const items = (Array.isArray(x.items) ? x.items : []).map((i: unknown) => cleanItem(i, defaultRest)).filter(Boolean) as RoutineItem[];
    const progression = ['nenhuma', 'linear', 'dupla', 'tempo'].includes(x.progression) ? x.progression : 'dupla';
    return { ...x, name: str(x.name, 'Rotina'), items: chainsToGroups(items), progression, step: Math.max(0, num(x.step, 2.5)), createdAt: num(x.createdAt, 0) } as Routine;
  });
}

export function cleanSessionEx(e: unknown): SessionEx | null {
  if (!isObj(e)) return null;
  const ex = cleanEx(e.ex);
  if (!ex) return null;
  return { ...e, uid: str(e.uid) || `e-${ex.id}`, ex, rest: Math.max(0, Math.round(num(e.rest, 90))), sets: (Array.isArray(e.sets) ? e.sets : []).map(cleanSet).filter(Boolean) as SetLog[], group: typeof e.group === 'string' && e.group ? e.group : null } as SessionEx;
}

/** Protege contra linhas incompletas (cópias antigas ou vindas da nuvem): sem exercícios ou datas, o ecrã fechava. */
export function cleanSessions(list: unknown): WorkoutSession[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x) => isObj(x) && typeof x.id === 'string' && Number.isFinite(x.startedAt)).map((x: any) => ({
    ...x, name: str(x.name, 'Treino'), routineId: typeof x.routineId === 'string' ? x.routineId : null,
    exercises: chainsToGroups((Array.isArray(x.exercises) ? x.exercises : []).map(cleanSessionEx).filter(Boolean) as SessionEx[]),
  }));
}

export function cleanPlan(p: unknown): WeekPlan {
  const o = isObj(p) ? p : {};
  const pick = (m: unknown) => (isObj(m) ? Object.fromEntries(Object.entries(m).filter(([, v]) => v === null || typeof v === 'string')) : {}) as Record<string, string | null>;
  return { days: pick(o.days), overrides: pick(o.overrides) };
}

export function cleanPrefs(p: unknown): WorkoutPrefs {
  const o = isObj(p) ? p : {};
  const plates = Array.isArray(o.plates) ? o.plates.filter((x: unknown) => typeof x === 'number' && x > 0) : DEFAULT_PREFS.plates;
  return { ...DEFAULT_PREFS, ...o, plates: plates?.length ? plates : DEFAULT_PREFS.plates, schema: num(o.schema, 1) };
}

export function cleanPerfil(p: unknown): Perfil {
  const o = isObj(p) ? p : {};
  const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
  return {
    objectivo: pick(o.objectivo, ['forca', 'hipertrofia', 'resistencia', 'perda', 'mobilidade', 'artes', 'corrida'] as const, PERFIL_PADRAO.objectivo),
    local: pick(o.local, ['ginasio', 'casa', 'halteres', 'elasticos'] as const, PERFIL_PADRAO.local),
    nivel: pick(o.nivel, ['iniciante', 'intermedio', 'avancado'] as const, PERFIL_PADRAO.nivel),
    dias: Math.min(6, Math.max(1, Math.round(num(o.dias, PERFIL_PADRAO.dias)))),
    minutos: Math.min(120, Math.max(15, Math.round(num(o.minutos, PERFIL_PADRAO.minutos)))),
    feito: !!o.feito,
  };
}

export type RawWorkout = {
  routines?: unknown; plan?: unknown; sessions?: unknown; active?: unknown; body?: unknown; measures?: unknown;
  custom?: unknown; prefs?: unknown; circuits?: unknown; perfil?: unknown;
};

/**
 * Lê um estado de qualquer versão e devolve o estado da versão 2. `changed` diz se algo mudou de forma (para gravar
 * uma vez). Quem já tem rotinas ou treinos e ainda não respondeu às perguntas iniciais não as vê: o perfil fica
 * marcado como feito, porque essa pessoa já usa o Treino.
 */
export function migrate(raw: RawWorkout) {
  const before = cleanPrefs(raw.prefs);
  const prefs: WorkoutPrefs = { ...before, schema: SCHEMA };
  const routines = cleanRoutines(raw.routines, prefs.defaultRest);
  const sessions = cleanSessions(raw.sessions);
  const active = cleanSessions(raw.active ? [raw.active] : [])[0] ?? null;
  const arr = (x: unknown) => (Array.isArray(x) ? x : []);
  const body = arr(raw.body).filter((b: any) => isObj(b) && typeof b.date === 'string' && num(b.kg) > 0).map((b: any) => ({ date: b.date, kg: num(b.kg) }));
  const measures = arr(raw.measures).filter((m: any) => isObj(m) && typeof m.date === 'string');
  const custom = arr(raw.custom).map(cleanEx).filter(Boolean) as ExRef[];
  const circuits = arr(raw.circuits).filter((c: any) => isObj(c) && typeof c.at === 'string') as CircuitLog[];
  let perfil = cleanPerfil(raw.perfil);
  const usedBefore = routines.length > 0 || sessions.length > 0 || circuits.length > 0;
  if (!perfil.feito && usedBefore && !isObj(raw.perfil)) perfil = { ...perfil, feito: true };
  const changed = (before.schema ?? 1) < SCHEMA || !isObj(raw.perfil);
  return { routines, plan: cleanPlan(raw.plan), sessions, active, body, measures, custom, prefs, circuits, perfil, changed };
}
