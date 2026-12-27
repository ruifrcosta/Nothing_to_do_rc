import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Ponto, type HealthSessionsRead } from '../../../modules/ponto';
import { load, save } from '../../core/storage';
import { READ_KEYS, WRITE_KEYS, cleanDays, type HealthDays } from './sources';

/*
 * Ligação ao relógio pelo Health Connect (HealthConnect.kt). Tudo o que se lê fica no telefone:
 * guarda-se uma cópia local (AsyncStorage, chave health:cache) para o resumo aparecer sem esperar,
 * e essa cópia não entra na sincronização opcional do NOTHING.
 */

export type HcStatus = 'available' | 'update' | 'unavailable' | 'none';
export type HcPrefs = { writeWater: boolean; writeWeight: boolean; writeWorkout: boolean };
export type HcState = {
  status: HcStatus;
  manufacturer: string;
  builtIn: boolean;
  granted: string[];
  days: HealthDays;
  sources: string[];
  sessions: HealthSessionsRead;
  heart: { bpm: number; at: number; source: string } | null;
  readAt: number | null;
  loading: boolean;
  error: string | null;
  prefs: HcPrefs;
};

const CACHE = 'health:cache';
const PREFS = 'health:prefs';
const DEFAULT_PREFS: HcPrefs = { writeWater: false, writeWeight: false, writeWorkout: false };
const EMPTY_SESSIONS: HealthSessionsRead = { sleep: [], exercise: [] };

let state: HcState = {
  status: 'none', manufacturer: '', builtIn: false, granted: [], days: {}, sources: [], sessions: EMPTY_SESSIONS,
  heart: null, readAt: null, loading: false, error: null, prefs: DEFAULT_PREFS,
};
const subs = new Set<(s: HcState) => void>();
const set = (p: Partial<HcState>) => { state = { ...state, ...p }; subs.forEach((f) => f(state)); };
let booted: Promise<void> | null = null;

const available = () => !!Ponto?.healthStatus;

function readStatus() {
  if (!available()) return set({ status: 'none' });
  try {
    const s = Ponto!.healthStatus!();
    set({ status: s.status, manufacturer: s.manufacturer ?? '', builtIn: !!s.builtIn });
  } catch {
    set({ status: 'unavailable' });
  }
}

function boot() {
  if (!booted) {
    booted = (async () => {
      const [cache, prefs] = await Promise.all([
        load<{ days: HealthDays; sources: string[]; sessions: HealthSessionsRead; readAt: number | null } | null>(CACHE, null),
        load<HcPrefs>(PREFS, DEFAULT_PREFS),
      ]);
      set({
        prefs: { ...DEFAULT_PREFS, ...(prefs ?? {}) },
        ...(cache ? { days: cleanDays(cache.days), sources: Array.isArray(cache.sources) ? cache.sources : [], sessions: cache.sessions ?? EMPTY_SESSIONS, readAt: cache.readAt ?? null } : {}),
      });
      readStatus();
      await refreshGranted();
    })().catch(() => {});
  }
  return booted;
}

export async function refreshGranted(): Promise<string[]> {
  readStatus();
  if (state.status !== 'available' || !Ponto?.healthGranted) { set({ granted: [] }); return []; }
  try {
    const g = await Ponto.healthGranted();
    set({ granted: Array.isArray(g) ? g : [] });
    return state.granted;
  } catch {
    set({ granted: [] });
    return [];
  }
}

export const isConnected = (s: HcState = state) => s.status === 'available' && s.granted.some((k) => k.startsWith('read:'));
export const canWrite = (key: 'hydration' | 'weight' | 'exercise', s: HcState = state) => s.status === 'available' && s.granted.includes(`write:${key}`);

/** Pede as autorizações de leitura (e as de escrita escolhidas). Devolve o que ficou autorizado, ou null se o ecrã não abriu. */
export async function requestAccess(withWrite: boolean): Promise<string[] | null> {
  await boot();
  if (state.status !== 'available' || !Ponto?.healthRequest) return null;
  try {
    const r = await Ponto.healthRequest(withWrite ? [...READ_KEYS, ...WRITE_KEYS] : READ_KEYS);
    if (r === null) return null;
    set({ granted: Array.isArray(r) ? r : [] });
    if (isConnected()) refreshHealth(true);
    return state.granted;
  } catch {
    return null;
  }
}

export function openHealthSettings(): boolean { try { return !!Ponto?.healthOpenSettings?.(); } catch { return false; } }
export function openHealthInstall(): boolean { try { return !!Ponto?.healthOpenInstall?.(); } catch { return false; } }

let reading: Promise<void> | null = null;
/** Relê os últimos 30 dias. Sem force, não relê se a última leitura tem menos de 5 minutos. */
export function refreshHealth(force = false): Promise<void> {
  if (reading) return reading;
  reading = (async () => {
    await boot();
    await refreshGranted();
    if (!isConnected()) return;
    if (!force && state.readAt && Date.now() - state.readAt < 5 * 60000) return;
    set({ loading: true, error: null });
    try {
      const [daily, sessions, heart] = await Promise.all([
        Ponto!.healthDaily ? Ponto!.healthDaily(30) : Promise.resolve({ days: {}, sources: [] }),
        Ponto!.healthSessions ? Ponto!.healthSessions(14) : Promise.resolve(EMPTY_SESSIONS),
        Ponto!.healthLatestHeartRate ? Ponto!.healthLatestHeartRate() : Promise.resolve(null),
      ]);
      const days = cleanDays(daily?.days);
      const next = {
        days, sources: Array.isArray(daily?.sources) ? daily.sources : [],
        sessions: { sleep: Array.isArray(sessions?.sleep) ? sessions.sleep : [], exercise: Array.isArray(sessions?.exercise) ? sessions.exercise : [] },
        readAt: Date.now(),
      };
      set({ ...next, heart: heart ?? null, loading: false });
      save(CACHE, next);
    } catch {
      set({ loading: false, error: 'O Health Connect não respondeu. Tente de novo dentro de momentos.' });
    }
  })().finally(() => { reading = null; });
  return reading;
}

export async function setHcPrefs(p: Partial<HcPrefs>) {
  await boot();
  set({ prefs: { ...state.prefs, ...p } });
  await save(PREFS, state.prefs);
}

/** Apaga a cópia local do que foi lido do Health Connect (os dados no Health Connect ficam). */
export async function clearHealthCache() {
  set({ days: {}, sources: [], sessions: EMPTY_SESSIONS, heart: null, readAt: null });
  await save(CACHE, null);
}

export const getHealth = async () => { await boot(); return state; };

export function useHealth(autoRead = true) {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    boot().then(() => { if (autoRead) refreshHealth(); });
    // Ao voltar do ecrã do Health Connect ou de outra app, relê as autorizações.
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refreshGranted().then(() => { if (autoRead) refreshHealth(); }); });
    return () => { subs.delete(setS); sub.remove(); };
  }, [autoRead]);
  return s;
}

// ---- escrita a partir do NOTHING (só com a opção ligada e a autorização de escrita dada)

export async function hcWriteWater(ml: number, at = Date.now()) {
  await boot();
  if (!state.prefs.writeWater || !canWrite('hydration') || !Ponto?.healthWriteHydration) return false;
  try { return await Ponto.healthWriteHydration(ml, at); } catch { return false; }
}

export async function hcWriteWeight(kg: number, at = Date.now()) {
  await boot();
  if (!state.prefs.writeWeight || !canWrite('weight') || !Ponto?.healthWriteWeight) return false;
  try { return await Ponto.healthWriteWeight(kg, at); } catch { return false; }
}

/** Tipos do Health Connect: 70 treino de força, 0 outro treino. */
export async function hcWriteWorkout(start: number, end: number, title: string, strength = true) {
  await boot();
  if (!state.prefs.writeWorkout || !canWrite('exercise') || !Ponto?.healthWriteExercise) return false;
  try { return await Ponto.healthWriteExercise(start, end, strength ? 70 : 0, title); } catch { return false; }
}
