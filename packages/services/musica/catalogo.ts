/*
 * Catálogo de música para as apps: usa a função catalogo da Neon quando EXPO_PUBLIC_NEON_CATALOGO_URL está definido
 * e chama as fontes abertas directamente quando não está (ou quando a função falha).
 * Pedidos só por packages/core/http.ts (tempo limite, novas tentativas, cache em memória e em disco).
 */
import { getJson, getText, HttpError } from '@nothing/core/http';
import { env } from '@nothing/core/env';
import { makeCatalogo, type Catalogo } from './agregador';
import { AUDIUS_SEEDS, HostPool } from './hosts';
import { qs, type Fetcher } from './fontes';
import type { AlbumPage, ArtistPage, CatAlbum, CatTrack, Page, SearchResult } from './esquema';

const fetcher: Fetcher = {
  json: (url, o) => getJson(url, { ttlMs: o?.ttlMs ?? 10 * 60000, timeoutMs: o?.timeoutMs ?? 15000, retries: 1 }),
  text: (url, o) => getText(url, o?.timeoutMs ?? 20000),
};

// Um só conjunto de nós do Audius para toda a app: o que respondeu por último é o primeiro a tentar.
const audiusPool = new HostPool(AUDIUS_SEEDS);

let direct: { key: string; cat: Catalogo } | null = null;
let keyLoader: () => Promise<string> = async () => env.jamendoClientId;

/** A app Música indica de onde vem a chave do Jamendo (definições, armazenamento seguro). */
export function setJamendoKeyLoader(fn: () => Promise<string>) { keyLoader = fn; direct = null; }

async function local(): Promise<Catalogo> {
  const key = ((await keyLoader().catch(() => '')) || env.jamendoClientId || '').trim();
  if (!direct || direct.key !== key) direct = { key, cat: makeCatalogo({ fetcher, jamendoClientId: key, audius: audiusPool }) };
  return direct.cat;
}

const remoteBase = () => env.neonCatalogoUrl.replace(/\/+$/, '');
let remoteDownUntil = 0;

/** Pedido à função catalogo; se falhar, fica de parte 5 minutos e usa-se o modo directo. */
async function remote<T>(path: string, params: Record<string, string | number | undefined | null>): Promise<T | null> {
  const base = remoteBase();
  if (!base || Date.now() < remoteDownUntil) return null;
  try {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v != null && v !== '')) as Record<string, string | number>;
    return await getJson<T>(`${base}/v1/${path}?${qs(clean)}`, { ttlMs: 10 * 60000, timeoutMs: 15000, retries: 1 });
  } catch (e) {
    if (!(e instanceof HttpError) || !e.status || e.status >= 500 || e.status === 429) remoteDownUntil = Date.now() + 5 * 60000;
    return null;
  }
}

/** Corre na função quando existe; sem ela, ou se falhar, corre na app. */
async function either<T>(path: string, params: Record<string, string | number | undefined | null>, run: (c: Catalogo) => Promise<T>): Promise<T> {
  const r = await remote<T>(path, params);
  if (r != null) return r;
  return run(await local());
}

export const catalogoRemoto = () => !!remoteBase();

export const search = (q: string, cursor?: string | null): Promise<SearchResult> => either('search', { q, cursor }, (c) => c.search(q, cursor));
export const browse = (o: { genre?: string | null; mood?: string | null }, cursor?: string | null): Promise<Page<CatTrack>> =>
  either('browse', { genre: o.genre, mood: o.mood, cursor }, (c) => c.browse(o, cursor));
export const charts = (o: { genre?: string | null; time?: 'week' | 'month' | 'year' | 'allTime' } = {}, cursor?: string | null): Promise<Page<CatTrack>> =>
  either('charts', { genre: o.genre, time: o.time, cursor }, (c) => c.charts(o, cursor));
export const albums = (o: { collection?: string | null; genre?: string | null; term?: string | null }, cursor?: string | null): Promise<Page<CatAlbum>> =>
  either('albums', { collection: o.collection, genre: o.genre, term: o.term, cursor }, (c) => c.albums(o, cursor));
export const books = (o: { title?: string | null; author?: string | null; genre?: string | null }, cursor?: string | null): Promise<Page<CatAlbum>> =>
  either('books', { title: o.title, author: o.author, genre: o.genre, cursor }, (c) => c.books(o, cursor));
export const artist = (id: string, cursor?: string | null): Promise<ArtistPage> => either('artist', { id, cursor }, (c) => c.artist(id, cursor));
export const album = (id: string): Promise<AlbumPage> => either('album', { id }, (c) => c.album(id));
export const track = (id: string): Promise<CatTrack | null> => either('track', { id }, (c) => c.track(id));
export const radio = (seed: { id: string; artist: string; artistId?: string; genre?: string; title: string }, cursor?: string | null): Promise<Page<CatTrack>> =>
  either('radio', { id: seed.id, artist: seed.artist, artistId: seed.artistId, genre: seed.genre, title: seed.title, cursor }, (c) => c.radio(seed, cursor));
// Os feeds de podcast lêem-se sempre directamente: cada feed é do próprio podcast.
export const podcasts = async (term: string): Promise<CatAlbum[]> => (await local()).podcasts(term);
export const episodes = async (feed: string, cursor?: string | null, o: { show?: string; art?: string } = {}): Promise<Page<CatTrack>> => (await local()).episodes(feed, cursor, o);

/** Só para testes: esquece o catálogo directo e o estado da função. */
export function resetCatalogoForTests() { direct = null; remoteDownUntil = 0; }
