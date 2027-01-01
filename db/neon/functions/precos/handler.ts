// Lógica da função precos, sem dependências da plataforma: recebe o pedido já lido e as dependências e devolve
// { status, body, headers }. Testada em __tests__/precos-funcao.test.ts. Desenho em docs/MAPAS.md (Procurar para
// comprar) e tabelas em db/neon/015_precos.sql.
//
// Regras que o servidor faz cumprir:
// * escrever pede sessão (Neon Auth); a conta nunca se grava, só o autor anónimo H(PRECOS_SAL, conta), que conta
//   pessoas distintas, e a quota do dia H(sal, dia, tipo, conta);
// * relatos: produto do dicionário (produtos.ts), validação de precos.ts, dia até 180 dias atrás, 40 por dia;
// * listas dos comerciantes: validarLista de precos.ts, ficam em revisão, 5 por dia;
// * imóveis: validarAnuncio de imoveis.ts com o consentimento do proprietário, ficam em revisão, 5 por dia;
// * denúncias: 50 por dia; três pessoas escondem o relato ou o anúncio até nova revisão;
// * leitura pública só do que passou o k de 3 pessoas e o filtro dos atípicos, das listas publicadas e dos anúncios
//   publicados, com a posição arredondada.
import { PRODUTOS } from '../../../../packages/services/mapas/produtos';
import { validarLista, validarRelato, type Base, type ListaComerciante, type Unidade } from '../../../../packages/services/mapas/precos';
import { MOTIVOS, validarAnuncio, type Anuncio, type TipoNegocio } from '../../../../packages/services/mapas/imoveis';

export type Req = { method: string; path: string; query?: Record<string, string>; authorization?: string; body?: string };
export type Res = { status: number; body: unknown; headers: Record<string, string> };
export type Caixa = [number, number, number, number];
export type PrecoLugar = { lugar: string; base: Base; min: number; max: number; mediana: number; n: number; relatores: number; recente: string; antigo: boolean };
export type RelatoIn = { produto: string; preco: number; quantidade: number; unidade: Unidade; lugar: string; lat: number; lon: number; dia: string };
export type AnuncioOut = Pick<Anuncio, 'id' | 'negocio' | 'imovel' | 'titulo' | 'preco' | 'porMes' | 'quartos' | 'casasBanho' | 'areaM2' | 'bairro' | 'municipio' | 'lat' | 'lon' | 'descricao'> & { criado: string; expira: string };

export type Db = {
  quota: (chave: string, limite: number) => Promise<boolean>;
  gravarRelato: (r: RelatoIn, autor: string) => Promise<string>;
  lugares: (produto: string, c: Caixa) => Promise<PrecoLugar[]>;
  denunciar: (tipo: 'relato' | 'anuncio' | 'lista', id: string, autor: string, motivo: string) => Promise<boolean>;
  gravarLista: (l: ListaComerciante, autor: string) => Promise<string>;
  listas: (c: Caixa) => Promise<unknown[]>;
  gravarAnuncio: (a: Anuncio, autor: string) => Promise<string>;
  anuncios: (c: Caixa, f: { negocio: TipoNegocio | null; precoMax: number | null; quartosMin: number | null }) => Promise<AnuncioOut[]>;
};
export type Deps = { db: Db; quem: (authorization: string | undefined) => Promise<string | null>; autor: (userId: string) => Promise<string>; chaveQuota: (userId: string, tipo: string) => Promise<string>; hoje?: () => string };

export const LIMITES = { relatos: 40, denuncias: 50, listas: 5, anuncios: 5 };
export const MAX_CORPO = 256 * 1024;
const IDS = PRODUTOS.map((p) => p.id);
const UUID = /^[0-9a-f-]{36}$/;
const OSM = /^[nwr]\d{1,12}$/;
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const BASE = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' };
const json = (status: number, body: unknown, extra: Record<string, string> = {}): Res => ({ status, body, headers: { ...BASE, ...extra } });
const erro = (status: number, code: string) => json(status, { error: code });

function lerCorpo(b: string | undefined): Record<string, unknown> | null {
  if (!b || b.length > MAX_CORPO) return null;
  try { const v = JSON.parse(b); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

/** Caixa oeste,sul,este,norte com no máximo meio grau de lado (uma cidade). */
export function lerCaixa(v: string | undefined): Caixa | null {
  const n = String(v ?? '').split(',').map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return null;
  const [o, s, e, no] = n;
  if (o >= e || s >= no || e - o > 0.5 || no - s > 0.5 || s < -90 || no > 90 || o < -180 || e > 180) return null;
  return [o, s, e, no];
}

const diaMs = (d: string) => Date.parse(`${d}T12:00:00Z`);

export async function handle(req: Req, deps: Deps): Promise<Res> {
  if (req.method === 'OPTIONS') return { status: 204, body: null, headers: BASE };
  const q = req.query ?? {};
  const hoje = deps.hoje?.() ?? new Date().toISOString().slice(0, 10);
  if (req.method === 'GET') {
    if (req.path === '/saude') return json(200, { ok: true });
    const c = lerCaixa(q.caixa);
    if (req.path === '/v1/precos') {
      if (!c || !IDS.includes(String(q.produto))) return erro(400, 'bad_query');
      return json(200, { produto: q.produto, lugares: await deps.db.lugares(String(q.produto), c) }, { 'cache-control': 'public, max-age=300' });
    }
    if (req.path === '/v1/listas') {
      if (!c) return erro(400, 'bad_box');
      return json(200, { listas: await deps.db.listas(c) }, { 'cache-control': 'public, max-age=600' });
    }
    if (req.path === '/v1/imoveis') {
      if (!c) return erro(400, 'bad_box');
      const negocio = q.negocio === 'venda' || q.negocio === 'arrendamento' ? q.negocio : null;
      const precoMax = Number(q.precoMax) > 0 ? Number(q.precoMax) : null;
      const quartosMin = Number.isInteger(Number(q.quartosMin)) && Number(q.quartosMin) > 0 ? Number(q.quartosMin) : null;
      return json(200, { anuncios: await deps.db.anuncios(c, { negocio, precoMax, quartosMin }) }, { 'cache-control': 'public, max-age=300' });
    }
    return erro(404, 'not_found');
  }
  if (req.method !== 'POST') return erro(405, 'method_not_allowed');
  const rotas = ['/v1/precos', '/v1/precos/denunciar', '/v1/listas', '/v1/imoveis', '/v1/imoveis/denunciar'];
  if (!rotas.includes(req.path)) return erro(404, 'not_found');
  let userId: string | null = null;
  try { userId = await deps.quem(req.authorization); } catch { userId = null; }
  if (!userId) return erro(401, 'not_signed_in');
  const corpo = lerCorpo(req.body);
  if (!corpo) return erro(400, 'bad_body');
  const quota = async (tipo: keyof typeof LIMITES) => deps.db.quota(await deps.chaveQuota(userId!, tipo), LIMITES[tipo]);

  if (req.path === '/v1/precos') {
    const r = corpo as Partial<RelatoIn>;
    const dia = String(r.dia ?? '');
    const lugar = String(r.lugar ?? '');
    const erros = DIA_RE.test(dia) && OSM.test(lugar)
      ? validarRelato({ ...r, lugar, data: diaMs(dia) } as never, diaMs(hoje) + 86_400_000, IDS)
      : ['dia ou lugar inválido'];
    if (erros.length) return json(400, { error: 'bad_report', erros });
    if (!(await quota('relatos'))) return erro(429, 'rate_limited');
    const id = await deps.db.gravarRelato({ produto: r.produto!, preco: r.preco!, quantidade: r.quantidade!, unidade: r.unidade!, lugar, lat: Math.round(r.lat! * 1e4) / 1e4, lon: Math.round(r.lon! * 1e4) / 1e4, dia }, await deps.autor(userId));
    return json(200, { id });
  }
  if (req.path === '/v1/precos/denunciar' || req.path === '/v1/imoveis/denunciar') {
    const id = typeof corpo.id === 'string' && UUID.test(corpo.id) ? corpo.id : null;
    const motivo = typeof corpo.motivo === 'string' && /^[a-z_]{2,20}$/.test(corpo.motivo) ? corpo.motivo : null;
    const tipo = req.path.startsWith('/v1/imoveis') ? 'anuncio' : corpo.tipo === 'lista' ? 'lista' : 'relato';
    if (!id || !motivo || (tipo === 'anuncio' && !MOTIVOS.some(([k]) => k === motivo))) return erro(400, 'bad_report');
    if (!(await quota('denuncias'))) return erro(429, 'rate_limited');
    return (await deps.db.denunciar(tipo, id, await deps.autor(userId), motivo)) ? json(200, { ok: true }) : erro(404, 'not_found');
  }
  if (req.path === '/v1/listas') {
    const { lista, erros } = validarLista(corpo.lista, IDS);
    if (!lista) return json(400, { error: 'bad_list', erros });
    if (lista.validade < hoje) return json(400, { error: 'bad_list', erros: ['A lista já passou da validade.'] });
    if (!(await quota('listas'))) return erro(429, 'rate_limited');
    return json(200, { id: await deps.db.gravarLista(lista, await deps.autor(userId)), estado: 'em_revisao' });
  }
  // /v1/imoveis
  const a = corpo.anuncio as Partial<Anuncio> | undefined;
  const erros = a ? validarAnuncio(a) : ['Falta o anúncio.'];
  if (erros.length) return json(400, { error: 'bad_listing', erros });
  if (!(await quota('anuncios'))) return erro(429, 'rate_limited');
  const limpo: Anuncio = { ...(a as Anuncio), estado: 'em_revisao', denuncias: [], fotos: [] };
  return json(200, { id: await deps.db.gravarAnuncio(limpo, await deps.autor(userId)), estado: 'em_revisao' });
}
