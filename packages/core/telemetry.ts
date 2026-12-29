import { AppState, Platform } from 'react-native';
import { Ponto } from '@nothing/native';
import { defineMigrations, safeAll, safeRun } from './db';
import { getErrorLog, onErrorRecorded, type ErrorEntry } from './errors';
import { onHttpFailure } from './http';
import { load, save } from './storage';
import { onScreenOpened, setPerfSink, startPerf } from './perf';

/*
 * Relatórios de erros e desempenho do NOTHING.
 *
 * Tudo fica primeiro numa fila no telefone (SQLite, área 'telemetry', no máximo 500 eventos). Só sai
 * do telefone se a pessoa tocar em "Enviar" na pergunta "Enviar relatórios de erros?" (ou ligar em
 * Definições > Sobre > Registo de erros). Envia em lotes para a função "diag" do Neon de 2 em 2 minutos
 * e ao abrir a app; sem ligação, fica na fila.
 *
 * O que vai: identificador aleatório desta instalação (não ligado a contas), versão da app, marca e
 * modelo do telefone, versão do Android, tipo do evento, app do NOTHING, mensagem e pilha do erro
 * (sem parâmetros de endereços, emails ou números longos), e números de desempenho.
 * O que nunca vai: contas, emails, mensagens, notas, localização, endereços completos.
 */

export const DIAG_URL = (process.env.EXPO_PUBLIC_NEON_DIAG_URL || 'https://br-sweet-resonance-bh9jjgaa-diag.compute.c-10.eu-central-1.aws.neon.tech').replace(/\/+$/, '');

export type DiagKind = 'js_error' | 'js_fatal' | 'native_crash' | 'anr' | 'perf' | 'screen_slow' | 'startup' | 'api_error';
export const KINDS: readonly DiagKind[] = ['js_error', 'js_fatal', 'native_crash', 'anr', 'perf', 'screen_slow', 'startup', 'api_error'];

/** Evento tal como a app o produz. */
export type DiagInput = { kind: DiagKind | string; module?: string | null; message?: string | null; stack?: string | null; data?: Record<string, unknown> | null; at?: number };
/** Evento limpo, guardado na fila. */
export type DiagEvent = { kind: DiagKind; module: string | null; message: string | null; stack: string | null; data: Record<string, unknown> | null; at: number };
/** Contexto da instalação, junto no envio. */
export type DiagContext = { install_id: string; app_version: string | null; build: string | null; device: string | null; android: string | null };
export type WireEvent = DiagContext & Omit<DiagEvent, 'at'>;

export const LIMITS = { module: 60, message: 2000, stack: 8000, dataBytes: 12000, dataKeys: 24, dataString: 160, queue: 500, batch: 50, batchBytes: 150_000 };

// ======================================================================= funções puras (testadas)

/** Tira parâmetros (?…) e fragmentos (#…) de endereços que apareçam no texto. */
export function stripQuery(text: string): string {
  return text.replace(/\b((?:https?|wss?|ftp|content|file):\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi, '$1');
}

/** Só o servidor de um endereço ("api.exemplo.com"), ou null. */
export function hostOf(url: string): string | null {
  const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i.exec(url.trim());
  return m ? m[1].toLowerCase() : null;
}

/** Tira do texto o que pode identificar alguém: parâmetros de endereços, emails, números longos e chaves. */
export function scrub(text: string): string {
  return stripQuery(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [chave]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[chave]')
    .replace(/(^|[^\w.:])\+?\d[\d ]{8,}\d(?![\w.])/g, '$1[número]');
}

/** Corta um texto ao máximo de caracteres; vazio passa a null. */
export function truncate(s: unknown, max: number): string | null {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max) : t;
}

/** Chaves de dados que nunca saem, mesmo que alguém as junte por engano. */
const BLOCKED_KEY = /(user|utilizador|account|conta|email|mail|name|nome|phone|telefone|tel|lat|lon|lng|location|local|coord|address|morada|ip|token|password|senha|pin|secret|segredo|key|chave|text|texto|content|conte|body|corpo|note|nota|message|mensagem|query|search|pesquisa|url|uri|path|caminho)/i;
const KEY_OK = /^[a-zA-Z_][a-zA-Z0-9_]{0,31}$/;
// Nomes técnicos que contêm partes bloqueadas mas são seguros.
const ALLOWED_KEYS = new Set(['host', 'status', 'kind', 'count', 'ms', 'source', 'screen', 'stalls', 'worstMs', 'worstScreen', 'windowMin', 'memClassMb', 'lowRam', 'totalRamMb', 'exit', 'importance', 'pssKb', 'rssKb', 'fatal', 'origin', 'at', 'repeats', 'reason', 'description']);

/** Dados de um evento: só chaves simples, valores número, verdadeiro/falso ou texto curto limpo. */
export function sanitizeData(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (n >= LIMITS.dataKeys) break;
    if (!KEY_OK.test(k)) continue;
    if (!ALLOWED_KEYS.has(k) && BLOCKED_KEY.test(k)) continue;
    if (typeof v === 'number') { if (Number.isFinite(v)) { out[k] = Math.round(v * 1000) / 1000; n++; } }
    else if (typeof v === 'boolean') { out[k] = v; n++; }
    else if (typeof v === 'string') { const t = truncate(scrub(v), LIMITS.dataString); if (t) { out[k] = t; n++; } }
  }
  if (!n) return null;
  return JSON.stringify(out).length <= LIMITS.dataBytes ? out : null;
}

/** Limpa um evento: tipo válido, textos cortados e sem dados pessoais. null se não for aceitável. */
export function sanitizeEvent(e: DiagInput | null | undefined, now = Date.now()): DiagEvent | null {
  if (!e || !KINDS.includes(e.kind as DiagKind)) return null;
  const message = truncate(e.message, LIMITS.message * 2);
  const stack = truncate(e.stack, LIMITS.stack * 2);
  return {
    kind: e.kind as DiagKind,
    module: truncate(e.module, LIMITS.module),
    message: message ? truncate(scrub(message), LIMITS.message) : null,
    stack: stack ? truncate(scrub(stack), LIMITS.stack) : null,
    data: sanitizeData(e.data),
    at: typeof e.at === 'number' && Number.isFinite(e.at) ? Math.round(e.at) : now,
  };
}

/** Evento pronto a enviar: o contexto da instalação mais o evento, com o momento dentro de data. */
export function toWire(e: DiagEvent, ctx: DiagContext): WireEvent {
  return { ...ctx, kind: e.kind, module: e.module, message: e.message, stack: e.stack, data: { ...(e.data ?? {}), at: e.at } };
}

/** Divide em lotes de no máximo `size` eventos e `maxBytes` de texto. Um evento sozinho maior que o limite vai sozinho. */
export function batches<T>(list: T[], size = LIMITS.batch, maxBytes = LIMITS.batchBytes): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let bytes = 0;
  for (const item of list) {
    const b = JSON.stringify(item).length + 1;
    if (cur.length && (cur.length >= size || bytes + b > maxBytes)) { out.push(cur); cur = []; bytes = 0; }
    cur.push(item);
    bytes += b;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Quantos dos mais antigos sair para a fila não passar do máximo. */
export const overflow = (count: number, max = LIMITS.queue) => Math.max(0, count - max);

/** O que fazer à fila depois de um envio: 'apagar' (aceite ou recusado de vez) ou 'manter' (tentar depois). */
export function afterSend(status: number | null): 'apagar' | 'manter' {
  if (status == null) return 'manter';
  if (status >= 200 && status < 300) return 'apagar';
  if (status === 429 || status === 408 || status >= 500) return 'manter';
  return 'apagar';
}

/** Primeira linha útil de um erro nativo guardado pelo Crash.kt (sem o cabeçalho com aparelho e data). */
export function nativeCrashParts(text: string): { message: string; stack: string } {
  const lines = text.split('\n');
  const start = lines.findIndex((l, i) => i > 0 && lines[i - 1].trim() === '' && l.trim() !== '');
  const body = (start >= 0 ? lines.slice(start) : lines).join('\n').trim();
  const message = body.split('\n')[0] ?? '';
  return { message, stack: body };
}

/** Identificador aleatório (formato UUID v4). */
export function randomId(rand: () => number = Math.random): string {
  const h = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) { s += '-'; continue; }
    if (i === 14) { s += '4'; continue; }
    const r = Math.floor(rand() * 16) & 15;
    s += h[i === 19 ? (r & 3) | 8 : r];
  }
  return s;
}

// ======================================================================= fila no telefone

defineMigrations('telemetry', [
  `create table if not exists telemetry_events (
     id integer primary key autoincrement,
     at integer not null,
     kind text not null,
     payload text not null
   );`,
]);

let lastSame = new Map<string, number>();

/** Junta um evento à fila (já limpo). Repetições iguais no mesmo minuto ficam de fora. */
export async function track(input: DiagInput): Promise<void> {
  const e = sanitizeEvent(input);
  if (!e) return;
  const sig = `${e.kind}|${e.module}|${e.message}`;
  const prev = lastSame.get(sig);
  if (prev && e.at - prev < 60_000) return;
  lastSame.set(sig, e.at);
  if (lastSame.size > 200) lastSame = new Map([...lastSame].slice(-100));
  await safeRun('insert into telemetry_events (at, kind, payload) values (?, ?, ?)', [e.at, e.kind, JSON.stringify(e)]);
  queued += 1;
  if (queued % 20 === 0) await trimQueue();
}
let queued = 0;

async function trimQueue() {
  const rows = await safeAll<{ n: number }>('select count(*) as n from telemetry_events');
  const extra = overflow(Number(rows[0]?.n ?? 0));
  if (extra > 0) await safeRun('delete from telemetry_events where id in (select id from telemetry_events order by id asc limit ?)', [extra]);
}

type Row = { id: number; payload: string };
async function readQueue(limit: number, newestFirst = false): Promise<{ id: number; event: DiagEvent }[]> {
  const rows = await safeAll<Row>(`select id, payload from telemetry_events order by id ${newestFirst ? 'desc' : 'asc'} limit ?`, [limit]);
  const out: { id: number; event: DiagEvent }[] = [];
  for (const r of rows) {
    try { const e = sanitizeEvent(JSON.parse(r.payload)); if (e) out.push({ id: r.id, event: e }); } catch {}
  }
  return out;
}

/** Número de eventos à espera de envio. */
export async function queueSize(): Promise<number> {
  const rows = await safeAll<{ n: number }>('select count(*) as n from telemetry_events');
  return Number(rows[0]?.n ?? 0);
}

/** Os últimos eventos da fila, exactamente como seriam enviados. */
export async function peekQueue(limit = 20): Promise<WireEvent[]> {
  flushAggregates();
  const ctx = await context();
  return (await readQueue(limit, true)).map((r) => toWire(r.event, ctx));
}

/** Esvazia a fila (não apaga o registo de erros local). */
export async function clearQueue() { await safeRun('delete from telemetry_events'); }

// ======================================================================= autorização e contexto

export type Consent = 'sim' | 'nao' | null;
const CONSENT_KEY = 'diag:consent';
let consent: Consent | undefined;
const consentListeners = new Set<(c: Consent) => void>();

export async function getConsent(): Promise<Consent> {
  if (consent === undefined) {
    const v = await load<Consent>(CONSENT_KEY, null);
    consent = v === 'sim' || v === 'nao' ? v : null;
  }
  return consent;
}
export async function setConsent(v: 'sim' | 'nao') {
  consent = v;
  await save(CONSENT_KEY, v);
  consentListeners.forEach((f) => { try { f(v); } catch {} });
  if (v === 'sim') flushSoon(2000);
}
export function onConsent(fn: (c: Consent) => void) { consentListeners.add(fn); return () => { consentListeners.delete(fn); }; }

let ctxCache: DiagContext | null = null;
async function context(): Promise<DiagContext> {
  if (ctxCache) return ctxCache;
  let install = await load<string>('diag:install', '');
  if (!install || !/^[a-f0-9-]{36}$/.test(install)) { install = randomId(); await save('diag:install', install); }
  let version: { name: string; code: number } | null = null;
  let dev: { manufacturer: string; model: string; sdk: number } | null = null;
  try { version = Ponto?.appVersion() ?? null; } catch {}
  try { dev = Ponto?.device() ?? null; } catch {}
  ctxCache = {
    install_id: install,
    app_version: version ? truncate(version.name, 40) : null,
    build: version ? String(version.code) : null,
    device: dev ? truncate(`${dev.manufacturer} ${dev.model}`, 120) : null,
    android: dev ? `API ${dev.sdk}` : Platform.OS === 'android' ? `API ${String(Platform.Version)}` : Platform.OS,
  };
  return ctxCache;
}

/** Memória do aparelho, uma vez por arranque (para dar contexto aos números de desempenho). */
let memInfo: Record<string, unknown> | null | undefined;
function memory(): Record<string, unknown> {
  if (memInfo === undefined) {
    memInfo = null;
    try {
      const s = Ponto?.deviceSpecs?.();
      if (s) memInfo = { memClassMb: s.memoryClassMb ?? null, lowRam: !!s.lowRamDevice, totalRamMb: s.totalRam ? Math.round(s.totalRam / 1048576) : null };
    } catch {}
  }
  return memInfo ?? {};
}

// ======================================================================= agregados (erros de API e bloqueios)

/** Erros de rede contam por servidor e vão no máximo uma vez por hora (sem repetir o mesmo aviso a cada envio). */
export const API_WINDOW_MS = 60 * 60_000;
export type ApiAgg = { host: string; count: number; since: number; byStatus: Record<string, number>; kind: string };

/** Junta uma falha ao agregado do servidor (função pura, testada). */
export function addApiFailure(agg: Map<string, ApiAgg>, host: string, status: number | null, kind: string, now = Date.now()): ApiAgg {
  const k = String(status ?? kind);
  const a = agg.get(host) ?? { host, count: 0, since: now, byStatus: {}, kind };
  a.count += 1;
  a.byStatus[k] = (a.byStatus[k] ?? 0) + 1;
  a.kind = kind;
  agg.set(host, a);
  if (agg.size > 60) { const first = agg.keys().next().value; if (first && first !== host) agg.delete(first); }
  return a;
}

/** Agregados com a hora completa, prontos a sair (os outros continuam a contar). */
export function dueApi(agg: Map<string, ApiAgg>, now = Date.now(), windowMs = API_WINDOW_MS): ApiAgg[] {
  return [...agg.values()].filter((a) => now - a.since >= windowMs);
}

/** Estado mais frequente do agregado ("429", "502", "network"). */
export function topStatus(a: ApiAgg): string {
  let best = a.kind; let n = -1;
  for (const [k, v] of Object.entries(a.byStatus)) if (v > n) { best = k; n = v; }
  return best;
}

const apiAgg = new Map<string, ApiAgg>();
const stallAgg = { count: 0, worstMs: 0, worstScreen: '', since: Date.now() };

function flushAggregates(force = false) {
  const now = Date.now();
  for (const a of dueApi(apiAgg, now)) {
    const top = topStatus(a);
    const status = /^\d+$/.test(top) ? Number(top) : 0;
    track({ kind: 'api_error', module: 'http', message: `${a.host} ${top}`, data: { host: a.host, status, kind: status ? 'http' : top, count: a.count, windowMin: Math.round((now - a.since) / 60_000) } });
    apiAgg.delete(a.host);
  }
  const minutes = (now - stallAgg.since) / 60_000;
  if (stallAgg.count > 0 && (force || minutes >= 10)) {
    const mod = stallAgg.worstScreen.split(':')[0] || null;
    track({ kind: 'perf', module: mod, message: `Bloqueios do JavaScript: ${stallAgg.count}`, data: { stalls: stallAgg.count, worstMs: stallAgg.worstMs, worstScreen: stallAgg.worstScreen, windowMin: Math.round(minutes), ...memory() } });
    stallAgg.count = 0; stallAgg.worstMs = 0; stallAgg.worstScreen = ''; stallAgg.since = now;
  }
  // A contagem da hora em curso fica guardada: se o Android fechar a app em segundo plano, não se perde.
  if (force) save('diag:apiAgg', [...apiAgg.values()]).catch(() => {});
}

async function restoreApiAgg() {
  const list = await load<ApiAgg[]>('diag:apiAgg', []);
  if (!Array.isArray(list)) return;
  for (const a of list) {
    if (!a || typeof a.host !== 'string' || typeof a.count !== 'number' || typeof a.since !== 'number') continue;
    const cur = apiAgg.get(a.host);
    if (cur) { cur.count += a.count; cur.since = Math.min(cur.since, a.since); for (const [k, v] of Object.entries(a.byStatus ?? {})) cur.byStatus[k] = (cur.byStatus[k] ?? 0) + Number(v || 0); }
    else apiAgg.set(a.host, { host: a.host, count: a.count, since: a.since, byStatus: { ...(a.byStatus ?? {}) }, kind: a.kind || 'network' });
  }
  if (list.length) await save('diag:apiAgg', []);
}

// ======================================================================= fechos nativos recentes (modo seguro)

export type NativeCrashMark = { at: number; screen: string | null; source: 'java' | 'nativo' };
const CRASHES_KEY = 'diag:nativeCrashes';

/** Junta um fecho à lista (no máximo os 12 mais recentes, sem repetir o mesmo momento). Função pura. */
export function pushCrash(list: NativeCrashMark[], c: NativeCrashMark, max = 12): NativeCrashMark[] {
  if (list.some((x) => x.at === c.at)) return list;
  return [...list, c].sort((a, b) => a.at - b.at).slice(-max);
}

/** Quantos fechos nativos houve na janela dada (por omissão, 24 horas). */
export function crashesWithin(list: NativeCrashMark[], now = Date.now(), windowMs = 86_400_000): NativeCrashMark[] {
  return list.filter((x) => now - x.at <= windowMs && x.at <= now + 60_000);
}

async function rememberCrash(c: NativeCrashMark) {
  const list = await load<NativeCrashMark[]>(CRASHES_KEY, []);
  await save(CRASHES_KEY, pushCrash(Array.isArray(list) ? list : [], c));
}

/** Fechos nativos das últimas 24 horas, para o modo seguro do NOTHING (launcher/safeMode.ts). */
export async function recentNativeCrashes(windowMs = 86_400_000): Promise<NativeCrashMark[]> {
  const list = await load<NativeCrashMark[]>(CRASHES_KEY, []);
  return crashesWithin(Array.isArray(list) ? list : [], Date.now(), windowMs);
}

// ======================================================================= envio

let sending: Promise<SendResult> | null = null;
export type SendResult = { sent: number; left: number; error: string | null };

async function post(events: WireEvent[]): Promise<number | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${DIAG_URL}/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Nothing-Diag': '1' },
      body: JSON.stringify({ events }),
      signal: ctrl.signal,
    });
    return res.status;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Envia a fila agora; sem autorização não envia nada. */
export function flush(): Promise<SendResult> {
  if (sending) return sending;
  sending = (async (): Promise<SendResult> => {
    flushAggregates();
    if ((await getConsent()) !== 'sim') return { sent: 0, left: await queueSize(), error: 'Os relatórios estão desligados.' };
    const ctx = await context();
    let sent = 0;
    for (let round = 0; round < 10; round++) {
      const rows = await readQueue(LIMITS.batch * 2);
      if (!rows.length) break;
      const groups = batches(rows, LIMITS.batch, LIMITS.batchBytes);
      for (const g of groups) {
        const status = await post(g.map((r) => toWire(r.event, ctx)));
        if (afterSend(status) === 'manter') {
          return { sent, left: await queueSize(), error: status == null ? 'Sem ligação ao servidor de relatórios. Fica para a próxima tentativa.' : `O servidor respondeu com erro ${status}. Fica para a próxima tentativa.` };
        }
        const ids = g.map((r) => r.id);
        await safeRun(`delete from telemetry_events where id in (${ids.map(() => '?').join(',')})`, ids);
        if (status && status >= 200 && status < 300) sent += g.length;
      }
    }
    return { sent, left: await queueSize(), error: null };
  })().finally(() => { sending = null; });
  return sending;
}

let soon: ReturnType<typeof setTimeout> | null = null;
function flushSoon(ms: number) {
  if (soon) clearTimeout(soon);
  soon = setTimeout(() => { soon = null; flush().catch(() => {}); }, ms);
}

// ======================================================================= arranque

/** Erros que ficaram no registo local sem chegar à fila (por exemplo, um erro que fechou a app a meio). */
async function catchUpErrorLog() {
  const mark = await load<number>('diag:errorsAt', 0);
  const log = await getErrorLog();
  const missing = log.filter((e) => e.at > mark).reverse();
  for (const e of missing) await trackError(e);
  if (log[0]) await save('diag:errorsAt', Math.max(mark, log[0].at));
}

let errorMark = 0;
async function trackError(e: ErrorEntry) {
  await track({ kind: e.fatal ? 'js_fatal' : 'js_error', module: e.module, message: e.message, stack: e.stack ?? null, at: e.at, data: { fatal: e.fatal, origin: e.module === 'promessa' ? 'promessa' : e.module === 'global' ? 'global' : 'ecra' } });
  if (e.at > errorMark) { errorMark = e.at; save('diag:errorsAt', e.at); }
}

/** Erro nativo guardado pelo Crash.kt e saídas do processo registadas pelo Android (ANR, nativo, memória). */
async function catchUpNative() {
  if (!Ponto) return;
  const nativeAt = await load<number>('diag:nativeAt', 0);
  try {
    const c = Ponto.lastNativeCrash?.();
    if (c && c.at > nativeAt) {
      const { message, stack } = nativeCrashParts(c.text);
      // Um erro de JavaScript que fecha a app também chega aqui como excepção Java; esse já foi contado.
      if (!/JavascriptException/.test(stack)) {
        await track({ kind: 'native_crash', module: 'nativo', message, stack, at: c.at, data: { source: 'java' } });
        await rememberCrash({ at: c.at, screen: null, source: 'java' });
      }
      await save('diag:nativeAt', c.at);
    }
  } catch {}
  const exitAt = await load<number>('diag:exitAt', Date.now() - 3 * 86_400_000);
  const last = await load<{ key: string; at: number } | null>('diag:lastScreen', null);
  try {
    const list = Ponto.exitReasons?.(exitAt) ?? [];
    let newest = exitAt;
    for (const x of list) {
      newest = Math.max(newest, x.at);
      // Último ecrã aberto antes da saída (só se foi aberto antes dela).
      const screen = last && last.at <= x.at ? last.key : null;
      const base = { importance: x.importance, pssKb: x.pssKb, rssKb: x.rssKb, reason: x.reason, description: x.description, screen };
      if (x.reason === 'anr') await track({ kind: 'anr', module: 'nativo', message: x.description || 'A app deixou de responder (ANR).', stack: x.trace, at: x.at, data: base });
      else if (x.reason === 'crash_native') {
        await rememberCrash({ at: x.at, screen, source: 'nativo' });
        await track({ kind: 'native_crash', module: screen ? screen.split(':')[0] : 'nativo', message: `Erro nativo${screen ? ` em ${screen}` : ''}: ${x.description || 'C/C++'}`, stack: x.trace ?? null, at: x.at, data: { ...base, source: 'nativo' } });
      } else if (x.reason === 'low_memory' || x.reason === 'excessive_resource_usage' || x.reason === 'initialization_failure') {
        await track({ kind: 'perf', module: 'nativo', message: `Processo terminado pelo sistema: ${x.reason}`, at: x.at, data: { ...base, exit: x.reason, ...memory() } });
      }
    }
    if (newest > exitAt) await save('diag:exitAt', newest);
    else if (!list.length) await save('diag:exitAt', Date.now());
  } catch {}
}

let started = false;
const catchUpListeners = new Set<() => void>();
/** Avisa depois de lidos os fechos da sessão anterior (o modo seguro decide a seguir). */
export function onNativeCatchUp(fn: () => void) { catchUpListeners.add(fn); return () => { catchUpListeners.delete(fn); }; }

/** Liga a recolha (chamado uma vez pelo App). Nada é enviado sem autorização. */
export function startTelemetry() {
  if (started) return;
  started = true;
  onErrorRecorded((e) => { trackError(e).catch(() => {}); });
  onScreenOpened((key) => { save('diag:lastScreen', { key, at: Date.now() }); });
  onHttpFailure((f) => {
    const host = hostOf(f.url);
    if (!host || DIAG_URL.includes(host)) return;
    addApiFailure(apiAgg, host, f.status ?? null, f.kind);
  });
  restoreApiAgg().catch(() => {});
  setPerfSink({
    startup: (ms, source) => { track({ kind: 'startup', module: 'inicio', message: `Arranque em ${ms} ms`, data: { ms, source, ...memory() } }); },
    slowScreen: (screen, ms) => { track({ kind: 'screen_slow', module: screen.split(':')[0], message: `Ecrã lento: ${screen} em ${ms} ms`, data: { screen, ms } }); },
    stall: (ms, screen) => {
      stallAgg.count += 1;
      if (ms > stallAgg.worstMs) { stallAgg.worstMs = ms; stallAgg.worstScreen = screen; }
    },
  });
  startPerf();
  // Depois do arranque, para não atrasar o primeiro ecrã.
  setTimeout(() => {
    (async () => {
      await catchUpErrorLog();
      await catchUpNative();
      catchUpListeners.forEach((f) => { try { f(); } catch {} });
      await flush();
    })().catch(() => {});
  }, 8000);
  setInterval(() => { if (AppState.currentState === 'active') flush().catch(() => {}); }, 2 * 60_000);
  AppState.addEventListener('change', (s) => {
    if (s === 'active') flushSoon(5000);
    else flushAggregates(true);
  });
}
