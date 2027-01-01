// mapas: Neon Function do projecto FDAIE para o trânsito da multidão e os relatos dos Mapas (apps/mapas).
// Desenho em docs/MAPAS.md; tabelas e funções em db/neon/014_mapas.sql.
// NÃO PUBLICADA: publicar só com a aprovação do Rui, depois de aplicar a migração 014.
//
// Pontos:
//   GET  /saude
//   GET  /v1/transito?trocos=a1b2c3d4,...&hora=0..167   -> { hora, trocos: [{ troco, kmh, contribuicoes }] }
//   GET  /v1/relatos?caixa=oeste,sul,este,norte          -> { relatos: [...] }
//   POST /v1/amostras       { amostras: [{ troco, hora, kmh, chave }] }
//   POST /v1/relatos        { tipo, lat, lon }
//   POST /v1/relatos/votar  { id, sim }
// Os POST pedem "Authorization: Bearer <JWT do Neon Auth>", só para a quota diária.
//
// Variáveis: DATABASE_URL, NEON_AUTH_JWKS_URL, NEON_AUTH_BASE_URL (a Neon injecta) e MAPAS_SAL (segredo aleatório,
// definido na consola; nunca no código). O sal entra com o dia em H(sal, dia, tipo, conta).
//
// Empacotar: npx esbuild db/neon/functions/mapas/index.ts --bundle --platform=neutral --format=esm --target=es2022 --outfile=dist/mapas/index.mjs
import { handle, type Db, type RelatoOut } from './handler';
import type { TipoRelato } from '../../../../packages/services/mapas/multidao';

declare const process: { env: Record<string, string | undefined> };

const DB_URL = process.env.DATABASE_URL || '';
const JWKS_URL = process.env.NEON_AUTH_JWKS_URL || '';
const AUTH_BASE = (process.env.NEON_AUTH_BASE_URL || '').replace(/\/+$/, '');
const SAL = process.env.MAPAS_SAL || '';
const SQL_ENDPOINT = (() => {
  try { return `https://${new URL(DB_URL).hostname.replace(/^[^.]+\./, 'api.')}/sql`; } catch { return ''; }
})();

async function sql(query: string, params: unknown[]): Promise<unknown[][]> {
  const res = await fetch(SQL_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Neon-Connection-String': DB_URL, 'Neon-Array-Mode': 'true', 'Neon-Batch-Isolation-Level': 'ReadCommitted' },
    body: JSON.stringify({ queries: [{ query: 'set local role mapas_rw', params: [] }, { query, params }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`sql ${res.status}`);
  const body = (await res.json()) as { results?: { rows?: unknown[][] }[] };
  return body.results?.[1]?.rows ?? [];
}

const db: Db = {
  quota: async (chave, limite) => (await sql('select mapas.quota_usar($1, $2)', [chave, limite]))[0]?.[0] === true,
  gravarAmostras: async (lote) => Number((await sql('select mapas.amostras_gravar($1::jsonb)', [JSON.stringify(lote)]))[0]?.[0] ?? 0),
  transito: async (trocos, hora) => (await sql('select troco, kmh, contribuicoes from mapas.transito_ler($1::text[], $2)', [trocos, hora]))
    .map((r) => ({ troco: String(r[0]), kmh: Number(r[1]), contribuicoes: Number(r[2]) })),
  criarRelato: async (tipo, lat, lon, validade) => String((await sql('select mapas.relato_criar($1, $2, $3, $4)', [tipo, lat, lon, validade]))[0]?.[0]),
  votar: async (id, sim, prolongar) => (await sql('select mapas.relato_votar($1::uuid, $2, $3)', [id, sim, prolongar]))[0]?.[0] === true,
  relatos: async (c) => (await sql('select * from mapas.relatos_ler($1, $2, $3, $4)', c)).map((r): RelatoOut => ({
    id: String(r[0]), tipo: String(r[1]) as TipoRelato, lat: Number(r[2]), lon: Number(r[3]), criado: Date.parse(String(r[4])), expira: Date.parse(String(r[5])), sim: Number(r[6]), nao: Number(r[7]),
  })),
};

// Verificação do JWT como em functions/academia (assinatura, exp, nbf, iss).
type Jwk = { kid?: string; kty: string; crv?: string; x?: string; y?: string; n?: string; e?: string };
const ALGS: Record<string, { importAs: any; verifyAs: any }> = {
  EdDSA: { importAs: { name: 'Ed25519' }, verifyAs: { name: 'Ed25519' } },
  ES256: { importAs: { name: 'ECDSA', namedCurve: 'P-256' }, verifyAs: { name: 'ECDSA', hash: 'SHA-256' } },
  RS256: { importAs: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verifyAs: { name: 'RSASSA-PKCS1-v1_5' } },
};
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
let chaves: { at: number; keys: Map<string, Jwk> } = { at: 0, keys: new Map() };
async function chave(kid: string): Promise<Jwk | undefined> {
  if (Date.now() - chaves.at < 10 * 60_000 && chaves.keys.has(kid)) return chaves.keys.get(kid);
  const res = await fetch(JWKS_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const body = (await res.json()) as { keys?: Jwk[] };
  chaves = { at: Date.now(), keys: new Map((body.keys ?? []).filter((k) => k.kid).map((k) => [k.kid!, k])) };
  return chaves.keys.get(kid);
}
async function quem(auth: string | undefined): Promise<string | null> {
  if (!JWKS_URL || !auth || !auth.toLowerCase().startsWith('bearer ')) return null;
  const parts = auth.slice(7).trim().split('.');
  if (parts.length !== 3) return null;
  const head = JSON.parse(new TextDecoder().decode(b64u(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64u(parts[1])));
  const alg = ALGS[head.alg];
  const jwk = alg && head.kid ? await chave(head.kid) : undefined;
  if (!alg || !jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, n: jwk.n, e: jwk.e } as JsonWebKey, alg.importAs, false, ['verify']);
  const ok = await crypto.subtle.verify(alg.verifyAs, key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  const agora = Date.now() / 1000;
  if (!ok || typeof payload.sub !== 'string') return null;
  if (typeof payload.exp === 'number' && payload.exp < agora - 30) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > agora + 30) return null;
  if (AUTH_BASE && payload.iss && ![new URL(AUTH_BASE).origin, AUTH_BASE].includes(payload.iss)) return null;
  return payload.sub;
}

async function chaveQuota(userId: string, tipo: string): Promise<string> {
  const dia = new Date().toISOString().slice(0, 10);
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${SAL}|${dia}|${tipo}|${userId}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function responder(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!SQL_ENDPOINT || !SAL) return new Response(JSON.stringify({ error: 'not_configured' }), { status: 503, headers: { 'content-type': 'application/json' } });
  const body = request.method === 'POST' ? await request.text() : undefined;
  try {
    const r = await handle({ method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), authorization: request.headers.get('authorization') ?? undefined, body }, { db, quem, chaveQuota });
    return new Response(r.body === null ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  } catch (e) {
    console.error('[mapas]', e instanceof Error ? e.message : 'erro');
    return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
}

export default { fetch: responder };
