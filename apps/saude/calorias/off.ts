import { HttpError, getJson } from '@nothing/core/http';
import { OFF_AGENT, offProductUrl, offSearchUrl, parseOffProduct, parseOffSearch, type OffProduct } from './logic';

/*
 * Open Food Facts: valores de produtos embalados, por código de barras ou por nome.
 * Só se envia o código ou o texto pesquisado, com um User-Agent genérico. A fotografia nunca sai do telefone.
 */

const opts = { headers: { 'User-Agent': OFF_AGENT }, ttlMs: 24 * 3600 * 1000, timeoutMs: 15000 };

/** Produto pelo código de barras. null se o Open Food Facts não o conhecer ou não tiver a energia por 100 g. */
export async function offByBarcode(code: string): Promise<OffProduct | null> {
  try {
    return parseOffProduct(await getJson<unknown>(offProductUrl(code), opts), code);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return null;
    throw e;
  }
}

/** Pesquisa por nome (resultados com energia por 100 g). */
export async function offSearch(q: string): Promise<OffProduct[]> {
  if (q.trim().length < 2) return [];
  return parseOffSearch(await getJson<unknown>(offSearchUrl(q), opts));
}
