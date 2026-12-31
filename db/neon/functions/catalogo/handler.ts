// Lógica da função catalogo, sem dependências da plataforma: recebe o pedido já lido e as dependências
// (catálogo, cache, limite de pedidos) e devolve { status, body, headers }. Testada em __tests__/catalogo-funcao.test.ts.
import type { Catalogo } from '../../../../packages/services/musica/agregador';
import { GENRES, IA_COLLECTIONS, MOODS } from '../../../../packages/services/musica/generos';

export type Req = { method: string; url: string; ip?: string };
export type Res = { status: number; body: unknown; headers: Record<string, string> };

export type Cache = {
  get: (key: string) => Promise<unknown | null>;
  put: (key: string, body: unknown, ttlSeconds: number) => Promise<void>;
};
/** Devolve true quando o pedido pode seguir. `bucket` é um resumo do endereço, nunca o endereço. */
export type Limiter = (bucket: string) => Promise<boolean>;

export type Deps = { catalogo: Catalogo; cache?: Cache | null; limiter?: Limiter | null; hash?: (s: string) => Promise<string> };

const BASE_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' };
const json = (status: number, body: unknown, extra: Record<string, string> = {}): Res => ({ status, body, headers: { ...BASE_HEADERS, 'cache-control': 'no-store', ...extra } });

/** Tempo de vida da cache por ponto, em segundos. */
export const TTL: Record<string, number> = { search: 1800, browse: 3600, charts: 3600, albums: 21600, books: 86400, artist: 21600, album: 21600, track: 86400, radio: 1800 };

const CURSOR = /^(\d{1,7}|[a-z]{1,4}:\d{1,7}(,[a-z]{1,4}:\d{1,7}){0,11})$/;
const ID = /^(au:[A-Za-z0-9]{1,20}|jam[-:]\d{1,12}|cc:[A-Za-z0-9_.-]{1,64}|lv:\d{1,9}(:\d{1,5})?|ia:[A-Za-z0-9._-]{1,120}(\/[^?#\s]{1,240})?|[A-Za-z0-9]{1,20})$/;
const TIMES = new Set(['week', 'month', 'year', 'allTime']);
const GENRE_IDS = new Set(GENRES.map((g) => g.id));
const MOOD_IDS = new Set(MOODS.map((m) => m.id));
const COLLECTIONS = new Set(IA_COLLECTIONS.map((c) => c.id));

class Bad extends Error {}
const text = (v: string | null, max: number) => {
  const s = (v ?? '').trim();
  if (s.length > max) throw new Bad('too_long');
  return s;
};
const pick = (v: string | null, allowed: Set<string>) => {
  if (!v) return null;
  if (!allowed.has(v)) throw new Bad('bad_value');
  return v;
};
const cursorOf = (v: string | null) => {
  if (!v) return null;
  if (!CURSOR.test(v)) throw new Bad('bad_cursor');
  return v;
};
const idOf = (v: string | null) => {
  const s = (v ?? '').trim();
  if (!s || !ID.test(s)) throw new Bad('bad_id');
  return s;
};

/** Chave estável da cache: ponto e parâmetros ordenados. */
export function cacheKey(name: string, params: Record<string, string | null | undefined>): string {
  const parts = Object.entries(params).filter(([, v]) => v != null && v !== '').sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`);
  return `v1:${name}?${parts.join('&')}`.slice(0, 600);
}

type Route = { params: Record<string, string | null>; run: (c: Catalogo) => Promise<unknown> };

function route(name: string, q: URLSearchParams): Route | null {
  switch (name) {
    case 'search': {
      const term = text(q.get('q'), 120);
      if (!term) throw new Bad('missing_q');
      const cursor = cursorOf(q.get('cursor'));
      return { params: { q: term.toLowerCase(), cursor }, run: (c) => c.search(term, cursor) };
    }
    case 'browse': {
      const genre = pick(q.get('genre'), GENRE_IDS);
      const mood = pick(q.get('mood'), MOOD_IDS);
      if (!genre && !mood) throw new Bad('missing_genre');
      const cursor = cursorOf(q.get('cursor'));
      return { params: { genre, mood, cursor }, run: (c) => c.browse({ genre, mood }, cursor) };
    }
    case 'charts': {
      const genre = pick(q.get('genre'), GENRE_IDS);
      const time = pick(q.get('time'), TIMES) as 'week' | 'month' | 'year' | 'allTime' | null;
      const cursor = cursorOf(q.get('cursor'));
      return { params: { genre, time, cursor }, run: (c) => c.charts({ genre, time: time ?? undefined }, cursor) };
    }
    case 'albums': {
      const collection = pick(q.get('collection'), COLLECTIONS);
      const genre = pick(q.get('genre'), GENRE_IDS);
      const term = text(q.get('term'), 120) || null;
      const cursor = cursorOf(q.get('cursor'));
      return { params: { collection, genre, term: term?.toLowerCase() ?? null, cursor }, run: (c) => c.albums({ collection, genre, term }, cursor) };
    }
    case 'books': {
      const title = text(q.get('title'), 120) || null;
      const author = text(q.get('author'), 120) || null;
      const genre = text(q.get('genre'), 60) || null;
      const cursor = cursorOf(q.get('cursor'));
      return { params: { title, author, genre, cursor }, run: (c) => c.books({ title, author, genre }, cursor) };
    }
    case 'artist': {
      const id = idOf(q.get('id'));
      const cursor = cursorOf(q.get('cursor'));
      return { params: { id, cursor }, run: (c) => c.artist(id, cursor) };
    }
    case 'album': {
      const id = idOf(q.get('id'));
      return { params: { id }, run: (c) => c.album(id) };
    }
    case 'track': {
      const id = idOf(q.get('id'));
      return { params: { id }, run: async (c) => (await c.track(id)) ?? null };
    }
    case 'radio': {
      const id = idOf(q.get('id'));
      const artist = text(q.get('artist'), 120);
      const title = text(q.get('title'), 200);
      const artistId = q.get('artistId') ? idOf(q.get('artistId')) : undefined;
      const genre = text(q.get('genre'), 60) || undefined;
      const cursor = cursorOf(q.get('cursor'));
      return { params: { id, artistId: artistId ?? null, genre: genre ?? null, cursor }, run: (c) => c.radio({ id, artist, title, artistId, genre }, cursor) };
    }
    default:
      return null;
  }
}

export async function handle(req: Req, deps: Deps): Promise<Res> {
  let url: URL;
  try { url = new URL(req.url); } catch { return json(400, { error: 'bad_request' }); }
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') return json(204, null, { 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-max-age': '86400' });
  if (req.method !== 'GET') return json(405, { error: 'method_not_allowed' });
  if (path === '/' || path === '/saude') return json(200, { ok: true, service: 'catalogo', cache: !!deps.cache });

  const m = /^\/v1\/([a-z]+)$/.exec(path);
  if (!m) return json(404, { error: 'not_found' });

  let r: Route | null;
  try { r = route(m[1], url.searchParams); } catch (e) { return json(400, { error: e instanceof Bad ? e.message : 'bad_request' }); }
  if (!r) return json(404, { error: 'not_found' });

  if (deps.limiter && req.ip) {
    const bucket = deps.hash ? await deps.hash(req.ip) : req.ip;
    let allowed = true;
    try { allowed = await deps.limiter(bucket); } catch { allowed = true; } // sem base, não se bloqueia ninguém
    if (!allowed) return json(429, { error: 'rate_limited' }, { 'retry-after': '60' });
  }

  const name = m[1];
  const key = cacheKey(name, r.params);
  const ttl = TTL[name] ?? 1800;
  const pub = { 'cache-control': `public, max-age=${Math.min(ttl, 600)}` };
  if (deps.cache) {
    try {
      const hit = await deps.cache.get(key);
      if (hit != null) return json(200, hit, { ...pub, 'x-catalogo-cache': 'hit' });
    } catch {}
  }
  try {
    const body = await r.run(deps.catalogo);
    if (body == null) return json(404, { error: 'not_found' });
    if (deps.cache) deps.cache.put(key, body, ttl).catch(() => {});
    return json(200, body, { ...pub, 'x-catalogo-cache': 'miss' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (/desconhecid/i.test(msg)) return json(400, { error: 'bad_value' });
    console.error('[catalogo] upstream failed', name);
    return json(502, { error: 'upstream_failed' });
  }
}
