/// <reference types="jest" />
import { STATUS_TTL_MS, cleanAudience, expiresIn, isAlive, resolveAudience, rings, startIndex, statusDuration, validStatusBody, type StatusPost } from '@nothing/app-chat/estados';

const post = (id: string, author: string, at: number): StatusPost => ({ id, author, at, body: { tipo: 'texto', t: 'olá', fundo: 0, letra: 'normal' }, views: true });

describe('Estados: público', () => {
  test('contactos, próximos e escolher, com exclusões e sem o próprio', () => {
    const contacts = ['a', 'b', 'c', 'me', 'a'];
    expect(resolveAudience({ audience: 'contactos', close: [], chosen: [], excluded: ['b'] }, contacts, 'me')).toEqual(['a', 'c']);
    expect(resolveAudience({ audience: 'proximos', close: ['c', 'd'], chosen: [], excluded: [] }, contacts, 'me')).toEqual(['c', 'd']);
    expect(resolveAudience({ audience: 'escolher', close: [], chosen: ['x'], excluded: ['x'] }, contacts, 'me')).toEqual([]);
  });
  test('limpa o que veio do armazenamento', () => {
    expect(cleanAudience({ audience: 'zz', close: [1, 'a'] })).toEqual({ audience: 'contactos', close: ['a'], chosen: [], excluded: [] });
  });
});

describe('Estados: tempo e fila', () => {
  test('expiram ao fim de 24 horas', () => {
    expect(isAlive({ at: 0 }, STATUS_TTL_MS - 1)).toBe(true);
    expect(isAlive({ at: 0 }, STATUS_TTL_MS)).toBe(false);
    expect(isAlive({ at: 10 * 60_000 }, 0)).toBe(false);
    expect(expiresIn({ at: 0 }, 1000)).toBe(STATUS_TTL_MS - 1000);
  });
  test('ordem: por ver primeiro, depois vistos, silenciados no fim; os meus à parte', () => {
    const now = 100_000;
    const posts = [post('1', 'ana', 1000), post('2', 'beto', 2000), post('3', 'carla', 3000), post('4', 'me', 4000), post('5', 'ana', 5000), post('6', 'dina', -STATUS_TTL_MS)];
    const r = rings(posts, new Set(['3']), new Set(['beto']), 'me', now);
    expect(r.mine?.posts).toHaveLength(1);
    expect(r.others.map((x) => x.author)).toEqual(['ana', 'carla', 'beto']);
    expect(r.others[0]).toMatchObject({ unseen: 2, latest: 5000 });
    expect(startIndex(r.others[0], new Set(['1']))).toBe(1);
    expect(startIndex(r.others[0], new Set(['1', '5']))).toBe(0);
  });
  test('duração e validação', () => {
    expect(statusDuration(post('1', 'a', 0))).toBeGreaterThanOrEqual(4000);
    expect(statusDuration({ ...post('1', 'a', 0), body: { tipo: 'video', anexo: { id: 'o', k: 'k', tam: 1, mime: 'video/mp4', dur: 100 } } })).toBe(30_000);
    expect(validStatusBody({ tipo: 'texto', t: '' })).toBeNull();
    expect(validStatusBody({ tipo: 'texto', t: 'x', fundo: 99 })).toMatchObject({ fundo: 11 });
    expect(validStatusBody({ tipo: 'foto', anexo: { id: 'o', k: 'k', tam: 1, mime: 'image/jpeg' } })).toBeTruthy();
    expect(validStatusBody({ tipo: 'audio' })).toBeNull();
  });
});
