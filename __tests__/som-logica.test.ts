import { curva, ganhoEm, guardarPerfil, limparPerfis, niveisPara, nomePerfil, riscoDistorcao, MAX_PERFIS } from '../apps/som/logica';

const bandas = [
  { index: 0, hz: 60, level: 600 }, { index: 1, hz: 230, level: 300 }, { index: 2, hz: 910, level: 0 },
  { index: 3, hz: 3600, level: -300 }, { index: 4, hz: 14000, level: 0 },
];

describe('Centro de som: curva e ganhos', () => {
  it('interpola em escala logarítmica e prende às pontas', () => {
    const pts = bandas.map((b) => ({ hz: b.hz, mb: b.level }));
    expect(ganhoEm(pts, 20)).toBe(600);
    expect(ganhoEm(pts, 20000)).toBe(0);
    expect(ganhoEm(pts, 910)).toBe(0);
    const meio = Math.sqrt(60 * 230);
    expect(ganhoEm(pts, meio)).toBeCloseTo(450, 0);
    expect(ganhoEm([], 1000)).toBe(0);
  });
  it('adapta um perfil a outras bandas, dentro dos limites', () => {
    const pts = [{ hz: 100, mb: 2000 }, { hz: 10000, mb: -2000 }];
    expect(niveisPara(pts, [{ index: 0, hz: 50, level: 0 }, { index: 1, hz: 20000, level: 0 }], -1500, 1500)).toEqual([{ index: 0, level: 1500 }, { index: 1, level: -1500 }]);
  });
  it('curva normalizada entre 0 e 1', () => {
    const c = curva(bandas, -1500, 1500, 16);
    expect(c).toHaveLength(16);
    expect(Math.max(...c)).toBeLessThanOrEqual(1);
    expect(Math.min(...c)).toBeGreaterThanOrEqual(0);
    expect(c[0]).toBeCloseTo(0.7, 2);
  });
});

describe('Centro de som: distorção', () => {
  it('soma bandas, reforço de volume e graves', () => {
    expect(riscoDistorcao(bandas, 0, 0)).toEqual({ risco: 'medio', db: 6 });
    expect(riscoDistorcao(bandas, 400, 500)).toEqual({ risco: 'alto', db: 13 });
    expect(riscoDistorcao([{ index: 0, hz: 60, level: -300 }], 0, 0)).toEqual({ risco: 'baixo', db: 0 });
  });
});

describe('Centro de som: perfis', () => {
  const s = { bands: bandas, bass: 300, virtualizer: 100, loudness: 0 };
  it('nome limpo', () => {
    expect(nomePerfil('  Auscultadores   Sony  ')).toBe('Auscultadores Sony');
    expect(nomePerfil('   ')).toBeNull();
    expect(nomePerfil('x'.repeat(40))).toHaveLength(24);
  });
  it('guarda, substitui pelo nome e limita', () => {
    let l = guardarPerfil([], 'Carro', s, 'a', 1);
    expect(l[0]).toMatchObject({ id: 'a', name: 'Carro', bass: 300, virt: 100, loud: 0 });
    expect(l[0].points).toHaveLength(5);
    l = guardarPerfil(l, 'carro', { ...s, bass: 0 }, 'b', 2);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: 'b', bass: 0 });
    expect(guardarPerfil(l, '  ', s, 'c')).toBe(l);
    for (let i = 0; i < MAX_PERFIS + 3; i++) l = guardarPerfil(l, `P${i}`, s, `p${i}`);
    expect(l).toHaveLength(MAX_PERFIS);
  });
  it('limpa dados estragados', () => {
    expect(limparPerfis([{ id: 'a', name: 'A', points: [{ hz: 60, mb: 100 }, { hz: -1, mb: 2 }], bass: 'x' }, { name: 'sem id' }, 5]))
      .toEqual([{ id: 'a', name: 'A', at: 0, bass: 0, virt: 0, loud: 0, points: [{ hz: 60, mb: 100 }] }]);
    expect(limparPerfis(null)).toEqual([]);
  });
});
