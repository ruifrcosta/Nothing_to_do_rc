/// <reference types="jest" />
import { avaliarLugares, distanciaM, limitarRaio, lugarAtual, pontoValido, radar, textoDistancia } from '@nothing/services/familia/geo';
import type { Lugar } from '@nothing/services/familia/tipos';

// Luanda: Largo da Independência e arredores.
const CASA: Lugar = { id: 'casa', nome: 'Casa', lat: -8.8147, lon: 13.2302, raio: 150, chegada: true, saida: true, membros: [] };
const ESCOLA: Lugar = { id: 'escola', nome: 'Escola', lat: -8.8390, lon: 13.2894, raio: 200, chegada: true, saida: false, membros: ['filho'] };
const perto = (g: Lugar, metrosNorte: number) => ({ lat: g.lat + metrosNorte / 111_195, lon: g.lon });

describe('Família: geografia', () => {
  test('distância haversine com valores conhecidos', () => {
    expect(distanciaM({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111_195, -1);
    const d = distanciaM(CASA, ESCOLA);
    expect(d).toBeGreaterThan(7000);
    expect(d).toBeLessThan(7300);
    expect(distanciaM(CASA, CASA)).toBe(0);
  });

  test('a primeira leitura só fixa o estado; entrar e sair avisam', () => {
    let e = avaliarLugares({}, { ...perto(CASA, 500), precisao: 20, t: 1 }, [CASA]);
    expect(e.estado.casa).toBe('fora');
    expect(e.eventos).toEqual([]);
    e = avaliarLugares(e.estado, { ...perto(CASA, 50), precisao: 20, t: 2 }, [CASA]);
    expect(e.eventos).toEqual([{ lugar: 'casa', tipo: 'chegou', t: 2 }]);
    // Oscilar na fronteira não sai (margem).
    e = avaliarLugares(e.estado, { ...perto(CASA, 180), precisao: 20, t: 3 }, [CASA]);
    expect(e.eventos).toEqual([]);
    expect(e.estado.casa).toBe('dentro');
    e = avaliarLugares(e.estado, { ...perto(CASA, 260), precisao: 20, t: 4 }, [CASA]);
    expect(e.eventos).toEqual([{ lugar: 'casa', tipo: 'saiu', t: 4 }]);
  });

  test('leituras imprecisas não mudam nada; lugares só de alguns membros', () => {
    const e = avaliarLugares({ casa: 'fora' }, { ...perto(CASA, 0), precisao: 900, t: 1 }, [CASA]);
    expect(e.estado.casa).toBe('fora');
    expect(e.eventos).toEqual([]);
    const s = avaliarLugares({ escola: 'fora' }, { ...perto(ESCOLA, 0), precisao: 10, t: 1 }, [ESCOLA], 'pai');
    expect(s.estado).toEqual({});
    const f = avaliarLugares({ escola: 'dentro' }, { ...perto(ESCOLA, 5000), precisao: 10, t: 1 }, [ESCOLA], 'filho');
    expect(f.eventos).toEqual([]); // saída desligada neste lugar
  });

  test('lugar actual, raio, validação e textos', () => {
    expect(lugarAtual(perto(CASA, 30), [CASA, ESCOLA])?.id).toBe('casa');
    expect(lugarAtual(perto(CASA, 3000), [CASA, ESCOLA])).toBeNull();
    expect(limitarRaio(5)).toBe(50);
    expect(limitarRaio(99999)).toBe(2000);
    expect(limitarRaio(NaN)).toBe(150);
    expect(pontoValido({ lat: 91, lon: 0 })).toBe(false);
    expect(pontoValido({ lat: -8.8, lon: 13.2 })).toBe(true);
    expect(textoDistancia(432)).toBe('430 m');
    expect(textoDistancia(2345)).toBe('2,3 km');
  });

  test('radar: o centro fica no meio e a escala cabe todos', () => {
    const r = radar(CASA, [CASA, ESCOLA]);
    expect(r.posicoes[0]).toEqual({ x: 0.5, y: 0.5 });
    expect(r.escalaM).toBeGreaterThanOrEqual(7000);
    const p = r.posicoes[1];
    expect(p.x).toBeGreaterThan(0.5); // a escola fica a leste
    expect(p.y).toBeGreaterThan(0.5); // e a sul
    expect(p.x).toBeLessThanOrEqual(1);
  });
});
