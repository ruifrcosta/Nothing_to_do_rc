import { getJson, HttpError, qs } from '@nothing/core/http';
import { load, save } from '@nothing/core/storage';
import type { Track } from '@nothing/core/player';

/*
 * Audius: música completa e legal, publicada pelos próprios artistas, sem chave.
 * A API é servida por vários nós; api.audius.co devolve a lista e escolhe-se um ao acaso,
 * guardado durante uma hora. Todos os pedidos levam app_name, como a documentação pede.
 * Docs: https://docs.audius.org/developers/api
 */

const DISCOVERY = 'https://api.audius.co';
const APP = 'NOTHING';
const HOST_TTL = 60 * 60000;
const HOST_KEY = 'audio:audiusHost';

type Host = { url: string; at: number };
let host: Host | null = null;

async function pickHost(fresh = false): Promise<string> {
  if (!fresh) {
    if (host && Date.now() - host.at < HOST_TTL) return host.url;
    const saved = await load<Host | null>(HOST_KEY, null);
    if (saved?.url && Date.now() - saved.at < HOST_TTL) { host = saved; return saved.url; }
  }
  const r = await getJson<{ data?: unknown }>(DISCOVERY, { ttlMs: 0, timeoutMs: 12000 });
  const list = (Array.isArray(r?.data) ? r.data : []).filter((u): u is string => typeof u === 'string' && u.startsWith('https://'));
  if (!list.length) throw new HttpError('O Audius não indicou nenhum servidor disponível. Tente de novo dentro de momentos.');
  const options = fresh && host ? list.filter((u) => u.replace(/\/$/, '') !== host!.url) : list;
  const url = (options.length ? options : list)[Math.floor(Math.random() * (options.length || list.length))].replace(/\/$/, '');
  host = { url, at: Date.now() };
  save(HOST_KEY, host);
  return url;
}

/** Chave estável para a última resposta guardada (o servidor muda, o pedido não). */
export const audiusKey = (path: string, params: Record<string, string | number | undefined> = {}) => `audius:${path}?${qs(params)}`;

/** Pedido à API; se o nó falhar, escolhe outro e tenta uma vez mais. Guarda a resposta para useResource. */
async function call<T>(path: string, params: Record<string, string | number | undefined>, map: (data: any, base: string) => T): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const base = await pickHost(attempt > 0);
      const r = await getJson<{ data?: unknown }>(`${base}/v1${path}?${qs({ ...params, app_name: APP })}`, { ttlMs: 15 * 60000, timeoutMs: 15000, retries: 0 });
      const out = map(r?.data, base);
      save(`http:GET:${audiusKey(path, params)}`, { at: Date.now(), data: out });
      return out;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new HttpError('O Audius não respondeu. Tente de novo.');
}

type Art = Record<string, string> | null | undefined;
type AUser = { id?: string; name?: string; handle?: string; profile_picture?: Art };
type ATrack = {
  id?: string; title?: string; duration?: number; genre?: string; play_count?: number; permalink?: string;
  artwork?: Art; user?: AUser; is_streamable?: boolean; stream_conditions?: unknown; is_delete?: boolean;
};
type APlaylist = { id?: string; playlist_name?: string; artwork?: Art; user?: AUser; track_count?: number; total_play_count?: number; permalink?: string };

const art = (a: Art) => (a && (a['480x480'] || a['1000x1000'] || a['150x150'])) || undefined;

export type AudiusTrack = Track & { duration: number; plays: number; genre?: string };
export type AudiusPlaylist = { id: string; name: string; by: string; artwork?: string; count: number };

const toTrack = (t: ATrack, base: string): AudiusTrack | null => {
  if (!t?.id || !t.title || t.is_streamable === false || t.stream_conditions || t.is_delete) return null;
  return {
    id: `au:${t.id}`,
    title: t.title.trim(),
    subtitle: t.user?.name?.trim() || 'Artista no Audius',
    uri: `${base}/v1/tracks/${encodeURIComponent(t.id)}/stream?${qs({ app_name: APP })}`,
    kind: 'track',
    artwork: art(t.artwork),
    homepage: t.permalink ? `https://audius.co${t.permalink}` : undefined,
    artistId: t.user?.id,
    duration: Number(t.duration) || 0,
    plays: Number(t.play_count) || 0,
    genre: t.genre,
  };
};

const tracks = (data: any, base: string) => (Array.isArray(data) ? data : []).map((t: ATrack) => toTrack(t, base)).filter((t): t is AudiusTrack => !!t);

const playlists = (data: any): AudiusPlaylist[] => (Array.isArray(data) ? data : [])
  .filter((p: APlaylist) => p?.id && p.playlist_name)
  .map((p: APlaylist) => ({ id: String(p.id), name: String(p.playlist_name).trim(), by: p.user?.name?.trim() ?? '', artwork: art(p.artwork), count: Number(p.track_count) || 0 }));

/** Géneros como a API os aceita, com o nome em português. */
export const GENRES: { id: string; label: string }[] = [
  { id: '', label: 'Todos' },
  { id: 'Electronic', label: 'Electrónica' },
  { id: 'Hip-Hop/Rap', label: 'Hip-hop' },
  { id: 'Pop', label: 'Pop' },
  { id: 'R&B/Soul', label: 'R&B e soul' },
  { id: 'Dancehall', label: 'Dancehall' },
  { id: 'Reggae', label: 'Reggae' },
  { id: 'World', label: 'Músicas do mundo' },
  { id: 'Jazz', label: 'Jazz' },
  { id: 'Classical', label: 'Clássica' },
  { id: 'Lo-Fi', label: 'Lo-fi' },
  { id: 'Ambient', label: 'Ambiente' },
  { id: 'Acoustic', label: 'Acústica' },
  { id: 'Devotional', label: 'Devocional' },
  { id: 'Rock', label: 'Rock' },
  { id: 'House', label: 'House' },
];

export const genreLabel = (id?: string) => GENRES.find((g) => g.id && g.id === id)?.label;

const trendingParams = (genre: string) => ({ time: 'week', genre: genre || undefined, limit: 40 });
export const trendingKey = (genre: string) => audiusKey('/tracks/trending', trendingParams(genre));
export const trending = (genre: string) => call('/tracks/trending', trendingParams(genre), tracks);

const searchParams = (q: string) => ({ query: q, limit: 30 });
export const searchKey = (q: string) => audiusKey('/tracks/search', searchParams(q));
export const searchTracks = (q: string) => call('/tracks/search', searchParams(q), tracks);

const plParams = { time: 'week', limit: 20 };
export const trendingPlaylistsKey = audiusKey('/playlists/trending', plParams);
export const trendingPlaylists = () => call('/playlists/trending', plParams, playlists);

export const playlistTracksKey = (id: string) => audiusKey(`/playlists/${id}/tracks`);
export const playlistTracks = (id: string) => call(`/playlists/${encodeURIComponent(id)}/tracks`, {}, tracks);

const userParams = { sort: 'plays', limit: 50 };
export const userTracksKey = (id: string) => audiusKey(`/users/${id}/tracks`, userParams);
export const userTracks = (id: string) => call(`/users/${encodeURIComponent(id)}/tracks`, userParams, tracks);

// ---- pesquisa de artistas e listas

export type AudiusArtist = { id: string; name: string; handle: string; artwork?: string; followers: number; tracks: number };
const users = (data: any): AudiusArtist[] => (Array.isArray(data) ? data : [])
  .filter((u: AUser & { follower_count?: number; track_count?: number; is_deactivated?: boolean }) => u?.id && u.name && !u.is_deactivated)
  .map((u: AUser & { follower_count?: number; track_count?: number }) => ({ id: String(u.id), name: String(u.name).trim(), handle: u.handle ?? '', artwork: art(u.profile_picture), followers: Number(u.follower_count) || 0, tracks: Number(u.track_count) || 0 }))
  .filter((u) => u.tracks > 0);

const qParams = (q: string) => ({ query: q, limit: 10 });
export const searchArtistsKey = (q: string) => audiusKey('/users/search', qParams(q));
export const searchArtists = (q: string) => call('/users/search', qParams(q), users);
export const searchPlaylistsKey = (q: string) => audiusKey('/playlists/search', qParams(q));
export const searchPlaylists = (q: string) => call('/playlists/search', qParams(q), playlists);
