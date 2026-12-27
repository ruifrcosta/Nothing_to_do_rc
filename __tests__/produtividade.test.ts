/// <reference types="jest" />
import { addDays, addMonths, cleanTime, daysBetween, fmtDay, isoOf, monthKey, monthLabel, parseISO, todayISO } from '@nothing/services/productivity/shared';
import { newTask, nextDue } from '@nothing/app-tarefas/store';
import { checklistCount, newNote, preview, toggleCheckLine } from '@nothing/services/productivity/notesStore';

describe('datas partilhadas', () => {
  test('ISO local e conversões', () => {
    expect(isoOf(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(parseISO('2026-03-09').getDate()).toBe(9);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-01', '2026-12-25')).toBe(24);
    expect(monthKey('2026-12-26')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('dezembro de 2026');
  });
  test('fim de mês não salta para o mês seguinte', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-12-15', 12)).toBe('2027-12-15');
  });
  test('hoje, amanhã, ontem', () => {
    const t = todayISO();
    expect(fmtDay(t)).toBe('hoje');
    expect(fmtDay(addDays(t, 1))).toBe('amanhã');
    expect(fmtDay(addDays(t, -1))).toBe('ontem');
  });
  test('valida horas', () => {
    expect(cleanTime('7:05')).toBe('07:05');
    expect(cleanTime('18h30')).toBe('18:30');
    expect(cleanTime('24:00')).toBeNull();
    expect(cleanTime('abc')).toBeNull();
  });
});

describe('Tarefas: repetição', () => {
  beforeAll(() => { jest.useFakeTimers({ now: new Date(2026, 11, 26, 10, 0) }); }); // sábado, 26/12/2026
  afterAll(() => { jest.useRealTimers(); });

  test('avança a partir da data marcada', () => {
    expect(nextDue('2026-12-26', 'daily')).toBe('2026-12-27');
    expect(nextDue('2026-12-26', 'weekly')).toBe('2027-01-02');
    expect(nextDue('2026-12-26', 'monthly')).toBe('2027-01-26');
    expect(nextDue('2026-12-26', 'yearly')).toBe('2027-12-26');
  });
  test('dias úteis saltam o fim de semana', () => {
    expect(nextDue('2026-12-25', 'weekdays')).toBe('2026-12-28');
  });
  test('datas antigas avançam até hoje ou depois', () => {
    expect(nextDue('2026-12-01', 'weekly')).toBe('2026-12-29');
    expect(nextDue('2026-11-10', 'monthly')).toBe('2027-01-10');
    expect(nextDue(null, 'daily')).toBe('2026-12-27');
  });
  test('tarefa nova tem valores por omissão', () => {
    const t = newTask({ title: 'Pão' });
    expect(t).toMatchObject({ title: 'Pão', done: false, repeat: 'none', remind: 'none', priority: 0, subtasks: [] });
    expect(t.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('Notas: formatação', () => {
  test('marca e desmarca caixas por linha', () => {
    const body = 'Compras\n- [ ] pão\n- [x] leite';
    expect(toggleCheckLine(body, 1)).toBe('Compras\n- [x] pão\n- [x] leite');
    expect(toggleCheckLine(body, 2)).toBe('Compras\n- [ ] pão\n- [ ] leite');
    expect(toggleCheckLine(body, 0)).toBe(body);
    expect(toggleCheckLine(body, 9)).toBe(body);
  });
  test('conta caixas feitas', () => {
    expect(checklistCount('- [ ] a\n- [X] b\n[x] c\ntexto [x]')).toEqual({ total: 3, done: 2 });
    expect(checklistCount('nada')).toEqual({ total: 0, done: 0 });
  });
  test('resumo sem marcas', () => {
    expect(preview('\n\n# **Título** da nota\nresto')).toBe('Título da nota');
    expect(preview('- [ ] comprar pão')).toBe('comprar pão');
    expect(preview('1. primeiro')).toBe('primeiro');
    expect(preview('')).toBe('');
  });
  test('nota nova', () => {
    expect(newNote({ title: 'X' })).toMatchObject({ title: 'X', body: '', pinned: false, color: 'none', folderId: null, tags: [] });
  });
});
