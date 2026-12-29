import React, { createContext, use, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppState, BackHandler, Linking } from 'react-native';
import { Ponto } from '@nothing/native';
import { track } from './usage';
import { markNav } from './perf';
import { isDefaultLauncher } from './launcher';
import { parseApiUrl, runApi } from './api';
import { load, save } from './storage';
import { getModule } from './registry';
import { useTheme } from './theme';
import { canConsumeLaunchLink, consumeLaunchLink, moveToBack, refreshAppShortcuts, reportShortcutUsed } from './appShortcuts';
import { consumeAliasLink } from './launchAlias';
import { soloRoot } from './solo';
import { buildHomeLink, buildTaskLink, parseHomeLink, parseTaskLink, rootModuleOf } from './appTasks';
import { consumeTaskLink, describeTask, frontRoot, isFrontRoot, moveTaskToBack, onTaskLink, openLauncher, openTarget, openTask, taskApp } from './tasks';
import { HOME_KEY, activeKey, backOutcome, depthOf, initialNavState, navReducer, serializeTasks, topRoute, type NavState, type Route } from './navState';

export type { Motion, NavState, Route } from './navState';
export { HOME_KEY, activeKey, aliveApps, depthOf, stackOf } from './navState';

/**
 * Navegação do NOTHING. Cada app do NOTHING tem a sua pilha de ecrãs (src/core/navState.ts) e fica em
 * memória quando se sai dela, como as apps do Android: o início, outra app ou voltar na raiz guardam onde
 * estava; abrir de novo retoma. As apps mais recentes ficam montadas (estado, deslocamento e rascunhos
 * intactos); as outras repõem-se pelos parâmetros guardados.
 */

/** Apps montadas ao mesmo tempo, além do ecrã inicial. */
export const MAX_ALIVE = 2;
/** Apps que não ficam montadas em segundo plano (o vídeo continuaria a tocar escondido). */
// Apps pesadas (WebView, mapa, vídeo, leitores) não ficam montadas em segundo plano: retomam pelos parâmetros guardados.
export const NO_KEEP_ALIVE: readonly string[] = ['streaming', 'maps', 'browser', 'web', 'news', 'pdf', 'anime', 'mail', 'store'];

export type CentralTab = 'notificacoes' | 'controlo';
type CentralState = { tab: CentralTab; via: 'toque' | 'arrasto'; seq: number } | null;

/** Acções da navegação: nunca mudam de identidade. */
type NavActions = {
  go: (moduleId: string | null, screen?: string, params?: Record<string, unknown>) => void;
  back: () => void;
  reset: () => void;
  replace: (moduleId: string | null, screen?: string, params?: Record<string, unknown>) => void;
  setParams: (patch: Record<string, unknown>) => void;
  /** Fecha a app (sai dos Recentes e perde o estado). */
  closeApp: (moduleId: string) => void;
  closeAllApps: () => void;
  /** Traz uma app dos Recentes para a frente, como estava. */
  switchTo: (moduleId: string) => void;
  openCentral: (tab?: CentralTab, via?: 'toque' | 'arrasto') => void;
  closeCentral: () => void;
  showRecents: () => void;
  hideRecents: () => void;
};
type Internal = NavActions & { setParamsAt: (ctx: string, key: number | undefined, patch: Record<string, unknown>) => void };
/** Camadas por cima do ecrã: mudam pouco. */
type Shared = {
  /** Central de notificações e controlo por cima do ecrã actual. */
  central: CentralState;
  /** Vista Recentes das apps do NOTHING. */
  recents: boolean;
  /** Muda cada vez que o botão de início do telefone é carregado (o ecrã inicial fecha a gaveta e a edição). */
  homeTick: number;
};
export type NavValue = NavActions & Shared & { route: Route; depth: number };

const noop = () => {};
const ActionsCtx = createContext<Internal>({
  go: noop, back: noop, reset: noop, replace: noop, setParams: noop, closeApp: noop, closeAllApps: noop, switchTo: noop,
  openCentral: noop, closeCentral: noop, showRecents: noop, hideRecents: noop, setParamsAt: noop,
});
const SharedCtx = createContext<Shared>({ central: null, recents: false, homeTick: 0 });
const StateCtx = createContext<NavState>(initialNavState());

/** Ecrã montado numa pilha: o seu próprio ecrã, contexto e se está à frente. */
export type ScreenScopeValue = { ctx: string; route: Route; depth: number; active: boolean };
const ScopeCtx = createContext<ScreenScopeValue | null>(null);
export const ScreenScope = ScopeCtx.Provider;

/**
 * Superfície React a que o ecrã pertence: null no launcher, o nome da app numa tarefa própria do Android
 * (docs/APPS-REAIS.md). O JavaScript é partilhado entre superfícies; o voltar e as ligações não.
 */
const RootCtx = createContext<string | null>(null);
export const useRootApp = () => useContext(RootCtx);

// ---------- botão de voltar

/** Contexto à frente em cada superfície ('' é o launcher), lido pelos tratamentos do voltar. */
const frontCtx = new Map<string, string>();
const rootKey = (app: string | null) => app ?? '';
/** Ecrãs que querem tratar o botão de voltar primeiro (por exemplo, o navegador volta à página anterior). */
const backInterceptors: { fn: () => boolean; ctx?: string; root: string }[] = [];
/**
 * Dá a vez aos ecrãs que tratam o voltar (só os da app à frente na superfície indicada, ou na que está à frente,
 * e as camadas globais dessa superfície); devolve true se algum tratou.
 */
export function runBackInterceptors(root?: string | null) {
  const key = rootKey(root === undefined ? frontRoot() : root);
  const front = frontCtx.get(key) ?? HOME_KEY;
  for (let i = backInterceptors.length - 1; i >= 0; i--) {
    const h = backInterceptors[i];
    if (h.root !== key) continue;
    if (h.ctx !== undefined && h.ctx !== front) continue;
    if (h.fn()) return true;
  }
  return false;
}

const TASKS_KEY = 'nav:tasks';
/** Pilhas de uma app na sua tarefa própria, para retomar onde estava se o Android fechar o processo. */
const taskKey = (app: string) => `nav:tarefa:${app}`;
const isModule = (id: string) => !!getModule(id);
/** Resultado do voltar na raiz de uma app numa tarefa própria: sai da app (a tarefa vai para trás). */
const LEAVES: readonly string[] = ['external', 'home', 'none'];

export type NavTask = { app: string; link?: string | null };

/**
 * Navegação em pilhas por app, sem dependência de URL, igual em Android, iOS e Web.
 * Com `task`, é a navegação de uma app na sua tarefa própria do Android: abre directamente na app, o voltar na raiz
 * manda a tarefa para trás, e o que é de outra app ou do launcher abre lá (docs/APPS-REAIS.md).
 */
export function NavProvider({ children, task }: { children: React.ReactNode; task?: NavTask }) {
  const rootApp = task?.app ?? null;
  const taskRoot = task ? rootModuleOf(taskApp(task.app), isModule) : null;
  const [state, dispatch] = useReducer(navReducer, undefined, initialNavState);
  const [central, setCentral] = useState<CentralState>(null);
  const [recents, setRecents] = useState(false);
  const [homeTick, setHomeTick] = useState(0);
  const { theme } = useTheme();
  const live = useRef(state);
  live.current = state;
  const centralSeq = useRef(0);
  /** Central aberta de fora (pega do painel por cima de outra app): ao fechar, o telefone volta a essa app. */
  const centralExternal = useRef(false);

  frontCtx.set(rootKey(rootApp), activeKey(state));

  const openCentral = useCallback((tab: CentralTab = 'notificacoes', via: 'toque' | 'arrasto' = 'toque') => {
    setRecents(false);
    centralExternal.current = false;
    setCentral({ tab, via, seq: ++centralSeq.current });
  }, []);
  const closeCentral = useCallback(() => {
    setCentral(null);
    if (centralExternal.current) { centralExternal.current = false; if (!isDefaultLauncher()) moveToBack(); }
  }, []);

  const go = useCallback((moduleId: string | null, screen = 'index', params: Record<string, unknown> = {}) => {
    // Apps com tarefa própria abrem na tarefa delas; numa tarefa, o que é do launcher abre no launcher.
    const target = openTarget(rootApp, moduleId);
    if (target.kind === 'task' && moduleId) {
      if (openTask(target.app, buildTaskLink(moduleId, screen, params))) { track(moduleId, screen); setRecents(false); return; }
    } else if (target.kind === 'launcher') {
      const link = moduleId ? buildTaskLink(moduleId, screen, params)
        : screen === 'central' ? `nothingapp://central` : buildHomeLink(screen, params);
      if (openLauncher(link)) return;
    }
    // A Central abre por cima do ecrã actual, em vez de ser um ecrã da pilha.
    if (moduleId === null && screen === 'central') { openCentral(params.tab === 'controlo' ? 'controlo' : 'notificacoes'); return; }
    if (moduleId) track(moduleId, screen);
    markNav(moduleId, screen);
    setRecents(false);
    dispatch({ type: 'go', moduleId, screen, params });
  }, [openCentral, rootApp]);
  /** Troca o ecrã actual sem empilhar (por exemplo, capítulo seguinte). */
  const replace = useCallback((moduleId: string | null, screen = 'index', params: Record<string, unknown> = {}) => {
    markNav(moduleId, screen);
    dispatch({ type: 'replace', moduleId, screen, params });
  }, []);
  /** Guarda estado no ecrã actual (separador, pesquisa, filtro) para não se perder ao voltar. */
  const setParams = useCallback((patch: Record<string, unknown>) => dispatch({ type: 'setParams', patch }), []);
  const setParamsAt = useCallback((ctx: string, key: number | undefined, patch: Record<string, unknown>) => dispatch({ type: 'setParams', ctx, key, patch }), []);
  const back = useCallback(() => {
    // Na raiz de uma app com tarefa própria, voltar sai da app sem perder onde estava.
    if (rootApp && LEAVES.includes(backOutcome(live.current))) { moveTaskToBack(rootApp); return; }
    dispatch({ type: 'back' });
  }, [rootApp]);
  const reset = useCallback(() => { setRecents(false); dispatch({ type: 'home' }); }, []);
  const closeApp = useCallback((moduleId: string) => dispatch({ type: 'close', moduleId }), []);
  const closeAllApps = useCallback(() => dispatch({ type: 'closeAll' }), []);
  const switchTo = useCallback((moduleId: string) => { setRecents(false); dispatch({ type: 'switch', moduleId }); }, []);
  const showRecents = useCallback(() => { setCentral(null); setRecents(true); }, []);
  const hideRecents = useCallback(() => setRecents(false), []);

  // Botão de início do telefone: volta à página inicial do NOTHING; as apps continuam nos Recentes.
  useEffect(() => {
    if (rootApp || !Ponto?.addListener) return;
    let sub: { remove: () => void } | null = null;
    try {
      sub = Ponto.addListener('onHome', () => {
        setCentral(null);
        setRecents(false);
        setHomeTick((n) => n + 1);
        dispatch({ type: 'home' });
      });
    } catch {}
    return () => { try { sub?.remove(); } catch {} };
  }, []);

  // Ligações nothingapp://m/<app>/<ecrã>: atalhos das Definições rápidas, atalhos fixos noutros launchers e
  // atalhos do toque sem largar no ícone. Abertas de fora, voltar na raiz devolve o telefone a quem as abriu.
  // Numa tarefa própria, as ligações chegam pela própria tarefa (AppTaskActivity), nunca pelas do launcher.
  useEffect(() => {
    if (rootApp) return;
    const open = (url?: string | null) => {
      if (!url) return;
      const api = parseApiUrl(url);
      if (api) { runApi(api).catch(() => {}); return; }
      // nothingapp://central: a pega do painel (Overlay.kt) abre o centro de controlo por cima da app em uso.
      if (/^nothingapp:\/\/central\b/i.test(url)) { openCentral('controlo', 'arrasto'); centralExternal.current = true; return; }
      const home = parseHomeLink(url);
      if (home) { setCentral(null); setRecents(false); dispatch({ type: 'go', moduleId: null, screen: home.screen, params: home.params }); return; }
      const link = parseTaskLink(url, isModule);
      if (!link) return;
      const { moduleId: id, screen, params } = link;
      track(id, screen);
      reportShortcutUsed(id);
      setCentral(null);
      setRecents(false);
      // Módulo de uma app com tarefa própria: abre lá (o Android já o faz sozinho na maior parte dos casos).
      const target = openTarget(null, id);
      if (target.kind === 'task' && openTask(target.app, buildTaskLink(id, screen, params))) return;
      dispatch({ type: 'go', moduleId: id, screen, params, external: !isDefaultLauncher() });
    };
    // No Android, a ligação lê-se e limpa-se na própria actividade: não reabre a app quando o NOTHING volta à frente.
    // As ligações são lidas da actividade da frente: só quando é o launcher.
    const native = canConsumeLaunchLink();
    const consume = () => { if (!isFrontRoot(null)) return; open(consumeLaunchLink()); open(consumeAliasLink()); };
    if (native) consume();
    else Linking.getInitialURL().then(open).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => { if (native) consume(); else open(e.url); });
    const app = AppState.addEventListener('change', (st) => { if (native && st === 'active') consume(); });
    return () => { sub.remove(); app.remove(); };
  }, []);

  // Atalhos do ícone do NOTHING com as apps mais usadas (no máximo de 6 em 6 horas, e só se mudarem).
  useEffect(() => {
    if (rootApp) return;
    const t = setTimeout(() => { refreshAppShortcuts(theme.accent).catch(() => {}); }, 5000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refreshAppShortcuts(theme.accent).catch(() => {}); });
    return () => { clearTimeout(t); sub.remove(); };
  }, [theme.accent]);

  // Repor as apps que estavam abertas quando o Android fechou o NOTHING (ficam nos Recentes, sem abrir).
  // Numa tarefa própria, repõe só as pilhas dessa tarefa.
  const storeKey = rootApp ? taskKey(rootApp) : TASKS_KEY;
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    load<{ apps?: Record<string, Route[]>; order?: string[] } | null>(storeKey, null).then((saved) => {
      if (!saved || !Array.isArray(saved.order) || !saved.apps || typeof saved.apps !== 'object') return;
      const order = saved.order.filter((id) => typeof id === 'string' && !!getModule(id));
      const apps: Record<string, Route[]> = {};
      for (const id of order) {
        const st = saved.apps[id];
        if (Array.isArray(st)) apps[id] = st.filter((r) => r && typeof r.screen === 'string' && (r.moduleId === null || !!getModule(String(r.moduleId))));
      }
      dispatch({ type: 'restore', apps, order });
    }).catch(() => {}).finally(() => setRestored(true));
  }, []);
  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(() => { try { save(storeKey, serializeTasks(live.current)); } catch {} }, 1200);
    return () => clearTimeout(t);
  }, [restored, state.apps, state.order]);

  // App autónoma: abre directamente na sua app, como raiz; voltar na raiz manda a app para trás
  // e, ao regressar, a app volta a abrir (nunca mostra um ecrã inicial).
  useEffect(() => {
    if (task) return;
    const root = soloRoot();
    if (!root || !getModule(root)) return;
    const show = () => { if (live.current.active == null) dispatch({ type: 'go', moduleId: root, screen: 'index', params: {}, external: true }); };
    show();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') show(); });
    return () => sub.remove();
  }, []);
  // Sem ecrã inicial, nenhuma acção pode deixar a app autónoma (ou a tarefa própria) sem app à frente (fechar a app
  // no ecrã de erro, ir ao início, voltar da última app): a primeira app reabre logo, em vez de um ecrã vazio.
  useEffect(() => {
    const root = task ? taskRoot : soloRoot();
    if (!root || state.active != null || !getModule(root) || (task && !restored)) return;
    dispatch({ type: 'go', moduleId: root, screen: 'index', params: {}, external: true });
  }, [state.active, restored]);

  // Tarefa própria: depois de repor as pilhas, abre a ligação com que a tarefa foi aberta e as que chegarem depois
  // (ícone, atalho, outra app). Uma ligação para a própria app retoma onde estava; com ecrã, empilha-o.
  useEffect(() => {
    if (!task || !restored) return;
    const open = (url: string | null | undefined) => {
      const link = parseTaskLink(url, isModule);
      if (!link) return;
      track(link.moduleId, link.screen);
      dispatch({ type: 'go', moduleId: link.moduleId, screen: link.screen, params: link.params, external: true });
    };
    open(task.link);
    open(consumeTaskLink(task.app));
    return onTaskLink(task.app, open);
  }, [restored]);

  // Nome e cor da tarefa nos Recentes: a app à frente dentro da tarefa e o fundo do tema.
  const activeTitle = state.active ? getModule(state.active)?.title ?? null : null;
  useEffect(() => {
    if (!rootApp) return;
    describeTask(rootApp, activeTitle ?? taskApp(rootApp)?.nome ?? null, theme.bg);
  }, [rootApp, activeTitle, theme.bg]);

  // Voltar do Android: as folhas (Modal) fecham primeiro sozinhas; depois a Central, os Recentes e os ecrãs que
  // tratam o voltar; depois o ecrã anterior da app; na raiz, a app que a abriu ou o ecrã inicial. Sendo o NOTHING
  // o ecrã inicial, o voltar no início não faz nada; não sendo, manda o NOTHING para trás sem o fechar.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // O voltar é global no JavaScript: só a superfície que está à frente o trata.
      if (!isFrontRoot(rootApp)) return false;
      if (runBackInterceptors(rootApp)) return true;
      const out = backOutcome(live.current);
      if (rootApp) {
        if (LEAVES.includes(out)) { moveTaskToBack(rootApp); return true; }
        dispatch({ type: 'back' });
        return true;
      }
      if (out === 'none') return isDefaultLauncher() ? true : moveToBack();
      dispatch({ type: 'back' });
      if (out === 'external') moveToBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  const actions = useMemo<Internal>(() => ({
    go, back, reset, replace, setParams, closeApp, closeAllApps, switchTo, openCentral, closeCentral, showRecents, hideRecents, setParamsAt,
  }), [go, back, reset, replace, setParams, closeApp, closeAllApps, switchTo, openCentral, closeCentral, showRecents, hideRecents, setParamsAt]);
  const shared = useMemo<Shared>(() => ({ central, recents, homeTick }), [central, recents, homeTick]);
  return (
    <RootCtx.Provider value={rootApp}>
      <ActionsCtx.Provider value={actions}>
        <SharedCtx.Provider value={shared}>
          <StateCtx.Provider value={state}>{children}</StateCtx.Provider>
        </SharedCtx.Provider>
      </ActionsCtx.Provider>
    </RootCtx.Provider>
  );
}

/** Estado completo das pilhas (moldura, Recentes). */
export const useNavState = () => useContext(StateCtx);

/**
 * Navegação vista por quem a usa. Dentro de um ecrã, route, depth, back e setParams são os desse ecrã:
 * uma app em segundo plano continua a ler o seu próprio ecrã e não mexe na app da frente.
 */
export function useNav(): NavValue {
  const scope = useContext(ScopeCtx);
  const a = useContext(ActionsCtx);
  const shared = useContext(SharedCtx);
  // Fora de um ecrã lê o estado global; dentro de um ecrã não o lê, para uma app em segundo plano não redesenhar
  // a cada mudança das outras (use() pode ser condicional; o âmbito de um componente nunca muda).
  const nav = scope ? null : use(StateCtx);
  const ctx = scope?.ctx;
  const key = scope?.route.key;
  const active = scope?.active;
  const setParams = useCallback((patch: Record<string, unknown>) => {
    if (ctx !== undefined) a.setParamsAt(ctx, key, patch); else a.setParams(patch);
  }, [a, ctx, key]);
  const back = useCallback(() => { if (active !== false) a.back(); }, [a, active]);
  const route = scope ? scope.route : topRoute(nav as NavState);
  const depth = scope ? scope.depth : depthOf(nav as NavState);
  return useMemo(() => ({ ...a, ...shared, route, depth, back, setParams }), [a, shared, route, depth, back, setParams]);
}

/** Regista um tratamento próprio do botão de voltar enquanto o ecrã estiver aberto. Devolve true se tratou. */
export function useBackIntercept(fn: () => boolean) {
  const ref = React.useRef(fn);
  ref.current = fn;
  const ctx = useContext(ScopeCtx)?.ctx;
  const root = rootKey(useContext(RootCtx));
  useEffect(() => {
    const h = { fn: () => ref.current(), ctx, root };
    backInterceptors.push(h);
    return () => { const i = backInterceptors.indexOf(h); if (i >= 0) backInterceptors.splice(i, 1); };
  }, [ctx, root]);
}

/** Estado guardado nos parâmetros do ecrã: sobrevive a ir a outro ecrã e voltar. */
export function useRouteState<T>(name: string, initial: T): [T, (v: T) => void] {
  const { route, setParams } = useNav();
  const [v, setV] = useState<T>((route.params[name] as T) ?? initial);
  const set = useCallback((x: T) => { setV(x); setParams({ [name]: x }); }, [name, setParams]);
  return [v, set];
}
