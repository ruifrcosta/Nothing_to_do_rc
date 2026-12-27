import { getJson, HttpError, qs } from '@nothing/core/http';
import { secretLoad, secretSave } from '@nothing/core/security';
import { cached, cooldown, plain, spacer } from '@nothing/services/net/net';

/*
 * Google Books: catálogo e fichas de livros (metadados), sem chave para pouco uso.
 * Com muitos pedidos, a pessoa pode escrever a sua chave gratuita nas definições da Leitura.
 * "Ler" só aparece para livros em domínio público, que abrem numa edição livre já presente na app (Gutenberg ou Internet Archive).
 */

const GB = 'https://www.googleapis.com/books/v1/volumes';
const KEY = 'reading:googleKey';
const space = spacer(300);
const pause = cooldown('Google Books');
const H = 3600000;

export const getGoogleKey = () => secretLoad(KEY);
export const setGoogleKey = (k: string) => secretSave(KEY, k.trim());

export type GBook = {
  id: string; title: string; subtitle?: string; authors: string[]; publisher?: string; date?: string; pages?: number; categories: string[];
  description?: string; language?: string; cover?: string; isbn?: string; preview?: string; info?: string;
  publicDomain: boolean; viewability?: string; epub?: boolean;
};

type Raw = {
  id: string;
  volumeInfo?: {
    title?: string; subtitle?: string; authors?: string[]; publisher?: string; publishedDate?: string; pageCount?: number; categories?: string[];
    description?: string; language?: string; imageLinks?: { thumbnail?: string; smallThumbnail?: string; small?: string; medium?: string };
    previewLink?: string; infoLink?: string; canonicalVolumeLink?: string; industryIdentifiers?: { type: string; identifier: string }[];
  };
  accessInfo?: { publicDomain?: boolean; viewability?: string; epub?: { isAvailable?: boolean } };
};

const https = (u?: string) => u?.replace(/^http:\/\//, 'https://');

function toBook(r: Raw): GBook {
  const v = r.volumeInfo ?? {};
  const img = v.imageLinks?.medium ?? v.imageLinks?.small ?? v.imageLinks?.thumbnail ?? v.imageLinks?.smallThumbnail;
  return {
    id: r.id, title: v.title ?? 'Sem título', subtitle: v.subtitle, authors: v.authors ?? [], publisher: v.publisher, date: v.publishedDate,
    pages: v.pageCount || undefined, categories: v.categories ?? [], description: plain(v.description) || undefined, language: v.language,
    cover: https(img)?.replace('&edge=curl', ''), isbn: v.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier ?? v.industryIdentifiers?.[0]?.identifier,
    preview: https(v.previewLink), info: https(v.canonicalVolumeLink ?? v.infoLink),
    publicDomain: !!r.accessInfo?.publicDomain, viewability: r.accessInfo?.viewability, epub: r.accessInfo?.epub?.isAvailable,
  };
}

async function call<T>(url: string): Promise<T> {
  pause.check();
  const key = await getGoogleKey();
  try {
    return await space(() => getJson<T>(key ? `${url}&key=${encodeURIComponent(key)}` : url, { ttlMs: 0, timeoutMs: 15000, retries: 0 }));
  } catch (e) {
    pause.hit(e, 60000);
    if (e instanceof HttpError && (e.status === 429 || e.status === 403)) {
      throw new HttpError(key
        ? 'O Google Books recusou o pedido com a sua chave. Confirme a chave nas definições da Leitura.'
        : 'O Google Books atingiu o limite de pedidos sem chave. Tente mais tarde ou escreva a sua chave gratuita nas definições da Leitura.', e.status);
    }
    throw e;
  }
}

export const googleSearchKey = (term: string, pt: boolean) => `gbooks:search:${pt ? 'pt' : 'all'}:${term.toLowerCase()}`;

/** Pesquisa primeiro em português; se houver poucos resultados, alarga a todas as línguas. */
export async function googleSearch(term: string, pt = true): Promise<GBook[]> {
  return cached(googleSearchKey(term, pt), 12 * H, async () => {
    const base = { q: term, maxResults: 30, printType: 'books', orderBy: 'relevance' };
    const first = await call<{ items?: Raw[] }>(`${GB}?${qs({ ...base, ...(pt ? { langRestrict: 'pt' } : {}) })}`);
    let items = (first.items ?? []).map(toBook);
    if (pt && items.length < 5) {
      const more = await call<{ items?: Raw[] }>(`${GB}?${qs(base)}`).catch(() => ({ items: [] as Raw[] }));
      items = [...items, ...(more.items ?? []).map(toBook).filter((b) => !items.some((x) => x.id === b.id))];
    }
    return items;
  });
}

export async function googleVolume(id: string): Promise<GBook> {
  return cached(`gbooks:volume:${id}`, 24 * H, async () => toBook(await call<Raw>(`${GB}/${encodeURIComponent(id)}?${qs({ projection: 'full' })}`)));
}

/** Confirma uma chave com um pedido pequeno antes de a guardar. */
export async function checkGoogleKey(key: string) {
  await getJson(`${GB}?${qs({ q: 'Camões', maxResults: 1, key: key.trim() })}`, { ttlMs: 0, timeoutMs: 15000, retries: 0 });
}

/** Procura uma edição livre do mesmo livro já suportada pela Leitura: primeiro Gutenberg, depois Internet Archive. */
export async function freeEdition(b: GBook): Promise<{ src: 'gutenberg'; id: number; title: string } | { src: 'ia'; id: string; title: string } | null> {
  const author = b.authors[0] ?? '';
  const simple = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const t = simple(b.title);
  try {
    const g = await getJson<{ results?: { id: number; title: string; authors?: { name: string }[] }[] }>(`https://gutendex.com/books/?${qs({ search: `${b.title} ${author.split(' ').pop() ?? ''}`.trim() })}`, { ttlMs: 6 * H, timeoutMs: 20000 });
    const hit = (g.results ?? []).find((x) => simple(x.title).startsWith(t) || t.startsWith(simple(x.title)));
    if (hit) return { src: 'gutenberg', id: hit.id, title: hit.title };
  } catch {}
  try {
    const q = `title:(${b.title.replace(/[()":]/g, ' ')})${author ? ` AND creator:(${author.replace(/[()":]/g, ' ')})` : ''} AND mediatype:(texts) AND (licenseurl:*publicdomain* OR possible-copyright-status:(NOT_IN_COPYRIGHT))`;
    const ia = await getJson<{ response?: { docs?: { identifier: string; title?: string }[] } }>(`https://archive.org/advancedsearch.php?${qs({ q, rows: 5, output: 'json' })}&fl[]=identifier&fl[]=title`, { ttlMs: 6 * H, timeoutMs: 20000 });
    const doc = ia.response?.docs?.[0];
    if (doc) return { src: 'ia', id: doc.identifier, title: doc.title ?? b.title };
  } catch {}
  return null;
}
