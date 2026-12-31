/// <reference types="jest" />
import { attributionLine, downloadAllowed, licenceOf, parseLicence } from '@nothing/services/musica/licencas';
import {
  audiusArtists, audiusTrack, ccmixterTrack, deezerPreview, iaAlbums, iaTracks, jamendoTrack, librivoxTracks, parseDuration, podcastEpisodes,
} from '@nothing/services/musica/normalizar';
import { HostPool, withHost } from '@nothing/services/musica/hosts';
import { decodeCursor, encodeCursor, genreFromSource, interleave, makeCatalogo, multiPage } from '@nothing/services/musica/agregador';
import { iaTerm, page, type Fetcher } from '@nothing/services/musica/fontes';
import { needsMore, radioBatch } from '@nothing/services/musica/radio';
import { toPlayerTrack } from '@nothing/services/musica/esquema';
import { GENRES, MOODS } from '@nothing/services/musica/generos';

describe('Música: licenças', () => {
  test('lê Creative Commons e domínio público pelos endereços oficiais', () => {
    expect(parseLicence('http://creativecommons.org/licenses/by-nc-sa/4.0/').code).toBe('cc-by-nc-sa');
    expect(parseLicence('https://creativecommons.org/licenses/by/3.0/').code).toBe('cc-by');
    expect(parseLicence('https://creativecommons.org/licenses/by-nd/4.0/').code).toBe('cc-by-nd');
    expect(parseLicence('https://creativecommons.org/publicdomain/zero/1.0/').code).toBe('cc0');
    expect(parseLicence('https://creativecommons.org/publicdomain/mark/1.0/').code).toBe('pd');
    expect(parseLicence('Attribution Noncommercial (3.0)').code).toBe('cc-by-nc');
    expect(parseLicence('http://creativecommons.org/licenses/sampling+/1.0/').code).toBe('cc-sampling');
    expect(parseLicence('http://creativecommons.org/licenses/by/3.0/').url).toBe('https://creativecommons.org/licenses/by/3.0/');
  });
  test('texto sem licença livre não passa por Creative Commons', () => {
    expect(parseLicence('All rights reserved').code).toBe('unknown');
    expect(parseLicence('Music by Someone').code).toBe('unknown');
    expect(parseLicence('').code).toBe('unknown');
    expect(parseLicence(null).code).toBe('unknown');
  });
  test('regra única de transferência', () => {
    const url = 'https://x/y.mp3';
    expect(downloadAllowed({ source: 'audius', licence: 'artist', flag: true, url })).toBe(true);
    expect(downloadAllowed({ source: 'audius', licence: 'cc-by', flag: false, url })).toBe(false);
    expect(downloadAllowed({ source: 'jamendo', licence: 'cc-by-nc', flag: true, url })).toBe(true);
    expect(downloadAllowed({ source: 'jamendo', licence: 'cc-by', flag: false, url })).toBe(false);
    expect(downloadAllowed({ source: 'ia', licence: 'cc-by', url })).toBe(true);
    expect(downloadAllowed({ source: 'ia', licence: 'live-trade', streamOnly: true, url })).toBe(false);
    expect(downloadAllowed({ source: 'ia', licence: 'unknown', url })).toBe(false);
    expect(downloadAllowed({ source: 'librivox', licence: 'pd', url })).toBe(true);
    expect(downloadAllowed({ source: 'podcast', licence: 'podcast', url })).toBe(true);
    expect(downloadAllowed({ source: 'deezer', licence: 'preview', url })).toBe(false);
    expect(downloadAllowed({ source: 'ccmixter', licence: 'cc-by', url: 'http://x/y.mp3' })).toBe(false);
    expect(downloadAllowed({ source: 'ccmixter', licence: 'cc-by' })).toBe(false);
  });
  test('atribuição completa', () => {
    expect(attributionLine({ title: 'Noite', artist: 'Kiala', source: 'jamendo', licence: licenceOf('cc-by-sa') })).toBe('Noite, de Kiala. CC BY-SA. Jamendo');
  });
});

describe('Música: normalizadores', () => {
  test('duração em vários formatos', () => {
    expect(parseDuration('3:25')).toBe(205);
    expect(parseDuration('01:02:03')).toBe(3723);
    expect(parseDuration('245.6')).toBe(246);
    expect(parseDuration(180)).toBe(180);
    expect(parseDuration('abc')).toBe(0);
    expect(parseDuration(undefined)).toBe(0);
  });

  test('Audius: transferência só com a marca do artista; faixas pagas ou apagadas saem', () => {
    const base = 'https://node.audius.co';
    const t = audiusTrack({ id: 'Ab1', title: ' Luz ', duration: 200, user: { id: 'u1', name: 'Kiala' }, is_downloadable: true, genre: 'Electronic', play_count: 12, permalink: '/kiala/luz' }, base)!;
    expect(t.id).toBe('au:Ab1');
    expect(t.title).toBe('Luz');
    expect(t.download).toBe(true);
    expect(t.downloadUrl).toBe('https://node.audius.co/v1/tracks/Ab1/download?app_name=NOTHING');
    expect(t.streamUrl).toContain('/v1/tracks/Ab1/stream?app_name=NOTHING');
    expect(t.licence.code).toBe('artist');
    expect(t.licence.attribution).toBe('Luz, de Kiala. Audius');
    expect(t.homepage).toBe('https://audius.co/kiala/luz');
    const noDl = audiusTrack({ id: 'x', title: 'Y', user: { name: 'Z' } }, base)!;
    expect(noDl.download).toBe(false);
    expect(noDl.downloadUrl).toBeUndefined();
    expect(audiusTrack({ id: 'x', title: 'Y', stream_conditions: { usdc: 1 } }, base)).toBeNull();
    expect(audiusTrack({ id: 'x', title: 'Y', is_delete: true }, base)).toBeNull();
    expect(audiusTrack({ id: 'x', title: 'Y', download: { is_downloadable: true }, download_conditions: { follow: 1 } }, base)!.download).toBe(false);
  });

  test('Audius: artistas sem faixas ficam de fora', () => {
    expect(audiusArtists([{ id: '1', name: 'A', track_count: 3 }, { id: '2', name: 'B', track_count: 0 }, { id: '3', name: 'C', track_count: 2, is_deactivated: true }]).map((a) => a.id)).toEqual(['1']);
  });

  test('Jamendo: licença do endereço e transferência pela API', () => {
    const t = jamendoTrack({ id: 77, name: 'Mar', artist_name: 'Ana', artist_id: 5, album_id: 9, album_name: 'Costa', duration: '210', audio: 'http://prod/a.mp3', audiodownload: 'http://prod/d.mp3', audiodownload_allowed: true, license_ccurl: 'http://creativecommons.org/licenses/by-sa/3.0/', album_image: 'http://img' })!;
    expect(t.id).toBe('jam-77');
    expect(t.streamUrl).toBe('https://prod/a.mp3');
    expect(t.downloadUrl).toBe('https://prod/d.mp3');
    expect(t.download).toBe(true);
    expect(t.licence.code).toBe('cc-by-sa');
    expect(t.artistId).toBe('jam:5');
    expect(t.albumId).toBe('jam:9');
    expect(jamendoTrack({ id: 1, name: 'x', audio: 'https://a', audiodownload_allowed: false })!.download).toBe(false);
    expect(jamendoTrack({ id: 1, name: 'x' })).toBeNull();
  });

  test('Internet Archive: um ficheiro por faixa, melhor formato, ordem natural, licença do item', () => {
    const meta = {
      metadata: { identifier: 'net 01', title: 'Disco', creator: ['Banda'], licenseurl: 'http://creativecommons.org/licenses/by-nc/3.0/', collection: ['netlabels'] },
      files: [
        { name: '10_fim.mp3', format: 'VBR MP3', track: '10', length: '1:00' },
        { name: '2_meio.mp3', format: '128Kbps MP3', track: '2' },
        { name: '2_meio.ogg', format: 'Ogg Vorbis', track: '2' },
        { name: '1_inicio.ogg', format: 'Ogg Vorbis' },
        { name: '1_inicio_64kb.mp3', format: '64Kbps MP3' },
        { name: 'capa.jpg' },
        { name: 'segredo.mp3', private: 'true' },
      ],
    };
    const ts = iaTracks(meta);
    expect(ts.map((t) => t.id)).toEqual(['ia:net 01/1_inicio.ogg', 'ia:net 01/2_meio.mp3', 'ia:net 01/10_fim.mp3']);
    expect(ts[0].title).toBe('inicio');
    expect(ts[2].duration).toBe(60);
    expect(ts[1].streamUrl).toBe('https://archive.org/download/net%2001/2_meio.mp3');
    expect(ts.every((t) => t.download && t.licence.code === 'cc-by-nc')).toBe(true);
  });

  test('Internet Archive: concertos só para ouvir não se transferem', () => {
    const live = iaTracks({ metadata: { identifier: 'gd77', collection: ['etree', 'stream_only'] }, files: [{ name: 'd1t01.mp3' }] });
    expect(live[0].download).toBe(false);
    expect(live[0].licence.code).toBe('live-trade');
    const trade = iaTracks({ metadata: { identifier: 'band1', collection: ['etree'] }, files: [{ name: 'd1t01.mp3' }] });
    expect(trade[0].download).toBe(true);
    const unknown = iaTracks({ metadata: { identifier: 'x', collection: ['opensource_audio'] }, files: [{ name: 'a.mp3' }] });
    expect(unknown[0].download).toBe(false);
    expect(iaTracks({ metadata: { identifier: 'x' }, is_dark: true, files: [{ name: 'a.mp3' }] })).toEqual([]);
    expect(iaAlbums([{ identifier: 'a1', title: 'T', creator: 'C', year: 2010, licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }])[0]).toMatchObject({ id: 'ia:a1', year: '2010', licence: { code: 'cc-by' } });
  });

  test('ccMixter, LibriVox e Deezer', () => {
    const c = ccmixterTrack({ upload_id: 5, upload_name: 'Remix', user_name: 'dj', license_url: 'http://creativecommons.org/licenses/by-nc/3.0/', files: [{ download_url: 'http://ccmixter.org/c/a.mp3', file_format_info: { ps: '3:10' } }] })!;
    expect(c).toMatchObject({ id: 'cc:5', download: true, duration: 190, streamUrl: 'https://ccmixter.org/c/a.mp3', artistId: 'cc:dj' });
    expect(ccmixterTrack({ upload_id: 5, upload_name: 'x', files: [{ download_url: 'https://a.zip' }] })).toBeNull();
    const lv = librivoxTracks({ id: 3, title: 'Os Lusíadas', authors: [{ first_name: 'Luís', last_name: 'de Camões' }], url_iarchive: 'https://archive.org/details/lusiadas_lv', sections: [{ section_number: '1', title: 'Canto I', listen_url: 'http://archive.org/1.mp3', playtime: '1800' }, { section_number: '2' }] });
    expect(lv).toHaveLength(1);
    expect(lv[0]).toMatchObject({ id: 'lv:3:1', artist: 'Luís de Camões', duration: 1800, download: true, artwork: 'https://archive.org/services/img/lusiadas_lv' });
    const dz = deezerPreview({ id: 1, title: 'Hit', preview: 'http://cdn/p.mp3', artist: { name: 'Star' } })!;
    expect(dz.download).toBe(false);
    expect(dz.preview).toBe(true);
    expect(toPlayerTrack(dz).subtitle).toBe('Star, amostra de 30 segundos');
  });

  test('Podcasts: só episódios com áudio, página e total', () => {
    const xml = `<rss><channel><title>Conversas</title><link>https://site.ao</link><itunes:image href="https://img/show.jpg"/>
      <item><title><![CDATA[Ep 3 &amp; mais]]></title><enclosure url="http://cdn/3.mp3" type="audio/mpeg"/><itunes:duration>12:00</itunes:duration></item>
      <item><title>Vídeo</title><enclosure url="https://cdn/v.mp4" type="video/mp4"/></item>
      <item><title>Ep 2</title><enclosure url="https://cdn/2.mp3?a=1&amp;b=2" type="audio/mpeg"/></item>
      <item><title>Ep 1</title><enclosure url="https://cdn/1.mp3" type="audio/mpeg"/></item>
    </channel></rss>`;
    const all = podcastEpisodes(xml, 'https://feed');
    expect(all.total).toBe(3);
    expect(all.items[0]).toMatchObject({ title: 'Ep 3 & mais', artist: 'Conversas', duration: 720, streamUrl: 'https://cdn/3.mp3', download: true, licence: { code: 'podcast' } });
    expect(all.items[1].streamUrl).toBe('https://cdn/2.mp3?a=1&b=2');
    const p2 = podcastEpisodes(xml, 'https://feed', { offset: 1, limit: 1 });
    expect(p2.items.map((t) => t.title)).toEqual(['Ep 2']);
  });
});

describe('Música: servidores com recurso', () => {
  test('o que respondeu vai primeiro; o que falhou vai para o fim e volta depois da pausa', () => {
    let now = 0;
    const p = new HostPool(['https://a.co', 'https://b.co/', 'http://inseguro.co', 'lixo'], { now: () => now, cooldownMs: 1000 });
    expect(p.size).toBe(2);
    p.fail('https://a.co');
    expect(p.order()).toEqual(['https://b.co', 'https://a.co']);
    p.ok('https://b.co');
    now = 2000;
    expect(p.order()).toEqual(['https://b.co', 'https://a.co']);
    p.fail('https://b.co');
    expect(p.order()[0]).toBe('https://a.co');
  });
  test('tenta o seguinte e descobre nós novos quando todos falham', async () => {
    const p = new HostPool(['https://a.co', 'https://b.co']);
    const seen: string[] = [];
    const r = await withHost(p, async (h) => { seen.push(h); if (h !== 'https://novo.co') throw new Error('em baixo'); return h; }, { discover: async () => ['https://novo.co/'] });
    expect(r).toBe('https://novo.co');
    expect(seen).toEqual(['https://a.co', 'https://b.co', 'https://novo.co']);
    expect(p.preferred).toBe('https://novo.co');
    await expect(withHost(new HostPool(['https://x.co']), async () => { throw new Error('falhou'); })).rejects.toThrow('falhou');
  });
});

describe('Música: paginação entre fontes', () => {
  test('cursor lê e escreve só fontes conhecidas', () => {
    expect(encodeCursor({ au: 30, jam: 60 })).toBe('au:30,jam:60');
    expect(encodeCursor({})).toBeUndefined();
    expect(decodeCursor(undefined, ['au', 'cc'])).toEqual({ au: 0, cc: 0 });
    expect(decodeCursor('au:30,zz:5,cc:-1,jam:x', ['au', 'cc', 'jam'])).toEqual({ au: 30 });
  });
  test('página avança pelo que a fonte devolveu, não pelo que ficou depois do filtro', () => {
    expect(page([1, 2], 0, 5, undefined, 5).next).toBe('5');
    expect(page([1, 2], 0, 5, undefined, 2).next).toBeUndefined();
    expect(page([1], 10, 5, 12, 5).next).toBeUndefined();
    expect(page([1], 0, 5, 12, 5)).toEqual({ items: [1], next: '5', total: 12 });
  });
  test('mistura alternada sem repetidos', () => {
    const a = [{ id: 'au:1', title: 'Luz', artist: 'Kiala' }, { id: 'au:2', title: 'Mar', artist: 'Ana' }];
    const b = [{ id: 'jam-1', title: 'LUZ', artist: 'kiala' }, { id: 'jam-2', title: 'Sol', artist: 'Rui' }];
    expect(interleave([a, b]).map((t) => t.id)).toEqual(['au:1', 'au:2', 'jam-2']);
  });
  test('fonte que acaba sai do cursor; fonte que falha tenta de novo; todas a falhar dá erro', async () => {
    const r = await multiPage([
      { src: 'au', run: async () => ({ items: [{ id: 'au:1', title: 'A', artist: 'x' }], next: '30' }) },
      { src: 'cc', run: async () => ({ items: [{ id: 'cc:1', title: 'B', artist: 'y' }] }) },
      { src: 'jam', run: async () => { throw new Error('em baixo'); } },
    ]);
    expect(r.items.map((t) => t.id)).toEqual(['au:1', 'cc:1']);
    expect(r.next).toBe('au:30,jam:0');
    expect(r.failed).toEqual(['jam']);
    await expect(multiPage([{ src: 'au', run: async () => { throw new Error('sem rede'); } }])).rejects.toThrow('sem rede');
    const stuck = await multiPage([
      { src: 'au', run: async () => ({ items: [] }) },
      { src: 'jam', run: async () => { throw new Error('x'); } },
    ], 'au:0,jam:30');
    expect(stuck.next).toBeUndefined();
  });
});

describe('Música: agregador com pedidos simulados', () => {
  const routes: [RegExp, unknown][] = [];
  const calls: string[] = [];
  const fetcher: Fetcher = {
    json: async (url: string) => {
      calls.push(url);
      const hit = routes.find(([re]) => re.test(url));
      if (!hit) throw new Error(`sem rota: ${url}`);
      return hit[1] as any;
    },
    text: async () => '',
  };
  beforeEach(() => { routes.length = 0; calls.length = 0; });

  test('pesquisa junta Audius e ccMixter, e o Jamendo só entra com chave', async () => {
    routes.push(
      [/\/v1\/tracks\/search/, { data: [{ id: 'a1', title: 'Kizomba da noite', user: { id: 'u', name: 'Kiala' } }] }],
      [/\/v1\/users\/search/, { data: [{ id: 'u', name: 'Kiala', track_count: 4 }] }],
      [/\/v1\/playlists\/search/, { data: [] }],
      [/ccmixter/, [{ upload_id: 1, upload_name: 'Remix', user_name: 'dj', license_url: 'http://creativecommons.org/licenses/by/3.0/', files: [{ download_url: 'https://cc/a.mp3' }] }]],
      [/advancedsearch/, { response: { docs: [{ identifier: 'alb', title: 'Álbum livre', licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }], numFound: 1 } }],
      [/librivox/, { books: [] }],
    );
    const cat = makeCatalogo({ fetcher, audius: new HostPool(['https://api.audius.co']) });
    const r = await cat.search('kizomba');
    expect(r.tracks.items.map((t) => t.id)).toEqual(['au:a1', 'cc:1']);
    expect(r.artists.map((a) => a.name)).toEqual(['Kiala']);
    expect(r.albums.map((a) => a.id)).toEqual(['ia:alb']);
    expect(calls.some((u) => u.includes('jamendo'))).toBe(false);
    expect(calls.find((u) => u.includes('/tracks/search'))).toContain('app_name=NOTHING');
  });

  test('navegação por género usa o termo de cada fonte e a página seguinte continua', async () => {
    routes.push(
      [/\/v1\/tracks\/trending/, { data: Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, title: `Faixa ${i}`, user: { name: `A${i}` } })) }],
      [/jamendo/, { headers: { status: 'success', results_fullcount: 100 }, results: [{ id: 1, name: 'Jazz livre', artist_name: 'B', audio: 'https://j/1.mp3' }] }],
      [/ccmixter/, []],
    );
    const cat = makeCatalogo({ fetcher, jamendoClientId: 'chave', audius: new HostPool(['https://api.audius.co']) });
    const p1 = await cat.browse({ genre: 'jazz' });
    expect(calls.find((u) => u.includes('trending'))).toContain('genre=Jazz');
    expect(calls.find((u) => u.includes('jamendo'))).toContain('fuzzytags=jazz');
    expect(p1.items.length).toBe(11);
    expect(p1.next).toBe('au:10,jam:1');
    await expect(cat.browse({ genre: 'inexistente' })).rejects.toThrow();
  });

  test('faixa pelo id em cada fonte', async () => {
    routes.push(
      [/archive\.org\/metadata\/alb/, { metadata: { identifier: 'alb', licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }, files: [{ name: 'a.mp3' }, { name: 'b.mp3' }] }],
    );
    const cat = makeCatalogo({ fetcher, audius: new HostPool(['https://api.audius.co']) });
    expect((await cat.track('ia:alb/b.mp3'))?.title).toBe('b');
    expect(await cat.track('dz:1')).toBeNull();
  });
});

describe('Música: rádio sem fim', () => {
  test('pede mais quando faltam poucas', () => {
    expect(needsMore(8, 10)).toBe(true);
    expect(needsMore(2, 10)).toBe(false);
    expect(needsMore(0, 0)).toBe(false);
  });
  test('sem repetidos e sem o mesmo artista seguido', () => {
    const queue = [{ id: '1', title: 'A', artist: 'X' }];
    const out = radioBatch(queue, [
      { id: '1', title: 'A', artist: 'X' }, { id: '2', title: 'B', artist: 'X' }, { id: '3', title: 'C', artist: 'Y' },
      { id: '4', title: 'a', artist: 'x' }, { id: '5', title: 'D', artist: 'X' }, { id: '6', title: 'E', artist: 'Z' },
    ], { played: ['6'] });
    expect(out.map((t) => t.id)).toEqual(['3', '2', '5']);
  });
});

describe('Música: géneros e estados de espírito', () => {
  test('a lusofonia vem primeiro e cada género tem termo para todas as fontes', () => {
    expect(GENRES.slice(0, 3).every((g) => g.luso)).toBe(true);
    for (const g of GENRES) {
      expect(g.audius.genre || g.audius.query).toBeTruthy();
      expect(g.jamendo && g.cc && g.ia).toBeTruthy();
    }
    expect(new Set(GENRES.map((g) => g.id)).size).toBe(GENRES.length);
    expect(new Set(MOODS.map((m) => m.id)).size).toBe(MOODS.length);
    expect(genreFromSource('Electronic')?.id).toBe('electronica');
    expect(genreFromSource('Hip-Hop/Rap')?.id).toBe('hiphop');
    expect(genreFromSource('')).toBeNull();
  });
  test('termo do Internet Archive sem sintaxe Lucene', () => {
    expect(iaTerm('a:(b) "c" OR -d')).toBe('a b c OR d');
  });
});

describe('Música: decisão de transferência no leitor', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { canDownload, downloadUrlOf } = require('@nothing/core/playerLogic');
  test('a decisão do catálogo manda; sem ela vale o prefixo da fonte', () => {
    expect(canDownload({ id: 'au:1', uri: 'https://n/stream', download: true, downloadUrl: 'https://n/download' })).toBe(true);
    expect(canDownload({ id: 'ia:x/a.mp3', uri: 'https://archive.org/a.mp3', download: false })).toBe(false);
    expect(canDownload({ id: 'pod:https://c/1.mp3', uri: 'https://c/1.mp3', download: true })).toBe(true);
    expect(canDownload({ id: 'jam-1', uri: 'https://j/1.mp3' })).toBe(false);
    expect(downloadUrlOf({ uri: 'https://n/stream', downloadUrl: 'https://n/download' })).toBe('https://n/download');
    expect(downloadUrlOf({ uri: 'https://n/stream' })).toBe('https://n/stream');
  });
});
