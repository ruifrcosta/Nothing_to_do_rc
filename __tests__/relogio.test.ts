/// <reference types="jest" />
/** NOTHING Watch: estado enviado ao relógio (apps/saude/watchSync.ts) e leitura dos pedidos vindos dele. */
import { buildWatchState, dayOf, signatureOf, type WatchInput } from '@nothing/app-saude/watchSync';
import { parsePending } from '@nothing/native/watch';
import { STAGES } from '@nothing/app-saude/fasting/logic';

const NOW = new Date(2026, 11, 27, 14, 0, 0).getTime();
const H = 3600000;
const TODAY = dayOf(NOW);

const base = (p: Partial<WatchInput> = {}): WatchInput => ({
  now: NOW,
  fasting: { checked: true, flags: { pregnant: false, diabetes: false, under18: false, eatingDisorder: false }, plan: '16:8', customH: 13, active: null, history: [] },
  waterLog: {},
  waterGoal: 2000,
  kcalToday: 0,
  kcalReference: null,
  hideNumbers: false,
  phoneSteps: null,
  media: null,
  ...p,
});

describe('relógio: estado do telefone', () => {
  it('jejum activo leva início, meta e plano; o relógio calcula o tempo decorrido', () => {
    const s = buildWatchState(base({ fasting: { ...base().fasting!, active: { start: NOW - 5 * H, targetH: 18, plan: '18:6' } } }));
    expect(s.v).toBe(1);
    expect(s.t).toBe(NOW);
    expect(s.fast).toMatchObject({ active: true, start: NOW - 5 * H, targetH: 18, plan: '18:6', allowed: true });
  });

  it('sem jejum activo usa a meta do plano escolhido', () => {
    const s = buildWatchState(base());
    expect(s.fast.active).toBe(false);
    expect(s.fast.start).toBeNull();
    expect(s.fast.targetH).toBe(16);
  });

  it('não deixa começar no relógio sem as perguntas de segurança respondidas ou com impedimentos', () => {
    expect(buildWatchState(base({ fasting: { ...base().fasting!, checked: false } })).fast.allowed).toBe(false);
    const flagged = { ...base().fasting!, flags: { pregnant: false, diabetes: true, under18: false, eatingDisorder: false } };
    expect(buildWatchState(base({ fasting: flagged })).fast.allowed).toBe(false);
    expect(buildWatchState(base({ fasting: null })).fast.allowed).toBe(false);
  });

  it('envia as fases da app Jejum, por ordem', () => {
    const s = buildWatchState(base());
    expect(s.stages.length).toBe(STAGES.length);
    expect(s.stages[0].from).toBe(0);
    for (let k = 1; k < s.stages.length; k++) expect(s.stages[k].from).toBeGreaterThan(s.stages[k - 1].from);
  });

  it('água: soma só os copos de hoje e respeita a meta', () => {
    const s = buildWatchState(base({ waterLog: { [TODAY]: [250, 250, 500], '2026-12-26': [1000] }, waterGoal: 2500 }));
    expect(s.water).toEqual({ day: TODAY, ml: 1000, goal: 2500, glass: 250 });
  });

  it('calorias: total e referência; com registo sem números não envia valores', () => {
    expect(buildWatchState(base({ kcalToday: 1432.6, kcalReference: 2000 })).kcal).toEqual({ day: TODAY, total: 1433, reference: 2000, hidden: false });
    expect(buildWatchState(base({ kcalToday: 1432, kcalReference: 2000, hideNumbers: true })).kcal).toEqual({ day: TODAY, total: 0, reference: null, hidden: true });
  });

  it('passos do telefone só quando há leitura', () => {
    expect(buildWatchState(base()).steps.phone).toBeNull();
    expect(buildWatchState(base({ phoneSteps: 5321.4 })).steps).toEqual({ day: TODAY, phone: 5321 });
  });

  it('música: só envia título quando há leitor activo, e corta textos longos', () => {
    expect(buildWatchState(base({ media: { active: false, title: 'X' } })).media.active).toBe(false);
    const s = buildWatchState(base({ media: { active: true, playing: true, title: 'a'.repeat(300), artist: 'Banda', app: 'NOTHING' } }));
    expect(s.media.active).toBe(true);
    expect(s.media.playing).toBe(true);
    expect(s.media.title.length).toBe(120);
    expect(s.media.artist).toBe('Banda');
  });

  it('dados em falta ou inválidos não partem o estado', () => {
    const s = buildWatchState(base({ waterLog: null, waterGoal: NaN, kcalToday: null, fasting: { active: { start: NaN, targetH: 16 } } as never }));
    expect(s.water.ml).toBe(0);
    expect(s.water.goal).toBe(2000);
    expect(s.kcal.total).toBe(0);
    expect(s.fast.active).toBe(false);
    expect(JSON.stringify(s).length).toBeLessThan(90000);
  });

  it('a assinatura ignora a hora, para não reenviar o mesmo estado', () => {
    const a = buildWatchState(base());
    const b = buildWatchState(base({ now: NOW + 1000 }));
    expect(signatureOf(a)).toBe(signatureOf(b));
    expect(signatureOf(a)).not.toBe(signatureOf(buildWatchState(base({ waterLog: { [TODAY]: [250] } }))));
  });
});

describe('relógio: pedidos vindos do relógio', () => {
  it('lê água, jejum e actualizar, e limita a quantidade de água', () => {
    const json = JSON.stringify([
      { id: 'a', cmd: 'water', at: NOW, ml: 5000 },
      { id: 'b', cmd: 'fast_start', at: NOW - H },
      { id: 'c', cmd: 'fast_end', at: NOW },
      { id: 'd', cmd: 'refresh' },
    ]);
    const list = parsePending(json);
    expect(list.map((c) => c.cmd)).toEqual(['water', 'fast_start', 'fast_end', 'refresh']);
    expect(list[0].ml).toBe(1000);
    expect(list[1].at).toBe(NOW - H);
    expect(list[3].at).toBeGreaterThan(0);
  });

  it('ignora entradas desconhecidas e JSON inválido', () => {
    expect(parsePending('não é json')).toEqual([]);
    expect(parsePending('{"cmd":"water"}')).toEqual([]);
    expect(parsePending(JSON.stringify([{ cmd: 'apagar_tudo' }, null, 3, { cmd: 'water', ml: 'x' }]))).toEqual([
      expect.objectContaining({ cmd: 'water', ml: 250 }),
    ]);
  });
});
