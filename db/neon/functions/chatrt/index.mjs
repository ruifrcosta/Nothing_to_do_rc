// chatrt: Neon Function do projecto FDAIE que autoriza a app NOTHING a ouvir as suas conversas
// pelo Neon Realtime. Desenho e autorização em db/neon/004_pg18_migracao.md; sinais em
// db/neon/004_realtime.sql.
//
// POST /seal com "Authorization: Bearer <JWT do Neon Auth>":
// 1. Verifica o JWT com o JWKS do Neon Auth do ramo (NEON_AUTH_JWKS_URL, injectado pela Neon).
// 2. Sela, com o segredo do Realtime (variável secreta REALTIME_SECRET da função), a consulta
//    "SELECT conversation_id, seq FROM chat_rt.feed WHERE user_id = $1", com $1 = sub do JWT.
//    O cliente não escolhe o utilizador, não lê o SQL e nunca recebe o segredo.
// 3. Devolve a consulta selada (válida cerca de 60 segundos). A app subscreve-a no Realtime com
//    @neon/realtime/client e renova-a antes de expirar chamando de novo este ponto.
// A tabela chat_rt.feed só tem identificadores e contadores; a app volta a ler as mensagens pelo
// Data API, onde a RLS decide o que cada pessoa vê.
//
// Dependência (empacotada com esbuild num único index.mjs): @neon/realtime. O JWT é verificado com
// a WebCrypto do Node 24 (EdDSA, ES256 ou RS256), sem bibliotecas extra.
import { createRealtime, rawSql } from '@neon/realtime/server';

const AUTH_BASE = (process.env.NEON_AUTH_BASE_URL || '').replace(/\/+$/, '');
const JWKS_URL = process.env.NEON_AUTH_JWKS_URL || '';
const SECRET = process.env.REALTIME_SECRET || '';
const DB = process.env.REALTIME_DB || 'neondb';
const FEED_SQL = 'SELECT conversation_id, seq FROM chat_rt.feed WHERE user_id = $1';

const issuers = AUTH_BASE ? [new URL(AUTH_BASE).origin, AUTH_BASE] : [];
let realtime = null;
function sealer() {
  if (!realtime && SECRET) {
    try { realtime = createRealtime({ secret: SECRET, db: DB }); } catch { console.error('[chatrt] invalid realtime secret'); }
  }
  return realtime;
}

// Verificação do JWT (assinatura, exp, nbf, iss) com as chaves públicas do Neon Auth.
const ALGS = {
  EdDSA: { kty: 'OKP', importAs: { name: 'Ed25519' }, verifyAs: { name: 'Ed25519' } },
  ES256: { kty: 'EC', importAs: { name: 'ECDSA', namedCurve: 'P-256' }, verifyAs: { name: 'ECDSA', hash: 'SHA-256' } },
  RS256: { kty: 'RSA', importAs: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verifyAs: { name: 'RSASSA-PKCS1-v1_5' } },
};
const b64u = (s) => Buffer.from(s, 'base64url');
let jwksCache = { at: 0, keys: new Map() };

async function jwkFor(kid) {
  const fresh = Date.now() - jwksCache.at < 10 * 60_000;
  if (fresh && jwksCache.keys.has(kid)) return jwksCache.keys.get(kid);
  if (fresh && Date.now() - jwksCache.at < 30_000) return undefined; // evita pedir as chaves em ciclo
  const res = await fetch(JWKS_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const body = await res.json();
  const keys = new Map();
  for (const k of Array.isArray(body?.keys) ? body.keys : []) keys.set(k.kid ?? '', k);
  jwksCache = { at: Date.now(), keys };
  return keys.get(kid);
}

async function verifyJwt(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = JSON.parse(b64u(parts[0]).toString('utf8'));
  const payload = JSON.parse(b64u(parts[1]).toString('utf8'));
  const alg = ALGS[header?.alg];
  if (!alg) return null;
  const jwk = await jwkFor(header.kid ?? '');
  if (!jwk || jwk.kty !== alg.kty) return null;
  const { kty, crv, x, y, n, e } = jwk;
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y, n, e }, alg.importAs, false, ['verify']);
  const ok = await crypto.subtle.verify(alg.verifyAs, key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) return null;
  const now = Date.now() / 1000;
  if (typeof payload.exp !== 'number' || payload.exp < now - 30) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > now + 30) return null;
  if (!issuers.includes(payload.iss)) return null;
  return payload;
}

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function userFrom(request) {
  const auth = request.headers.get('authorization') || '';
  if (!JWKS_URL || !auth.toLowerCase().startsWith('bearer ')) return null;
  try {
    const payload = await verifyJwt(auth.slice(7).trim());
    return typeof payload?.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

const handler = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return json(200, { ok: true, service: 'chatrt' });
    if (pathname !== '/seal') return json(404, { error: 'not_found' });
    if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    const rt = sealer();
    if (!rt || !JWKS_URL) return json(503, { error: 'not_configured' });

    const userId = await userFrom(request);
    if (!userId) return json(401, { error: 'unauthorized' });
    try {
      return json(200, await rt.seal({ query: rawSql(FEED_SQL, [userId]) }));
    } catch (e) {
      console.error('[chatrt] seal failed', e instanceof Error ? e.message : 'unknown');
      return json(500, { error: 'seal_failed' });
    }
  },
};

export default handler;
