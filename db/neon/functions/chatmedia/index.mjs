// chatmedia: Neon Function do projecto FDAIE que dá à app NOTHING endereços assinados para subir e descarregar
// anexos JÁ CIFRADOS no telefone (fotografias, vídeos, notas de voz, ficheiros, estados).
// Desenho em docs/CONVERSAS.md; tabelas e regras em db/neon/009_conversas_media_estados.sql.
// NÃO PUBLICADA: publicar só com a aprovação do Rui.
//
// A função nunca vê conteúdo: recebe só a chave do objecto e o tamanho cifrado. Não guarda credenciais da base:
// cada autorização é pedida ao Data API com o JWT da própria pessoa (Neon Auth), e a RLS e as funções da
// migração 009 decidem (membro da conversa, público do estado, limites por hora).
//
// Pontos:
//   GET  /saude                                  -> 200 (a app usa para saber se os anexos estão disponíveis)
//   POST /enviar    { conversation_id|null, size } -> { key, url, method: 'PUT', headers, expiresIn: 300 }
//   POST /confirmar { key }                      -> confere o tamanho real (HEAD) e marca o objecto como pronto
//   POST /ler       { conversation_id|null, key } -> { url, expiresIn: 3600 }
//
// Variáveis: DATA_API_URL (Data API do ramo, por exemplo .../neondb/rest/v1), MEDIA_BUCKET (por omissão
// "conversas"), e as AWS_* que a Neon injecta quando o balde está declarado em neon.ts:
//   buckets: { conversas: { access: 'private' } }
// Dependências (empacotadas com esbuild num único index.mjs): @aws-sdk/client-s3 e @aws-sdk/s3-request-presigner.
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const DATA_API = (process.env.DATA_API_URL || '').replace(/\/+$/, '');
const BUCKET = process.env.MEDIA_BUCKET || 'conversas';
const MAX = 110 * 1024 * 1024;
const s3 = new S3Client({ forcePathStyle: true }); // a Neon exige endereços por caminho

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^(c\/[0-9a-f-]{36}|s\/[A-Za-z0-9_-]{1,64})\/[0-9a-f]{36}$/;

/** Chama uma função SQL com o JWT de quem pede. Devolve { status, body }. */
async function rpc(token, name, args) {
  const res = await fetch(`${DATA_API}/rpc/${name}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(args),
  });
  let body = null;
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
}

function tokenOf(request) {
  const auth = request.headers.get('authorization') || '';
  return auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
}

async function readJson(request) {
  try { const v = await request.json(); return v && typeof v === 'object' ? v : null; } catch { return null; }
}

function denied(r) {
  if (r.status === 401) return json(401, { error: 'unauthorized' });
  const msg = String(r.body?.message ?? '');
  if (msg === 'rate_limited') return json(429, { error: 'rate_limited' });
  if (msg === 'too_large') return json(413, { error: 'too_large' });
  if (r.status === 403 || msg === 'not_member' || r.body?.code === '42501') return json(403, { error: 'forbidden' });
  return json(502, { error: 'authorization_failed' });
}

const handler = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && (pathname === '/saude' || pathname === '/')) return json(DATA_API ? 200 : 503, { ok: !!DATA_API, service: 'chatmedia' });
    if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    if (!DATA_API) return json(503, { error: 'not_configured' });
    const token = tokenOf(request);
    if (!token) return json(401, { error: 'unauthorized' });
    const body = await readJson(request);
    if (!body) return json(400, { error: 'bad_request' });
    const conv = body.conversation_id ?? null;
    if (conv !== null && (typeof conv !== 'string' || !UUID.test(conv))) return json(400, { error: 'bad_conversation' });

    try {
      if (pathname === '/enviar') {
        const size = Number(body.size);
        if (!Number.isInteger(size) || size <= 0 || size > MAX) return json(413, { error: 'too_large' });
        const r = await rpc(token, 'media_authorize_upload', { p_conversation: conv, p_size: size });
        if (r.status !== 200 || typeof r.body !== 'string' || !KEY.test(r.body)) return denied(r);
        const key = r.body;
        const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: 'application/octet-stream' }), { expiresIn: 300 });
        return json(201, { key, url, method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, expiresIn: 300 });
      }

      if (pathname === '/confirmar') {
        const key = String(body.key ?? '');
        if (!KEY.test(key)) return json(400, { error: 'bad_key' });
        let size = 0;
        try { size = Number((await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))).ContentLength ?? 0); } catch { return json(404, { error: 'not_found' }); }
        const r = await rpc(token, 'media_confirm', { p_key: key, p_size: size });
        if (r.status !== 200 || r.body !== true) {
          // Tamanho diferente do pedido ou objecto de outra pessoa: o objecto não fica disponível.
          if (r.status === 200) await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key })).catch(() => {});
          return r.status === 200 ? json(409, { error: 'size_mismatch' }) : denied(r);
        }
        return json(200, { ok: true, size });
      }

      if (pathname === '/ler') {
        const key = String(body.key ?? '');
        if (!KEY.test(key)) return json(400, { error: 'bad_key' });
        const r = await rpc(token, 'media_authorize_read', { p_key: key });
        if (r.status !== 200 || r.body !== true) return r.status === 200 ? json(403, { error: 'forbidden' }) : denied(r);
        const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key }), { expiresIn: 3600 });
        return json(200, { url, expiresIn: 3600 });
      }
    } catch (e) {
      console.error('[chatmedia] failed', e instanceof Error ? e.name : 'unknown');
      return json(500, { error: 'failed' });
    }
    return json(404, { error: 'not_found' });
  },
};

export default handler;
