import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { newId } from '@nothing/core/schema';
import { NO_FLAGS, planOf, type Active, type Fast, type Flags, type PlanId } from './logic';

/*
 * Dados da app Jejum. Ficam só neste telefone (AsyncStorage, chave fasting:state) e não entram na
 * sincronização opcional do NOTHING: são dados de saúde.
 */

export type CoachMsg = { role: 'user' | 'assistant'; content: string; at: number };
export type FastingState = {
  ready: boolean;
  /** Pergunta de segurança respondida (uma vez). */
  checked: boolean;
  flags: Flags;
  plan: PlanId;
  customH: number;
  /** Dias da semana do plano 5:2 (0 domingo). */
  fiveTwoDays: number[];
  active: Active | null;
  history: Fast[];
  reminder: { hour: number; minute: number; ids: string[] } | null;
  coach: CoachMsg[];
};

const KEY = 'fasting:state';
const DEFAULT: FastingState = { ready: false, checked: false, flags: NO_FLAGS, plan: '16:8', customH: 13, fiveTwoDays: [1, 4], active: null, history: [], reminder: null, coach: [] };

let state: FastingState = DEFAULT;
const subs = new Set<(s: FastingState) => void>();
let loading: Promise<void> | null = null;

function emit(p: Partial<FastingState>) {
  state = { ...state, ...p };
  subs.forEach((f) => f(state));
  const { ready: _r, ...rest } = state;
  save(KEY, rest);
}

export function ensureFasting() {
  if (!loading) {
    loading = (async () => {
      const v = await load<Partial<FastingState> | null>(KEY, null);
      const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
      state = {
        ...DEFAULT, ...(v && typeof v === 'object' ? v : {}), ready: true,
        flags: { ...NO_FLAGS, ...(v?.flags ?? {}) },
        history: arr<Fast>(v?.history).filter((f) => f && Number.isFinite(f.start) && Number.isFinite(f.end)),
        coach: arr<CoachMsg>(v?.coach).slice(-40),
        fiveTwoDays: arr<number>(v?.fiveTwoDays).length ? arr<number>(v?.fiveTwoDays) : DEFAULT.fiveTwoDays,
        active: v?.active && Number.isFinite(v.active.start) ? v.active : null,
      };
      subs.forEach((f) => f(state));
    })().catch(() => { state = { ...DEFAULT, ready: true }; subs.forEach((f) => f(state)); });
  }
  return loading;
}

export const getFasting = async () => { await ensureFasting(); return state; };
export function useFasting() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); ensureFasting(); setS(state); return () => { subs.delete(setS); }; }, []);
  return s;
}

export const setFlags = (flags: Flags) => emit({ flags, checked: true });
export const setPlan = (plan: PlanId, customH?: number) => emit({ plan, ...(customH ? { customH } : {}) });
export const setFiveTwoDays = (fiveTwoDays: number[]) => emit({ fiveTwoDays });
export const setReminder = (reminder: FastingState['reminder']) => emit({ reminder });

export function startFast(start = Date.now()) {
  if (state.active) return state.active;
  const p = planOf(state.plan, state.customH);
  const active: Active = { start, targetH: p.fastHours, plan: p.id };
  emit({ active });
  return active;
}

export const moveStart = (start: number) => { if (state.active && start <= Date.now()) emit({ active: { ...state.active, start } }); };

export function endFast(end = Date.now()): Fast | null {
  const a = state.active;
  if (!a) return null;
  const f: Fast = { id: newId(), start: a.start, end: Math.max(end, a.start + 60000), targetH: a.targetH, plan: a.plan };
  emit({ active: null, history: [...state.history, f].sort((x, y) => x.start - y.start) });
  return f;
}

export const cancelFast = () => emit({ active: null });
export const saveFast = (f: Fast) => emit({ history: [...state.history.filter((x) => x.id !== f.id), f].sort((x, y) => x.start - y.start) });
export const removeFast = (id: string) => { const f = state.history.find((x) => x.id === id) ?? null; emit({ history: state.history.filter((x) => x.id !== id) }); return f; };
export const addCoach = (m: CoachMsg) => emit({ coach: [...state.coach, m].slice(-40) });
export const clearCoach = () => emit({ coach: [] });

/** Apaga todos os dados do Jejum (histórico, plano, conversa e respostas de segurança). Os lembretes saem à parte. */
export function wipeFasting() {
  emit({ ...DEFAULT, ready: true });
}
