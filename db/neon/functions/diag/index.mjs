// diag: Neon Function do projecto FDAIE que recebe os relatórios de erros e desempenho da app NOTHING.
// Esquema, permissões e limites em db/neon/005_diagnostico.sql.
//
// POST /v1/events com {"events": [...]} (no máximo 50 por pedido, corpo até 200 KB).
// - A app só envia depois de a pessoa aceitar ("Enviar relatórios de erros?").
// - Sem segredos: a função usa o DATABASE_URL que a Neon injecta e, dentro da transacção, passa ao
//   papel diag_writer (só INSERT nas colunas permitidas; sem SELECT, UPDATE nem DELETE).
// - A base descarta em silêncio o que passar de 60 eventos por instalação em 10 minutos e 3000 por
//   hora no total. Aqui há também um limite por endereço em memória (o endereço nunca é guardado).
// - Os campos são cortados de novo aqui, por isso uma app adulterada não grava mais do que o esquema permite.
//
// Sem dependências: fala com a base pelo ponto SQL por HTTP da Neon (o mesmo protocolo do
// @neondatabase/serverless 1.2.2: POST https://api.<região>/sql, cabeçalho Neon-Connection-String,
// corpo {queries: [...]} corre numa única transacção). Publica-se este ficheiro tal como está.

const KINDS = new Set(['js_error', 'js_fatal', 'native_crash', 'anr', 'perf', 'screen_slow', 'startup', 'api_error']);
const MAX_BODY = 200_000;
const MAX_EVENTS = 50;

const DB_URL = process.env.DATABASE_URL || '';
const SQL_ENDPOINT = (() => {
  try { return `https://${new URL(DB_URL).hostname.replace(/^[^.]+\./, 'api.')}/sql`; } catch { return ''; }
})();

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// Limite por endereço, só em memória: 30 pedidos por minuto.
const hits = new Map();
function throttled(ip) {
  if (!ip) return false;
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.at > 60_000) { hits.set(ip, { at: now, n: 1 }); return false; }
  h.n += 1;
  if (hits.size > 5000) hits.clear();
  return h.n > 30;
}

const str = (v, max) => (typeof v === 'string' && v.length ? v.slice(0, max) : null);
// Sem parâmetros de pesquisa em endereços que venham no texto.
const noQuery = (s) => (s ? s.replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, '$1') : s);

function clean(e) {
  if (!e || typeof e !== 'object') return null;
  const install = str(e.install_id, 64);
  if (!install || install.length < 8 || !/^[A-Za-z0-9-]+$/.test(install)) return null;
  if (!KINDS.has(e.kind)) return null;
  let data = null;
  if (e.data && typeof e.data === 'object' && !Array.isArray(e.data)) {
    const text = JSON.stringify(e.data);
    data = text.length <= 12_000 ? JSON.parse(text) : { truncated: true };
  }
  return {
    install_id: install,
    app_version: str(e.app_version, 40),
    build: str(e.build, 40),
    device: str(e.device, 120),
    android: str(e.android, 40),
    kind: e.kind,
    module: str(e.module, 60),
    message: noQuery(str(e.message, 2000)),
    stack: noQuery(str(e.stack, 8000)),
    data,
  };
}

const INSERT = `insert into diag.events (install_id, app_version, build, device, android, kind, module, message, stack, data)
  select install_id, app_version, build, device, android, kind, module, message, stack, data
  from jsonb_to_recordset($1::jsonb) as x(install_id text, app_version text, build text, device text, android text,
    kind text, module text, message text, stack text, data jsonb)`;

async function insert(rows) {
  // As três consultas correm na mesma transacção: o papel diag_writer só vale dentro dela.
  const queries = [
    { query: 'set local role diag_writer', params: [] },
    { query: INSERT, params: [JSON.stringify(rows)] },
  ];
  if (Math.random() < 0.02) queries.push({ query: 'select diag.prune()', params: [] });
  const res = await fetch(SQL_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Neon-Connection-String': DB_URL,
      'Neon-Raw-Text-Output': 'true',
      'Neon-Array-Mode': 'true',
      'Neon-Batch-Isolation-Level': 'ReadCommitted',
    },
    body: JSON.stringify({ queries }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    let code = String(res.status);
    try { const b = await res.json(); if (b && b.code) code = `${res.status} ${b.code}`; } catch {}
    throw Object.assign(new Error('sql failed'), { code });
  }
}

const handler = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return json(200, { ok: true, service: 'diag' });
    if (pathname !== '/v1/events') return json(404, { error: 'not_found' });
    if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    if (request.headers.get('x-nothing-diag') !== '1') return json(400, { error: 'bad_request' });
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    if (throttled(ip)) return json(429, { error: 'rate_limited' });
    if (!SQL_ENDPOINT) return json(503, { error: 'not_configured' });

    const length = Number(request.headers.get('content-length') || 0);
    if (length > MAX_BODY) return json(413, { error: 'too_large' });
    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) return json(413, { error: 'too_large' });
      body = JSON.parse(text);
    } catch {
      return json(400, { error: 'bad_json' });
    }
    const list = Array.isArray(body?.events) ? body.events.slice(0, MAX_EVENTS) : [];
    const rows = list.map(clean).filter(Boolean);
    if (!rows.length) return json(202, { accepted: 0 });
    try {
      await insert(rows);
      return json(202, { accepted: rows.length });
    } catch (e) {
      console.error('[diag] insert failed', e && e.code ? e.code : 'unknown');
      return json(500, { error: 'insert_failed' });
    }
  },
};

export default handler;
