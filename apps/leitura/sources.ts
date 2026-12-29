import { getJson, getText, HttpError, qs } from '@nothing/core/http';

/*
 * Mais fontes de livros, todas legais e sem chave:
 * Wikisource em português (textos de domínio público), Open Library (fichas, capas e empréstimo no site),
 * Internet Archive (textos em domínio público ou Creative Commons), Standard Ebooks (novidades públicas)
 * e LibriVox (audiolivros de domínio público, tocados na Música).
 */

export type TextSource = 'wikisource' | 'ia' | 'se';
export type BookItem = { key: string; title: string; author: string; year?: string; cover?: string; note?: string; read?: { src: TextSource; id: string }; site?: string };

const decode = (s: string) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
const clean = (t: string) => t.replace(/[()":\[\]{}^~*?\\/]/g, ' ').replace(/\s+/g, ' ').trim();

/** Converte HTML em parágrafos de texto simples: blocos, quebras de linha e versos. */
export function htmlParagraphs(html: string): string[] {
  const body = html
    .replace(/<(script|style|head|nav|header|footer)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<sup[^>]*class="[^"]*reference[^"]*"[\s\S]*?<\/sup>/gi, '')
    .replace(/<span[^>]*class="[^"]*(mw-editsection|pagenum|ws-pagenum)[^"]*"[\s\S]*?<\/span>/gi, '')
    .replace(/<table[\s\S]*?<\/table>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|section|dd|dt)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');
  return decode(body).split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean).join('\n')).filter((p) => p.length > 1);
}

// ---- Wikisource em português

const WS = 'https://pt.wikisource.org/w/api.php';
export const WS_AUTHORS = ['Luís de Camões', 'Eça de Queirós', 'Machado de Assis', 'Fernando Pessoa', 'Camilo Castelo Branco', 'Almeida Garrett', 'Alexandre Herculano', 'Antero de Quental', 'Cesário Verde', 'Olavo Bilac', 'Gil Vicente', 'José de Alencar'];

export const wikisourceSearchUrl = (term: string) => `${WS}?${qs({ action: 'query', list: 'search', srsearch: clean(term), srnamespace: 0, srlimit: 30, format: 'json', origin: '*' })}`;

export async function wikisourceSearch(term: string): Promise<BookItem[]> {
  const r = await getJson<{ query?: { search?: { title: string; snippet?: string }[] } }>(wikisourceSearchUrl(term), { ttlMs: 6 * 3600000, timeoutMs: 15000 });
  return (r.query?.search ?? []).filter((h) => h?.title).map((h) => {
    const [work, ...rest] = h.title.split('/');
    return { key: `ws:${h.title}`, title: rest.length ? `${work}, ${rest.join(', ')}` : work, author: decode((h.snippet ?? '').replace(/<[^>]+>/g, '')).slice(0, 90), read: { src: 'wikisource' as const, id: h.title }, site: `https://pt.wikisource.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}` };
  });
}

export type LoadedText = { title: string; author?: string; paragraphs: string[]; chapters: { title: string; id: string }[]; site: string; licence: string; sourceName: string };

async function wikisourceText(title: string): Promise<LoadedText> {
  const r = await getJson<{ parse?: { title?: string; text?: string; links?: { ns: number; title: string; exists?: boolean }[] }; error?: { info?: string } }>(
    `${WS}?${qs({ action: 'parse', page: title, prop: 'text|links', formatversion: 2, format: 'json', origin: '*', redirects: 1, disableeditsection: 1 })}`, { ttlMs: 24 * 3600000, timeoutMs: 20000 });
  if (!r.parse?.text) throw new HttpError('Este texto não existe na Wikisource em português.');
  const t = r.parse.title ?? title;
  const paragraphs = htmlParagraphs(r.parse.text).filter((p) => !/^(editar|\[editar\]|índice|navegação)$/i.test(p));
  const chapters = (r.parse.links ?? []).filter((l) => l.ns === 0 && l.title.startsWith(`${t}/`) && l.exists !== false).map((l) => ({ id: l.title, title: l.title.slice(t.length + 1).replace(/\//g, ', ') }));
  return { title: t.replace(/\//g, ', '), paragraphs, chapters, site: `https://pt.wikisource.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`, licence: 'Domínio público, Wikisource', sourceName: 'Wikisource' };
}

// ---- Open Library

type OLDoc = { key: string; title: string; author_name?: string[]; cover_i?: number; first_publish_year?: number; ia?: string[]; ebook_access?: string; public_scan_b?: boolean; language?: string[] };
export const openLibraryUrl = (term: string, pt: boolean) => `https://openlibrary.org/search.json?${qs({
  q: clean(term) || 'literatura portuguesa', language: pt ? 'por' : undefined, limit: 30,
  fields: 'key,title,author_name,cover_i,first_publish_year,ia,ebook_access,public_scan_b,language',
})}`;

export async function openLibrary(term: string, pt = true): Promise<BookItem[]> {
  const r = await getJson<{ docs?: OLDoc[] }>(openLibraryUrl(term, pt), { ttlMs: 6 * 3600000, timeoutMs: 20000 });
  const items = (r.docs ?? []).filter((d) => d?.key && d.title).map((d): BookItem => {
    const free = (d.ebook_access === 'public' || d.public_scan_b) && d.ia?.[0];
    return {
      key: `ol:${d.key}`, title: d.title, author: d.author_name?.slice(0, 2).join(', ') ?? 'Autor desconhecido', year: d.first_publish_year ? String(d.first_publish_year) : undefined,
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : undefined,
      note: free ? 'Ler aqui, domínio público' : d.ebook_access === 'borrowable' ? 'Emprestar no site da Open Library' : 'Ficha na Open Library',
      read: free ? { src: 'ia', id: d.ia![0] } : undefined, site: `https://openlibrary.org${d.key}`,
    };
  });
  // Os que se podem ler aqui primeiro.
  return items.sort((a, b) => Number(!!b.read) - Number(!!a.read));
}

// ---- Internet Archive: textos

export const iaTextsUrl = (term: string, pt: boolean) => `https://archive.org/advancedsearch.php?${qs({
  q: `mediatype:(texts)${pt ? ' AND language:(por OR portuguese OR Português)' : ''} AND (licenseurl:*publicdomain* OR licenseurl:*creativecommons* OR possible-copyright-status:(NOT_IN_COPYRIGHT))${term ? ` AND (title:(${clean(term)}) OR creator:(${clean(term)}))` : ''}`,
  rows: 30, output: 'json', 'sort[]': 'downloads desc',
})}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year`;

export async function iaTexts(term: string, pt = true): Promise<BookItem[]> {
  const r = await getJson<{ response?: { docs?: { identifier: string; title?: string; creator?: string | string[]; year?: string | number }[] } }>(iaTextsUrl(term, pt), { ttlMs: 6 * 3600000, timeoutMs: 20000 });
  return (r.response?.docs ?? []).filter((d) => d?.identifier).map((d) => ({
    key: `ia:${d.identifier}`, title: String(d.title ?? d.identifier), author: (Array.isArray(d.creator) ? d.creator[0] : d.creator) ?? 'Autor desconhecido',
    year: d.year ? String(d.year).slice(0, 4) : undefined, cover: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    read: { src: 'ia' as const, id: d.identifier }, site: `https://archive.org/details/${encodeURIComponent(d.identifier)}`,
  }));
}

async function iaText(id: string): Promise<LoadedText> {
  const m = await getJson<{ metadata?: { title?: string; creator?: string | string[]; licenseurl?: string }; files?: { name: string }[] }>(`https://archive.org/metadata/${encodeURIComponent(id)}`, { ttlMs: 24 * 3600000, timeoutMs: 20000 });
  const file = (m.files ?? []).find((f) => /_djvu\.txt$/i.test(f.name)) ?? (m.files ?? []).find((f) => /\.txt$/i.test(f.name));
  if (!file) throw new HttpError('Este livro não tem versão em texto. Abra-o no site do Internet Archive.');
  const raw = await getText(`https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(file.name)}`, 30000);
  // Texto de digitalização: junta linhas partidas, mantém parágrafos.
  const paragraphs = raw.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean).join(' ').replace(/-\s+(?=[a-záéíóúâêôãõç])/g, '')).filter((p) => p.length > 2);
  return {
    title: String(m.metadata?.title ?? id), author: Array.isArray(m.metadata?.creator) ? m.metadata?.creator[0] : m.metadata?.creator, paragraphs, chapters: [],
    site: `https://archive.org/details/${encodeURIComponent(id)}`, licence: /creativecommons/i.test(m.metadata?.licenseurl ?? '') ? 'Creative Commons' : 'Domínio público', sourceName: 'Internet Archive',
  };
}

// ---- Standard Ebooks: novidades (feed público)

const SE_FEED = 'https://standardebooks.org/feeds/atom/new-releases';
export const seKey = `se:${SE_FEED}`;
const tag = (xml: string, name: string) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml); return m ? decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')).trim() : ''; };

export async function standardEbooks(): Promise<BookItem[]> {
  const xml = await getText(SE_FEED, 20000);
  return xml.split(/<entry[\s>]/i).slice(1).map((e): BookItem | null => {
    const title = tag(e, 'title');
    const single = /<link[^>]*href="([^"]+\/text\/single-page)"/i.exec(e)?.[1];
    const page = /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/i.exec(e)?.[1] ?? /<id>([^<]+)<\/id>/i.exec(e)?.[1];
    if (!title || !single) return null;
    const abs = (u: string) => (u.startsWith('http') ? u : `https://standardebooks.org${u}`);
    return {
      key: `se:${single}`, title, author: tag(/<author>([\s\S]*?)<\/author>/i.exec(e)?.[1] ?? '', 'name') || 'Autor desconhecido', year: tag(e, 'published').slice(0, 4),
      cover: (/<media:thumbnail[^>]*url="([^"]+)"/i.exec(e)?.[1] ?? '').replace(/^http:/, 'https:') || undefined, note: 'Em inglês, domínio público',
      read: { src: 'se', id: abs(single) }, site: page ? abs(page) : 'https://standardebooks.org',
    };
  }).filter((x): x is BookItem => !!x);
}

async function seText(url: string): Promise<LoadedText> {
  if (!/^https:\/\/standardebooks\.org\//.test(url)) throw new HttpError('Endereço de livro inválido.');
  const html = await getText(url, 30000);
  const body = /<body[\s\S]*?>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  const title = tag(html, 'title').replace(/\s*-\s*Standard Ebooks.*$/i, '');
  return { title, paragraphs: htmlParagraphs(body), chapters: [], site: url.replace(/\/text\/single-page$/, ''), licence: 'Domínio público, CC0', sourceName: 'Standard Ebooks' };
}

export function loadText(src: TextSource, id: string): Promise<LoadedText> {
  if (src === 'wikisource') return wikisourceText(id);
  if (src === 'se') return seText(id);
  return iaText(id);
}

// ---- LibriVox: audiolivros em português

export type LvBook = { id: string; title: string; authors?: { first_name: string; last_name: string }[]; totaltime?: string; language?: string; url_librivox?: string };
export const librivoxUrl = (term: string, pt: boolean) => `https://librivox.org/api/feed/audiobooks/?${qs({ format: 'json', limit: 30, language: pt ? 'Portuguese' : undefined, title: term ? `^${term}` : undefined })}`;
export async function librivox(term: string, pt = true): Promise<LvBook[]> {
  const r = await getJson<{ books?: LvBook[] }>(librivoxUrl(term, pt), { ttlMs: 24 * 3600000, timeoutMs: 25000 });
  return Array.isArray(r.books) ? r.books : [];
}
