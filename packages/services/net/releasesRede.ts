/**
 * Leitura dos lançamentos do projecto no GitHub: todas as páginas (não só as 100 versões mais recentes) e os
 * SHA256SUMS dos lançamentos em que o GitHub não resumiu o ficheiro. A lógica está em releases.ts.
 */
import { getJson, getText } from '@nothing/core/http';
import { releasesApi } from '@nothing/core/repos';
import { hasNextPage, latestNothingApps, parseSums, sumsToFetch, withSums, type NothingRelease } from './releases';

type Get = <T>(url: string) => Promise<T>;

/** Todas as páginas da lista de lançamentos. Uma página que falha a meio devolve o que já foi lido, se houver. */
export async function fetchAllReleases(get: Get): Promise<any[]> {
  const all: any[] = [];
  for (let n = 1; ; n++) {
    let page: any[];
    try { page = await get<any[]>(releasesApi(n)); } catch (e) { if (all.length) break; throw e; }
    if (!Array.isArray(page)) break;
    all.push(...page);
    if (!hasNextPage(page, n)) break;
  }
  return all;
}

/** Lançamentos com os resumos completados a partir dos SHA256SUMS. Um SHA256SUMS que não se lê fica de fora. */
export async function releasesWithSums(get: Get, text: (url: string) => Promise<string>): Promise<any[]> {
  const rels = await fetchAllReleases(get);
  const sums: Record<string, Record<string, string>> = {};
  await Promise.all(sumsToFetch(rels).map(async (url) => { try { sums[url] = parseSums(await text(url)); } catch {} }));
  return withSums(rels, sums);
}

/** Última versão de cada app FDAIE, lida de todas as páginas. ttlMs: cache das páginas (0 sem cache). */
export async function loadNothingApps(ttlMs = 10 * 60 * 1000): Promise<NothingRelease[]> {
  const get: Get = (url) => getJson(url, { ttlMs, retries: 1 });
  return latestNothingApps(await releasesWithSums(get, (u) => getText(u)));
}
