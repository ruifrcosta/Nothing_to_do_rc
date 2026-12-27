/// <reference types="jest" />
import {
  CUSTOM_MAX, PLANS, STAGES, bestStreak, clampCustom, coachFacts, dayKey, fmtClock, fmtHours, isComplete, localTips, mayOfferPlans, planOf,
  progressOf, stageIndex, stats, streak, suggestPlan, usualStartHour, validFast, week, type Fast,
} from '@nothing/app-saude/fasting/logic';

const H = 3600000;
const D = 86400000;
const base = new Date(2026, 11, 27, 12, 0, 0).getTime();
let n = 0;
const fast = (endDaysAgo: number, hours: number, targetH = 16, endHour = 12): Fast => {
  const d = new Date(base - endDaysAgo * D);
  d.setHours(endHour, 0, 0, 0);
  const end = d.getTime();
  return { id: `f${n++}`, start: end - hours * H, end, targetH, plan: '16:8' };
};

describe('planos', () => {
  test('todos os planos pedidos existem', () => {
    expect(PLANS.map((p) => p.id)).toEqual(['12:12', '14:10', '16:8', '18:6', '20:4', 'omad', '5:2', 'custom']);
  });
  test('plano à medida fica entre 12 e 24 horas', () => {
    expect(planOf('custom', 30).fastHours).toBe(CUSTOM_MAX);
    expect(planOf('custom', 5).fastHours).toBe(12);
    expect(planOf('custom', 15).name).toBe('15:9');
    expect(clampCustom(NaN)).toBe(13);
  });
  test('plano desconhecido volta a 16:8', () => {
    expect(planOf('qualquer').id).toBe('16:8');
  });
});

describe('fases e tempo', () => {
  test('fase por horas', () => {
    expect(STAGES[stageIndex(0)].id).toBe('digestao');
    expect(STAGES[stageIndex(5)].id).toBe('glicose');
    expect(STAGES[stageIndex(9)].id).toBe('transicao');
    expect(STAGES[stageIndex(13)].id).toBe('cetose-inicio');
    expect(STAGES[stageIndex(17)].id).toBe('cetose');
    expect(STAGES[stageIndex(30)].id).toBe('autofagia');
    expect(STAGES[stageIndex(50)].id).toBe('prolongado');
  });
  test('progresso e formatos', () => {
    expect(progressOf({ start: base, targetH: 16, plan: '16:8' }, base + 8 * H)).toBeCloseTo(0.5);
    expect(progressOf({ start: base, targetH: 16, plan: '16:8' }, base + 20 * H)).toBe(1);
    expect(fmtHours(15.7)).toBe('15 h 42 min');
    expect(fmtHours(0.5)).toBe('30 min');
    expect(fmtClock(3723000)).toBe('01:02:03');
  });
  test('cumprido com tolerância de 10 minutos', () => {
    expect(isComplete({ start: 0, end: 16 * H - 5 * 60000, targetH: 16 })).toBe(true);
    expect(isComplete({ start: 0, end: 15 * H, targetH: 16 })).toBe(false);
  });
  test('validação de jejum editado', () => {
    expect(validFast(base, base - 1, base)).toMatch(/depois/);
    expect(validFast(base, base + 2 * H, base)).toMatch(/futuro/);
    expect(validFast(base - 50 * H, base, base)).toMatch(/48/);
    expect(validFast(base - 16 * H, base, base)).toBeNull();
  });
});

describe('sequências e estatísticas', () => {
  test('sequência conta a partir de ontem se hoje ainda não foi cumprido', () => {
    const h = [fast(1, 16), fast(2, 17), fast(3, 16), fast(5, 16)];
    expect(streak(h, base)).toBe(3);
    expect(streak([...h, fast(0, 16)], base)).toBe(4);
    expect(streak([fast(2, 16)], base)).toBe(0);
  });
  test('jejum parcial não conta para a sequência', () => {
    expect(streak([fast(1, 10)], base)).toBe(0);
  });
  test('melhor sequência', () => {
    expect(bestStreak([fast(10, 16), fast(9, 16), fast(8, 16), fast(3, 16), fast(2, 16)])).toBe(3);
    expect(bestStreak([])).toBe(0);
  });
  test('semana com 7 dias e hoje no fim', () => {
    const w = week([fast(0, 16), fast(1, 12)], base);
    expect(w).toHaveLength(7);
    expect(w[6]).toMatchObject({ today: true, done: true, hours: 16 });
    expect(w[5]).toMatchObject({ done: false, hours: 12 });
    expect(w[6].day).toBe(dayKey(base));
  });
  test('estatísticas de 30 dias', () => {
    const s = stats([fast(1, 16), fast(2, 12), fast(40, 16)], base);
    expect(s.count).toBe(2);
    expect(s.completed).toBe(1);
    expect(s.avgH).toBeCloseTo(14);
    expect(s.longestH).toBeCloseTo(16);
  });
});

describe('segurança', () => {
  test('sem respostas não há planos', () => {
    expect(mayOfferPlans(null)).toBe(false);
  });
  test('qualquer situação de risco bloqueia os planos', () => {
    const none = { pregnant: false, diabetes: false, under18: false, eatingDisorder: false };
    expect(mayOfferPlans(none)).toBe(true);
    for (const k of Object.keys(none) as (keyof typeof none)[]) expect(mayOfferPlans({ ...none, [k]: true })).toBe(false);
  });
});

describe('treinador local', () => {
  test('sugere subir quando cumpre quase tudo, sem passar de 18:6', () => {
    const h = [1, 2, 3, 4, 5].map((d) => fast(d, 16.5));
    expect(suggestPlan(h, '16:8', base)?.plan).toBe('18:6');
    expect(suggestPlan(h, '18:6', base)).toBeNull();
    expect(suggestPlan(h, '20:4', base)).toBeNull();
  });
  test('sugere descer quando falha muitas vezes', () => {
    const h = [1, 2, 3, 4, 5].map((d) => fast(d, 10));
    expect(suggestPlan(h, '16:8', base)?.plan).toBe('14:10');
    expect(suggestPlan(h, '12:12', base)).toBeNull();
  });
  test('sem histórico suficiente não sugere', () => {
    expect(suggestPlan([fast(1, 16)], '16:8', base)).toBeNull();
  });
  test('hora habitual e factos', () => {
    const h = [fast(1, 16, 16, 12), fast(2, 16, 16, 12), fast(3, 16, 16, 12)];
    expect(usualStartHour(h)).toBe(20);
    const facts = coachFacts({ history: h, plan: planOf('16:8'), active: null, now: base, waterToday: 500, waterGoal: 2000 });
    expect(facts[0]).toContain('16:8');
    expect(facts.join(' ')).toContain('20:00');
  });
  test('dicas sem modelo', () => {
    const t = localTips({ history: [], active: { start: base - 15 * H, targetH: 16, plan: '16:8' }, now: base, waterToday: 0, waterGoal: 2000 });
    expect(t.length).toBeGreaterThan(0);
    expect(t.join(' ')).toMatch(/água/i);
    expect(t.every((x) => !/[—–·]/.test(x))).toBe(true);
  });
});
