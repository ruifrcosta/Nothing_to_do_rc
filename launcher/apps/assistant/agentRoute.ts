import type { Tool } from '@nothing/services/agente/tools';
import { explicitGoal, looksLikeGoal, planGoal } from '@nothing/services/agente/planner';
import { fold } from '@nothing/services/agente/texto';

/*
 * Que pedidos do chat vão ao agente. Os comandos simples ficam no caminho rápido de sempre (comandos no
 * telefone, depois o modelo); o agente recebe os objectivos em vários passos.
 */

/** Comandos com caminho próprio no FDAIE: tarefas no telefone ("faz:"), memória, rotinas, escrever e PDF. */
export function isDirectCommand(q: string): boolean {
  const t = fold(q.trim());
  return /^(faz|faca|fazer|no telefone|controla|tarefa no telefone|escreve|escrever|digita|digitar|pdf)\s*:/.test(t)
    || /^(lembra-te|lembra te|lembre-se|guarda|memoriza|esquece|o que sabes)\b/.test(t)
    || /^(criar |cria |nova )?rotina\b/.test(t)
    || /^(cria|criar|faz|fazer|gera|gerar) (um )?pdf\b/.test(t);
}

export type Route = 'agent' | 'local';

/**
 * agent: prefixo "agente:" ou verbo de planear; ou vários pedidos que as ferramentas percebem todos sem modelo;
 * ou vários pedidos com o modelo pronto. local: o resto (caminho rápido actual).
 */
export function routeFor(q: string, o: { tools: Tool[]; modelReady: boolean; split?: (s: string) => string[] }): Route {
  if (!q.trim() || isDirectCommand(q)) return 'local';
  if (explicitGoal(q)) return 'agent';
  if (!looksLikeGoal(q)) return 'local';
  const plan = planGoal(q, o.tools, { split: o.split });
  if (plan.steps.length >= 2 && !plan.unmatched.length) return 'agent';
  return o.modelReady ? 'agent' : 'local';
}
