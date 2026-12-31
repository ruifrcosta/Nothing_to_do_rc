/// <reference types="jest" />
import {
  autoCandidates, bytesLabel, emptyState, forStorage, limitLabel, MAX_ATTEMPTS, nextToStart, percent, reduce, spaceFull, usedBytes, waitingReason,
  type DlState,
} from '@nothing/services/musica/transferencias';

type T = { id: string };
const MB = 1024 ** 2;
const enq = (s: DlState<T>, ids: string[], o: { origin?: 'manual' | 'auto'; group?: string } = {}) =>
  reduce(s, { type: 'enqueue', at: 1, items: ids.map((id) => ({ id, track: { id }, url: `https://x/${id}.mp3`, ...o })) });
const online = { online: true, wifi: true };

describe('Transferências: fila e paralelo', () => {
  test('junta à fila sem repetir e ignora endereços inseguros', () => {
    let s = enq(emptyState<T>(), ['a', 'b', 'a']);
    s = reduce(s, { type: 'enqueue', at: 2, items: [{ id: 'c', track: { id: 'c' }, url: 'http://x/c.mp3' }] });
    expect(s.order).toEqual(['a', 'b']);
    expect(s.items.a.status).toBe('fila');
  });
  test('respeita o número em paralelo e a ordem de chegada', () => {
    let s = enq(emptyState<T>({ parallel: 2 }), ['a', 'b', 'c']);
    expect(nextToStart(s, online)).toEqual(['a', 'b']);
    s = reduce(s, { type: 'start', id: 'a' });
    expect(nextToStart(s, online)).toEqual(['b']);
    s = reduce(s, { type: 'start', id: 'b' });
    expect(nextToStart(s, online)).toEqual([]);
    expect(nextToStart(s, { online: false, wifi: null })).toEqual([]);
  });
  test('progresso, conclusão e percentagem', () => {
    let s = reduce(enq(emptyState<T>(), ['a']), { type: 'start', id: 'a' });
    s = reduce(s, { type: 'progress', id: 'a', bytes: 5 * MB, total: 10 * MB });
    expect(percent(s.items.a)).toBe(50);
    s = reduce(s, { type: 'complete', id: 'a', file: 'file:///m/a.mp3', bytes: 10 * MB });
    expect(s.items.a).toMatchObject({ status: 'concluida', file: 'file:///m/a.mp3', bytes: 10 * MB });
    expect(percent(s.items.a)).toBe(100);
    expect(usedBytes(s)).toBe(10 * MB);
    // já concluída: não volta à fila
    expect(enq(s, ['a']).items.a.status).toBe('concluida');
  });
  test('pausa e retoma guardam o estado para continuar', () => {
    let s = reduce(enq(emptyState<T>(), ['a']), { type: 'start', id: 'a' });
    s = reduce(s, { type: 'pause', id: 'a', resume: '{"url":"x"}' });
    expect(s.items.a).toMatchObject({ status: 'pausada', resume: '{"url":"x"}' });
    expect(nextToStart(s, online)).toEqual([]);
    s = reduce(s, { type: 'resume', id: 'a' });
    expect(nextToStart(s, online)).toEqual(['a']);
  });
});

describe('Transferências: falhas', () => {
  test('tenta de novo sozinho até ao máximo, depois fica falhada', () => {
    let s = enq(emptyState<T>(), ['a']);
    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      s = reduce(reduce(s, { type: 'start', id: 'a' }), { type: 'fail', id: 'a', error: 'rede' });
      expect(s.items.a.status).toBe('fila');
    }
    s = reduce(reduce(s, { type: 'start', id: 'a' }), { type: 'fail', id: 'a', error: 'rede' });
    expect(s.items.a).toMatchObject({ status: 'falhou', attempts: MAX_ATTEMPTS, error: 'rede' });
    s = reduce(s, { type: 'retry', id: 'a' });
    expect(s.items.a).toMatchObject({ status: 'fila', attempts: 0 });
  });
  test('erro definitivo não repete', () => {
    const s = reduce(reduce(enq(emptyState<T>(), ['a']), { type: 'start', id: 'a' }), { type: 'fail', id: 'a', error: '404', fatal: true });
    expect(s.items.a.status).toBe('falhou');
  });
  test('ao reabrir a app, o que estava a transferir volta à fila ou fica em pausa', () => {
    let s = enq(emptyState<T>(), ['a', 'b']);
    s = reduce(reduce(s, { type: 'start', id: 'a' }), { type: 'start', id: 'b' });
    s = { ...s, items: { ...s.items, b: { ...s.items.b, resume: 'r' } } };
    const r = forStorage(s);
    expect(r.items.a.status).toBe('fila');
    expect(r.items.b.status).toBe('pausada');
  });
});

describe('Transferências: espaço, Wi-Fi e favoritas', () => {
  test('limite de espaço trava novas transferências', () => {
    let s = enq(emptyState<T>({ limitBytes: 10 * MB }), ['a', 'b']);
    s = reduce(reduce(s, { type: 'start', id: 'a' }), { type: 'complete', id: 'a', file: 'f', bytes: 10 * MB });
    expect(spaceFull(s)).toBe(true);
    expect(nextToStart(s, online)).toEqual([]);
    expect(waitingReason(s, s.items.b, online)).toBe('Limite de espaço atingido');
    s = reduce(s, { type: 'settings', settings: { limitBytes: 0 } });
    expect(nextToStart(s, online)).toEqual(['b']);
  });
  test('as automáticas esperam pelo Wi-Fi; as pedidas à mão não', () => {
    let s = enq(emptyState<T>(), ['m']);
    s = enq(s, ['auto1'], { origin: 'auto' });
    expect(nextToStart(s, { online: true, wifi: false })).toEqual(['m']);
    expect(waitingReason(s, s.items.auto1, { online: true, wifi: null })).toBe('À espera de Wi-Fi');
    expect(nextToStart(s, { online: true, wifi: true })).toEqual(['m', 'auto1']);
    s = reduce(s, { type: 'settings', settings: { wifiOnly: false } });
    expect(nextToStart(s, { online: true, wifi: false })).toEqual(['m', 'auto1']);
  });
  test('favoritas a transferir: só com a opção ligada, licença livre e ainda não guardadas', () => {
    const liked = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    let s = enq(emptyState<T>(), ['a']);
    expect(autoCandidates(s, liked, () => true)).toEqual([]);
    s = reduce(s, { type: 'settings', settings: { autoLiked: true } });
    expect(autoCandidates(s, liked, (t) => t.id !== 'c').map((t) => t.id)).toEqual(['b']);
  });
  test('apagar um álbum inteiro', () => {
    let s = enq(emptyState<T>(), ['a', 'b'], { group: 'ia:alb' });
    s = enq(s, ['c']);
    s = reduce(s, { type: 'removeGroup', group: 'ia:alb' });
    expect(s.order).toEqual(['c']);
  });
  test('definições com valores estranhos ficam dentro dos limites', () => {
    const s = reduce(emptyState<T>(), { type: 'settings', settings: { parallel: 99, limitBytes: -5 } });
    expect(s.settings.parallel).toBe(4);
    expect(s.settings.limitBytes).toBe(emptyState().settings.limitBytes);
  });
  test('tamanhos em português', () => {
    expect(bytesLabel(0)).toBe('0 MB');
    expect(bytesLabel(12.34 * MB)).toBe('12,3 MB');
    expect(bytesLabel(2 * 1024 ** 3)).toBe('2,0 GB');
    expect(bytesLabel(2048)).toBe('2 KB');
    expect(limitLabel(0)).toBe('Sem limite');
  });
});
