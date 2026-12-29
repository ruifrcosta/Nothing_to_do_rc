/// <reference types="jest" />
import { avg, dayScore, exportSnapshot, insights, phrasePrompt, splitMean, weekChange, type MeSnapshot } from '@nothing/app-saude/health/insights';
import { bestSteps, cleanDays, lastNightSleep, latestWeight, sourceName, sourcesText, statusText } from '@nothing/app-saude/health/sources';
import { cleanSessions, cleanRoutines } from '@nothing/app-treino/store';

const days = Array.from({ length: 14 }, (_, i) => `2026-12-${String(14 + i).padStart(2, '0')}`);
const blank = (): MeSnapshot => ({
  days, steps: days.map(() => null), sleepMin: days.map(() => null), waterMl: days.map(() => null), waterGoal: 2000, restingHr: days.map(() => null), weightKg: days.map(() => null),
  workouts: days.map(() => 0), workoutMin: days.map(() => 0), fastingH: days.map(() => 0), fastsDone: days.map(() => 0),
  habitsFrac: days.map(() => null), mood: days.map(() => null), tasksDone: days.map(() => 0), spending: null, reading: null, music: null, phone: null,
});

describe('origens do Health Connect', () => {
  test('nomes conhecidos e lista legível', () => {
    expect(sourceName('com.sec.android.app.shealth')).toBe('Samsung Health');
    expect(sourceName('org.exemplo')).toBe('org.exemplo');
    expect(sourcesText(['com.fitbit.FitbitMobile', 'com.sec.android.app.shealth', 'com.osam.nothingapp', 'com.fitbit.FitbitMobile'])).toBe('Fitbit e Samsung Health');
    expect(sourcesText([])).toBe('');
  });
  test('limpa o resumo vindo do nativo', () => {
    const d = cleanDays({ '2026-12-27': { steps: 5000, kcal: -1, sleepMin: 'x' }, lixo: { steps: 1 }, '2026-12-26': {} });
    expect(d).toEqual({ '2026-12-27': { steps: 5000 } });
    expect(cleanDays(null)).toEqual({});
  });
  test('passos: fica o maior entre relógio e telefone, sem somar', () => {
    expect(bestSteps(4000, 6000)).toEqual({ steps: 6000, from: 'relógio' });
    expect(bestSteps(7000, 6000)).toEqual({ steps: 7000, from: 'telefone' });
    expect(bestSteps(null, undefined)).toEqual({ steps: 0, from: null });
  });
  test('sono e peso', () => {
    expect(lastNightSleep({ '2026-12-26': { sleepMin: 400 } }, '2026-12-27', '2026-12-26')).toBe(400);
    expect(lastNightSleep({}, '2026-12-27', '2026-12-26')).toBeNull();
    expect(latestWeight({ '2026-12-20': { weightKg: 80.04 }, '2026-12-25': { weightKg: 79.46 } })).toEqual({ day: '2026-12-25', kg: 79.5 });
  });
  test('Huawei: explica que não escreve no Health Connect', () => {
    expect(statusText('unavailable', 'HUAWEI')).toMatch(/Huawei Health/);
    expect(statusText('available')).toMatch(/disponível/);
  });
});

describe('visão 360', () => {
  test('médias e comparação semanal', () => {
    expect(avg([null, 2, 4])).toBe(3);
    expect(avg([null])).toBeNull();
    const w = weekChange([...Array(7).fill(1000), ...Array(7).fill(1500)]);
    expect(w.now).toBe(1500);
    expect(w.change).toBeCloseTo(0.5);
  });
  test('média dividida por condição', () => {
    const r = splitMean([480, 300, 480, 300], [4, 2, 5, 3], (v) => v >= 420);
    expect(r).toEqual({ yes: 4.5, no: 2.5, n: 4 });
  });
  test('observações de passos, sono e água', () => {
    const s = blank();
    s.steps = [...Array(7).fill(8000), ...Array(7).fill(5000)];
    s.sleepMin = [...Array(7).fill(null), ...Array(7).fill(360)];
    s.waterMl = [...Array(7).fill(null), ...Array(7).fill(2100)];
    const list = insights(s);
    const ids = list.map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(['passos', 'sono', 'agua']));
    expect(list.find((i) => i.id === 'passos')?.tone).toBe('atencao');
    expect(list.find((i) => i.id === 'sono')?.text).toMatch(/7 a 9 horas/);
    expect(list[0].tone).toBe('atencao');
    expect(list.every((i) => !/[—–·]/.test(i.text))).toBe(true);
  });
  test('áreas excluídas não aparecem', () => {
    const s = blank();
    s.steps = Array(14).fill(6000);
    s.spending = { month: 10000, prevMonthSameDays: 5000, currency: 'AOA' };
    expect(insights(s, ['sono']).length).toBe(0);
    expect(insights(s, ['financas'])[0].text).toMatch(/mais 100 por cento/);
  });
  test('sono e humor relacionados', () => {
    const s = blank();
    s.sleepMin = [...Array(8).fill(null), 480, 300, 480, 300, 480, 300];
    s.mood = [...Array(8).fill(null), 5, 2, 5, 2, 4, 3];
    expect(insights(s, ['sono', 'habitos']).some((i) => i.id === 'sono-humor')).toBe(true);
  });
  test('pontuação do dia', () => {
    expect(dayScore({ steps: 8000, stepGoal: 8000, waterMl: 2000, waterGoal: 2000, sleepMin: 480, sleepGoal: 480 })).toBe(100);
    expect(dayScore({ stepGoal: 8000, waterMl: 0, waterGoal: 2000, sleepGoal: 480 })).toBe(0);
    expect(dayScore({ steps: 4000, stepGoal: 8000, waterMl: 2000, waterGoal: 2000, sleepGoal: 480 })).toBe(75);
  });
  test('exportação respeita as áreas e o texto para o modelo', () => {
    const s = blank();
    s.spending = { month: 1, prevMonthSameDays: 1, currency: 'AOA' };
    const j = JSON.parse(exportSnapshot(s, ['sono']));
    expect(j.financas).toBeUndefined();
    expect(j.sono).toBeDefined();
    expect(phrasePrompt([{ id: 'a', area: 'sono', title: 'Sono', text: 'x', tone: 'neutro' }])).toContain('- Sono: x');
  });
});

describe('Treino: dados incompletos não fecham a app', () => {
  test('sessões e rotinas limpas', () => {
    const s = cleanSessions([null, { id: 'a', startedAt: 1, exercises: [{ ex: { id: 'x' } }, null] }, { id: 'b' }, 'x']);
    expect(s).toHaveLength(1);
    expect(s[0].exercises[0].sets).toEqual([]);
    expect(s[0].name).toBe('Treino');
    expect(cleanSessions(undefined)).toEqual([]);
    // Um exercício sem id (cópia estragada) também sai: o ecrã fechava ao procurá-lo no catálogo.
    expect(cleanRoutines([{ id: 'r', items: [null, { ex: {} }, { ex: { id: 'Pushups' } }] }])[0].items).toHaveLength(1);
  });
});
