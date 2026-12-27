/// <reference types="jest" />
import { ANIME_CHANNELS, episodeNumber, episodesFor, FILM_CHANNELS, isExtra, matchesTitle, normTitle, parseFeed, parseSearch, uploadsList, validChannelId, channelSearchPage } from '@nothing/services/media/youtube';
import { cleanList, finished, progressOf, removeKey, toggleItem, upsertResume, type LibItem } from '@nothing/services/media/library';
import { byDecade, byDuration, DECADES, DURATIONS, filmsUrl } from '@nothing/app-streaming/sources';
import { TV_CHANNELS, TV_GROUPS } from '@nothing/services/offline';

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <title>Muse Asia</title>
 <entry>
  <id>yt:video:AAAAAAAAAAA</id>
  <yt:videoId>AAAAAAAAAAA</yt:videoId>
  <yt:channelId>UCGbshtvS9t-8CW11W7TooQg</yt:channelId>
  <title>SPY×FAMILY - Episode 12 [Eng Sub] &amp; more</title>
  <author><name>Muse Asia</name></author>
  <published>2026-12-20T10:00:00+00:00</published>
  <media:group>
   <media:title>SPY×FAMILY - Episode 12</media:title>
   <media:thumbnail url="https://i2.ytimg.com/vi/AAAAAAAAAAA/hqdefault.jpg" width="480" height="360"/>
   <media:description>Watch &quot;SPY×FAMILY&quot; legally.</media:description>
  </media:group>
 </entry>
 <entry>
  <yt:videoId>bad</yt:videoId>
  <title>Sem id válido</title>
 </entry>
 <entry>
  <yt:videoId>BBBBBBBBBBB</yt:videoId>
  <title>Frieren #shorts</title>
  <published>2026-12-21T10:00:00+00:00</published>
 </entry>
</feed>`;

describe('Canais oficiais do YouTube', () => {
  test('lê o feed do canal e ignora entradas sem id', () => {
    const list = parseFeed(FEED);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ videoId: 'AAAAAAAAAAA', title: 'SPY×FAMILY - Episode 12 [Eng Sub] & more', channel: 'Muse Asia', channelId: 'UCGbshtvS9t-8CW11W7TooQg', description: 'Watch "SPY×FAMILY" legally.' });
    expect(list[0].thumb).toBe('https://i2.ytimg.com/vi/AAAAAAAAAAA/hqdefault.jpg');
    expect(list[1].thumb).toBe('https://i.ytimg.com/vi/BBBBBBBBBBB/hqdefault.jpg');
  });

  test('vídeos curtos e apresentações não contam como episódios ou filmes', () => {
    expect(isExtra('Frieren #shorts')).toBe(true);
    expect(isExtra('Official Trailer')).toBe(true);
    expect(isExtra('Frieren Episode 3')).toBe(false);
  });

  test('ids dos canais são válidos, únicos e dão a lista de envios', () => {
    const all = [...FILM_CHANNELS, ...ANIME_CHANNELS];
    for (const c of all) expect(validChannelId(c.id)).toBe(true);
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    expect(uploadsList('UCGbshtvS9t-8CW11W7TooQg')).toBe('UUGbshtvS9t-8CW11W7TooQg');
    expect(uploadsList('nada')).toBeNull();
    expect(channelSearchPage('UCGbshtvS9t-8CW11W7TooQg', 'Spy x Family')).toBe('https://m.youtube.com/channel/UCGbshtvS9t-8CW11W7TooQg/search?query=Spy%20x%20Family');
  });

  test('reconhece o título da obra e o número do episódio', () => {
    expect(normTitle('SPY×FAMILY')).toBe('spyxfamily');
    expect(matchesTitle('SPY×FAMILY - Episode 12', ['SPY x FAMILY'])).toBe(true);
    expect(matchesTitle('Sousou no Frieren EP 3', ['Frieren: Beyond Journey\'s End', 'Sousou no Frieren'])).toBe(true);
    expect(matchesTitle('One Piece Film Red', ['Naruto'])).toBe(false);
    expect(matchesTitle('Qualquer coisa', ['K'])).toBe(false);
    expect(episodeNumber('SPY×FAMILY - Episode 12')).toBe(12);
    expect(episodeNumber('Gundam EP05')).toBe(5);
    expect(episodeNumber('機動戦士ガンダム 第7話')).toBe(7);
    expect(episodeNumber('Movie')).toBeNull();
  });

  test('ordena os episódios encontrados pelo número', () => {
    const v = (id: string, title: string) => ({ videoId: id.padEnd(11, 'x'), title, published: '2026-12-01', thumb: '', description: '', channelId: '', channel: '' });
    const eps = episodesFor([v('a', 'Frieren Episode 3'), v('b', 'Frieren Episode 1'), v('c', 'Outra série Episode 2'), v('a', 'Frieren Episode 3')], ['Frieren']);
    expect(eps.map((e) => e.episode)).toEqual([1, 3]);
  });

  test('lê a resposta da pesquisa da API de dados e descarta ids estranhos', () => {
    const hits = parseSearch({ items: [
      { id: { kind: 'youtube#video', videoId: 'CCCCCCCCCCC' }, snippet: { title: 'Ep 1 &amp; 2', channelTitle: 'Ani-One Asia', publishedAt: '2026-01-01' } },
      { id: { kind: 'youtube#playlist', playlistId: 'PL1234567890ab' }, snippet: { title: 'Lista', thumbnails: { high: { url: 'https://i.ytimg.com/x.jpg' } } } },
      { id: { kind: 'youtube#video', videoId: 'curto' }, snippet: { title: 'mau' } },
      { id: { kind: 'youtube#channel' } },
    ] });
    expect(hits).toEqual([
      { kind: 'video', id: 'CCCCCCCCCCC', title: 'Ep 1 & 2', published: '2026-01-01', channel: 'Ani-One Asia', thumb: 'https://i.ytimg.com/vi/CCCCCCCCCCC/hqdefault.jpg' },
      { kind: 'playlist', id: 'PL1234567890ab', title: 'Lista', published: '', channel: '', thumb: 'https://i.ytimg.com/x.jpg' },
    ]);
  });
});

describe('TV em directo: só emissoras oficiais', () => {
  test('ids de canal válidos e grupos conhecidos', () => {
    for (const c of TV_CHANNELS) {
      if (c.youtubeId) expect(validChannelId(c.youtubeId)).toBe(true);
      expect(TV_GROUPS).toContain(c.group);
      expect(c.web.startsWith('https://')).toBe(true);
    }
  });

  test('nenhuma lista agregada de IPTV nem playlists de terceiros', () => {
    const banned = /iptv|\.m3u8?\b|github|githubusercontent|free-iptv|m3u\.codes|pastebin/i;
    for (const c of TV_CHANNELS) expect(`${c.web} ${c.youtube ?? ''}`).not.toMatch(banned);
  });
});

describe('Continuar a ver e A seguir', () => {
  const item = (key: string, pos?: number, dur?: number): LibItem => ({ key, title: key, route: { module: 'streaming', screen: 'film', params: {} }, pos, dur, at: 1 });

  test('guarda a posição, põe à frente e tira quando acaba', () => {
    let list = upsertResume([], item('a', 120.7, 3600));
    expect(list[0]).toMatchObject({ key: 'a', pos: 120 });
    list = upsertResume(list, item('b', 50));
    expect(list.map((x) => x.key)).toEqual(['b', 'a']);
    list = upsertResume(list, item('a', 3590, 3600));
    expect(list.map((x) => x.key)).toEqual(['b']);
    expect(upsertResume(list, item('c', 3))).toEqual(list);
    expect(upsertResume([], item('d', 100), 1)).toHaveLength(1);
  });

  test('limita o tamanho da lista', () => {
    let list: LibItem[] = [];
    for (let i = 0; i < 50; i++) list = upsertResume(list, item(`k${i}`, 100), 40);
    expect(list).toHaveLength(40);
    expect(list[0].key).toBe('k49');
  });

  test('junta e tira de A seguir', () => {
    const on = toggleItem([], item('x', 50, 100));
    expect(on).toHaveLength(1);
    expect(on[0].pos).toBeUndefined();
    expect(toggleItem(on, item('x'))).toHaveLength(0);
    expect(removeKey([item('a'), item('b')], 'a').map((x) => x.key)).toEqual(['b']);
  });

  test('progresso, fim e listas estragadas', () => {
    expect(progressOf(item('a', 30, 120))).toBe(0.25);
    expect(progressOf(item('a'))).toBe(0);
    expect(finished(95, 120)).toBe(true);
    expect(finished(95)).toBe(false);
    expect(cleanList([item('ok'), { key: 1 }, null, { key: 'x', title: 'y' }, 'lixo'])).toHaveLength(1);
    expect(cleanList('nada')).toEqual([]);
  });
});

describe('Filtros dos filmes', () => {
  const films = [{ year: '2021', duration: 20 * 60 }, { year: '1995', duration: 100 * 60 }, { year: '1950' }, { year: '2005', duration: 60 * 60 }];

  test('duração em minutos; sem duração só passa sem filtro', () => {
    expect(byDuration(films, '')).toHaveLength(4);
    expect(byDuration(films, 'curta').map((f) => f.year)).toEqual(['2021']);
    expect(byDuration(films, 'media').map((f) => f.year)).toEqual(['2005']);
    expect(byDuration(films, 'longa').map((f) => f.year)).toEqual(['1995']);
    expect(DURATIONS.every((d) => !!d.label)).toBe(true);
  });

  test('década', () => {
    expect(byDecade(films, '2020').map((f) => f.year)).toEqual(['2021']);
    expect(byDecade(films, 'antigos').map((f) => f.year)).toEqual(['1950']);
    expect(byDecade(films, '')).toHaveLength(4);
    expect(DECADES[0].id).toBe('');
  });

  test('o pedido ao arquivo leva a década, a duração e só licenças livres', () => {
    const url = decodeURIComponent(filmsUrl('', 'comedy', 'vistos', '1990'));
    expect(url).toContain('year:[1990 TO 1999]');
    expect(url).toContain('subject:("comedy")');
    expect(url).toContain('licenseurl:*publicdomain* OR licenseurl:*creativecommons*');
    expect(url).toContain('fl[]=runtime');
  });
});
