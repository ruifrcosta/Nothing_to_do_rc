/// <reference types="jest" />
import {
  artistOf, canDownload, distinctRecent, dotCells, fadeVolume, fileNameFor, forYouSeeds, indexAfterMove, maxRetries, mergeTracks, minutesLeft,
  orderCountries, queueAppend, queueInsertNext, queueMove, queueRemove, rememberSearch, retryDelay,
} from '../src/modules/audio/logic';

const tr = (id: string, title = id, subtitle = 'Artista', kind = 'track', genre?: string) => ({ id, title, subtitle, uri: `https://x/${id}.mp3`, kind, genre });

describe('Música: fila', () => {
  test('mover muda a ordem sem alterar a original', () => {
    const q = ['a', 'b', 'c', 'd'];
    expect(queueMove(q, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(queueMove(q, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(queueMove(q, 1, 99)).toEqual(['a', 'c', 'd', 'b']);
    expect(q).toEqual(['a', 'b', 'c', 'd']);
  });
  test('o índice da faixa actual acompanha a mudança', () => {
    expect(indexAfterMove(2, 2, 0)).toBe(0);
    expect(indexAfterMove(2, 0, 3)).toBe(1);
    expect(indexAfterMove(2, 3, 1)).toBe(3);
    expect(indexAfterMove(2, 3, 4)).toBe(2);
    // a mesma faixa fica a tocar depois de mover outra
    const q = ['a', 'b', 'c', 'd', 'e'];
    for (const [from, to] of [[0, 4], [4, 0], [1, 3], [3, 1], [2, 4]]) {
      const moved = queueMove(q, from, to);
      expect(moved[indexAfterMove(2, from, to)]).toBe('c');
    }
  });
  test('tirar da fila nunca tira a actual', () => {
    expect(queueRemove(['a', 'b', 'c'], 1, 1)).toEqual({ list: ['a', 'b', 'c'], index: 1 });
    expect(queueRemove(['a', 'b', 'c'], 0, 2)).toEqual({ list: ['b', 'c'], index: 1 });
    expect(queueRemove(['a', 'b', 'c'], 2, 0)).toEqual({ list: ['a', 'b'], index: 0 });
  });
  test('tocar a seguir e juntar ao fim', () => {
    const q = [tr('a'), tr('b'), tr('c')];
    expect(queueInsertNext(q, 0, tr('x')).list.map((t) => t.id)).toEqual(['a', 'x', 'b', 'c']);
    const moved = queueInsertNext(q, 0, tr('c'));
    expect(moved.list.map((t) => t.id)).toEqual(['a', 'c', 'b']);
    expect(queueInsertNext([], 0, tr('x'))).toEqual({ list: [tr('x')], index: 0 });
    expect(queueAppend(q, tr('b')).length).toBe(3);
    expect(queueAppend(q, tr('z')).map((t) => t.id)).toEqual(['a', 'b', 'c', 'z']);
  });
});

describe('Música: transição e nova ligação', () => {
  test('volume sobe no início e desce no fim', () => {
    expect(fadeVolume(10, 200, 0)).toBe(1);
    expect(fadeVolume(0, 200, 6)).toBe(0.05);
    expect(fadeVolume(3, 200, 6)).toBe(0.5);
    expect(fadeVolume(100, 200, 6)).toBe(1);
    expect(fadeVolume(197, 200, 6)).toBe(0.5);
    expect(fadeVolume(5, 10, 6)).toBe(1); // faixa curta demais: sem transição
  });
  test('rádio tenta mais vezes e com esperas crescentes', () => {
    expect(maxRetries('radio')).toBe(5);
    expect(maxRetries('track')).toBe(2);
    const waits = [0, 1, 2, 3, 4].map((i) => retryDelay(i, 'radio'));
    expect(waits.every((w, i) => w !== null && (i === 0 || w > (waits[i - 1] as number)))).toBe(true);
    expect(retryDelay(5, 'radio')).toBeNull();
    expect(retryDelay(2, 'track')).toBeNull();
    expect(retryDelay(-1, 'track')).toBeNull();
  });
  test('barra de pontos', () => {
    expect(dotCells(0, 36)).toBe(0);
    expect(dotCells(0.5, 36)).toBe(18);
    expect(dotCells(1.4, 36)).toBe(36);
    expect(dotCells(NaN, 36)).toBe(0);
  });
  test('temporizador', () => {
    expect(minutesLeft(null, 0)).toBe(0);
    expect(minutesLeft(10 * 60000, 0)).toBe(10);
    expect(minutesLeft(30000, 0)).toBe(1);
    expect(minutesLeft(0 + 1000, 5000)).toBe(1);
  });
});

describe('Música: recomendações locais', () => {
  test('artista sem etiquetas da fonte', () => {
    expect(artistOf({ subtitle: 'Bonga, amostra de 30 segundos' })).toBe('Bonga');
    expect(artistOf({ subtitle: 'Paulo Flores' })).toBe('Paulo Flores');
  });
  test('recentes sem repetidos e por tipo', () => {
    const h = [tr('a'), tr('r', 'R', 'Rádio', 'radio'), tr('a'), tr('b'), tr('c')];
    expect(distinctRecent(h, 'track', 2).map((t) => t.id)).toEqual(['a', 'b']);
    expect(distinctRecent(h, 'track', 10, 'a').map((t) => t.id)).toEqual(['b', 'c']);
    expect(distinctRecent(h, 'radio').map((t) => t.id)).toEqual(['r']);
  });
  test('sementes com os artistas e géneros mais ouvidos', () => {
    const h = [tr('1', 'x', 'Yola Semedo', 'track', 'World'), tr('2', 'y', 'Yola Semedo', 'track', 'World'), tr('3', 'z', 'C4 Pedro', 'track', 'Pop'), tr('4', 'w', 'Rádio', 'radio')];
    const s = forYouSeeds(h, [tr('5', 'v', 'C4 Pedro')]);
    expect(s.artists[0]).toBe('C4 Pedro');
    expect(s.artists).toContain('Yola Semedo');
    expect(s.genres[0]).toBe('World');
    expect(forYouSeeds([])).toEqual({ artists: [], genres: [] });
  });
  test('juntar fontes sem repetir faixas', () => {
    const a = [tr('au:1', 'Muxima', 'Waldemar Bastos'), tr('au:2', 'Velha Chica', 'Waldemar Bastos')];
    const b = [tr('jam-1', 'MUXIMA', 'Waldemar  Bastos'), tr('jam-2', 'Outra', 'Alguém')];
    const m = mergeTracks([a, b]);
    expect(m.map((t) => t.id)).toEqual(['au:1', 'au:2', 'jam-2']);
    expect(mergeTracks([a, b], 1).length).toBe(1);
  });
  test('pesquisas recentes', () => {
    expect(rememberSearch(['semba', 'fado'], 'Fado')).toEqual(['Fado', 'semba']);
    expect(rememberSearch(['a'], ' ')).toEqual(['a']);
    expect(rememberSearch(Array.from({ length: 8 }, (_, i) => `t${i}`), 'novo').length).toBe(8);
  });
});

describe('Música: transferências e rádio', () => {
  test('só licenças livres se transferem', () => {
    expect(canDownload({ id: 'ia:x/1.mp3', uri: 'https://archive.org/download/x/1.mp3' })).toBe(true);
    expect(canDownload({ id: 'lv:1:2', uri: 'https://librivox/x.mp3' })).toBe(true);
    expect(canDownload({ id: 'au:1', uri: 'https://audius/stream' })).toBe(false);
    expect(canDownload({ id: 'dz:1', uri: 'https://cdn/preview.mp3' })).toBe(false);
    expect(canDownload({ id: 'cc:1', uri: 'http://ccmixter/x.mp3' })).toBe(false);
  });
  test('nome de ficheiro seguro', () => {
    expect(fileNameFor({ id: 'ia:album/01 faixa.mp3', uri: 'https://a/01.ogg' })).toBe('ia_album_01_faixa_mp3.ogg');
    expect(fileNameFor({ id: 'cc:9', uri: 'https://a/b' })).toBe('cc_9.mp3');
  });
  test('Angola primeiro, depois a lusofonia', () => {
    const names: Record<string, string> = { AO: 'Angola', PT: 'Portugal', BR: 'Brasil', FR: 'França', ZA: 'África do Sul', MZ: 'Moçambique' };
    expect(orderCountries(['fr', 'ZA', 'BR', 'AO', 'PT', 'MZ', 'AO'], (c) => names[c])).toEqual(['AO', 'PT', 'BR', 'MZ', 'ZA', 'FR']);
  });
});
