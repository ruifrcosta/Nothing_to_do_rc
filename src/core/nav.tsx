import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BackHandler, Linking } from 'react-native';
import { Ponto } from '../../modules/ponto';
import { track } from './usage';
import { isDefaultLauncher } from './launcher';
import { parseApiUrl, runApi } from './api';

export type Route = { moduleId: string | null; screen: string; params: Record<string, unknown>; key?: number };
let seq = 1;
/** Ecrãs que querem tratar o botão de voltar primeiro (por exemplo, o navegador volta à página anterior). */
const backInterceptors: (() => boolean)[] = [];
/** Dá a vez aos ecrãs que tratam o voltar; devolve true se algum tratou. */
export function runBackInterceptors() { for (let i = backInterceptors.length - 1; i >= 0; i--) if (backInterceptors[i]()) return true; return false; }

const home: Route = { moduleId: null, screen: 'home', params: {} };

const Ctx = createContext<{
  route: Route;
  depth: number;
  go: (moduleId: string | null, screen?: string, params?: Record<string, unknown>) => void;
  back: () => void;
  reset: () => void;
  replace: (moduleId: string | null, screen?: string, params?: Record<string, unknown>) => void;
  setParams: (patch: Record<string, unknown>) => void;
}>({ route: home, depth: 0, go: () => {}, back: () => {}, reset: () => {}, replace: () => {}, setParams: () => {} });

/** Navegação em pilha, sem dependência de URL, igual em Android, iOS e Web. */
export function NavProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<Route[]>([home]);

  const go = useCallback((moduleId: string | null, screen = 'index', params: Record<string, unknown> = {}) => {
    if (moduleId) track(moduleId, screen);
    setStack((s) => [...s, { moduleId, screen: moduleId === null && screen === 'index' ? 'home' : screen, params, key: seq++ }]);
  }, []);
  /** Troca o ecrã actual sem empilhar (por exemplo, capítulo seguinte). */
  const replace = useCallback((moduleId: string | null, screen = 'index', params: Record<string, unknown> = {}) => {
    setStack((s) => [...s.slice(0, -1), { moduleId, screen: moduleId === null && screen === 'index' ? 'home' : screen, params, key: seq++ }]);
  }, []);
  /** Guarda estado no ecrã actual (separador, pesquisa, filtro) para não se perder ao voltar. */
  const setParams = useCallback((patch: Record<string, unknown>) => {
    setStack((s) => { const top = s[s.length - 1]; if (!top) return s; return [...s.slice(0, -1), { ...top, params: { ...top.params, ...patch } }]; });
  }, []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const reset = useCallback(() => setStack([home]), []);

  // Botão de início do telefone: volta sempre à página inicial do NOTHING.
  useEffect(() => {
    if (!Ponto?.addListener) return;
    let sub: { remove: () => void } | null = null;
    try { sub = Ponto.addListener('onHome', () => setStack([home])); } catch {}
    return () => { try { sub?.remove(); } catch {} };
  }, []);

  // Ligações nothingapp://m/<app>/<ecrã>, usadas pelos atalhos das Definições rápidas.
  useEffect(() => {
    const open = (url?: string | null) => {
      const api = url ? parseApiUrl(url) : null;
      if (api) { runApi(api).catch(() => {}); return; }
      const m = url?.match(/^nothingapp:\/\/m\/([a-z]+)(?:\/([a-z]+))?/i);
      if (m) go(m[1], m[2] ?? 'index');
    };
    Linking.getInitialURL().then(open).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, [go]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (runBackInterceptors()) return true;
      if (stack.length > 1) {
        back();
        return true;
      }
      // Como ecrã inicial, o botão de voltar na página inicial não fecha nada.
      return isDefaultLauncher();
    });
    return () => sub.remove();
  }, [stack.length, back]);

  const top = stack[stack.length - 1] ?? home;
  const value = useMemo(() => ({ route: top, depth: stack.length, go, back, reset, replace, setParams }), [top, stack.length, go, back, reset, replace, setParams]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useNav = () => useContext(Ctx);

/** Regista um tratamento próprio do botão de voltar enquanto o ecrã estiver aberto. Devolve true se tratou. */
export function useBackIntercept(fn: () => boolean) {
  const ref = React.useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = () => ref.current();
    backInterceptors.push(h);
    return () => { const i = backInterceptors.indexOf(h); if (i >= 0) backInterceptors.splice(i, 1); };
  }, []);
}

/** Estado guardado nos parâmetros do ecrã: sobrevive a ir a outro ecrã e voltar. */
export function useRouteState<T>(name: string, initial: T): [T, (v: T) => void] {
  const { route, setParams } = useNav();
  const [v, setV] = useState<T>((route.params[name] as T) ?? initial);
  const set = useCallback((x: T) => { setV(x); setParams({ [name]: x }); }, [name, setParams]);
  return [v, set];
}
