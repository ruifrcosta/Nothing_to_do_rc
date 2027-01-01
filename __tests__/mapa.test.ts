jest.mock('react-native-webview', () => ({ WebView: () => null }));
import { mapHtml } from '@nothing/app-mapas/MapView';

// O mapa usa OpenLayers embutido (Canvas 2D, sem WebGL nem CDN), o estilo da marca e ampliação até ao nível 24.
describe('mapa', () => {
  const page = mapHtml({ dark: true, accent: '#E5322D', ink: '#FFFFFF', bg: '#0A0A0A', muted: '#888888', line: '#222222', center: { lat: -8.83, lon: 13.23 }, zoom: 13, offline: true });
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

  it('embute o OpenLayers e o ol-mapbox-style e não usa WebGL nem CDNs', () => {
    expect(scripts.length).toBe(3);
    expect(/<script[^>]+src=/.test(page)).toBe(false);
    expect(/maplibre|webgl/i.test(scripts[2])).toBe(false);
    expect(scripts[2].includes('https://tiles.openfreemap.org/planet')).toBe(true);
    expect(scripts[2].includes('name:pt')).toBe(true);
    expect(scripts[2].includes('maxZoom:24')).toBe(true);
    expect(scripts[2].includes('OFF=true')).toBe(true);
    expect(scripts[0].startsWith('var ol=')).toBe(true);
  });

  it('o código da página é JavaScript válido', () => {
    // eslint-disable-next-line no-new-func
    expect(() => new Function(scripts[2])).not.toThrow();
  });
});
