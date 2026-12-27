jest.mock('react-native-webview', () => ({ WebView: () => null }));
import { mapHtml } from '@nothing/app-mapas/MapView';

// O mapa usa OpenLayers embutido (Canvas 2D, sem WebGL nem CDN). A página tem de ser JavaScript válido.
describe('mapa', () => {
  const page = mapHtml(true, '#E5322D', '#FFFFFF', '#0A0A0A', { lat: -8.83, lon: 13.23 }, 13);
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

  it('embute o OpenLayers e o ol-mapbox-style e não usa WebGL nem CDNs', () => {
    expect(scripts.length).toBe(3);
    expect(/<script[^>]+src=/.test(page)).toBe(false);
    expect(/maplibre|webgl/i.test(scripts[2])).toBe(false);
    expect(scripts[2].includes('https://tiles.openfreemap.org/styles/dark')).toBe(true);
    expect(scripts[0].startsWith('var ol=')).toBe(true);
  });

  it('o código da página é JavaScript válido', () => {
    // eslint-disable-next-line no-new-func
    expect(() => new Function(scripts[2])).not.toThrow();
  });
});
