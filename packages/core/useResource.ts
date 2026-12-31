import { useCallback, useEffect, useRef, useState } from 'react';
import { load as lerGuardado, save as guardar } from './storage';

/**
 * Cópia do resultado já tratado (o que load() devolveu), guardada à parte da cache HTTP. A cache HTTP guarda a
 * resposta crua da fonte, com outra forma: mostrá-la no lugar dos dados tratados partia ecrãs (por exemplo, a
 * pesquisa da Música recebia um objecto onde esperava uma lista).
 */
const chaveCopia = (url: string) => `recurso:v1:${url}`;
async function lerCopia<T>(url: string): Promise<T | null> {
  const c = await lerGuardado<{ data: T } | null>(chaveCopia(url), null);
  return c && c.data != null ? c.data : null;
}

export type Source = 'live' | 'cache' | 'offline';
export type ResourceState<T> = {
  status: 'loading' | 'ready' | 'error';
  data: T | null;
  source: Source | null;
  error: string | null;
  /** Já mostra a última versão guardada e está a pedir a versão nova à fonte. */
  refreshing?: boolean;
  reload: () => void;
};

type Config<T> = {
  /** Carrega da fonte em directo. */
  load: () => Promise<T>;
  /** URL usada pelo load, para recuperar a última resposta guardada. */
  cacheUrl?: string;
  /** Conteúdo próprio da app quando não há fonte nem cache. */
  offline?: T | (() => T);
  deps?: unknown[];
  enabled?: boolean;
};

/**
 * Estado de carregamento uniforme para todos os módulos: tenta a fonte, depois a
 * última resposta guardada, depois o conteúdo offline. Indica sempre a origem.
 * Com cacheUrl, a última versão guardada aparece logo enquanto a fonte responde (uma fonte lenta ou em baixo
 * deixava o ecrã vazio a carregar até 40 s); a resposta nova substitui-a quando chega.
 */
export function useResource<T>({ load, cacheUrl, offline, deps = [], enabled = true }: Config<T>): ResourceState<T> {
  const [state, setState] = useState<Omit<ResourceState<T>, 'reload'>>({ status: 'loading', data: null, source: null, error: null });
  const run = useRef(0);

  // fresh: pedido novo (primeira vez ou outros deps), mostra o estado a carregar; senão é Repetir sobre dados já
  // mostrados, que ficam no ecrã enquanto a fonte responde.
  const go = useCallback(async (fresh = false) => {
    const id = ++run.current;
    let settled = false;
    setState((s) => (fresh || s.data == null ? { ...s, status: 'loading', error: null, refreshing: false } : { ...s, error: null, refreshing: true }));
    // A cópia guardada lê-se ao mesmo tempo que a fonte; só se mostra se a fonte ainda não respondeu.
    const early = cacheUrl ? lerCopia<T>(cacheUrl).catch(() => null) : Promise.resolve(null);
    if (cacheUrl) {
      early.then((cached) => {
        if (settled || id !== run.current || cached == null) return;
        setState((s) => (s.status !== 'loading' ? s : { status: 'ready', data: cached, source: 'cache', error: null, refreshing: true }));
      });
    }
    try {
      const data = await load();
      settled = true;
      if (cacheUrl && data != null) guardar(chaveCopia(cacheUrl), { data }).catch(() => {});
      if (id === run.current) setState({ status: 'ready', data, source: 'live', error: null, refreshing: false });
    } catch (e: any) {
      settled = true;
      const message = e?.message ?? 'Falha ao carregar.';
      const cached = await early;
      if (id !== run.current) return;
      if (cached != null) return setState({ status: 'ready', data: cached, source: 'cache', error: message, refreshing: false });
      if (offline !== undefined) {
        const data = typeof offline === 'function' ? (offline as () => T)() : offline;
        return setState({ status: 'ready', data, source: 'offline', error: message, refreshing: false });
      }
      setState({ status: 'error', data: null, source: null, error: message, refreshing: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (enabled) go(true);
  }, [go, enabled]);

  const reload = useCallback(() => { go(false); }, [go]);
  return { ...state, reload };
}
