/// <reference types="jest" />
/*
 * App Jejum: fases, relógio (também para o NOTHING Watch), avisos, pontos, níveis, séries por dia,
 * análises sem modelo e agendamento dos avisos (expo-notifications simulado, sem telefone).
 */
import { Platform } from 'react-native';
import * as N from 'expo-notifications';
import {
  AFTER_GOAL_H, LEVELS, POINTS, STAGES, bestStartHour, bestWeekday, coachFacts, currentStage, dayKey, daySeries, fastPoints, fmtWhen, kcalSeries,
  levelOf, mayShowPoints, nextStageAt, notificationPlan, planOf, pointsByDay, ruleInsights, seriesStats, shiftDay, snapshot, stageFraction,
  stageMarks, suggestWindow, totalPoints, usualStartMinute, validStart, waterSeries, weeklySummary, type Active, type Fast,
} from '@nothing/app-saude/fasting/logic';
import { askPermission, cancelAll, permission, scheduleAll } from '@nothing/app-saude/fasting/notify';
import { endFast, getFasting, moveStart, resyncNotifications, setFlags, setPrefs, startFast, wipeFasting } from '@nothing/app-saude/fasting/store';

jest.mock('expo-notifications', () => {
  let n = 0;
  return {
    AndroidImportance: { DEFAULT: 5 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    setNotificationChannelAsync: jest.fn(async () => null),
    setNotificationHandler: jest.fn(),
    getPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
    scheduleNotificationAsync: jest.fn(async () => `n${++n}`),
    cancelScheduledNotificationAsync: jest.fn(async () => {}),
  };
});

const mock = N as unknown as Record<string, jest.Mock>;
const H = 3600000;
const D = 86400000;
const base = new Date(2026, 11, 27, 12, 0, 0).getTime();
let seq = 0;
/** Jejum que termina n dias antes de base, à hora dada, com a duração e a meta pedidas. */
const fast = (endDaysAgo: number, hours: number, targetH = 16, endHour = 12, endMin = 0): Fast => {
  const d = new Date(base - endDaysAgo * D);
  d.setHours(endHour, endMin, 0, 0);
  const end = d.getTime();
  return { id: `f${seq++}`, start: end - hours * H, end, targetH, plan: '16:8' };
};
const active = (hoursAgo: number, targetH = 16): Active => ({ start: base - hoursAgo * H, targetH, plan: '16:8' });
const FORBIDDEN = /[—–·«»]/;

describe('fases', () => {
  test('fases seguidas, sem buracos, de 0 horas até ao jejum prolongado', () => {
    expect(STAGES.map((s) => s.from)).toEqual([0, 4, 8, 12, 16, 24, 48]);
    for (let i = 0; i < STAGES.length - 1; i++) expect(STAGES[i].to).toBe(STAGES[i + 1].from);
    expect(STAGES[STAGES.length - 1].to).toBeNull();
  });
  test('texto prudente: estudos indicam, acompanhamento médico nos jejuns longos, sem caracteres proibidos', () => {
    const all = STAGES.map((s) => `${s.title} ${s.short} ${s.text} ${s.tip}`).join(' ');
    expect(all).toMatch(/estudos indicam/i);
    expect(STAGES.find((s) => s.id === 'autofagia')!.text).toMatch(/profissional de saúde/);
    expect(STAGES.find((s) => s.id === 'prolongado')!.text).toMatch(/médico/);
    expect(FORBIDDEN.test(all)).toBe(false);
    expect(/milagre|garant|queima garantida/i.test(all)).toBe(false);
  });
  test('fracção dentro da fase', () => {
    expect(stageFraction(6)).toBeCloseTo(0.5);
    expect(stageFraction(16)).toBe(0);
    expect(stageFraction(60)).toBe(1);
  });
  test('marcas do anel só até à meta', () => {
    expect(stageMarks(16).map((m) => m.f)).toEqual([0.25, 0.5, 0.75]);
    expect(stageMarks(24).map((m) => m.id)).toEqual(['glicose', 'transicao', 'cetose-inicio', 'cetose']);
    expect(stageMarks(0)).toEqual([]);
  });
});

describe('relógio e NOTHING Watch', () => {
  test('estado a meio do jejum', () => {
    const a = active(13);
    const s = snapshot(a, base);
    expect(s.elapsedH).toBeCloseTo(13);
    expect(s.remainingH).toBeCloseTo(3);
    expect(s.fraction).toBeCloseTo(13 / 16);
    expect(s.stage.id).toBe('cetose-inicio');
    expect(s.next!.id).toBe('cetose');
    expect(s.nextAt).toBe(a.start + 16 * H);
    expect(s.goalAt).toBe(a.start + 16 * H);
    expect(s.reached).toBe(false);
  });
  test('depois da meta', () => {
    const s = snapshot(active(17), base);
    expect(s.reached).toBe(true);
    expect(s.remainingH).toBe(0);
    expect(s.fraction).toBe(1);
  });
  test('funções curtas', () => {
    expect(currentStage(active(2), base).id).toBe('digestao');
    expect(nextStageAt(active(2), base)).toBe(base - 2 * H + 4 * H);
    expect(nextStageAt(active(50), base)).toBeNull();
  });
  test('hora com o dia', () => {
    expect(fmtWhen(base, base)).toBe('hoje às 12:00');
    expect(fmtWhen(base + D, base)).toBe('amanhã às 12:00');
    expect(fmtWhen(base - D, base)).toBe('ontem às 12:00');
    expect(fmtWhen(base - 3 * D, base)).toBe('24/12 às 12:00');
  });
  test('hora de início editada', () => {
    expect(validStart(base + 2 * H, base)).toMatch(/futuro/);
    expect(validStart(base - 49 * H, base)).toMatch(/48/);
    expect(validStart(base - 3 * H, base)).toBeNull();
  });
});

describe('avisos', () => {
  test('um aviso por fase até à meta, a meta e um lembrete depois', () => {
    const a: Active = { start: base, targetH: 16, plan: '16:8' };
    const p = notificationPlan(a, base, { stages: true, goal: true });
    expect(p.map((x) => x.key)).toEqual(['stage-glicose', 'stage-transicao', 'stage-cetose-inicio', 'goal', 'after-goal']);
    expect(p[0].at).toBe(base + 4 * H);
    expect(p[3].at).toBe(base + 16 * H);
    expect(p[4].at).toBe(base + (16 + AFTER_GOAL_H) * H);
    expect(p.every((x) => !FORBIDDEN.test(x.title + x.body))).toBe(true);
  });
  test('nunca avisa de fases depois da meta', () => {
    const p = notificationPlan({ start: base, targetH: 12, plan: '12:12' }, base, { stages: true, goal: true });
    expect(p.filter((x) => x.kind === 'stage').every((x) => x.at < base + 12 * H)).toBe(true);
    expect(p.some((x) => x.key === 'stage-cetose')).toBe(false);
  });
  test('só avisos no futuro', () => {
    const p = notificationPlan(active(9), base, { stages: true, goal: true });
    expect(p.map((x) => x.key)).toEqual(['stage-cetose-inicio', 'goal', 'after-goal']);
  });
  test('preferências desligadas', () => {
    expect(notificationPlan(active(0), base, { stages: false, goal: true }).map((x) => x.kind)).toEqual(['goal', 'after-goal']);
    expect(notificationPlan(active(0), base, { stages: true, goal: false }).every((x) => x.kind === 'stage')).toBe(true);
    expect(notificationPlan(active(0), base, { stages: false, goal: false })).toEqual([]);
  });
});

describe('séries por dia', () => {
  test('30 dias, hoje no fim, com o jejum em curso', () => {
    const s = daySeries([fast(1, 16), fast(3, 10)], base, 30, active(5));
    expect(s).toHaveLength(30);
    expect(s[29]).toMatchObject({ today: true, live: true, hours: 5, targetH: 16 });
    expect(s[28]).toMatchObject({ done: true, hours: 16 });
    expect(s[26]).toMatchObject({ done: false, hours: 10 });
    expect(s[0].day).toBe(shiftDay(dayKey(base), 29));
  });
  test('maior jejum do dia', () => {
    const s = daySeries([fast(1, 12, 16, 9), fast(1, 14, 16, 20)], base, 7);
    expect(s[5].hours).toBe(14);
  });
  test('estatísticas da série', () => {
    const st = seriesStats(daySeries([fast(1, 16), fast(2, 12), fast(9, 16)], base, 7));
    expect(st).toEqual({ daysWithFast: 2, daysDone: 1, avgH: 14, longestH: 16 });
  });
  test('água e calorias por dia', () => {
    const k = dayKey(base), y = shiftDay(k, 1);
    expect(waterSeries({ [k]: [250, 500], [y]: [1000] }, base, 7).map((d) => d.ml)).toEqual([0, 0, 0, 0, 0, 1000, 750]);
    expect(kcalSeries({ [k]: 1800.4, [y]: -5 }, base, 3).map((d) => d.kcal)).toEqual([0, 0, 1800.4]);
  });
});

describe('pontos e níveis', () => {
  test('jejum: proporcional, com máximo, nunca negativo', () => {
    expect(fastPoints({ start: 0, end: 16 * H, targetH: 16 })).toBe(POINTS.fastMax);
    expect(fastPoints({ start: 0, end: 30 * H, targetH: 16 })).toBe(POINTS.fastMax);
    expect(fastPoints({ start: 0, end: 8 * H, targetH: 16 })).toBe(5);
    expect(fastPoints({ start: 0, end: 0.5 * H, targetH: 16 })).toBe(0);
    expect(fastPoints({ start: 10, end: 0, targetH: 16 })).toBe(0);
    expect(fastPoints({ start: 0, end: 8 * H, targetH: 0 })).toBe(0);
  });
  test('por dia: melhor jejum, água e regularidade', () => {
    const k1 = shiftDay(dayKey(base), 1);
    const days = pointsByDay([fast(2, 16), fast(1, 16), fast(1, 8)], { [k1]: [2000], [dayKey(base)]: [500] }, 2000);
    expect(days).toEqual([
      { day: shiftDay(dayKey(base), 2), fast: 10, water: 0, consistency: 0, total: 10 },
      { day: k1, fast: 10, water: POINTS.water, consistency: POINTS.consistency, total: 10 + POINTS.water + POINTS.consistency },
    ]);
    expect(totalPoints(days)).toBe(25);
    expect(days.every((d) => d.fast >= 0 && d.water >= 0 && d.consistency >= 0)).toBe(true);
  });
  test('terminar antes nunca tira pontos', () => {
    const a = totalPoints(pointsByDay([fast(2, 16)], {}, 2000));
    const b = totalPoints(pointsByDay([fast(2, 16), fast(1, 3)], {}, 2000));
    expect(b).toBeGreaterThanOrEqual(a);
  });
  test('níveis', () => {
    expect(LEVELS.map((l) => l.name)).toEqual(['Bronze', 'Prata', 'Ouro', 'Platina']);
    expect(levelOf(0)).toMatchObject({ level: { id: 'bronze' }, toNext: 150 });
    expect(levelOf(149).level.id).toBe('bronze');
    expect(levelOf(150).level.id).toBe('prata');
    expect(levelOf(600)).toMatchObject({ level: { id: 'ouro' }, toNext: 600 });
    expect(levelOf(5000)).toMatchObject({ level: { id: 'platina' }, next: null, fraction: 1 });
    expect(levelOf(NaN).level.id).toBe('bronze');
  });
  test('resumo da semana sem comparações negativas', () => {
    const prevWeek = [8, 9, 10, 11].map((d) => fast(d, 16));
    const w = weeklySummary([...prevWeek, fast(1, 16)], {}, 2000, base);
    expect(w.fasts).toBe(1);
    expect(w.points).toBe(10);
    expect(w.morePoints).toBeNull();
    const w2 = weeklySummary([fast(9, 16), fast(1, 16), fast(2, 16), fast(3, 12)], {}, 2000, base);
    expect(w2.fasts).toBe(3);
    expect(w2.completed).toBe(2);
    expect(w2.morePoints).toBeGreaterThan(0);
  });
  test('pontos escondidos com perturbação alimentar ou desligados', () => {
    const none = { pregnant: false, diabetes: false, under18: false, eatingDisorder: false };
    expect(mayShowPoints(none, true)).toBe(true);
    expect(mayShowPoints(none, false)).toBe(false);
    expect(mayShowPoints({ ...none, eatingDisorder: true }, true)).toBe(false);
    expect(mayShowPoints({ ...none, pregnant: true }, true)).toBe(false);
    expect(mayShowPoints(null, true)).toBe(false);
  });
});

describe('hábitos e análises sem modelo', () => {
  test('hora habitual à volta da meia-noite', () => {
    const h = [fast(1, 12, 16, 11, 30), fast(2, 12, 16, 12, 30), fast(3, 12, 16, 11, 45)];
    // Começos às 23:30, 00:30 e 23:45: a mediana é 23:45.
    expect(usualStartMinute(h)).toBe(23 * 60 + 45);
  });
  test('faixa em que mais cumpre', () => {
    const h = [fast(1, 16, 16, 12), fast(2, 16, 16, 12), fast(3, 16, 16, 12), fast(4, 12, 16, 10), fast(5, 12, 16, 10), fast(6, 16, 16, 14)];
    expect(bestStartHour(h)).toEqual({ hour: 20, done: 3, count: 3 });
    expect(bestStartHour(h.slice(0, 3))).toBeNull();
  });
  test('dia da semana com mais metas', () => {
    expect(bestWeekday([fast(1, 16)])).toBeNull();
    const h = [0, 7, 14, 1, 2, 3, 4, 5].map((d) => fast(d, d % 7 === 0 ? 16 : 10));
    expect(bestWeekday(h)).toMatchObject({ day: new Date(base).getDay(), done: 3 });
  });
  test('análises: poucas, neutras e sem caracteres proibidos', () => {
    expect(ruleInsights({ history: [], now: base, targetH: 16 })[0].id).toBe('pouco');
    const h = [1, 2, 3, 4, 5, 6].map((d) => fast(d, 12));
    const list = ruleInsights({ history: h, now: base, targetH: 16, water: {}, waterGoal: 2000 });
    expect(list.map((x) => x.id)).toEqual(expect.arrayContaining(['regularidade', 'media', 'agua']));
    expect(list.length).toBeLessThanOrEqual(4);
    const text = list.map((x) => x.text).join(' ');
    expect(FORBIDDEN.test(text)).toBe(false);
    expect(/falhou|fracass|culpa|preguiç/i.test(text)).toBe(false);
  });
  test('análise de jejuns longos', () => {
    expect(ruleInsights({ history: [fast(1, 30, 16)], now: base, targetH: 16 }).some((x) => x.id === 'longos')).toBe(true);
  });
  test('próxima janela: hora habitual e duração do plano, nunca mais', () => {
    const h = [fast(1, 16, 16, 12), fast(2, 16, 16, 12), fast(3, 16, 16, 12)];
    const w = suggestWindow(h, planOf('14:10'), base)!;
    expect(new Date(w.start).getHours()).toBe(20);
    expect(w.end - w.start).toBe(14 * H);
    expect(w.start).toBeGreaterThan(base - 30 * 60000);
    expect(suggestWindow(h, planOf('16:8'), base, active(2))).toBeNull();
    const none = suggestWindow([], planOf('16:8'), base)!;
    expect(new Date(none.start).getHours()).toBe(20);
  });
  test('factos para o modelo com fase, calorias e sem sequência quando os pontos estão desligados', () => {
    const h = [fast(1, 16), fast(2, 16)];
    const f = coachFacts({ history: h, plan: planOf('16:8'), active: active(13), now: base, waterToday: 750, waterGoal: 2000, kcalToday: 420, showStreak: false }).join(' ');
    expect(f).toContain('Início da cetose');
    expect(f).toContain('420 kcal');
    expect(f).not.toContain('seguidos');
    expect(coachFacts({ history: h, plan: planOf('16:8'), active: null, now: base }).join(' ')).toContain('seguidos');
  });
});

describe('agendamento no telefone', () => {
  const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  beforeEach(() => { setOS('android'); });

  test('agenda avisos com data exacta no canal Jejum', async () => {
    const items = notificationPlan({ start: Date.now(), targetH: 16, plan: '16:8' }, Date.now(), { stages: true, goal: true });
    const ids = await scheduleAll(items);
    expect(ids).toHaveLength(items.length);
    expect(mock.setNotificationChannelAsync).toHaveBeenCalledWith('jejum', expect.objectContaining({ name: 'Jejum', importance: 5 }));
    const first = mock.scheduleNotificationAsync.mock.calls[0][0];
    expect(first.trigger).toEqual({ type: 'date', date: items[0].at, channelId: 'jejum' });
    expect(first.content.data).toMatchObject({ app: 'fasting', kind: 'stage' });
    expect(mock.setNotificationHandler).toHaveBeenCalledTimes(1);
  });
  test('sem autorização não agenda nem pergunta', async () => {
    mock.getPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'undetermined', canAskAgain: true });
    expect(await scheduleAll(notificationPlan(active(0), base - 1, { stages: true, goal: true }))).toEqual([]);
    expect(mock.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(mock.requestPermissionsAsync).not.toHaveBeenCalled();
  });
  test('pedir autorização só quando ainda se pode', async () => {
    mock.getPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'undetermined', canAskAgain: true });
    expect(await askPermission()).toBe('granted');
    expect(mock.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    mock.getPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'denied', canAskAgain: false });
    expect(await askPermission()).toBe('denied');
    expect(mock.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });
  test('na pré-visualização web não há avisos', async () => {
    setOS('web');
    expect(await permission()).toBe('unavailable');
    expect(await scheduleAll(notificationPlan(active(0), base - 1, { stages: true, goal: true }))).toEqual([]);
  });
  test('cancelar', async () => {
    await cancelAll(['a', 'b']);
    expect(mock.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(2);
  });
});

describe('avisos acompanham o jejum', () => {
  beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });

  test('começar agenda, mudar a hora reagenda, terminar cancela', async () => {
    await getFasting();
    setFlags({ pregnant: false, diabetes: false, under18: false, eatingDisorder: false });
    startFast(Date.now() - 1000);
    await resyncNotifications();
    let st = await getFasting();
    expect(st.scheduled.length).toBe(5);
    const first = [...st.scheduled];

    moveStart(Date.now() - 9 * H);
    await resyncNotifications();
    st = await getFasting();
    expect(mock.cancelScheduledNotificationAsync.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(first));
    expect(st.scheduled.length).toBe(3);

    const before = mock.cancelScheduledNotificationAsync.mock.calls.length;
    const f = endFast();
    await resyncNotifications();
    st = await getFasting();
    expect(f).not.toBeNull();
    expect(st.active).toBeNull();
    expect(st.scheduled).toEqual([]);
    expect(mock.cancelScheduledNotificationAsync.mock.calls.length).toBe(before + 3);
  });
  test('avisos desligados nas definições: nada agendado', async () => {
    setPrefs({ stageNotifs: false, goalNotif: false });
    startFast(Date.now() - 1000);
    await resyncNotifications();
    expect((await getFasting()).scheduled).toEqual([]);
    setPrefs({ goalNotif: true });
    await resyncNotifications();
    expect((await getFasting()).scheduled.length).toBe(2);
    wipeFasting();
    const st = await getFasting();
    expect(st.active).toBeNull();
    expect(st.scheduled).toEqual([]);
    expect(st.prefs.stageNotifs).toBe(true);
  });
});
