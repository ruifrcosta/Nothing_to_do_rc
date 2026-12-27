import { getJson, HttpError, qs } from '@nothing/core/http';
import { save } from '@nothing/core/storage';
import { secretLoad, secretSave } from '@nothing/core/security';

/*
 * Fontes de filmes e séries do NOTHING. Todas legais:
 * Internet Archive (domínio público e Creative Commons), Wikimedia Commons (licenças livres),
 * NASA Image and Video Library (domínio público), filmes abertos da Blender (Creative Commons,
 * ficheiros servidos pelo Commons), TVmaze (CC BY-SA) e TMDB (opcional, chave do utilizador).
 */

export type VideoSourceId = 'ia' | 'commons' | 'nasa';

/** Item de lista comum a todas as fontes de vídeo reproduzível. */
export type VideoItem = { src: VideoSourceId; id: string; title: string; year?: string; thumb?: string; licence?: string; tags?: string[]; date?: string; duration?: number };

/** Tudo o que o ecrã do filme precisa para reproduzir. */
export type FilmData = {
  uri: string; title: string; description: string; licence: string; year: string; duration: number;
  english: boolean; subjects: string[]; page: string; sourceName: string; thumb?: string;
};

// ---- utilidades de texto

const strip = (h?: string) => (h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
export const stripHtml = strip;

/** Verifica se um texto parece estar em inglês (palavras frequentes de cada língua). */
export function looksEnglish(text: string) {
  const en = (text.match(/\b(the|and|of|with|is|his|her|in|to|from|who|this)\b/gi) ?? []).length;
  const pt = (text.match(/\b(o|os|as|de|do|da|que|com|não|uma|um|para|em)\b/gi) ?? []).length;
  return en >= 3 && en > pt;
}

/** "1:23:45", "83 min" ou segundos: devolve segundos. */
export function seconds(v?: string | number): number {
  if (v == null) return 0;
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?/);
  if (parts) return parts[3] != null ? Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) : Number(parts[1]) * 60 + Number(parts[2]);
  const min = s.match(/(\d+)\s*min/i);
  return min ? Number(min[1]) * 60 : 0;
}

export const licenceLabel = (url?: string) => (/publicdomain|cc0|public domain/i.test(url ?? '') ? 'Domínio público' : /creativecommons|cc[- ]by/i.test(url ?? '') ? 'Creative Commons' : '');

const SUBJECT: Record<string, string> = {
  comedy: 'Comédia', horror: 'Terror', drama: 'Drama', western: 'Western', 'film noir': 'Film noir', noir: 'Film noir', 'science fiction': 'Ficção científica',
  'sci-fi': 'Ficção científica', scifi: 'Ficção científica', mystery: 'Mistério', crime: 'Crime', war: 'Guerra', romance: 'Romance', adventure: 'Aventura',
  animation: 'Animação', cartoon: 'Animação', cartoons: 'Animação', silent: 'Cinema mudo', 'silent film': 'Cinema mudo', thriller: 'Suspense', musical: 'Musical',
  documentary: 'Documentário', action: 'Acção', family: 'Família', fantasy: 'Fantasia', 'martial arts': 'Artes marciais', biography: 'Biografia', history: 'História',
  'short film': 'Curta-metragem', short: 'Curta-metragem', space: 'Espaço', science: 'Ciência', nature: 'Natureza',
};
export const subjects = (s?: string | string[]) => {
  const list = (Array.isArray(s) ? s : s ? s.split(/[;,]/) : []).map((x) => SUBJECT[String(x).trim().toLowerCase()]).filter((x): x is string => !!x);
  return [...new Set(list)];
};

const clean = (t: string) => t.replace(/[()":\[\]{}^~*?\\/]/g, ' ').replace(/\s+/g, ' ').trim();

// ---- Internet Archive

const IA = 'https://archive.org';
const COLLECTIONS = 'feature_films OR short_films OR moviesandfilms OR animationandcartoons OR Comedy_Films OR SciFi_Horror OR Film_Noir OR silent_films';
type IADoc = { identifier: string; title: string; year?: string | number; licenseurl?: string; subject?: string | string[]; addeddate?: string; runtime?: string | string[] };

export const IA_ORDERS = [
  { id: 'recentes', label: 'Mais recentes' },
  { id: 'chegados', label: 'Acabados de chegar' },
  { id: 'vistos', label: 'Mais vistos' },
] as const;
export type IAOrder = (typeof IA_ORDERS)[number]['id'];

export const FILM_GENRES: { id: string; label: string }[] = [
  { id: '', label: 'Todos' },
  { id: 'animation', label: 'Animação' },
  { id: 'documentary', label: 'Documentário' },
  { id: 'short film', label: 'Curtas' },
  { id: 'comedy', label: 'Comédia' },
  { id: 'drama', label: 'Drama' },
  { id: 'science fiction', label: 'Ficção científica' },
  { id: 'horror', label: 'Terror' },
  { id: 'mystery', label: 'Mistério' },
  { id: 'western', label: 'Western' },
  { id: 'film noir', label: 'Film noir' },
];

export const iaThumb = (id: string) => `${IA}/services/img/${encodeURIComponent(id)}`;
export const iaPage = (id: string) => `${IA}/details/${encodeURIComponent(id)}`;

/** Décadas para o filtro de ano. "antigos" é tudo antes de 1990. */
export const DECADES: { id: string; label: string; from?: number; to?: number }[] = [
  { id: '', label: 'Qualquer ano' },
  { id: '2020', label: 'Anos 2020', from: 2020, to: 2100 },
  { id: '2010', label: 'Anos 2010', from: 2010, to: 2019 },
  { id: '2000', label: 'Anos 2000', from: 2000, to: 2009 },
  { id: '1990', label: 'Anos 90', from: 1990, to: 1999 },
  { id: 'antigos', label: 'Antes de 1990', from: 1800, to: 1989 },
];

/** Filtro de duração, em minutos. */
export const DURATIONS: { id: string; label: string; min?: number; max?: number }[] = [
  { id: '', label: 'Qualquer duração' },
  { id: 'curta', label: 'Até 40 min', max: 40 },
  { id: 'media', label: '40 a 90 min', min: 40, max: 90 },
  { id: 'longa', label: 'Mais de 90 min', min: 90 },
];

/** Aplica o filtro de duração. Sem duração conhecida, o item só fica quando o filtro está desligado. */
export function byDuration<T extends { duration?: number }>(list: T[], id: string): T[] {
  const d = DURATIONS.find((x) => x.id === id);
  if (!d || !id) return list;
  return list.filter((x) => {
    const m = (x.duration ?? 0) / 60;
    if (!m) return false;
    return (d.min == null || m >= d.min) && (d.max == null || m <= d.max);
  });
}

/** Aplica o filtro de década a qualquer lista com ano. */
export function byDecade<T extends { year?: string }>(list: T[], id: string): T[] {
  const d = DECADES.find((x) => x.id === id);
  if (!d || !id) return list;
  return list.filter((x) => { const y = Number(x.year); return y >= (d.from ?? 0) && y <= (d.to ?? 9999); });
}

export const filmsUrl = (term = '', genre = '', order: IAOrder = 'recentes', decade = '') => {
  const dec = DECADES.find((d) => d.id === decade && d.id);
  const recent = order === 'recentes' && !term && !dec;
  const sort = order === 'vistos' ? 'downloads desc' : order === 'chegados' ? 'addeddate desc' : 'year desc';
  return `${IA}/advancedsearch.php?${qs({
    q: `collection:(${COLLECTIONS}) AND mediatype:(movies) AND (licenseurl:*publicdomain* OR licenseurl:*creativecommons*)${recent ? ' AND year:[1990 TO 2100]' : ''}${dec ? ` AND year:[${dec.from} TO ${dec.to}]` : ''}${genre ? ` AND subject:("${genre}")` : ''}${term ? ` AND title:(${clean(term)})` : ''}`,
    'fl[]': 'identifier', rows: 50, output: 'json', 'sort[]': sort,
  })}&fl[]=title&fl[]=year&fl[]=licenseurl&fl[]=subject&fl[]=addeddate&fl[]=runtime`;
};

export async function searchFilms(term = '', genre = '', order: IAOrder = 'recentes', decade = ''): Promise<VideoItem[]> {
  const run = async (o: IAOrder) => {
    const res = await getJson<{ response?: { docs?: IADoc[] } }>(filmsUrl(term, genre, o, decade), { ttlMs: 60 * 60000, timeoutMs: 20000 });
    return (res.response?.docs ?? []).filter((d) => d?.identifier).map((d): VideoItem => ({
      src: 'ia', id: d.identifier, title: String(Array.isArray(d.title) ? d.title[0] : d.title ?? d.identifier), year: d.year ? String(d.year).slice(0, 4) : undefined,
      thumb: iaThumb(d.identifier), licence: licenceLabel(d.licenseurl), tags: subjects(d.subject), date: d.addeddate,
      duration: seconds(Array.isArray(d.runtime) ? d.runtime[0] : d.runtime) || undefined,
    }));
  };
  const list = await run(order);
  // Poucos filmes livres recentes num género: mostra os mais vistos em vez de uma lista vazia.
  if (!list.length && order === 'recentes') return run('vistos');
  return list;
}

async function iaFilm(id: string): Promise<FilmData> {
  const meta = await getJson<{ files?: { name: string; format?: string; length?: string }[]; metadata?: any }>(`${IA}/metadata/${encodeURIComponent(id)}`, { ttlMs: 24 * 3600000, timeoutMs: 20000 });
  const files = meta.files ?? [];
  const md = meta.metadata ?? {};
  const file = files.find((f) => /h\.264|mpeg4/i.test(f.format ?? '') && /\.mp4$/i.test(f.name)) ?? files.find((f) => /\.mp4$/i.test(f.name));
  if (!file) throw new HttpError('Este filme não tem versão MP4 para reproduzir aqui.');
  const desc = strip(String(Array.isArray(md.description) ? md.description[0] : md.description ?? '')).slice(0, 700);
  const language = String(Array.isArray(md.language) ? md.language[0] : md.language ?? '').toLowerCase();
  return {
    uri: `${IA}/download/${encodeURIComponent(id)}/${encodeURIComponent(file.name)}`,
    title: String(md.title ?? id),
    description: desc,
    licence: licenceLabel(md.licenseurl) || 'Ver a página do item',
    year: String(md.year ?? md.date ?? '').slice(0, 4),
    duration: seconds(md.runtime) || seconds(file.length),
    english: !!desc && (/^(en|eng|english)/.test(language) || (!/^(pt|por|portug)/.test(language) && looksEnglish(desc))),
    subjects: subjects(md.subject),
    page: iaPage(id),
    sourceName: 'Internet Archive',
    thumb: iaThumb(id),
  };
}

// ---- Wikimedia Commons: vídeos com licença livre

const COMMONS = 'https://commons.wikimedia.org/w/api.php';
type CommonsPage = {
  pageid: number; title: string;
  videoinfo?: { url?: string; mime?: string; size?: number; duration?: number; thumburl?: string; descriptionurl?: string; timestamp?: string;
    derivatives?: { src: string; type?: string; width?: number; height?: number; transcodekey?: string }[];
    extmetadata?: Record<string, { value?: string }> }[];
};

export const commonsUrl = (term: string, sort: 'recentes' | 'relevancia' = 'recentes') => `${COMMONS}?${qs({
  action: 'query', format: 'json', origin: '*', formatversion: 2, generator: 'search', gsrnamespace: 6, gsrlimit: 30,
  gsrsearch: `filetype:video ${term ? clean(term) : ''}`.trim(), gsrsort: term && sort === 'relevancia' ? 'relevance' : 'create_timestamp_desc',
  prop: 'videoinfo', viprop: 'url|mime|size|extmetadata|derivatives|timestamp', viurlwidth: 320, viextmetadatalanguage: 'pt', uselang: 'pt',
})}`;

const meta = (p: CommonsPage, k: string) => strip(p.videoinfo?.[0]?.extmetadata?.[k]?.value);
const licShort = (p: CommonsPage) => { const l = meta(p, 'LicenseShortName'); return /public domain|^pd|cc0|no restrictions/i.test(l) ? 'Domínio público' : /^cc/i.test(l) ? l : l ? 'Licença livre' : ''; };
const fileTitle = (t: string) => t.replace(/^(File|Ficheiro|Arquivo):/i, '').replace(/\.(webm|ogv|ogg|mp4|mpg|mpeg)$/i, '').replace(/[_]+/g, ' ').trim();

/** Escolhe a versão mais segura para o Android: MP4 se houver, senão WebM VP9 até 720p, senão o original WebM. */
function bestCommonsUri(v: NonNullable<CommonsPage['videoinfo']>[number]): string | null {
  const ds = (v.derivatives ?? []).filter((d) => d.src?.startsWith('https://'));
  const mp4 = ds.filter((d) => /mp4/i.test(d.type ?? d.src)).sort((a, b) => (b.height ?? 0) - (a.height ?? 0)).find((d) => (d.height ?? 0) <= 720);
  if (mp4) return mp4.src;
  const webm = ds.filter((d) => /webm/i.test(d.type ?? d.src) && !/vp8/i.test(d.transcodekey ?? '')).sort((a, b) => (b.height ?? 0) - (a.height ?? 0)).find((d) => (d.height ?? 0) <= 720);
  if (webm) return webm.src;
  if (v.url && /\.(webm|mp4)$/i.test(v.url)) return v.url;
  return ds.find((d) => /webm|mp4/i.test(d.type ?? d.src))?.src ?? null;
}

export async function searchCommons(term = '', sort: 'recentes' | 'relevancia' = 'recentes'): Promise<VideoItem[]> {
  const r = await getJson<{ query?: { pages?: CommonsPage[] } }>(commonsUrl(term, sort), { ttlMs: 60 * 60000, timeoutMs: 20000 });
  const pages = (r.query?.pages ?? []).filter((p) => p?.title && p.videoinfo?.[0]);
  const list = pages.map((p): VideoItem => ({
    src: 'commons', id: p.title, title: meta(p, 'ObjectName') || fileTitle(p.title), year: (meta(p, 'DateTimeOriginal') || p.videoinfo?.[0]?.timestamp || '').match(/\d{4}/)?.[0],
    thumb: p.videoinfo?.[0]?.thumburl, licence: licShort(p) || 'Licença livre', date: p.videoinfo?.[0]?.timestamp,
  }));
  return sort === 'recentes' && !term ? list.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))) : list;
}

async function commonsFilm(title: string): Promise<FilmData> {
  const url = `${COMMONS}?${qs({ action: 'query', format: 'json', origin: '*', formatversion: 2, titles: title, prop: 'videoinfo', viprop: 'url|mime|size|extmetadata|derivatives|timestamp', viurlwidth: 640, viextmetadatalanguage: 'pt', uselang: 'pt' })}`;
  const r = await getJson<{ query?: { pages?: CommonsPage[] } }>(url, { ttlMs: 24 * 3600000, timeoutMs: 20000 });
  const p = r.query?.pages?.[0];
  const v = p?.videoinfo?.[0];
  if (!p || !v) throw new HttpError('Este vídeo já não está no Wikimedia Commons.');
  const uri = bestCommonsUri(v);
  if (!uri) throw new HttpError('Este vídeo não tem uma versão que o telefone consiga reproduzir.');
  const desc = meta(p, 'ImageDescription').slice(0, 700);
  return {
    uri, title: meta(p, 'ObjectName') || fileTitle(p.title), description: desc, licence: licShort(p) || 'Licença livre, ver a página',
    year: (meta(p, 'DateTimeOriginal') || v.timestamp || '').match(/\d{4}/)?.[0] ?? '', duration: Number(v.duration) || 0, english: !!desc && looksEnglish(desc),
    subjects: [], page: v.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`, sourceName: 'Wikimedia Commons', thumb: v.thumburl,
  };
}

// ---- NASA Image and Video Library: domínio público

const NASA = 'https://images-api.nasa.gov';
type NasaItem = { href?: string; data?: { nasa_id?: string; title?: string; description?: string; date_created?: string; keywords?: string[] }[]; links?: { href?: string; rel?: string }[] };

export const nasaUrl = (term: string) => `${NASA}/search?${qs({ q: clean(term) || 'space', media_type: 'video', page_size: 40, year_start: term ? undefined : new Date().getFullYear() - 2 })}`;

export async function searchNasa(term = ''): Promise<VideoItem[]> {
  const r = await getJson<{ collection?: { items?: NasaItem[] } }>(nasaUrl(term), { ttlMs: 60 * 60000, timeoutMs: 20000 });
  return (r.collection?.items ?? []).map((it): VideoItem | null => {
    const d = it.data?.[0];
    if (!d?.nasa_id) return null;
    return { src: 'nasa', id: d.nasa_id, title: d.title?.trim() || d.nasa_id, year: d.date_created?.slice(0, 4), thumb: it.links?.find((l) => l.rel === 'preview')?.href?.replace(/^http:/, 'https:'), licence: 'Domínio público', date: d.date_created };
  }).filter((x): x is VideoItem => !!x).sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
}

async function nasaFilm(id: string): Promise<FilmData> {
  const [asset, info] = await Promise.all([
    getJson<{ collection?: { items?: { href?: string }[] } }>(`${NASA}/asset/${encodeURIComponent(id)}`, { ttlMs: 24 * 3600000, timeoutMs: 20000 }),
    getJson<{ collection?: { items?: NasaItem[] } }>(`${NASA}/search?${qs({ nasa_id: id })}`, { ttlMs: 24 * 3600000, timeoutMs: 20000 }).catch(() => null),
  ]);
  const files = (asset.collection?.items ?? []).map((x) => (x.href ?? '').replace(/^http:/, 'https:').replace(/ /g, '%20')).filter((h) => /\.mp4$/i.test(h));
  const uri = files.find((h) => /~mobile\.mp4$/i.test(h)) ?? files.find((h) => /~medium\.mp4$/i.test(h)) ?? files.find((h) => /~small\.mp4$/i.test(h)) ?? files.find((h) => !/~orig/i.test(h)) ?? files[0];
  if (!uri) throw new HttpError('Este vídeo da NASA não tem versão MP4.');
  const item = info?.collection?.items?.[0];
  const d = item?.data?.[0];
  const desc = strip(d?.description).slice(0, 700);
  return {
    uri, title: d?.title ?? id, description: desc, licence: 'Domínio público (NASA)', year: d?.date_created?.slice(0, 4) ?? '', duration: 0,
    english: !!desc && looksEnglish(desc), subjects: ['Espaço'], page: `https://images.nasa.gov/details/${encodeURIComponent(id)}`, sourceName: 'NASA Image and Video Library',
    thumb: item?.links?.find((l) => l.rel === 'preview')?.href?.replace(/^http:/, 'https:'),
  };
}

export async function filmSource(src: VideoSourceId, id: string): Promise<FilmData> {
  if (src === 'commons') return commonsFilm(id);
  if (src === 'nasa') return nasaFilm(id);
  return iaFilm(id);
}

// ---- Filmes abertos da Blender (Creative Commons). O ficheiro vem do Wikimedia Commons, procurado pelo título.

export const BLENDER_FILMS: { title: string; year: string; page: string }[] = [
  { title: 'Wing It!', year: '2023', page: 'https://studio.blender.org/films/' },
  { title: 'Charge', year: '2022', page: 'https://studio.blender.org/films/' },
  { title: 'Sprite Fright', year: '2021', page: 'https://studio.blender.org/films/sprite-fright/' },
  { title: 'Coffee Run', year: '2020', page: 'https://studio.blender.org/films/coffee-run/' },
  { title: 'Spring', year: '2019', page: 'https://studio.blender.org/films/spring' },
  { title: 'Hero', year: '2018', page: 'https://studio.blender.org/films/' },
  { title: 'Agent 327: Operation Barbershop', year: '2017', page: 'https://studio.blender.org/films/' },
  { title: 'Caminandes: Llamigos', year: '2016', page: 'https://studio.blender.org/films/' },
  { title: 'Cosmos Laundromat', year: '2015', page: 'https://studio.blender.org/films/' },
  { title: 'Tears of Steel', year: '2012', page: 'https://studio.blender.org/films/' },
  { title: 'Sintel', year: '2010', page: 'https://studio.blender.org/films/' },
  { title: 'Big Buck Bunny', year: '2008', page: 'https://studio.blender.org/films/' },
  { title: 'Elephants Dream', year: '2006', page: 'https://studio.blender.org/films/' },
];

/** Procura no Commons o ficheiro de vídeo do filme da Blender; devolve o título do ficheiro. */
export async function findBlenderFile(title: string): Promise<string> {
  const list = await searchCommons(`"${title}" Blender`, 'relevancia');
  const hit = list.find((x) => x.title.toLowerCase().includes(title.toLowerCase().split(':')[0])) ?? list[0];
  if (!hit) throw new HttpError('Não encontrei este filme no Wikimedia Commons. Abra a página oficial da Blender.');
  return hit.id;
}

// ---- TVmaze: séries (CC BY-SA)

export type Show = {
  id: number; name: string; genres: string[]; premiered?: string; ended?: string; status?: string; summary?: string; image?: { medium: string; original?: string };
  officialSite?: string; url: string; network?: { name: string }; webChannel?: { name: string }; rating?: { average?: number }; language?: string;
};
export const showsUrl = (q: string) => `https://api.tvmaze.com/search/shows?${qs({ q })}`;
const SHOW_GENRE: Record<string, string> = {
  Drama: 'Drama', Comedy: 'Comédia', Action: 'Acção', Adventure: 'Aventura', Crime: 'Crime', Thriller: 'Suspense', Horror: 'Terror', Romance: 'Romance',
  'Science-Fiction': 'Ficção científica', Fantasy: 'Fantasia', Mystery: 'Mistério', Family: 'Família', Children: 'Infantil', Anime: 'Anime', History: 'História',
  War: 'Guerra', Western: 'Western', Music: 'Música', Sports: 'Desporto', Medical: 'Medicina', Legal: 'Justiça', Supernatural: 'Sobrenatural', Espionage: 'Espionagem',
  Food: 'Culinária', Travel: 'Viagens', Nature: 'Natureza', DIY: 'Faça você mesmo',
};
export const showGenres = (g: string[] = []) => g.map((x) => SHOW_GENRE[x]).filter(Boolean) as string[];

/** Séries a passar primeiro, depois as mais recentes. */
export const byRecent = (a: Show, b: Show) => Number(b.status === 'Running') - Number(a.status === 'Running') || String(b.premiered ?? '').localeCompare(String(a.premiered ?? ''));

export async function searchShows(q: string, sortRecent = false): Promise<Show[]> {
  const r = await getJson<{ show?: Show }[]>(showsUrl(q), { ttlMs: 60 * 60000, timeoutMs: 15000 });
  const list = (Array.isArray(r) ? r : []).map((x) => x.show).filter((s): s is Show => !!s?.id).map((s) => ({ ...s, genres: s.genres ?? [] }));
  return sortRecent ? list.sort(byRecent) : list;
}

/** Elenco principal de uma série no TVmaze. */
export async function showCast(id: number): Promise<Person[]> {
  type C = { person?: { name?: string; image?: { medium?: string } | null }; character?: { name?: string } };
  const r = await getJson<C[]>(`https://api.tvmaze.com/shows/${id}/cast`, { ttlMs: 24 * 3600000, timeoutMs: 15000 });
  return (Array.isArray(r) ? r : []).filter((c) => c?.person?.name).slice(0, 12)
    .map((c) => ({ name: c.person!.name!, role: c.character?.name, photo: c.person?.image?.medium?.replace(/^http:/, 'https:') }));
}

/** Ficha de uma série pelo id, para abrir a partir de "A seguir" sem guardar a série inteira. */
export async function showById(id: number): Promise<Show> {
  const s = await getJson<Show>(`https://api.tvmaze.com/shows/${id}`, { ttlMs: 24 * 3600000, timeoutMs: 15000 });
  if (!s?.id) throw new HttpError('O TVmaze não encontrou esta série.', 404);
  return { ...s, genres: s.genres ?? [] };
}

/** Séries de um género para as filas da página Séries (pesquisa pelo nome do género no TVmaze). */
export const TOPIC_ROWS: { id: string; label: string }[] = [
  { id: 'drama', label: 'Drama' }, { id: 'comedy', label: 'Comédia' }, { id: 'crime', label: 'Crime' }, { id: 'documentary', label: 'Documentário' },
  { id: 'family', label: 'Família' }, { id: 'history', label: 'História' }, { id: 'novela', label: 'Novelas' },
];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const scheduleKey = () => `tvmaze:hoje:${today()}`;

/** Séries com episódios hoje: Portugal, Brasil e serviços de streaming. Sem repetidos, as mais recentes primeiro. */
export async function airingToday(): Promise<Show[]> {
  const date = today();
  type Ep = { show?: Show; _embedded?: { show?: Show } };
  const urls = [
    `https://api.tvmaze.com/schedule?${qs({ country: 'PT', date })}`,
    `https://api.tvmaze.com/schedule?${qs({ country: 'BR', date })}`,
    `https://api.tvmaze.com/schedule/web?${qs({ date })}`,
  ];
  const parts = await Promise.allSettled(urls.map((u) => getJson<Ep[]>(u, { ttlMs: 60 * 60000, timeoutMs: 15000 })));
  if (parts.every((p) => p.status === 'rejected')) throw new HttpError('O TVmaze não respondeu. Tente de novo.');
  const seen = new Map<number, Show>();
  for (const p of parts) {
    if (p.status !== 'fulfilled' || !Array.isArray(p.value)) continue;
    for (const ep of p.value) {
      const s = ep.show ?? ep._embedded?.show;
      if (s?.id && !seen.has(s.id)) seen.set(s.id, { ...s, genres: s.genres ?? [] });
    }
  }
  const out = [...seen.values()].sort(byRecent).slice(0, 60);
  save(`http:GET:${scheduleKey()}`, { at: Date.now(), data: out });
  return out;
}

// ---- TMDB: opcional, com a chave gratuita que o utilizador escreve no telefone

const TMDB = 'https://api.themoviedb.org/3';
export const TMDB_IMG = (path?: string | null, size = 'w342') => (path ? `https://image.tmdb.org/t/p/${size}${path}` : undefined);
const TMDB_KEY = 'streaming:tmdbKey';

let tmdbKeyCache: string | null = null;
export async function getTmdbKey(): Promise<string> {
  if (tmdbKeyCache != null) return tmdbKeyCache;
  tmdbKeyCache = (await secretLoad(TMDB_KEY)).trim();
  return tmdbKeyCache;
}
export async function setTmdbKey(v: string) {
  tmdbKeyCache = v.trim();
  await secretSave(TMDB_KEY, tmdbKeyCache);
}

/** Aceita a chave de API (v3) ou o token de leitura (v4, começa por eyJ). */
async function tmdb<T>(path: string, params: Record<string, string | number | undefined> = {}, keyOverride?: string): Promise<T> {
  const key = keyOverride ?? (await getTmdbKey());
  if (!key) throw new HttpError('Falta a chave do TMDB. Escreva-a nas definições dos Filmes e séries.');
  const bearer = key.startsWith('eyJ');
  const url = `${TMDB}${path}?${qs({ ...params, ...(bearer ? {} : { api_key: key }) })}`;
  try {
    return await getJson<T>(url, { ttlMs: keyOverride ? 0 : 60 * 60000, timeoutMs: 15000, headers: bearer ? { Authorization: `Bearer ${key}` } : undefined });
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) throw new HttpError('O TMDB recusou a chave. Confirme-a nas definições dos Filmes e séries.', 401);
    throw e;
  }
}

export async function testTmdbKey(key: string) {
  await tmdb('/configuration', {}, key.trim());
}

export type TmdbItem = { id: number; type: 'movie' | 'tv'; title: string; original: string; overview: string; poster?: string; backdrop?: string; date?: string; rating?: number };
type TmdbRaw = { id: number; title?: string; name?: string; original_title?: string; original_name?: string; overview?: string; poster_path?: string | null; backdrop_path?: string | null; release_date?: string; first_air_date?: string; vote_average?: number; media_type?: string };

const toItem = (r: TmdbRaw, type: 'movie' | 'tv'): TmdbItem => ({
  id: r.id, type, title: (r.title ?? r.name ?? '').trim(), original: (r.original_title ?? r.original_name ?? '').trim(), overview: (r.overview ?? '').trim(),
  poster: TMDB_IMG(r.poster_path), backdrop: TMDB_IMG(r.backdrop_path, 'w780'), date: r.release_date ?? r.first_air_date, rating: r.vote_average,
});

/** Lista em pt-PT; o que vier sem sinopse é completado com pt-BR. */
async function ptList(path: string, type: 'movie' | 'tv', params: Record<string, string | number | undefined> = {}): Promise<TmdbItem[]> {
  const pt = await tmdb<{ results?: TmdbRaw[] }>(path, { ...params, language: 'pt-PT', region: 'PT' });
  const list = (pt.results ?? []).filter((r) => r?.id).map((r) => toItem(r, (r.media_type === 'tv' || r.media_type === 'movie' ? r.media_type : type)));
  if (list.some((x) => !x.overview)) {
    const br = await tmdb<{ results?: TmdbRaw[] }>(path, { ...params, language: 'pt-BR', region: 'BR' }).catch(() => null);
    const byId = new Map((br?.results ?? []).map((r) => [r.id, r]));
    for (const x of list) {
      const b = byId.get(x.id);
      if (b && !x.overview) x.overview = (b.overview ?? '').trim();
    }
  }
  return list;
}

export const tmdbTrending = (type: 'movie' | 'tv') => ptList(`/trending/${type}/week`, type);
export const tmdbNew = (type: 'movie' | 'tv') => ptList(type === 'movie' ? '/movie/now_playing' : '/tv/on_the_air', type);
export const tmdbSearch = (type: 'movie' | 'tv', q: string) => ptList(`/search/${type}`, type, { query: q });

export type Provider = { name: string; logo?: string; kind: string };
export type WatchRegion = { link?: string; providers: Provider[] };
export type Person = { name: string; role?: string; photo?: string };
export type TmdbDetail = TmdbItem & { genres: string[]; runtime?: number; seasons?: number; homepage?: string; cast: Person[]; regions: Record<'AO' | 'PT' | 'BR', WatchRegion> };

const KIND: Record<string, string> = { free: 'Grátis', ads: 'Com anúncios', flatrate: 'Subscrição', rent: 'Aluguer', buy: 'Compra' };

export async function tmdbDetail(type: 'movie' | 'tv', id: number): Promise<TmdbDetail> {
  type Raw = TmdbRaw & { genres?: { name: string }[]; runtime?: number; number_of_seasons?: number; homepage?: string; credits?: { cast?: { name?: string; character?: string; profile_path?: string | null }[] } };
  const [pt, prov] = await Promise.all([
    tmdb<Raw>(`/${type}/${id}`, { language: 'pt-PT', append_to_response: 'credits' }),
    tmdb<{ results?: Record<string, { link?: string } & Record<string, { provider_name?: string; logo_path?: string }[] | string>> }>(`/${type}/${id}/watch/providers`).catch(() => null),
  ]);
  let overview = (pt.overview ?? '').trim();
  let title = (pt.title ?? pt.name ?? '').trim();
  if (!overview) {
    const br = await tmdb<Raw>(`/${type}/${id}`, { language: 'pt-BR' }).catch(() => null);
    overview = (br?.overview ?? '').trim();
    if (!title) title = (br?.title ?? br?.name ?? '').trim();
  }
  const region = (code: string): WatchRegion => {
    const r = prov?.results?.[code];
    if (!r) return { providers: [] };
    const providers: Provider[] = [];
    for (const k of Object.keys(KIND)) {
      const arr = r[k];
      if (!Array.isArray(arr)) continue;
      for (const p of arr) if (p?.provider_name && !providers.some((x) => x.name === p.provider_name)) providers.push({ name: p.provider_name, logo: TMDB_IMG(p.logo_path, 'w92'), kind: KIND[k] });
    }
    return { link: typeof r.link === 'string' ? r.link : undefined, providers };
  };
  return {
    ...toItem({ ...pt, overview, title: title || pt.title, name: title || pt.name }, type),
    genres: (pt.genres ?? []).map((g) => g.name).filter(Boolean), runtime: pt.runtime, seasons: pt.number_of_seasons, homepage: pt.homepage || undefined,
    cast: (pt.credits?.cast ?? []).filter((c) => c?.name).slice(0, 12).map((c) => ({ name: c.name!, role: c.character || undefined, photo: TMDB_IMG(c.profile_path, 'w185') })),
    regions: { AO: region('AO'), PT: region('PT'), BR: region('BR') },
  };
}

/** Site oficial dos serviços mais comuns em Angola e Portugal. */
const PROVIDER_SITES: [RegExp, string][] = [
  [/netflix/i, 'https://www.netflix.com'],
  [/prime video|amazon/i, 'https://www.primevideo.com'],
  [/disney/i, 'https://www.disneyplus.com'],
  [/apple tv/i, 'https://tv.apple.com'],
  [/hbo|^max\b/i, 'https://www.hbomax.com'],
  [/skyshowtime/i, 'https://www.skyshowtime.com'],
  [/showmax/i, 'https://www.showmax.com'],
  [/rtp/i, 'https://www.rtp.pt/play'],
  [/opto|sic/i, 'https://opto.sic.pt'],
  [/tvi player/i, 'https://tviplayer.iol.pt'],
  [/filmin/i, 'https://www.filmin.pt'],
  [/mubi/i, 'https://mubi.com'],
  [/google play/i, 'https://play.google.com/store/movies'],
  [/youtube/i, 'https://www.youtube.com'],
  [/rakuten/i, 'https://www.rakuten.tv'],
  [/crunchyroll/i, 'https://www.crunchyroll.com'],
  [/paramount/i, 'https://www.paramountplus.com'],
  [/pluto/i, 'https://pluto.tv'],
  [/globoplay/i, 'https://globoplay.globo.com'],
];
export const providerSite = (name: string) => PROVIDER_SITES.find(([re]) => re.test(name))?.[1];
