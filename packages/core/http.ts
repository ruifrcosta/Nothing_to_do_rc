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

// ---------------------------------------------------------------- novas tentativas e limites das fontes

/** Espera máxima entre tentativas: acima disto o pedido falha logo e o servidor fica em pausa. */
export const MAX_WAIT_MS = 8000;
/** Pausa mínima de um servidor que respondeu 429 sem dizer quanto esperar. */
export const COOLDOWN_MS = 60_000;

/** Só o servidor de um endereço, em minúsculas ("api.exemplo.com"), ou null. */
export function hostFromUrl(url: string): string | null {
  const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i.exec(url.trim());
  return m ? m[1].toLowerCase() : null;
}

/** Cabeçalho Retry-After em ms: segundos ("120") ou data HTTP. null se ausente ou inválido. */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 1000);
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, t - now);
}

/** Espera antes da tentativa seguinte: o Retry-After do servidor, se veio, senão 600 ms a dobrar, com variação. */
export function backoffMs(attempt: number, retryAfterMs: number | null = null, rand: () => number = Math.random): number {
  if (retryAfterMs != null) return Math.min(MAX_WAIT_MS, Math.max(0, retryAfterMs));
  const base = 600 * 2 ** Math.max(0, attempt);
  return Math.min(MAX_WAIT_MS, Math.round(base + rand() * 250));
}

/** Servidores em pausa depois de um 429: até quando não se lhes pede nada. */
const cooldown = new Map<string, number>();
export function hostCoolingDown(host: string | null, now = Date.now()): boolean {
  if (!host) return false;
  const until = cooldown.get(host);
  if (!until) return false;
  if (until <= now) { cooldown.delete(host); return false; }
  return true;
}
function coolDown(host: string | null, ms: number) {
  if (!host) return;
  cooldown.set(host, Date.now() + Math.max(COOLDOWN_MS, ms));
  if (cooldown.size > 100) { const first = cooldown.keys().next().value; if (first) cooldown.delete(first); }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

const RATE_LIMITED = 'Limite de pedidos da fonte atingido. Tente daqui a pouco.';

/**
 * Um pedido com novas tentativas: rede, tempo limite, 5xx e 429. Espera cada vez mais entre tentativas e
 * respeita o Retry-After. Um 429 com espera longa põe o servidor em pausa e falha logo, sem insistir.
 * Um tempo limite só é repetido uma vez, para não deixar a pessoa à espera minutos.
 */
async function withRetries(url: string, o: Options, retries: number): Promise<Response> {
  const host = hostFromUrl(url);
  if (hostCoolingDown(host)) throw new HttpError(RATE_LIMITED, 429, 'http');
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res: Response;
    try {
      res = await once(url, o);
    } catch (e) {
      lastError = e;
      if (e instanceof HttpError && e.kind === 'timeout' && attempt >= 1) break;
      if (attempt < retries) await sleep(backoffMs(attempt));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const wait = parseRetryAfter(res.headers?.get?.('retry-after'));
      lastError = new HttpError(res.status === 429 ? RATE_LIMITED : 'A fonte está com problemas.', res.status);
      if (res.status === 429 && (wait == null ? attempt >= retries : wait > MAX_WAIT_MS)) { coolDown(host, wait ?? 0); break; }
      if (attempt < retries) await sleep(backoffMs(attempt, wait));
      continue;
    }
    return res;
  }
  throw lastError instanceof Error ? lastError : new HttpError('Erro desconhecido.');
}

/** Pedidos GET iguais em curso partilham a mesma resposta (vários widgets a pedir o mesmo tempo). */
const inflight = new Map<string, Promise<unknown>>();

/** Pedido JSON com tempo limite, novas tentativas com espera crescente (rede, 5xx, 429 com Retry-After) e cache. */
export async function getJson<T>(url: string, o: Options = {}): Promise<T> {
  const ttl = o.ttlMs ?? 5 * 60 * 1000;
  const key = `http:${o.method ?? 'GET'}:${url}`;
  const hit = memory.get(key);
  if (ttl > 0 && hit && Date.now() - hit.at < ttl) return hit.data as T;
  const shared = (o.method ?? 'GET') === 'GET' && !o.body;
  if (shared) { const p = inflight.get(key); if (p) return p as Promise<T>; }

  const run = (async () => {
    const cooling = hostCoolingDown(hostFromUrl(url));
    try {
      const res = await withRetries(url, o, o.retries ?? 2);
      if (!res.ok) throw new HttpError(`A fonte respondeu com erro ${res.status}.`, res.status);
      let data: T;
      try {
        data = (await res.json()) as T;
      } catch {
        throw new HttpError('Resposta inválida da fonte.', res.status, 'parse');
      }
      if (ttl > 0) {
        memory.set(key, { at: Date.now(), data });
        if (memory.size > 300) { const first = memory.keys().next().value; if (first) memory.delete(first); }
        save(key, { at: Date.now(), data });
      }
      return data;
    } catch (e) {
      // Um servidor já em pausa não conta outra vez no diagnóstico.
      if (!cooling) reportFailure(url, e);
      throw e;
    }
  })();
  if (shared) { inflight.set(key, run); run.finally(() => inflight.delete(key)).catch(() => {}); }
  return run;
}

/** Última resposta guardada em disco, para mostrar algo quando a fonte falha. */
export async function getCached<T>(url: string): Promise<T | null> {
  const stored = await load<{ at: number; data: T } | null>(`http:GET:${url}`, null);
  return stored?.data ?? null;
}

export async function getText(url: string, timeoutMs = 15000): Promise<string> {
  const cooling = hostCoolingDown(hostFromUrl(url));
  try {
    const res = await withRetries(url, { timeoutMs, headers: { Accept: 'text/plain' } }, 1);
    if (!res.ok) throw new HttpError(`A fonte respondeu com erro ${res.status}.`, res.status);
    return await res.text();
  } catch (e) {
    if (!cooling) reportFailure(url, e);
    throw e;
  }
}

export const qs = (params: Record<string, string | number | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');

// ---------------------------------------------------------------- várias fontes para o mesmo pedido

/**
 * Ordem a tentar entre endereços equivalentes (servidor principal e réplicas): primeiro o último que respondeu,
 * depois os outros pela ordem dada; os servidores em pausa por 429 vão para o fim. Função pura, testada.
 */
export function mirrorOrder(urls: string[], preferredHost: string | null, cooling: (host: string | null) => boolean = hostCoolingDown): string[] {
  const unique = urls.filter((u, i) => u && urls.indexOf(u) === i);
  const first = preferredHost ? unique.filter((u) => hostFromUrl(u) === preferredHost) : [];
  const rest = unique.filter((u) => !first.includes(u));
  const ordered = [...first, ...rest];
  return [...ordered.filter((u) => !cooling(hostFromUrl(u))), ...ordered.filter((u) => cooling(hostFromUrl(u)))];
}

/** Último servidor que respondeu, por grupo de réplicas. */
const goodHost = new Map<string, string>();

/**
 * Pedido JSON a várias fontes equivalentes: tenta cada endereço com uma só nova tentativa e passa ao seguinte
 * quando um falha, lembrando o que respondeu para começar por ele da próxima vez. Com cacheKey, a resposta fica
 * também guardada nesse nome, para o useResource a mostrar quando todas as fontes falharem (cacheUrl igual).
 */
export async function getJsonFrom<T>(group: string, urls: string[], o: Options & { cacheKey?: string } = {}): Promise<T> {
  const order = mirrorOrder(urls, goodHost.get(group) ?? null);
  let lastError: unknown = new HttpError('Sem fontes para este pedido.', undefined, 'network');
  for (const url of order) {
    try {
      const data = await getJson<T>(url, { retries: 1, timeoutMs: 12000, ...o });
      const host = hostFromUrl(url);
      if (host) goodHost.set(group, host);
      if (o.cacheKey && (o.ttlMs ?? 1) > 0) save(`http:GET:${o.cacheKey}`, { at: Date.now(), data });
      return data;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}
