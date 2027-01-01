// Função mapas da Neon (db/neon/functions/mapas/handler.ts): quota sem guardar a conta com os dados, validação das
// amostras e relatos, leitura pública só do agregado.
import { amostraValida, handle, lerCaixa, LIMITES, MAX_LOTE, type Db, type Deps } from '../db/neon/functions/mapas/handler';

function deps(over: Partial<Db> = {}, user: string | null = 'u1') {
  const quotas = new Map<string, number>();
  const gravadas: unknown[] = [];
  const db: Db = {
    quota: async (k, lim) => { const n = (quotas.get(k) ?? 0) + 1; quotas.set(k, n); return n <= lim; },
    gravarAmostras: async (l) => { gravadas.push(...l); return l.length; },
    transito: async (t, h) => t.map((troco) => ({ troco, kmh: 30 + h, contribuicoes: 5 })),
    criarRelato: async () => '00000000-0000-0000-0000-000000000001',
    votar: async () => true,
    relatos: async () => [],
    ...over,
  };
  const d: Deps = { db, quem: async () => user, chaveQuota: async (u, t) => `h(${u},${t})` };
  return { d, gravadas, quotas };
}
const post = (path: string, body: unknown) => ({ method: 'POST', path, authorization: 'Bearer x', body: JSON.stringify(body) });
const am = (i = 0) => ({ troco: 'a1b2c3d4', hora: 8, kmh: 35, chave: i.toString(16).padStart(8, '0') });

describe('função mapas', () => {
  it('leitura pública do trânsito agregado e dos relatos', async () => {
    const { d } = deps();
    const r = await handle({ method: 'GET', path: '/v1/transito', query: { trocos: 'a1b2c3d4,zz,0000000f', hora: '8' } }, d);
    expect(r.status).toBe(200);
    expect((r.body as any).trocos).toHaveLength(2);
    expect((await handle({ method: 'GET', path: '/v1/transito', query: { trocos: 'a1b2c3d4', hora: '200' } }, d)).status).toBe(400);
    expect((await handle({ method: 'GET', path: '/v1/relatos', query: { caixa: '13.1,-8.9,13.3,-8.7' } }, d)).status).toBe(200);
    expect((await handle({ method: 'GET', path: '/v1/relatos', query: { caixa: '10,-10,14,-5' } }, d)).status).toBe(400);
    expect(lerCaixa('1,2,3')).toBeNull();
  });
  it('escrever pede sessão e respeita a quota', async () => {
    const { d, gravadas } = deps();
    expect((await handle(post('/v1/amostras', { amostras: [am()] }), deps({}, null).d)).status).toBe(401);
    const r = await handle(post('/v1/amostras', { amostras: [am(1), { ...am(2), kmh: 33 }, { ...am(3), troco: 'nope' }] }), d);
    expect(r.body).toEqual({ gravadas: 1, recusadas: 2 });
    expect(Object.keys(gravadas[0] as object).sort()).toEqual(['chave', 'hora', 'kmh', 'troco']);
    for (let i = 1; i < LIMITES.amostras; i++) await handle(post('/v1/amostras', { amostras: [am(i)] }), d);
    expect((await handle(post('/v1/amostras', { amostras: [am(99)] }), d)).status).toBe(429);
    expect((await handle(post('/v1/amostras', { amostras: Array.from({ length: MAX_LOTE + 1 }, (_, i) => am(i)) }), deps().d)).status).toBe(400);
  });
  it('relatos e votos', async () => {
    const { d } = deps();
    expect((await handle(post('/v1/relatos', { tipo: 'acidente', lat: -8.83831, lon: 13.2344 }), d)).body).toEqual({ id: '00000000-0000-0000-0000-000000000001', expiraMin: 120 });
    expect((await handle(post('/v1/relatos', { tipo: 'policia', lat: 0, lon: 0 }), d)).status).toBe(400);
    expect((await handle(post('/v1/relatos/votar', { id: '00000000-0000-0000-0000-000000000001', sim: false }), d)).status).toBe(200);
    expect((await handle(post('/v1/relatos/votar', { id: 'x', sim: true }), d)).status).toBe(400);
    expect((await handle(post('/v1/relatos/votar', { id: '00000000-0000-0000-0000-000000000001', sim: true }), deps({ votar: async () => false }).d)).status).toBe(404);
  });
  it('validação de amostras', () => {
    expect(amostraValida(am())).toBe(true);
    expect(amostraValida({ ...am(), hora: 168 })).toBe(false);
    expect(amostraValida({ ...am(), kmh: 185 })).toBe(false);
    expect(amostraValida(null)).toBe(false);
  });
});
