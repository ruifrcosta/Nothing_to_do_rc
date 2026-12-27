/// <reference types="jest" />
import {
  EMBED_ORIGIN, openInside, parseYouTube, rememberStay, routeUrl, setInsideOpener, shouldAskLeave, startSeconds, youtubeEmbed, youtubeHtml,
} from '@nothing/core/openInside';

describe('Abrir dentro do NOTHING: encaminhamento', () => {
  test('páginas web vão para o visualizador interno', () => {
    expect(routeUrl('https://www.themoviedb.org/movie/1')).toEqual({ kind: 'page', url: 'https://www.themoviedb.org/movie/1', reader: false });
    expect(routeUrl('anilist.co/anime/1')).toMatchObject({ kind: 'page', url: 'https://anilist.co/anime/1' });
    expect(routeUrl('https://exemplo.ao/artigo', { reader: true })).toMatchObject({ kind: 'page', reader: true });
  });

  test('vídeos do YouTube tocam no leitor incorporado oficial', () => {
    const t = routeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s');
    expect(t).toMatchObject({ kind: 'youtube', videoId: 'dQw4w9WgXcQ', live: false, watch: 'https://m.youtube.com/watch?v=dQw4w9WgXcQ' });
    if (t.kind !== 'youtube') throw new Error('esperado youtube');
    expect(t.embed.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?')).toBe(true);
    expect(t.embed).toContain('playsinline=1');
    expect(t.embed).toContain('start=65');
    expect(t.embed).toContain(`origin=${encodeURIComponent(EMBED_ORIGIN)}`);
    expect(routeUrl('https://youtu.be/dQw4w9WgXcQ')).toMatchObject({ kind: 'youtube', videoId: 'dQw4w9WgXcQ' });
    expect(routeUrl('vnd.youtube:dQw4w9WgXcQ')).toMatchObject({ kind: 'youtube', videoId: 'dQw4w9WgXcQ' });
    expect(routeUrl('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toMatchObject({ kind: 'youtube', videoId: 'dQw4w9WgXcQ' });
  });

  test('canal com id: emissão em directo incorporada; só com @: página do canal no NOTHING', () => {
    const live = routeUrl('https://www.youtube.com/channel/UCNye-wNBqNL5ZzHSJj3l8Bg/live');
    expect(live).toMatchObject({ kind: 'youtube', live: true, channelId: 'UCNye-wNBqNL5ZzHSJj3l8Bg' });
    if (live.kind !== 'youtube') throw new Error('esperado youtube');
    expect(live.embed.startsWith('https://www.youtube.com/embed/live_stream?channel=UCNye-wNBqNL5ZzHSJj3l8Bg&')).toBe(true);
    expect(routeUrl('https://www.youtube.com/@dwnews/live')).toEqual({ kind: 'page', url: 'https://m.youtube.com/@dwnews/live', reader: false });
  });

  test('chamadas e SMS seguem para o telefone; correio e locais ficam no NOTHING', () => {
    expect(routeUrl('tel:+244923000000')).toEqual({ kind: 'system', url: 'tel:+244923000000' });
    expect(routeUrl('sms:+244923000000')).toMatchObject({ kind: 'system' });
    expect(routeUrl('mailto:ana@exemplo.ao?subject=Ol%C3%A1')).toEqual({ kind: 'mail', to: 'ana@exemplo.ao', subject: 'Olá' });
    expect(routeUrl('geo:-8.83,13.23?q=-8.83,13.23(Marginal)')).toEqual({ kind: 'map', lat: -8.83, lon: 13.23, label: 'Marginal' });
    expect(routeUrl('geo:0,0?q=-8.9,13.2')).toMatchObject({ kind: 'map', lat: -8.9, lon: 13.2 });
  });

  test('outras apps só com a escolha da pessoa, com a alternativa web quando existe', () => {
    expect(routeUrl('market://details?id=com.exemplo')).toMatchObject({ kind: 'app', scheme: 'market', fallback: null });
    expect(routeUrl('whatsapp://send?text=ola')).toMatchObject({ kind: 'app', scheme: 'whatsapp' });
    const intent = routeUrl('intent://scan/#Intent;scheme=zxing;package=com.google.zxing.client.android;S.browser_fallback_url=https%3A%2F%2Fexemplo.ao%2Fapp;end');
    expect(intent).toMatchObject({ kind: 'app', scheme: 'intent', fallback: 'https://exemplo.ao/app' });
  });

  test('endereços que não abrem', () => {
    expect(routeUrl('')).toMatchObject({ kind: 'invalid' });
    expect(routeUrl('javascript:alert(1)')).toMatchObject({ kind: 'invalid' });
    expect(routeUrl('isto não é endereço')).toMatchObject({ kind: 'invalid' });
  });
});

describe('YouTube: leitura de ligações', () => {
  test('tempos e listas', () => {
    expect(startSeconds('90')).toBe(90);
    expect(startSeconds('1h2m3s')).toBe(3723);
    expect(startSeconds('xyz')).toBe(0);
    expect(parseYouTube('https://www.youtube.com/playlist?list=PL1234567890abcdef')).toEqual({ type: 'playlist', list: 'PL1234567890abcdef' });
    expect(parseYouTube('https://www.youtube.com/watch?v=curto')).toBeNull();
    expect(parseYouTube('https://exemplo.ao/watch?v=dQw4w9WgXcQ')).toBeNull();
  });
  test('leitor com arranque automático e página HTML segura', () => {
    const e = youtubeEmbed({ type: 'video', id: 'dQw4w9WgXcQ', start: 0 }, { autoplay: true, start: 12.7 });
    expect(e).toContain('autoplay=1');
    expect(e).toContain('start=12');
    const html = youtubeHtml(e!);
    expect(html).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1&amp;');
    expect(html).not.toContain('"><script>alert');
  });
});

describe('Pedidos para sair e abridor global', () => {
  test('depois de "Ficar no NOTHING", a mesma página não volta a perguntar', () => {
    expect(shouldAskLeave('exemplo.ao', 'market')).toBe(true);
    rememberStay('exemplo.ao', 'market');
    expect(shouldAskLeave('exemplo.ao', 'market')).toBe(false);
    expect(shouldAskLeave('exemplo.ao', 'intent')).toBe(true);
  });
  test('sem abridor ligado não faz nada; com abridor entrega o endereço', () => {
    setInsideOpener(null);
    expect(openInside('https://exemplo.ao')).toBe(false);
    const fn = jest.fn();
    setInsideOpener(fn);
    expect(openInside('https://exemplo.ao', { title: 'Exemplo' })).toBe(true);
    expect(fn).toHaveBeenCalledWith('https://exemplo.ao', { title: 'Exemplo' });
    expect(openInside(null)).toBe(false);
    setInsideOpener(null);
  });
});
