// catalogo: Neon Function do projecto FDAIE que junta as APIs abertas de música (Audius, Jamendo, Internet Archive,
// ccMixter, LibriVox) num só esquema (faixas, álbuns, artistas, licença, transferência permitida) para a app NOTHING Música.
// Desenho, fontes, licenças e notas de publicação em docs/MUSICA.md; tabelas em db/neon/011_catalogo.sql.
// NÃO PUBLICADA: publicar só com a aprovação do Rui.
//
// Pontos (todos GET, respostas JSON):
//   /saude
//   /v1/search?q=&cursor=            pesquisa em todas as fontes; a 1.ª página traz artistas, álbuns e listas
//   /v1/browse?genre=|mood=&cursor=  navegação sem fim por género ou estado de espírito
//   /v1/charts?genre=&time=&cursor=  tops (Audius em alta, Jamendo da semana, ccMixter)
//   /v1/albums?collection=&genre=&term=&cursor=   álbuns livres do Internet Archive
//   /v1/books?title=&author=&cursor= audiolivros da LibriVox
//   /v1/artist?id=&cursor=  /v1/album?id=  /v1/track?id=  /v1/radio?id=&artist=&title=&artistId=&genre=&cursor=
//
// A função não guarda ficheiros de áudio nem os serve: devolve metadados e os endereços das próprias fontes.
// Cache das respostas em Postgres com prazo (catalogo.cache_get e cache_put) e limite de 120 pedidos por minuto
// por resumo SHA-256 do endereço (catalogo.hit); o endereço nunca é guardado.
//
// Variáveis: DATABASE_URL (a Neon injecta), JAMENDO_CLIENT_ID (opcional, chave pública da app no Jamendo),
// CONTACT_URL (opcional, para o User-Agent). Sem segredos no código.
//
// Empacotar num único ficheiro (importa o agregador partilhado de packages/services/musica):
//   npx esbuild db/neon/functions/catalogo/index.ts --bundle --platform=neutral --format=esm --target=es2022 --outfile=dist/catalogo/index.mjs
import { makeCatalogo } from '../../../../packages/services/musica/agregador';
import { AUDIUS_SEEDS, HostPool } from '../../../../packages/services/musica/hosts';
import type { Fetcher } from '../../../../packages/services/musica/fontes';
import { handle, type Cache, type Limiter } from './handler';

declare const process: { env: Record<string, string | undefined> };

const DB_URL = process.env.DATABASE_URL || '';
const SQL_ENDPOINT = (() => {
  try { return `https://${new URL(DB_URL).hostname.replace(/^[^.]+\./, 'api.')}/sql`; } catch { return ''; }
})();
const AGENT = `NOTHING-catalogo/1.0 (+${process.env.CONTACT_URL || 'https://github.com/ruifrcosta/Nothing_to_do_rc'})`;
const PER_MINUTE = 120;

/** Consultas numa só transacção pelo ponto SQL por HTTP da Neon, com o papel catalogo_rw. */
async function sql(query: string, params: unknown[]): Promise<unknown[][]> {
  const res = await fetch(SQL_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Neon-Connection-String': DB_URL, 'Neon-Array-Mode': 'true', 'Neon-Batch-Isolation-Level': 'ReadCommitted' },
    body: JSON.stringify({ queries: [{ query: 'set local role catalogo_rw', params: [] }, { query, params }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`sql ${res.status}`);
  const body = (await res.json()) as { results?: { rows?: unknown[][] }[] };
  return body.results?.[1]?.rows ?? [];
}

const cache: Cache | null = SQL_ENDPOINT ? {
  get: async (key) => {
    const rows = await sql('select catalogo.cache_get($1)', [key]);
    const v = rows[0]?.[0];
    return v == null ? null : typeof v === 'string' ? JSON.parse(v) : v;
  },
  put: async (key, body, ttl) => {
    const text = JSON.stringify(body);
    if (text.length > 900_000) return; // respostas grandes demais não se guardam
    await sql('select catalogo.cache_put($1, $2::jsonb, $3)', [key, text, ttl]);
    if (Math.random() < 0.01) await sql('select catalogo.prune()', []);
  },
} : null;

const limiter: Limiter | null = SQL_ENDPOINT ? async (bucket) => {
  const rows = await sql('select catalogo.hit($1, $2, 60)', [bucket, PER_MINUTE]);
  return rows[0]?.[0] !== false && rows[0]?.[0] !== 'f';
} : null;

async function hash(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`catalogo:${s}`));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

async function upstream(url: string, timeoutMs = 15000): Promise<Response> {
  const res = await fetch(url, { headers: { 'User-Agent': AGENT, Accept: 'application/json, application/xml, text/xml, */*' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`A fonte respondeu com erro ${res.status}.`);
  return res;
}

const fetcher: Fetcher = {
  json: async (url, o) => (await upstream(url, o?.timeoutMs)).json(),
  text: async (url, o) => (await upstream(url, o?.timeoutMs)).text(),
};

const catalogo = makeCatalogo({ fetcher, jamendoClientId: process.env.JAMENDO_CLIENT_ID || '', audius: new HostPool(AUDIUS_SEEDS) });

const handler = {
  async fetch(request: Request): Promise<Response> {
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    const r = await handle({ method: request.method, url: request.url, ip }, { catalogo, cache, limiter, hash });
    return new Response(r.status === 204 ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  },
};

export default handler;
