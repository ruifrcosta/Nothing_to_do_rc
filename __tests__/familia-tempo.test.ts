/// <reference types="jest" />
import {
  agregar, aplicarAprovacao, categoriaAndroid, decidir, dentroDeitar, diaDe, fimDeitar, inicioDoDia, limparPolitica, politicaEfectiva, politicaVazia, resumo, textoMinutos, textoMotivo,
  type EventoUso,
} from '@nothing/services/familia/tempo';
import type { Categoria, Politica } from '@nothing/services/familia/tipos';

const MIN = 60_000;
const hoje = (h: number, m = 0) => new Date(2026, 11, 31, h, m, 0, 0).getTime(); // quinta-feira

describe('Família: tempo de ecrã', () => {
  test('agrega por app com trocas, saídas e ecrã desligado', () => {
    const ev: EventoUso[] = [
      { p: 'yt', t: hoje(10), k: 1 },
      { p: 'wa', t: hoje(10, 20), k: 1 },       // yt 20 min
      { p: 'wa', t: hoje(10, 30), k: 2 },       // wa 10 min
      { p: 'game', t: hoje(11), k: 1 },
      { p: '', t: hoje(11, 15), k: 3 },         // game 15 min
      { p: 'yt', t: hoje(12), k: 1 },           // aberto até ao fim
    ];
    const r = agregar(ev, hoje(0), hoje(12, 5));
    expect(r).toEqual({ yt: 25 * MIN, wa: 10 * MIN, game: 15 * MIN });
  });

  test('app que já estava à frente antes do início conta a partir do início', () => {
    const r = agregar([{ p: 'yt', t: hoje(0, 30), k: 2 }], hoje(0), hoje(1));
    expect(r).toEqual({ yt: 30 * MIN });
    expect(agregar([{ p: 'yt', t: hoje(0) - 10 * MIN, k: 1 }], hoje(0), hoje(0, 5))).toEqual({ yt: 5 * MIN });
  });

  test('dia local, categorias e resumo', () => {
    expect(diaDe(hoje(23, 59))).toBe('2026-12-31');
    expect(inicioDoDia(hoje(15))).toBe(hoje(0));
    expect(categoriaAndroid(0)).toBe('jogos');
    expect(categoriaAndroid(4)).toBe('social');
    expect(categoriaAndroid(-1)).toBe('outras');
    const s = resumo([{ pacote: 'a', nome: 'A', categoria: 'jogos', ms: 5 * MIN }, { pacote: 'b', nome: 'B', categoria: 'video', ms: 20 * MIN }, { pacote: 'c', nome: 'C', categoria: 'video', ms: 10_000 }]);
    expect(s.apps.map((a) => a.pacote)).toEqual(['b', 'a']);
    expect(s.porCategoria.video).toBe(20 * MIN + 10_000);
    expect(textoMinutos(95 * MIN)).toBe('1 h 35 min');
    expect(textoMinutos(20_000)).toBe('menos de 1 min');
  });

  test('hora de deitar que passa a meia-noite conta pelo dia em que começa', () => {
    const d = { inicio: '21:30', fim: '07:00', dias: [0, 1, 2, 3, 4] }; // domingo a quinta
    expect(dentroDeitar(d, hoje(22))).toBe(true);
    expect(dentroDeitar(d, hoje(21, 29))).toBe(false);
    expect(dentroDeitar(d, hoje(6, 59))).toBe(true);   // começou quarta
    expect(dentroDeitar(d, new Date(2027, 0, 1, 23, 0).getTime())).toBe(false); // sexta
    expect(dentroDeitar(d, new Date(2027, 0, 1, 6, 0).getTime())).toBe(true);   // começou quinta
    expect(dentroDeitar({ inicio: '13:00', fim: '14:00', dias: [4] }, hoje(13, 30))).toBe(true);
    expect(dentroDeitar({ inicio: '25:00', fim: '14:00', dias: [4] }, hoje(13, 30))).toBe(false);
    expect(fimDeitar(d, hoje(22))).toBe(new Date(2027, 0, 1, 7, 0).getTime());
  });

  test('decide pela ordem: sempre, deitar, bloqueada, limites com tempo extra', () => {
    const cats: Record<string, Categoria> = { yt: 'video', tk: 'video', game: 'jogos', dial: 'outras' };
    const p: Politica = {
      ...politicaVazia('filho', hoje(8)), porApp: { yt: 60 }, porCategoria: { video: 90 }, total: 120,
      deitar: { inicio: '21:00', fim: '07:00', dias: [0, 1, 2, 3, 4, 5, 6] }, sempre: ['com.escola.app'], bloqueadas: ['game'],
    };
    const d = (pacote: string, uso: Record<string, number>, agora = hoje(15)) => decidir({ pacote, categoria: cats[pacote] ?? 'outras', uso, categorias: cats, politica: p, agora });
    expect(d('yt', { yt: 30 * MIN })).toEqual({ permitido: true, motivo: 'livre', restanteMs: 30 * MIN });
    expect(d('yt', { yt: 60 * MIN })).toMatchObject({ permitido: false, motivo: 'limite_app' });
    expect(d('tk', { yt: 50 * MIN, tk: 40 * MIN })).toMatchObject({ permitido: false, motivo: 'limite_categoria' });
    expect(d('game', {})).toMatchObject({ permitido: false, motivo: 'bloqueada' });
    expect(d('yt', {}, hoje(22))).toMatchObject({ permitido: false, motivo: 'deitar' });
    expect(d('com.escola.app', {}, hoje(22))).toMatchObject({ permitido: true, motivo: 'sempre' });
    expect(d('com.android.dialer', {}, hoje(22)).permitido).toBe(true);
    expect(decidir({ pacote: 'x', categoria: 'outras', uso: {}, categorias: {}, politica: null, agora: hoje(15) })).toEqual({ permitido: true, motivo: 'livre', restanteMs: null });
    // Tempo extra aprovado hoje desbloqueia.
    const p2 = aplicarAprovacao(p, { tipo: 'tempo', pacote: 'yt', minutos: 15, categoria: 'video' }, hoje(15));
    expect(p2.extra.map((e) => e.alvo).sort()).toEqual(['total', 'video', 'yt']);
    const r = decidir({ pacote: 'yt', categoria: 'video', uso: { yt: 60 * MIN }, categorias: cats, politica: p2, agora: hoje(15, 1) });
    expect(r).toMatchObject({ permitido: true, restanteMs: 15 * MIN });
    // Autorizar uma app bloqueada.
    const p3 = aplicarAprovacao(p, { tipo: 'app', pacote: 'game', minutos: null }, hoje(15));
    expect(decidir({ pacote: 'game', categoria: 'jogos', uso: {}, categorias: cats, politica: p3, agora: hoje(15) }).permitido).toBe(true);
    expect(textoMotivo({ permitido: false, motivo: 'limite_app', restanteMs: 0 }, 'YouTube')).toBe('Acabou o tempo de hoje para YouTube.');
  });

  test('a política recebida é limpa: valores estranhos e tempo extra antigo saem', () => {
    const p = limparPolitica({
      v: 1, crianca: 'filho', actualizada: 5, porApp: { 'com.google.android.youtube': 60, 'mau pacote': 10, 'com.x.y': -3 }, porCategoria: { video: 30, nada: 4 },
      total: 99999, deitar: { inicio: '21:00', fim: '07:00', dias: [1, 1, 9, 2] }, sempre: ['com.a.b', 7], bloqueadas: 'x',
      extra: [{ alvo: 'total', minutos: 10, dia: diaDe(hoje(10)) }, { alvo: 'total', minutos: 10, dia: '2020-01-01' }],
    }, hoje(10));
    expect(p).not.toBeNull();
    expect(p!.porApp).toEqual({ 'com.google.android.youtube': 60 });
    expect(p!.porCategoria).toEqual({ video: 30 });
    expect(p!.total).toBeNull();
    expect(p!.deitar!.dias).toEqual([1, 2]);
    expect(p!.sempre).toEqual(['com.a.b']);
    expect(p!.bloqueadas).toEqual([]);
    expect(p!.extra).toHaveLength(1);
    expect(limparPolitica({ v: 2 })).toBeNull();
  });

  test('só vale a parte da política que a criança aceitou', () => {
    const p: Politica = { ...politicaVazia('filho', 1), porApp: { 'com.a.b': 10 }, total: 60, deitar: { inicio: '21:00', fim: '07:00', dias: [1] }, bloqueadas: ['com.c.d'] };
    expect(politicaEfectiva(p, { limites: false, deitar: false, aprovacoes: false })).toBeNull();
    const so = politicaEfectiva(p, { limites: false, deitar: true, aprovacoes: false })!;
    expect(so.porApp).toEqual({});
    expect(so.total).toBeNull();
    expect(so.deitar).not.toBeNull();
    expect(so.bloqueadas).toEqual([]);
    expect(politicaEfectiva(p, { limites: true, deitar: false, aprovacoes: true })!.bloqueadas).toEqual(['com.c.d']);
    expect(politicaEfectiva(null, { limites: true, deitar: true, aprovacoes: true })).toBeNull();
  });
});
