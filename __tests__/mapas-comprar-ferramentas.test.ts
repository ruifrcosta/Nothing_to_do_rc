/*
 * Ferramentas do Procurar para comprar (apps/mapas/tools.ts): lojas com preço e registo de um preço com Desfazer.
 * O Overpass e o Nominatim respondem com amostras feitas à mão (não são dados reais); o resto da rede falha.
 */
import { runTool } from '@nothing/services/agente/tools';
import { precosLocais } from '@nothing/app-mapas/estado';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('@neon/realtime/client', () => ({ createRealtimeClient: jest.fn(() => ({ close: jest.fn() })) }));
require('@nothing/app-mapas');

const OVERPASS = { elements: [
  { type: 'node', id: 11, lat: -8.8383, lon: 13.2345, tags: { shop: 'butcher', name: 'Talho de amostra', opening_hours: '24/7' } },
  { type: 'way', id: 22, center: { lat: -8.845, lon: 13.24 }, tags: { amenity: 'marketplace', name: 'Mercado de amostra' } },
] };
const NOMINATIM = [{ place_id: 1, osm_type: 'node', osm_id: 11, name: 'Talho de amostra', display_name: 'Talho de amostra, Luanda', lat: '-8.8383', lon: '13.2345', type: 'butcher' }];

const realFetch = global.fetch;
beforeAll(() => {
  global.fetch = jest.fn(async (u: any) => {
    const url = String(u);
    const body = /overpass/.test(url) ? OVERPASS : /nominatim/.test(url) ? NOMINATIM : null;
    if (!body) throw new TypeError('Network request failed');
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) } as any;
  }) as any;
});
afterAll(() => { global.fetch = realFetch; });

describe('Procurar para comprar: ferramentas', () => {
  it('lojas sem preço dizem que ninguém indicou, sem inventar', async () => {
    precosLocais.escrever([]);
    const r = await runTool('mapas.produto.procurar', { pedido: 'quero comprar carne' });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('Talho de amostra');
    expect(r.text).toContain('sem preço indicado');
    expect(r.text).toContain('Ainda ninguém indicou preços');
    expect((r.data as any).open).toMatchObject({ module: 'maps', screen: 'index', params: { pesquisa: 'quero comprar carne' } });
  });
  it('registar um preço, vê-lo na procura e desfazer', async () => {
    precosLocais.escrever([]);
    const g = await runTool('mapas.preco.registar', { produto: 'carne', preco: 2600, loja: 'Talho de amostra' });
    expect(g.ok).toBe(true);
    expect(g.text).toContain('guardado neste telefone');
    expect((await precosLocais.ler())[0]).toMatchObject({ produto: 'carne', lugar: 'n11', preco: 2600, unidade: 'kg' });
    const r = await runTool('mapas.produto.procurar', { pedido: 'carne', ordem: 'barato' });
    expect(r.text).toContain('Talho de amostra (');
    expect(r.text).toContain('2 600 Kz/kg');
    await g.undo!();
    expect(await precosLocais.ler()).toEqual([]);
  });
  it('pedidos que não são produtos nem lugares', async () => {
    expect((await runTool('mapas.produto.procurar', { pedido: 'xyzw' })).ok).toBe(false);
    expect((await runTool('mapas.preco.registar', { produto: 'unicórnio', preco: 10, loja: 'x' })).ok).toBe(false);
    expect((await runTool('mapas.preco.registar', { produto: 'arroz', preco: -5, loja: 'Talho de amostra' })).ok).toBe(false);
  });
});
