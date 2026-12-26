import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { BackHandler, Linking } from 'react-native';
import { Ponto } from '../../modules/ponto';
import { track } from './usage';
import { isDefaultLauncher } from './launcher';

export type Route = { moduleId: string | null; screen: string; params: Record<string, unknown> };

const home: Route = { moduleId: null, screen: 'home', params: {} };

const Ctx = createContext<{
  route: Route;
  depth: number;
  go: (moduleId: string | null, screen?: string, params?: Record<string, unknown>) => void;
  back: () => void;
  reset: () => void;
}>({ route: home, depth: 0, go: () => {}, back: () => {}, reset: () => {} });

/** Navegação em pilha, sem dependência de URL, igual em Android, iOS e Web. */
export function NavProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<Route[]>([home]);

  const go = useCallback((moduleId: string | null, screen = 'index', params: Record<string, unknown> = {}) => {
    if (moduleId) track(moduleId);
    setStack((s) => [...s, { moduleId, screen: moduleId === null && screen === 'index' ? 'home' : screen, params }]);
  }, []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const reset = useCallback(() => setStack([home]), []);

  // Botão de início do telefone: volta sempre à página inicial do NOTHING.
  useEffect(() => {
    if (!Ponto?.addListener) return;
    const sub = Ponto.addListener('onHome', () => setStack([home]));
    return () => sub.remove();
  }, []);

  // Ligações nothingapp://m/<app>/<ecrã>, usadas pelos atalhos das Definições rápidas.
  useEffect(() => {
    const open = (url?: string | null) => {
      const m = url?.match(/^nothingapp:\/\/m\/([a-z]+)(?:\/([a-z]+))?/i);
      if (m) go(m[1], m[2] ?? 'index');
    };
    Linking.getInitialURL().then(open).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, [go]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        back();
        return true;
      }
      // Como ecrã inicial, o botão de voltar na página inicial não fecha nada.
      return isDefaultLauncher();
    });
    return () => sub.remove();
  }, [stack.length, back]);

  return (
    <Ctx.Provider value={{ route: stack[stack.length - 1], depth: stack.length, go, back, reset }}>{children}</Ctx.Provider>
  );
}

export const useNav = () => useContext(Ctx);
