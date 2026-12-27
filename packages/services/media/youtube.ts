import { getJson, getText, HttpError, qs } from '@nothing/core/http';
import { secretLoad, secretSave } from '@nothing/core/security';
import { cached } from '../net/net';

/*
 * Canais oficiais no YouTube, vistos dentro do NOTHING com o leitor incorporado oficial.
 * Só canais dos próprios titulares dos direitos (estúdios, distribuidores licenciados, emissoras).
 * A lista de vídeos vem do feed RSS público de cada canal (os 15 envios mais recentes, sem chave).
 * Com a chave gratuita da API de dados do YouTube, escrita pelo utilizador no telefone,
 * a pesquisa dentro do canal vai além desses 15 envios. Nada de extrair o vídeo: toca sempre no leitor oficial.
 *
 * Cada id de canal foi confirmado em 27/12/2026 em páginas públicas de estatísticas do YouTube (vidIQ, NoxInfluencer),
 * que apontam para youtube.com/channel/<id> com o nome do canal.
 */

export type YtChannel = { id: string; name: string; handle: string; note: string };
export type YtVideo = { videoId: string; title: string; published: string; thumb: string; description: string; channelId: string; channel: string };

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** Canais oficiais com filmes, curtas e documentários completos publicados pelos titulares dos direitos. */
export const FILM_CHANNELS: YtChannel[] = [
  { id: 'UCz75RVbH8q2jdBJ4SnwuZZQ', name: 'Blender Studio', handle: '@BlenderStudio', note: 'Filmes abertos da Blender, Creative Commons' },
  { id: 'UCeihXBww7ckKsKDF3JX13gA', name: 'NFB', handle: '@nfb', note: 'National Film Board do Canadá: curtas e documentários completos' },
  { id: 'UCW39zufHfsuGgpLviKh297Q', name: 'DW Documentary', handle: '@DWDocumentary', note: 'Documentários completos da Deutsche Welle' },
  { id: 'UCLA_DiR1FfKNvjuUpBHmylQ', name: 'NASA', handle: '@NASA', note: 'Vídeos e emissões da NASA' },
];

/** Canais oficiais de licenciadores de anime que publicam episódios completos de graça (muitos só em certos países). */
export const ANIME_CHANNELS: YtChannel[] = [
  { id: 'UCGbshtvS9t-8CW11W7TooQg', name: 'Muse Asia', handle: '@MuseAsia', note: 'Licenciador oficial; muitos episódios só para a Ásia' },
  { id: 'UC0wNSTMWIL3qaorLx0jie6A', name: 'Ani-One Asia', handle: '@anioneasia', note: 'Licenciador oficial da Medialink; muitos episódios só para a Ásia' },
  { id: 'UCejtUitnpnf8Be-v5NuDSLw', name: 'GUNDAM CHANNEL INTL', handle: '@gundaminfo', note: 'Canal oficial da Sunrise e da Bandai Namco com séries Gundam' },
];

export const validChannelId = (id: string) => CHANNEL_ID.test(id);
export const feedUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
/** Lista de envios do canal (UC... passa a UU...), para tocar tudo seguido no leitor incorporado. */
export const uploadsList = (channelId: string) => (validChannelId(channelId) ? `UU${channelId.slice(2)}` : null);
export const ytThumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
export const channelSearchPage = (channelId: string, q: string) => `https://m.youtube.com/channel/${channelId}/search?${qs({ query: q })}`;

const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&').trim();

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? decode(m[1]) : '';
};

/** Vídeos curtos, apresentações e excertos não são filmes nem episódios. */
export const isExtra = (title: string) => /#shorts?\b|\btrailer\b|\bteaser\b|bande-annonce|\bpromo\b|\bclip\b|\bPV\b|\bCM\b|\bOP\b|\bED\b|\bpreview\b/i.test(title);

/** Lê o feed Atom de um canal do YouTube. Ignora entradas sem id válido. */
export function parseFeed(xml: string): YtVideo[] {
  const channel = tag(xml.split('<entry>')[0] ?? '', 'title');
  const out: YtVideo[] = [];
  for (const part of xml.split('<entry>').slice(1)) {
    const entry = part.split('</entry>')[0];
    const videoId = tag(entry, 'yt:videoId');
    if (!VIDEO_ID.test(videoId)) continue;
    const thumb = /<media:thumbnail[^>]*url="([^"]+)"/.exec(entry)?.[1];
    out.push({
      videoId, title: tag(entry, 'title') || tag(entry, 'media:title'), published: tag(entry, 'published'),
      thumb: thumb?.startsWith('https://') ? thumb : ytThumb(videoId), description: tag(entry, 'media:description'),
      channelId: tag(entry, 'yt:channelId'), channel: tag(entry, 'name') || channel,
    });
  }
  return out;
}

/** Envios recentes de um canal oficial, os mais novos primeiro. */
export async function channelVideos(ch: YtChannel, keepExtras = false): Promise<YtVideo[]> {
  if (!validChannelId(ch.id)) throw new HttpError('Canal inválido.');
  const list = await cached(`yt:feed:${ch.id}`, 3 * 3600000, async () => parseFeed(await getText(feedUrl(ch.id), 15000)));
  return list.filter((v) => keepExtras || !isExtra(v.title)).map((v) => ({ ...v, channel: v.channel || ch.name, channelId: v.channelId || ch.id }))
    .sort((a, b) => b.published.localeCompare(a.published));
}

/** Junta os envios de vários canais; os que falharem ficam de fora. */
export async function manyChannels(list: YtChannel[]): Promise<YtVideo[]> {
  const parts = await Promise.allSettled(list.map((c) => channelVideos(c)));
  if (parts.every((p) => p.status === 'rejected')) throw new HttpError('O YouTube não respondeu. Tente de novo.');
  return parts.flatMap((p) => (p.status === 'fulfilled' ? p.value : [])).sort((a, b) => b.published.localeCompare(a.published));
}

// ---- correspondência de títulos (anime)

/** Minúsculas, sem acentos nem pontuação; mantém letras japonesas e chinesas. */
const nfkd = (s: string) => { try { return s.normalize('NFKD'); } catch { return s; } };
export const normTitle = (s: string) => nfkd(s).replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/×/g, 'x').replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff]+/g, ' ').replace(/\s+/g, ' ').trim();

/** O título do vídeo fala desta obra? Compara com cada nome conhecido (romaji, inglês, japonês). */
export function matchesTitle(videoTitle: string, names: (string | undefined | null)[]): boolean {
  const v = ` ${normTitle(videoTitle)} `;
  const vTight = v.replace(/\s/g, '');
  return names.some((n) => {
    const t = normTitle(n ?? '');
    if (t.length < 3) return false;
    if (v.includes(` ${t} `) || v.includes(` ${t}`)) return true;
    const tight = t.replace(/\s/g, '');
    return tight.length >= 6 && vTight.includes(tight);
  });
}

/** Número do episódio no título: "Episode 5", "EP05", "第5話", "#5". */
export function episodeNumber(title: string): number | null {
  const m = /(?:\bep(?:isode|isódio|isodio)?s?\.?\s*|第\s*|#)(\d{1,4})/i.exec(title);
  if (m) return Number(m[1]);
  return null;
}

/** Episódios de uma obra nos envios recentes, por ordem de episódio quando o título o diz. */
export function episodesFor(videos: YtVideo[], names: (string | undefined | null)[]): (YtVideo & { episode: number | null })[] {
  const seen = new Set<string>();
  return videos.filter((v) => matchesTitle(v.title, names) && !seen.has(v.videoId) && seen.add(v.videoId))
    .map((v) => ({ ...v, episode: episodeNumber(v.title) }))
    .sort((a, b) => (a.episode ?? 1e6) - (b.episode ?? 1e6) || a.published.localeCompare(b.published));
}

// ---- pesquisa opcional com a chave do utilizador (API de dados do YouTube v3)

const KEY = 'streaming:youtubeKey';
let keyCache: string | null = null;
export async function getYoutubeKey(): Promise<string> {
  if (keyCache != null) return keyCache;
  keyCache = (await secretLoad(KEY)).trim();
  return keyCache;
}
export async function setYoutubeKey(v: string) {
  keyCache = v.trim();
  await secretSave(KEY, keyCache);
}

export type YtHit = { kind: 'video' | 'playlist'; id: string; title: string; thumb: string; published: string; channel: string };

type SearchRes = { items?: { id?: { kind?: string; videoId?: string; playlistId?: string }; snippet?: { title?: string; publishedAt?: string; channelTitle?: string; thumbnails?: { high?: { url?: string }; medium?: { url?: string } } } }[] };

export function parseSearch(r: SearchRes): YtHit[] {
  return (r.items ?? []).map((it): YtHit | null => {
    const kind = it.id?.kind === 'youtube#playlist' ? 'playlist' : it.id?.kind === 'youtube#video' ? 'video' : null;
    const id = kind === 'playlist' ? it.id?.playlistId : it.id?.videoId;
    if (!kind || !id) return null;
    if (kind === 'video' && !VIDEO_ID.test(id)) return null;
    if (kind === 'playlist' && !/^[A-Za-z0-9_-]{10,64}$/.test(id)) return null;
    const s = it.snippet ?? {};
    return { kind, id, title: decode(s.title ?? ''), published: s.publishedAt ?? '', channel: s.channelTitle ?? '', thumb: s.thumbnails?.high?.url ?? s.thumbnails?.medium?.url ?? (kind === 'video' ? ytThumb(id) : '') };
  }).filter((x): x is YtHit => !!x);
}

/** Procura vídeos e listas dentro de um canal oficial. Precisa da chave do utilizador. */
export async function searchChannel(channelId: string, q: string, keyOverride?: string): Promise<YtHit[]> {
  const key = keyOverride ?? (await getYoutubeKey());
  if (!key) throw new HttpError('Falta a chave do YouTube.');
  if (!validChannelId(channelId)) throw new HttpError('Canal inválido.');
  const url = `https://www.googleapis.com/youtube/v3/search?${qs({ part: 'snippet', channelId, q, type: 'video,playlist', maxResults: 25, key })}`;
  try {
    return parseSearch(await getJson<SearchRes>(url, { ttlMs: keyOverride ? 0 : 6 * 3600000, timeoutMs: 15000 }));
  } catch (e) {
    if (e instanceof HttpError && (e.status === 400 || e.status === 403)) throw new HttpError('O YouTube recusou a chave ou a quota do dia acabou. Confirme a chave nas definições dos Filmes e séries.', e.status);
    throw e;
  }
}

export async function testYoutubeKey(key: string) {
  await searchChannel(FILM_CHANNELS[0].id, 'Blender', key.trim());
}
