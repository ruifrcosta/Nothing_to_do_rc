/// <reference types="jest" />
import { registerWidget } from '../launcher/home/widgetRegistry';
import { baseRelevance, ctxFromSignals, emptyCtx, rankStack, relevanceOf, stepIndex, STACK_TYPE } from '../launcher/home/ecra/pilha';

const at = (h: number, m = 0) => new Date(2026, 11, 29, h, m).getTime();
const STACK = ['agenda-contagem', 'jejum', 'musica-agora', 'tarefas-hoje', 'tempo-horas', 'saude-hoje'];

describe('pilhas inteligentes', () => {
  it('evento perto ganha a tudo', () => {
    const ctx = { ...emptyCtx(at(10)), eventMinutes: 20, musicPlaying: true, fastActive: true };
    expect(rankStack(STACK, ctx)[0]).toBe('agenda-contagem');
  });
  it('música a tocar passa à frente do jejum; sem música, o jejum em curso', () => {
    expect(rankStack(STACK, { ...emptyCtx(at(15)), musicPlaying: true, fastActive: true })[0]).toBe('musica-agora');
    expect(rankStack(STACK, { ...emptyCtx(at(15)), fastActive: true })[0]).toBe('jejum');
  });
  it('de manhã, sem nada a decorrer, o tempo; à noite, a saúde do dia', () => {
    expect(rankStack(STACK, emptyCtx(at(7)))[0]).toBe('tempo-horas');
    expect(rankStack(STACK, emptyCtx(at(21)))[0]).toBe('saude-hoje');
  });
  it('temporizador a contar e bateria baixa sobem', () => {
    expect(rankStack([...STACK, 'temporizador'], { ...emptyCtx(at(12)), timerRunning: true })[0]).toBe('temporizador');
    expect(rankStack([...STACK, 'bateria-glifo'], { ...emptyCtx(at(12)), battery: 9 })[0]).toBe('bateria-glifo');
  });
  it('o widget fixado fica sempre primeiro', () => {
    const ctx = { ...emptyCtx(at(10)), eventMinutes: 5 };
    expect(rankStack(STACK, ctx, 'tarefas-hoje')[0]).toBe('tarefas-hoje');
    expect(rankStack(STACK, ctx, 'nao-esta-na-pilha')[0]).toBe('agenda-contagem');
  });
  it('tira repetidos e a própria pilha; empates mantêm a ordem da pessoa', () => {
    const r = rankStack(['x-a', 'x-b', 'x-a', STACK_TYPE], emptyCtx(at(12)));
    expect(r).toEqual(['x-a', 'x-b']);
  });
  it('a relevância do registo manda e fica entre 0 e 1', () => {
    registerWidget({ type: 'gerado-teste', label: 'G', family: 'fdaie', sizes: ['2x2'], defaultSize: '2x2', render: (() => null) as any, relevance: () => 7 });
    registerWidget({ type: 'gerado-mau', label: 'M', family: 'fdaie', sizes: ['2x2'], defaultSize: '2x2', render: (() => null) as any, relevance: () => { throw new Error('x'); } });
    expect(relevanceOf('gerado-teste', emptyCtx(at(12)))).toBe(1);
    expect(relevanceOf('gerado-mau', emptyCtx(at(12)))).toBe(0);
    expect(rankStack(['tempo-horas', 'gerado-teste'], emptyCtx(at(7)))[0]).toBe('gerado-teste');
  });
  it('deslizar dá a volta à pilha', () => {
    expect(stepIndex(0, 3, -1)).toBe(2);
    expect(stepIndex(2, 3, 1)).toBe(0);
    expect(stepIndex(0, 0, 1)).toBe(0);
  });
  it('sinais do ecrã inicial viram contexto da pilha', () => {
    const c = ctxFromSignals({ now: at(9), battery: 50, charging: true, fast: { active: true }, music: null, unread: 3, tasksToday: 2, event: { minutes: 45 } }, true);
    expect(c).toMatchObject({ fastActive: true, musicPlaying: false, eventMinutes: 45, unread: 3, tasksToday: 2, timerRunning: true, charging: true });
    expect(baseRelevance('por-ler', c)).toBeGreaterThan(0.6);
  });
});
