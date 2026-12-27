import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';

/*
 * "Continuar a ver" e "A seguir" dos Filmes e séries. Fica só no telefone.
 * Cada item guarda o ecrã que o abre (módulo, ecrã e parâmetros), a capa e, quando há, a posição onde parou.
 */

export type LibRoute = { module: string; screen: string; params: Record<string, unknown> };
export type LibItem = {
  /** "ia:<id>", "commons:<título>", "nasa:<id>", "yt:<videoId>", "show:<id>", "tmdb:movie:<id>". */
  key: string;
  title: string;
  thumb?: string;
  subtitle?: string;
  route: LibRoute;
  pos?: number;
  dur?: number;
  at: number;
};

export const MAX_CONTINUE = 40;
export const MAX_WATCH = 200;
/** Menos de 10 s vistos não conta; a 30 s do fim conta como visto. */
export const MIN_POS = 10;
export const END_MARGIN = 30;

export const finished = (pos: number, dur?: number) => !!dur && dur > 0 && pos >= dur - END_MARGIN;

/** Grava a posição de um item em "Continuar a ver". Sai da lista quando acaba ou quando quase não se viu. */
export function upsertResume(list: LibItem[], item: LibItem, max = MAX_CONTINUE): LibItem[] {
  const rest = list.filter((x) => x.key !== item.key);
  const pos = item.pos ?? 0;
  if (pos < MIN_POS || finished(pos, item.dur)) return rest;
  return [{ ...item, pos: Math.floor(pos) }, ...rest].slice(0, max);
}

export function removeKey(list: LibItem[], key: string): LibItem[] {
  return list.filter((x) => x.key !== key);
}

/** Junta ou tira de "A seguir". */
export function toggleItem(list: LibItem[], item: LibItem, max = MAX_WATCH): LibItem[] {
  return list.some((x) => x.key === item.key) ? removeKey(list, item.key) : [{ ...item, pos: undefined, dur: undefined }, ...list].slice(0, max);
}

/** Fracção vista (0 a 1), para a barra fina na capa. */
export const progressOf = (x: LibItem) => (x.pos && x.dur ? Math.max(0, Math.min(1, x.pos / x.dur)) : 0);

/** Lê uma lista guardada, descartando entradas estragadas. */
export function cleanList(v: unknown): LibItem[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is LibItem => !!x && typeof x === 'object' && typeof (x as LibItem).key === 'string' && typeof (x as LibItem).title === 'string'
    && !!(x as LibItem).route && typeof (x as LibItem).route.module === 'string' && typeof (x as LibItem).route.screen === 'string');
}

// ---- estado partilhado

type State = { cont: LibItem[]; watch: LibItem[]; ready: boolean };
let state: State = { cont: [], watch: [], ready: false };
let loading: Promise<void> | null = null;
const subs = new Set<(s: State) => void>();

function ensure() {
  if (state.ready) return Promise.resolve();
  loading ??= Promise.all([load<unknown>('streaming:continuar', []), load<unknown>('streaming:aseguir', [])])
    .then(([c, w]) => { state = { cont: cleanList(c), watch: cleanList(w), ready: true }; subs.forEach((f) => f(state)); })
    .catch(() => { state = { ...state, ready: true }; });
  return loading;
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  if (next.cont) save('streaming:continuar', state.cont);
  if (next.watch) save('streaming:aseguir', state.watch);
  subs.forEach((f) => f(state));
}

export async function recordProgress(item: LibItem) {
  await ensure();
  set({ cont: upsertResume(state.cont, item) });
}
export async function forgetProgress(key: string) {
  await ensure();
  set({ cont: removeKey(state.cont, key) });
}
export async function toggleWatch(item: LibItem) {
  await ensure();
  set({ watch: toggleItem(state.watch, item) });
}
export async function resumeOf(key: string): Promise<number> {
  await ensure();
  const pos = state.cont.find((x) => x.key === key)?.pos;
  if (pos) return pos;
  // Posições guardadas pela versão anterior (só filmes).
  const old = await load<Record<string, number>>('streaming:pos', {});
  const k = key.startsWith('ia:') ? key.slice(3) : key;
  return Number(old?.[k]) || 0;
}

export function useLibrary() {
  const [s, setS] = useState(state);
  useEffect(() => {
    const f = (x: State) => setS(x);
    subs.add(f);
    ensure().then(() => setS(state));
    return () => { subs.delete(f); };
  }, []);
  return s;
}
