import { CABECALHO_CSV, sessoesCsv } from '../apps/treino/logica/exportar';
import type { WorkoutSession } from '../apps/treino/logica/tipos';

const ex = (id: string, name: string) => ({ id, name, muscles: ['chest'], equipment: null, kind: 'forca' as const });
const t = new Date(2026, 11, 30, 18, 5).getTime();

describe('Treino: exportar CSV', () => {
  it('uma linha por série feita, com vírgula decimal e ponto e vírgula', () => {
    const s: WorkoutSession[] = [{
      id: 's1', routineId: null, name: 'Peito; e costas', startedAt: t, exercises: [
        { uid: 'u1', ex: ex('supino', 'Supino'), rest: 90, sets: [
          { reps: 10, kg: 42.5, seconds: 0, km: 0, done: true, type: 'aquecimento' },
          { reps: 8, kg: 60, seconds: 0, km: 0, done: true, pr: true, rir: 2 },
          { reps: 8, kg: 60, seconds: 0, km: 0, done: false },
        ] },
        { uid: 'u2', ex: ex('prancha', 'Prancha'), rest: 60, sets: [{ reps: 0, kg: 0, seconds: 45, km: 0, done: true }] },
      ],
    }];
    const lines = sessoesCsv(s, (e) => e.name.toUpperCase()).split('\n');
    expect(lines[0]).toBe(CABECALHO_CSV.join(';'));
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('2026-12-30 18:05;"Peito; e costas";SUPINO;1;aquecimento;10;42,5;;;;;');
    expect(lines[2]).toBe('2026-12-30 18:05;"Peito; e costas";SUPINO;2;normal;8;60;;;2;;sim');
    expect(lines[3]).toBe('2026-12-30 18:05;"Peito; e costas";PRANCHA;1;normal;;;45;;;;');
  });
  it('ordena por data e aceita histórico vazio', () => {
    expect(sessoesCsv([])).toBe(CABECALHO_CSV.join(';'));
    const a = { id: 'a', routineId: null, name: 'B', startedAt: t + 1000, exercises: [{ uid: 'x', ex: ex('a', 'A'), rest: 0, sets: [{ reps: 1, kg: 1, seconds: 0, km: 0, done: true }] }] };
    const b = { ...a, id: 'b', name: 'A', startedAt: t };
    const out = sessoesCsv([a, b]).split('\n');
    expect(out[1]).toContain(';A;');
    expect(out[2]).toContain(';B;');
  });
});
