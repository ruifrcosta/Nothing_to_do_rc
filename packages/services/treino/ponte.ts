// Ponte entre o Treino e as outras apps do NOTHING (Saúde Hoje, Jejum, relógio, widgets), sem uma app importar a
// outra. O Treino regista o fornecedor ao abrir; a Saúde regista quem escreve no Health Connect. Numa app autónoma
// sem a outra parte, as funções devolvem vazio e nada falha.
import { useEffect, useState } from 'react';

export type TreinoSessionLite = { startedAt: number; endedAt?: number; name: string };
export type TreinoRoutineLite = { name: string; items: { sets: number; reps: number; seconds: number; rest: number; kind: 'forca' | 'tempo' | 'cardio' }[] };
export type TreinoLite = {
  ready: boolean;
  sessions: TreinoSessionLite[];
  circuits: { at: string; minutes: number }[];
  active: { startedAt: number; name: string } | null;
  body: { date: string; kg: number }[];
};
export const EMPTY_TREINO: TreinoLite = { ready: true, sessions: [], circuits: [], active: null, body: [] };

export type TreinoProvider = {
  /** Estado actual, sem esperar (pode ainda não estar pronto). */
  snapshot: () => TreinoLite;
  /** Estado depois de lido do telefone. */
  load: () => Promise<TreinoLite>;
  subscribe: (fn: () => void) => () => void;
  /** Rotina planeada para um dia (aaaa-mm-dd). */
  plannedFor: (day: string) => TreinoRoutineLite | null;
  /** Começa o treino planeado para hoje (ou um treino livre). Devolve false se já havia um em curso. */
  startToday: () => boolean;
  /** Regista o peso de um dia (por omissão hoje). */
  addBody: (kg: number, day?: string) => void;
  removeBody: (day: string) => void;
};

let provider: TreinoProvider | null = null;
const listeners = new Set<() => void>();
let unsub: (() => void) | null = null;

export function registerTreino(p: TreinoProvider) {
  unsub?.();
  provider = p;
  unsub = p.subscribe(() => listeners.forEach((l) => l()));
  listeners.forEach((l) => l());
}
export const treino = () => provider;
export const hasTreino = () => !!provider;
export async function loadTreino(): Promise<TreinoLite> {
  if (!provider) return EMPTY_TREINO;
  try { return await provider.load(); } catch { return EMPTY_TREINO; }
}
export const plannedTreino = (day: string): TreinoRoutineLite | null => { try { return provider?.plannedFor(day) ?? null; } catch { return null; } };

/** Estado do Treino para ecrãs de outras apps; vazio e pronto quando o Treino não está neste pacote. */
export function useTreino(): TreinoLite {
  const [s, setS] = useState<TreinoLite>(() => provider?.snapshot() ?? EMPTY_TREINO);
  useEffect(() => {
    const upd = () => setS(provider?.snapshot() ?? EMPTY_TREINO);
    listeners.add(upd);
    upd();
    provider?.load().then(upd, () => {});
    return () => { listeners.delete(upd); };
  }, []);
  return s;
}

// ---------------------------------------------------------------- Health Connect (fornecido pela Saúde)

export type HealthWriter = {
  writeWorkout: (start: number, end: number, title: string) => Promise<unknown>;
  writeWeight: (kg: number) => Promise<unknown>;
};
let writer: HealthWriter | null = null;
export function registerHealthWriter(w: HealthWriter) { writer = w; }
export const healthWriter = () => writer;

// ---------------------------------------------------------------- segurança dos números do corpo (fornecida pela Saúde)

/**
 * A Saúde diz se os números do corpo (peso e tendências) podem aparecer: não aparecem quando a pessoa marcou no
 * Jejum uma perturbação do comportamento alimentar. Sem a Saúde no pacote, aparecem (a pessoa regista-os no Treino).
 */
let bodySafety: (() => Promise<boolean>) | null = null;
export function registerBodySafety(fn: () => Promise<boolean>) { bodySafety = fn; }
export async function bodyNumbersAllowed(): Promise<boolean> {
  if (!bodySafety) return true;
  try { return await bodySafety(); } catch { return false; }
}
export function useBodyNumbersAllowed(): boolean {
  const [ok, setOk] = useState(true);
  useEffect(() => { let alive = true; bodyNumbersAllowed().then((v) => { if (alive) setOk(v); }); return () => { alive = false; }; }, []);
  return ok;
}
