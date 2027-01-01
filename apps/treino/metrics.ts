// Séries do Treino no registo de métricas do FDAIE (packages/services/dados/metrics.ts): a Saúde Hoje, os modelos
// de análise e os agentes lêem-nas sem importar o Treino. Cada leitura é protegida e nunca lança erro.
import { registerMetric, type Point } from '@nothing/services/dados/metrics';
import { getWorkout } from './store';
import { sessionMinutes, sessionSets, sessionVolume } from './logica/volume';
import { tTreino } from './i18n';

const APP = 'workout';
const DAY = 86400000;
async function guard(f: () => Promise<Point[]>): Promise<Point[]> {
  try { const r = await f(); return Array.isArray(r) ? r : []; } catch { return []; }
}
const since = (days: number) => Date.now() - Math.max(1, days) * DAY;

let done = false;
export function registerWorkoutMetrics() {
  if (done) return;
  done = true;
  // Mesmo id da versão 1 (antes registado pela Saúde Hoje), para os modelos e agentes continuarem a ler.
  registerMetric({
    id: 'saude.treino.min', get label() { return tTreino('metrics.minutos_treino'); }, unit: 'min', app: APP, daily: 'sum', higherIsBetter: true,
    read: (days) => guard(async () => {
      const w = await getWorkout();
      const from = since(days);
      const pts: Point[] = w.sessions.filter((s) => s.startedAt >= from).map((s) => ({ t: s.startedAt, v: sessionMinutes(s) }));
      for (const c of w.circuits) { const t = Date.parse(c.at); if (Number.isFinite(t) && t >= from) pts.push({ t, v: Math.max(0, c.minutes || 0) }); }
      return pts;
    }),
  });
  registerMetric({
    id: 'treino.volume.kg', get label() { return tTreino('metrics.volume_treino'); }, unit: 'kg', app: APP, daily: 'sum', higherIsBetter: true,
    read: (days) => guard(async () => (await getWorkout()).sessions.filter((s) => s.startedAt >= since(days)).map((s) => ({ t: s.startedAt, v: Math.round(sessionVolume(s)) }))),
  });
  registerMetric({
    id: 'treino.series', get label() { return tTreino('metrics.series_treino'); }, unit: 'séries', app: APP, daily: 'sum', higherIsBetter: true,
    read: (days) => guard(async () => (await getWorkout()).sessions.filter((s) => s.startedAt >= since(days)).map((s) => ({ t: s.startedAt, v: sessionSets(s) }))),
  });
  registerMetric({
    id: 'treino.sessoes', get label() { return tTreino('metrics.treinos'); }, unit: 'treinos', app: APP, daily: 'sum', higherIsBetter: true,
    read: (days) => guard(async () => (await getWorkout()).sessions.filter((s) => s.startedAt >= since(days)).map((s) => ({ t: s.startedAt, v: 1 }))),
  });
}
registerWorkoutMetrics();
