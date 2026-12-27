/// <reference types="jest" />
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
import { embedFromParams, fullFrame } from '../src/modules/browser/video';

describe('Leitor do YouTube dentro do NOTHING', () => {
  test('vídeo, lista e emissão em directo a partir dos parâmetros', () => {
    const v = embedFromParams({ videoId: 'dQw4w9WgXcQ', start: 65 }, true);
    expect(v.live).toBe(false);
    expect(v.embed).toContain('/embed/dQw4w9WgXcQ?');
    expect(v.embed).toContain('start=65');
    expect(v.embed).toContain('autoplay=1');
    const l = embedFromParams({ list: 'UUGbshtvS9t-8CW11W7TooQg' }, false);
    expect(l.embed).toContain('videoseries?list=UUGbshtvS9t-8CW11W7TooQg');
    expect(l.live).toBe(false);
    const c = embedFromParams({ channelId: 'UCknLrEdhRCp1aegoMqRaCZg' }, true);
    expect(c.live).toBe(true);
    expect(c.embed).toContain('live_stream?channel=UCknLrEdhRCp1aegoMqRaCZg');
    expect(embedFromParams({ videoId: 'curto', list: 'x' }, true).embed).toBeNull();
  });

  test('ecrã inteiro: na vertical o leitor roda e troca largura com altura', () => {
    expect(fullFrame(400, 800)).toEqual({ width: 800, height: 400, left: -200, top: 200, rotate: true });
    expect(fullFrame(900, 400)).toEqual({ width: 900, height: 400, left: 0, top: 0, rotate: false });
  });
});
