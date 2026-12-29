/// <reference types="jest" />
import fs from 'fs';
import path from 'path';
import { NO_FLAGS, planOf, type Fast } from '@nothing/app-saude/fasting/logic';
import {
  LONG_FAST_H, MOVE_MIN, WEIGHTS, askPrompt, bestWindow, contextText, dayKey, dayPlan, dayScore, expectedWaterFraction, fastHoursOn, fastingPoints,
  hubFacts, kcalPoints, kcalValue, lastDays, moodPoints, noonOf, planPrompt, poorSleep, routineIntensity, routineMinutes, rules, safetyOf, shiftDay,
  sleepPoints, stepPoints, timeline, waterOn, waterPoints, weekReview, weekSeries, weightPoints, workoutMinOn, workoutPoints,
  type HubCtx, type RoutineLite, type Safety,
} from '@nothing/app-saude/hub/logic';

const H = 3600000;
const MIN = 60000;
/** Terça-feira, 29 de Dezembro de 2026, 15:00 (hora local). */
const NOW = new Date(2026, 11, 29, 15, 0, 0).getTime();
const TODAY = dayKey(NOW);
const at = (h: number, m = 0, daysAgo = 0) => new Date(2026, 11, 29 - daysAgo, h, m, 0).getTime();
let n = 0;
const fast = (start: number, end: number, targetH = 16): Fast => ({ id: `f${n++}`, start, end, targetH, plan: '16:8' });

const SAFE_ALL: Safety = { fastingChecked: true, fastingAllowed: true, ed: false, showScore: true, showKcal: true, kcalTarget: false };

function ctxOf(p: Omit<Partial<HubCtx>, 'safety'> & { safety?: Partial<Safety> } = {}): HubCtx {
  const { safety, ...rest } = p;
  return {
    now: NOW,
    safety: { ...SAFE_ALL, ...(safety ?? {}) },
    fasting: { active: null, history: [], plan: planOf('16:8') },
    water: { log: {}, goal: 2000 },
    steps: { today: null, goal: 8000, source: null },
    workout: { sessions: [], circuits: [], active: null, planned: null },
    sleep: { nights: [], goal: 480, bedtime: 23 * 60 },
    moods: [],
    meals: [],
    kcalReference: null,
    hcDays: {},
    body: [],
    ...rest,
  };
}

const INTENSE: RoutineLite = { name: 'Pernas', items: [
  { sets: 5, reps: 8, seconds: 0, rest: 120, kind: 'forca' }, { sets: 5, reps: 8, seconds: 0, rest: 120, kind: 'forca' }, { sets: 5, reps: 10, seconds: 0, rest: 90, kind: 'forca' },
] };
const LIGHT: RoutineLite = { name: 'Mobilidade', items: [{ sets: 2, reps: 10, seconds: 0, rest: 30, kind: 'forca' }] };

/** Todos os textos que o Saúde Hoje produz para um contexto, para verificar a escrita. */
function allText(c: HubCtx): string[] {
  const sc = dayScore(c);
  return [
    ...(sc ? [...sc.parts.map((p) => `${p.label} ${p.detail}`), ...sc.missing.map((m) => `${m.label} ${m.reason}`)] : []),
    ...timeline(c).map((t) => `${t.title} ${t.detail ?? ''}`),
    ...rules(c).map((r) => `${r.title} ${r.text} ${r.action?.label ?? ''}`),
    ...dayPlan(c).map((l) => l.text),
    ...weekReview(c),
    ...hubFacts(c),
    planPrompt(c.safety), askPrompt('Pergunta', c.safety),
  ];
}

describe('segurança', () => {
  test('perturbação alimentar desliga pontuação, metas de calorias e o jejum', () => {
    const s = safetyOf({ flags: { ...NO_FLAGS, eatingDisorder: true }, checked: true, hideKcal: false, kcalReference: 2000 });
    expect(s).toMatchObject({ ed: true, showScore: false, showKcal: false, kcalTarget: false, fastingAllowed: false, fastingChecked: true });
  });
  test('outras situações só desligam o jejum', () => {
    const s = safetyOf({ flags: { ...NO_FLAGS, diabetes: true }, checked: true, hideKcal: false, kcalReference: 1800 });
    expect(s).toMatchObject({ ed: false, showScore: true, fastingAllowed: false, kcalTarget: true });
  });
  test('sem a pergunta respondida o jejum não está activo', () => {
    expect(safetyOf({ flags: NO_FLAGS, checked: false, hideKcal: false, kcalReference: null }).fastingAllowed).toBe(false);
  });
  test('calorias sem números escondem a referência', () => {
    const s = safetyOf({ flags: NO_FLAGS, checked: true, hideKcal: true, kcalReference: 2000 });
    expect(s.showKcal).toBe(false);
    expect(s.kcalTarget).toBe(false);
  });
  test('referência inválida não conta', () => {
    expect(safetyOf({ flags: NO_FLAGS, checked: true, hideKcal: false, kcalReference: 0 }).kcalTarget).toBe(false);
  });
});

describe('pontuação do dia', () => {
  test('sem dados não há pontuação e todas as partes ficam fora', () => {
    const s = dayScore(ctxOf())!;
    expect(s.score).toBeNull();
    expect(s.parts).toHaveLength(0);
    expect(s.missing.map((m) => m.id).sort()).toEqual(['agua', 'calorias', 'humor', 'jejum', 'movimento', 'sono']);
  });

  test('com a perturbação alimentar marcada devolve null', () => {
    expect(dayScore(ctxOf({ safety: { showScore: false, ed: true, fastingAllowed: false }, sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 7 * 60, quality: 4 }], goal: 480, bedtime: 1380 } }))).toBeNull();
  });

  test('uma só parte vale a pontuação inteira (pesos renormalizados)', () => {
    const s = dayScore(ctxOf({ sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 5 * 60, quality: 3 }], goal: 480, bedtime: 1380 } }))!;
    expect(s.parts).toHaveLength(1);
    expect(s.parts[0].share).toBe(1);
    expect(s.score).toBe(75);
  });

  test('um dado em falta nunca baixa a pontuação', () => {
    const base = ctxOf({ sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 7 * 60, quality: 4 }], goal: 480, bedtime: 1380 } });
    const full = dayScore(base)!.score;
    expect(full).toBe(100);
    // Passos a zero (sensor sem contagem) e sem treino: movimento fica fora, não baixa.
    expect(dayScore({ ...base, steps: { today: 0, goal: 8000, source: 'telefone' } })!.score).toBe(100);
    // Água sem registo nos últimos dias: fora da conta.
    expect(dayScore({ ...base, water: { log: {}, goal: 2000 } })!.score).toBe(100);
  });

  test('pesos somam 1 e os pontos de cada parte somam a pontuação', () => {
    const c = ctxOf({
      steps: { today: 4000, goal: 8000, source: 'telefone' },
      water: { log: { [TODAY]: [500, 500] }, goal: 2000 },
      sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 6 * 60, quality: 3 }], goal: 480, bedtime: 1380 },
      moods: [{ day: TODAY, at: at(9), mood: 4 }],
    });
    const s = dayScore(c)!;
    expect(s.parts.reduce((a, p) => a + p.share, 0)).toBeCloseTo(1, 6);
    expect(Math.round(s.parts.reduce((a, p) => a + p.points, 0))).toBe(s.score);
    const w = WEIGHTS.movimento + WEIGHTS.agua + WEIGHTS.sono + WEIGHTS.humor;
    const expected = (WEIGHTS.movimento * 0.5 + WEIGHTS.agua * 0.5 + WEIGHTS.sono * (420 / 480) + WEIGHTS.humor * (0.5 + 3 / 8)) / w;
    expect(s.score).toBe(Math.round(expected * 100));
  });

  test('água conta com zero hoje quando o registo está em uso', () => {
    const c = ctxOf({ water: { log: { [shiftDay(TODAY, 2)]: [250] }, goal: 2000 }, moods: [{ day: TODAY, at: at(9), mood: 5 }] });
    const s = dayScore(c)!;
    const agua = s.parts.find((p) => p.id === 'agua')!;
    expect(agua.value).toBe(0);
    expect(s.score).toBeLessThan(100);
  });

  test('água do relógio conta quando é maior', () => {
    const c = ctxOf({ water: { log: { [TODAY]: [250] }, goal: 2000 }, hcDays: { [TODAY]: { waterMl: 1000 } } });
    expect(waterOn(c, TODAY)).toBe(1000);
    expect(dayScore(c)!.parts.find((p) => p.id === 'agua')!.value).toBe(0.5);
  });

  test('movimento: o melhor entre passos e minutos de treino', () => {
    const c = ctxOf({
      steps: { today: 2000, goal: 8000, source: 'telefone' },
      workout: { sessions: [{ startedAt: at(7), endedAt: at(7, 30), name: 'Força' }], circuits: [], active: null, planned: null },
    });
    const p = dayScore(c)!.parts.find((x) => x.id === 'movimento')!;
    expect(p.value).toBe(1);
    expect(p.detail).toContain(`${MOVE_MIN} min de treino`);
  });

  test('movimento só com treino, sem passos', () => {
    const c = ctxOf({ workout: { sessions: [{ startedAt: at(7), endedAt: at(7, 15), name: 'Força' }], circuits: [], active: null, planned: null } });
    expect(dayScore(c)!.parts.find((x) => x.id === 'movimento')!.value).toBe(0.5);
  });

  test('jejum: progresso do jejum em curso, sem contar além da meta', () => {
    const c = ctxOf({ fasting: { active: { start: NOW - 8 * H, targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') } });
    expect(dayScore(c)!.parts.find((x) => x.id === 'jejum')!.value).toBe(0.5);
    const over = ctxOf({ fasting: { active: { start: NOW - 20 * H, targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') } });
    expect(dayScore(over)!.parts.find((x) => x.id === 'jejum')!.value).toBe(1);
  });

  test('jejum: o maior jejum terminado hoje', () => {
    const c = ctxOf({ fasting: { active: null, history: [fast(at(20, 0, 1), at(10)), fast(at(18, 0, 2), at(10, 0, 1))], plan: planOf('16:8') } });
    const p = dayScore(c)!.parts.find((x) => x.id === 'jejum')!;
    expect(p.value).toBeCloseTo(14 / 16, 5);
    expect(p.detail).toContain('Terminado hoje');
  });

  test('jejum fica fora quando não está activo para a pessoa', () => {
    const c = ctxOf({ safety: { fastingAllowed: false }, fasting: { active: { start: NOW - 8 * H, targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') } });
    const s = dayScore(c)!;
    expect(s.parts.find((x) => x.id === 'jejum')).toBeUndefined();
    expect(s.missing.find((m) => m.id === 'jejum')!.reason).toContain('não está activo');
  });

  test('humor tem peso pequeno e nunca abaixo de metade', () => {
    const c = ctxOf({ moods: [{ day: TODAY, at: at(8), mood: 5 }, { day: TODAY, at: at(12), mood: 1 }] });
    const p = dayScore(c)!.parts.find((x) => x.id === 'humor')!;
    expect(p.value).toBe(0.5);
    expect(WEIGHTS.humor).toBeLessThan(WEIGHTS.sono);
  });

  test('calorias só com referência definida e refeições hoje', () => {
    const meals = [{ at: at(13), day: TODAY, kind: 'almoco', kcal: 900 }];
    const without = dayScore(ctxOf({ meals }))!;
    expect(without.parts.find((x) => x.id === 'calorias')).toBeUndefined();
    const withRef = dayScore(ctxOf({ meals, kcalReference: 2000, safety: { kcalTarget: true } }))!;
    expect(withRef.parts.find((x) => x.id === 'calorias')!.value).toBe(1);
    const noMeals = dayScore(ctxOf({ meals: [], kcalReference: 2000, safety: { kcalTarget: true } }))!;
    expect(noMeals.missing.find((m) => m.id === 'calorias')!.reason).toContain('Sem refeições');
  });

  test('calorias: abaixo da referência não penaliza; acima de 150% vale zero', () => {
    expect(kcalValue(500, 2000)).toBe(1);
    expect(kcalValue(2200, 2000)).toBe(1);
    expect(kcalValue(2600, 2000)).toBeCloseTo(0.5, 5);
    expect(kcalValue(3000, 2000)).toBe(0);
    expect(kcalValue(1000, 0)).toBe(0);
  });
});

describe('linha do tempo', () => {
  test('ordena sono, jejum, fases, refeição, treino e humor, com a água no fim', () => {
    const c = ctxOf({
      fasting: { active: null, history: [fast(at(20, 0, 1), at(12))], plan: planOf('16:8') },
      sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 7 * 60, quality: 4 }], goal: 480, bedtime: 1380 },
      meals: [{ at: at(12, 30), day: TODAY, kind: 'almoco', kcal: 650 }],
      workout: { sessions: [{ startedAt: at(8), endedAt: at(8, 45), name: 'Força' }], circuits: [], active: null, planned: null },
      moods: [{ day: TODAY, at: at(14), mood: 4 }],
      water: { log: { [TODAY]: [250, 500] }, goal: 2000 },
    });
    const t = timeline(c);
    const kinds = t.map((x) => x.kind);
    expect(kinds[kinds.length - 1]).toBe('agua');
    expect(t[t.length - 1].at).toBeNull();
    expect(t[t.length - 1].detail).toBe('750 ml em 2 registos');
    const timed = t.filter((x) => x.at !== null).map((x) => x.at as number);
    expect([...timed].sort((a, b) => a - b)).toEqual(timed);
    expect(t.find((x) => x.id === 'acordar')!.at).toBe(at(7));
    expect(t.some((x) => x.title === 'Terminou o jejum' && x.detail!.includes('meta cumprida'))).toBe(true);
    // O jejum começou ontem: o início não aparece hoje, mas as fases de hoje sim.
    expect(t.some((x) => x.title === 'Começou o jejum')).toBe(false);
    expect(t.filter((x) => x.kind === 'fase').every((x) => (x.at as number) >= at(0) && (x.at as number) <= at(12))).toBe(true);
    expect(t.find((x) => x.kind === 'refeicao')!.detail).toBe('Cerca de 650 kcal');
  });

  test('jejum em curso: início, fases até agora e nunca além da meta', () => {
    const c = ctxOf({ fasting: { active: { start: at(1), targetH: 12, plan: '12:12' }, history: [], plan: planOf('12:12') } });
    const t = timeline(c);
    expect(t[0].title).toBe('Começou o jejum');
    const fases = t.filter((x) => x.kind === 'fase');
    expect(fases.length).toBeGreaterThan(0);
    expect(fases.every((x) => (x.at as number) <= NOW && (x.at as number) <= at(1) + 12 * H)).toBe(true);
  });

  test('sem o jejum activo para a pessoa, mostra só início e fim, sem fases', () => {
    const c = ctxOf({ safety: { fastingAllowed: false, ed: true, showScore: false, showKcal: false }, fasting: { active: { start: at(1), targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') },
      meals: [{ at: at(13), day: TODAY, kind: 'almoco', kcal: 700 }] });
    const t = timeline(c);
    expect(t.some((x) => x.kind === 'fase')).toBe(false);
    expect(t.find((x) => x.kind === 'refeicao')!.detail).toBeUndefined();
  });

  test('sono do relógio sem hora fica como linha do dia', () => {
    const t = timeline(ctxOf({ hcDays: { [TODAY]: { sleepMin: 400 } } }));
    expect(t[0]).toMatchObject({ kind: 'sono', at: null, detail: '6 h 40 min, do relógio' });
  });

  test('vazio quando não há nada hoje', () => {
    expect(timeline(ctxOf({ moods: [{ day: shiftDay(TODAY, 1), at: at(9, 0, 1), mood: 3 }] }))).toEqual([]);
  });

  test('treino em curso e circuito aparecem', () => {
    const c = ctxOf({ workout: { sessions: [], circuits: [{ at: new Date(at(7)).toISOString(), minutes: 20 }], active: { startedAt: at(14, 30), name: 'Peito' }, planned: null } });
    const t = timeline(c);
    expect(t.map((x) => x.title)).toEqual(['Circuito guiado', 'Peito, em curso']);
    expect(t[1].detail).toBe('30 min até agora');
  });
});

describe('intensidade do treino', () => {
  test('rotina com muitas séries é exigente', () => {
    expect(routineIntensity(INTENSE)).toBe('intenso');
    expect(routineIntensity(LIGHT)).toBe('leve');
    expect(routineIntensity({ name: 'Médio', items: [{ sets: 4, reps: 10, seconds: 0, rest: 60, kind: 'forca' }, { sets: 4, reps: 10, seconds: 0, rest: 60, kind: 'forca' }] })).toBe('moderado');
  });
  test('cardio de 20 minutos ou mais é exigente', () => {
    expect(routineIntensity({ name: 'Corrida', items: [{ sets: 1, reps: 0, seconds: 1500, rest: 0, kind: 'cardio' }] })).toBe('intenso');
  });
  test('sem rotina ou sem exercícios não há intensidade', () => {
    expect(routineIntensity(null)).toBeNull();
    expect(routineIntensity({ name: 'Vazia', items: [] })).toBeNull();
  });
  test('duração estimada inclui descansos', () => {
    expect(routineMinutes({ name: 'x', items: [{ sets: 3, reps: 10, seconds: 0, rest: 60, kind: 'forca' }] })).toBe(Math.round((3 * 30 + 2 * 60) / 60));
  });
});

describe('regras entre apps', () => {
  const longFast = { active: { start: NOW - 15 * H, targetH: 18, plan: '18:6' as const }, history: [], plan: planOf('18:6') };

  test('treino exigente durante jejum longo sugere sessão mais leve ou terminar o jejum', () => {
    const r = rules(ctxOf({ fasting: longFast, workout: { sessions: [], circuits: [], active: null, planned: INTENSE } }));
    const x = r.find((a) => a.id === 'treino-jejum-longo')!;
    expect(x.tone).toBe('cuidado');
    expect(x.text).toContain('mais leve');
    expect(x.text).toContain('termine o jejum');
  });
  test('treino leve ou jejum curto não disparam a regra', () => {
    expect(rules(ctxOf({ fasting: longFast, workout: { sessions: [], circuits: [], active: null, planned: LIGHT } })).some((a) => a.id === 'treino-jejum-longo')).toBe(false);
    const short = { ...longFast, active: { ...longFast.active, start: NOW - (LONG_FAST_H - 2) * H } };
    expect(rules(ctxOf({ fasting: short, workout: { sessions: [], circuits: [], active: null, planned: INTENSE } })).some((a) => a.id === 'treino-jejum-longo')).toBe(false);
  });
  test('treino em curso durante jejum longo dispara a regra', () => {
    expect(rules(ctxOf({ fasting: longFast, workout: { sessions: [], circuits: [], active: { startedAt: NOW - 10 * MIN, name: 'Peito' }, planned: null } })).some((a) => a.id === 'treino-jejum-longo')).toBe(true);
  });
  test('treino já feito hoje não volta a avisar', () => {
    const c = ctxOf({ fasting: longFast, workout: { sessions: [{ startedAt: at(7), endedAt: at(7, 50), name: 'Pernas' }], circuits: [], active: null, planned: INTENSE } });
    expect(rules(c).some((a) => a.id === 'treino-jejum-longo')).toBe(false);
  });

  test('pouca água num dia de jejum, à tarde', () => {
    const c = ctxOf({ fasting: longFast, water: { log: { [TODAY]: [250] }, goal: 2000 } });
    const x = rules(c).find((a) => a.id === 'agua-jejum')!;
    expect(x.action).toEqual({ label: 'Água + 250 ml', do: 'agua' });
  });
  test('sem aviso de água de manhã cedo, com água suficiente ou sem jejum', () => {
    const morning = ctxOf({ now: at(9), fasting: { ...longFast, active: { ...longFast.active, start: at(9) - 13 * H } } });
    expect(rules(morning).some((a) => a.id === 'agua-jejum')).toBe(false);
    expect(rules(ctxOf({ fasting: longFast, water: { log: { [TODAY]: [500, 500] }, goal: 2000 } })).some((a) => a.id === 'agua-jejum')).toBe(false);
    expect(rules(ctxOf({ water: { log: { [TODAY]: [250] }, goal: 2000 } })).some((a) => a.id === 'agua-jejum')).toBe(false);
  });
  test('água esperada cresce ao longo do dia', () => {
    expect(expectedWaterFraction(at(7))).toBe(0);
    expect(expectedWaterFraction(at(14))).toBeCloseTo(0.5, 5);
    expect(expectedWaterFraction(at(21))).toBe(1);
  });

  test('treino feito: proteína na janela de refeições', () => {
    const withFast = rules(ctxOf({ fasting: { ...longFast, active: { ...longFast.active, start: NOW - 2 * H } }, workout: { sessions: [{ startedAt: at(7), endedAt: at(7, 40), name: 'Força' }], circuits: [], active: null, planned: null } }));
    expect(withFast.find((a) => a.id === 'proteina')!.text).toContain('janela de refeições');
    const noFast = rules(ctxOf({ workout: { sessions: [{ startedAt: at(7), endedAt: at(7, 40), name: 'Força' }], circuits: [], active: null, planned: null } }));
    expect(noFast.find((a) => a.id === 'proteina')!.text).toContain('próxima refeição');
    const ed = rules(ctxOf({ safety: { ed: true, fastingAllowed: false, showScore: false, showKcal: false }, workout: { sessions: [{ startedAt: at(7), endedAt: at(7, 40), name: 'Força' }], circuits: [], active: null, planned: null } }));
    expect(ed.some((a) => a.id === 'proteina')).toBe(false);
  });

  test('noite curta: plano mais leve, com jejum mais curto só quando o jejum está activo', () => {
    const nights = [{ day: TODAY, bed: 1 * 60, wake: 6 * 60, quality: 3 }];
    const x = rules(ctxOf({ sleep: { nights, goal: 480, bedtime: 1380 } })).find((a) => a.id === 'sono-curto')!;
    expect(x.text).toContain('5 h');
    expect(x.text).toContain('jejum mais curto');
    const y = rules(ctxOf({ safety: { fastingAllowed: false }, sleep: { nights, goal: 480, bedtime: 1380 } })).find((a) => a.id === 'sono-curto')!;
    expect(y.text).not.toContain('jejum');
  });
  test('má qualidade de sono também conta como noite curta', () => {
    const c = ctxOf({ sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 7 * 60, quality: 2 }], goal: 480, bedtime: 1380 } });
    expect(poorSleep(c)).toEqual({ min: 480, quality: 2 });
    expect(poorSleep(ctxOf({ sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 7 * 60, quality: 4 }], goal: 480, bedtime: 1380 } }))).toBeNull();
    expect(poorSleep(ctxOf())).toBeNull();
  });

  test('melhor janela de jejum a partir do histórico', () => {
    const history = Array.from({ length: 8 }, (_, i) => fast(at(20, 0, i + 2), at(12, 0, i + 1)));
    const win = bestWindow(history, planOf('16:8'), NOW)!;
    expect(win.startMin).toBe(21 * 60);
    expect(win.endMin).toBe(13 * 60);
    const r = rules(ctxOf({ fasting: { active: null, history, plan: planOf('16:8') } })).find((a) => a.id === 'melhor-janela')!;
    expect(r.text).toContain('21:00');
    expect(bestWindow([], planOf('16:8'), NOW)).toBeNull();
  });
  test('sem melhor janela com jejum em curso', () => {
    const history = Array.from({ length: 8 }, (_, i) => fast(at(20, 0, i + 2), at(12, 0, i + 1)));
    expect(rules(ctxOf({ fasting: { active: { start: NOW - H, targetH: 16, plan: '16:8' }, history, plan: planOf('16:8') } })).some((a) => a.id === 'melhor-janela')).toBe(false);
  });

  test('meta cumprida sugere terminar, sem propor ir além', () => {
    const r = rules(ctxOf({ fasting: { active: { start: NOW - 17 * H, targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') } }));
    const x = r.find((a) => a.id === 'meta-jejum')!;
    expect(x.action?.do).toBe('terminar-jejum');
    expect(x.text).toContain('Não é preciso ir além do plano');
  });
  test('mais de 24 horas: aviso de cuidado em primeiro lugar', () => {
    const r = rules(ctxOf({ fasting: { active: { start: NOW - 26 * H, targetH: 24, plan: 'custom' }, history: [], plan: planOf('custom', 24) } }));
    expect(r[0].id).toBe('jejum-24h');
    expect(r[0].tone).toBe('cuidado');
    expect(r.some((a) => a.id === 'meta-jejum')).toBe(false);
  });

  test('revisão semanal só ao domingo e à segunda', () => {
    const data = { workout: { sessions: [{ startedAt: at(7, 0, 2), endedAt: at(7, 40, 2), name: 'Força' }], circuits: [], active: null, planned: null } };
    expect(rules(ctxOf(data)).some((a) => a.id === 'revisao-semanal')).toBe(false);
    const monday = new Date(2026, 11, 28, 18, 0).getTime();
    expect(rules(ctxOf({ ...data, now: monday })).some((a) => a.id === 'revisao-semanal')).toBe(true);
  });

  test('perturbação alimentar: nenhuma regra de jejum, mesmo com dados de jejum', () => {
    const c = ctxOf({ safety: { ed: true, fastingAllowed: false, showScore: false, showKcal: false },
      fasting: { active: { start: NOW - 26 * H, targetH: 16, plan: '16:8' }, history: Array.from({ length: 8 }, (_, i) => fast(at(20, 0, i + 2), at(12, 0, i + 1))), plan: planOf('16:8') },
      workout: { sessions: [], circuits: [], active: null, planned: INTENSE } });
    const ids = rules(c).map((a) => a.id);
    for (const id of ['jejum-24h', 'treino-jejum-longo', 'meta-jejum', 'agua-jejum', 'melhor-janela', 'proteina']) expect(ids).not.toContain(id);
  });
});

describe('plano do dia', () => {
  test('jejum em curso com a hora da meta e terminar antes como opção', () => {
    const c = ctxOf({ fasting: { active: { start: at(20, 0, 1), targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') } });
    const p = dayPlan(c);
    expect(p[0].id).toBe('jejum');
    expect(p[0].text).toContain('meta cumprida');
    const c2 = ctxOf({ fasting: { active: { start: NOW - 4 * H, targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') } });
    expect(dayPlan(c2)[0].text).toContain('meta às 03:00');
    expect(dayPlan(c2)[0].text).toContain('Terminar antes');
  });
  test('sem jejum activo para a pessoa não há linha de jejum', () => {
    expect(dayPlan(ctxOf({ safety: { fastingAllowed: false } })).some((l) => l.id === 'jejum')).toBe(false);
  });
  test('água que falta, treino previsto adaptado e sono', () => {
    const c = ctxOf({ water: { log: { [TODAY]: [500] }, goal: 2000 }, workout: { sessions: [], circuits: [], active: null, planned: INTENSE },
      sleep: { nights: [{ day: TODAY, bed: 2 * 60, wake: 6 * 60, quality: 3 }], goal: 480, bedtime: 22 * 60 + 30 } });
    const p = dayPlan(c);
    expect(p.find((l) => l.id === 'agua')!.text).toContain('faltam 1,5 l');
    expect(p.find((l) => l.id === 'movimento')!.text).toContain('Pernas, exigente');
    expect(p.find((l) => l.id === 'movimento')!.text).toContain('versão mais leve');
    expect(p.find((l) => l.id === 'sono')!.text).toContain('22:30');
    expect(p.find((l) => l.id === 'humor')).toBeDefined();
  });
  test('sem treino previsto sugere caminhada com os passos de hoje', () => {
    const p = dayPlan(ctxOf({ steps: { today: 3000, goal: 8000, source: 'telefone' }, moods: [{ day: TODAY, at: at(9), mood: 3 }] }));
    expect(p.find((l) => l.id === 'movimento')!.text).toContain('leva 3 000 de 8 000 passos');
    expect(p.find((l) => l.id === 'humor')).toBeUndefined();
  });
  test('perturbação alimentar: refeições sem números', () => {
    const p = dayPlan(ctxOf({ safety: { ed: true, fastingAllowed: false, showScore: false, showKcal: false } }));
    const r = p.find((l) => l.id === 'refeicoes')!;
    expect(r.text).not.toMatch(/kcal|calorias|proteína/i);
  });
});

describe('factos e pedidos ao modelo local', () => {
  test('factos com jejum, água, treino previsto, sono, humor, calorias e pontuação', () => {
    const c = ctxOf({
      fasting: { active: { start: NOW - 10 * H, targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') },
      water: { log: { [TODAY]: [500] }, goal: 2000 },
      workout: { sessions: [], circuits: [], active: null, planned: INTENSE },
      sleep: { nights: [{ day: TODAY, bed: 23 * 60, wake: 7 * 60, quality: 4 }], goal: 480, bedtime: 1380 },
      moods: [{ day: TODAY, at: at(9), mood: 4 }],
      meals: [{ at: at(13), day: TODAY, kind: 'almoco', kcal: 700 }],
      kcalReference: 2000, safety: { kcalTarget: true },
    });
    const f = hubFacts(c).join('\n');
    expect(f).toContain('Jejum em curso há 10 h');
    expect(f).toContain('Treino previsto para hoje: Pernas, intensidade intenso');
    expect(f).toContain('cerca de 700 kcal, referência de 2 000 kcal');
    expect(f).toContain('Pontuação do dia');
    expect(contextText(['a', 'b'])).toBe('Factos do dia da pessoa (do próprio telefone):\n- a\n- b');
  });
  test('perturbação alimentar: sem calorias, pontuação nem jejum nos factos', () => {
    const c = ctxOf({ safety: { ed: true, fastingAllowed: false, showScore: false, showKcal: false, kcalTarget: false },
      meals: [{ at: at(13), day: TODAY, kind: 'almoco', kcal: 700 }], kcalReference: 2000,
      fasting: { active: { start: NOW - 10 * H, targetH: 16, plan: '16:8' }, history: [], plan: planOf('16:8') } });
    const f = hubFacts(c).join('\n');
    expect(f).not.toMatch(/kcal|Pontuação|Jejum em curso|Plano de jejum/);
    expect(f).toContain('perturbação do comportamento alimentar');
  });
  test('pedidos levam as regras de prudência', () => {
    expect(planPrompt(SAFE_ALL)).toContain('nunca sugiras jejuns mais longos');
    expect(planPrompt(SAFE_ALL)).toContain('jejum, água');
    const ed = { ...SAFE_ALL, ed: true, fastingAllowed: false, showScore: false };
    expect(planPrompt(ed)).toContain('não fales de jejum, calorias');
    expect(planPrompt(ed)).not.toContain('jejum, água');
    expect(askPrompt('  Posso correr hoje?  ', SAFE_ALL).startsWith('Posso correr hoje?\n\n')).toBe(true);
    expect(askPrompt('x', SAFE_ALL)).toContain('não faças diagnósticos');
  });
});

describe('semana', () => {
  test('sete dias, do mais antigo para hoje', () => {
    const days = weekSeries(ctxOf());
    expect(days).toHaveLength(7);
    expect(days[6].day).toBe(TODAY);
    expect(days[0].day).toBe(shiftDay(TODAY, 6));
    expect(lastDays(TODAY, 3)).toEqual([shiftDay(TODAY, 2), shiftDay(TODAY, 1), TODAY]);
  });
  test('séries por dia com jejum, treino, água, sono e passos', () => {
    const c = ctxOf({
      fasting: { active: { start: NOW - 5 * H, targetH: 16, plan: '16:8' }, history: [fast(at(20, 0, 2), at(12, 0, 1))], plan: planOf('16:8') },
      workout: { sessions: [{ startedAt: at(7, 0, 1), endedAt: at(7, 45, 1), name: 'Força' }], circuits: [], active: null, planned: null },
      water: { log: { [shiftDay(TODAY, 1)]: [1000, 500] }, goal: 2000 },
      sleep: { nights: [{ day: shiftDay(TODAY, 1), bed: 23 * 60, wake: 6 * 60, quality: 3 }], goal: 480, bedtime: 1380 },
      hcDays: { [shiftDay(TODAY, 3)]: { steps: 9000, sleepMin: 450 } },
    });
    const d = weekSeries(c);
    const y = d[5];
    expect(y.fastH).toBe(16);
    expect(y.workoutMin).toBe(45);
    expect(y.waterMl).toBe(1500);
    expect(y.sleepH).toBe(7);
    expect(d[6].fastH).toBeCloseTo(5, 5);
    expect(d[3].steps).toBe(9000);
    expect(d[3].sleepH).toBe(7.5);
    expect(fastHoursOn(c, TODAY)).toBeCloseTo(5, 5);
  });
  test('sem jejum activo para a pessoa, as horas de jejum ficam a zero', () => {
    const c = ctxOf({ safety: { fastingAllowed: false }, fasting: { active: null, history: [fast(at(20, 0, 2), at(12, 0, 1))], plan: planOf('16:8') } });
    expect(weekSeries(c).every((d) => d.fastH === 0)).toBe(true);
  });
  test('revisão assinala aumentos e nunca compara pela negativa', () => {
    const more = ctxOf({ workout: { sessions: [
      { startedAt: at(7, 0, 1), endedAt: at(8, 0, 1), name: 'A' }, { startedAt: at(7, 0, 9), endedAt: at(7, 20, 9), name: 'B' },
    ], circuits: [], active: null, planned: null } });
    expect(weekReview(more).join(' ')).toContain('mais 40 min do que na semana anterior');
    const less = ctxOf({ workout: { sessions: [
      { startedAt: at(7, 0, 1), endedAt: at(7, 20, 1), name: 'A' }, { startedAt: at(7, 0, 9), endedAt: at(8, 0, 9), name: 'B' },
    ], circuits: [], active: null, planned: null } });
    const text = weekReview(less).join(' ');
    expect(text).toContain('Treino: 20 min em 1 dia.');
    expect(text).not.toMatch(/menos|pior|falhou/);
    expect(weekReview(ctxOf())).toEqual([]);
  });
  test('minutos de treino: em curso conta, relógio só quando é maior', () => {
    const c = ctxOf({ workout: { sessions: [], circuits: [], active: { startedAt: NOW - 20 * MIN, name: 'X' }, planned: null }, hcDays: { [TODAY]: { exerciseMin: 15 } } });
    expect(workoutMinOn(c, TODAY)).toBe(20);
    expect(workoutMinOn({ ...c, hcDays: { [TODAY]: { exerciseMin: 60 } } }, TODAY)).toBe(60);
  });
});

describe('séries para o registo de métricas', () => {
  test('jejum: horas de cada jejum terminado, dentro do intervalo', () => {
    const h = [fast(at(20, 0, 2), at(12, 0, 1)), fast(at(20, 0, 40), at(10, 0, 39))];
    expect(fastingPoints(h, NOW, 7)).toEqual([{ t: at(12, 0, 1), v: 16 }]);
    expect(fastingPoints(h, NOW, 60)).toHaveLength(2);
  });
  test('água: soma do dia, com o relógio quando é maior, ao meio-dia', () => {
    const pts = waterPoints({ [TODAY]: [250, 250], [shiftDay(TODAY, 1)]: [] }, { [shiftDay(TODAY, 2)]: { waterMl: 800 } }, NOW, 7);
    expect(pts).toEqual([{ t: noonOf(shiftDay(TODAY, 2)), v: 800 }, { t: noonOf(TODAY), v: 500 }]);
  });
  test('treino: sessões e circuitos ordenados', () => {
    const pts = workoutPoints([{ startedAt: at(9), endedAt: at(9, 30), name: 'A' }], [{ at: new Date(at(7)).toISOString(), minutes: 15 }, { at: 'inválido', minutes: 10 }], NOW, 7);
    expect(pts).toEqual([{ t: at(7), v: 15 }, { t: at(9), v: 30 }]);
  });
  test('sono: registo à hora de acordar, relógio sem registo', () => {
    const pts = sleepPoints([{ day: TODAY, bed: 23 * 60, wake: 7 * 60, quality: 4 }], { [shiftDay(TODAY, 1)]: { sleepMin: 390 } }, NOW, 3);
    expect(pts).toEqual([{ t: noonOf(shiftDay(TODAY, 1)), v: 6.5 }, { t: at(7), v: 8 }]);
  });
  test('humor: só valores de 1 a 5', () => {
    expect(moodPoints([{ day: TODAY, at: at(9), mood: 4 }, { day: TODAY, at: at(10), mood: 9 }, { day: TODAY, at: at(11), mood: NaN }], NOW, 7)).toEqual([{ t: at(9), v: 4 }]);
  });
  test('calorias, passos e peso', () => {
    expect(kcalPoints([{ at: at(13), day: TODAY, kind: 'almoco', kcal: 612.4 }, { at: at(14), day: TODAY, kind: 'lanche', kcal: 0 }], NOW, 7)).toEqual([{ t: at(13), v: 612 }]);
    expect(stepPoints({ [TODAY]: 4000 }, { [TODAY]: { steps: 5000 }, [shiftDay(TODAY, 1)]: { steps: 7000 } }, NOW, 2)).toEqual([
      { t: noonOf(shiftDay(TODAY, 1)), v: 7000 }, { t: noonOf(TODAY), v: 5000 },
    ]);
    expect(weightPoints([{ date: TODAY, kg: 72.34 }], { [shiftDay(TODAY, 1)]: { weightKg: 72.9 }, [shiftDay(TODAY, 2)]: { weightKg: 5 } }, NOW, 3)).toEqual([
      { t: noonOf(shiftDay(TODAY, 1)), v: 72.9 }, { t: noonOf(TODAY), v: 72.3 },
    ]);
  });
});

describe('escrita', () => {
  const BAD = /[\u2014\u2013\u00b7\u00ab\u00bb]/;
  test('nenhum texto produzido tem travessões, ponto médio ou aspas angulares', () => {
    const rich = ctxOf({
      fasting: { active: { start: NOW - 26 * H, targetH: 24, plan: 'custom' }, history: Array.from({ length: 8 }, (_, i) => fast(at(20, 0, i + 2), at(12, 0, i + 1))), plan: planOf('custom', 24) },
      water: { log: { [TODAY]: [250] }, goal: 2000 },
      steps: { today: 3000, goal: 8000, source: 'relógio' },
      workout: { sessions: [{ startedAt: at(7), endedAt: at(7, 40), name: 'Força' }], circuits: [], active: { startedAt: NOW - 5 * MIN, name: 'Peito' }, planned: INTENSE },
      sleep: { nights: [{ day: TODAY, bed: 2 * 60, wake: 6 * 60, quality: 2 }], goal: 480, bedtime: 1380 },
      moods: [{ day: TODAY, at: at(9), mood: 2 }],
      meals: [{ at: at(13), day: TODAY, kind: 'almoco', kcal: 700 }], kcalReference: 2000, safety: { kcalTarget: true },
      now: new Date(2026, 11, 28, 15, 0).getTime(),
    });
    const ed = { ...rich, safety: { ...rich.safety, ed: true, fastingAllowed: false, showScore: false, showKcal: false, kcalTarget: false } };
    for (const s of [...allText(rich), ...allText(ed), ...allText(ctxOf())]) expect(s).not.toMatch(BAD);
  });
  test('nenhum ficheiro do Saúde Hoje tem travessões, ponto médio ou aspas angulares', () => {
    const dir = path.join(__dirname, '..', 'apps', 'saude', 'hub');
    for (const f of fs.readdirSync(dir)) expect(fs.readFileSync(path.join(dir, f), 'utf8')).not.toMatch(BAD);
  });
  test('textos sem culpa: nada de sequências nem de falhas', () => {
    const c = ctxOf({ water: { log: { [TODAY]: [250] }, goal: 2000 }, fasting: { active: { start: NOW - 15 * H, targetH: 18, plan: '18:6' }, history: [], plan: planOf('18:6') } });
    for (const s of allText(c)) expect(s).not.toMatch(/sequência|falhou|falhar|devia|culpa/i);
  });
});

describe('entrada da família Saúde', () => {
  test('a app autónoma Saúde abre no Saúde Hoje e mantém a Saúde (Health Connect)', () => {
    const pj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'saude', 'package.json'), 'utf8'));
    expect(pj.nothing.modulos[0]).toBe('health-today');
    expect(pj.nothing.modulos).toEqual(expect.arrayContaining(['health', 'fasting', 'wellbeing', 'calories']));
    // O Treino passou a app própria (apps/treino); a Saúde lê-o pela ponte de packages/services/treino/ponte.ts.
    expect(pj.nothing.modulos).not.toContain('workout');
  });
  test('o ícone da app autónoma existe para o primeiro módulo', () => {
    const dir = path.join(__dirname, '..', 'assets', 'module-icons');
    expect(fs.existsSync(path.join(dir, 'health-today.png'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'health-today-mono.png'))).toBe(true);
  });
});

describe('registo no NOTHING', () => {
  let warn: jest.SpyInstance;
  beforeAll(() => { warn = jest.spyOn(console, 'warn').mockImplementation(() => {}); require('@nothing/app-saude'); });
  afterAll(() => warn.mockRestore());

  test('Saúde Hoje fica registado e a Saúde abre nele, com o resumo anterior em resumo', () => {
    const { getModule } = require('@nothing/core/registry');
    const hub = getModule('health-today');
    expect(hub).toMatchObject({ title: 'Saúde Hoje', hidden: true });
    const health = getModule('health');
    expect(health.screens.index).toBe(hub.screens.index);
    for (const s of ['pontuacao', 'semana', 'perguntar', 'resumo', 'relogio', 'eu', 'privacidade']) expect(typeof health.screens[s]).toBe('function');
    expect(health.screens.resumo).not.toBe(hub.screens.index);
    expect(typeof health.HomeCard).toBe('function');
  });

  test('as sete séries da Saúde ficam no registo de métricas e nunca lançam erro (a do treino é do Treino)', async () => {
    const { listMetrics, readMetric } = require('@nothing/services/dados/metrics');
    const ids = ['saude.jejum.horas', 'saude.agua.ml', 'saude.sono.h', 'saude.humor', 'saude.kcal', 'saude.passos', 'saude.peso'];
    const mine = listMetrics().filter((m: { app: string }) => m.app === 'health-today');
    expect(mine.map((m: { id: string }) => m.id).sort()).toEqual([...ids].sort());
    for (const id of ids) {
      const pts = await readMetric(id, 7);
      expect(Array.isArray(pts)).toBe(true);
    }
  });
});
