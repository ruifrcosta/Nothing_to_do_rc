import { Platform } from 'react-native';
import { APP_AGENT } from './env';
import { load, save } from './storage';
import { isPreview } from './preview';

export class HttpError extends Error {
  constructor(message: string, public status?: number, public kind: 'timeout' | 'network' | 'http' | 'parse' = 'http') {
    super(message);
  }
}

type Options = {
  timeoutMs?: number;
  /** Tempo de vida da cache em ms. 0 desliga a cache. */
  ttlMs?: number;
  headers?: Record<string, string>;
  method?: 'GET' | 'POST';
  body?: unknown;
  retries?: number;
};

const memory = new Map<string, { at: number; data: unknown }>();

/** Avisos de pedidos falhados para o diagnóstico (telemetry.ts guarda só o servidor e o estado). */
type HttpFailure = { url: string; status?: number; kind: HttpError['kind'] };
const failureListeners = new Set<(f: HttpFailure) => void>();
export function onHttpFailure(fn: (f: HttpFailure) => void) {
  failureListeners.add(fn);
  return () => { failureListeners.delete(fn); };
}
function reportFailure(url: string, e: unknown) {
  if (!failureListeners.size) return;
  const f: HttpFailure = e instanceof HttpError ? { url, status: e.status, kind: e.kind } : { url, kind: 'network' };
  failureListeners.forEach((fn) => { try { fn(f); } catch {} });
}

function withAgent(headers: Record<string, string> = {}) {
  // Os navegadores não deixam definir User-Agent; no nativo identificamos a app,
  // como pedem Radio Browser, Nominatim e Wikipedia.
  if (Platform.OS === 'web') return headers;
  return { 'User-Agent': APP_AGENT, 'Api-User-Agent': APP_AGENT, ...headers };
}

async function once(url: string, o: Options): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20000);
  try {
    return await fetch(url, {
      method: o.method ?? 'GET',
      headers: withAgent({ Accept: 'application/json', ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...o.headers }),
      body: o.body ? JSON.stringify(o.body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new HttpError('A fonte demorou demasiado a responder.', undefined, 'timeout');
    throw new HttpError(isPreview() ? 'Esta pré-visualização bloqueia ligações a outros servidores. Na app instalada esta fonte funciona.' : 'Sem ligação à fonte. Verifique a internet.', undefined, 'network');
  } finally {
    clearTimeout(timer);
  }
}

/** Pedido JSON com tempo limite, uma nova tentativa em falhas de rede ou 5xx/429, e cache. */
export async function getJson<T>(url: string, o: Options = {}): Promise<T> {
  const ttl = o.ttlMs ?? 5 * 60 * 1000;
  const key = `http:${o.method ?? 'GET'}:${url}`;
  const hit = memory.get(key);
  if (ttl > 0 && hit && Date.now() - hit.at < ttl) return hit.data as T;

  let lastError: unknown;
  const retries = o.retries ?? 1;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await once(url, o);
      if (res.status === 429 || res.status >= 500) {
        lastError = new HttpError(res.status === 429 ? 'Limite de pedidos da fonte atingido.' : 'A fonte está com problemas.', res.status);
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new HttpError(`A fonte respondeu com erro ${res.status}.`, res.status);
      let data: T;
      try {
        data = (await res.json()) as T;
      } catch {
        throw new HttpError('Resposta inválida da fonte.', res.status, 'parse');
      }
      if (ttl > 0) {
        memory.set(key, { at: Date.now(), data });
        save(key, { at: Date.now(), data });
      }
      return data;
    } catch (e) {
      lastError = e;
      if (e instanceof HttpError && e.kind === 'http') break;
    }
  }
  reportFailure(url, lastError);
  throw lastError instanceof Error ? lastError : new HttpError('Erro desconhecido.');
}

/** Última resposta guardada em disco, para mostrar algo quando a fonte falha. */
export async function getCached<T>(url: string): Promise<T | null> {
  const stored = await load<{ at: number; data: T } | null>(`http:GET:${url}`, null);
  return stored?.data ?? null;
}

export async function getText(url: string, timeoutMs = 15000): Promise<string> {
  try {
    const res = await once(url, { timeoutMs, headers: { Accept: 'text/plain' } });
    if (!res.ok) throw new HttpError(`A fonte respondeu com erro ${res.status}.`, res.status);
    return await res.text();
  } catch (e) {
    reportFailure(url, e);
    throw e;
  }
}

export const qs = (params: Record<string, string | number | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
