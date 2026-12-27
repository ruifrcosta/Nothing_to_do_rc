/// <reference types="jest" />
import { backoffMs, changedConversations, feedState } from '../src/modules/chat/feed';

describe('Conversas: sinais do tempo real', () => {
  test('converte linhas num mapa conversa para contador', () => {
    const m = feedState([{ conversation_id: 'a', seq: '3' }, { conversation_id: 'b', seq: 1 }, { conversation_id: null, seq: 9 }]);
    expect([...m.entries()]).toEqual([['a', '3'], ['b', '1']]);
    expect(feedState(undefined).size).toBe(0);
  });

  test('detecta conversas alteradas, novas e removidas', () => {
    const prev = feedState([{ conversation_id: 'a', seq: '1' }, { conversation_id: 'b', seq: '5' }, { conversation_id: 'c', seq: '2' }]);
    const next = feedState([{ conversation_id: 'a', seq: '2' }, { conversation_id: 'b', seq: '5' }, { conversation_id: 'd', seq: '1' }]);
    expect(changedConversations(prev, next).sort()).toEqual(['a', 'c', 'd']);
    expect(changedConversations(next, next)).toEqual([]);
  });

  test('espera entre tentativas cresce e tem limite', () => {
    const mid = () => 0.5;
    expect(backoffMs(0, mid)).toBe(2000);
    expect(backoffMs(1, mid)).toBe(4000);
    expect(backoffMs(3, mid)).toBe(16000);
    expect(backoffMs(50, mid)).toBe(60000);
    expect(backoffMs(0, () => 0)).toBe(1600);
    expect(backoffMs(0, () => 1)).toBe(2400);
  });
});
