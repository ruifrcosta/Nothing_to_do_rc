/*
 * Sincronização opcional da base local com o Neon (projecto FDAIE, esquema sync, db/neon/002_sync.sql).
 * Desligada por omissão: nada sai do telefone até a pessoa a ligar nas Definições e entrar com a conta
 * das Conversas. Usa o JWT dessa conta; as políticas de RLS só deixam cada pessoa ver as suas linhas.
 *
 * Regras: a escrita mais recente ganha (updated_at), apagar envia a marca deleted_at, primeiro envia
 * o que mudou no telefone e depois recebe o que mudou na nuvem desde o último número de alteração.
 * Corre ao voltar à app e de 15 em 15 minutos com a app aberta; pode ficar só por Wi-Fi.
 */
import { AppState, type AppStateStatus } from 'react-native';
import { Ponto } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { db, enqueue, markAllDirty, notifyAreas, writeDerived, writeRow } from '@nothing/core/db';
import { AREAS, SYNC_TABLES, TABLE, areaOf, decideMerge, nextCursor, toRemoteRow, type Area, type RemoteRow } from '@nothing/core/schema';
import { ChatError, currentUser, refreshSession, rpc } from './neon';

export type SyncPrefs = { enabled: boolean; wifiOnly: boolean; areas: Area[] };
export type SyncStatus = {
  lastAt: number | null; lastError: string | null; running: boolean;
  pushed: number; pulled: number; user: string | null; email: string | null; cursor: number;
};

const PREFS_KEY = 'sync:prefs';
const STATUS_KEY = 'sync:status';
export const DEFAULT_PREFS: SyncPrefs = { enabled: false, wifiOnly: true, areas: [...AREAS] };
const EMPTY: SyncStatus = { lastAt: null, lastError: null, running: false, pushed: 0, pulled: 0, user: null, email: null, cursor: 0 };
const PAGE = 400;
export const AUTO_MS = 15 * 60 * 1000;

let prefs: SyncPrefs | null = null;
let status: SyncStatus = EMPTY;
let statusLoaded = false;
const subs = new Set<(s: SyncStatus) => void>();

export async function getPrefs(): Promise<SyncPrefs> {
  if (!prefs) {
    const p = await load<Partial<SyncPrefs>>(PREFS_KEY, {});
    prefs = { ...DEFAULT_PREFS, ...p, areas: Array.isArray(p.areas) ? p.areas.filter((a) => AREAS.includes(a)) : [...AREAS] };
  }
  return prefs;
}
export async function setPrefs(patch: Partial<SyncPrefs>) {
  const before = await getPrefs();
  prefs = { ...before, ...patch };
  await save(PREFS_KEY, prefs);
  // Áreas novas: recebe tudo outra vez (a regra da escrita mais recente evita duplicados).
  const added = (patch.areas ?? []).some((a) => !before.areas.includes(a));
  if (added || (patch.enabled && !before.enabled)) await setStatus({ cursor: 0 });
  return prefs;
}

export async function getStatus(): Promise<SyncStatus> {
  if (!statusLoaded) { status = { ...EMPTY, ...(await load<Partial<SyncStatus>>(STATUS_KEY, {})), running: false }; statusLoaded = true; }
  return status;
}
async function setStatus(patch: Partial<SyncStatus>) {
  await getStatus();
  status = { ...status, ...patch };
  await save(STATUS_KEY, { ...status, running: false });
  subs.forEach((f) => f(status));
}
export function onStatus(fn: (s: SyncStatus) => void) { subs.add(fn); return () => { subs.delete(fn); }; }

/** Mensagem clara para cada falha. */
function message(e: unknown): string {
  if (e instanceof ChatError) {
    if (e.kind === 'offline') return 'Sem ligação à internet. A sincronização tenta de novo mais tarde.';
    if (e.kind === 'auth') return 'A sessão das Conversas terminou. Entre de novo para sincronizar.';
    return 'A nuvem não respondeu como esperado. Tente de novo dentro de momentos.';
  }
  return 'A base de dados do telefone falhou durante a sincronização. Tente de novo.';
}

function onWifi(): boolean | null {
  try {
    const n = (Ponto as any)?.controlState?.()?.network as string | undefined;
    if (!n || n === 'unknown') return null;
    return n === 'wifi' || n === 'ethernet';
  } catch { return null; }
}

const tablesFor = (areas: Area[]) => SYNC_TABLES.filter((t) => t === 'app_settings' || areas.includes(TABLE[t].area));

/** Envia as linhas por enviar das áreas escolhidas. */
async function push(areas: Area[]): Promise<number> {
  const d = await db();
  let sent = 0;
  for (const name of tablesFor(areas)) {
    const t = TABLE[name];
    for (let guard = 0; guard < 1000; guard++) {
      let rows = await d.getAllAsync<{ id: string; data: string; updated_at: number; deleted_at: number | null }>(
        `select id, data, updated_at, deleted_at from ${name} where dirty = 1 order by updated_at limit ${PAGE}`,
      );
      if (name === 'app_settings') rows = rows.filter((r) => { const a = areaOf(name, r.id); return a != null && areas.includes(a); });
      if (!rows.length) break;
      await rpc<number>('sync_push', { p_table: name, p_rows: rows.map((r) => toRemoteRow(t, r)) });
      // Só limpa o que não mudou entretanto.
      await enqueue(async (dd) => {
        await dd.withTransactionAsync(async () => {
          for (const r of rows) await dd.runAsync(`update ${name} set dirty = 0 where id = ? and updated_at = ?`, [r.id, r.updated_at]);
        });
      });
      sent += rows.length;
      if (rows.length < PAGE) break;
    }
  }
  return sent;
}

/** Recebe as alterações da nuvem desde o cursor e aplica-as com a regra da escrita mais recente. */
async function pull(areas: Area[], cursor: number): Promise<{ count: number; cursor: number; touched: Set<Area> }> {
  const d = await db();
  const touched = new Set<Area>();
  let count = 0;
  let cur = cursor;
  for (let guard = 0; guard < 1000; guard++) {
    const page = ((await rpc<RemoteRow[]>('sync_pull', { p_since: cur, p_limit: PAGE })) ?? []).map((r) => ({
      ...r, updated_at: Number(r.updated_at), deleted_at: r.deleted_at == null ? null : Number(r.deleted_at), seq: Number(r.seq),
    }));
    if (!page.length) break;
    await enqueue(async (dd) => {
      await dd.withTransactionAsync(async () => {
        for (const r of page) {
          const t = TABLE[r.tbl];
          const area = t ? areaOf(r.tbl, r.id) : null;
          if (!t || !area || !areas.includes(area)) continue;
          const local = await dd.getFirstAsync<{ updated_at: number; dirty: number; data: string; pos: number }>(`select updated_at, dirty, data, pos from ${t.name} where id = ?`, [r.id]);
          if (decideMerge(local, r) !== 'remote') continue;
          // A ordem das listas é deste telefone: uma linha nova vai para o fim.
          let pos = local?.pos ?? 0;
          if (t.ordered && !local) pos = ((await dd.getFirstAsync<{ p: number }>(`select coalesce(max(pos), -1) + 1 as p from ${t.name}`))?.p) ?? 0;
          let localData: unknown = null;
          try { localData = local ? JSON.parse(local.data) : null; } catch {}
          const data = t.fromRemote ? t.fromRemote(r.data, localData) : r.data;
          await writeRow(dd, t, data, pos, { updatedAt: r.updated_at, deletedAt: r.deleted_at, dirty: 0, force: true });
          await writeDerived(dd, t.name, r.deleted_at ? [] : [data], r.deleted_at ? [r.id] : []);
          touched.add(area);
          count++;
        }
      });
    });
    cur = nextCursor(page, cur);
    if (page.length < PAGE) break;
  }
  return { count, cursor: cur, touched };
}

let running: Promise<void> | null = null;

/**
 * Sincroniza agora. auto: respeita a opção só por Wi-Fi e não mostra erro de rede como falha grave.
 * Não faz nada com a sincronização desligada.
 */
export function syncNow(opts: { auto?: boolean } = {}): Promise<void> {
  if (running) return running;
  running = (async () => {
    const p = await getPrefs();
    if (!p.enabled) return;
    if (opts.auto && p.wifiOnly && onWifi() !== true) return;
    await getStatus();
    status = { ...status, running: true };
    subs.forEach((f) => f(status));
    try {
      const u = currentUser() ?? (await refreshSession());
      if (!u) { await setStatus({ lastError: 'Entre nas Conversas com a sua conta para sincronizar.' }); return; }
      let cursor = status.cursor || 0;
      // Outra conta: tudo o que está no telefone tem de ir para essa conta.
      if (status.user && status.user !== u.id) { await markAllDirty(); cursor = 0; }
      await setStatus({ user: u.id, email: u.email || null });
      const pushed = await push(p.areas);
      const r = await pull(p.areas, cursor);
      await setStatus({ lastAt: Date.now(), lastError: null, pushed, pulled: r.count, cursor: r.cursor });
      if (r.touched.size) notifyAreas(r.touched);
    } catch (e) {
      await setStatus({ lastError: message(e) });
    } finally {
      status = { ...status, running: false };
      subs.forEach((f) => f(status));
    }
  })().finally(() => { running = null; });
  return running;
}

/** Apaga tudo o que esta conta tem na nuvem e desliga a sincronização. Os dados do telefone ficam. */
export async function wipeCloud(): Promise<number> {
  const u = currentUser() ?? (await refreshSession());
  if (!u) throw new ChatError('Entre nas Conversas com a sua conta para apagar os dados na nuvem.', 'auth');
  const n = (await rpc<number>('sync_wipe')) ?? 0;
  await setPrefs({ enabled: false });
  await markAllDirty();
  await setStatus({ cursor: 0, pushed: 0, pulled: 0, lastAt: null, lastError: null });
  return Number(n) || 0;
}

/** Depois de repor uma cópia: recebe tudo outra vez na próxima sincronização. */
export const resetCursor = () => setStatus({ cursor: 0 });

// ---- automático: ao voltar à app e de 15 em 15 minutos com a app aberta

let started = false;
let timer: ReturnType<typeof setInterval> | null = null;
let lastAuto = 0;

function tick() {
  if (Date.now() - lastAuto < 60 * 1000) return;
  lastAuto = Date.now();
  syncNow({ auto: true }).catch(() => {});
}
function arm(active: boolean) {
  if (timer) { clearInterval(timer); timer = null; }
  if (active) timer = setInterval(tick, AUTO_MS);
}

/** Liga a sincronização automática (uma só vez). Sem efeito enquanto a opção estiver desligada. */
export function startAutoSync() {
  if (started) return;
  started = true;
  arm(AppState.currentState === 'active');
  AppState.addEventListener('change', (s: AppStateStatus) => {
    const active = s === 'active';
    arm(active);
    if (active) tick();
  });
  tick();
}
