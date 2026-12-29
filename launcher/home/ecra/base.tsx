import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Ponto } from '@nothing/native';
import { createFontes, type FonteState } from './fontes';

/*
 * Peças comuns a todos os widgets: relógio partilhado (um temporizador por passo), leituras periódicas do
 * telefone (bateria, lanterna, música de outras apps), fontes de dados partilhadas (um temporizador por fonte)
 * e o contexto de toque sem largar. Tudo pára com a app em segundo plano.
 */

let appActive = AppState.currentState !== 'background';

// ---- relógio partilhado

const tickSubs = new Map<number, Set<(d: Date) => void>>();
const tickTimers = new Map<number, ReturnType<typeof setTimeout>>();
function schedule(step: number) {
  const t = tickTimers.get(step);
  if (t) clearTimeout(t);
  tickTimers.delete(step);
  const subs = tickSubs.get(step);
  if (!appActive || !subs || !subs.size) return;
  const delay = step - (Date.now() % step) + 15;
  tickTimers.set(step, setTimeout(() => { const d = new Date(); tickSubs.get(step)?.forEach((f) => f(d)); schedule(step); }, delay));
}

/** Hora actual que só redesenha quem a usa, alinhada ao segundo, minuto ou hora. */
export function useTick(step: 1000 | 60000 | 3600000, enabled = true) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!enabled) return;
    let s = tickSubs.get(step);
    if (!s) { s = new Set(); tickSubs.set(step, s); }
    s.add(setNow);
    setNow(new Date());
    if (s.size === 1) schedule(step);
    return () => { s!.delete(setNow); if (!s!.size) schedule(step); };
  }, [step, enabled]);
  return now;
}

// ---- leituras periódicas do telefone

export type Poller<T> = { subs: Set<(v: T) => void>; value: T; timer: ReturnType<typeof setInterval> | null; sync: () => void; read: () => void };
const pollers: Poller<any>[] = [];
export function makePoller<T>(ms: number, read: () => T, initial: T): Poller<T> {
  const p: Poller<T> = {
    subs: new Set(), value: initial, timer: null,
    read: () => { try { p.value = read(); p.subs.forEach((f) => f(p.value)); } catch {} },
    sync: () => {
      const want = appActive && p.subs.size > 0;
      if (want && !p.timer) { p.read(); p.timer = setInterval(p.read, ms); }
      else if (!want && p.timer) { clearInterval(p.timer); p.timer = null; }
    },
  };
  pollers.push(p);
  return p;
}
/** Lê um valor do telefone a intervalos, só com a app à frente e com alguém a ouvir. */
export function usePoller<T>(p: Poller<T>, enabled = true) {
  const [v, setV] = useState<T>(p.value);
  useEffect(() => {
    if (!enabled) return;
    p.subs.add(setV);
    p.sync();
    setV(p.value);
    return () => { p.subs.delete(setV); p.sync(); };
  }, [p, enabled]);
  return v;
}
type Control = ReturnType<NonNullable<typeof Ponto>['controlState']> | null;
export const controlPoll = makePoller<Control>(15000, () => (Ponto ? Ponto.controlState() : null), null);
type Media = ReturnType<NonNullable<typeof Ponto>['media']> | null;
export const mediaPoll = makePoller<Media>(5000, () => { if (!Ponto) return null; const v = Ponto.media(); return v.title ? v : null; }, null);

// ---- fontes de dados partilhadas

export const fontes = createFontes({ setInterval: (f, ms) => setInterval(f, ms), clearInterval: (t) => clearInterval(t as ReturnType<typeof setInterval>), now: () => Date.now() });

/**
 * Valor de uma fonte partilhada. Todos os widgets com a mesma chave partilham uma leitura e um temporizador.
 * ms 0 lê uma vez (e ao chamar refreshFonte).
 */
export function useFonte<T>(key: string, read: () => Promise<T>, ms: number, enabled = true): FonteState<T> {
  const [st, setSt] = useState<FonteState<T>>(() => fontes.peek<T>(key) ?? { value: undefined, at: 0, error: null, loading: true });
  useEffect(() => {
    if (!enabled) return;
    return fontes.subscribe<T>(key, read, ms, setSt);
  }, [key, ms, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return st;
}
export const refreshFonte = (key: string) => fontes.refresh(key);

AppState.addEventListener('change', (s) => {
  const a = s === 'active';
  if (a === appActive) return;
  appActive = a;
  tickSubs.forEach((subs, step) => {
    if (a) { const d = new Date(); subs.forEach((f) => f(d)); }
    schedule(step);
  });
  pollers.forEach((p) => p.sync());
  fontes.setActive(a);
});

// ---- toque sem largar dentro de um widget com botões próprios: entra na edição como no resto do widget

export type PressProps = { onLongPress?: () => void; onPressOut?: () => void; delayLongPress?: number };
export const PressCtx = createContext<PressProps>({});
export const usePress = () => useContext(PressCtx);

/** Monta os widgets pesados (rede, calendário) depois de o ecrã inicial aparecer. */
export function useDeferred(enabled: boolean) {
  const [ready, setReady] = useState(!enabled);
  useEffect(() => {
    if (!enabled) return;
    const ric = (globalThis as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => number);
    const cic = (globalThis as any).cancelIdleCallback as undefined | ((id: number) => void);
    if (ric) { const id = ric(() => setReady(true), { timeout: 600 }); return () => cic?.(id); }
    const t = setTimeout(() => setReady(true), 120);
    return () => clearTimeout(t);
  }, [enabled]);
  return ready;
}

/** Um widget mostrado como pré-visualização (folha de adicionar, galeria) não lê nem age. */
export const PreviewCtx = createContext(false);
export const useIsPreview = () => useContext(PreviewCtx);
export function PreviewScope({ children }: { children: React.ReactNode }) { return <PreviewCtx.Provider value>{children}</PreviewCtx.Provider>; }
