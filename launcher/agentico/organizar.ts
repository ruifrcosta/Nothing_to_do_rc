import { fold } from '@nothing/services/agente/texto';

/*
 * Peças puras do ecrã inicial agêntico: cartões dos agentes automáticos para o início, pesquisa nas Definições e
 * categorias da gaveta. Testadas em __tests__/launcher-agentico.test.ts.
 */

// ------------------------------------------------------------------ cartões dos agentes automáticos

export type HomeCard = { id: string; agent: string; title: string; text: string; at: number; outside?: boolean; suggestions: { label: string; tool: string; args: Record<string, unknown> }[] };

/**
 * Cartões para o início: só dos agentes que a pessoa ligou (os outros não deixam cartões), das últimas horas,
 * sem os dispensados, o mais recente de cada agente, do mais novo para o mais velho.
 */
export function homeCards<C extends HomeCard>(cards: C[], dismissed: string[], now: number, o: { maxAgeHours?: number; limit?: number; enabled?: Set<string> } = {}): C[] {
  const maxAge = (o.maxAgeHours ?? 12) * 3600000;
  const gone = new Set(dismissed);
  const perAgent = new Map<string, C>();
  for (const c of cards) {
    if (!c || typeof c.id !== 'string' || gone.has(c.id)) continue;
    if (now - c.at > maxAge || c.at > now + 60000) continue;
    if (o.enabled && !o.enabled.has(c.agent)) continue;
    const prev = perAgent.get(c.agent);
    if (!prev || c.at > prev.at) perAgent.set(c.agent, c);
  }
  return [...perAgent.values()].sort((a, b) => b.at - a.at).slice(0, o.limit ?? 3);
}

// ------------------------------------------------------------------ pesquisa nas Definições

export type SettingsSection = { id: string; title: string; desc: string; group: string; keywords?: string };

/** Secções que correspondem ao texto, pelo título primeiro, depois pela descrição e pelas palavras-chave. */
export function filterSections<S extends SettingsSection>(sections: S[], q: string): S[] {
  const f = fold(q).trim();
  if (!f) return sections;
  const terms = f.split(/\s+/).filter(Boolean);
  return sections
    .map((s, i) => {
      const title = fold(s.title), rest = fold(`${s.desc} ${s.keywords ?? ''} ${s.group}`);
      let score = 0;
      for (const t of terms) {
        if (title.split(/[^a-z0-9]+/).some((w) => w.startsWith(t))) score += 3;
        else if (rest.split(/[^a-z0-9]+/).some((w) => w.startsWith(t))) score += 1;
        else return { s, i, score: -1 };
      }
      return { s, i, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.s);
}

/** Agrupa as secções pela ordem dos grupos indicada. */
export function groupSections<S extends SettingsSection>(sections: S[], order: string[]): { group: string; items: S[] }[] {
  const out: { group: string; items: S[] }[] = [];
  for (const g of [...order, ...sections.map((s) => s.group).filter((g) => !order.includes(g))]) {
    if (out.some((x) => x.group === g)) continue;
    const items = sections.filter((s) => s.group === g);
    if (items.length) out.push({ group: g, items });
  }
  return out;
}

// ------------------------------------------------------------------ categorias da gaveta

export type Category = 'saude' | 'media' | 'leitura' | 'produtividade' | 'comunicacao' | 'ferramentas' | 'sistema';
export const CATEGORY_LABEL: Record<Category, string> = {
  saude: 'Saúde', media: 'Música e vídeo', leitura: 'Leitura e estudo', produtividade: 'Produtividade', comunicacao: 'Comunicação', ferramentas: 'Ferramentas', sistema: 'Sistema',
};
const CATEGORY_OF: Record<string, Category> = {
  fasting: 'saude', wellbeing: 'saude', workout: 'saude', calories: 'saude', 'health-today': 'saude', health: 'saude',
  audio: 'media', music: 'media', streaming: 'media', anime: 'media', sound: 'media',
  reading: 'leitura', study: 'leitura', bible: 'leitura', news: 'leitura', motivation: 'leitura',
  calendar: 'produtividade', tasks: 'produtividade', notes: 'produtividade', pdf: 'produtividade', wallet: 'produtividade',
  chat: 'comunicacao', mail: 'comunicacao', browser: 'comunicacao', maps: 'ferramentas', clock: 'ferramentas', files: 'ferramentas', gallery: 'media',
  store: 'sistema', catalog: 'sistema', assistant: 'sistema', agentes: 'sistema', dados: 'sistema', ponto: 'sistema',
};

/** Categoria de uma app do NOTHING (as desconhecidas ficam em Ferramentas). */
export const categoryOf = (moduleId: string): Category => CATEGORY_OF[moduleId] ?? 'ferramentas';

/** Categorias com pelo menos uma app, pela ordem da lista de nomes. */
export function categoriesIn(moduleIds: string[]): Category[] {
  const have = new Set(moduleIds.map(categoryOf));
  return (Object.keys(CATEGORY_LABEL) as Category[]).filter((c) => have.has(c));
}
