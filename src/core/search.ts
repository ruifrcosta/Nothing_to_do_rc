import { getModules, type SearchResult } from './registry';

export type GroupedResults = { moduleId: string; title: string; results: SearchResult[]; error?: string }[];

/** Pesquisa em todos os módulos em paralelo; uma fonte em baixo não bloqueia as outras. */
export async function globalSearch(query: string): Promise<GroupedResults> {
  const q = query.trim();
  if (q.length < 2) return [];
  const mods = getModules().filter((m) => m.search);
  const settled = await Promise.allSettled(mods.map((m) => m.search!(q)));
  return mods
    .map((m, i) => {
      const r = settled[i];
      return r.status === 'fulfilled'
        ? { moduleId: m.id, title: m.title, results: r.value.slice(0, 5) }
        : { moduleId: m.id, title: m.title, results: [], error: 'Fonte indisponível' };
    })
    .filter((g) => g.results.length || g.error);
}
