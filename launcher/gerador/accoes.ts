import { getTool } from '@nothing/services/agente/tools';
import { runSteps, traceSummary, type AgentHooks } from '@nothing/services/agente/runtime';
import { loadToolWeights, recordToolFeedback } from '@nothing/services/agente/feedback';
import { getCanAct } from '@nothing/services/agente/settings';
import { saveTrace } from '@nothing/services/agente/proactivos';
import { getSafeMode } from '@nothing/services/dados/saude-app';
import { modoDaAccao } from '@nothing/services/gerador/accao';
import type { Accao } from '@nothing/services/gerador/espec';
import { openAgentPanel } from '../agentico/store';
import { invalidar } from './dados';

/*
 * Acções dos widgets gerados, sempre pelo motor do agente (packages/services/agente/runtime.ts) e pelas suas regras:
 * leitura e mudanças nos dados da pessoa correm no sítio, com Desfazer e registo no ecrã Agentes; o que é externo
 * nunca corre daqui e abre o painel do FDAIE, onde a pessoa confirma ou recusa. Nenhuma confirmação é dada em nome
 * da pessoa: se o motor pedir confirmação a uma acção no sítio, o passo passa para o painel.
 * Widgets importados de um código partilhado (espec.origem 'partilha'): apagar ou enviar pede sempre confirmação no
 * painel (policy.ts); runTool() recusa o passo sem o bilhete dessa confirmação. Mudanças simples mantêm o Desfazer.
 */

export type ResultadoAccao =
  | { estado: 'feito'; texto: string; desfazer?: () => Promise<void> }
  | { estado: 'falhou' | 'recusado'; texto: string }
  | { estado: 'fdaie'; texto: string };

const rotuloDe = (accao: Accao, rotulo: string) => rotulo || getTool(accao.ferramenta)?.description || accao.ferramenta;

export async function executarAccao(accao: Accao, rotulo: string, o: { importado?: boolean } = {}): Promise<ResultadoAccao> {
  const tool = getTool(accao.ferramenta);
  const podeAgir = await getCanAct().catch(() => true);
  const importado = !!o.importado;
  const m = modoDaAccao(tool, { podeAgir, seguro: tool ? getSafeMode(tool.app) : false, importado });
  const label = rotuloDe(accao, rotulo);
  if (m.modo === 'recusar') return { estado: 'recusado', texto: m.motivo };
  if (m.modo === 'fdaie') {
    openAgentPanel({ kind: 'passo', tool: accao.ferramenta, args: accao.args ?? {}, label, importado });
    return { estado: 'fdaie', texto: m.motivo };
  }
  let desfazer: (() => Promise<void>) | undefined;
  let pediuConfirmacao = false;
  const hooks: AgentHooks = {
    confirm: async () => { pediuConfirmacao = true; return false; },
    shouldStop: () => false,
    onUndo: (_n, fn) => { desfazer = fn; },
  };
  try {
    const weights = await loadToolWeights().catch(() => ({}));
    const t = await runSteps(label, [{ tool: tool!, args: accao.args ?? {} }], hooks, {
      origin: 'agent', canAct: podeAgir, weights, isSafe: (app) => getSafeMode(app), imported: importado,
      feedback: (nome, kind) => { recordToolFeedback(nome, kind).catch(() => {}); },
    });
    saveTrace(traceSummary(t)).catch(() => {});
    if (pediuConfirmacao) {
      openAgentPanel({ kind: 'passo', tool: accao.ferramenta, args: accao.args ?? {}, label, importado });
      return { estado: 'fdaie', texto: 'Este passo precisa da sua confirmação no FDAIE.' };
    }
    const passo = t.steps[t.steps.length - 1];
    invalidar();
    if (passo?.status === 'ok') {
      return { estado: 'feito', texto: passo.result ?? 'Feito.', ...(desfazer ? { desfazer: async () => { await desfazer!(); recordToolFeedback(accao.ferramenta, 'desfeito').catch(() => {}); invalidar(); } } : {}) };
    }
    return { estado: 'falhou', texto: passo?.result ?? t.final ?? 'Não consegui.' };
  } catch {
    return { estado: 'falhou', texto: 'Não consegui. Tente no FDAIE.' };
  }
}
