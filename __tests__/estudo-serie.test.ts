import { localDayIso, reviewStreak, streakLabel } from '../apps/estudo/logic';

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();

describe('Estudo: dias seguidos a rever', () => {
  const now = at(2026, 12, 31, 18);
  it('conta os dias com revisões até hoje', () => {
    expect(reviewStreak([at(2026, 12, 31), at(2026, 12, 30), at(2026, 12, 30, 22), at(2026, 12, 29)], now)).toBe(3);
  });
  it('hoje sem revisões não quebra a série; um dia vazio quebra', () => {
    expect(reviewStreak([at(2026, 12, 30), at(2026, 12, 29)], now)).toBe(2);
    expect(reviewStreak([at(2026, 12, 29), at(2026, 12, 28)], now)).toBe(0);
    expect(reviewStreak([], now)).toBe(0);
  });
  it('atravessa o mês', () => {
    expect(reviewStreak([at(2027, 1, 1), at(2026, 12, 31)], at(2027, 1, 1, 20))).toBe(2);
  });
  it('escreve a etiqueta só a partir de dois dias', () => {
    expect(streakLabel(1)).toBe('');
    expect(streakLabel(4)).toBe('4 dias seguidos a rever');
    expect(localDayIso(at(2026, 3, 5))).toBe('2026-03-05');
  });
});
