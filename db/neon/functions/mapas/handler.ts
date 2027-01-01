// Lógica da função mapas, sem dependências da plataforma: recebe o pedido já lido e as dependências e devolve
// { status, body, headers }. Testada em __tests__/mapas-funcao.test.ts. Desenho em docs/MAPAS.md.
//
// Regras que o servidor faz cumprir:
// * escrever pede sessão (Neon Auth) só para a quota; a conta nunca se grava com os dados, só H(sal do dia, conta)
//   na tabela de quota, que se apaga ao fim de dois dias;
// * amostras: troço e chave com 8 hexadecimais, hora de 0 a 167, velocidade de 0 a 180 em passos de 5, até 500
//   por lote e 20 lotes por dia;
// * relatos: tipos fixos, posição arredondada a 4 casas, validade do tipo, 30 por dia; votos 100 por dia;
// * leitura pública só do que já está agregado (k >= 5) e dos relatos activos.
import { TIPOS_RELATO, type TipoRelato } from '../../../../packages/services/mapas/multidao';

export type Req = { method: string; path: string; query?: Record<string, string>; authorization?: string; body?: string };
export type Res = { status: number; body: unknown; headers: Record<string, string> };
export type AmostraIn = { troco: string; hora: number; kmh: number; chave: string };
export type RelatoOut = { id: string; tipo: TipoRelato; lat: number; lon: number; criado: number; expira: number; sim: number; nao: number };

export type Db = {
  quota: (chave: string, limite: number) => Promise<boolean>;
  gravarAmostras: (lote: AmostraIn[]) => Promise<number>;
  transito: (trocos: string[], hora: number) => Promise<{ troco: string; kmh: number; contribuicoes: number }[]>;
  criarRelato: (tipo: TipoRelato, lat: number, lon: number, validadeMin: number) => Promise<string>;
  votar: (id: string, sim: boolean, prolongarMin: number) => Promise<boolean>;
  relatos: (caixa: [number, number, number, number]) => Promise<RelatoOut[]>;
};
export type Deps = { db: Db; quem: (authorization: string | undefined) => Promise<string | null>; chaveQuota: (userId: string, tipo: string) => Promise<string> };

export const MAX_LOTE = 500;
export const LIMITES = { amostras: 20, relatos: 30, votos: 100 };
export const MAX_CORPO = 64 * 1024;
const HEX8 = /^[0-9a-f]{8}$/;
const BASE = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' };
const json = (status: number, body: unknown, extra: Record<string, string> = {}): Res => ({ status, body, headers: { ...BASE, ...extra } });
const erro = (status: number, code: string) => json(status, { error: code });

function lerCorpo(b: string | undefined): Record<string, unknown> | null {
  if (!b || b.length > MAX_CORPO) return null;
  try { const v = JSON.parse(b); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

export function amostraValida(a: unknown): a is AmostraIn {
  const x = a as AmostraIn;
  return !!x && typeof x === 'object' && HEX8.test(String(x.troco)) && HEX8.test(String(x.chave))
    && Number.isInteger(x.hora) && x.hora >= 0 && x.hora <= 167 && Number.isInteger(x.kmh) && x.kmh >= 0 && x.kmh <= 180 && x.kmh % 5 === 0;
}

export function lerCaixa(v: string | undefined): [number, number, number, number] | null {
  const n = String(v ?? '').split(',').map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return null;
  const [o, s, e, no] = n;
  if (o >= e || s >= no || e - o > 1 || no - s > 1 || s < -90 || no > 90 || o < -180 || e > 180) return null;
  return [o, s, e, no];
}

export async function handle(req: Req, deps: Deps): Promise<Res> {
  if (req.method === 'OPTIONS') return { status: 204, body: null, headers: BASE };
  const q = req.query ?? {};
  if (req.method === 'GET') {
    if (req.path === '/saude') return json(200, { ok: true });
    if (req.path === '/v1/transito') {
      const trocos = String(q.trocos ?? '').split(',').filter((t) => HEX8.test(t)).slice(0, 400);
      const hora = Number(q.hora);
      if (!trocos.length || !Number.isInteger(hora) || hora < 0 || hora > 167) return erro(400, 'bad_query');
      return json(200, { hora, trocos: await deps.db.transito(trocos, hora) }, { 'cache-control': 'public, max-age=300' });
    }
    if (req.path === '/v1/relatos') {
      const c = lerCaixa(q.caixa);
      if (!c) return erro(400, 'bad_box');
      return json(200, { relatos: await deps.db.relatos(c) }, { 'cache-control': 'public, max-age=60' });
    }
    return erro(404, 'not_found');
  }
  if (req.method !== 'POST') return erro(405, 'method_not_allowed');
  if (!['/v1/amostras', '/v1/relatos', '/v1/relatos/votar'].includes(req.path)) return erro(404, 'not_found');
  let userId: string | null = null;
  try { userId = await deps.quem(req.authorization); } catch { userId = null; }
  if (!userId) return erro(401, 'not_signed_in');
  const corpo = lerCorpo(req.body);
  if (!corpo) return erro(400, 'bad_body');

  if (req.path === '/v1/amostras') {
    const lote = Array.isArray(corpo.amostras) ? corpo.amostras : null;
    if (!lote || !lote.length || lote.length > MAX_LOTE) return erro(400, 'bad_batch');
    const validas = lote.filter(amostraValida);
    if (!validas.length) return erro(400, 'bad_batch');
    if (!(await deps.db.quota(await deps.chaveQuota(userId, 'amostras'), LIMITES.amostras))) return erro(429, 'rate_limited');
    return json(200, { gravadas: await deps.db.gravarAmostras(validas.map((a) => ({ troco: a.troco, hora: a.hora, kmh: a.kmh, chave: a.chave }))), recusadas: lote.length - validas.length });
  }
  if (req.path === '/v1/relatos') {
    const t = TIPOS_RELATO.find((x) => x.id === corpo.tipo);
    const lat = Number(corpo.lat), lon = Number(corpo.lon);
    if (!t || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return erro(400, 'bad_report');
    if (!(await deps.db.quota(await deps.chaveQuota(userId, 'relatos'), LIMITES.relatos))) return erro(429, 'rate_limited');
    const id = await deps.db.criarRelato(t.id, Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, t.validadeMin);
    return json(200, { id, expiraMin: t.validadeMin });
  }
  const id = typeof corpo.id === 'string' && /^[0-9a-f-]{36}$/.test(corpo.id) ? corpo.id : null;
  if (!id || typeof corpo.sim !== 'boolean') return erro(400, 'bad_vote');
  if (!(await deps.db.quota(await deps.chaveQuota(userId, 'votos'), LIMITES.votos))) return erro(429, 'rate_limited');
  const ok = await deps.db.votar(id, corpo.sim, 30);
  return ok ? json(200, { ok: true }) : erro(404, 'report_not_found');
}
