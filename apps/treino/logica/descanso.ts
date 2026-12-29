// Descanso entre séries e ordem do treino guiado (com superconjuntos e circuitos). Lógica pura: o ecrã e o aviso
// do sistema só lêem o que estas funções calculam.
import type { SessionEx, SetType, WorkoutSession } from './tipos';

/** Descanso de uma série segundo o tipo: aquecimento curto, drop set sem descanso, até à falha um pouco mais. */
export function restFor(type: SetType | undefined, base: number): number {
  const b = Math.max(0, Math.round(base));
  if (type === 'aquecimento') return Math.min(45, Math.round(b / 2));
  if (type === 'drop') return 0;
  if (type === 'falha') return b + 30;
  return b;
}

/** Descanso sugerido por objectivo (segundos), para rotinas novas. */
export function restForGoal(goal: string, compound: boolean): number {
  if (goal === 'forca') return compound ? 180 : 120;
  if (goal === 'hipertrofia') return compound ? 120 : 75;
  if (goal === 'resistencia' || goal === 'perda') return 45;
  if (goal === 'mobilidade') return 20;
  return 60;
}

/** Blocos do treino: exercícios seguidos com o mesmo grupo formam um bloco que se faz em voltas. */
export function blocksOf(ex: Pick<SessionEx, 'group'>[]): number[][] {
  const out: number[][] = [];
  ex.forEach((e, i) => {
    const prev = out[out.length - 1];
    if (prev && e.group && ex[prev[prev.length - 1]].group === e.group) prev.push(i);
    else out.push([i]);
  });
  return out;
}

export type Step = { ei: number; si: number };

/**
 * Ordem das séries por fazer. Num bloco com vários exercícios faz-se uma série de cada, à vez (volta), antes
 * de repetir. Num exercício sozinho, as séries seguem-se.
 */
export function order(s: Pick<WorkoutSession, 'exercises'>): Step[] {
  const out: Step[] = [];
  for (const b of blocksOf(s.exercises)) {
    const rounds = Math.max(...b.map((ei) => s.exercises[ei].sets.length));
    for (let r = 0; r < rounds; r++) for (const ei of b) if (r < s.exercises[ei].sets.length) out.push({ ei, si: r });
  }
  return out;
}

/** Próxima série por fazer depois de (ei, si), ou a primeira por fazer se não houver posição. */
export function nextPending(s: Pick<WorkoutSession, 'exercises'>, after?: Step | null): Step | null {
  const list = order(s);
  const pending = (x: Step) => !s.exercises[x.ei].sets[x.si]?.done;
  if (after) {
    const i = list.findIndex((x) => x.ei === after.ei && x.si === after.si);
    for (let k = i + 1; k < list.length; k++) if (pending(list[k])) return list[k];
  }
  return list.find(pending) ?? null;
}

/**
 * Descanso depois de completar a série (ei, si). Dentro de um bloco com vários exercícios só se descansa no fim
 * da volta (depois do último exercício do bloco), com o descanso desse último exercício.
 */
export function restAfter(s: Pick<WorkoutSession, 'exercises'>, at: Step): number {
  const block = blocksOf(s.exercises).find((b) => b.includes(at.ei)) ?? [at.ei];
  const e = s.exercises[at.ei];
  const type = e.sets[at.si]?.type;
  if (block.length > 1) {
    const lastInRound = [...block].reverse().find((ei) => at.si < s.exercises[ei].sets.length);
    if (lastInRound !== at.ei) return 0;
  }
  return restFor(type, e.rest);
}

export type RestTimer = { startAt: number; endAt: number; total: number; label: string };

export function startTimer(seconds: number, label: string, now = Date.now()): RestTimer | null {
  if (!(seconds > 0)) return null;
  return { startAt: now, endAt: now + seconds * 1000, total: seconds, label };
}
export const remaining = (t: RestTimer | null, now = Date.now()) => (t ? Math.max(0, Math.ceil((t.endAt - now) / 1000)) : 0);
export const progressOf = (t: RestTimer | null, now = Date.now()) => (t ? Math.min(1, Math.max(0, (now - t.startAt) / Math.max(1, t.endAt - t.startAt))) : 1);
/** Mais ou menos segundos; nunca abaixo de zero (acaba o descanso). */
export function adjust(t: RestTimer, delta: number, now = Date.now()): RestTimer | null {
  const endAt = Math.max(now, t.endAt + delta * 1000);
  if (endAt <= now) return null;
  return { ...t, endAt, total: Math.max(1, Math.round((endAt - t.startAt) / 1000)) };
}
/** Vale a pena agendar o aviso do sistema? Só com mais de 5 segundos pela frente. */
export const shouldNotify = (t: RestTimer | null, enabled: boolean, now = Date.now()) => !!t && enabled && t.endAt - now > 5000;

export const mmss = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, Math.floor(sec % 60))).padStart(2, '0')}`;
