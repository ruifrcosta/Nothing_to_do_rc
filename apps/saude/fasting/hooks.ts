import { useEffect, useMemo, useState } from 'react';
import { mealTotals } from '../calorias/logic';
import { useCalSettings, useMeals } from '../calorias/store';
import { todayKey, useSettings, waterGoalOf, waterOn } from '../wellbeing/store';
import { useWater } from '../wellbeing/water';

/** Relógio que avança enquanto há jejum em curso. */
export function useNow(active: boolean, ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) { setNow(Date.now()); return; }
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [active, ms]);
  return now;
}

/** Água de hoje e meta diária, partilhadas com o Bem-estar. */
export function useWaterToday() {
  const [settings] = useSettings();
  const { log, add } = useWater();
  const goal = waterGoalOf(settings);
  return { log, add, goal, today: waterOn(log, todayKey()) };
}

/**
 * Calorias registadas no diário da app Calorias, por dia. Se a pessoa escolheu registar sem números
 * (Calorias, definições) ou o diário não abriu, não mostra nada.
 */
export function useKcal() {
  const meals = useMeals();
  const [cal, , calReady] = useCalSettings();
  return useMemo(() => {
    const byDay: Record<string, number> = {};
    const count: Record<string, number> = {};
    if (meals.ready && !meals.error) {
      for (const m of meals.meals) {
        byDay[m.day] = (byDay[m.day] ?? 0) + mealTotals(m.items).kcal;
        count[m.day] = (count[m.day] ?? 0) + 1;
      }
    }
    const today = todayKey();
    const visible = calReady && meals.ready && !meals.error && !cal.hideNumbers;
    return {
      visible,
      byDay: visible ? byDay : {},
      today: visible && count[today] ? Math.round(byDay[today] ?? 0) : null,
      mealsToday: visible ? count[today] ?? 0 : 0,
    };
  }, [meals, cal.hideNumbers, calReady]);
}
