import { getJson, HttpError, qs } from '@nothing/core/http';
import { cached, cooldown, plain, spacer } from '@nothing/services/net/net';

/*
 * Metadados de anime e manga. Só fichas, listas e calendário: nada aqui é um stream.
 * AniList (GraphQL, sem chave, até 90 pedidos por minuto): fonte principal.
 * Jikan v4 (dados do MyAnimeList, sem chave, 3 por segundo e 60 por minuto): tops e recurso.
 * Kitsu (sem chave): recurso de pesquisa de anime.
 * MangaDex (sem chave): fichas de manga e ligações para as edições oficiais. Os capítulos do MangaDex são traduções
 * de fãs sem licença e por isso nunca se mostram: para ler, a app abre a edição oficial no navegador interno.
 */

export type Kind = 'anime' | 'manga';
export type Src = 'al' | 'mal' | 'kt' | 'md';
export type LinkItem = { site: string; url: string; lang?: string };
export type Media = {
  /** "al:123", "mal:123", "kt:123" ou "md:uuid". */
  id: string;
  src: Src;
  kind: Kind;
  title: string;
  native?: string;
  /** Outros nomes da obra (inglês, romaji), para encontrar episódios nos canais oficiais. */
  altTitles?: string[];
  cover?: string;
  banner?: string;
  year?: number;
  season?: string;
  format?: string;
  status?: string;
  episodes?: number;
  chapters?: number;
  volumes?: number;
  duration?: number;
  /** De 0 a 100. */
  score?: number;
  genres: string[];
  studios: string[];
  synopsis?: string;
  /** Serviços oficiais onde ver (anime) ou ler (manga). */
  streaming: LinkItem[];
  /** Outras ligações oficiais e de informação. */
  links: LinkItem[];
  next?: { episode: number; at: number };
  site?: string;
  idMal?: number;
  alId?: number;
};

// ---- traduções

const GENRE_PT: Record<string, string> = {
  Action: 'Acção', Adventure: 'Aventura', Comedy: 'Comédia', Drama: 'Drama', Ecchi: 'Ecchi', Fantasy: 'Fantasia', Horror: 'Terror',
  'Mahou Shoujo': 'Raparigas mágicas', Mecha: 'Robôs gigantes', Music: 'Música', Mystery: 'Mistério', Psychological: 'Psicológico',
  Romance: 'Romance', 'Sci-Fi': 'Ficção científica', 'Science Fiction': 'Ficção científica', 'Slice of Life': 'Quotidiano', Sports: 'Desporto',
  Supernatural: 'Sobrenatural', Thriller: 'Suspense', Suspense: 'Suspense', 'Award Winning': 'Premiado', 'Avant Garde': 'Vanguarda',
  Gourmet: 'Gastronomia', 'Boys Love': 'Romance entre rapazes', 'Girls Love': 'Romance entre raparigas', School: 'Escola', Historical: 'Histórico',
  Military: 'Militar', Isekai: 'Outro mundo', Martial: 'Artes marciais', 'Martial Arts': 'Artes marciais', Parody: 'Paródia', Samurai: 'Samurais',
  Space: 'Espaço', 'Super Power': 'Superpoderes', Vampire: 'Vampiros', Detective: 'Detectives', Mythology: 'Mitologia', Kids: 'Infantil',
  Family: 'Família', Shounen: 'Shounen', Shoujo: 'Shoujo', Seinen: 'Seinen', Josei: 'Josei', Comic: 'Banda desenhada', Crime: 'Crime',
  Tragedy: 'Tragédia', Medical: 'Medicina', Magic: 'Magia', Cooking: 'Culinária', Philosophical: 'Filosófico', Survival: 'Sobrevivência',
  'Time Travel': 'Viagens no tempo', Zombies: 'Zombies', Monsters: 'Monstros', Superhero: 'Super-heróis', Reincarnation: 'Reencarnação',
  Video: 'Videojogos', 'Video Games': 'Videojogos', Villainess: 'Vilã', Wuxia: 'Wuxia', 'Office Workers': 'Escritório', Delinquents: 'Delinquentes',
};
const ADULT = /hentai|erotica|adult cast|sexual violence/i;
export const genrePt = (g: string) => GENRE_PT[g] ?? g;
const genres = (list: (string | undefined | null)[]) => [...new Set(list.filter((g): g is string => !!g && !ADULT.test(g)).map(genrePt))];

const FORMAT_PT: Record<string, string> = {
  TV: 'Série de TV', TV_SHORT: 'Episódios curtos', MOVIE: 'Filme', Movie: 'Filme', SPECIAL: 'Especial', Special: 'Especial', OVA: 'OVA', ONA: 'Episódios na internet',
  MUSIC: 'Vídeo musical', Music: 'Vídeo musical', MANGA: 'Manga', Manga: 'Manga', NOVEL: 'Romance ligeiro', 'Light Novel': 'Romance ligeiro', ONE_SHOT: 'Volume único',
  'One-shot': 'Volume único', Manhwa: 'Manhwa', Manhua: 'Manhua', movie: 'Filme', special: 'Especial', ova: 'OVA', ona: 'Episódios na internet', music: 'Vídeo musical',
  'TV Special': 'Especial', CM: 'Anúncio', PV: 'Apresentação',
};
const formatPt = (f?: string | null) => (f ? FORMAT_PT[f] ?? f : undefined);

function statusPt(s: string | null | undefined, kind: Kind) {
  if (!s) return undefined;
  const k = s.toLowerCase();
  if (/not.?yet|upcoming|tba|unreleased/.test(k)) return 'Por estrear';
  if (/releasing|airing|current|publishing|ongoing/.test(k) && !/finished/.test(k)) return kind === 'anime' ? 'Em exibição' : 'Em publicação';
  if (/finished|completed/.test(k)) return 'Terminado';
  if (/cancel/.test(k)) return 'Cancelado';
  if (/hiatus|discontinued/.test(k)) return 'Em pausa';
  return undefined;
}

export type Season = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';
export const SEASON_PT: Record<Season, string> = { WINTER: 'Inverno', SPRING: 'Primavera', SUMMER: 'Verão', FALL: 'Outono' };
const seasonPt = (s?: string | null) => (s ? SEASON_PT[s.toUpperCase() as Season] : undefined);
/** Temporada actual do calendário japonês de estreias. */
export function currentSeason(d = new Date()): { season: Season; year: number } {
  const m = d.getMonth();
  return { season: m < 3 ? 'WINTER' : m < 6 ? 'SPRING' : m < 9 ? 'SUMMER' : 'FALL', year: d.getFullYear() };
}
export function shiftSeason(s: { season: Season; year: number }, by: number) {
  const order: Season[] = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
  let i = order.indexOf(s.season) + by, y = s.year;
  while (i < 0) { i += 4; y--; }
  while (i > 3) { i -= 4; y++; }
  return { season: order[i], year: y };
}

const cleanSynopsis = (s?: string | null) => {
  const t = plain(s).replace(/\[(Written by|Source:)[^\]]*\]/gi, '').replace(/\(Source:[^)]*\)/gi, '').trim();
  return t || undefined;
};

// ---- AniList

const AL = 'https://graphql.anilist.co';
const alSpace = spacer(700);
const alPause = cooldown('AniList');

const FIELDS = `id idMal type isAdult title { romaji english native userPreferred } coverImage { extraLarge large } bannerImage format status episodes chapters volumes duration season seasonYear averageScore meanScore genres siteUrl startDate { year } studios(isMain: true) { nodes { name } } nextAiringEpisode { episode airingAt }`;
const DETAIL = `${FIELDS} description(asHtml: false) externalLinks { site url type language isDisabled }`;

type AlMedia = {
  id: number; idMal?: number | null; type: 'ANIME' | 'MANGA'; isAdult?: boolean;
  title: { romaji?: string; english?: string | null; native?: string | null; userPreferred?: string };
  coverImage?: { extraLarge?: string; large?: string }; bannerImage?: string | null; format?: string | null; status?: string | null;
  episodes?: number | null; chapters?: number | null; volumes?: number | null; duration?: number | null; season?: string | null; seasonYear?: number | null;
  averageScore?: number | null; meanScore?: number | null; genres?: string[]; siteUrl?: string; startDate?: { year?: number | null };
  studios?: { nodes?: { name: string }[] }; nextAiringEpisode?: { episode: number; airingAt: number } | null;
  description?: string | null; externalLinks?: { site: string; url: string; type?: string; language?: string | null; isDisabled?: boolean }[];
};

async function gql<T>(query: string, variables: Record<string, unknown>, ttlMs: number): Promise<T> {
  const key = `anilist:${query.length}:${hash(query + JSON.stringify(variables))}`;
  return cached(key, ttlMs, async () => {
    alPause.check();
    try {
      const r = await alSpace(() => getJson<{ data?: T; errors?: { message: string; status?: number }[] }>(AL, { method: 'POST', body: { query, variables }, ttlMs: 0, timeoutMs: 15000 }));
      if (!r.data) throw new HttpError(r.errors?.[0]?.status === 404 ? 'O AniList não encontrou esta ficha.' : 'O AniList devolveu uma resposta incompleta.', r.errors?.[0]?.status);
      return r.data;
    } catch (e) {
      alPause.hit(e);
      throw e;
    }
  });
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const LINK_LANG: Record<string, string> = { English: 'inglês', Japanese: 'japonês', Portuguese: 'português', Spanish: 'espanhol', French: 'francês', German: 'alemão', Italian: 'italiano', Korean: 'coreano', Chinese: 'chinês' };

function fromAl(m: AlMedia): Media {
  const kind: Kind = m.type === 'MANGA' ? 'manga' : 'anime';
  const ext = (m.externalLinks ?? []).filter((l) => l?.url?.startsWith('https://') && !l.isDisabled);
  const toLink = (l: { site: string; url: string; language?: string | null }) => ({ site: l.site, url: l.url, lang: l.language ? LINK_LANG[l.language] ?? l.language : undefined });
  return {
    id: `al:${m.id}`, src: 'al', kind, alId: m.id, idMal: m.idMal ?? undefined,
    title: m.title.userPreferred || m.title.romaji || m.title.english || 'Sem título', native: m.title.native ?? undefined,
    altTitles: [m.title.english, m.title.romaji].filter((t): t is string => !!t),
    cover: m.coverImage?.extraLarge || m.coverImage?.large, banner: m.bannerImage ?? undefined,
    year: m.seasonYear ?? m.startDate?.year ?? undefined, season: seasonPt(m.season), format: formatPt(m.format), status: statusPt(m.status, kind),
    episodes: m.episodes ?? undefined, chapters: m.chapters ?? undefined, volumes: m.volumes ?? undefined, duration: m.duration ?? undefined,
    score: m.averageScore ?? m.meanScore ?? undefined, genres: genres(m.genres ?? []), studios: (m.studios?.nodes ?? []).map((s) => s.name),
    synopsis: cleanSynopsis(m.description), site: m.siteUrl,
    streaming: ext.filter((l) => l.type === 'STREAMING').map(toLink),
    links: ext.filter((l) => l.type !== 'STREAMING' && l.type !== 'SOCIAL').map(toLink),
    next: m.nextAiringEpisode ? { episode: m.nextAiringEpisode.episode, at: m.nextAiringEpisode.airingAt * 1000 } : undefined,
  };
}

const safe = (list: (AlMedia | null)[]) => list.filter((m): m is AlMedia => !!m && !m.isAdult).map(fromAl);
const TYPE = (k: Kind) => (k === 'anime' ? 'ANIME' : 'MANGA');
const H = 3600000;

export async function alSeason(season: Season, year: number, page = 1): Promise<Media[]> {
  const q = `query ($season: MediaSeason, $year: Int, $page: Int) { Page(page: $page, perPage: 40) { media(season: $season, seasonYear: $year, type: ANIME, isAdult: false, sort: [POPULARITY_DESC]) { ${FIELDS} } } }`;
  const r = await gql<{ Page: { media: AlMedia[] } }>(q, { season, year, page }, 6 * H);
  return safe(r.Page.media);
}

export async function alSorted(kind: Kind, sort: 'TRENDING_DESC' | 'SCORE_DESC' | 'POPULARITY_DESC'): Promise<Media[]> {
  const q = `query ($type: MediaType, $sort: [MediaSort]) { Page(page: 1, perPage: 40) { media(type: $type, isAdult: false, sort: $sort) { ${FIELDS} } } }`;
  const r = await gql<{ Page: { media: AlMedia[] } }>(q, { type: TYPE(kind), sort: [sort] }, sort === 'TRENDING_DESC' ? 2 * H : 12 * H);
  return safe(r.Page.media);
}

export async function alSearch(kind: Kind, term: string): Promise<Media[]> {
  const q = `query ($type: MediaType, $search: String) { Page(page: 1, perPage: 30) { media(type: $type, search: $search, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { ${FIELDS} } } }`;
  const r = await gql<{ Page: { media: AlMedia[] } }>(q, { type: TYPE(kind), search: term }, 6 * H);
  return safe(r.Page.media);
}

export async function alDetail(id: number): Promise<Media> {
  const q = `query ($id: Int) { Media(id: $id) { ${DETAIL} } }`;
  const r = await gql<{ Media: AlMedia | null }>(q, { id }, 6 * H);
  if (!r.Media || r.Media.isAdult) throw new HttpError('Esta ficha não está disponível.', 404);
  return fromAl(r.Media);
}

export type Airing = { id: string; episode: number; at: number; media: Media };
export async function alSchedule(fromSec: number, toSec: number): Promise<Airing[]> {
  const q = `query ($from: Int, $to: Int, $page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: [TIME]) { id episode airingAt media { ${FIELDS} } } } }`;
  const out: Airing[] = [];
  for (let page = 1; page <= 4; page++) {
    const r = await gql<{ Page: { pageInfo: { hasNextPage: boolean }; airingSchedules: { id: number; episode: number; airingAt: number; media: AlMedia | null }[] } }>(q, { from: fromSec, to: toSec, page }, H);
    for (const a of r.Page.airingSchedules) {
      if (a.media && !a.media.isAdult) out.push({ id: String(a.id), episode: a.episode, at: a.airingAt * 1000, media: fromAl(a.media) });
    }
    if (!r.Page.pageInfo.hasNextPage) break;
  }
  return out;
}

// ---- Jikan (MyAnimeList)

const JK = 'https://api.jikan.moe/v4';
const jkSpace = spacer(1100);
const jkPause = cooldown('Jikan');

export type JkItem = {
  mal_id: number; url?: string; title: string; title_english?: string | null; title_japanese?: string | null;
  images?: { jpg?: { large_image_url?: string; image_url?: string } }; type?: string | null; status?: string | null;
  episodes?: number | null; chapters?: number | null; volumes?: number | null; score?: number | null; synopsis?: string | null;
  year?: number | null; season?: string | null; aired?: { prop?: { from?: { year?: number | null } } }; published?: { prop?: { from?: { year?: number | null } } };
  genres?: { name: string }[]; themes?: { name: string }[]; demographics?: { name: string }[]; explicit_genres?: { name: string }[];
  studios?: { name: string }[]; streaming?: { name: string; url: string }[]; external?: { name: string; url: string }[]; rating?: string | null;
};

/** Pedido à Jikan com o espaçamento e a pausa que a API pede (3 por segundo, 60 por minuto). */
export async function jikan<T>(path: string, ttlMs: number): Promise<T> {
  return cached(`jikan:${path}`, ttlMs, async () => {
    jkPause.check();
    try {
      return await jkSpace(() => getJson<T>(`${JK}${path}`, { ttlMs: 0, timeoutMs: 15000 }));
    } catch (e) {
      jkPause.hit(e, 30000);
      throw e;
    }
  });
}

export function fromJk(m: JkItem, kind: Kind): Media | null {
  if ((m.explicit_genres ?? []).length || /^Rx/.test(m.rating ?? '')) return null;
  return {
    id: `mal:${kind}:${m.mal_id}`, src: 'mal', kind, idMal: m.mal_id, title: m.title, native: m.title_japanese ?? undefined,
    altTitles: m.title_english ? [m.title_english] : undefined,
    cover: m.images?.jpg?.large_image_url || m.images?.jpg?.image_url, year: m.year ?? m.aired?.prop?.from?.year ?? m.published?.prop?.from?.year ?? undefined,
    season: seasonPt(m.season), format: formatPt(m.type), status: statusPt(m.status, kind), episodes: m.episodes ?? undefined,
    chapters: m.chapters ?? undefined, volumes: m.volumes ?? undefined, score: m.score ? Math.round(m.score * 10) : undefined,
    genres: genres([...(m.genres ?? []), ...(m.themes ?? []), ...(m.demographics ?? [])].map((g) => g.name)), studios: (m.studios ?? []).map((s) => s.name),
    synopsis: cleanSynopsis(m.synopsis), site: m.url,
    streaming: (m.streaming ?? []).filter((s) => s.url?.startsWith('https://')).map((s) => ({ site: s.name, url: s.url })),
    links: (m.external ?? []).filter((s) => s.url?.startsWith('https://')).map((s) => ({ site: s.name, url: s.url })),
  };
}
export const jkList = (list: JkItem[] | undefined, kind: Kind) => (list ?? []).map((m) => fromJk(m, kind)).filter((m): m is Media => !!m);

export async function jkTop(kind: Kind, filter?: 'airing' | 'bypopularity' | 'publishing'): Promise<Media[]> {
  const r = await jikan<{ data?: JkItem[] }>(`/top/${kind}?${qs({ limit: 25, sfw: 'true', filter })}`, 12 * H);
  return jkList(r.data, kind);
}
export async function jkSeasonNow(): Promise<Media[]> {
  const r = await jikan<{ data?: JkItem[] }>(`/seasons/now?${qs({ limit: 25, sfw: 'true' })}`, 6 * H);
  return jkList(r.data, 'anime');
}
export async function jkSearch(kind: Kind, term: string): Promise<Media[]> {
  const r = await jikan<{ data?: JkItem[] }>(`/${kind}?${qs({ q: term, limit: 20, sfw: 'true', order_by: 'popularity' })}`, 6 * H);
  return jkList(r.data, kind);
}
export async function jkDetail(kind: Kind, id: number): Promise<Media> {
  const r = await jikan<{ data?: JkItem }>(`/${kind}/${id}/full`, 6 * H);
  const m = r.data ? fromJk(r.data, kind) : null;
  if (!m) throw new HttpError('Esta ficha não está disponível.', 404);
  return m;
}

// ---- Kitsu (recurso de pesquisa de anime)

type KtItem = { id: string; attributes: { canonicalTitle: string; titles?: Record<string, string>; synopsis?: string | null; averageRating?: string | null; episodeCount?: number | null; subtype?: string | null; status?: string | null; startDate?: string | null; posterImage?: { large?: string; medium?: string } | null; nsfw?: boolean } };

function fromKt(m: KtItem): Media | null {
  const a = m.attributes;
  if (a.nsfw) return null;
  return {
    id: `kt:${m.id}`, src: 'kt', kind: 'anime', title: a.canonicalTitle, native: a.titles?.ja_jp, cover: a.posterImage?.large || a.posterImage?.medium,
    year: a.startDate ? parseInt(a.startDate.slice(0, 4), 10) || undefined : undefined, format: formatPt(a.subtype), status: statusPt(a.status, 'anime'),
    episodes: a.episodeCount ?? undefined, score: a.averageRating ? Math.round(parseFloat(a.averageRating)) : undefined, genres: [], studios: [],
    synopsis: cleanSynopsis(a.synopsis), site: `https://kitsu.app/anime/${m.id}`, streaming: [], links: [],
  };
}
const KT_HEAD = { Accept: 'application/vnd.api+json' };
export async function ktSearch(term: string): Promise<Media[]> {
  const url = `https://kitsu.io/api/edge/anime?${qs({ 'filter[text]': term, 'page[limit]': 20 })}`;
  const r = await cached(`kitsu:${url}`, 6 * H, () => getJson<{ data?: KtItem[] }>(url, { ttlMs: 0, timeoutMs: 15000, headers: KT_HEAD }));
  return (r.data ?? []).map(fromKt).filter((m): m is Media => !!m);
}
export async function ktDetail(id: string): Promise<Media> {
  const url = `https://kitsu.io/api/edge/anime/${encodeURIComponent(id)}`;
  const r = await cached(`kitsu:${url}`, 6 * H, () => getJson<{ data?: KtItem }>(url, { ttlMs: 0, timeoutMs: 15000, headers: KT_HEAD }));
  const m = r.data ? fromKt(r.data) : null;
  if (!m) throw new HttpError('Esta ficha não está disponível.', 404);
  return m;
}

// ---- MangaDex (só metadados e ligações oficiais)

const MD = 'https://api.mangadex.org';
const mdSpace = spacer(250);
type MdManga = {
  id: string;
  attributes: {
    title: Record<string, string>; altTitles?: Record<string, string>[]; description?: Record<string, string>; status?: string | null; year?: number | null;
    contentRating?: string; tags?: { attributes: { name: Record<string, string>; group: string } }[]; links?: Record<string, string> | null;
    lastChapter?: string | null; lastVolume?: string | null; publicationDemographic?: string | null;
  };
  relationships?: { type: string; attributes?: { fileName?: string; name?: string } }[];
};

/** Ligações oficiais que o MangaDex guarda, com nome legível. Só as que levam a edições oficiais ou fichas. */
function mdLinks(l: Record<string, string> | null | undefined): { official: LinkItem[]; info: LinkItem[]; alId?: number } {
  const official: LinkItem[] = [], info: LinkItem[] = [];
  if (!l) return { official, info };
  const add = (to: LinkItem[], site: string, url?: string) => { if (url?.startsWith('https://')) to.push({ site, url }); };
  add(official, 'Edição oficial em inglês', l.engtl);
  add(official, 'Edição original oficial', l.raw);
  add(official, 'BookWalker', l.bw ? `https://bookwalker.jp/${l.bw.replace(/^\/+/, '')}` : undefined);
  add(official, 'Amazon', l.amz);
  add(official, 'eBookJapan', l.ebj);
  add(official, 'CDJapan', l.cdj);
  add(info, 'AniList', l.al ? `https://anilist.co/manga/${l.al}` : undefined);
  add(info, 'MyAnimeList', l.mal ? `https://myanimelist.net/manga/${l.mal}` : undefined);
  add(info, 'MangaUpdates', l.mu ? `https://www.mangaupdates.com/series.html?id=${l.mu}` : undefined);
  return { official, info, alId: l.al ? parseInt(l.al, 10) || undefined : undefined };
}

function fromMd(m: MdManga): Media | null {
  const a = m.attributes;
  if (a.contentRating && !['safe', 'suggestive'].includes(a.contentRating)) return null;
  const title = a.title.en ?? a.title['ja-ro'] ?? Object.values(a.title)[0] ?? 'Sem título';
  const native = a.altTitles?.find((t) => t.ja)?.ja;
  const file = m.relationships?.find((r) => r.type === 'cover_art')?.attributes?.fileName;
  const links = mdLinks(a.links);
  const desc = a.description?.['pt-br'] ?? a.description?.pt ?? a.description?.en;
  return {
    id: `md:${m.id}`, src: 'md', kind: 'manga', title, native, alId: links.alId,
    cover: file ? `https://uploads.mangadex.org/covers/${m.id}/${file}.512.jpg` : undefined, year: a.year ?? undefined,
    status: statusPt(a.status, 'manga'), format: 'Manga', chapters: a.lastChapter ? parseInt(a.lastChapter, 10) || undefined : undefined,
    volumes: a.lastVolume ? parseInt(a.lastVolume, 10) || undefined : undefined,
    genres: genres((a.tags ?? []).filter((t) => t.attributes.group === 'genre' || t.attributes.group === 'theme').map((t) => t.attributes.name.en)),
    studios: (m.relationships ?? []).filter((r) => r.type === 'author').map((r) => r.attributes?.name ?? '').filter(Boolean),
    synopsis: cleanSynopsis(desc?.replace(/---[\s\S]*$/, '')), site: `https://mangadex.org/title/${m.id}`, streaming: links.official, links: links.info,
  };
}

const mdQuery = (p: Record<string, string | number>) => `${qs(p)}&includes[]=cover_art&includes[]=author&contentRating[]=safe&contentRating[]=suggestive`;
async function mangadex<T>(path: string): Promise<T> {
  return cached(`mangadex:${path}`, 6 * H, () => mdSpace(() => getJson<T>(`${MD}${path}`, { ttlMs: 0, timeoutMs: 15000 })));
}
export async function mdSearch(term: string): Promise<Media[]> {
  const r = await mangadex<{ data?: MdManga[] }>(`/manga?${mdQuery({ title: term, limit: 20, 'order[relevance]': 'desc' })}`);
  return (r.data ?? []).map(fromMd).filter((m): m is Media => !!m);
}
export async function mdDetail(id: string): Promise<Media> {
  const r = await mangadex<{ data?: MdManga }>(`/manga/${encodeURIComponent(id)}?includes[]=cover_art&includes[]=author`);
  const m = r.data ? fromMd(r.data) : null;
  if (!m) throw new HttpError('Esta ficha não está disponível.', 404);
  return m;
}
/** Procura no MangaDex a mesma obra de uma ficha do AniList, para mostrar as ligações oficiais de leitura. */
export async function mdOfficialFor(m: Media): Promise<LinkItem[]> {
  const list = await mdSearch(m.title);
  const same = list.find((x) => m.alId && x.alId === m.alId) ?? list.find((x) => x.title.toLowerCase() === m.title.toLowerCase());
  return same?.streaming ?? [];
}

// ---- operações com recurso automático

/** Tenta cada fonte por ordem e devolve a primeira que responder. Se todas falharem, mostra o primeiro erro. */
async function firstOf<T>(...steps: (() => Promise<T>)[]): Promise<T> {
  let first: unknown;
  for (const s of steps) {
    try { return await s(); } catch (e) { first ??= e; }
  }
  throw first instanceof Error ? first : new HttpError('Nenhuma fonte respondeu.');
}

export const seasonal = (season: Season, year: number) => {
  const now = currentSeason();
  return firstOf(() => alSeason(season, year), ...(season === now.season && year === now.year ? [jkSeasonNow] : []));
};
export const trending = (kind: Kind) => firstOf(() => alSorted(kind, 'TRENDING_DESC'), () => jkTop(kind, kind === 'anime' ? 'airing' : 'publishing'));
export const topList = (kind: Kind) => firstOf(() => jkTop(kind), () => alSorted(kind, 'SCORE_DESC'));
export const search = (kind: Kind, term: string) => firstOf(
  () => alSearch(kind, term), () => jkSearch(kind, term), () => (kind === 'anime' ? ktSearch(term) : mdSearch(term)),
);

export function detail(id: string): Promise<Media> {
  const [src, a, b] = id.split(':');
  if (src === 'al') return alDetail(parseInt(a, 10));
  if (src === 'mal') return jkDetail(a === 'manga' ? 'manga' : 'anime', parseInt(b, 10));
  if (src === 'kt') return ktDetail(a);
  if (src === 'md') return mdDetail(a);
  return Promise.reject(new HttpError('Ficha desconhecida.'));
}
