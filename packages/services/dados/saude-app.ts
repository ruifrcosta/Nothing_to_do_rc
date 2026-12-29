import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ponto } from '@nothing/native';
import { safeAll, safeRun } from '@nothing/core/db';
import { getErrorLog, onErrorRecorded, type ErrorEntry } from '@nothing/core/errors';
import { SLOW_SCREEN_MS, onPerf, perfSnapshot } from '@nothing/core/perf';
import { memoryNow } from '@nothing/core/device';
import { load, save } from '@nothing/core/storage';
import { median, quantile } from './models';
import './store';

/*
 * Auto-análise da app, no telefone.
 *
 * Recolhe os erros (fronteiras de erro de cada app e erros globais), os ecrãs lentos e os bloqueios do
 * JavaScript, o arranque, as falhas nativas e os ANR (lidos da fila local da telemetria) e a memória livre.
 * Calcula, por app do NOTHING, um índice de estabilidade de 0 a 100 e, por ecrã e por versão, as falhas
 * e a lentidão.
 *
 * Correcção segura e reversível: se uma app falhar duas vezes em 24 horas, liga o modo seguro dessa app
 * (as apps lêem-no com getSafeMode ou useSafeMode e desligam o que é pesado ou arriscado) e limpa as caches
 * dessa app, guardando uma cópia para poder desfazer. Cada correcção fica registada e pode ser desfeita.
 * Depois de desfazer, só contam falhas novas. O modo seguro automático desliga-se sozinho ao fim de
 * 7 dias sem falhas nessa app. O código da app nunca é alterado: isso passa sempre por revisão.
 * Nada disto sai do telefone; o envio de relatórios continua a depender da autorização em Definições.
 */

const DAY = 86400000;
const HOUR = 3600000;
export const RETENTION_DAYS = 30;
export const CRASHES_FOR_SAFE_MODE = 2;
export const SAFE_MODE_WINDOW_MS = 24 * HOUR;
export const SAFE_MODE_AUTO_OFF_DAYS = 7;

export type AppEventKind = 'falha' | 'fatal' | 'erro' | 'nativo' | 'anr' | 'lento' | 'bloqueio' | 'arranque' | 'memoria' | 'api';
export type AppEvent = { at: number; kind: AppEventKind; module: string; screen?: string | null; version?: string | null; ms?: number | null; sig?: string | null };

/** Módulos que não são apps do NOTHING (o sistema, a rede, o nativo): contam no estado geral, nunca recebem modo seguro. */
export const SYSTEM_MODULES = new Set(['global', 'promessa', 'inicio', 'nativo', 'http', 'sistema']);
const CRASH_KINDS = new Set<AppEventKind>(['falha', 'fatal', 'nativo']);

// ======================================================================= funções puras (testadas)

/**
 * Assinatura de um erro: primeira linha da mensagem e as duas primeiras linhas úteis da pilha, sem números de
 * linha e coluna, endereços de memória, números soltos nem caminhos de compilação. Erros iguais em telefones
 * diferentes ficam com a mesma assinatura. A vista diag.erros_principais no Neon faz o mesmo em SQL.
 */
export function errorSignature(message?: string | null, stack?: string | null): string {
  const clean = (s: string) => s
    .replace(/https?:\/\/\S+/g, '')
    .replace(/0x[0-9a-f]+/gi, '#')
    .replace(/:\d+(:\d+)?/g, '')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
  const msg = clean((message ?? '').split('\n')[0] ?? '').slice(0, 120);
  const lines = (stack ?? '').split('\n').map((l) => l.trim()).filter((l) => l && l !== (message ?? '').split('\n')[0]?.trim()).slice(0, 2).map(clean);
  return [msg, ...lines].filter(Boolean).join(' | ').slice(0, 300);
}

/** Evento a partir de uma entrada do registo de erros. currentScreen atribui um erro fatal global ao ecrã aberto. */
export function eventFromError(e: ErrorEntry, version: string | null, currentScreen: string | null): AppEvent {
  const isModule = e.module && !SYSTEM_MODULES.has(e.module);
  let module = e.module || 'global';
  const kind: AppEventKind = isModule ? 'falha' : e.fatal ? 'fatal' : 'erro';
  let screen: string | null = null;
  if (!isModule && e.fatal && currentScreen) {
    const mod = currentScreen.split(':')[0];
    if (mod && !SYSTEM_MODULES.has(mod)) { module = mod; screen = currentScreen; }
  }
  return { at: e.at, kind, module, screen, version, ms: null, sig: errorSignature(e.message, e.stack) };
}

/** Evento a partir de uma linha da fila local da telemetria (só os tipos que o registo de erros não tem). */
export function eventFromTelemetry(p: { kind?: string; module?: string | null; message?: string | null; stack?: string | null; data?: Record<string, unknown> | null; at?: number }, version: string | null): AppEvent | null {
  if (!p || typeof p.at !== 'number') return null;
  const d = p.data ?? {};
  const num = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : null);
  const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : null);
  const module = p.module || 'sistema';
  switch (p.kind) {
    case 'native_crash': return { at: p.at, kind: 'nativo', module, screen: str('screen'), version, ms: null, sig: errorSignature(p.message, p.stack) };
    case 'anr': return { at: p.at, kind: 'anr', module, screen: str('screen'), version, ms: null, sig: errorSignature(p.message, p.stack) };
    case 'screen_slow': return { at: p.at, kind: 'lento', module, screen: str('screen'), version, ms: num('ms'), sig: null };
    case 'startup': return { at: p.at, kind: 'arranque', module: 'inicio', screen: null, version, ms: num('ms'), sig: null };
    case 'api_error': return { at: p.at, kind: 'api', module: 'http', screen: null, version, ms: num('count'), sig: str('host') };
    case 'perf':
      if (str('exit')) return { at: p.at, kind: 'memoria', module: 'sistema', screen: str('screen'), version, ms: null, sig: str('exit') };
      if (num('stalls') != null) return { at: p.at, kind: 'bloqueio', module, screen: str('worstScreen'), version, ms: num('worstMs'), sig: null };
      return null;
    default: return null;
  }
}

export type ModuleHealth = {
  module: string; score: number; label: 'estável' | 'atenção' | 'instável';
  crashes24h: number; crashes7d: number; errors7d: number; anr7d: number; slow7d: number; stalls7d: number; opens7d: number; slowestMs: number | null;
};

const PENALTY: Record<AppEventKind, number> = { falha: 20, fatal: 25, nativo: 25, anr: 15, erro: 4, lento: 2, bloqueio: 1, arranque: 0, memoria: 5, api: 0 };

/** Índice de estabilidade: 100 / (1 + penalização / max(20, aberturas)). Sem falhas dá 100; o uso dilui as falhas. */
export function stabilityScore(penalty: number, opens: number): number {
  return Math.round(100 / (1 + penalty / Math.max(20, opens)));
}
export const scoreLabel = (s: number): ModuleHealth['label'] => (s >= 85 ? 'estável' : s >= 60 ? 'atenção' : 'instável');

/** Estabilidade por app nos últimos 7 dias, das menos estáveis para as mais estáveis. */
export function moduleHealth(events: AppEvent[], now: number, opens: Record<string, number> = {}): ModuleHealth[] {
  const week = events.filter((e) => now - e.at <= 7 * DAY && e.at <= now);
  const mods = new Set([...week.map((e) => e.module), ...Object.keys(opens)]);
  const out: ModuleHealth[] = [];
  for (const m of mods) {
    const es = week.filter((e) => e.module === m);
    const count = (k: AppEventKind[]) => es.filter((e) => k.includes(e.kind)).length;
    const penalty = es.reduce((s, e) => s + PENALTY[e.kind], 0);
    const slows = es.filter((e) => e.kind === 'lento' && e.ms != null).map((e) => e.ms!);
    const score = stabilityScore(penalty, opens[m] ?? 0);
    out.push({
      module: m, score, label: scoreLabel(score),
      crashes24h: es.filter((e) => CRASH_KINDS.has(e.kind) && now - e.at <= SAFE_MODE_WINDOW_MS).length,
      crashes7d: count(['falha', 'fatal', 'nativo']), errors7d: count(['erro']), anr7d: count(['anr']), slow7d: count(['lento']), stalls7d: count(['bloqueio']),
      opens7d: opens[m] ?? 0, slowestMs: slows.length ? Math.max(...slows) : null,
    });
  }
  return out.filter((h) => h.score < 100 || h.opens7d > 0).sort((a, b) => a.score - b.score || (a.module < b.module ? -1 : 1));
}

export type ScreenStat = { screen: string; slow: number; medianMs: number; p90Ms: number; crashes: number };

/** Ecrãs lentos e com falhas nos últimos `days` dias. */
export function screenStats(events: AppEvent[], now: number, days = 7): ScreenStat[] {
  const es = events.filter((e) => now - e.at <= days * DAY && e.screen);
  const by = new Map<string, AppEvent[]>();
  for (const e of es) { const g = by.get(e.screen!); if (g) g.push(e); else by.set(e.screen!, [e]); }
  const out: ScreenStat[] = [];
  for (const [screen, g] of by) {
    const ms = g.filter((e) => e.kind === 'lento' && e.ms != null).map((e) => e.ms!);
    out.push({ screen, slow: ms.length, medianMs: ms.length ? Math.round(median(ms)) : 0, p90Ms: ms.length ? Math.round(quantile(ms, 0.9)) : 0, crashes: g.filter((e) => CRASH_KINDS.has(e.kind)).length });
  }
  return out.sort((a, b) => b.crashes - a.crashes || b.p90Ms - a.p90Ms);
}

export type VersionStat = { version: string; crashes: number; errors: number; slow: number; startupMs: number | null; days: number };

/** Falhas, erros, lentidão e arranque por versão da app. */
export function versionStats(events: AppEvent[]): VersionStat[] {
  const by = new Map<string, AppEvent[]>();
  for (const e of events) { const v = e.version || 'desconhecida'; const g = by.get(v); if (g) g.push(e); else by.set(v, [e]); }
  const out: VersionStat[] = [];
  for (const [version, g] of by) {
    const st = g.filter((e) => e.kind === 'arranque' && e.ms != null).map((e) => e.ms!);
    const ats = g.map((e) => e.at);
    out.push({
      version, crashes: g.filter((e) => CRASH_KINDS.has(e.kind)).length, errors: g.filter((e) => e.kind === 'erro').length,
      slow: g.filter((e) => e.kind === 'lento').length, startupMs: st.length ? Math.round(median(st)) : null,
      days: Math.max(1, Math.ceil((Math.max(...ats) - Math.min(...ats)) / DAY)),
    });
  }
  return out.sort((a, b) => (a.version < b.version ? 1 : -1));
}

export type TopError = { sig: string; module: string; count: number; last: number };

/** Erros mais frequentes por assinatura. */
export function topErrors(events: AppEvent[], now: number, days = 7, n = 5): TopError[] {
  const by = new Map<string, TopError>();
  for (const e of events) {
    if (!e.sig || now - e.at > days * DAY || !['falha', 'fatal', 'erro', 'nativo', 'anr'].includes(e.kind)) continue;
    const k = `${e.module}|${e.sig}`;
    const t = by.get(k);
    if (t) { t.count++; t.last = Math.max(t.last, e.at); } else by.set(k, { sig: e.sig, module: e.module, count: 1, last: e.at });
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.last - a.last).slice(0, n);
}

export type SafeState = { on: boolean; at: number; auto: boolean; reason: string };
export type PlanAction = { action: 'ligar_modo_seguro' | 'desligar_modo_seguro'; module: string; reason: string };

/**
 * O que corrigir: liga o modo seguro numa app com CRASHES_FOR_SAFE_MODE falhas em 24 horas (só falhas
 * posteriores à última vez que a pessoa desfez), e desliga o modo seguro automático ao fim de 7 dias sem falhas.
 * Nunca mexe no modo seguro que a pessoa ligou à mão.
 */
export function planRemediation(events: AppEvent[], safe: Record<string, SafeState>, undoneAt: Record<string, number>, now: number): PlanAction[] {
  const out: PlanAction[] = [];
  const crashes = events.filter((e) => CRASH_KINDS.has(e.kind) && !SYSTEM_MODULES.has(e.module) && e.at <= now);
  const mods = new Set(crashes.map((e) => e.module));
  for (const m of mods) {
    if (safe[m]?.on) continue;
    const since = Math.max(now - SAFE_MODE_WINDOW_MS, undoneAt[m] ?? 0);
    const n = crashes.filter((e) => e.module === m && e.at > since).length;
    if (n >= CRASHES_FOR_SAFE_MODE) out.push({ action: 'ligar_modo_seguro', module: m, reason: `${n} falhas nas últimas 24 horas` });
  }
  for (const [m, s] of Object.entries(safe)) {
    if (!s.on || !s.auto) continue;
    const last = Math.max(s.at, ...crashes.filter((e) => e.module === m).map((e) => e.at));
    if (now - last >= SAFE_MODE_AUTO_OFF_DAYS * DAY) out.push({ action: 'desligar_modo_seguro', module: m, reason: `${SAFE_MODE_AUTO_OFF_DAYS} dias sem falhas` });
  }
  return out;
}

/** Estado geral de 0 a 100: média das apps pesada pelas aberturas, menos as falhas do sistema. */
export function overallScore(health: ModuleHealth[], events: AppEvent[], now: number): number {
  const apps = health.filter((h) => !SYSTEM_MODULES.has(h.module));
  const w = apps.reduce((s, h) => s + Math.max(1, h.opens7d), 0);
  const base = apps.length ? apps.reduce((s, h) => s + h.score * Math.max(1, h.opens7d), 0) / w : 100;
  const sys = events.filter((e) => SYSTEM_MODULES.has(e.module) && now - e.at <= 7 * DAY).reduce((s, e) => s + PENALTY[e.kind], 0);
  return Math.round(base / (1 + sys / 100));
}

// ======================================================================= modo seguro

const SAFE_KEY = 'dados:modoSeguro';
const UNDO_KEY = 'dados:desfeito';
let safeCache: Record<string, SafeState> = {};
let safeLoaded: Promise<void> | null = null;
const safeSubs = new Set<() => void>();

export function loadSafeModes(): Promise<void> {
  if (!safeLoaded) safeLoaded = load<Record<string, SafeState>>(SAFE_KEY, {}).then((v) => { safeCache = v && typeof v === 'object' ? v : {}; safeSubs.forEach((f) => f()); }).catch(() => {});
  return safeLoaded;
}
loadSafeModes();

/** O modo seguro está ligado nesta app? (leitura imediata, sem esperar pelo armazenamento.) */
export function getSafeMode(moduleId: string): boolean {
  return !!safeCache[moduleId]?.on;
}
export function safeModes(): Record<string, SafeState> { return { ...safeCache }; }

/** Liga ou desliga o modo seguro de uma app. auto marca as ligações feitas pela auto-análise. */
export async function setSafeMode(moduleId: string, on: boolean, o: { auto?: boolean; reason?: string } = {}) {
  await loadSafeModes();
  if (on) safeCache = { ...safeCache, [moduleId]: { on: true, at: Date.now(), auto: !!o.auto, reason: o.reason ?? 'Ligado à mão' } };
  else { const { [moduleId]: _, ...rest } = safeCache; safeCache = rest; }
  await save(SAFE_KEY, safeCache);
  safeSubs.forEach((f) => { try { f(); } catch {} });
}

/** Para as apps: true enquanto o modo seguro desta app estiver ligado. */
export function useSafeMode(moduleId: string): boolean {
  const [v, setV] = useState(() => getSafeMode(moduleId));
  useEffect(() => {
    const f = () => setV(getSafeMode(moduleId));
    safeSubs.add(f);
    loadSafeModes().then(f);
    return () => { safeSubs.delete(f); };
  }, [moduleId]);
  return v;
}
export function onSafeModeChange(fn: () => void) { safeSubs.add(fn); return () => { safeSubs.delete(fn); }; }

// ======================================================================= caches de cada app

const cleaners = new Map<string, () => Promise<void> | void>();
/** Chave de cache de uma app: o que estiver aqui pode ser apagado sem perder dados da pessoa. */
export const moduleCacheKey = (moduleId: string, key: string) => `cache:${moduleId}:${key}`;
/** Uma app pode registar como limpar a sua própria cache (ficheiros, imagens). */
export function registerCacheCleaner(moduleId: string, fn: () => Promise<void> | void) { cleaners.set(moduleId, fn); }

const BACKUP_MAX = 256 * 1024;

/** Apaga as chaves de cache da app (moduleCacheKey) e chama o limpador registado. Devolve a cópia para desfazer. */
export async function clearModuleCaches(moduleId: string): Promise<{ removed: number; backup: [string, string][] | null }> {
  let removed = 0;
  let backup: [string, string][] | null = [];
  try {
    const prefix = `nothing:${moduleCacheKey(moduleId, '')}`;
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
    if (keys.length) {
      const pairs = (await AsyncStorage.multiGet(keys)).filter((p): p is [string, string] => p[1] != null);
      const size = pairs.reduce((s, [k, v]) => s + k.length + v.length, 0);
      backup = size <= BACKUP_MAX ? pairs : null;
      await AsyncStorage.multiRemove(keys);
      removed = keys.length;
    }
  } catch {}
  try { await cleaners.get(moduleId)?.(); } catch {}
  return { removed, backup };
}

// ======================================================================= registo das correcções

export type Remediation = { id: string; at: number; module: string; action: 'modo_seguro' | 'limpar_cache' | 'desligar_modo_seguro'; reason: string; undo: string | null; undone_at: number | null };

export async function listRemediations(limit = 50): Promise<Remediation[]> {
  return safeAll<Remediation>('select id, at, module, action, reason, undo, undone_at from dados_remediacao order by at desc limit ?', [limit]);
}

async function logRemediation(r: Omit<Remediation, 'id' | 'undone_at'>): Promise<string> {
  const id = `${r.at}-${r.module}-${r.action}`;
  await safeRun('insert or replace into dados_remediacao (id, at, module, action, reason, undo, undone_at) values (?, ?, ?, ?, ?, ?, null)', [id, r.at, r.module, r.action, r.reason, r.undo]);
  return id;
}

/** Desfaz uma correcção: desliga (ou volta a ligar) o modo seguro, ou repõe a cache guardada. */
export async function undoRemediation(id: string): Promise<boolean> {
  const rows = await safeAll<Remediation>('select id, at, module, action, reason, undo, undone_at from dados_remediacao where id = ?', [id]);
  const r = rows[0];
  if (!r || r.undone_at) return false;
  if (r.action === 'modo_seguro') {
    await setSafeMode(r.module, false);
    const u = await load<Record<string, number>>(UNDO_KEY, {});
    u[r.module] = Date.now();
    await save(UNDO_KEY, u);
  } else if (r.action === 'desligar_modo_seguro') {
    await setSafeMode(r.module, true, { auto: false, reason: 'Reposto pela pessoa' });
  } else if (r.action === 'limpar_cache' && r.undo) {
    try { const pairs = JSON.parse(r.undo) as [string, string][]; if (Array.isArray(pairs) && pairs.length) await AsyncStorage.multiSet(pairs); } catch { return false; }
  }
  await safeRun('update dados_remediacao set undone_at = ? where id = ?', [Date.now(), id]);
  return true;
}

// ======================================================================= recolha

let version: string | null | undefined;
function appVersion(): string | null {
  if (version === undefined) { try { version = Ponto?.appVersion()?.name ?? null; } catch { version = null; } }
  return version;
}

async function insertEvents(list: AppEvent[]) {
  for (const e of list) {
    await safeRun('insert or ignore into dados_app (at, kind, module, screen, version, ms, sig) values (?, ?, ?, ?, ?, ?, ?)',
      [Math.round(e.at), e.kind, e.module.slice(0, 60), e.screen?.slice(0, 80) ?? null, e.version ?? null, e.ms ?? null, e.sig?.slice(0, 300) ?? null]);
  }
}

/** Copia para a tabela própria os erros do registo local e os eventos novos da fila da telemetria. */
export async function harvest(): Promise<number> {
  const v = appVersion();
  const errMark = await load<number>('dados:errosAte', 0);
  const errs = (await getErrorLog()).filter((e) => e.at > errMark);
  const evs: AppEvent[] = errs.map((e) => eventFromError(e, v, null));
  if (errs.length) await save('dados:errosAte', Math.max(...errs.map((e) => e.at)));
  const telMark = await load<number>('dados:telemetriaAte', 0);
  const rows = await safeAll<{ id: number; payload: string }>('select id, payload from telemetry_events where id > ? order by id asc limit 500', [telMark]);
  // Ecrãs lentos, bloqueios e arranque chegam em tempo real (startAppHealth); da fila só o que não há outra forma de ver.
  const FROM_QUEUE = new Set<AppEventKind>(['nativo', 'anr', 'memoria', 'api']);
  for (const r of rows) {
    try { const e = eventFromTelemetry(JSON.parse(r.payload), v); if (e && FROM_QUEUE.has(e.kind)) evs.push(e); } catch {}
  }
  if (rows.length) await save('dados:telemetriaAte', rows[rows.length - 1].id);
  await insertEvents(evs);
  return evs.length;
}

export async function readAppEvents(days = RETENTION_DAYS): Promise<AppEvent[]> {
  return safeAll<AppEvent>('select at, kind, module, screen, version, ms, sig from dados_app where at >= ? order by at asc limit 20000', [Date.now() - days * DAY]);
}

/** Aberturas por app nos últimos 7 dias (da aprendizagem no aparelho). */
async function opensByModule(now: number): Promise<Record<string, number>> {
  const rows = await safeAll<{ target: string; n: number }>("select target, count(*) as n from learn_events where kind = 'open' and at >= ? group by target", [now - 7 * DAY]);
  const out: Record<string, number> = {};
  for (const r of rows) if (!r.target.startsWith('app:')) out[r.target] = Number(r.n) || 0;
  return out;
}

export type HealthReport = {
  at: number; overall: number; modules: ModuleHealth[]; screens: ScreenStat[]; versions: VersionStat[]; errors: TopError[];
  memory: { availMb: number | null; low: boolean }; startupMs: number | null; actions: PlanAction[]; events: number;
};

let checking: Promise<HealthReport> | null = null;

/** Recolhe, analisa e aplica as correcções seguras. Seguro de chamar várias vezes. */
export function runSelfCheck(o: { apply?: boolean } = {}): Promise<HealthReport> {
  if (checking) return checking;
  checking = (async () => {
    const now = Date.now();
    await harvest();
    await safeRun('delete from dados_app where at < ?', [now - RETENTION_DAYS * DAY]);
    await loadSafeModes();
    const events = await readAppEvents();
    const opens = await opensByModule(now);
    const modules = moduleHealth(events, now, opens);
    const undone = await load<Record<string, number>>(UNDO_KEY, {});
    const actions = planRemediation(events, safeModes(), undone, now);
    if (o.apply !== false) {
      for (const a of actions) {
        if (a.action === 'ligar_modo_seguro') {
          await setSafeMode(a.module, true, { auto: true, reason: a.reason });
          await logRemediation({ at: now, module: a.module, action: 'modo_seguro', reason: `Modo seguro ligado: ${a.reason}`, undo: null });
          const c = await clearModuleCaches(a.module);
          if (c.removed > 0) await logRemediation({ at: now + 1, module: a.module, action: 'limpar_cache', reason: `Cache limpa: ${c.removed} entradas`, undo: c.backup ? JSON.stringify(c.backup) : null });
        } else {
          await setSafeMode(a.module, false);
          await logRemediation({ at: now, module: a.module, action: 'desligar_modo_seguro', reason: `Modo seguro desligado: ${a.reason}`, undo: null });
        }
      }
    }
    const mem = memoryNow();
    const st = events.filter((e) => e.kind === 'arranque' && e.ms != null && now - e.at <= 7 * DAY).map((e) => e.ms!);
    return {
      at: now, overall: overallScore(modules, events, now), modules, screens: screenStats(events, now), versions: versionStats(events), errors: topErrors(events, now),
      memory: { availMb: mem.availRam != null ? Math.round(mem.availRam / 1048576) : null, low: mem.lowMemory }, startupMs: st.length ? Math.round(median(st)) : null,
      actions, events: events.length,
    };
  })().finally(() => { checking = null; });
  return checking;
}

let started = false;

/** Liga a recolha em tempo real (chamado uma vez pelo launcher). Primeira análise 30 s depois do arranque, depois de 6 em 6 horas. */
export function startAppHealth() {
  if (started) return;
  started = true;
  onErrorRecorded((e) => {
    (async () => {
      await insertEvents([eventFromError(e, appVersion(), perfSnapshot().screen)]);
      // Marca como já recolhido, para harvest() não o contar outra vez sem o ecrã.
      const mark = await load<number>('dados:errosAte', 0);
      if (e.at > mark) await save('dados:errosAte', e.at);
    })().catch(() => {});
  });
  let prev = perfSnapshot();
  onPerf(() => {
    const s = perfSnapshot();
    const evs: AppEvent[] = [];
    if (s.lastRenderMs != null && s.lastRenderMs !== prev.lastRenderMs && s.lastRenderMs > SLOW_SCREEN_MS) {
      evs.push({ at: Date.now(), kind: 'lento', module: s.screen.split(':')[0] || 'inicio', screen: s.screen, version: appVersion(), ms: s.lastRenderMs, sig: null });
    }
    if (s.stalls > prev.stalls) evs.push({ at: Date.now(), kind: 'bloqueio', module: s.screen.split(':')[0] || 'inicio', screen: s.screen, version: appVersion(), ms: s.worstStallMs, sig: null });
    if (s.startupMs != null && prev.startupMs == null) evs.push({ at: Date.now(), kind: 'arranque', module: 'inicio', screen: null, version: appVersion(), ms: s.startupMs, sig: null });
    prev = s;
    if (evs.length) insertEvents(evs).catch(() => {});
  });
  setTimeout(() => { runSelfCheck().catch(() => {}); }, 30_000);
  setInterval(() => { runSelfCheck().catch(() => {}); }, 6 * HOUR);
}
