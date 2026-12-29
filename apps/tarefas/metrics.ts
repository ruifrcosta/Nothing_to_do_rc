import { registerMetric } from '@nothing/services/dados/metrics';
import { getTasks } from './store';

/*
 * Tarefas feitas no registo de métricas do NOTHING: "quantas tarefas fiz esta semana" responde sem modelo e a
 * camada de dados vê o ritmo de cada dia.
 */

let done = false;
export function registerTaskMetrics() {
  if (done) return;
  done = true;
  registerMetric({
    id: 'tarefas.feitas', label: 'Tarefas feitas', unit: 'tarefas', app: 'tasks', daily: 'sum', higherIsBetter: true,
    read: async (days) => {
      try {
        const from = Date.now() - days * 86_400_000;
        return (await getTasks()).tasks.filter((t) => t.done && typeof t.doneAt === 'number' && t.doneAt >= from).map((t) => ({ t: t.doneAt as number, v: 1 }));
      } catch { return []; }
    },
  });
}
registerTaskMetrics();
