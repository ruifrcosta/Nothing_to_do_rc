import { getModules, type SearchResult } from './registry';
import { logSearch, searchBoost } from './learn';

export type GroupedResults = { moduleId: string; title: string; results: SearchResult[]; error?: string }[];

/**
 * Ordena os grupos de resultados pelo que a pessoa costuma escolher com o mesmo começo de pesquisa
 * e pelo uso de cada módulo a esta hora. A ordem dos módulos registados desempata.
 */
export function rankGroups(query: string, groups: GroupedResults, boost: (q: string, id: string) => number = searchBoost): GroupedResults {
  return groups
    .map((g, i) => ({ g, i, s: g.error ? -1 : boost(query, g.moduleId) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.g);
}

/** Pesquisa em todos os módulos em paralelo; uma fonte em baixo não bloqueia as outras. */
export async function globalSearch(query: string): Promise<GroupedResults> {
  const q = query.trim();
  if (q.length < 2) return [];
  // Só o hash da pesquisa e a categoria ficam no telefone, salvo se a pessoa autorizar guardar o texto.
  logSearch(q, 'global').catch(() => {});
  const mods = getModules().filter((m) => m.search);
  const settled = await Promise.allSettled(mods.map((m) => m.search!(q)));
  const groups = mods
    .map((m, i) => {
      const r = settled[i];
      return r.status === 'fulfilled'
        ? { moduleId: m.id, title: m.title, results: r.value.slice(0, 5) }
        : { moduleId: m.id, title: m.title, results: [], error: 'Fonte indisponível' };
    })
    .filter((g) => g.results.length || g.error);
  try { return rankGroups(q, groups); } catch { return groups; }
}
