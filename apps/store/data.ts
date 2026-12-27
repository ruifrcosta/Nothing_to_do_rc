import { useEffect, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { Ponto, PontoStore } from '@nothing/native';
import { refreshApps } from '@nothing/core/launcher';
import { load, save } from '@nothing/core/storage';
import {
  DEFAULT_FILTERS, REPOS, fileUrl, isStale, mergeRepos, parseDetails, parseList,
  type Filters, type InstalledInfo, type RepoId, type StoreApp, type StoreDetails,
} from './logic';

/** Ponte nativa da Store; null fora do Android ou numa versão antiga da app instalada. */
export const storeNative = () => (PontoStore && typeof PontoStore.storeRefresh === 'function' ? PontoStore : null);
export const storeAvailable = () => !!storeNative();

// ---------- preferências

export type StorePrefs = Filters & { repos: RepoId[] };
const PREFS_KEY = 'store:prefs';
const DEFAULT_PREFS: StorePrefs = { ...DEFAULT_FILTERS, repos: REPOS.filter((r) => r.byDefault).map((r) => r.id) };
let prefs: StorePrefs | null = null;
const prefSubs = new Set<(p: StorePrefs) => void>();

export async function getStorePrefs(): Promise<StorePrefs> {
  if (!prefs) {
    const saved = await load<Partial<StorePrefs> | null>(PREFS_KEY, null);
    const repos = Array.isArray(saved?.repos) ? saved!.repos.filter((r): r is RepoId => REPOS.some((x) => x.id === r)) : DEFAULT_PREFS.repos;
    prefs = { ...DEFAULT_PREFS, ...(saved ?? {}), repos: repos.length ? repos : ['fdroid'] };
  }
  return prefs;
}
export async function setStorePrefs(patch: Partial<StorePrefs>) {
  const next = { ...(await getStorePrefs()), ...patch };
  prefs = next;
  await save(PREFS_KEY, next);
  prefSubs.forEach((f) => f(next));
  if (patch.repos) { catalog = null; notify(); }
}
export function useStorePrefs() {
  const [p, setP] = useState<StorePrefs>(prefs ?? DEFAULT_PREFS);
  useEffect(() => {
    let live = true;
    getStorePrefs().then((v) => { if (live) setP(v); });
    prefSubs.add(setP);
    return () => { live = false; prefSubs.delete(setP); };
  }, []);
  return p;
}

// ---------- catálogo (lista leve em memória)

export type Catalog = { apps: StoreApp[]; alternatives: Map<string, StoreApp[]>; updatedAt: number; repos: RepoId[] };
export type CatalogState =
  | { status: 'unavailable' }
  | { status: 'loading'; bytes: number; apps: number; first: boolean }
  | { status: 'ready'; catalog: Catalog; refreshing: boolean; error: string | null }
  | { status: 'error'; message: string };

let catalog: Catalog | null = null;
let state: CatalogState = { status: 'loading', bytes: 0, apps: 0, first: true };
const subs = new Set<(s: CatalogState) => void>();
let running: Promise<void> | null = null;

function set(s: CatalogState) { state = s; subs.forEach((f) => f(s)); }
function notify() { if (catalog) set({ status: 'ready', catalog, refreshing: !!running, error: null }); }

async function readList(repo: RepoId): Promise<StoreApp[] | null> {
  const n = storeNative();
  const info = n?.storeInfo?.(repo);
  if (!info?.path) return null;
  try {
    const text = await FileSystem.readAsStringAsync(`file://${info.path}`);
    return parseList(text, repo);
  } catch {
    return null;
  }
}

async function buildCatalog(repos: RepoId[]): Promise<Catalog | null> {
  const n = storeNative();
  const lists: StoreApp[][] = [];
  let updatedAt = Date.now();
  for (const r of repos) {
    const list = await readList(r);
    if (list?.length) {
      lists.push(list);
      updatedAt = Math.min(updatedAt, n?.storeInfo?.(r).updatedAt || 0);
    }
  }
  if (!lists.length) return null;
  const merged = mergeRepos(lists);
  return { ...merged, updatedAt, repos };
}

function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'origem') return 'Este repositório não é permitido.';
  return 'Não foi possível actualizar a lista de apps. Verifique a ligação e tente de novo.';
}

/** Carrega a lista guardada e actualiza-a em segundo plano quando tem mais de um dia (ou quando se pede). */
export function loadCatalog(force = false): Promise<void> {
  const n = storeNative();
  if (!n) { set({ status: 'unavailable' }); return Promise.resolve(); }
  if (running) return running;
  running = (async () => {
    const p = await getStorePrefs();
    if (!catalog || catalog.repos.join() !== p.repos.join()) catalog = await buildCatalog(p.repos);
    if (catalog) set({ status: 'ready', catalog, refreshing: true, error: null });
    const stale = p.repos.filter((r) => force || isStale(n.storeInfo?.(r).updatedAt ?? 0) || !n.storeInfo?.(r).path);
    let error: string | null = null;
    if (stale.length) {
      const poll = setInterval(() => {
        const st = n.storeRefreshState?.();
        if (st && !catalog) set({ status: 'loading', bytes: st.bytes, apps: st.apps, first: true });
      }, 500);
      try {
        for (const r of stale) {
          const repo = REPOS.find((x) => x.id === r);
          if (!repo) continue;
          try { await n.storeRefresh!(r, repo.base, force); } catch (e) { error = errorText(e); }
        }
      } finally {
        clearInterval(poll);
      }
      const fresh = await buildCatalog(p.repos);
      if (fresh) catalog = fresh;
    }
    if (catalog) set({ status: 'ready', catalog, refreshing: false, error });
    else set({ status: 'error', message: error ?? 'A lista de apps ainda não foi descarregada. Verifique a ligação e tente de novo.' });
  })().finally(() => { running = null; });
  return running;
}

export function useCatalog() {
  const [s, setS] = useState<CatalogState>(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    if (!catalog && !running) loadCatalog().catch(() => {});
    return () => { subs.delete(setS); };
  }, []);
  return s;
}

export const catalogNow = () => catalog;

// ---------- detalhes de uma app

const detailCache = new Map<string, StoreDetails>();
export async function loadDetails(app: StoreApp): Promise<StoreDetails | null> {
  const key = `${app.repo}:${app.p}`;
  const hit = detailCache.get(key);
  if (hit) return hit;
  const n = storeNative();
  if (!n?.storeDetails || !app.ol) return null;
  try {
    const d = parseDetails(await n.storeDetails(app.repo, app.o, app.ol));
    if (d) detailCache.set(key, d);
    return d;
  } catch {
    return null;
  }
}

export const iconUrl = (a: StoreApp) => fileUrl(a.repo, a.i);
export const apkUrl = (a: StoreApp) => fileUrl(a.repo, a.f);

// ---------- apps instaladas

let installed: Record<string, InstalledInfo> = {};
const instSubs = new Set<(m: Record<string, InstalledInfo>) => void>();
const STORE_INSTALLED = 'store:installedByStore';

/** Lê a versão e a assinatura das apps instaladas que existem no catálogo. */
export async function refreshInstalled(): Promise<Record<string, InstalledInfo>> {
  const n = storeNative();
  const c = catalog;
  if (!n?.storeInstalled || !c) return installed;
  try {
    const launchable = (await refreshApps()).map((a) => a.package);
    const extra = await load<string[]>(STORE_INSTALLED, []);
    const known = new Set(c.alternatives.keys());
    const pkgs = [...new Set([...launchable, ...extra])].filter((p) => known.has(p));
    installed = pkgs.length ? await n.storeInstalled(pkgs) : {};
  } catch {}
  instSubs.forEach((f) => f(installed));
  return installed;
}

export async function rememberInstalled(pkg: string) {
  const list = await load<string[]>(STORE_INSTALLED, []);
  if (!list.includes(pkg)) await save(STORE_INSTALLED, [...list, pkg].slice(-500));
}

export function useInstalled() {
  const [m, setM] = useState(installed);
  useEffect(() => {
    instSubs.add(setM);
    return () => { instSubs.delete(setM); };
  }, []);
  return m;
}

// ---------- instalação

export type InstallView = { state: string; progress: number; error: string | null; pkg: string };
const IDLE: InstallView = { state: 'idle', progress: -1, error: null, pkg: '' };

function readInstall(): InstallView {
  const st = storeNative()?.storeState?.();
  return st ? { state: st.state, progress: st.progress, error: st.error, pkg: st.package } : IDLE;
}

/** Estado da instalação em curso, lido enquanto há algo a acontecer. */
export function useInstallState(pkg: string | null) {
  const [v, setV] = useState<InstallView>(readInstall);
  useEffect(() => {
    let last = '';
    const tick = () => {
      const now = readInstall();
      const sig = `${now.state}|${now.progress}|${now.error}|${now.pkg}`;
      if (sig !== last) {
        last = sig;
        setV(now);
        if (now.state === 'done' && now.pkg) { rememberInstalled(now.pkg); refreshInstalled(); }
      }
    };
    tick();
    const t = setInterval(tick, 400);
    return () => clearInterval(t);
  }, [pkg]);
  return v;
}

export type StartResult = 'started' | 'permission' | 'busy' | 'unavailable' | 'error';
export function startInstall(app: StoreApp): StartResult {
  const n = storeNative();
  const url = apkUrl(app);
  if (!n?.storeInstall || !url) return 'unavailable';
  try { n.storeResetState?.(); } catch {}
  const ok = n.storeInstall(url, app.h, app.p);
  if (ok) return 'started';
  const st = n.storeState?.();
  if (st?.state === 'permission') return 'permission';
  if (st && ['downloading', 'verifying', 'installing', 'confirm'].includes(st.state)) return 'busy';
  return 'error';
}

export const cancelInstall = () => { try { storeNative()?.storeCancel?.(); } catch {} };
export const confirmInstall = () => { try { return !!storeNative()?.storeConfirm?.(); } catch { return false; } };
export const canConfirmInstall = () => { try { return typeof storeNative()?.storeConfirm === 'function'; } catch { return false; } };
export const openInstallPermission = () => { try { Ponto?.openInstallPermission(); } catch {} };
export const openApp = (pkg: string) => { try { return !!Ponto?.openApp(pkg); } catch { return false; } };
export const uninstallApp = (pkg: string) => { try { return !!Ponto?.uninstallApp(pkg); } catch { return false; } };
