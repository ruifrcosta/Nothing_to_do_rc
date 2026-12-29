import { safeAll } from '@nothing/core/db';
import { getMetric, registerMetric, type Point } from './metrics';
import { addDays, startOfDay } from './models';
import './store';

/*
 * Métricas do próprio NOTHING, para o ecrã Dados ter séries mesmo antes de as apps registarem as suas:
 * apps abertas por dia (da aprendizagem no aparelho), falhas da app por dia e tempo de arranque.
 * Lidas do SQLite do telefone; nada sai do aparelho.
 */

const DAY = 86400000;

/** Pontos a zero ao meio-dia de cada dia entre from e to: dias sem falhas contam como zero, não como falta de dados. */
export function zeroDays(from: number, to: number): Point[] {
  const out: Point[] = [];
  for (let t = startOfDay(from); t <= startOfDay(to); t = addDays(t, 1)) out.push({ t: t + DAY / 2, v: 0 });
  return out;
}

export function registerAppMetrics() {
  if (!getMetric('nothing.aberturas')) registerMetric({
    id: 'nothing.aberturas', label: 'Apps abertas', unit: 'aberturas', app: 'inicio', daily: 'sum',
    read: async (days) => {
      const rows = await safeAll<{ at: number }>("select at from learn_events where kind = 'open' and at >= ? order by at asc limit 20000", [Date.now() - days * DAY]);
      return rows.map((r) => ({ t: r.at, v: 1 }));
    },
  });
  if (!getMetric('nothing.falhas')) registerMetric({
    id: 'nothing.falhas', label: 'Falhas da app', unit: 'falhas', app: 'inicio', daily: 'sum', higherIsBetter: false,
    read: async (days) => {
      const since = Date.now() - days * DAY;
      const rows = await safeAll<{ at: number }>("select at from dados_app where kind in ('falha', 'fatal', 'nativo', 'anr', 'erro') and at >= ? order by at asc", [since]);
      const first = await safeAll<{ at: number | null }>('select min(at) as at from dados_app where at >= ?', [since]);
      const start = first[0]?.at;
      return [...(start ? zeroDays(start, Date.now()) : []), ...rows.map((r) => ({ t: r.at, v: 1 }))];
    },
  });
  if (!getMetric('nothing.arranque')) registerMetric({
    id: 'nothing.arranque', label: 'Arranque da app', unit: 'ms', app: 'inicio', daily: 'mean', higherIsBetter: false,
    read: async (days) => {
      const rows = await safeAll<{ at: number; ms: number }>("select at, ms from dados_app where kind = 'arranque' and ms is not null and at >= ? order by at asc", [Date.now() - days * DAY]);
      return rows.map((r) => ({ t: r.at, v: r.ms }));
    },
  });
}
