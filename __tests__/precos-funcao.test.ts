// Função precos da Neon (db/neon/functions/precos/handler.ts): leitura pública só do agregado, escrita com sessão,
// autor anónimo, quotas, validação dos relatos, das listas dos comerciantes e dos anúncios de imóveis.
import { handle, lerCaixa, LIMITES, type Db, type Deps } from '../db/neon/functions/precos/handler';

const HOJE = '2027-01-01';
function deps(over: Partial<Db> = {}, user: string | null = 'u1') {
  const quotas = new Map<string, number>();
  const gravados: { r: unknown; autor: string }[] = [];
  const anuncios: unknown[] = [];
  const db: Db = {
    quota: async (k, lim) => { const n = (quotas.get(k) ?? 0) + 1; quotas.set(k, n); return n <= lim; },
    gravarRelato: async (r, autor) => { gravados.push({ r, autor }); return '00000000-0000-0000-0000-000000000001'; },
    lugares: async () => [{ lugar: 'n1', base: 'kg', min: 2500, max: 3200, mediana: 2700, n: 5, relatores: 4, recente: '2026-12-30', antigo: false }],
    denunciar: async () => true,
    gravarLista: async () => '00000000-0000-0000-0000-000000000002',
    listas: async () => [],
    gravarAnuncio: async (a) => { anuncios.push(a); return '00000000-0000-0000-0000-000000000003'; },
    anuncios: async () => [],
    ...over,
  };
  const d: Deps = { db, quem: async () => user, autor: async (u) => `autor(${u})`, chaveQuota: async (u, t) => `h(${u},${t})`, hoje: () => HOJE };
  return { d, gravados, anuncios };
}
const post = (path: string, body: unknown) => ({ method: 'POST', path, authorization: 'Bearer x', body: JSON.stringify(body) });
const relato = { produto: 'carne', preco: 2500, quantidade: 1, unidade: 'kg', lugar: 'n123', lat: -8.838312, lon: 13.234478, dia: '2026-12-31' };

describe('função precos', () => {
  it('leitura pública do agregado, com caixa pequena e produto do dicionário', async () => {
    const { d } = deps();
    const r = await handle({ method: 'GET', path: '/v1/precos', query: { produto: 'carne', caixa: '13.1,-8.9,13.3,-8.7' } }, d);
    expect(r.status).toBe(200);
    expect((r.body as any).lugares[0].relatores).toBe(4);
    expect(r.headers['cache-control']).toMatch(/max-age/);
    expect((await handle({ method: 'GET', path: '/v1/precos', query: { produto: 'unicornio', caixa: '13.1,-8.9,13.3,-8.7' } }, d)).status).toBe(400);
    expect((await handle({ method: 'GET', path: '/v1/precos', query: { produto: 'carne', caixa: '12,-10,14,-8' } }, d)).status).toBe(400);
    expect((await handle({ method: 'GET', path: '/v1/imoveis', query: { caixa: '13.1,-8.9,13.3,-8.7', negocio: 'venda' } }, d)).status).toBe(200);
    expect((await handle({ method: 'GET', path: '/v1/listas', query: { caixa: 'x' } }, d)).status).toBe(400);
    expect(lerCaixa('1,2,3')).toBeNull();
  });
  it('escrever pede sessão; a conta nunca vai para os dados, só o autor anónimo', async () => {
    expect((await handle(post('/v1/precos', relato), deps({}, null).d)).status).toBe(401);
    const { d, gravados } = deps();
    const r = await handle(post('/v1/precos', relato), d);
    expect(r.status).toBe(200);
    expect(gravados[0].autor).toBe('autor(u1)');
    expect(JSON.stringify(gravados[0].r)).not.toContain('u1');
    expect(gravados[0].r).toMatchObject({ lat: -8.8383, lon: 13.2345 });
  });
  it('recusa relatos inválidos, do futuro, antigos e de lugares que não são do OpenStreetMap', async () => {
    const { d } = deps();
    for (const mal of [{ ...relato, produto: 'x' }, { ...relato, preco: 0 }, { ...relato, dia: '2027-01-05' }, { ...relato, dia: '2026-01-01' }, { ...relato, lugar: 'local-1' }, { ...relato, unidade: 'saco' }]) {
      const r = await handle(post('/v1/precos', mal), d);
      expect([mal, r.status]).toEqual([mal, 400]);
    }
  });
  it('quota diária', async () => {
    const { d } = deps();
    for (let i = 0; i < LIMITES.relatos; i++) expect((await handle(post('/v1/precos', relato), d)).status).toBe(200);
    expect((await handle(post('/v1/precos', relato), d)).status).toBe(429);
  });
  it('listas dos comerciantes ficam em revisão', async () => {
    const lista = { versao: 1, moeda: 'AOA', actualizado: '2027-01-01', validade: '2027-01-08', comerciante: { nome: 'Talho', lat: -8.9, lon: 13.2 }, itens: [{ produto: 'carne', nome: 'Carne', preco: 2600, quantidade: 1, unidade: 'kg' }] };
    const { d } = deps();
    expect((await handle(post('/v1/listas', { lista }), d)).body).toEqual({ id: '00000000-0000-0000-0000-000000000002', estado: 'em_revisao' });
    expect((await handle(post('/v1/listas', { lista: { ...lista, validade: '2026-12-01', actualizado: '2026-11-30' } }), d)).status).toBe(400);
    expect((await handle(post('/v1/listas', { lista: { ...lista, moeda: 'USD' } }), d)).status).toBe(400);
  });
  it('anúncios de imóveis pedem o consentimento do proprietário e ficam em revisão sem fotografias', async () => {
    const anuncio = { negocio: 'venda', imovel: 'moradia', titulo: 'Moradia T3 em Talatona', preco: 85_000_000, porMes: false, bairro: 'Talatona', municipio: 'Talatona', lat: -8.92, lon: 13.18, pontoExacto: false, descricao: '', fotos: ['file:///x.jpg'], consentimento: { proprietario: true, autorizacao: false, data: Date.UTC(2027, 0, 1) }, estado: 'publicado', denuncias: [] };
    const { d, anuncios } = deps();
    expect((await handle(post('/v1/imoveis', { anuncio }), d)).body).toEqual({ id: '00000000-0000-0000-0000-000000000003', estado: 'em_revisao' });
    expect(anuncios[0]).toMatchObject({ estado: 'em_revisao', fotos: [] });
    expect((await handle(post('/v1/imoveis', { anuncio: { ...anuncio, consentimento: null } }), d)).status).toBe(400);
  });
  it('denúncias', async () => {
    const { d } = deps();
    expect((await handle(post('/v1/precos/denunciar', { id: '00000000-0000-0000-0000-000000000001', motivo: 'preco_falso' }), d)).status).toBe(200);
    expect((await handle(post('/v1/imoveis/denunciar', { id: '00000000-0000-0000-0000-000000000001', motivo: 'inventado' }), d)).status).toBe(400);
    expect((await handle(post('/v1/imoveis/denunciar', { id: '00000000-0000-0000-0000-000000000001', motivo: 'fraude' }), deps({ denunciar: async () => false }).d)).status).toBe(404);
    expect((await handle({ method: 'PUT', path: '/v1/precos' }, d)).status).toBe(405);
  });
});
