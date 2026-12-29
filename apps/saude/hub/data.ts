import { useMemo } from 'react';
import { useCalSettings, useMeals } from '../calorias/store';
import { mealTotals } from '../calorias/logic';
import { planOf } from '../fasting/logic';
import { useFasting } from '../fasting/store';
import { useNow } from '../fasting/hooks';
import { useHealth } from '../health/connect';
import { bestSteps } from '../health/sources';
import { useJournal } from '../wellbeing/journal';
import { useNights } from '../wellbeing/sleep';
import { useSteps } from '../wellbeing/steps';
import { useSettings, waterGoalOf } from '../wellbeing/store';
import { useWater } from '../wellbeing/water';
import { plannedFor, useWorkout } from '../workout/store';
import { todayISO } from '@nothing/services/productivity/shared';
import { safetyOf, type HubCtx, type MealLite, type RoutineLite } from './logic';

/*
 * Junta os dados das quatro apps da família Saúde num só contexto para o Saúde Hoje.
 * Só lê os estados que cada app já mantém no telefone; nada sai do aparelho.
 */

export type HubData = {
  /** Jejum e Treino já abriram (o resto aparece quando chega). */
  ready: boolean;
  ctx: HubCtx;
  /** Mensagens de partes que não abriram, para mostrar sem bloquear o resto. */
  errors: string[];
  /** Histórico de passos do telefone (um valor por dia), quando o sensor o fornece. */
  phoneSteps: Record<string, number>;
};

/** light: para o cartão do ecrã inicial, usa a cópia guardada do Health Connect sem pedir uma leitura nova. */
export function useHubData(opts: { light?: boolean } = {}): HubData {
  const fast = useFasting();
  const w = useWorkout();
  const meals = useMeals();
  const [cal, , calReady] = useCalSettings();
  const [settings] = useSettings();
  const { log } = useWater();
  const { nights } = useNights();
  const { entries } = useJournal();
  const phone = useSteps(false);
  const hc = useHealth(!opts.light);
  // Actualiza a cada minuto com jejum ou treino em curso; senão, a cada cinco minutos.
  const now = useNow(true, fast.active || w.active ? 60000 : 300000);

  const ctx = useMemo<HubCtx>(() => {
    const today = todayISO();
    const planned = w.ready ? plannedFor(today, w) : null;
    const routine: RoutineLite | null = planned
      ? { name: planned.name, items: planned.items.map((it) => ({ sets: it.sets, reps: it.reps, seconds: it.seconds, rest: it.rest, kind: it.ex.kind })) }
      : null;
    const mealList: MealLite[] | null = meals.ready && !meals.error
      ? meals.meals.map((m) => ({ at: m.at, day: m.day, kind: m.kind, kcal: Math.round(mealTotals(m.items).kcal) }))
      : null;
    const hcToday = hc.days[today] ?? {};
    const steps = bestSteps(phone.status === 'ok' ? phone.read?.steps : null, hcToday.steps);
    const reference = calReady && typeof cal.reference === 'number' && cal.reference > 0 ? cal.reference : null;
    return {
      now,
      safety: safetyOf({ flags: fast.flags, checked: fast.checked, hideKcal: !!cal.hideNumbers, kcalReference: reference }),
      fasting: { active: fast.active, history: fast.history, plan: planOf(fast.plan, fast.customH) },
      water: { log: log ?? {}, goal: waterGoalOf(settings) },
      steps: { today: steps.from ? steps.steps : null, goal: settings.stepGoal, source: steps.from },
      workout: {
        sessions: w.sessions.map((s) => ({ startedAt: s.startedAt, endedAt: s.endedAt, name: s.name })),
        circuits: w.circuits.map((c) => ({ at: c.at, minutes: c.minutes })),
        active: w.active ? { startedAt: w.active.startedAt, name: w.active.name } : null,
        planned: routine,
      },
      sleep: { nights: nights.map((n) => ({ day: n.day, bed: n.bed, wake: n.wake, quality: n.quality })), goal: settings.sleepGoal, bedtime: settings.bedtime },
      moods: entries.map((e) => ({ day: e.day, at: e.at, mood: e.mood })),
      meals: mealList,
      kcalReference: reference,
      hcDays: hc.days,
      body: w.body,
    };
  }, [now, fast, w, meals, cal, calReady, settings, log, nights, entries, phone.status, phone.read?.steps, hc.days]);

  const errors = meals.ready && meals.error ? ['O diário das Calorias não abriu; as refeições ficam fora de hoje.'] : [];
  const phoneSteps = phone.read?.history && typeof phone.read.history === 'object' ? phone.read.history : EMPTY;
  return { ready: fast.ready && w.ready, ctx, errors, phoneSteps };
}

const EMPTY: Record<string, number> = {};
