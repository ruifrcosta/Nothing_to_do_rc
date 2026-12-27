import { HttpError } from '@nothing/core/http';
import { load, save } from '@nothing/core/storage';

/*
 * Peças de rede partilhadas pelos clientes de metadados (anime, MusicBrainz, Google Books, CoinGecko):
 * espaçamento mínimo entre pedidos a cada serviço e cache com data, em memória e no telefone.
 * A chave de disco segue o formato de src/core/http.ts ("http:GET:<chave>"), para que o
 * useResource possa mostrar a última resposta guardada quando a fonte falha (cacheUrl = chave).
 */

/** Fila que garante pelo menos minGapMs entre o início de dois pedidos ao mesmo serviço. */
export function spacer(minGapMs: number) {
  let next = 0;
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    const now = Date.now();
    const start = Math.max(now, next);
    next = start + minGapMs;
    if (start > now) await new Promise((r) => setTimeout(r, start - now));
    return fn();
  };
}

/** Pausa pedida por um serviço depois de um 429: enquanto durar, não se lhe pede nada. */
export function cooldown(label: string) {
  let until = 0;
  return {
    check() {
      if (Date.now() < until) {
        const s = Math.ceil((until - Date.now()) / 1000);
        throw new HttpError(`O ${label} pediu uma pausa nos pedidos. Tente de novo daqui a ${s} segundos.`, 429);
      }
    },
    hit(e: unknown, ms = 60000) {
      if (e instanceof HttpError && e.status === 429) until = Date.now() + ms;
    },
  };
}

type Entry = { at: number; data: unknown };
const mem = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

/**
 * Devolve dados frescos da cache (memória ou disco, se tiverem menos de ttlMs) ou chama fn.
 * Pedidos iguais ao mesmo tempo partilham a mesma resposta.
 */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const diskKey = `http:GET:${key}`;
  const hit = mem.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  if (!hit) {
    const stored = await load<Entry | null>(diskKey, null);
    if (stored && Date.now() - stored.at < ttlMs) { mem.set(key, stored); return stored.data as T; }
  }
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const p = (async () => {
    try {
      const data = await fn();
      const e = { at: Date.now(), data };
      mem.set(key, e);
      save(diskKey, e);
      return data;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

/** Hora da última resposta guardada para esta chave, ou null. */
export async function cachedAt(key: string): Promise<number | null> {
  const m = mem.get(key);
  if (m) return m.at;
  const stored = await load<Entry | null>(`http:GET:${key}`, null);
  return stored?.at ?? null;
}

/** Texto sem etiquetas HTML nem entidades comuns. */
export const plain = (h?: string | null) => (h ?? '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

const pad = (n: number) => String(n).padStart(2, '0');
/** "14:05", na hora do telefone. */
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const WEEKDAY = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTH = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const weekday = (d: Date) => WEEKDAY[d.getDay()];
/** "26 de dezembro de 2026" ou "dezembro de 2026" ou "2026", conforme o que se sabe. */
export function dateLabel(y?: number | null, m?: number | null, d?: number | null) {
  if (!y) return '';
  if (!m) return String(y);
  return d ? `${d} de ${MONTH[m - 1]} de ${y}` : `${MONTH[m - 1]} de ${y}`;
}
/** Converte "2026-12-26", "2026-12" ou "2026" em texto. */
export function isoLabel(s?: string | null) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map((x) => parseInt(x, 10));
  return dateLabel(y || null, m || null, d || null);
}
/** "há 3 min", para a hora da última actualização. */
export function ago(at: number) {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 60) return 'agora mesmo';
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} dias`;
}
