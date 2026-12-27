import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { newId } from '@nothing/core/schema';
import { NO_FLAGS, notificationPlan, planOf, type Active, type Fast, type Flags, type PlanId } from './logic';
import { cancelAll, scheduleAll } from './notify';

/*
 * Dados da app Jejum. Ficam só neste telefone (AsyncStorage, chave fasting:state) e não entram na
 * sincronização opcional do NOTHING: são dados de saúde.
 * Os avisos das fases são agendados aqui sempre que o jejum começa, acaba ou muda de hora de início.
 */

export type CoachMsg = { role: 'user' | 'assistant'; content: string; at: number };
export type FastingPrefs = {
  /** Aviso em cada mudança de fase. */
  stageNotifs: boolean;
  /** Aviso na meta (e lembrete três horas depois). */
  goalNotif: boolean;
  /** Pontos, níveis e sequência. */
  points: boolean;
  /** A explicação dos avisos já foi mostrada (a autorização só se pede uma vez por iniciativa da app). */
  notifAsked: boolean;
};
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
  prefs: FastingPrefs;
  /** Identificadores dos avisos agendados para o jejum em curso. */
  scheduled: string[];
  /** Análise do dia feita pelo modelo local (uma por dia). */
  insight: { day: string; text: string } | null;
};

const KEY = 'fasting:state';
export const DEFAULT_PREFS: FastingPrefs = { stageNotifs: true, goalNotif: true, points: true, notifAsked: false };
const DEFAULT: FastingState = {
  ready: false, checked: false, flags: NO_FLAGS, plan: '16:8', customH: 13, fiveTwoDays: [1, 4], active: null, history: [],
  reminder: null, coach: [], prefs: DEFAULT_PREFS, scheduled: [], insight: null,
};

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
        prefs: { ...DEFAULT_PREFS, ...(v?.prefs && typeof v.prefs === 'object' ? v.prefs : {}) },
        history: arr<Fast>(v?.history).filter((f) => f && Number.isFinite(f.start) && Number.isFinite(f.end)),
        coach: arr<CoachMsg>(v?.coach).slice(-40),
        scheduled: arr<string>(v?.scheduled).filter((x) => typeof x === 'string'),
        fiveTwoDays: arr<number>(v?.fiveTwoDays).length ? arr<number>(v?.fiveTwoDays) : DEFAULT.fiveTwoDays,
        active: v?.active && Number.isFinite(v.active.start) && Number.isFinite(v.active.targetH) ? v.active : null,
        insight: v?.insight && typeof v.insight.text === 'string' ? v.insight : null,
      };
      subs.forEach((f) => f(state));
      // Avisos de um jejum que já não está em curso (por exemplo, dados apagados noutra app): cancelar.
      if (!state.active && state.scheduled.length) resyncNotifications();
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

/* ---------- avisos ---------- */

let syncing: Promise<void> = Promise.resolve();

/**
 * Cancela os avisos agendados e volta a agendar os do jejum em curso, conforme as preferências.
 * As chamadas ficam em fila, para duas mudanças seguidas não deixarem avisos repetidos.
 */
export function resyncNotifications(): Promise<void> {
  syncing = syncing.then(async () => {
    const old = state.scheduled;
    if (old.length) { await cancelAll(old); emit({ scheduled: [] }); }
    const a = state.active;
    if (!a || (!state.prefs.stageNotifs && !state.prefs.goalNotif)) return;
    const ids = await scheduleAll(notificationPlan(a, Date.now(), { stages: state.prefs.stageNotifs, goal: state.prefs.goalNotif }));
    // O jejum pode ter terminado enquanto se agendava.
    if (state.active !== a) { await cancelAll(ids); return; }
    emit({ scheduled: ids });
  }).catch(() => {});
  return syncing;
}

export function setPrefs(p: Partial<FastingPrefs>) {
  const before = state.prefs;
  emit({ prefs: { ...before, ...p } });
  if (p.stageNotifs !== undefined && p.stageNotifs !== before.stageNotifs) resyncNotifications();
  else if (p.goalNotif !== undefined && p.goalNotif !== before.goalNotif) resyncNotifications();
}

/* ---------- plano e segurança ---------- */

export const setFlags = (flags: Flags) => emit({ flags, checked: true });
export const setPlan = (plan: PlanId, customH?: number) => emit({ plan, ...(customH ? { customH } : {}) });
export const setFiveTwoDays = (fiveTwoDays: number[]) => emit({ fiveTwoDays });
export const setReminder = (reminder: FastingState['reminder']) => emit({ reminder });
export const setInsight = (insight: FastingState['insight']) => emit({ insight });

/* ---------- jejum ---------- */

export function startFast(start = Date.now()) {
  if (state.active) return state.active;
  const p = planOf(state.plan, state.customH);
  const active: Active = { start: Math.min(start, Date.now()), targetH: p.fastHours, plan: p.id };
  emit({ active });
  resyncNotifications();
  return active;
}

/** Muda a hora de início do jejum em curso (não no futuro) e reagenda os avisos. */
export function moveStart(start: number) {
  if (!state.active || !Number.isFinite(start) || start > Date.now()) return;
  emit({ active: { ...state.active, start } });
  resyncNotifications();
}

export function endFast(end = Date.now()): Fast | null {
  const a = state.active;
  if (!a) return null;
  const f: Fast = { id: newId(), start: a.start, end: Math.max(end, a.start + 60000), targetH: a.targetH, plan: a.plan };
  emit({ active: null, history: [...state.history, f].sort((x, y) => x.start - y.start) });
  resyncNotifications();
  return f;
}

export const cancelFast = () => { emit({ active: null }); resyncNotifications(); };
export const saveFast = (f: Fast) => emit({ history: [...state.history.filter((x) => x.id !== f.id), f].sort((x, y) => x.start - y.start) });
export const removeFast = (id: string) => { const f = state.history.find((x) => x.id === id) ?? null; emit({ history: state.history.filter((x) => x.id !== id) }); return f; };
export const addCoach = (m: CoachMsg) => emit({ coach: [...state.coach, m].slice(-40) });
export const clearCoach = () => emit({ coach: [] });

/** Apaga todos os dados do Jejum (histórico, plano, conversa, preferências e respostas de segurança) e os avisos agendados. Os lembretes do calendário saem à parte. */
export function wipeFasting() {
  const ids = state.scheduled;
  emit({ ...DEFAULT, ready: true });
  cancelAll(ids).catch(() => {});
}
