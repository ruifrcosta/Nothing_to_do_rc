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

/** Tempo máximo de uma fonte na pesquisa universal: depois disto o grupo aparece como indisponível. */
export const SEARCH_SOURCE_MS = 8000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('A fonte demorou demasiado.')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** Grupos visíveis a partir do que cada fonte já respondeu (undefined: ainda a responder). Função pura, testada. */
export function groupsFrom(query: string, mods: { id: string; title: string }[], settled: (PromiseSettledResult<SearchResult[]> | undefined)[], boost?: (q: string, id: string) => number): GroupedResults {
  const groups = mods
    .map((m, i) => {
      const r = settled[i];
      if (!r) return null;
      return r.status === 'fulfilled'
        ? { moduleId: m.id, title: m.title, results: (r.value ?? []).slice(0, 5) }
        : { moduleId: m.id, title: m.title, results: [], error: 'Fonte indisponível' };
    })
    .filter((g): g is NonNullable<typeof g> => !!g && (g.results.length > 0 || !!g.error));
  try { return rankGroups(query, groups, boost); } catch { return groups; }
}

/**
 * Pesquisa em todos os módulos em paralelo; uma fonte em baixo não bloqueia as outras. Com onUpdate, os grupos
 * chegam à medida que cada fonte responde (as locais logo, as de rede depois), em vez de esperar pela mais
 * lenta; cada fonte tem no máximo SEARCH_SOURCE_MS.
 */
export async function globalSearch(query: string, onUpdate?: (partial: GroupedResults) => void): Promise<GroupedResults> {
  const q = query.trim();
  if (q.length < 2) return [];
  // Só o hash da pesquisa e a categoria ficam no telefone, salvo se a pessoa autorizar guardar o texto.
  logSearch(q, 'global').catch(() => {});
  const mods = getModules().filter((m) => m.search);
  const settled: (PromiseSettledResult<SearchResult[]> | undefined)[] = mods.map(() => undefined);
  await Promise.all(mods.map((m, i) => {
    let run: Promise<SearchResult[]>;
    try { run = Promise.resolve(m.search!(q)); } catch (e) { run = Promise.reject(e); }
    return withTimeout(run, SEARCH_SOURCE_MS)
      .then((value) => { settled[i] = { status: 'fulfilled', value }; }, (reason) => { settled[i] = { status: 'rejected', reason }; })
      .then(() => { if (onUpdate) { try { onUpdate(groupsFrom(q, mods, settled)); } catch {} } });
  }));
  return groupsFrom(q, mods, settled);
}

/*
 * Acções na pesquisa universal: além dos resultados dos módulos, quem regista um fornecedor (o launcher regista o
 * agente do FDAIE) junta "Fazer: ..." para o texto escrito. O núcleo só guarda os fornecedores e junta as listas;
 * correr a acção, com as regras de segurança, fica com quem a forneceu.
 */
export type SearchAction = {
  id: string;
  title: string;
  subtitle?: string;
  risk?: 'read' | 'write' | 'external';
  run: () => void;
};
export type SearchActionProvider = (query: string) => SearchAction[];

const actionProviders: SearchActionProvider[] = [];

/** Regista um fornecedor de acções; devolve a função que o retira. */
export function registerSearchActions(p: SearchActionProvider): () => void {
  actionProviders.push(p);
  return () => { const i = actionProviders.indexOf(p); if (i >= 0) actionProviders.splice(i, 1); };
}

/** Junta as listas pela ordem dos fornecedores, sem repetir identificadores, até limit. */
export function mergeActions(lists: SearchAction[][], limit = 3): SearchAction[] {
  const seen = new Set<string>();
  const out: SearchAction[] = [];
  for (const l of lists) for (const a of l) {
    if (out.length >= limit) return out;
    if (!a || typeof a.id !== 'string' || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

/** Acções para o texto escrito (síncrono, sem rede). Um fornecedor que falha não afecta os outros. */
export function searchActions(query: string, limit = 3): SearchAction[] {
  const q = query.trim();
  if (q.length < 2) return [];
  return mergeActions(actionProviders.map((p) => { try { return p(q) ?? []; } catch { return []; } }), limit);
}
