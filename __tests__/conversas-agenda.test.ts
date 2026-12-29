/// <reference types="jest" />
import { ACTIVE_MS, cleanScheduled, conditionMet, conditionText, evaluate, makeScheduled, nextCheckIn, quickTimes } from '@nothing/app-chat/agenda';

const NOW = 1_800_000_000_000;

describe('Mensagens agendadas e para depois', () => {
  test('criar: recusa vazio, hora passada e "perto" sem pessoa', () => {
    expect(() => makeScheduled({ id: '1', conversationId: 'c', text: '  ', cond: { tipo: 'hora', em: NOW + 1 }, now: NOW })).toThrow();
    expect(() => makeScheduled({ id: '1', conversationId: 'c', text: 'x', cond: { tipo: 'hora', em: NOW - 1 }, now: NOW })).toThrow();
    expect(() => makeScheduled({ id: '1', conversationId: 'c', text: 'x', cond: { tipo: 'perto' }, now: NOW })).toThrow();
    const s = makeScheduled({ id: '1', conversationId: 'c', text: ' olá ', cond: { tipo: 'hora', em: NOW + 1000 }, now: NOW });
    expect(s).toMatchObject({ text: 'olá', estado: 'espera', prazo: NOW + 1000 + 7 * 86400_000 });
  });
  test('hora: só depois da hora e com rede', () => {
    const s = makeScheduled({ id: '1', conversationId: 'c', text: 'x', cond: { tipo: 'hora', em: NOW + 1000 }, now: NOW });
    expect(evaluate([s], () => ({ now: NOW + 500, online: true }))[0].estado).toBe('espera');
    expect(evaluate([s], () => ({ now: NOW + 1000, online: false }))[0].estado).toBe('espera');
    expect(evaluate([s], () => ({ now: NOW + 1000, online: true }))[0].estado).toBe('enviar');
  });
  test('activa: a outra pessoa leu há pouco; respeita "a partir de"', () => {
    const s = makeScheduled({ id: '1', conversationId: 'c', peerId: 'p', text: 'x', cond: { tipo: 'activa', depoisDe: NOW + 60_000 }, now: NOW });
    expect(conditionMet(s, { now: NOW, online: true, peerActiveAt: NOW })).toBe(false);
    expect(conditionMet(s, { now: NOW + 70_000, online: true, peerActiveAt: NOW + 69_000 })).toBe(true);
    expect(conditionMet(s, { now: NOW + 70_000 + ACTIVE_MS + 1, online: true, peerActiveAt: NOW + 70_000 })).toBe(false);
  });
  test('perto: entrega sem rede quando a chave da pessoa aparece', () => {
    const s = makeScheduled({ id: '1', conversationId: 'c', peerId: 'p', text: 'x', cond: { tipo: 'perto' }, now: NOW });
    expect(evaluate([s], () => ({ now: NOW, online: false, peerKey: 'K', nearbyKeys: ['Z'] }))[0].estado).toBe('espera');
    expect(evaluate([s], () => ({ now: NOW, online: false, peerKey: 'K', nearbyKeys: ['Z', 'K'] }))[0].estado).toBe('enviar');
  });
  test('prazo: expira e não envia sozinha', () => {
    const s = makeScheduled({ id: '1', conversationId: 'c', peerId: 'p', text: 'x', cond: { tipo: 'perto' }, now: NOW, prazo: NOW + 10 });
    expect(evaluate([s], () => ({ now: NOW + 11, online: true, peerKey: 'K', nearbyKeys: ['K'] }))[0].estado).toBe('expirada');
  });
  test('próxima verificação, limpeza, textos e atalhos', () => {
    const a = makeScheduled({ id: '1', conversationId: 'c', text: 'x', cond: { tipo: 'hora', em: NOW + 5000 }, now: NOW });
    const b = makeScheduled({ id: '2', conversationId: 'c', text: 'y', cond: { tipo: 'hora', em: NOW + 2000 }, now: NOW });
    expect(nextCheckIn([a, b], NOW)).toBe(2000);
    expect(nextCheckIn([{ ...a, estado: 'enviada' }], NOW)).toBeNull();
    expect(cleanScheduled([a, { id: 3 }, null])).toHaveLength(1);
    expect(conditionText({ tipo: 'perto' }, () => '')).toBe('Quando estiverem perto');
    const q = quickTimes(new Date(2026, 11, 29, 10, 0).getTime());
    expect(q.map((x) => x.label)).toEqual(['Daqui a 1 hora', 'Hoje às 20:00', 'Amanhã às 08:00', 'Amanhã às 13:00']);
    expect(quickTimes(new Date(2026, 11, 29, 21, 0).getTime()).map((x) => x.label)).not.toContain('Hoje às 20:00');
  });
});
