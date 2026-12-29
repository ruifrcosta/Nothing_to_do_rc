import { load, save } from '@nothing/core/storage';

/*
 * O que a pessoa aceita, recusa ou desfaz ensina o agente: cada ferramenta ganha um peso entre 0,3 e 2 que
 * entra na escolha das ferramentas oferecidas ao modelo e na ordem das sugestões. Os sinais perdem metade
 * do peso a cada 30 dias. Fica só no telefone.
 */

export type FbKind = 'feito' | 'aceite' | 'recusado' | 'desfeito';
export type FbRow = { at: number; tool: string; kind: FbKind };

const KEY = 'agente:feedback';
const MAX_ROWS = 300;
const VALUE: Record<FbKind, number> = { feito: 0.5, aceite: 1, recusado: -1, desfeito: -1.5 };

/** Pesos por ferramenta (1 sem sinais), com esquecimento. */
export function toolWeights(rows: FbRow[], now: number, halfLifeDays = 30): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const r of rows) {
    if (!r || typeof r.tool !== 'string' || !(r.kind in VALUE)) continue;
    const age = Math.max(0, now - r.at) / 86400000;
    sum[r.tool] = (sum[r.tool] ?? 0) + VALUE[r.kind] * Math.pow(0.5, age / halfLifeDays);
  }
  const out: Record<string, number> = {};
  for (const [k, s] of Object.entries(sum)) out[k] = Math.max(0.3, Math.min(2, 1 + 0.15 * s));
  return out;
}

let rows: FbRow[] | null = null;
async function getRows() {
  if (!rows) { const r = await load<FbRow[]>(KEY, []); rows = Array.isArray(r) ? r : []; }
  return rows;
}

export async function recordToolFeedback(tool: string, kind: FbKind, at = Date.now()) {
  const r = [...(await getRows()), { at, tool, kind }].slice(-MAX_ROWS);
  rows = r;
  await save(KEY, r);
}

export async function loadToolWeights(now = Date.now()) { return toolWeights(await getRows(), now); }

export async function clearToolFeedback() { rows = []; await save(KEY, []); }

/** Só para testes: esquece a cópia em memória. */
export function resetFeedbackCache() { rows = null; }
