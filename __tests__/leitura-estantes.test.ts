import { contagens, diasSeguidos, fraseRitmo, lidosNoAno, MAX_DIAS, naEstante, paginaVirada, porNaEstante, registarPaginas, tirarDaEstante, type LivroEstante } from '../apps/leitura/estantes';

const livro = (key: string) => ({ key, title: `Livro ${key}` });

describe('Leitura: estantes', () => {
  it('põe, muda e tira livros, com o mais recente à frente', () => {
    let l: LivroEstante[] = [];
    l = porNaEstante(l, { ...livro('a'), estante: 'quero' }, 1);
    l = porNaEstante(l, { ...livro('b'), estante: 'a-ler' }, 2);
    expect(l.map((x) => x.key)).toEqual(['b', 'a']);
    l = porNaEstante(l, { ...livro('a'), estante: 'a-ler' }, 3);
    expect(l.map((x) => [x.key, x.estante])).toEqual([['a', 'a-ler'], ['b', 'a-ler']]);
    expect(contagens(l)).toEqual({ 'a-ler': 2, quero: 0, lido: 0 });
    l = tirarDaEstante(l, 'a');
    expect(naEstante(l, 'a-ler').map((x) => x.key)).toEqual(['b']);
  });

  it('guarda a data em que passou a Lido e esquece-a ao sair', () => {
    let l = porNaEstante([], { ...livro('a'), estante: 'lido' }, 100);
    expect(l[0].lidoEm).toBe(100);
    l = porNaEstante(l, { ...livro('a'), estante: 'lido' }, 200);
    expect(l[0].lidoEm).toBe(100);
    l = porNaEstante(l, { ...livro('a'), estante: 'quero' }, 300);
    expect(l[0].lidoEm).toBeUndefined();
  });

  it('virar a página põe em A ler e a última passa a Lido uma só vez', () => {
    let r = paginaVirada([], livro('a'), 3, 10, 1);
    expect(r.lista[0]).toMatchObject({ estante: 'a-ler', pagina: 3, total: 10 });
    expect(r.acabou).toBe(false);
    r = paginaVirada(r.lista, livro('a'), 9, 10, 2);
    expect(r.lista[0].estante).toBe('lido');
    expect(r.acabou).toBe(true);
    r = paginaVirada(r.lista, livro('a'), 2, 10, 3);
    expect(r.lista[0].estante).toBe('lido');
    expect(r.acabou).toBe(false);
  });

  it('conta os lidos do ano', () => {
    const l = [
      { ...livro('a'), estante: 'lido' as const, at: 1, lidoEm: new Date(2026, 3, 1).getTime() },
      { ...livro('b'), estante: 'lido' as const, at: 1, lidoEm: new Date(2025, 3, 1).getTime() },
      { ...livro('c'), estante: 'a-ler' as const, at: 1 },
    ];
    expect(lidosNoAno(l, 2026)).toBe(1);
  });
});

describe('Leitura: ritmo', () => {
  it('soma páginas e conta dias seguidos, sem quebrar a série antes de ler hoje', () => {
    let r = registarPaginas({}, '2026-12-29', 5);
    r = registarPaginas(r, '2026-12-30', 2);
    expect(diasSeguidos(r, '2026-12-31')).toBe(2);
    r = registarPaginas(r, '2026-12-31');
    expect(diasSeguidos(r, '2026-12-31')).toBe(3);
    expect(diasSeguidos({ '2026-12-28': 3 }, '2026-12-31')).toBe(0);
  });

  it('atravessa a mudança de mês e de ano', () => {
    const r = { '2026-12-31': 1, '2027-01-01': 1 };
    expect(diasSeguidos(r, '2027-01-01')).toBe(2);
    expect(diasSeguidos({ '2026-02-28': 1, '2026-03-01': 1 }, '2026-03-01')).toBe(2);
  });

  it('esquece os dias mais antigos', () => {
    let r = {};
    for (let i = 0; i < MAX_DIAS + 5; i++) r = registarPaginas(r, `x-${String(i).padStart(4, '0')}`);
    expect(Object.keys(r)).toHaveLength(MAX_DIAS);
    expect(Object.keys(r)).not.toContain('x-0000');
  });

  it('escreve a frase do ritmo', () => {
    expect(fraseRitmo({}, '2026-12-31')).toBe('');
    expect(fraseRitmo({ '2026-12-31': 1 }, '2026-12-31')).toBe('Hoje: 1 página');
    expect(fraseRitmo({ '2026-12-30': 4, '2026-12-31': 6 }, '2026-12-31')).toBe('Hoje: 6 páginas. 2 dias seguidos a ler');
    expect(fraseRitmo({ '2026-12-30': 4 }, '2026-12-31')).toBe('Leu ontem. Uma página hoje mantém a série');
  });
});
