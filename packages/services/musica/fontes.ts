/*
 * Pedidos às fontes abertas, com paginação real (sem limites artificiais de 20 itens).
 * Recebe o `Fetcher` de quem chama: a app usa packages/core/http.ts (tempo limite, novas tentativas, cache),
 * a função catalogo usa fetch com cache em Postgres. Sem importações de React nem de módulos nativos.
 */
import { AUDIUS_SEEDS, HostPool, withHost } from './hosts';
import {
  audiusArtists, audiusPlaylists, audiusTracks, ccmixterTracks, iaAlbums, iaTracks, jamendoAlbums, jamendoArtists, jamendoTracks,
  librivoxAlbum, librivoxTracks, podcastEpisodes, type IaMetadata, type LvBook,
} from './normalizar';
import type { CatAlbum, CatArtist, CatPlaylist, CatTrack, Page } from './esquema';

export type FetchOpts = { ttlMs?: number; timeoutMs?: number };
export type Fetcher = {
  json: <T = any>(url: string, o?: FetchOpts) => Promise<T>;
  text: (url: string, o?: FetchOpts) => Promise<string>;
};

/** Tamanho de página por omissão e máximo que cada fonte aceita. */
export const PAGE = 30;
const MAX: Record<string, number> = { audius: 100, jamendo: 200, ia: 100, ccmixter: 100, librivox: 100 };
export const APP_NAME = 'NOTHING';

export const qs = (p: Record<string, string | number | boolean | undefined | null>) =>
  Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');

const clampLimit = (src: string, n?: number) => Math.max(1, Math.min(MAX[src] ?? 100, Math.round(n ?? PAGE)));
const len = (d: unknown) => (Array.isArray(d) ? d.length : 0);
/**
 * Página com cursor numérico. `raw` é quantos itens a fonte devolveu antes de filtrar (faixas pagas, apagadas):
 * o cursor avança por eles, para não repetir nem saltar resultados.
 */
export function page<T>(items: T[], offset: number, limit: number, total?: number, raw = items.length): Page<T> {
  const nextAt = offset + raw;
  const more = total != null ? nextAt < total && raw > 0 : raw >= limit;
  return { items, ...(more ? { next: String(nextAt) } : {}), ...(total != null ? { total } : {}) };
}

/** Termo seguro para a pesquisa do Internet Archive (Lucene). */
export const iaTerm = (raw: string) => raw.replace(/[()":\[\]{}^~*?\\/!+&|-]/g, ' ').replace(/\s+/g, ' ').trim();

export type FontesConfig = {
  fetcher: Fetcher;
  /** Chave pública (client_id) do Jamendo; sem ela o Jamendo fica de fora. */
  jamendoClientId?: string;
  audius?: HostPool;
};

export function makeFontes(cfg: FontesConfig) {
  const { fetcher } = cfg;
  const pool = cfg.audius ?? new HostPool(AUDIUS_SEEDS);
  const jamKey = (cfg.jamendoClientId ?? '').trim();

  // ---- Audius

  const discoverAudius = async () => {
    const r = await fetcher.json<{ data?: unknown }>('https://api.audius.co', { ttlMs: 0, timeoutMs: 10000 });
    return Array.isArray(r?.data) ? r.data : [];
  };
  const audius = <T>(path: string, params: Record<string, string | number | boolean | undefined>, map: (data: unknown, base: string) => T, ttlMs = 15 * 60000) =>
    withHost(pool, async (base) => {
      const r = await fetcher.json<{ data?: unknown }>(`${base}/v1${path}?${qs({ ...params, app_name: APP_NAME })}`, { ttlMs, timeoutMs: 12000 });
      if (!r || !('data' in r)) throw new Error('Resposta inválida do Audius.');
      return map(r.data, base);
    }, { discover: discoverAudius });

  const audiusTracksPage = (path: string, params: Record<string, string | number | boolean | undefined>, offset = 0, limit = PAGE) => {
    const n = clampLimit('audius', limit);
    return audius(path, { ...params, offset, limit: n }, (d, base) => page(audiusTracks(d, base, APP_NAME), offset, n, undefined, len(d)));
  };

  const au = {
    pool,
    search: (q: string, offset = 0, limit = PAGE, f: { genre?: string; mood?: string; downloadable?: boolean } = {}) =>
      audiusTracksPage('/tracks/search', { query: q, genre: f.genre, mood: f.mood, only_downloadable: f.downloadable ? 'true' : undefined }, offset, limit),
    trending: (genre = '', time: 'week' | 'month' | 'year' | 'allTime' = 'week', offset = 0, limit = PAGE) =>
      audiusTracksPage('/tracks/trending', { genre: genre || undefined, time }, offset, limit),
    artistTracks: (id: string, offset = 0, limit = PAGE) => audiusTracksPage(`/users/${encodeURIComponent(id)}/tracks`, { sort: 'plays' }, offset, limit),
    artist: (id: string) => audius(`/users/${encodeURIComponent(id)}`, {}, (d) => audiusArtists(d ? [{ ...(d as object), track_count: (d as any)?.track_count ?? 1 }] : [])[0] ?? null),
    playlistTracks: (id: string) => audius(`/playlists/${encodeURIComponent(id)}/tracks`, {}, (d, base) => audiusTracks(d, base, APP_NAME)),
    track: (id: string) => audius(`/tracks/${encodeURIComponent(id)}`, {}, (d, base) => audiusTracks(d ? [d] : [], base, APP_NAME)[0] ?? null),
    searchArtists: (q: string, limit = 12) => audius('/users/search', { query: q, limit }, (d) => audiusArtists(d)),
    searchPlaylists: (q: string, limit = 12) => audius('/playlists/search', { query: q, limit }, (d) => audiusPlaylists(d)),
    trendingPlaylists: (limit = 24) => audius('/playlists/trending', { time: 'week', limit }, (d) => audiusPlaylists(d)),
  };

  // ---- Jamendo

  const JAM = 'https://api.jamendo.com/v3.0';
  const jamOk = () => !!jamKey;
  async function jam<T>(path: string, params: Record<string, string | number | undefined>, ttlMs = 30 * 60000): Promise<{ results: T[]; total?: number }> {
    if (!jamKey) return { results: [] };
    const r = await fetcher.json<{ headers?: { status?: string; results_fullcount?: number }; results?: T[] }>(`${JAM}${path}?${qs({ client_id: jamKey, format: 'json', ...params })}`, { ttlMs, timeoutMs: 15000 });
    if (r?.headers?.status && r.headers.status !== 'success') throw new Error('O Jamendo recusou o pedido.');
    return { results: Array.isArray(r?.results) ? r.results : [], total: r?.headers?.results_fullcount };
  }
  const jamTracksPage = async (params: Record<string, string | number | undefined>, offset = 0, limit = PAGE) => {
    const n = clampLimit('jamendo', limit);
    const r = await jam('/tracks/', { audioformat: 'mp32', include: 'musicinfo licenses', fullcount: 'true', ...params, offset, limit: n });
    return page(jamendoTracks(r.results), offset, n, r.total, r.results.length);
  };
  const jm = {
    enabled: jamOk,
    search: (q: string, offset = 0, limit = PAGE) => jamTracksPage({ search: q, order: 'relevance' }, offset, limit),
    tags: (tags: string, offset = 0, limit = PAGE, order = 'popularity_month') => jamTracksPage({ fuzzytags: tags, order }, offset, limit),
    popular: (offset = 0, limit = PAGE) => jamTracksPage({ order: 'popularity_week' }, offset, limit),
    albumTracks: (albumId: string) => jamTracksPage({ album_id: albumId, order: 'track_position' }, 0, 100),
    artistTracks: (artistId: string, offset = 0, limit = PAGE) => jamTracksPage({ artist_id: artistId, order: 'popularity_total' }, offset, limit),
    track: async (id: string) => (await jamTracksPage({ id }, 0, 1)).items[0] ?? null,
    albums: async (q: string, limit = 12) => jamendoAlbums((await jam('/albums/', { namesearch: q, limit, order: 'popularity_total' })).results),
    album: async (id: string) => jamendoAlbums((await jam('/albums/', { id, limit: 1 })).results)[0] ?? null,
    artists: async (q: string, limit = 12) => jamendoArtists((await jam('/artists/', { namesearch: q, limit, order: 'popularity_total' })).results),
    artist: async (id: string) => jamendoArtists((await jam('/artists/', { id, limit: 1 })).results)[0] ?? null,
    artistAlbums: async (artistId: string) => jamendoAlbums((await jam('/albums/', { artist_id: artistId, limit: 50, order: 'releasedate_desc' })).results),
  };

  // ---- Internet Archive

  const IA_FREE = '(licenseurl:*creativecommons* OR licenseurl:*publicdomain* OR collection:(etree))';
  const iaSearchUrl = (q: string, pageNo: number, rows: number, sort = 'downloads desc') =>
    `https://archive.org/advancedsearch.php?${qs({ q, rows, page: pageNo, output: 'json', 'sort[]': sort })}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=licenseurl&fl[]=collection&fl[]=year&fl[]=date`;
  const ia = {
    /** Álbuns numa colecção (consulta Lucene) com filtro de licença livre, opcionalmente por termo ou assunto. */
    albums: async (base: string, o: { term?: string; subject?: string; offset?: number; limit?: number; sort?: string } = {}) => {
      const rows = clampLimit('ia', o.limit);
      const offset = Math.max(0, o.offset ?? 0);
      // O Internet Archive pagina por número de página: arredonda para a página que contém o deslocamento.
      const pageNo = Math.floor(offset / rows) + 1;
      const term = iaTerm(o.term ?? '');
      const subject = iaTerm(o.subject ?? '');
      const q = [`mediatype:(audio)`, `(${base})`, IA_FREE, term ? `(title:(${term}) OR creator:(${term}))` : '', subject ? `subject:(${subject})` : ''].filter(Boolean).join(' AND ');
      const r = await fetcher.json<{ response?: { docs?: unknown[]; numFound?: number } }>(iaSearchUrl(q, pageNo, rows, o.sort), { ttlMs: 6 * 3600000, timeoutMs: 20000 });
      const docs = r?.response?.docs;
      return page(iaAlbums(docs), (pageNo - 1) * rows, rows, r?.response?.numFound, len(docs) ? rows : 0);
    },
    tracks: async (id: string, kind: CatTrack['kind'] = 'track') => {
      const m = await fetcher.json<IaMetadata>(`https://archive.org/metadata/${encodeURIComponent(id)}`, { ttlMs: 24 * 3600000, timeoutMs: 20000 });
      return { tracks: iaTracks(m, kind), album: iaAlbums(m?.metadata ? [{ ...m.metadata, identifier: m.metadata.identifier ?? id }] : [])[0] ?? null };
    },
  };

  // ---- ccMixter

  const CC = 'https://ccmixter.org/api/query';
  const cc = {
    tracks: async (o: { tags?: string; search?: string; user?: string; sort?: 'rank' | 'date'; offset?: number; limit?: number } = {}) => {
      const n = clampLimit('ccmixter', o.limit);
      const offset = Math.max(0, o.offset ?? 0);
      const url = `${CC}?${qs({ f: 'json', limit: n, offset, sort: o.search ? undefined : o.sort ?? 'rank', tags: o.tags, search: o.search, search_type: o.search ? 'all' : undefined, u: o.user })}`;
      const r = await fetcher.json<unknown[]>(url, { ttlMs: 6 * 3600000, timeoutMs: 20000 });
      return page(ccmixterTracks(r), offset, n, undefined, len(r));
    },
    track: async (id: string) => {
      const r = await fetcher.json<unknown[]>(`${CC}?${qs({ f: 'json', ids: id })}`, { ttlMs: 24 * 3600000, timeoutMs: 20000 });
      return ccmixterTracks(r)[0] ?? null;
    },
  };

  // ---- LibriVox

  const LV = 'https://librivox.org/api/feed/audiobooks/';
  const lv = {
    books: async (o: { title?: string; author?: string; genre?: string; id?: string; offset?: number; limit?: number } = {}) => {
      const n = clampLimit('librivox', o.limit);
      const offset = Math.max(0, o.offset ?? 0);
      const url = `${LV}?${qs({ format: 'json', extended: 1, limit: n, offset, id: o.id, title: o.title ? `^${o.title}` : undefined, author: o.author, genre: o.genre })}`;
      let r: { books?: LvBook[] } | null = null;
      try { r = await fetcher.json(url, { ttlMs: 24 * 3600000, timeoutMs: 25000 }); } catch (e) {
        // A LibriVox responde 404 quando não há resultados.
        if (/404/.test(String((e as Error)?.message ?? ''))) return { ...page<CatAlbum>([], offset, n, 0), raw: [] as LvBook[] };
        throw e;
      }
      const raw = Array.isArray(r?.books) ? r!.books : [];
      return { ...page(raw.map(librivoxAlbum).filter((x): x is CatAlbum => !!x), offset, n, undefined, raw.length), raw };
    },
    book: async (id: string, kind: 'book' | 'story' = 'book') => {
      const r = await lv.books({ id, limit: 1 });
      const b = r.raw[0];
      return b ? { album: librivoxAlbum(b), tracks: librivoxTracks(b, kind) } : null;
    },
  };

  // ---- Podcasts: directório do iTunes Search; áudio do feed de cada podcast

  const pod = {
    search: async (term: string, limit = 30): Promise<CatAlbum[]> => {
      const r = await fetcher.json<{ results?: { collectionId?: number; collectionName?: string; artistName?: string; feedUrl?: string; artworkUrl600?: string }[] }>(
        `https://itunes.apple.com/search?${qs({ media: 'podcast', limit: Math.min(200, limit), term: term || 'Angola', country: 'PT' })}`, { ttlMs: 6 * 3600000, timeoutMs: 15000 });
      return (r?.results ?? []).filter((p) => p.feedUrl && p.collectionName).map((p) => ({
        id: `pod:${p.feedUrl}`, source: 'podcast' as const, title: String(p.collectionName), artist: String(p.artistName ?? ''), artwork: p.artworkUrl600?.replace(/^http:/, 'https:'),
      }));
    },
    episodes: async (feed: string, o: { show?: string; art?: string; offset?: number; limit?: number } = {}) => {
      const xml = await fetcher.text(feed, { ttlMs: 30 * 60000, timeoutMs: 20000 });
      const offset = Math.max(0, o.offset ?? 0);
      const limit = Math.max(1, Math.min(200, o.limit ?? 50));
      const r = podcastEpisodes(xml, feed, { show: o.show, art: o.art, offset, limit });
      return page(r.items, offset, limit, r.total, r.items.length);
    },
  };

  return { audius: au, jamendo: jm, ia, ccmixter: cc, librivox: lv, podcasts: pod };
}

export type Fontes = ReturnType<typeof makeFontes>;
export type { CatAlbum, CatArtist, CatPlaylist, CatTrack, Page };
