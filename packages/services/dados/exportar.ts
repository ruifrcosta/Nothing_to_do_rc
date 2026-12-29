import { csvCell } from './format';
import { dayLabel, type Daily } from './models';

/*
 * Exportação dos dados em CSV (valores diários de cada métrica), para a pessoa partilhar pela folha
 * de partilha do sistema. Só sai do telefone o que a pessoa escolher partilhar.
 */

export type CsvSeries = { metric: { id: string; label: string; unit: string; app: string }; daily: Daily[] };

/** CSV com uma linha por métrica e dia: metrica, nome, unidade, app, dia, valor, pontos. */
export function toCsv(series: CsvSeries[]): string {
  const lines = ['metrica,nome,unidade,app,dia,valor,pontos'];
  for (const s of series) {
    for (const d of s.daily) {
      lines.push([s.metric.id, s.metric.label, s.metric.unit, s.metric.app, dayLabel(d.t), d.v, d.n].map(csvCell).join(','));
    }
  }
  return lines.join('\n');
}
