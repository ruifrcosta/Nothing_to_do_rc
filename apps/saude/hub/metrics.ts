import { db, loadRows } from '@nothing/core/db';
import { load } from '@nothing/core/storage';
import { registerMetric, type Point } from '@nothing/services/dados/metrics';
import { getFasting } from '../fasting/store';
import { getHealth } from '../health/connect';
import { KEYS, read, type Entry, type Night, type WaterLog } from '../wellbeing/store';
import { loadTreino } from '@nothing/services/treino/ponte';
import {
  fastingPoints, kcalPoints, moodPoints, sleepPoints, stepPoints, waterPoints, weightPoints, type HcDayLite,
} from './logic';
import { tSaude } from '../i18n';

/*
 * Séries da família Saúde no registo de métricas do FDAIE (packages/services/dados/metrics.ts), para os modelos
 * de análise e previsão. Cada leitura é protegida: um erro devolve uma lista vazia e nunca chega ao ecrã.
 * Com a perturbação do comportamento alimentar marcada no Jejum, ou com as Calorias sem números, as calorias e o
 * peso ficam vazios, para nenhum modelo os usar.
 */

const APP = 'health-today';

async function guard(f: () => Promise<Point[]>): Promise<Point[]> {
  try { const r = await f(); return Array.isArray(r) ? r : []; } catch { return []; }
}
async function hcDays(): Promise<Record<string, HcDayLite>> {
  try { return (await getHealth()).days ?? {}; } catch { return {}; }
}
/** Calorias e peso só quando a pessoa não marcou a perturbação alimentar nem escolheu registar sem números. */
export async function bodyDataAllowed(): Promise<boolean> {
  try {
    const f = await getFasting();
    if (f.flags?.eatingDisorder) return false;
    const cal = await load<{ hideNumbers?: boolean } | null>('calorias:settings', null);
    return !cal?.hideNumbers;
  } catch { return false; }
}

let done = false;

/** Regista as séries uma vez (chamado ao importar o Saúde Hoje). */
export function registerHealthMetrics() {
  if (done) return;
  done = true;

  registerMetric({
    id: 'saude.jejum.horas', get label() { return tSaude('hub_metrics.horas_jejum'); }, unit: 'h', app: APP, daily: 'max', higherIsBetter: undefined,
    read: (days) => guard(async () => {
      const f = await getFasting();
      return fastingPoints(f.history, Date.now(), days);
    }),
  });

  registerMetric({
    id: 'saude.agua.ml', get label() { return tSaude('hub_metrics.agua'); }, unit: 'ml', app: APP, daily: 'sum', higherIsBetter: true,
    read: (days) => guard(async () => waterPoints(await read<WaterLog>(KEYS.water, {}), await hcDays(), Date.now(), days)),
  });

  // 'saude.treino.min' é registada pela app Treino (apps/treino/metrics.ts).

  registerMetric({
    id: 'saude.sono.h', get label() { return tSaude('hub_metrics.horas_sono'); }, unit: 'h', app: APP, daily: 'last', higherIsBetter: true,
    read: (days) => guard(async () => sleepPoints(await read<Night[]>(KEYS.sleep, []), await hcDays(), Date.now(), days)),
  });

  registerMetric({
    id: 'saude.humor', get label() { return tSaude('hub_metrics.humor'); }, unit: '1-5', app: APP, daily: 'mean', higherIsBetter: true,
    read: (days) => guard(async () => {
      const entries = await read<Entry[]>(KEYS.journal, []);
      // Só o dia, a hora e o humor; o texto do diário nunca é lido.
      return moodPoints((Array.isArray(entries) ? entries : []).map((e) => ({ day: e.day, at: e.at, mood: e.mood })), Date.now(), days);
    }),
  });

  registerMetric({
    id: 'saude.kcal', get label() { return tSaude('hub_metrics.calorias_registadas'); }, unit: 'kcal', app: APP, daily: 'sum', higherIsBetter: undefined,
    read: (days) => guard(async () => {
      if (!(await bodyDataAllowed())) return [];
      const d = await db();
      const from = Date.now() - Math.max(1, days) * 86400000;
      const rows = await d.getAllAsync<{ at: number; day: string; kind: string; kcal: number }>('select at, day, kind, kcal from calorie_meals where at >= ? order by at', [from]);
      return kcalPoints(rows.map((r) => ({ at: Number(r.at), day: r.day, kind: r.kind, kcal: Number(r.kcal) })), Date.now(), days);
    }),
  });

  registerMetric({
    id: 'saude.passos', get label() { return tSaude('hub_metrics.passos'); }, unit: 'passos', app: APP, daily: 'max', higherIsBetter: true,
    read: (days) => guard(async () => {
      const phone: Record<string, number> = {};
      try { for (const r of await loadRows<{ day: string; steps: number }>('wellbeing_steps')) if (r && typeof r.day === 'string') phone[r.day] = Number(r.steps) || 0; } catch {}
      return stepPoints(phone, await hcDays(), Date.now(), days);
    }),
  });

  registerMetric({
    id: 'saude.peso', get label() { return tSaude('hub_metrics.peso'); }, unit: 'kg', app: APP, daily: 'last', higherIsBetter: undefined,
    read: (days) => guard(async () => {
      if (!(await bodyDataAllowed())) return [];
      const w = await loadTreino();
      return weightPoints(w.body, await hcDays(), Date.now(), days);
    }),
  });
}
