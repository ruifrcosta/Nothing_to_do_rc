// academia: Neon Function do projecto FDAIE que valida as rondas da Academia FDAIE (apps/academia) para os
// rankings. Desenho em docs/ACADEMIA.md; tabelas e funções em db/neon/013_academia.sql.
// NÃO PUBLICADA: publicar só com a aprovação do Rui, depois de aplicar a migração 013.
//
// Pontos:
//   GET  /saude
//   POST /v1/ronda      { jogo, nivel, versao }          -> { id, semente, nivel, versao, expira }
//   POST /v1/resultado  { ronda, respostas }             -> { pontos, nota, certas, total, classificacao }
// Todos os POST pedem "Authorization: Bearer <JWT do Neon Auth>", verificado com o JWKS do ramo
// (NEON_AUTH_JWKS_URL, injectado pela Neon), como na função chatrt.
//
// Variáveis: DATABASE_URL (a Neon injecta), NEON_AUTH_JWKS_URL e NEON_AUTH_BASE_URL (a Neon injecta com o Neon Auth).
// Sem segredos no código. A função passa ao papel academia_rw em cada transacção; esse papel só executa as funções
// academia.ronda_emitir, academia.ronda_ler, academia.classificacao_ler e academia.resultado_gravar.
//
// Empacotar num único ficheiro (inclui os pacotes de conteúdo e a lógica da app):
//   npx esbuild db/neon/functions/academia/index.ts --bundle --platform=neutral --format=esm --target=es2022 --outfile=dist/academia/index.mjs
import { handle, type Db, type RondaGuardada } from './handler';
import type { JogoRanking } from '../../../../apps/academia/logica/ronda';

declare const process: { env: Record<string, string | undefined> };

const DB_URL = process.env.DATABASE_URL || '';
const JWKS_URL = process.env.NEON_AUTH_JWKS_URL || '';
const AUTH_BASE = (process.env.NEON_AUTH_BASE_URL || '').replace(/\/+$/, '');
const SQL_ENDPOINT = (() => {
  try { return `https://${new URL(DB_URL).hostname.replace(/^[^.]+\./, 'api.')}/sql`; } catch { return ''; }
})();

async function sql(query: string, params: unknown[]): Promise<unknown[][]> {
  const res = await fetch(SQL_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Neon-Connection-String': DB_URL, 'Neon-Array-Mode': 'true', 'Neon-Batch-Isolation-Level': 'ReadCommitted' },
    body: JSON.stringify({ queries: [{ query: 'set local role academia_rw', params: [] }, { query, params }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`sql ${res.status}`);
  const body = (await res.json()) as { results?: { rows?: unknown[][] }[] };
  return body.results?.[1]?.rows ?? [];
}

const lerRonda = (row: unknown[] | undefined): RondaGuardada | null => {
  if (!row) return null;
  const [id, userId, jogo, nivel, semente, versao, emitida, usada] = row;
  return { id: String(id), userId: String(userId), jogo: String(jogo) as JogoRanking, nivel: Number(nivel), semente: String(semente), versao: String(versao), emitida: Date.parse(String(emitida)), usada: usada === true };
};

const db: Db = {
  emitir: async (u, jogo, nivel, semente, versao) => {
    const rows = await sql('select * from academia.ronda_emitir($1, $2, $3, $4, $5)', [u, jogo, nivel, semente, versao]);
    const r = rows[0];
    if (!r || r[0] === null) return 'limite';
    if (r[0] === 'sem-perfil') return 'sem-perfil';
    return lerRonda(r)!;
  },
  ler: async (u, id) => lerRonda((await sql('select * from academia.ronda_ler($1, $2::uuid)', [u, id]))[0]),
  classificacao: async (u, jogo) => {
    const r = (await sql('select r, rd, vol from academia.classificacao_ler($1, $2)', [u, jogo]))[0];
    return r && r[0] !== null ? { r: Number(r[0]), rd: Number(r[1]), vol: Number(r[2]) } : null;
  },
  gravar: async (u, g, res, c) => {
    const rows = await sql('select academia.resultado_gravar($1, $2::uuid, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)',
      [u, g.id, res.pontos, res.nota, res.certas, res.total, JSON.stringify(res.porCompetencia), c.r, c.rd, c.vol]);
    return rows[0]?.[0] === true;
  },
};

// Verificação do JWT (assinatura, exp, nbf, iss) com as chaves públicas do Neon Auth, como em functions/chatrt.
type Jwk = { kid?: string; kty: string; crv?: string; x?: string; y?: string; n?: string; e?: string; alg?: string };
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

function semente(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

async function responder(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const body = request.method === 'POST' ? await request.text() : undefined;
  if (!SQL_ENDPOINT) return new Response(JSON.stringify({ error: 'not_configured' }), { status: 503, headers: { 'content-type': 'application/json' } });
  try {
    const r = await handle({ method: request.method, path: url.pathname, authorization: request.headers.get('authorization') ?? undefined, body }, { db, quem, semente });
    return new Response(r.body === null ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  } catch (e) {
    console.error('[academia]', e instanceof Error ? e.message : 'erro');
    return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
}

const handler = { fetch: responder };

export default handler;
