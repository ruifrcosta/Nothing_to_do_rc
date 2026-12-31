import { firstCount, nextCount } from '@nothing/ui/progressive';
import { mirrorOrder } from '@nothing/core/http';
import { groupsFrom } from '@nothing/core/search';

describe('desenho progressivo', () => {
  test('primeiro ecrã nunca passa do total', () => {
    expect(firstCount(46, 9)).toBe(9);
    expect(firstCount(4, 9)).toBe(4);
    expect(firstCount(0, 9)).toBe(0);
  });
  test('blocos seguintes até ao total', () => {
    expect(nextCount(9, 46, 6)).toBe(15);
    expect(nextCount(42, 46, 6)).toBe(46);
    expect(nextCount(46, 46, 6)).toBe(46);
    expect(nextCount(0, 0, 6)).toBe(0);
    // Passo inválido avança pelo menos um.
    expect(nextCount(3, 10, 0)).toBe(4);
  });
});

describe('várias fontes para o mesmo pedido', () => {
  const none = () => false;
  const urls = ['https://a.exemplo.org/x', 'https://b.exemplo.org/x', 'https://c.exemplo.org/x'];
  test('sem preferência, a ordem dada', () => {
    expect(mirrorOrder(urls, null, none)).toEqual(urls);
  });
  test('começa pelo último servidor que respondeu', () => {
    expect(mirrorOrder(urls, 'c.exemplo.org', none)).toEqual([urls[2], urls[0], urls[1]]);
  });
  test('servidores em pausa vão para o fim', () => {
    const cooling = (h: string | null) => h === 'a.exemplo.org';
    expect(mirrorOrder(urls, null, cooling)).toEqual([urls[1], urls[2], urls[0]]);
  });
  test('sem repetidos nem vazios', () => {
    expect(mirrorOrder([urls[0], '', urls[0], urls[1]], null, none)).toEqual([urls[0], urls[1]]);
  });
});

describe('pesquisa universal por partes', () => {
  const mods = [{ id: 'notas', title: 'Notas' }, { id: 'leitura', title: 'Leitura' }, { id: 'radio', title: 'Rádio' }];
  const r = (title: string) => ({ id: title, title } as any);
  const flat = () => 0;
  test('só mostra as fontes que já responderam', () => {
    const g = groupsFrom('mus', mods, [{ status: 'fulfilled', value: [r('a')] }, undefined, undefined], flat);
    expect(g.map((x) => x.moduleId)).toEqual(['notas']);
  });
  test('fonte em baixo aparece como indisponível, no fim', () => {
    const g = groupsFrom('mus', mods, [{ status: 'rejected', reason: new Error('x') }, { status: 'fulfilled', value: [r('b')] }, { status: 'fulfilled', value: [] }], flat);
    expect(g.map((x) => [x.moduleId, !!x.error])).toEqual([['leitura', false], ['notas', true]]);
  });
  test('no máximo cinco resultados por fonte', () => {
    const g = groupsFrom('mus', mods.slice(0, 1), [{ status: 'fulfilled', value: [1, 2, 3, 4, 5, 6, 7].map((i) => r(String(i))) }], flat);
    expect(g[0].results).toHaveLength(5);
  });
});
