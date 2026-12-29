import { registerSearchActions } from '@nothing/core/search';
import { listTools } from '@nothing/services/agente/tools';
import { loadToolWeights } from '@nothing/services/agente/feedback';
import { searchActions } from './pesquisa';
import { openAgentPanel } from './store';

/*
 * Liga o agente do FDAIE à pesquisa universal do NOTHING: para o texto escrito, a pesquisa mostra "Fazer: ..."
 * com as ferramentas que o reconhecem. Tocar abre o painel do agente, que corre o passo com as regras de
 * segurança (confirmação no que é externo, Desfazer no que muda dados).
 */

let weights: Record<string, number> = {};
let readAt = 0;
function refreshWeights() {
  if (Date.now() - readAt < 60000) return;
  readAt = Date.now();
  loadToolWeights().then((w) => { weights = w; }).catch(() => {});
}

let registered = false;
export function registerAgentSearch() {
  if (registered) return;
  registered = true;
  registerSearchActions((q) => {
    refreshWeights();
    return searchActions(q, listTools(), weights, 3).map((a) => ({
      id: a.id,
      title: a.title,
      subtitle: a.subtitle,
      risk: a.risk,
      run: () => openAgentPanel({ kind: 'passo', tool: a.tool, args: a.args, label: a.title.replace(/^Fazer: /, '') }),
    }));
  });
}

registerAgentSearch();
