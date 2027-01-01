import { getJson, getText, qs } from '@nothing/core/http';
import type { Track } from '@nothing/core/player';
import { formatDate } from '@nothing/core/i18n';

/*
 * Catálogos de áudio fora do Audius: álbuns de netlabels do Internet Archive (Creative Commons
 * ou domínio público), directório de podcasts do iTunes Search (o áudio vem do feed de cada podcast)
 * e audiolivros da LibriVox (domínio público).
 */

// ---- Internet Archive: álbuns de netlabels

export type IAAlbum = { identifier: string; title: string; creator?: string | string[] };
const cleanTerm = (term: string) => term.replace(/[()":\[\]{}^~*?\\/]/g, ' ').replace(/\s+/g, ' ').trim();
export const albumsUrl = (raw: string) => { const term = cleanTerm(raw); return `https://archive.org/advancedsearch.php?${qs({
  q: `mediatype:(audio) AND collection:(netlabels) AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain*)${term ? ` AND (title:(${term}) OR creator:(${term}))` : ''}`,
  rows: 30, output: 'json', 'sort[]': 'downloads desc',
})}&fl[]=identifier&fl[]=title&fl[]=creator`; };

export async function albums(term: string): Promise<IAAlbum[]> {
  const r = await getJson<{ response?: { docs?: IAAlbum[] } }>(albumsUrl(term), { ttlMs: 6 * 3600000 });
  return (r.response?.docs ?? []).filter((d) => d?.identifier).map((d) => ({ ...d, title: d.title ?? d.identifier }));
}
export const albumArt = (id: string) => `https://archive.org/services/img/${id}`;
export const firstOf = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? '';

export async function albumTracks(id: string): Promise<{ tracks: Track[]; title: string; artist: string }> {
  const m = await getJson<{ metadata?: { title?: string; creator?: string | string[] }; files?: { name: string; title?: string }[] }>(`https://archive.org/metadata/${encodeURIComponent(id)}`, { ttlMs: 86400000 });
  const artist = firstOf(m.metadata?.creator);
  const files = (m.files ?? []).filter((f) => /\.mp3$/i.test(f.name) && !/_64kb|sample/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    title: m.metadata?.title ?? id,
    artist,
    tracks: files.map((f) => ({ id: `ia:${id}/${f.name}`, title: f.title || f.name.replace(/\.mp3$/i, '').replace(/[_-]+/g, ' '), subtitle: artist || 'Netlabel', uri: `https://archive.org/download/${id}/${encodeURIComponent(f.name)}`, kind: 'track', artwork: albumArt(id), homepage: `https://archive.org/details/${id}` })),
  };
}

// ---- Podcasts

export type Pod = { collectionId: number; collectionName: string; artistName: string; feedUrl?: string; artworkUrl600?: string };
export const podsUrl = (term: string) => `https://itunes.apple.com/search?${qs({ media: 'podcast', limit: 30, term: term || 'Angola', country: 'PT' })}`;

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim();
const tag = (xml: string, name: string) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml); return m ? decode(m[1]) : ''; };

export async function episodes(feed: string, show: string, art?: string): Promise<Track[]> {
  // Lê todos os episódios do feed (sem limite artificial).
  const xml = await getText(feed, 20000);
  const site = tag(xml.split(/<item[\s>]/i)[0] ?? '', 'link');
  const items = xml.split(/<item[\s>]/i).slice(1, 301);
  return items.map((it, i) => {
    const url = /<enclosure[^>]*url="([^"]+)"/i.exec(it)?.[1] ?? '';
    const date = tag(it, 'pubDate');
    const d = date ? new Date(date) : null;
    // Identificador pelo endereço do áudio: a posição no feed muda quando sai um episódio novo.
    return { id: `pod:${url.replace(/&amp;/g, '&') || `${feed}#${i}`}`, title: tag(it, 'title') || `Episódio ${i + 1}`, subtitle: [show, d && !isNaN(d.getTime()) ? formatDate(d, { day: 'numeric', month: 'long', year: 'numeric' }) : ''].filter(Boolean).join(', '), uri: url.replace(/&amp;/g, '&'), kind: 'podcast' as const, artwork: art, homepage: site.startsWith('http') ? site : undefined,
      // O ficheiro do episódio é o que o próprio feed publica para transferir (docs/MUSICA.md).
      licence: 'Episódio publicado pelo podcast', download: url.startsWith('https://'), downloadUrl: url.replace(/&amp;/g, '&').replace(/^http:/, 'https:') };
  }).filter((t) => t.uri.startsWith('http'));
}

// ---- LibriVox: audiolivros e histórias de domínio público

export type LvBook = { id: string; title: string; authors?: { first_name: string; last_name: string }[]; language?: string; totaltime?: string; url_librivox?: string; sections?: { section_number: string; title: string; listen_url: string; playtime: string }[] };
export const lvUrl = (p: Record<string, string>) => `https://librivox.org/api/feed/audiobooks/?${qs({ format: 'json', limit: 30, extended: 1, ...p })}`;
export async function books(p: Record<string, string>): Promise<LvBook[]> {
  const r = await getJson<{ books?: LvBook[] }>(lvUrl(p), { ttlMs: 86400000, timeoutMs: 25000 });
  return r.books ?? [];
}
export const author = (b: LvBook) => b.authors?.map((a) => `${a.first_name} ${a.last_name}`.trim()).join(', ') ?? '';
const LANG: Record<string, string> = { English: 'Inglês', Portuguese: 'Português', Spanish: 'Espanhol', French: 'Francês', German: 'Alemão', Italian: 'Italiano', Latin: 'Latim', Dutch: 'Neerlandês', Russian: 'Russo', Chinese: 'Chinês', Japanese: 'Japonês', Multilingual: 'Várias línguas' };
export const lang = (l?: string) => (l ? LANG[l] ?? l : '');
export const bookTracks = (b: LvBook, kind: 'book' | 'story'): Track[] =>
  (b.sections ?? []).filter((s) => s.listen_url).map((s) => ({ id: `lv:${b.id}:${s.section_number}`, title: s.title || `Capítulo ${s.section_number}`, subtitle: `${b.title}, ${author(b)}`, uri: s.listen_url, kind, homepage: b.url_librivox }));

