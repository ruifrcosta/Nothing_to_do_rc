// Volume por grupo muscular e mapa do corpo em pontos (frente e costas), sem imagens: cada ponto é uma célula
// de uma grelha e a cor diz quantas séries o músculo recebeu no período.
import { workSets } from './progressao';
import type { WorkoutSession } from './tipos';

/** Séries por músculo: músculo principal conta 1, secundário conta meia série. Só séries de trabalho. */
export function muscleSets(sessions: WorkoutSession[], from = 0, to = Number.MAX_SAFE_INTEGER): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions) {
    if (s.startedAt < from || s.startedAt >= to) continue;
    for (const e of s.exercises) {
      const n = workSets(e.sets).length;
      if (!n) continue;
      for (const m of e.ex.muscles) out[m] = (out[m] ?? 0) + n;
      for (const m of e.ex.secondary ?? []) if (!e.ex.muscles.includes(m)) out[m] = (out[m] ?? 0) + n * 0.5;
    }
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 10) / 10;
  return out;
}

/** Volume em kg (carga vezes repetições) de um treino, só séries de trabalho. */
export const sessionVolume = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + workSets(e.sets).reduce((b, st) => b + st.kg * st.reps, 0), 0);
export const sessionSets = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + workSets(e.sets).length, 0);
export const sessionReps = (s: WorkoutSession) => s.exercises.reduce((a, e) => a + workSets(e.sets).reduce((b, st) => b + st.reps, 0), 0);
export const sessionMinutes = (s: WorkoutSession, now = Date.now()) => Math.max(1, Math.round(((s.endedAt ?? now) - s.startedAt) / 60000));

/**
 * Nível de 0 a 4 a partir das séries por semana: 0 nada, 1 pouco (menos de 4), 2 a manter (até 9),
 * 3 a crescer (10 a 20), 4 muito (mais de 20). Referência geral, não prescrição.
 */
export function levelOf(setsPerWeek: number): 0 | 1 | 2 | 3 | 4 {
  if (!(setsPerWeek > 0)) return 0;
  if (setsPerWeek < 4) return 1;
  if (setsPerWeek < 10) return 2;
  if (setsPerWeek <= 20) return 3;
  return 4;
}
export const LEVEL_LABEL = ['Sem treino', 'Pouco', 'A manter', 'A crescer', 'Muito'] as const;

/** Grupos principais (para listas e para os músculos por treinar). */
export const MAIN_MUSCLES = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'abdominals', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'lower back'];
export const untrained = (sets: Record<string, number>) => MAIN_MUSCLES.filter((m) => !(sets[m] > 0));

// Grelha do corpo: 13 colunas por 25 linhas. Letra para músculo (x é corpo neutro, . é vazio).
const CODE: Record<string, string> = {
  n: 'traps', s: 'shoulders', c: 'chest', b: 'biceps', t: 'triceps', f: 'forearms', a: 'abdominals', q: 'quadriceps', d: 'adductors',
  g: 'glutes', m: 'hamstrings', k: 'calves', l: 'lats', r: 'middle back', o: 'lower back',
};
const FRONT = [
  '.....xxx.....', '.....xxx.....', '.....xxx.....', '......x......', '...nnnnnnn...', '..sscccccss..', '..sscccccss..', '..bbcccccbb..',
  '..bb.aaa.bb..', '..bb.aaa.bb..', '..ff.aaa.ff..', '.ff..aaa..ff.', '.ff..aaa..ff.', '.xx.ddddd.xx.', '....qqdqq....', '....qq.qq....',
  '....qq.qq....', '....qq.qq....', '....qq.qq....', '....xx.xx....', '....kk.kk....', '....kk.kk....', '....kk.kk....', '....kk.kk....', '...xxx.xxx...',
];
const BACK = [
  '.....xxx.....', '.....xxx.....', '.....xxx.....', '......n......', '...nnnnnnn...', '..ssnnnnnss..', '..sslrrrlss..', '..ttlrrrltt..',
  '..tt.lrl.tt..', '..tt.ooo.tt..', '..ff.ooo.ff..', '.ff..ooo..ff.', '.ff.ggggg.ff.', '.xx.ggggg.xx.', '....gg.gg....', '....mm.mm....',
  '....mm.mm....', '....mm.mm....', '....mm.mm....', '....xx.xx....', '....kk.kk....', '....kk.kk....', '....kk.kk....', '....kk.kk....', '...xxx.xxx...',
];
export const BODY_COLS = 13;
export const BODY_ROWS = FRONT.length;

export type BodyCell = { muscle: string | null; on: boolean };
/** Células de um lado do corpo: músculo de cada ponto (null no corpo neutro) e se é corpo ou vazio. */
export function bodyCells(side: 'frente' | 'costas'): BodyCell[][] {
  return (side === 'frente' ? FRONT : BACK).map((row) => row.split('').map((ch) => ({ muscle: CODE[ch] ?? null, on: ch !== '.' })));
}
/** Músculos que aparecem em cada lado do mapa (os abdutores contam nos glúteos e o pescoço no trapézio). */
export const ALIAS: Record<string, string> = { abductors: 'glutes', neck: 'traps' };
export function mapLevels(sets: Record<string, number>, weeks = 1): Record<string, 0 | 1 | 2 | 3 | 4> {
  const merged: Record<string, number> = {};
  for (const [m, v] of Object.entries(sets)) { const k = ALIAS[m] ?? m; merged[k] = (merged[k] ?? 0) + v; }
  const out: Record<string, 0 | 1 | 2 | 3 | 4> = {};
  for (const k of Object.values(CODE)) out[k] = levelOf((merged[k] ?? 0) / Math.max(1, weeks));
  return out;
}
