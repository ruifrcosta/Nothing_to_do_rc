/*
 * Normalizadores: cada fonte aberta para o esquema único (esquema.ts).
 * Funções puras, sem rede: recebem o JSON ou o XML da fonte e devolvem faixas, álbuns e artistas.
 * Usados pela app (chamada directa às fontes) e pela função catalogo da Neon.
 */
import { downloadAllowed, licenceOf, parseLicence, type Licence } from './licencas';
import type { CatAlbum, CatArtist, CatPlaylist, CatTrack } from './esquema';

const https = (u?: string | null) => (u ? String(u).replace(/^http:\/\//, 'https://') : undefined);
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const first = (v: unknown) => str(Array.isArray(v) ? v[0] : v);
const notNull = <T>(x: T | null | undefined): x is T => x != null;
const withAttribution = (l: Licence, title: string, artist: string, src: string): Licence => ({ ...l, attribution: `${title}${artist ? `, de ${artist}` : ''}. ${src}` });

/** "3:25", "01:02:03" ou segundos em texto para segundos. */
export function parseDuration(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
  const s = str(v);
  if (!s) return 0;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));
  const parts = s.split(':').map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p))) return 0;
  return Math.round(parts.reduce((acc, p) => acc * 60 + p, 0));
}

// ---- Audius

type Art = Record<string, string> | null | undefined;
const audiusArt = (a: Art) => (a && (a['480x480'] || a['1000x1000'] || a['150x150'])) || undefined;

export type AudiusRawTrack = {
  id?: string; title?: string; duration?: number; genre?: string; mood?: string; play_count?: number; permalink?: string; license?: string | null;
  artwork?: Art; user?: { id?: string; name?: string; handle?: string }; is_streamable?: boolean; stream_conditions?: unknown;
  is_delete?: boolean; is_downloadable?: boolean; download?: { is_downloadable?: boolean } | null; download_conditions?: unknown;
};

/** Faixa do Audius. `base` é o nó da API escolhido; `app` o nome da app pedido pela documentação. */
export function audiusTrack(t: AudiusRawTrack, base: string, app = 'NOTHING'): CatTrack | null {
  if (!t?.id || !t.title || t.is_streamable === false || t.stream_conditions || t.is_delete) return null;
  const id = encodeURIComponent(t.id);
  const artist = str(t.user?.name) || 'Artista no Audius';
  const flag = (t.is_downloadable === true || t.download?.is_downloadable === true) && !t.download_conditions;
  const downloadUrl = `${base}/v1/tracks/${id}/download?app_name=${encodeURIComponent(app)}`;
  const parsed = parseLicence(t.license);
  const licence = withAttribution(parsed.code === 'unknown' ? licenceOf('artist') : parsed, str(t.title), artist, 'Audius');
  const download = downloadAllowed({ source: 'audius', licence: licence.code, flag, url: downloadUrl });
  return {
    id: `au:${t.id}`, source: 'audius', kind: 'track', title: str(t.title), artist, artistId: t.user?.id, artwork: audiusArt(t.artwork),
    duration: num(t.duration), streamUrl: `${base}/v1/tracks/${id}/stream?app_name=${encodeURIComponent(app)}`,
    ...(download ? { downloadUrl } : {}), download, licence,
    homepage: t.permalink ? `https://audius.co${t.permalink}` : undefined, genre: t.genre || undefined, plays: num(t.play_count),
  };
}

export const audiusTracks = (data: unknown, base: string, app?: string) => (Array.isArray(data) ? data : []).map((t) => audiusTrack(t, base, app)).filter(notNull);

export function audiusArtists(data: unknown): CatArtist[] {
  return (Array.isArray(data) ? data : [])
    .filter((u) => u?.id && u.name && !u.is_deactivated && num(u.track_count) > 0)
    .map((u) => ({ id: String(u.id), source: 'audius' as const, name: str(u.name), artwork: audiusArt(u.profile_picture), followers: num(u.follower_count), tracks: num(u.track_count), homepage: u.handle ? `https://audius.co/${u.handle}` : undefined }));
}

export function audiusPlaylists(data: unknown): CatPlaylist[] {
  return (Array.isArray(data) ? data : [])
    .filter((p) => p?.id && p.playlist_name)
    .map((p) => ({ id: String(p.id), source: 'audius' as const, name: str(p.playlist_name), by: str(p.user?.name), artwork: audiusArt(p.artwork), count: num(p.track_count) }));
}

// ---- Jamendo

export type JamendoRawTrack = {
  id?: string | number; name?: string; duration?: number | string; artist_id?: string | number; artist_name?: string; album_id?: string | number; album_name?: string;
  album_image?: string; image?: string; audio?: string; audiodownload?: string; audiodownload_allowed?: boolean; license_ccurl?: string; shareurl?: string;
  musicinfo?: { tags?: { genres?: string[] } };
};

export function jamendoTrack(t: JamendoRawTrack): CatTrack | null {
  if (!t?.id || !t.name || !t.audio) return null;
  const artist = str(t.artist_name);
  const parsed = parseLicence(t.license_ccurl);
  const licence = withAttribution(parsed.code === 'unknown' ? licenceOf('cc-by') : parsed, str(t.name), artist, 'Jamendo');
  const downloadUrl = https(t.audiodownload);
  const download = downloadAllowed({ source: 'jamendo', licence: licence.code, flag: t.audiodownload_allowed === true, url: downloadUrl });
  return {
    id: `jam-${t.id}`, source: 'jamendo', kind: 'track', title: str(t.name), artist, artistId: t.artist_id ? `jam:${t.artist_id}` : undefined,
    album: str(t.album_name) || undefined, albumId: t.album_id ? `jam:${t.album_id}` : undefined, artwork: https(t.album_image || t.image),
    duration: parseDuration(t.duration), streamUrl: https(t.audio)!, ...(download ? { downloadUrl } : {}), download, licence,
    homepage: https(t.shareurl), genre: t.musicinfo?.tags?.genres?.[0],
  };
}

export const jamendoTracks = (results: unknown) => (Array.isArray(results) ? results : []).map(jamendoTrack).filter(notNull);

export function jamendoAlbums(results: unknown): CatAlbum[] {
  return (Array.isArray(results) ? results : []).filter((a) => a?.id && a.name).map((a) => ({
    id: `jam:${a.id}`, source: 'jamendo' as const, title: str(a.name), artist: str(a.artist_name), artistId: a.artist_id ? `jam:${a.artist_id}` : undefined,
    artwork: https(a.image), year: str(a.releasedate).slice(0, 4) || undefined, homepage: https(a.shareurl),
  }));
}

export function jamendoArtists(results: unknown): CatArtist[] {
  return (Array.isArray(results) ? results : []).filter((a) => a?.id && a.name).map((a) => ({
    id: `jam:${a.id}`, source: 'jamendo' as const, name: str(a.name), artwork: https(a.image), homepage: https(a.shareurl),
  }));
}

// ---- Internet Archive

export type IaDoc = { identifier?: string; title?: string | string[]; creator?: string | string[]; licenseurl?: string; collection?: string | string[]; year?: string | number; date?: string; downloads?: number };
export type IaFile = { name?: string; title?: string; track?: string; length?: string | number; format?: string; creator?: string; album?: string; private?: string | boolean; source?: string };
export type IaMetadata = { metadata?: { identifier?: string; title?: string | string[]; creator?: string | string[]; licenseurl?: string; collection?: string | string[]; date?: string; year?: string }; files?: IaFile[]; is_dark?: boolean };

export const iaArt = (id: string) => `https://archive.org/services/img/${encodeURIComponent(id)}`;
const collections = (c: unknown) => (Array.isArray(c) ? c : c ? [c] : []).map((x) => String(x).toLowerCase());

/** Licença de um item do Internet Archive, contando com o Live Music Archive. */
export function iaLicence(m: { licenseurl?: string; collection?: string | string[] }): { licence: Licence; streamOnly: boolean } {
  const cols = collections(m.collection);
  const streamOnly = cols.includes('stream_only');
  const parsed = parseLicence(m.licenseurl);
  if (parsed.code !== 'unknown') return { licence: parsed, streamOnly };
  if (cols.includes('etree')) return { licence: licenceOf('live-trade'), streamOnly };
  if (cols.includes('librivoxaudio')) return { licence: licenceOf('pd'), streamOnly };
  return { licence: parsed, streamOnly };
}

export function iaAlbums(docs: unknown): CatAlbum[] {
  return (Array.isArray(docs) ? docs : []).filter((d) => d?.identifier).map((d: IaDoc) => {
    const id = String(d.identifier);
    const { licence } = iaLicence(d);
    return {
      id: `ia:${id}`, source: 'ia' as const, title: first(d.title) || id, artist: first(d.creator), artwork: iaArt(id),
      year: str(d.year || d.date).slice(0, 4) || undefined, licence, homepage: `https://archive.org/details/${id}`,
    };
  });
}

/** Ordem natural: "2.mp3" antes de "10.mp3". */
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Faixas de um item do Internet Archive: um ficheiro de áudio por faixa (prefere MP3 VBR, depois 128 kbps, depois Ogg). */
export function iaTracks(meta: IaMetadata, kind: CatTrack['kind'] = 'track'): CatTrack[] {
  const md = meta?.metadata;
  const id = str(md?.identifier);
  if (!id || meta.is_dark) return [];
  const { licence: base, streamOnly } = iaLicence(md ?? {});
  const artist = first(md?.creator);
  const albumTitle = first(md?.title) || id;
  const files = (meta.files ?? []).filter((f) => f?.name && !(f.private === true || f.private === 'true'));
  const audio = files.filter((f) => /\.(mp3|ogg)$/i.test(f.name!) && !/_64kb|sample|_vbr\.m3u/i.test(f.name!));
  // Um ficheiro por faixa: agrupa pelo nome sem extensão e escolhe o melhor formato.
  const rank = (f: IaFile) => (/vbr mp3/i.test(f.format ?? '') ? 0 : /mp3/i.test(f.format ?? '') || /\.mp3$/i.test(f.name!) ? 1 : 2);
  const byStem = new Map<string, IaFile>();
  for (const f of audio) {
    const stem = f.name!.replace(/\.(mp3|ogg)$/i, '');
    const cur = byStem.get(stem);
    if (!cur || rank(f) < rank(cur)) byStem.set(stem, f);
  }
  const ordered = [...byStem.values()].sort((a, b) => {
    const ta = parseInt(String(a.track ?? ''), 10), tb = parseInt(String(b.track ?? ''), 10);
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
    return natural(a.name!, b.name!);
  });
  return ordered.map((f) => {
    const url = `https://archive.org/download/${encodeURIComponent(id)}/${f.name!.split('/').map(encodeURIComponent).join('/')}`;
    const title = str(f.title) || f.name!.replace(/\.(mp3|ogg)$/i, '').replace(/^\d+[\s._-]*/, '').replace(/[_]+/g, ' ').trim() || f.name!;
    const who = str(f.creator) || artist || 'Internet Archive';
    const licence = withAttribution(base, title, who, 'Internet Archive');
    const download = downloadAllowed({ source: 'ia', licence: base.code, streamOnly, url });
    return {
      id: `ia:${id}/${f.name}`, source: 'ia' as const, kind, title, artist: who, album: albumTitle, albumId: `ia:${id}`, artwork: iaArt(id),
      duration: parseDuration(f.length), streamUrl: url, ...(download ? { downloadUrl: url } : {}), download, licence,
      homepage: `https://archive.org/details/${id}`,
    };
  });
}

// ---- ccMixter

type CcFile = { download_url?: string; file_name?: string; file_format_info?: Record<string, string>; file_rawsize?: number };
export type CcUpload = { upload_id?: number | string; upload_name?: string; user_name?: string; user_real_name?: string; file_page_url?: string; license_name?: string; license_url?: string; files?: CcFile[]; upload_tags?: string };

export function ccmixterTrack(u: CcUpload): CcTrackOut {
  const f = (u?.files ?? []).find((x) => /\.mp3$/i.test(x.download_url ?? x.file_name ?? '') || /audio\/mpeg/i.test(x.file_format_info?.mime_type ?? ''));
  const url = https(f?.download_url);
  if (!u?.upload_id || !u.upload_name || !url) return null;
  const artist = str(u.user_real_name) || str(u.user_name);
  const parsed = parseLicence(u.license_url || u.license_name);
  const licence = withAttribution(parsed.code === 'unknown' ? licenceOf('cc-by') : parsed, str(u.upload_name), artist, 'ccMixter');
  const download = downloadAllowed({ source: 'ccmixter', licence: licence.code, url });
  return {
    id: `cc:${u.upload_id}`, source: 'ccmixter', kind: 'track', title: str(u.upload_name), artist, artistId: u.user_name ? `cc:${u.user_name}` : undefined,
    duration: parseDuration(f?.file_format_info?.ps), streamUrl: url, ...(download ? { downloadUrl: url } : {}), download, licence, homepage: https(u.file_page_url),
  };
}
type CcTrackOut = CatTrack | null;
export const ccmixterTracks = (list: unknown) => (Array.isArray(list) ? list : []).map(ccmixterTrack).filter(notNull);

// ---- LibriVox

export type LvBook = {
  id?: string | number; title?: string; authors?: { first_name?: string; last_name?: string }[]; language?: string; totaltime?: string; url_librivox?: string;
  url_iarchive?: string; sections?: { section_number?: string; title?: string; listen_url?: string; playtime?: string | number }[];
};

export const lvAuthor = (b: LvBook) => (b.authors ?? []).map((a) => `${str(a.first_name)} ${str(a.last_name)}`.trim()).filter(Boolean).join(', ');
const lvArt = (b: LvBook) => { const m = /archive\.org\/details\/([^/?#]+)/.exec(b.url_iarchive ?? ''); return m ? iaArt(decodeURIComponent(m[1])) : undefined; };

export function librivoxAlbum(b: LvBook): CatAlbum | null {
  if (!b?.id || !b.title) return null;
  return { id: `lv:${b.id}`, source: 'librivox', title: str(b.title), artist: lvAuthor(b), artwork: lvArt(b), count: (b.sections ?? []).length || undefined, licence: licenceOf('pd'), homepage: https(b.url_librivox) };
}

export function librivoxTracks(b: LvBook, kind: 'book' | 'story' = 'book'): CatTrack[] {
  if (!b?.id) return [];
  const author = lvAuthor(b);
  return (b.sections ?? []).filter((s) => s?.listen_url).map((s) => {
    const url = https(s.listen_url)!;
    const title = str(s.title) || `Capítulo ${str(s.section_number)}`;
    const licence = withAttribution(licenceOf('pd'), `${str(b.title)}, ${title}`, author, 'LibriVox');
    const download = downloadAllowed({ source: 'librivox', licence: 'pd', url });
    return {
      id: `lv:${b.id}:${str(s.section_number)}`, source: 'librivox' as const, kind, title, artist: author || 'LibriVox', album: str(b.title), albumId: `lv:${b.id}`,
      artwork: lvArt(b), duration: parseDuration(s.playtime), streamUrl: url, ...(download ? { downloadUrl: url } : {}), download, licence, homepage: https(b.url_librivox),
    };
  });
}

// ---- Podcasts (RSS)

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/<[^>]+>/g, '').trim();
const tag = (xml: string, name: string) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml); return m ? decode(m[1]) : ''; };
const attr = (xml: string, el: string, a: string) => new RegExp(`<${el}[^>]*\\s${a}=["']([^"']+)["']`, 'i').exec(xml)?.[1]?.replace(/&amp;/g, '&') ?? '';

/** Episódios de um feed RSS: só os que trazem o ficheiro de áudio (enclosure). */
export function podcastEpisodes(xml: string, feed: string, opts: { show?: string; art?: string; offset?: number; limit?: number } = {}): { items: CatTrack[]; total: number } {
  const parts = String(xml ?? '').split(/<item[\s>]/i);
  const head = parts[0] ?? '';
  const show = opts.show || tag(head, 'title') || 'Podcast';
  const art = opts.art || attr(head, 'itunes:image', 'href') || undefined;
  const site = tag(head, 'link');
  const licenceRaw = tag(head, 'creativeCommons:license') || tag(head, 'cc:license') || tag(head, 'copyright');
  const parsed = parseLicence(licenceRaw);
  const all = parts.slice(1).map((it) => {
    const url = https(attr(it, 'enclosure', 'url'));
    if (!url || !/^https:\/\//.test(url)) return null;
    const type = attr(it, 'enclosure', 'type');
    if (type && !/audio|mpeg|mp3|m4a|ogg|aac/i.test(type)) return null;
    const title = tag(it, 'title') || 'Episódio';
    const base = parsed.code === 'unknown' || parsed.code === 'artist' ? licenceOf('podcast') : parsed;
    const licence = withAttribution(base, title, show, 'Feed do podcast');
    const download = downloadAllowed({ source: 'podcast', licence: base.code, url });
    return {
      id: `pod:${url}`, source: 'podcast' as const, kind: 'podcast' as const, title, artist: show, album: show, albumId: `pod:${feed}`,
      artwork: https(attr(it, 'itunes:image', 'href')) || https(art), duration: parseDuration(tag(it, 'itunes:duration')),
      streamUrl: url, ...(download ? { downloadUrl: url } : {}), download, licence, homepage: /^https?:/.test(site) ? https(site) : undefined,
    } as CatTrack;
  }).filter(notNull);
  const offset = Math.max(0, opts.offset ?? 0);
  const limit = Math.max(1, opts.limit ?? 50);
  return { items: all.slice(offset, offset + limit), total: all.length };
}

// ---- Deezer: amostras oficiais, só para ouvir

export function deezerPreview(t: { id?: number; title?: string; title_short?: string; duration?: number; preview?: string; link?: string; readable?: boolean; artist?: { id?: number; name?: string }; album?: { id?: number; title?: string; cover_medium?: string } }): CatTrack | null {
  if (!t?.id || !t.preview || t.readable === false) return null;
  const artist = str(t.artist?.name);
  const title = str(t.title_short || t.title);
  return {
    id: `dz:${t.id}`, source: 'deezer', kind: 'track', title, artist, artistId: t.artist?.id ? `dz:${t.artist.id}` : undefined,
    album: str(t.album?.title) || undefined, albumId: t.album?.id ? `dz:${t.album.id}` : undefined, artwork: https(t.album?.cover_medium),
    duration: 30, streamUrl: https(t.preview)!, download: false, licence: withAttribution(licenceOf('preview'), title, artist, 'Deezer'), homepage: https(t.link), preview: true,
  };
}
