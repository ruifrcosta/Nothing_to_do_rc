import { alternarGuardado, guardadosNoCapitulo, referencia, textoPartilha, MAX_GUARDADOS } from '../apps/biblia/guardados';

const v = (verse: number, chapter = 3) => ({ bookId: 'JHN', book: 'João', chapter, verse, text: ` Texto ${verse} ` });

describe('Bíblia: versículos guardados', () => {
  it('guarda e tira o mesmo versículo', () => {
    let r = alternarGuardado([], v(16), 1);
    expect(r.guardado).toBe(true);
    expect(r.lista[0]).toMatchObject({ verse: 16, text: 'Texto 16', at: 1 });
    r = alternarGuardado(r.lista, v(16), 2);
    expect(r.guardado).toBe(false);
    expect(r.lista).toEqual([]);
  });

  it('o mais recente fica à frente e há um limite', () => {
    let l = alternarGuardado([], v(1), 1).lista;
    l = alternarGuardado(l, v(2), 2).lista;
    expect(l.map((x) => x.verse)).toEqual([2, 1]);
    let big = l;
    for (let i = 0; i < MAX_GUARDADOS + 3; i++) big = alternarGuardado(big, v(i + 10, 9), i).lista;
    expect(big).toHaveLength(MAX_GUARDADOS);
  });

  it('marca os versículos do capítulo e escreve a referência', () => {
    const l = [v(16), v(17), v(1, 4)].map((x, i) => ({ ...x, at: i }));
    expect([...guardadosNoCapitulo(l, 'JHN', 3)].sort()).toEqual([16, 17]);
    expect(referencia(v(16))).toBe('João 3:16');
    expect(textoPartilha(v(16))).toBe('"Texto 16" João 3:16, Almeida Revista e Corrigida (1911).');
  });
});
