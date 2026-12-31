/// <reference types="jest" />
import { cacheKey, handle, TTL, type Cache } from '../db/neon/functions/catalogo/handler';
import { makeCatalogo } from '@nothing/services/musica/agregador';
import { HostPool } from '@nothing/services/musica/hosts';
import type { Fetcher } from '@nothing/services/musica/fontes';

const B = 'https://catalogo.exemplo';

function memoryCache() {
  const m = new Map<string, unknown>();
  const puts: [string, number][] = [];
  const c: Cache = { get: async (k) => m.get(k) ?? null, put: async (k, v, ttl) => { m.set(k, v); puts.push([k, ttl]); } };
  return { c, m, puts };
}

function fakeFetcher(map: Record<string, unknown>) {
  const calls: string[] = [];
  const f: Fetcher = {
    json: async (url) => {
      calls.push(url);
      const k = Object.keys(map).find((p) => url.includes(p));
      if (!k) throw new Error(`sem rota ${url}`);
      return map[k] as any;
    },
    text: async () => '',
  };
  return { f, calls };
}

const audiusSearch = { data: [{ id: 'a1', title: 'Semba novo', user: { id: 'u1', name: 'Kiala' }, is_downloadable: true }] };

describe('função catalogo', () => {
  beforeAll(() => { jest.spyOn(console, 'error').mockImplementation(() => {}); });
  afterAll(() => { (console.error as jest.Mock).mockRestore?.(); });
  test('saúde, método e caminhos desconhecidos', async () => {
    const cat = makeCatalogo({ fetcher: fakeFetcher({}).f });
    expect((await handle({ method: 'GET', url: `${B}/saude` }, { catalogo: cat })).status).toBe(200);
    expect((await handle({ method: 'POST', url: `${B}/v1/search?q=a` }, { catalogo: cat })).status).toBe(405);
    expect((await handle({ method: 'GET', url: `${B}/v1/nada` }, { catalogo: cat })).status).toBe(404);
    expect((await handle({ method: 'GET', url: `${B}/outra` }, { catalogo: cat })).status).toBe(404);
    expect((await handle({ method: 'OPTIONS', url: `${B}/v1/search` }, { catalogo: cat })).status).toBe(204);
  });

  test('valida os parâmetros antes de chamar as fontes', async () => {
    const { f, calls } = fakeFetcher({});
    const cat = makeCatalogo({ fetcher: f });
    const bad = async (u: string) => (await handle({ method: 'GET', url: `${B}${u}` }, { catalogo: cat })).body;
    expect(await bad('/v1/search')).toEqual({ error: 'missing_q' });
    expect(await bad(`/v1/search?q=${'a'.repeat(121)}`)).toEqual({ error: 'too_long' });
    expect(await bad('/v1/search?q=a&cursor=drop%20table')).toEqual({ error: 'bad_cursor' });
    expect(await bad('/v1/browse?genre=metal-inventado')).toEqual({ error: 'bad_value' });
    expect(await bad('/v1/browse')).toEqual({ error: 'missing_genre' });
    expect(await bad('/v1/charts?time=sempre')).toEqual({ error: 'bad_value' });
    expect(await bad('/v1/album?id=../../etc')).toEqual({ error: 'bad_id' });
    expect(await bad('/v1/track')).toEqual({ error: 'bad_id' });
    expect(calls).toEqual([]);
  });

  test('pesquisa: primeira vez vai às fontes, segunda vem da cache com o prazo do ponto', async () => {
    const { f, calls } = fakeFetcher({ '/v1/tracks/search': audiusSearch, '/v1/users/search': { data: [] }, '/v1/playlists/search': { data: [] }, ccmixter: [], advancedsearch: { response: { docs: [], numFound: 0 } }, librivox: { books: [] } });
    const cat = makeCatalogo({ fetcher: f, audius: new HostPool(['https://api.audius.co']) });
    const { c, puts } = memoryCache();
    const r1 = await handle({ method: 'GET', url: `${B}/v1/search?q=Semba` }, { catalogo: cat, cache: c });
    expect(r1.status).toBe(200);
    expect(r1.headers['x-catalogo-cache']).toBe('miss');
    const body = r1.body as any;
    expect(body.tracks.items[0]).toMatchObject({ id: 'au:a1', download: true, licence: { code: 'artist' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(puts).toEqual([[cacheKey('search', { q: 'semba', cursor: null }), TTL.search]]);
    const before = calls.length;
    const r2 = await handle({ method: 'GET', url: `${B}/v1/search?q=semba` }, { catalogo: cat, cache: c });
    expect(r2.headers['x-catalogo-cache']).toBe('hit');
    expect(calls.length).toBe(before);
  });

  test('limite de pedidos por resumo do endereço', async () => {
    const seen: string[] = [];
    const cat = makeCatalogo({ fetcher: fakeFetcher({ '/v1/tracks/search': audiusSearch }).f });
    const r = await handle({ method: 'GET', url: `${B}/v1/album?id=ia:x`, ip: '10.0.0.1' }, {
      catalogo: cat, limiter: async (b) => { seen.push(b); return false; }, hash: async (s) => `h_${s.length}_abcdef`,
    });
    expect(r.status).toBe(429);
    expect(r.headers['retry-after']).toBe('60');
    expect(seen).toEqual(['h_8_abcdef']);
  });

  test('limite ou cache em baixo não impedem a resposta', async () => {
    const { f } = fakeFetcher({ 'archive.org/metadata/alb': { metadata: { identifier: 'alb', licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }, files: [{ name: 'a.mp3' }] } });
    const cat = makeCatalogo({ fetcher: f });
    const broken: Cache = { get: async () => { throw new Error('sem base'); }, put: async () => { throw new Error('sem base'); } };
    const r = await handle({ method: 'GET', url: `${B}/v1/album?id=ia:alb`, ip: '1.2.3.4' }, { catalogo: cat, cache: broken, limiter: async () => { throw new Error('x'); } });
    expect(r.status).toBe(200);
    expect((r.body as any).tracks[0]).toMatchObject({ id: 'ia:alb/a.mp3', download: true });
  });

  test('fonte em baixo dá 502; faixa inexistente dá 404', async () => {
    const cat = makeCatalogo({ fetcher: fakeFetcher({}).f });
    expect((await handle({ method: 'GET', url: `${B}/v1/album?id=ia:x` }, { catalogo: cat })).status).toBe(502);
    expect((await handle({ method: 'GET', url: `${B}/v1/track?id=dz1` }, { catalogo: cat })).status).toBe(404);
    const empty = makeCatalogo({ fetcher: fakeFetcher({ 'archive.org/metadata/y': { metadata: { identifier: 'y' }, files: [] } }).f });
    expect((await handle({ method: 'GET', url: `${B}/v1/track?id=ia:y/z.mp3` }, { catalogo: empty })).status).toBe(404);
  });

  test('chave da cache não depende da ordem dos parâmetros', () => {
    expect(cacheKey('browse', { mood: null, genre: 'jazz', cursor: 'au:30' })).toBe('v1:browse?cursor=au:30&genre=jazz');
  });
});
