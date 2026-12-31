/// <reference types="jest" />
import {
  ESPERA_NOVO_PEDIDO_MS, activa, mudancas, activas, aplicar, efectivo, funcaoPermitida, limparLista, novo, pendentes, podePedir, sairDeTudo, textoAviso,
  type Actor,
} from '@nothing/services/familia/consentimento';
import { NOME_FUNCAO, type Consentimento } from '@nothing/services/familia/tipos';

const T0 = 1_800_000_000_000;
const org: Actor = { userId: 'org', papel: 'organizador' };
const adulto: Actor = { userId: 'adu', papel: 'adulto' };
const filho = { userId: 'filho', papel: 'crianca' as const };
const tia = { userId: 'tia', papel: 'adulto' as const };

function ok(r: ReturnType<typeof aplicar>) {
  if (!r.ok) throw new Error(r.erro);
  return r;
}

describe('Família: consentimento', () => {
  test('só o membro aceita; o responsável só pede', () => {
    const c0 = novo('localizacao', T0);
    const r1 = ok(aplicar(c0, { tipo: 'pedir', por: org }, filho, T0));
    expect(r1.consentimento.estado).toBe('pedido');
    expect(r1.avisos).toEqual([{ para: 'membro', tipo: 'pedido', funcao: 'localizacao' }]);
    const r2 = ok(aplicar(r1.consentimento, { tipo: 'aceitar' }, filho, T0 + 1));
    expect(r2.consentimento.estado).toBe('aceite');
    expect(r2.avisos[0]).toMatchObject({ para: 'responsaveis', tipo: 'aceitou' });
  });

  test('a um adulto só o organizador pede, e só funções de adulto', () => {
    expect(podePedir(adulto, tia, 'localizacao')).toMatch(/organizador/);
    expect(podePedir(org, tia, 'uso')).toMatch(/só para crianças/);
    expect(podePedir(org, tia, 'localizacao')).toBeNull();
    expect(podePedir(adulto, filho, 'limites')).toBeNull();
    expect(podePedir({ userId: 'x', papel: 'crianca' }, filho, 'localizacao')).toMatch(/criança/);
    expect(podePedir(org, { userId: 'org', papel: 'organizador' }, 'localizacao')).toMatch(/Oferecer/);
    expect(funcaoPermitida('adulto', 'filtro')).toBe(false);
    expect(funcaoPermitida('crianca', 'filtro')).toBe(true);
  });

  test('um adulto pode oferecer a localização sem pedido, sem avisos', () => {
    const r = ok(aplicar(novo('localizacao'), { tipo: 'oferecer' }, tia, T0));
    expect(r.consentimento.estado).toBe('aceite');
    expect(r.avisos).toEqual([]);
    expect(aplicar(novo('uso'), { tipo: 'oferecer' }, tia, T0).ok).toBe(false);
  });

  test('a criança pode pausar, parar e sair, e os responsáveis são sempre avisados', () => {
    let c: Consentimento = ok(aplicar(novo('localizacao'), { tipo: 'oferecer' }, filho, T0)).consentimento;
    const p = ok(aplicar(c, { tipo: 'pausar' }, filho, T0 + 10));
    expect(p.consentimento.estado).toBe('pausado');
    expect(p.avisos).toEqual([{ para: 'responsaveis', tipo: 'pausou', funcao: 'localizacao' }]);
    c = ok(aplicar(p.consentimento, { tipo: 'retomar' }, filho, T0 + 20)).consentimento;
    const s = ok(aplicar(c, { tipo: 'parar' }, filho, T0 + 30));
    expect(s.consentimento.estado).toBe('recusado');
    expect(s.avisos[0].tipo).toBe('parou');
  });

  test('a pausa com hora de fim volta sozinha a aceite; não passa de 7 dias', () => {
    const c = ok(aplicar(novo('bateria'), { tipo: 'oferecer' }, tia, T0)).consentimento;
    expect(aplicar(c, { tipo: 'pausar', ate: T0 + 8 * 86400_000 }, tia, T0).ok).toBe(false);
    expect(aplicar(c, { tipo: 'pausar', ate: T0 - 1 }, tia, T0).ok).toBe(false);
    const p = ok(aplicar(c, { tipo: 'pausar', ate: T0 + 3600_000 }, tia, T0)).consentimento;
    expect(efectivo(p, T0 + 1000)).toBe('pausado');
    expect(efectivo(p, T0 + 3600_000)).toBe('aceite');
    expect(activa([p], 'bateria', T0 + 3600_001)).toBe(true);
  });

  test('depois de recusar, só se volta a pedir no dia seguinte', () => {
    const p = ok(aplicar(novo('uso'), { tipo: 'pedir', por: org }, filho, T0)).consentimento;
    const r = ok(aplicar(p, { tipo: 'recusar' }, filho, T0 + 5)).consentimento;
    expect(aplicar(r, { tipo: 'pedir', por: org }, filho, T0 + 3600_000).ok).toBe(false);
    expect(aplicar(r, { tipo: 'pedir', por: org }, filho, T0 + 5 + ESPERA_NOVO_PEDIDO_MS).ok).toBe(true);
    // O membro pode mudar de ideias e aceitar mais tarde.
    expect(ok(aplicar(r, { tipo: 'aceitar' }, filho, T0 + 10)).consentimento.estado).toBe('aceite');
  });

  test('o responsável pode sempre deixar de pedir, mas não aceitar pelo membro', () => {
    const a = ok(aplicar(novo('limites'), { tipo: 'oferecer' }, filho, T0)).consentimento;
    const r = ok(aplicar(a, { tipo: 'retirar_pedido', por: org }, filho, T0 + 1));
    expect(r.consentimento.estado).toBe('nao_pedido');
    expect(aplicar(a, { tipo: 'retirar_pedido', por: { userId: 'filho', papel: 'crianca' } }, filho, T0).ok).toBe(false);
    expect(aplicar(novo('limites'), { tipo: 'aceitar' }, filho, T0).ok).toBe(false);
  });

  test('lugares precisa da localização activa', () => {
    const loc = ok(aplicar(novo('localizacao'), { tipo: 'oferecer' }, filho, T0)).consentimento;
    const lug = ok(aplicar(novo('lugares'), { tipo: 'oferecer' }, filho, T0)).consentimento;
    expect(activas([loc, lug], T0)).toEqual(['localizacao', 'lugares']);
    const pausa = ok(aplicar(loc, { tipo: 'pausar' }, filho, T0 + 1)).consentimento;
    expect(activa([pausa, lug], 'lugares', T0 + 2)).toBe(false);
  });

  test('sair termina tudo; a criança avisa mesmo sem partilhas activas', () => {
    const loc = ok(aplicar(novo('localizacao'), { tipo: 'oferecer' }, filho, T0)).consentimento;
    const r = sairDeTudo([loc], filho, T0 + 1);
    expect(r.lista.every((c) => c.estado === 'terminado')).toBe(true);
    expect(r.avisos).toEqual([{ para: 'responsaveis', tipo: 'saiu', funcao: 'localizacao' }]);
    expect(sairDeTudo([], filho, T0).avisos).toHaveLength(1);
    expect(sairDeTudo([], tia, T0).avisos).toHaveLength(0);
    expect(aplicar(r.lista[0], { tipo: 'aceitar' }, filho, T0 + 2).ok).toBe(false);
  });

  test('pendentes, limpeza e textos', () => {
    const p = ok(aplicar(novo('checkin'), { tipo: 'pedir', por: org }, tia, T0)).consentimento;
    expect(pendentes([p], T0)).toHaveLength(1);
    const l = limparLista([p, { funcao: 'x', estado: 'aceite' }, { funcao: 'bateria', estado: 'zz' }, null]);
    expect(l).toHaveLength(1);
    expect(l[0].pedidoPor).toBe('org');
    expect(textoAviso('Rita', { para: 'responsaveis', tipo: 'pausou', funcao: 'localizacao' }, (f) => NOME_FUNCAO[f])).toBe('Rita pôs em pausa: localização.');
  });

  test('mudanças vistas pelo responsável ao sincronizar', () => {
    const a = ok(aplicar(novo('localizacao'), { tipo: 'oferecer' }, filho, T0)).consentimento;
    const p = ok(aplicar(a, { tipo: 'pausar' }, filho, T0 + 1)).consentimento;
    expect(mudancas([a], [p], 'crianca', T0 + 2)).toEqual([{ para: 'responsaveis', tipo: 'pausou', funcao: 'localizacao' }]);
    expect(mudancas([p], [a], 'crianca', T0 + 2)[0].tipo).toBe('retomou');
    expect(mudancas([], [a], 'crianca', T0 + 2)[0].tipo).toBe('aceitou');
    expect(mudancas([a], [{ ...a, estado: 'recusado' }], 'crianca', T0)[0].tipo).toBe('parou');
    expect(mudancas([a], [{ ...a, estado: 'terminado' }, { ...a, funcao: 'bateria', estado: 'terminado' }], 'crianca', T0)).toHaveLength(1);
    expect(mudancas([a], [p], 'adulto', T0 + 2)).toEqual([]);
    expect(mudancas([a], [a], 'crianca', T0 + 2)).toEqual([]);
  });
});
