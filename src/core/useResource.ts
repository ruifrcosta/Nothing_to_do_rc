import { useCallback, useEffect, useRef, useState } from 'react';
import { getCached } from './http';

export type Source = 'live' | 'cache' | 'offline';
export type ResourceState<T> = {
  status: 'loading' | 'ready' | 'error';
  data: T | null;
  source: Source | null;
  error: string | null;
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
 */
export function useResource<T>({ load, cacheUrl, offline, deps = [], enabled = true }: Config<T>): ResourceState<T> {
  const [state, setState] = useState<Omit<ResourceState<T>, 'reload'>>({ status: 'loading', data: null, source: null, error: null });
  const run = useRef(0);

  const go = useCallback(async () => {
    const id = ++run.current;
    setState((s) => ({ ...s, status: 'loading', error: null }));
    try {
      const data = await load();
      if (id === run.current) setState({ status: 'ready', data, source: 'live', error: null });
    } catch (e: any) {
      const message = e?.message ?? 'Falha ao carregar.';
      const cached = cacheUrl ? await getCached<T>(cacheUrl) : null;
      if (id !== run.current) return;
      if (cached) return setState({ status: 'ready', data: cached, source: 'cache', error: message });
      if (offline !== undefined) {
        const data = typeof offline === 'function' ? (offline as () => T)() : offline;
        return setState({ status: 'ready', data, source: 'offline', error: message });
      }
      setState({ status: 'error', data: null, source: null, error: message });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (enabled) go();
  }, [go, enabled]);

  return { ...state, reload: go };
}
