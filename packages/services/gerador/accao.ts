import type { ToolRisk } from '../agente/tools';

/*
 * O que acontece quando a pessoa toca numa acção de um widget gerado. As regras são as do agente
 * (docs/AGENTE.md): leitura corre; mudanças nos dados da pessoa correm no sítio, com Desfazer; tudo o que chega a
 * outra pessoa, app ou site (externo) nunca corre a partir de um widget e abre a confirmação no FDAIE. Com
 * "Agente pode agir" desligado, as mudanças também vão para o FDAIE, onde ficam como sugestão. Num widget importado
 * de um código partilhado, apagar também vai para a confirmação no FDAIE.
 */
import { isDestructive } from '../agente/policy';

export type ModoAccao =
  | { modo: 'correr' }
  | { modo: 'fdaie'; motivo: string }
  | { modo: 'recusar'; motivo: string };

export function modoDaAccao(t: { risk: ToolRisk; internal?: boolean; name?: string; destructive?: boolean } | undefined, o: { podeAgir: boolean; seguro: boolean; importado?: boolean }): ModoAccao {
  if (!t) return { modo: 'recusar', motivo: 'Esta acção já não existe neste telefone.' };
  if (t.internal) return { modo: 'recusar', motivo: 'Esta acção só corre a partir do chat do FDAIE.' };
  if (o.seguro) return { modo: 'recusar', motivo: 'Esta app está em modo seguro depois de falhas.' };
  if (t.risk === 'external') return { modo: 'fdaie', motivo: 'Chega a outra pessoa ou app: confirme no FDAIE.' };
  if (t.risk === 'write' && !o.podeAgir) return { modo: 'fdaie', motivo: 'O interruptor "Agente pode agir" está desligado.' };
  if (o.importado && t.risk === 'write' && isDestructive({ name: t.name ?? '', destructive: t.destructive })) return { modo: 'fdaie', motivo: 'Veio de um widget partilhado e apaga dados: confirme no FDAIE.' };
  return { modo: 'correr' };
}
