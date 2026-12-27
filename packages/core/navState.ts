/**
 * Estado da navegação do NOTHING, sem React nem Android: cada app do NOTHING tem a sua própria pilha
 * de ecrãs, como as tarefas do Android. Sair de uma app (início, outra app, voltar na raiz) guarda a
 * pilha; voltar a abri-la retoma onde estava. O ecrã inicial tem a pilha dele (início, pesquisa, definições).
 * Funções puras, testadas em __tests__/nav.test.ts.
 */

export type Route = { moduleId: string | null; screen: string; params: Record<string, unknown>; key?: number };

/** Contexto do ecrã inicial nas pilhas e nas listas de apps vivas. */
export const HOME_KEY = '~';
/** App aberta a partir de fora (atalho de outro ecrã inicial): voltar na raiz devolve o telefone a quem a abriu. */
export const EXTERNAL = '@ext';
/** Apps guardadas nos Recentes; a mais antiga sai quando se passa deste número. */
export const MAX_APPS = 10;

/** Como o ecrã visível mudou na última acção, para a animação. */
export type Motion = 'push' | 'back' | 'replace' | 'open' | 'resume' | 'switch' | 'home' | 'none';

export type NavState = {
  /** Pilha do ecrã inicial; começa sempre no início. */
  launcher: Route[];
  /** Pilha de cada app do NOTHING aberta (nunca vazia). */
  apps: Record<string, Route[]>;
  /** Apps nos Recentes, da mais recente para a mais antiga. */
  order: string[];
  /** App em primeiro plano, ou null no ecrã inicial. */
  active: string | null;
  /** Para onde volta cada app quando se carrega em voltar na raiz (outra app ou EXTERNAL). */
  caller: Record<string, string>;
  motion: Motion;
  /** Contador das chaves dos ecrãs e das mudanças (cada acção que muda o ecrã visível soma 1 em tick). */
  seq: number;
  tick: number;
};

export type NavAction =
  | { type: 'go'; moduleId: string | null; screen?: string; params?: Record<string, unknown>; external?: boolean }
  | { type: 'replace'; moduleId: string | null; screen?: string; params?: Record<string, unknown> }
  | { type: 'setParams'; ctx?: string; key?: number; patch: Record<string, unknown> }
  | { type: 'back'; ctx?: string }
  | { type: 'home' }
  | { type: 'switch'; moduleId: string }
  | { type: 'close'; moduleId: string }
  | { type: 'closeAll' }
  | { type: 'restore'; apps: Record<string, Route[]>; order: string[] };

export const HOME_ROUTE: Route = { moduleId: null, screen: 'home', params: {}, key: 0 };

export function initialNavState(): NavState {
  return { launcher: [HOME_ROUTE], apps: {}, order: [], active: null, caller: {}, motion: 'none', seq: 1, tick: 0 };
}

const norm = (moduleId: string | null, screen?: string) => (moduleId === null && (!screen || screen === 'index') ? 'home' : screen || 'index');

/** Comparação rasa de parâmetros (valores simples), para não empilhar duas vezes o mesmo ecrã. */
export function sameParams(a: Record<string, unknown>, b: Record<string, unknown>) {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}
const sameRoute = (r: Route | undefined, moduleId: string | null, screen: string, params: Record<string, unknown>) =>
  !!r && r.moduleId === moduleId && r.screen === screen && sameParams(r.params, params);

/** Chave do contexto activo: a app em primeiro plano ou o ecrã inicial. */
export const activeKey = (s: NavState) => s.active ?? HOME_KEY;
/** Pilha de um contexto. */
export const stackOf = (s: NavState, ctx: string): Route[] => (ctx === HOME_KEY ? s.launcher : s.apps[ctx] ?? []);
/** Ecrã visível. */
export const topRoute = (s: NavState): Route => {
  const st = stackOf(s, activeKey(s));
  return st[st.length - 1] ?? HOME_ROUTE;
};
/** Profundidade como antes: o início conta 1; o ecrã principal de uma app conta 2. */
export const depthOf = (s: NavState, ctx = activeKey(s)) => (ctx === HOME_KEY ? s.launcher.length : stackOf(s, ctx).length + 1);

/** O que o botão de voltar faz agora, sem o fazer. */
export type BackOutcome = 'pop' | 'caller' | 'external' | 'home' | 'none';
export function backOutcome(s: NavState): BackOutcome {
  if (s.active) {
    const st = s.apps[s.active] ?? [];
    if (st.length > 1) return 'pop';
    const c = s.caller[s.active];
    if (c === EXTERNAL) return 'external';
    if (c && s.apps[c]) return 'caller';
    return 'home';
  }
  return s.launcher.length > 1 ? 'pop' : 'none';
}

/** Apps montadas ao mesmo tempo: a activa e as mais recentes até max, sem as que não devem ficar vivas em segundo plano. */
export function aliveApps(s: NavState, max: number, noKeep: readonly string[] = []): string[] {
  const out: string[] = [];
  for (const id of s.order) {
    if (!s.apps[id]) continue;
    if (id !== s.active && noKeep.includes(id)) continue;
    if (out.length >= max && id !== s.active) continue;
    out.push(id);
  }
  if (s.active && !out.includes(s.active) && s.apps[s.active]) out.push(s.active);
  return out;
}

function withoutApp(s: NavState, id: string): NavState {
  const apps = { ...s.apps };
  delete apps[id];
  const caller: Record<string, string> = {};
  for (const [k, v] of Object.entries(s.caller)) if (k !== id && v !== id) caller[k] = v;
  return { ...s, apps, caller, order: s.order.filter((x) => x !== id), active: s.active === id ? null : s.active };
}

/** Põe a app à frente dos Recentes e tira as que passam do limite. */
function bump(s: NavState, id: string): NavState {
  let next: NavState = { ...s, order: [id, ...s.order.filter((x) => x !== id)] };
  while (next.order.length > MAX_APPS) {
    const last = next.order[next.order.length - 1];
    if (last === next.active) break;
    next = withoutApp(next, last);
  }
  return next;
}

function setStack(s: NavState, ctx: string, stack: Route[]): NavState {
  if (ctx === HOME_KEY) return { ...s, launcher: stack.length ? stack : [HOME_ROUTE] };
  return { ...s, apps: { ...s.apps, [ctx]: stack } };
}

const changed = (s: NavState, motion: Motion): NavState => ({ ...s, motion, tick: s.tick + 1 });

export function navReducer(s: NavState, a: NavAction): NavState {
  switch (a.type) {
    case 'go': {
      const params = a.params ?? {};
      const screen = norm(a.moduleId, a.screen);
      // Início: volta à página inicial; as apps ficam nos Recentes.
      if (a.moduleId === null && screen === 'home') return navReducer(s, { type: 'home' });
      const ctx = activeKey(s);
      // Ecrãs do ecrã inicial (pesquisa, definições) ou da mesma app: empilham no contexto actual, como no Android.
      if (a.moduleId === null || a.moduleId === s.active) {
        const st = stackOf(s, ctx);
        if (sameRoute(st[st.length - 1], a.moduleId, screen, params)) return s;
        const r: Route = { moduleId: a.moduleId, screen, params, key: s.seq };
        return changed({ ...setStack(s, ctx, [...st, r]), seq: s.seq + 1 }, 'push');
      }
      // Outra app: abre-a ou retoma-a com a pilha que tinha.
      const id = a.moduleId;
      const from = s.active;
      const existing = s.apps[id];
      let seq = s.seq;
      let stack: Route[];
      let motion: Motion;
      if (existing && existing.length) {
        const top = existing[existing.length - 1];
        const plain = screen === 'index' && Object.keys(params).length === 0;
        if (plain || sameRoute(top, id, screen, params)) stack = existing;
        else stack = [...existing, { moduleId: id, screen, params, key: seq++ }];
        motion = from ? 'switch' : 'resume';
      } else {
        stack = [{ moduleId: id, screen, params, key: seq++ }];
        motion = from ? 'switch' : 'open';
      }
      const caller = { ...s.caller };
      if (a.external) caller[id] = EXTERNAL;
      else if (from) caller[id] = from;
      else delete caller[id];
      let next: NavState = { ...s, apps: { ...s.apps, [id]: stack }, caller, active: id, seq };
      next = bump(next, id);
      return changed(next, motion);
    }
    case 'replace': {
      const ctx = activeKey(s);
      const st = stackOf(s, ctx);
      const screen = norm(a.moduleId, a.screen);
      const r: Route = { moduleId: a.moduleId, screen, params: a.params ?? {}, key: s.seq };
      // O início nunca é substituído: no ecrã inicial sem nada por cima, empilha.
      const base = ctx === HOME_KEY && st.length <= 1 ? st : st.slice(0, -1);
      return changed({ ...setStack(s, ctx, [...base, r]), seq: s.seq + 1 }, 'replace');
    }
    case 'setParams': {
      const ctx = a.ctx ?? activeKey(s);
      const st = stackOf(s, ctx);
      if (!st.length) return s;
      let i = st.length - 1;
      if (a.key !== undefined) {
        i = st.findIndex((r) => r.key === a.key);
        if (i < 0) return s;
      }
      const r = st[i];
      if (Object.keys(a.patch).every((k) => r.params[k] === a.patch[k])) return s;
      const nextStack = st.slice();
      nextStack[i] = { ...r, params: { ...r.params, ...a.patch } };
      return setStack(s, ctx, nextStack);
    }
    case 'back': {
      // Um ecrã escondido (app em segundo plano) não mexe na navegação.
      if (a.ctx !== undefined && a.ctx !== activeKey(s)) return s;
      const out = backOutcome(s);
      if (out === 'none') return s;
      if (out === 'pop') {
        const ctx = activeKey(s);
        return changed(setStack(s, ctx, stackOf(s, ctx).slice(0, -1)), 'back');
      }
      const id = s.active as string;
      const caller = { ...s.caller };
      const to = caller[id];
      delete caller[id];
      if (out === 'caller') return changed(bump({ ...s, caller, active: to }, to), 'back');
      // Raiz da app: volta ao ecrã inicial e a app fica nos Recentes, como no Android 12 ou superior.
      return changed({ ...s, caller, active: null }, out === 'external' ? 'none' : 'back');
    }
    case 'home': {
      if (s.active === null && s.launcher.length === 1) return s;
      return changed({ ...s, active: null, launcher: [HOME_ROUTE], caller: {} }, s.active === null ? 'back' : 'home');
    }
    case 'switch': {
      if (!s.apps[a.moduleId]) return s;
      if (s.active === a.moduleId) return s;
      const caller = { ...s.caller };
      delete caller[a.moduleId];
      return changed(bump({ ...s, caller, active: a.moduleId }, a.moduleId), 'switch');
    }
    case 'close': {
      if (!s.apps[a.moduleId]) return s;
      const wasActive = s.active === a.moduleId;
      const next = withoutApp(s, a.moduleId);
      return wasActive ? changed(next, 'home') : { ...next, tick: next.tick + 1 };
    }
    case 'closeAll': {
      if (!s.order.length && !Object.keys(s.apps).length) return s;
      return changed({ ...s, apps: {}, order: [], caller: {}, active: null }, s.active ? 'home' : 'none');
    }
    case 'restore': {
      // Só repõe apps que ainda não estão abertas; as chaves dos ecrãs recomeçam a partir do contador actual.
      let seq = s.seq;
      const apps = { ...s.apps };
      const order = [...s.order];
      for (const id of a.order) {
        const st = a.apps[id];
        if (apps[id] || !Array.isArray(st) || !st.length) continue;
        apps[id] = st.map((r) => ({ moduleId: r.moduleId ?? null, screen: String(r.screen || 'index'), params: r.params && typeof r.params === 'object' ? r.params : {}, key: seq++ }));
        order.push(id);
      }
      return { ...s, apps, order: order.slice(0, MAX_APPS), seq };
    }
    default:
      return s;
  }
}

/** Versão guardável das pilhas (para retomar depois de o Android fechar o NOTHING): parâmetros grandes ficam de fora. */
export function serializeTasks(s: NavState, maxParams = 8000): { apps: Record<string, Route[]>; order: string[] } {
  const apps: Record<string, Route[]> = {};
  for (const id of s.order) {
    const st = s.apps[id];
    if (!st) continue;
    apps[id] = st.slice(-6).map((r) => {
      let params: Record<string, unknown> = {};
      try { const j = JSON.stringify(r.params ?? {}); if (j.length <= maxParams) params = JSON.parse(j); } catch {}
      return { moduleId: r.moduleId, screen: r.screen, params };
    });
  }
  return { apps, order: s.order.filter((id) => !!apps[id]) };
}
