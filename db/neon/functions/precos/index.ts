// precos: Neon Function do projecto FDAIE para os preços da comunidade, as listas dos comerciantes e os anúncios de
// imóveis dos Mapas (apps/mapas, Procurar para comprar). Desenho em docs/MAPAS.md; tabelas em db/neon/015_precos.sql.
// NÃO PUBLICADA: publicar só com a aprovação do Rui, depois de aplicar a migração 015.
//
// Pontos:
//   GET  /saude
//   GET  /v1/precos?produto=carne&caixa=oeste,sul,este,norte   -> { produto, lugares: [{ lugar, base, min, max, mediana, n, relatores, recente, antigo }] }
//   GET  /v1/listas?caixa=...                                   -> { listas: [documento publicado] }
//   GET  /v1/imoveis?caixa=...&negocio=&precoMax=&quartosMin=    -> { anuncios: [...] }
//   POST /v1/precos            { produto, preco, quantidade, unidade, lugar, lat, lon, dia }
//   POST /v1/precos/denunciar  { id, motivo, tipo? }
//   POST /v1/listas            { lista }   (fica em revisão)
//   POST /v1/imoveis           { anuncio } (fica em revisão)
//   POST /v1/imoveis/denunciar { id, motivo }
// Os POST pedem "Authorization: Bearer <JWT do Neon Auth>".
//
// Variáveis: DATABASE_URL, NEON_AUTH_JWKS_URL, NEON_AUTH_BASE_URL (a Neon injecta) e PRECOS_SAL (segredo aleatório,
// definido na consola; nunca no código). O autor anónimo é H(PRECOS_SAL, conta); a quota é H(PRECOS_SAL, dia, tipo, conta).
//
// Empacotar: npx esbuild db/neon/functions/precos/index.ts --bundle --platform=neutral --format=esm --target=es2022 --outfile=dist/precos/index.mjs
import { handle, type AnuncioOut, type Db, type PrecoLugar } from './handler';
import type { Base } from '../../../../packages/services/mapas/precos';
import type { TipoImovel, TipoNegocio } from '../../../../packages/services/mapas/imoveis';

declare const process: { env: Record<string, string | undefined> };

const DB_URL = process.env.DATABASE_URL || '';
const JWKS_URL = process.env.NEON_AUTH_JWKS_URL || '';
const AUTH_BASE = (process.env.NEON_AUTH_BASE_URL || '').replace(/\/+$/, '');
const SAL = process.env.PRECOS_SAL || '';
const SQL_ENDPOINT = (() => {
  try { return `https://${new URL(DB_URL).hostname.replace(/^[^.]+\./, 'api.')}/sql`; } catch { return ''; }
})();

async function sql(query: string, params: unknown[]): Promise<unknown[][]> {
  const res = await fetch(SQL_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Neon-Connection-String': DB_URL, 'Neon-Array-Mode': 'true', 'Neon-Batch-Isolation-Level': 'ReadCommitted' },
    body: JSON.stringify({ queries: [{ query: 'set local role precos_rw', params: [] }, { query, params }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`sql ${res.status}`);
  const body = (await res.json()) as { results?: { rows?: unknown[][] }[] };
  return body.results?.[1]?.rows ?? [];
}
const um = async (q: string, p: unknown[]) => (await sql(q, p))[0]?.[0];

const db: Db = {
  quota: async (chave, limite) => (await um('select precos.quota_usar($1, $2)', [chave, limite])) === true,
  gravarRelato: async (r, autor) => String(await um('select precos.relato_gravar($1, $2, $3, $4, $5, $6, $7, $8::date, $9)', [r.produto, r.preco, r.quantidade, r.unidade, r.lugar, r.lat, r.lon, r.dia, autor])),
  lugares: async (produto, c) => (await sql('select * from precos.lugares_ler($1, $2, $3, $4, $5)', [produto, ...c])).map((x): PrecoLugar => ({
    lugar: String(x[0]), base: String(x[1]) as Base, min: Number(x[2]), max: Number(x[3]), mediana: Number(x[4]), n: Number(x[5]), relatores: Number(x[6]), recente: String(x[7]), antigo: x[8] === true,
  })),
  denunciar: async (tipo, id, autor, motivo) => (await um('select precos.denunciar($1, $2::uuid, $3, $4)', [tipo, id, autor, motivo])) === true,
  gravarLista: async (l, autor) => String(await um('select precos.lista_gravar($1, $2, $3, $4, $5, $6::jsonb, $7::date, $8::date)', [autor, l.comerciante.nome, l.comerciante.osm ?? null, l.comerciante.lat, l.comerciante.lon, JSON.stringify(l), l.actualizado, l.validade])),
  listas: async (c) => (await sql('select documento from precos.listas_ler($1, $2, $3, $4)', c)).map((x) => (typeof x[0] === 'string' ? JSON.parse(x[0]) : x[0])),
  gravarAnuncio: async (a, autor) => String(await um('select precos.anuncio_gravar($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::date)', [
    autor, a.negocio, a.imovel, a.titulo.trim(), a.preco, a.porMes, a.quartos ?? null, a.casasBanho ?? null, a.areaM2 ?? null, a.bairro.trim(), a.municipio.trim(), a.lat, a.lon, a.pontoExacto, a.descricao ?? '',
    new Date(a.consentimento!.data).toISOString().slice(0, 10),
  ])),
  anuncios: async (c, f) => (await sql('select * from precos.anuncios_ler($1, $2, $3, $4, $5, $6, $7)', [...c, f.negocio, f.precoMax, f.quartosMin])).map((x): AnuncioOut => ({
    id: String(x[0]), negocio: String(x[1]) as TipoNegocio, imovel: String(x[2]) as TipoImovel, titulo: String(x[3]), preco: Number(x[4]), porMes: x[5] === true,
    quartos: x[6] == null ? undefined : Number(x[6]), casasBanho: x[7] == null ? undefined : Number(x[7]), areaM2: x[8] == null ? undefined : Number(x[8]),
    bairro: String(x[9]), municipio: String(x[10]), lat: Number(x[11]), lon: Number(x[12]), descricao: String(x[13] ?? ''), criado: String(x[14]), expira: String(x[15]),
  })),
};

// Verificação do JWT como em functions/mapas e functions/academia (assinatura, exp, nbf, iss).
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

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
const autor = (userId: string) => sha(`${SAL}|autor|${userId}`);
const chaveQuota = (userId: string, tipo: string) => sha(`${SAL}|${new Date().toISOString().slice(0, 10)}|${tipo}|${userId}`);

async function responder(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!SQL_ENDPOINT || !SAL) return new Response(JSON.stringify({ error: 'not_configured' }), { status: 503, headers: { 'content-type': 'application/json' } });
  const body = request.method === 'POST' ? await request.text() : undefined;
  try {
    const r = await handle({ method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), authorization: request.headers.get('authorization') ?? undefined, body }, { db, quem, autor, chaveQuota });
    return new Response(r.body === null ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  } catch (e) {
    console.error('[precos]', e instanceof Error ? e.message : 'erro');
    return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
}

export default { fetch: responder };
