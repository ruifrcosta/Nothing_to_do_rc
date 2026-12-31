/// <reference types="jest" />
import { aplicar, dadosVazios, esquecer, limparDados, lugaresActivos, podar, validar, type Dados } from '@nothing/services/familia/carga';
import { politicaVazia } from '@nothing/services/familia/tempo';

const T0 = 1_800_000_000_000;
const DIA = 86400_000;

describe('Família: cargas e cópia local', () => {
  test('valida cada tipo e recusa o que está fora do formato', () => {
    expect(validar({ k: 'loc', lat: -8.8, lon: 13.2, prec: 12, t: T0 })).toEqual({ k: 'loc', lat: -8.8, lon: 13.2, prec: 12, t: T0 });
    expect(validar({ k: 'loc', lat: 120, lon: 13.2, prec: 12, t: T0 })).toBeNull();
    expect(validar({ k: 'bat', nivel: 140, carga: true, t: T0 })).toBeNull();
    expect(validar({ k: 'nada', t: T0 })).toBeNull();
    expect(validar({ k: 'sos' })).toBeNull();
    const uso = validar({ k: 'uso', dia: '2026-12-31', apps: [{ p: 'com.google.android.youtube', nome: 'YouTube', cat: 'video', min: 40 }, { p: 'mau', min: 3 }], t: T0 });
    expect(uso && uso.k === 'uso' && uso.apps).toHaveLength(1);
    expect(validar({ k: 'pedido', id: 'p-1234', tipo: 'tempo', p: null, min: 999, t: T0 })).toMatchObject({ min: 240 });
    expect(validar({ k: 'proposta', para: 'x', funcoes: ['zz'], t: T0 })).toBeNull();
    expect(validar({ k: 'lugar', id: 'casa', lugar: { id: 'casa', nome: 'Casa', lat: 1, lon: 2, raio: 9 }, t: T0 })).toMatchObject({ lugar: { raio: 50, chegada: true } });
    expect(validar({ k: 'familia', nome: 'Costa', retencao: 99, t: T0 })).toMatchObject({ retencao: 30 });
    expect(validar({ k: 'checkin', texto: 'Cheguei\u0001 bem', lat: null, lon: null, t: T0 })).toMatchObject({ texto: 'Cheguei bem' });
  });

  test('junta localização, bateria e SOS; a mais recente ganha', () => {
    let d = dadosVazios();
    d = aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'loc', lat: 1, lon: 2, prec: 5, t: T0 + 10 } }, 'mae').dados;
    d = aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'loc', lat: 3, lon: 4, prec: 5, t: T0 } }, 'mae').dados;
    expect(d.ultimas.filho).toMatchObject({ lat: 1, lon: 2 });
    expect(d.historico.filho.map((h) => h.t)).toEqual([T0, T0 + 10]);
    const r = aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'sos', lat: 5, lon: 6, prec: 3, t: T0 + 20 } }, 'mae');
    expect(r.efeitos).toEqual([{ tipo: 'sos', de: 'filho' }]);
    expect(r.dados.ultimas.filho).toMatchObject({ lat: 5 });
  });

  test('recusa o que o papel não permite enviar', () => {
    const d = dadosVazios();
    const p = politicaVazia('filho', T0);
    expect(aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'politica', politica: p, t: T0 } }, 'filho').dados).toBe(d);
    expect(aplicar(d, { de: 'mae', papelDe: 'adulto', carga: { k: 'pedido', id: 'p-1234', tipo: 'app', p: 'com.a.b', nome: 'A', cat: null, min: null, nota: null, t: T0 } }, 'mae').dados).toBe(d);
    const ok = aplicar(d, { de: 'mae', papelDe: 'organizador', carga: { k: 'politica', politica: p, t: T0 } }, 'filho');
    expect(ok.efeitos).toEqual([{ tipo: 'politica' }]);
    // Uma política mais antiga não substitui a mais recente.
    const velha = aplicar(ok.dados, { de: 'mae', papelDe: 'organizador', carga: { k: 'politica', politica: { ...p, actualizada: T0 - 5, total: 10 }, t: T0 } }, 'filho');
    expect(velha.dados.politicas.filho.total).toBeNull();
  });

  test('pedido e decisão; a decisão só vale uma vez e só para quem pediu', () => {
    let d = dadosVazios();
    let r = aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'pedido', id: 'p-1234', tipo: 'tempo', p: 'com.google.android.youtube', nome: 'YouTube', cat: 'video', min: 15, nota: 'Trabalho', t: T0 } }, 'mae');
    expect(r.efeitos[0]).toMatchObject({ tipo: 'pedido' });
    d = r.dados;
    expect(aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'pedido', id: 'p-1234', tipo: 'tempo', p: null, nome: null, cat: null, min: 5, nota: null, t: T0 } }, 'mae').dados.pedidos).toHaveLength(1);
    expect(aplicar(d, { de: 'mae', papelDe: 'organizador', carga: { k: 'decisao', pedido: 'p-1234', para: 'outro', aprovado: true, min: 15, t: T0 } }, 'filho').dados).toEqual(d);
    r = aplicar(d, { de: 'mae', papelDe: 'organizador', carga: { k: 'decisao', pedido: 'p-1234', para: 'filho', aprovado: true, min: 20, t: T0 + 1 } }, 'filho');
    expect(r.dados.pedidos[0]).toMatchObject({ aprovado: true, minutos: 20, decididoPor: 'mae', categoria: 'video' });
    expect(r.efeitos).toEqual([{ tipo: 'decisao', aprovado: true, pedido: 'p-1234' }]);
    const r2 = aplicar(r.dados, { de: 'pai', papelDe: 'adulto', carga: { k: 'decisao', pedido: 'p-1234', para: 'filho', aprovado: false, min: null, t: T0 + 2 } }, 'filho');
    expect(r2.dados.pedidos[0].aprovado).toBe(true);
  });

  test('lugares apagados, pedidos dirigidos a mim, propostas e nome da família', () => {
    let d = dadosVazios();
    const g = { id: 'casa', nome: 'Casa', lat: 1, lon: 2, raio: 100, chegada: true, saida: true, membros: [] };
    d = aplicar(d, { de: 'mae', papelDe: 'organizador', carga: { k: 'lugar', id: 'casa', lugar: g, t: T0 } }, 'filho').dados;
    expect(lugaresActivos(d)).toHaveLength(1);
    d = aplicar(d, { de: 'mae', papelDe: 'organizador', carga: { k: 'lugar', id: 'casa', lugar: null, t: T0 + 1 } }, 'filho').dados;
    expect(lugaresActivos(d)).toHaveLength(0);
    expect(aplicar(d, { de: 'mae', papelDe: 'organizador', carga: { k: 'pedir_loc', para: 'outro', t: T0 } }, 'filho').efeitos).toEqual([]);
    const r = aplicar(d, { de: 'mae', papelDe: 'organizador', carga: { k: 'proposta', para: 'filho', funcoes: ['localizacao', 'uso'], retirar: [], t: T0 } }, 'filho');
    expect(r.dados.propostas).toHaveLength(1);
    const w = aplicar(r.dados, { de: 'mae', papelDe: 'organizador', carga: { k: 'proposta', para: 'filho', funcoes: [], retirar: ['uso'], t: T0 + 1 } }, 'filho');
    expect(w.dados.propostas[0].funcoes).toEqual(['localizacao']);
    expect(w.dados.retiradas).toEqual([{ de: 'mae', funcoes: ['uso'], t: T0 + 1 }]);
    expect(validar({ k: 'proposta', para: 'x', funcoes: [], retirar: ['uso'], t: T0 })).toMatchObject({ retirar: ['uso'] });
    d = aplicar(r.dados, { de: 'mae', papelDe: 'organizador', carga: { k: 'familia', nome: 'Costa', retencao: 3, t: T0 } }, 'filho').dados;
    expect(d.nome).toBe('Costa');
  });

  test('retenção: localização 7 dias por omissão, avisos 30 dias, uso 2 dias', () => {
    const d: Dados = {
      ...dadosVazios(),
      ultimas: { a: { lat: 1, lon: 1, prec: null, t: T0 - 8 * DIA }, b: { lat: 1, lon: 1, prec: null, t: T0 - DIA } },
      historico: { a: [{ lat: 1, lon: 1, t: T0 - 8 * DIA }, { lat: 1, lon: 1, t: T0 - 6 * DIA }] },
      checkins: [{ de: 'a', texto: '', lat: null, lon: null, t: T0 - 31 * DIA }, { de: 'a', texto: '', lat: null, lon: null, t: T0 - 29 * DIA }],
      uso: { a: { dia: 'x', apps: [], t: T0 - 3 * DIA } },
    };
    const p = podar(d, T0);
    expect(Object.keys(p.ultimas)).toEqual(['b']);
    expect(p.historico.a).toHaveLength(1);
    expect(p.checkins).toHaveLength(1);
    expect(p.uso).toEqual({});
    expect(Object.keys(podar({ ...d, retencao: 1 }, T0).ultimas)).toEqual(['b']);
    expect(podar({ ...d, retencao: 1 }, T0).historico).toEqual({});
  });

  test('esquecer apaga tudo o que veio de um membro; limparDados completa o que falta', () => {
    let d = dadosVazios();
    d = aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'loc', lat: 1, lon: 2, prec: 5, t: T0 } }, 'mae').dados;
    d = aplicar(d, { de: 'filho', papelDe: 'crianca', carga: { k: 'checkin', texto: 'ok', lat: null, lon: null, t: T0 } }, 'mae').dados;
    const e = esquecer(d, 'filho');
    expect(e.ultimas).toEqual({});
    expect(e.historico).toEqual({});
    expect(e.checkins).toEqual([]);
    expect(limparDados({ nome: 'X', ultimas: [] })).toMatchObject({ nome: 'X', ultimas: {}, pedidos: [] });
    expect(limparDados(null)).toEqual(dadosVazios());
  });
});
