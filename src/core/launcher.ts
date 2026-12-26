import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Ponto, type DeviceInfo, type InstalledApp, type Role } from '../../modules/ponto';
import { load, save } from './storage';
import { track } from './usage';

/**
 * O NOTHING como ecrã inicial: apps instaladas, barra inferior e preferências.
 * Só funciona na app Android; noutras plataformas as listas ficam vazias.
 */

export type DockItem = { kind: 'app'; package: string; activity?: string } | { kind: 'module'; id: string };

let apps: InstalledApp[] | null = null;
let mono: boolean | null = null;
let dock: DockItem[] | null = null;
let isDefault = false;
const appListeners = new Set<(a: InstalledApp[]) => void>();
const dockListeners = new Set<(d: DockItem[]) => void>();
const defaultListeners = new Set<(v: boolean) => void>();
let watching = false;

export const launcherAvailable = () => !!Ponto;

/**
 * Huawei e Honor da versão chinesa (modelos terminados em AL00, TL00, AN00, CL00, DL00, BD00, por exemplo o Mate 60 ALN-AL00).
 * Desde o EMUI 9, a Huawei bloqueia na China a escolha de outro ecrã inicial; o HarmonyOS 4 chinês mantém o bloqueio.
 */
export function isHuaweiChina(d = device()) {
  return !!d?.isHuawei && /-(A|T|C|D|B)[A-Z]\d{2}$/i.test(d.model ?? '');
}

export function device(): DeviceInfo | null {
  try {
    return Ponto?.device() ?? null;
  } catch {
    return null;
  }
}

/** Nome da loja que o aparelho tem: Play Store ou, numa Huawei sem Google, AppGallery. */
export function storeName(): string {
  const d = device();
  if (d && !d.hasPlayStore && d.hasAppGallery) return 'AppGallery';
  return 'Play Store';
}

export async function getMono(): Promise<boolean> {
  if (mono === null) mono = await load('launcher:mono', true);
  return mono;
}

export async function setMono(v: boolean) {
  mono = v;
  await save('launcher:mono', v);
  await refreshApps();
}

export async function refreshApps(): Promise<InstalledApp[]> {
  if (!Ponto) return [];
  try {
    try { Ponto.appsChanged(); } catch {}
    const list = await Ponto.listApps(await getMono());
    apps = list;
    appListeners.forEach((l) => l(list));
    return list;
  } catch {
    return apps ?? [];
  }
}

function checkDefault() {
  if (!Ponto) return;
  try {
    isDefault = Ponto.isDefaultLauncher();
  } catch {
    isDefault = false;
  }
  defaultListeners.forEach((l) => l(isDefault));
}

function watch() {
  if (watching || !Ponto) return;
  watching = true;
  checkDefault();
  // Ao voltar ao NOTHING, a lista reflecte apps instaladas ou removidas entretanto.
  AppState.addEventListener('change', (s) => {
    if (s === 'active') {
      // Só relê a lista quando o Android avisou de uma app instalada, removida ou actualizada.
      let changed = true;
      try { changed = Ponto!.appsChanged(); } catch {}
      if (changed) refreshApps();
      checkDefault();
    }
  });
}

export function isDefaultLauncher() {
  watch();
  return isDefault;
}

export function useInstalledApps() {
  const [list, setList] = useState<InstalledApp[]>(apps ?? []);
  const [loading, setLoading] = useState(!apps && !!Ponto);
  useEffect(() => {
    watch();
    appListeners.add(setList);
    if (!apps) refreshApps().finally(() => setLoading(false));
    return () => {
      appListeners.delete(setList);
    };
  }, []);
  return { apps: list, loading };
}

export function useIsDefaultLauncher() {
  const [v, setV] = useState(isDefault);
  useEffect(() => {
    watch();
    defaultListeners.add(setV);
    checkDefault();
    return () => {
      defaultListeners.delete(setV);
    };
  }, []);
  return v;
}

async function defaultDock(): Promise<DockItem[]> {
  if (!Ponto) return [{ kind: 'module', id: 'music' }, { kind: 'module', id: 'assistant' }];
  let roles: Record<Role, string | null> = { phone: null, messages: null, camera: null, browser: null };
  try {
    roles = Ponto.defaultApps();
  } catch {}
  const items = (['phone', 'messages', 'camera', 'browser'] as Role[])
    .map((r) => roles[r])
    .filter((p): p is string => !!p)
    .map((p) => ({ kind: 'app', package: p }) as DockItem);
  return items.length ? items : [{ kind: 'module', id: 'music' }];
}

export async function getDock(): Promise<DockItem[]> {
  if (!dock) {
    const saved = await load<DockItem[] | null>('launcher:dock', null);
    dock = saved ?? (await defaultDock());
  }
  return dock;
}

export async function setDock(next: DockItem[]) {
  dock = next.slice(0, 5);
  await save('launcher:dock', dock);
  dockListeners.forEach((l) => l(dock!));
}

export const sameItem = (a: DockItem, b: DockItem) =>
  a.kind === b.kind && (a.kind === 'module' ? a.id === (b as any).id : a.package === (b as any).package);

export async function toggleDock(item: DockItem) {
  const cur = await getDock();
  await setDock(cur.some((x) => sameItem(x, item)) ? cur.filter((x) => !sameItem(x, item)) : [...cur, item]);
}

export function useDock() {
  const [d, setD] = useState<DockItem[]>(dock ?? []);
  useEffect(() => {
    dockListeners.add(setD);
    getDock().then(setD);
    return () => {
      dockListeners.delete(setD);
    };
  }, []);
  return d;
}

export function openInstalled(a: Pick<InstalledApp, 'package'> & { activity?: string | null }) {
  track(`app:${a.package}`);
  return Ponto?.launchApp(a.package, a.activity ?? null) ?? false;
}

// ---- preferências do ecrã inicial

export type HomeStyle = 'widgets' | 'grelha' | 'inteligente' | 'minimal' | 'paginas' | 'painel';
export type IconSize = 'pequeno' | 'medio' | 'grande';
export type LauncherPrefs = { style: HomeStyle; iconSize: IconSize; columns: 0 | 4 | 5 | 6; hidden: string[]; labels: boolean };
const DEFAULT_PREFS: LauncherPrefs = { style: 'widgets', iconSize: 'medio', columns: 0, hidden: [], labels: true };
let prefs: LauncherPrefs | null = null;
const prefListeners = new Set<(p: LauncherPrefs) => void>();

export async function getPrefs() {
  if (!prefs) prefs = { ...DEFAULT_PREFS, ...(await load<Partial<LauncherPrefs>>('launcher:prefs', {})) };
  return prefs;
}

export async function setPrefs(patch: Partial<LauncherPrefs>) {
  prefs = { ...(await getPrefs()), ...patch };
  await save('launcher:prefs', prefs);
  prefListeners.forEach((l) => l(prefs!));
}

export async function toggleHidden(pkg: string) {
  const p = await getPrefs();
  await setPrefs({ hidden: p.hidden.includes(pkg) ? p.hidden.filter((x) => x !== pkg) : [...p.hidden, pkg] });
}

export function usePrefs() {
  const [p, setP] = useState<LauncherPrefs>(prefs ?? DEFAULT_PREFS);
  useEffect(() => {
    prefListeners.add(setP);
    getPrefs().then(setP);
    return () => {
      prefListeners.delete(setP);
    };
  }, []);
  return p;
}

export function openAppInfo(pkg: string) {
  return Ponto?.openAppInfo(pkg) ?? false;
}

export function uninstall(pkg: string) {
  return Ponto?.uninstallApp(pkg) ?? false;
}

/**
 * Tornar o NOTHING o ecrã inicial. Primeiro o pedido oficial do Android (janela do sistema);
 * se o aparelho não o mostrar, abre as apps predefinidas, onde se escolhe o ecrã inicial.
 */
export function openHomeSettings(): 'held' | 'requested' | 'settings' | 'none' {
  if (!Ponto) return 'none';
  let r: string = 'unsupported';
  try { r = Ponto.requestHomeRole(); } catch {}
  if (r === 'held') { checkDefault(); return 'held'; }
  if (r === 'requested') return 'requested';
  try { if (Ponto.openDefaultAppsSettings()) return 'settings'; } catch {}
  return Ponto.openHomeSettings() ? 'settings' : 'none';
}

export function currentHome() {
  try { return Ponto?.currentHomePackage() ?? null; } catch { return null; }
}

/** Remove acentos para a pesquisa encontrar "musica" e "Música". */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
