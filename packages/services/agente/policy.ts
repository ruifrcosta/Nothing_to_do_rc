import type { Tool, ToolOrigin } from './tools';
import { taintedArgs, type Taint } from './taint';

/*
 * Regras de segurança do agente (não negociáveis), numa função pura:
 * - ferramentas de leitura correm sempre (salvo modo seguro da app);
 * - ferramentas que mudam dados correm e ficam listadas com Desfazer quando a ferramenta o permite;
 * - ferramentas externas (outra pessoa, outra app, um site, dinheiro) param sempre num cartão de confirmação;
 * - depois de ler conteúdo de fora, nada externo corre sem confirmação, e mudanças com palavras vindas desse
 *   conteúdo também pedem confirmação;
 * - agentes proactivos só usam leitura e escrita; o que é externo passa a sugestão;
 * - com "Agente pode agir" desligado, só a leitura corre: o resto passa a sugestão.
 */

export type Decision =
  | { action: 'run' }
  | { action: 'confirm'; warn: string | null }
  | { action: 'suggest'; reason: string }
  | { action: 'deny'; reason: string };

export type PolicyCtx = {
  origin: Extract<ToolOrigin, 'agent' | 'proactive'>;
  /** Interruptor "Agente pode agir". */
  canAct: boolean;
  /** A app da ferramenta está em modo seguro. */
  safe: boolean;
  taint: Taint;
  goal: string;
};

export const TAINT_WARN = 'Este passo surgiu depois de ler conteúdo de fora (páginas, mensagens ou ecrã). Confirme só se foi isto que pediu.';

export function decide(tool: Pick<Tool, 'risk' | 'internal' | 'app' | 'name'>, args: Record<string, unknown>, c: PolicyCtx): Decision {
  if (tool.internal && c.origin === 'proactive') return { action: 'deny', reason: 'Os agentes automáticos não controlam o telefone.' };
  if (c.safe) return { action: 'deny', reason: 'Esta app está em modo seguro depois de falhas. Não lhe toco até sair do modo seguro.' };
  if (tool.risk === 'read') return { action: 'run' };
  if (!c.canAct) return { action: 'suggest', reason: 'O interruptor "Agente pode agir" está desligado: deixo a sugestão.' };
  if (tool.risk === 'external') {
    if (c.origin === 'proactive') return { action: 'suggest', reason: 'Acções que chegam a outras pessoas ou apps ficam como sugestão.' };
    return { action: 'confirm', warn: c.taint.tainted ? TAINT_WARN : null };
  }
  // write
  if (taintedArgs(args, c.goal, c.taint).length) {
    if (c.origin === 'proactive') return { action: 'suggest', reason: 'Os dados vieram de conteúdo de fora: deixo a sugestão.' };
    return { action: 'confirm', warn: TAINT_WARN };
  }
  return { action: 'run' };
}
