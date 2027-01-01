import { getJson, HttpError, qs } from '@nothing/core/http';
import { env } from '@nothing/core/env';
import { secretLoad, secretSave } from '@nothing/core/security';
import type { Track } from '@nothing/core/player';
import { setJamendoKeyLoader } from '@nothing/services/musica/catalogo';
import { tMusica } from './i18n';
import { formatNumber } from '@nothing/core/i18n';

/*
 * Mais fontes de música, todas legais:
 * Deezer (API pública sem chave): tops, artistas e álbuns, com amostras oficiais de 30 segundos;
 * ccMixter (sem chave): remisturas e faixas com licença Creative Commons;
 * Jamendo (opcional, chave gratuita do utilizador): música completa com licença Creative Commons.
 */

export type MusicTrack = Track & { duration: number; plays?: number; preview?: boolean };

// ---- Deezer

const DZ = 'https://api.deezer.com';
export const SAMPLE_LABEL = (): string => tMusica('sources.amostra_30_segundos');

type DzArtist = { id: number; name: string; picture_medium?: string; picture_xl?: string; nb_fan?: number; link?: string };
type DzAlbum = { id: number; title: string; cover_medium?: string; cover_xl?: string; artist?: DzArtist; link?: string; release_date?: string; nb_tracks?: number };
type DzTrack = { id: number; title: string; title_short?: string; duration?: number; preview?: string; link?: string; artist?: DzArtist; album?: DzAlbum; readable?: boolean };

async function dz<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  // As amostras têm endereços assinados que expiram: guarda pouco tempo.
  const r = await getJson<T & { error?: { message?: string } }>(`${DZ}${path}${Object.keys(params).length ? `?${qs(params)}` : ''}`, { ttlMs: 10 * 60000, timeoutMs: 15000 });
  if (r && (r as any).error) throw new HttpError('O Deezer não respondeu a este pedido. Tente de novo.');
  return r;
}

const dzTrack = (t: DzTrack, album?: DzAlbum): MusicTrack | null => {
  if (!t?.id || !t.preview || t.readable === false) return null;
  const al = t.album ?? album;
  return {
    id: `dz:${t.id}`, title: (t.title_short ?? t.title ?? '').trim(), subtitle: `${t.artist?.name ?? al?.artist?.name ?? 'Artista'}, ${SAMPLE_LABEL().toLowerCase()}`,
    uri: t.preview.replace(/^http:/, 'https:'), kind: 'track', artwork: al?.cover_medium ?? t.artist?.picture_medium, homepage: t.link,
    artistId: t.artist?.id ? String(t.artist.id) : undefined, duration: Number(t.duration) || 30, preview: true,
  };
};
const dzTracks = (list?: DzTrack[], album?: DzAlbum) => (list ?? []).map((t) => dzTrack(t, album)).filter((t): t is MusicTrack => !!t);

export type DzCard = { id: string; title: string; subtitle: string; artwork?: string };

export const deezerChartKey = `${DZ}/chart/0`;
export async function deezerChart(): Promise<{ tracks: MusicTrack[]; albums: DzCard[]; artists: DzCard[] }> {
  const r = await dz<{ tracks?: { data?: DzTrack[] }; albums?: { data?: DzAlbum[] }; artists?: { data?: DzArtist[] } }>('/chart/0');
  return {
    tracks: dzTracks(r.tracks?.data),
    albums: (r.albums?.data ?? []).filter((a) => a?.id).map((a) => ({ id: String(a.id), title: a.title, subtitle: a.artist?.name ?? '', artwork: a.cover_medium })),
    artists: (r.artists?.data ?? []).filter((a) => a?.id).map((a) => ({ id: String(a.id), title: a.name, get subtitle() { return tMusica('sources.artista'); }, artwork: a.picture_medium })),
  };
}

export const deezerSearch = async (q: string) => dzTracks((await dz<{ data?: DzTrack[] }>('/search', { q, limit: 25 })).data);
export const deezerSearchArtists = async (q: string): Promise<DzCard[]> =>
  ((await dz<{ data?: DzArtist[] }>('/search/artist', { q, limit: 10 })).data ?? []).filter((a) => a?.id).map((a) => ({ id: String(a.id), title: a.name, subtitle: a.nb_fan ? `${formatNumber(a.nb_fan)} fãs no Deezer` : 'Artista', artwork: a.picture_medium }));

export const deezerSearchAlbums = async (q: string): Promise<DzCard[]> =>
  ((await dz<{ data?: DzAlbum[] }>('/search/album', { q, limit: 10 })).data ?? []).filter((a) => a?.id).map((a) => ({ id: String(a.id), title: a.title, subtitle: a.artist?.name ?? '', artwork: a.cover_medium }));

export async function deezerArtist(id: string): Promise<{ name: string; artwork?: string; link?: string; top: MusicTrack[]; albums: DzCard[] }> {
  const [a, top, albums] = await Promise.all([
    dz<DzArtist>(`/artist/${encodeURIComponent(id)}`),
    dz<{ data?: DzTrack[] }>(`/artist/${encodeURIComponent(id)}/top`, { limit: 25 }),
    dz<{ data?: DzAlbum[] }>(`/artist/${encodeURIComponent(id)}/albums`, { limit: 30 }).catch(() => ({ data: [] as DzAlbum[] })),
  ]);
  return {
    name: a.name, artwork: a.picture_xl ?? a.picture_medium, link: a.link, top: dzTracks(top.data),
    albums: (albums.data ?? []).filter((x) => x?.id).sort((x, y) => String(y.release_date ?? '').localeCompare(String(x.release_date ?? ''))).map((x) => ({ id: String(x.id), title: x.title, subtitle: x.release_date?.slice(0, 4) ?? '', artwork: x.cover_medium })),
  };
}

export async function deezerAlbum(id: string): Promise<{ title: string; artist: string; artwork?: string; link?: string; year?: string; tracks: MusicTrack[] }> {
  const a = await dz<DzAlbum & { tracks?: { data?: DzTrack[] } }>(`/album/${encodeURIComponent(id)}`);
  return { title: a.title, artist: a.artist?.name ?? '', artwork: a.cover_xl ?? a.cover_medium, link: a.link, year: a.release_date?.slice(0, 4), tracks: dzTracks(a.tracks?.data, a) };
}

/** Texto para procurar a faixa completa numa fonte livre (Audius, Jamendo). */
export const fullTrackQuery = (t: Track) => `${t.subtitle.replace(/,\s*amostra de 30 segundos$/i, '')} ${t.title}`.replace(/\s+/g, ' ').trim();

// ---- ccMixter

const CC = 'https://ccmixter.org/api/query';
type CcFile = { download_url?: string; file_name?: string; file_format_info?: Record<string, string> };
type CcUpload = { upload_id?: number | string; upload_name?: string; user_name?: string; user_real_name?: string; file_page_url?: string; license_name?: string; license_url?: string; files?: CcFile[] };

export const ccmixterUrl = (tags = '', search = '') => `${CC}?${qs({ f: 'json', limit: 30, sort: search ? undefined : 'rank', tags: tags || undefined, search: search || undefined, search_type: search ? 'all' : undefined })}`;

export async function ccmixter(tags = '', search = ''): Promise<MusicTrack[]> {
  const r = await getJson<CcUpload[]>(ccmixterUrl(tags, search), { ttlMs: 6 * 3600000, timeoutMs: 20000 });
  return (Array.isArray(r) ? r : []).map((u): MusicTrack | null => {
    const f = (u.files ?? []).find((x) => /\.mp3$/i.test(x.download_url ?? x.file_name ?? '') || /audio\/mpeg/i.test(x.file_format_info?.mime_type ?? ''));
    const url = f?.download_url?.replace(/^http:/, 'https:');
    if (!u.upload_id || !u.upload_name || !url) return null;
    return {
      id: `cc:${u.upload_id}`, title: String(u.upload_name).trim(), subtitle: [u.user_real_name || u.user_name, /publicdomain|zero/i.test(u.license_url ?? '') ? 'Domínio público' : 'Creative Commons'].filter(Boolean).join(', '),
      uri: url, kind: 'track', homepage: u.file_page_url, duration: 0,
    };
  }).filter((t): t is MusicTrack => !!t);
}

// ---- Jamendo, com a chave gratuita do utilizador

const JAM_KEY = 'audio:jamendoKey';
let jamKey: string | null = null;
export async function getJamendoKey(): Promise<string> {
  if (jamKey != null) return jamKey;
  const k = (await secretLoad(JAM_KEY)).trim() || env.jamendoClientId;
  jamKey = k;
  return k;
}
export async function setJamendoKey(v: string) { jamKey = v.trim() || env.jamendoClientId; await secretSave(JAM_KEY, v.trim()); setJamendoKeyLoader(getJamendoKey); }

// O catálogo unificado usa a mesma chave (definições ou EXPO_PUBLIC_JAMENDO_CLIENT_ID).
setJamendoKeyLoader(getJamendoKey);
export const savedJamendoKey = () => secretLoad(JAM_KEY);

type JamTrack = { id: string; name: string; artist_name: string; audio: string; image?: string; duration?: number | string; shareurl?: string; license_ccurl?: string };

export async function jamendo(p: { tags?: string; search?: string; order?: string } = {}, keyOverride?: string): Promise<MusicTrack[]> {
  const key = keyOverride ?? (await getJamendoKey());
  if (!key) throw new HttpError('Falta a chave do Jamendo. Escreva-a nas definições da Música.');
  const url = `https://api.jamendo.com/v3.0/tracks/?${qs({ client_id: key, format: 'json', limit: 25, order: p.order ?? 'popularity_week', audioformat: 'mp32', tags: p.tags, search: p.search, include: 'licenses' })}`;
  const r = await getJson<{ headers?: { status?: string; error_message?: string }; results?: JamTrack[] }>(url, { ttlMs: keyOverride ? 0 : 30 * 60000, timeoutMs: 15000 });
  if (r.headers?.status && r.headers.status !== 'success') throw new HttpError('O Jamendo recusou a chave. Confirme-a nas definições da Música.');
  return (r.results ?? []).filter((t) => t?.id && t.audio).map((t) => ({
    id: `jam-${t.id}`, title: t.name, subtitle: `${t.artist_name}, Creative Commons`, uri: t.audio.replace(/^http:/, 'https:'), kind: 'track' as const,
    artwork: t.image, homepage: t.shareurl, duration: Number(t.duration) || 0,
  }));
}

/** Géneros lusófonos primeiro: cada um tem o termo para cada fonte. */
export const LUSO_GENRES: { id: string; label: string; audius: string; deezer: string; jamendo: string; cc: string }[] = [
  { id: 'kizomba', get label() { return tMusica('sources.kizomba'); }, audius: 'kizomba', deezer: 'kizomba', jamendo: 'kizomba', cc: 'african' },
  { id: 'semba', get label() { return tMusica('sources.semba'); }, audius: 'semba', deezer: 'semba angola', jamendo: 'african', cc: 'african' },
  { id: 'kuduro', get label() { return tMusica('sources.kuduro'); }, audius: 'kuduro', deezer: 'kuduro', jamendo: 'kuduro', cc: 'african' },
  { id: 'fado', get label() { return tMusica('sources.fado'); }, audius: 'fado', deezer: 'fado', jamendo: 'fado', cc: 'portuguese' },
  { id: 'mpb', label: 'MPB', audius: 'mpb', deezer: 'mpb', jamendo: 'bossanova', cc: 'brazilian' },
  { id: 'afrobeats', get label() { return tMusica('sources.afrobeats'); }, audius: 'afrobeats', deezer: 'afrobeats', jamendo: 'afrobeat', cc: 'afrobeat' },
  { id: 'gospel', get label() { return tMusica('sources.gospel'); }, audius: 'gospel', deezer: 'gospel angola', jamendo: 'gospel', cc: 'gospel' },
];
