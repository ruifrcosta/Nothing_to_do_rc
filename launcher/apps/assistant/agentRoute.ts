import type { Tool } from '@nothing/services/agente/tools';
import { explicitGoal, looksLikeGoal } from '@nothing/services/agente/planner';
import { planFast } from '@nothing/services/agente/runtime';
import { scoreTool } from '@nothing/services/agente/rank';
import type { Rota } from '@nothing/services/agente/intencao';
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
  const plan = planFast(q, o.tools, { split: o.split });
  if (!looksLikeGoal(q)) {
    // Comando que o caminho de sempre já percebe: fica lá (resposta directa, sem cartão do agente).
    if (plan.steps.length && !plan.unmatched.length) return 'local';
    return o.modelReady && wantsTool(q, o.tools) ? 'agent' : 'local';
  }
  if (plan.steps.length >= 2 && !plan.unmatched.length) return 'agent';
  return o.modelReady ? 'agent' : 'local';
}

/** Pedidos de escrita livre ou de opinião ficam na conversa, mesmo que uma palavra lembre uma ferramenta. */
const CONVERSA = /\b(poema|historia|texto|carta|piada|redaccao|redacao|ensaio|conto|cancao sobre|porque|porquê|achas|opiniao|conselho|ideia|ideias)\b/;

/**
 * Pedido de uma só parte que o caminho rápido não percebeu, mas que alguma ferramenta serve: vai ao agente com
 * o modelo (escolhe entre poucos candidatos e responde com o resultado, numa só chamada), em vez da conversa livre,
 * que não age e inventaria os dados.
 */
export function wantsTool(q: string, tools: Tool[]): boolean {
  const t = fold(q);
  if (CONVERSA.test(t)) return false;
  return tools.some((x) => scoreTool(x, q) >= 3);
}

export type Rapida = { kind: 'correr' } | { kind: 'perguntar'; rota: Rota } | null;

/**
 * Caminho rápido de um pedido simples, antes dos comandos antigos e do modelo:
 * correr: todas as partes têm rota segura e pelo menos uma vem do catálogo de intenções ou da pontuação
 * (os comandos do telefone já tratados pelo caminho de sempre continuam lá);
 * perguntar: o pedido é claro mas falta um valor (por exemplo o texto da mensagem).
 * routines: nomes das rotinas da pessoa, que têm sempre prioridade.
 */
export function rotaRapida(q: string, o: { tools: Tool[]; weights?: Record<string, number>; routines?: string[] }): Rapida {
  const t = fold(q.trim()).replace(/[?.!]+$/, '');
  if (!t || isDirectCommand(q) || o.routines?.includes(t.replace(/^(correr |executar |rotina )/, ''))) return null;
  const p = planFast(q, o.tools, { weights: o.weights });
  if (p.pending && p.unmatched.length === 1 && !p.steps.length) return { kind: 'perguntar', rota: p.pending };
  if (!p.steps.length || p.unmatched.length) return null;
  return p.steps.some((s) => s.origem !== 'match') ? { kind: 'correr' } : null;
}
