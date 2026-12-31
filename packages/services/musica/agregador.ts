/*
 * Agregador do catálogo: junta as fontes abertas numa só pesquisa, numa só navegação por género e estado de espírito,
 * em tops e em páginas de artista e álbum. A mesma lógica corre na app (modo directo) e na função catalogo da Neon.
 *
 * Paginação entre fontes: o cursor guarda o deslocamento de cada fonte ("au:30,jam:30,cc:30"). Uma fonte que acaba
 * sai do cursor; uma fonte que falha numa página fica de fora dessa página, mas continua nas seguintes.
 */
import { GENRES, genreById, iaCollectionById, IA_COLLECTIONS, moodById, type Genre, type Mood } from './generos';
import { makeFontes, PAGE, type FontesConfig } from './fontes';
import type { AlbumPage, ArtistPage, CatAlbum, CatArtist, CatPlaylist, CatTrack, Page, SearchResult } from './esquema';

// ---- cursor

export type Cursor = Record<string, number>;

export function encodeCursor(c: Cursor): string | undefined {
  const parts = Object.entries(c).filter(([, v]) => Number.isFinite(v) && v >= 0).map(([k, v]) => `${k}:${Math.floor(v)}`);
  return parts.length ? parts.join(',') : undefined;
}

/** Lê o cursor; sem cursor, começa todas as fontes pedidas do zero. Ignora fontes desconhecidas e valores estranhos. */
export function decodeCursor(raw: string | undefined | null, sources: string[]): Cursor {
  if (!raw) return Object.fromEntries(sources.map((s) => [s, 0]));
  const out: Cursor = {};
  for (const part of String(raw).split(',').slice(0, 12)) {
    const [k, v] = part.split(':');
    const n = Number(v);
    if (sources.includes(k) && Number.isInteger(n) && n >= 0 && n < 1_000_000) out[k] = n;
  }
  return out;
}

const normKey = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Alterna as listas das várias fontes e tira repetidos (mesmo título e artista, ou mesmo id). */
export function interleave<T extends { id: string; title: string; artist: string }>(lists: T[][], seen = new Set<string>()): T[] {
  const out: T[] = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) {
    for (const l of lists) {
      const t = l[i];
      if (!t) continue;
      const key = `${normKey(t.title)}|${normKey(t.artist)}`;
      if (seen.has(key) || seen.has(t.id)) continue;
      seen.add(key); seen.add(t.id);
      out.push(t);
    }
  }
  return out;
}

type Job<T> = { src: string; run: (offset: number) => Promise<Page<T>> };

/** Corre uma página em todas as fontes que ainda têm resultados e devolve a mistura e o cursor seguinte. */
export async function multiPage<T extends { id: string; title: string; artist: string }>(jobs: Job<T>[], raw?: string | null): Promise<Page<T> & { failed: string[] }> {
  const cur = decodeCursor(raw, jobs.map((j) => j.src));
  const active = jobs.filter((j) => cur[j.src] !== undefined);
  const results = await Promise.allSettled(active.map((j) => j.run(cur[j.src])));
  const next: Cursor = {};
  const lists: T[][] = [];
  const failed: string[] = [];
  let total = 0;
  let totalKnown = true;
  results.forEach((r, i) => {
    const src = active[i].src;
    if (r.status === 'fulfilled') {
      lists.push(r.value.items);
      if (r.value.next != null) next[src] = Number(r.value.next);
      if (r.value.total != null) total += r.value.total; else totalKnown = false;
    } else {
      failed.push(src);
      totalKnown = false;
      // Falhou esta vez: tenta de novo na página seguinte, no mesmo sítio.
      next[src] = cur[src];
    }
  });
  if (failed.length === active.length && active.length) {
    const first = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
    throw first?.reason instanceof Error ? first.reason : new Error('Nenhuma fonte de música respondeu.');
  }
  const items = interleave(lists);
  // Sem nada novo e só fontes que falharam: acaba aqui para não ficar a pedir o mesmo sem fim.
  const onlyRetries = Object.keys(next).every((k) => failed.includes(k));
  const cursor = onlyRetries && !items.length ? undefined : encodeCursor(next);
  return { items, ...(cursor ? { next: cursor } : {}), ...(totalKnown && active.length ? { total } : {}), failed };
}

// ---- catálogo

export type CatalogoConfig = FontesConfig;

export function makeCatalogo(cfg: CatalogoConfig) {
  const f = makeFontes(cfg);
  const withJam = <T>(jobs: (Job<T> | false)[]) => jobs.filter((j): j is Job<T> => !!j);

  /** Faixas de um género: Audius (género oficial ou pesquisa), Jamendo e ccMixter. */
  const genreJobs = (g: Genre, limit: number): Job<CatTrack>[] => withJam<CatTrack>([
    { src: 'au', run: (o) => (g.audius.genre ? f.audius.trending(g.audius.genre, 'month', o, limit) : f.audius.search(g.audius.query ?? g.label, o, limit)) },
    f.jamendo.enabled() && { src: 'jam', run: (o) => f.jamendo.tags(g.jamendo, o, limit) },
    { src: 'cc', run: (o) => f.ccmixter.tracks({ tags: g.cc, offset: o, limit }) },
  ]);

  const moodJobs = (m: Mood, limit: number): Job<CatTrack>[] => withJam<CatTrack>([
    { src: 'au', run: (o) => f.audius.search(m.audius, o, limit, { mood: m.audius }) },
    f.jamendo.enabled() && { src: 'jam', run: (o) => f.jamendo.tags(m.jamendo, o, limit) },
    { src: 'cc', run: (o) => f.ccmixter.tracks({ tags: m.cc, offset: o, limit }) },
  ]);

  return {
    fontes: f,

    /** Pesquisa em todas as fontes. A primeira página traz também artistas, álbuns e listas. */
    async search(q: string, cursor?: string | null, limit = PAGE): Promise<SearchResult> {
      const term = q.trim().slice(0, 120);
      if (!term) return { tracks: { items: [] }, albums: [], artists: [], playlists: [] };
      const per = Math.max(5, Math.ceil(limit / 3));
      const tracksP = multiPage<CatTrack>(withJam<CatTrack>([
        { src: 'au', run: (o) => f.audius.search(term, o, per) },
        f.jamendo.enabled() && { src: 'jam', run: (o) => f.jamendo.search(term, o, per) },
        { src: 'cc', run: (o) => f.ccmixter.tracks({ search: term, offset: o, limit: per }) },
      ]), cursor);
      if (cursor) {
        const tracks = await tracksP;
        return { tracks: { items: tracks.items, next: tracks.next, total: tracks.total }, albums: [], artists: [], playlists: [] };
      }
      const settle = async <T>(p: Promise<T[]>): Promise<T[]> => p.catch(() => [] as T[]);
      const [tracks, auArtists, jamArtists, iaAlbumsR, jamAlbums, lvBooks, playlists] = await Promise.all([
        tracksP.catch(() => ({ items: [] as CatTrack[], failed: ['au', 'jam', 'cc'] } as Page<CatTrack> & { failed: string[] })),
        settle<CatArtist>(f.audius.searchArtists(term)),
        settle<CatArtist>(f.jamendo.enabled() ? f.jamendo.artists(term) : Promise.resolve([])),
        settle<CatAlbum>(f.ia.albums(IA_COLLECTIONS.map((c) => `(${c.query})`).join(' OR '), { term, limit: 12 }).then((p) => p.items)),
        settle<CatAlbum>(f.jamendo.enabled() ? f.jamendo.albums(term) : Promise.resolve([])),
        settle<CatAlbum>(f.librivox.books({ title: term, limit: 8 }).then((p) => p.items)),
        settle<CatPlaylist>(f.audius.searchPlaylists(term)),
      ]);
      return {
        tracks: { items: tracks.items, next: tracks.next, total: tracks.total },
        artists: [...auArtists, ...jamArtists],
        albums: [...iaAlbumsR, ...jamAlbums, ...lvBooks],
        playlists,
      };
    },

    /** Navegação por género ou estado de espírito, sem fim (o cursor continua enquanto houver resultados). */
    async browse(o: { genre?: string | null; mood?: string | null }, cursor?: string | null, limit = PAGE): Promise<Page<CatTrack>> {
      const per = Math.max(5, Math.ceil(limit / 3));
      const g = genreById(o.genre);
      const m = moodById(o.mood);
      if (!g && !m) throw new Error('Género ou estado de espírito desconhecido.');
      const r = await multiPage(g ? genreJobs(g, per) : moodJobs(m!, per), cursor);
      return { items: r.items, next: r.next, total: r.total };
    },

    /** Tops onde a fonte os dá: Audius em alta, Jamendo mais ouvidas na semana, ccMixter mais bem classificadas. */
    async charts(o: { genre?: string | null; time?: 'week' | 'month' | 'year' | 'allTime' } = {}, cursor?: string | null, limit = PAGE): Promise<Page<CatTrack>> {
      const per = Math.max(5, Math.ceil(limit / 3));
      const g = genreById(o.genre);
      const r = await multiPage(withJam<CatTrack>([
        { src: 'au', run: (x) => f.audius.trending(g?.audius.genre ?? '', o.time ?? 'week', x, per) },
        f.jamendo.enabled() && { src: 'jam', run: (x) => (g ? f.jamendo.tags(g.jamendo, x, per, 'popularity_week') : f.jamendo.popular(x, per)) },
        { src: 'cc', run: (x) => f.ccmixter.tracks({ tags: g?.cc, sort: 'rank', offset: x, limit: per }) },
      ]), cursor);
      return { items: r.items, next: r.next, total: r.total };
    },

    /** Álbuns livres do Internet Archive por colecção, género (assunto) ou termo. */
    async albums(o: { collection?: string | null; genre?: string | null; term?: string | null }, cursor?: string | null, limit = PAGE): Promise<Page<CatAlbum>> {
      const c = iaCollectionById(o.collection);
      const base = c ? c.query : IA_COLLECTIONS.map((x) => `(${x.query})`).join(' OR ');
      const g = genreById(o.genre);
      return f.ia.albums(base, { term: o.term ?? undefined, subject: g?.ia, offset: Number(cursor ?? 0) || 0, limit });
    },

    /** Audiolivros e histórias de domínio público (LibriVox). */
    async books(o: { title?: string | null; author?: string | null; genre?: string | null }, cursor?: string | null, limit = PAGE): Promise<Page<CatAlbum>> {
      const r = await f.librivox.books({ title: o.title ?? undefined, author: o.author ?? undefined, genre: o.genre ?? undefined, offset: Number(cursor ?? 0) || 0, limit });
      return { items: r.items, next: r.next, total: r.total };
    },

    podcasts: (term: string) => f.podcasts.search(term),
    episodes: (feed: string, cursor?: string | null, o: { show?: string; art?: string; limit?: number } = {}) => f.podcasts.episodes(feed, { ...o, offset: Number(cursor ?? 0) || 0 }),

    /** Página de artista: `au:<id>` (ou só o id do Audius), `jam:<id>`, `cc:<utilizador>`. */
    async artist(id: string, cursor?: string | null, limit = PAGE): Promise<ArtistPage> {
      const offset = Number(cursor ?? 0) || 0;
      if (id.startsWith('jam:')) {
        const raw = id.slice(4);
        const [a, tracks, albums] = await Promise.all([f.jamendo.artist(raw), f.jamendo.artistTracks(raw, offset, limit), offset ? Promise.resolve([]) : f.jamendo.artistAlbums(raw).catch(() => [])]);
        return { artist: a ?? { id, source: 'jamendo', name: tracks.items[0]?.artist ?? 'Artista' }, tracks, albums };
      }
      if (id.startsWith('cc:')) {
        const user = id.slice(3);
        const tracks = await f.ccmixter.tracks({ user, sort: 'date', offset, limit });
        return { artist: { id, source: 'ccmixter', name: tracks.items[0]?.artist ?? user, homepage: `https://ccmixter.org/people/${encodeURIComponent(user)}` }, tracks, albums: [] };
      }
      const raw = id.replace(/^au:/, '');
      const [a, tracks] = await Promise.all([f.audius.artist(raw).catch(() => null), f.audius.artistTracks(raw, offset, limit)]);
      return { artist: a ?? { id: raw, source: 'audius', name: tracks.items[0]?.artist ?? 'Artista' }, tracks, albums: [] };
    },

    /** Página de álbum: `ia:<item>`, `jam:<id>`, `lv:<id>`. */
    async album(id: string): Promise<AlbumPage> {
      if (id.startsWith('jam:')) {
        const raw = id.slice(4);
        const [a, t] = await Promise.all([f.jamendo.album(raw), f.jamendo.albumTracks(raw)]);
        return { album: a ?? { id, source: 'jamendo', title: t.items[0]?.album ?? 'Álbum', artist: t.items[0]?.artist ?? '' }, tracks: t.items };
      }
      if (id.startsWith('lv:')) {
        const r = await f.librivox.book(id.slice(3));
        if (!r?.album) throw new Error('A LibriVox já não tem este título.');
        return { album: r.album, tracks: r.tracks };
      }
      const raw = id.replace(/^ia:/, '');
      const r = await f.ia.tracks(raw);
      return { album: r.album ?? { id: `ia:${raw}`, source: 'ia', title: raw, artist: '' }, tracks: r.tracks };
    },

    /** Uma faixa pelo id, para transferir de novo ou abrir a partir de uma ligação. */
    async track(id: string): Promise<CatTrack | null> {
      if (id.startsWith('au:')) return f.audius.track(id.slice(3));
      if (id.startsWith('jam-')) return f.jamendo.track(id.slice(4));
      if (id.startsWith('cc:')) return f.ccmixter.track(id.slice(3));
      if (id.startsWith('ia:')) {
        const rest = id.slice(3);
        const slash = rest.indexOf('/');
        if (slash < 1) return null;
        const r = await f.ia.tracks(rest.slice(0, slash));
        return r.tracks.find((t) => t.id === id) ?? null;
      }
      if (id.startsWith('lv:')) {
        const [, book] = id.split(':');
        const r = await f.librivox.book(book);
        return r?.tracks.find((t) => t.id === id) ?? null;
      }
      return null;
    },

    /** Rádio a partir de uma faixa: mais do mesmo artista e do mesmo género, sem repetir. */
    async radio(seed: { id: string; artist: string; artistId?: string; genre?: string; title: string }, cursor?: string | null, limit = PAGE): Promise<Page<CatTrack>> {
      const per = Math.max(5, Math.ceil(limit / 3));
      const g = seed.genre ? genreFromSource(seed.genre) : null;
      const jobs = withJam<CatTrack>([
        seed.id.startsWith('au:') && !!seed.artistId && { src: 'aa', run: (o) => f.audius.artistTracks(seed.artistId!.replace(/^au:/, ''), o, Math.max(3, Math.floor(per / 2))) },
        seed.id.startsWith('jam-') && !!seed.artistId && f.jamendo.enabled() && { src: 'ja', run: (o) => f.jamendo.artistTracks(seed.artistId!.replace(/^jam:/, ''), o, Math.max(3, Math.floor(per / 2))) },
        ...(g ? genreJobs(g, per) : [{ src: 'au', run: (o: number) => f.audius.search(seed.artist || seed.title, o, per) }]),
      ]);
      const r = await multiPage(jobs, cursor);
      return { items: r.items.filter((t) => t.id !== seed.id), next: r.next, total: r.total };
    },
  };
}

/** Género do catálogo a partir do nome que a fonte dá (Audius "Electronic", Jamendo "electronic"). */
export function genreFromSource(name: string): Genre | null {
  const k = normKey(name);
  if (!k) return null;
  return genreById(k) ?? (GENRES.find((g) => normKey(g.audius.genre ?? '') === k || normKey(g.jamendo) === k || normKey(g.label) === k) ?? null);
}

export type Catalogo = ReturnType<typeof makeCatalogo>;
