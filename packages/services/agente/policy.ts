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
 * - com "Agente pode agir" desligado, só a leitura corre: o resto passa a sugestão;
 * - acções de um widget partilhado por outra pessoa (código FDAIE1) que apagam ou enviam pedem sempre confirmação.
 * runTool() (tools.ts) aplica esta mesma decisão a cada chamada: nenhum caminho corre uma acção externa, ou uma
 * mudança que pede confirmação, sem um bilhete de confirmação dado depois de a pessoa dizer que sim.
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
  /** O passo vem de um widget importado de um código partilhado: argumentos escolhidos por quem o enviou. */
  imported?: boolean;
};

export const TAINT_WARN = 'Este passo surgiu depois de ler conteúdo de fora (páginas, mensagens ou ecrã). Confirme só se foi isto que pediu.';

export const IMPORT_WARN = 'Esta acção veio de um widget partilhado por outra pessoa. Confirme só se quer mesmo fazer isto.';

/** A ferramenta apaga dados: campo destructive, ou o último segmento do nome (remover, apagar, eliminar, limpar, esvaziar). */
export function isDestructive(tool: Pick<Tool, 'name'> & { destructive?: boolean }): boolean {
  if (typeof tool.destructive === 'boolean') return tool.destructive;
  return /(^|\.)(remover|apagar|eliminar|limpar|esvaziar|desinstalar)$/.test(tool.name);
}

export function decide(tool: Pick<Tool, 'risk' | 'internal' | 'app' | 'name'> & { destructive?: boolean }, args: Record<string, unknown>, c: PolicyCtx): Decision {
  if (tool.internal && c.origin === 'proactive') return { action: 'deny', reason: 'Os agentes automáticos não controlam o telefone.' };
  if (c.safe) return { action: 'deny', reason: 'Esta app está em modo seguro depois de falhas. Não lhe toco até sair do modo seguro.' };
  if (tool.risk === 'read') return { action: 'run' };
  if (!c.canAct) return { action: 'suggest', reason: 'O interruptor "Agente pode agir" está desligado: deixo a sugestão.' };
  if (tool.risk === 'external') {
    if (c.origin === 'proactive') return { action: 'suggest', reason: 'Acções que chegam a outras pessoas ou apps ficam como sugestão.' };
    return { action: 'confirm', warn: c.imported ? IMPORT_WARN : c.taint.tainted ? TAINT_WARN : null };
  }
  // write
  if (c.imported && isDestructive(tool)) {
    if (c.origin === 'proactive') return { action: 'suggest', reason: 'Acções de widgets partilhados ficam como sugestão.' };
    return { action: 'confirm', warn: IMPORT_WARN };
  }
  if (taintedArgs(args, c.goal, c.taint).length) {
    if (c.origin === 'proactive') return { action: 'suggest', reason: 'Os dados vieram de conteúdo de fora: deixo a sugestão.' };
    return { action: 'confirm', warn: TAINT_WARN };
  }
  return { action: 'run' };
}
