import { escolherAoAcaso, estadoEmissao } from '../apps/radio/logica';

const st = (id: string) => ({ stationuuid: id, name: id });

describe('Rádio: estação ao acaso', () => {
  it('nunca escolhe a que já toca', () => {
    const l = [st('a'), st('b')];
    for (const r of [0, 0.3, 0.6, 0.99]) expect(escolherAoAcaso(l, 'a', [], () => r)?.stationuuid).toBe('b');
  });

  it('evita as recentes quando há outras', () => {
    const l = [st('a'), st('b'), st('c')];
    expect(escolherAoAcaso(l, 'a', ['b'], () => 0.9)?.stationuuid).toBe('c');
    expect(escolherAoAcaso(l, 'a', ['b', 'c'], () => 0.9)?.stationuuid).toBe('c');
  });

  it('com uma só estação devolve essa; sem estações devolve nulo', () => {
    expect(escolherAoAcaso([st('a')], 'a', [], () => 0.5)?.stationuuid).toBe('a');
    expect(escolherAoAcaso([], null)).toBeNull();
    expect(escolherAoAcaso([{ stationuuid: '' }], null)).toBeNull();
  });

  it('o índice fica dentro da lista mesmo com rand igual a 1', () => {
    expect(escolherAoAcaso([st('a'), st('b')], null, [], () => 1)?.stationuuid).toBe('b');
  });
});

describe('Rádio: estado da emissão', () => {
  const base = { playing: false, buffering: false, reconnecting: 0, error: null };
  it('descreve cada estado', () => {
    expect(estadoEmissao({ ...base, playing: true }, 5)).toBe('Em directo');
    expect(estadoEmissao(base, 5)).toBe('Em pausa');
    expect(estadoEmissao({ ...base, buffering: true }, 5)).toBe('A sintonizar');
    expect(estadoEmissao({ ...base, reconnecting: 2 }, 5)).toBe('Sem sinal. A ligar de novo, tentativa 2 de 5');
    expect(estadoEmissao({ ...base, error: 'x' }, 5)).toBe('Sem emissão');
  });
});
