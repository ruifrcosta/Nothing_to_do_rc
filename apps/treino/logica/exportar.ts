/*
 * Exportar o histórico do Treino em CSV (uma linha por série feita), para guardar ou levar para uma folha de cálculo.
 * Ideia de funcionalidade do openGym (exportar em CSV e JSON; AGPL-3.0, só a ideia, nenhum código copiado).
 * Função pura, testada em __tests__/treino-exportar.test.ts.
 */
import type { WorkoutSession } from './tipos';

const cel = (v: string | number) => { const s = String(v); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const pad = (n: number) => String(n).padStart(2, '0');
const dataHora = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const num = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') : '');

export const CABECALHO_CSV = ['data', 'treino', 'exercicio', 'serie', 'tipo', 'repeticoes', 'kg', 'segundos', 'km', 'rir', 'rpe', 'recorde'];

/** CSV com ponto e vírgula (o separador que as folhas de cálculo em português abrem bem) e vírgula decimal. */
export function sessoesCsv(sessions: WorkoutSession[], nomeDe: (ex: { id: string; name: string }) => string = (e) => e.name): string {
  const linhas = [CABECALHO_CSV.join(';')];
  const ordenadas = [...sessions].filter((s) => s && Number.isFinite(s.startedAt)).sort((a, b) => a.startedAt - b.startedAt);
  for (const s of ordenadas) {
    for (const e of s.exercises ?? []) {
      let n = 0;
      for (const set of e.sets ?? []) {
        if (!set.done) continue;
        n++;
        linhas.push([
          dataHora(s.startedAt), cel(s.name), cel(nomeDe(e.ex)), n, set.type ?? 'normal',
          set.reps || '', set.kg ? num(set.kg) : '', set.seconds || '', set.km ? num(set.km) : '',
          set.rir ?? '', set.rpe ?? '', set.pr ? 'sim' : '',
        ].join(';'));
      }
    }
  }
  return linhas.join('\n');
}
