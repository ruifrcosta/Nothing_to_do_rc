import type { Tool } from './tools';
import { stem, stems, wordsWithSynonyms } from './texto';

/*
 * Escolha das ferramentas mais relevantes para um objectivo, sem modelo: palavras em comum entre o pedido e o
 * nome, a descrição, os parâmetros e os exemplos de cada ferramenta. Os modelos pequenos do telefone têm pouco
 * contexto, por isso o agente recebe no máximo 8 ferramentas por passo.
 */

export const MAX_TOOLS = 8;

export type Ranked = { tool: Tool; score: number };

type Index = { name: Set<string>; desc: Set<string>; extra: Set<string> };
const cache = new WeakMap<Tool, Index>();

function indexOf(t: Tool): Index {
  let ix = cache.get(t);
  if (!ix) {
    ix = {
      name: stems(`${t.name.replace(/[._-]+/g, ' ')} ${t.app}`),
      desc: stems(t.description),
      extra: stems(`${Object.values(t.params).map((p) => `${p.description} ${(p.enum ?? []).join(' ')}`).join(' ')} ${(t.examples ?? []).join(' ')}`),
    };
    cache.set(t, ix);
  }
  return ix;
}

/** Pontuação de uma ferramenta para um texto: nome vale 3, descrição 2, parâmetros e exemplos 1; a frase reconhecida pela ferramenta vale 6. */
export function scoreTool(t: Tool, text: string): number {
  const ix = indexOf(t);
  let s = 0;
  for (const w of new Set(wordsWithSynonyms(text).map(stem))) {
    if (ix.name.has(w)) s += 3;
    else if (ix.desc.has(w)) s += 2;
    else if (ix.extra.has(w)) s += 1;
  }
  try { if (t.match && t.match(text)) s += 6; } catch {}
  return s;
}

/**
 * Ferramentas ordenadas por relevância para o objectivo, até k, só as que têm alguma palavra em comum.
 * weights: peso por ferramenta (o que a pessoa aceita sobe, o que desfaz ou recusa desce), entre 0,3 e 2.
 */
export function rankTools(goal: string, tools: Tool[], o: { k?: number; weights?: Record<string, number>; allow?: (t: Tool) => boolean } = {}): Ranked[] {
  const k = o.k ?? MAX_TOOLS;
  return tools
    .filter((t) => (o.allow ? o.allow(t) : true))
    .map((tool) => ({ tool, score: scoreTool(tool, goal) * (o.weights?.[tool.name] ?? 1) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name))
    .slice(0, Math.max(0, k));
}
