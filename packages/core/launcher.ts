import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Ponto, type DeviceInfo, type InstalledApp, type Role } from '@nothing/native';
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
    markSeen(list).catch(() => {});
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
  dock = next.slice(0, 6);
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

export type HomeStyle = 'widgets' | 'grelha' | 'inteligente' | 'minimal' | 'paginas' | 'painel'
  | 'editorial' | 'colunas' | 'foco' | 'matriz' | 'periferico' | 'laterais' | 'linha' | 'mosaico';
/** Posição do relógio no ecrã inicial. */
export type ClockPos = 'topo' | 'centro' | 'fundo' | 'escondido' | 'lado';
/** Posição da barra FDAIE: no topo, em baixo, ou a flutuar sobre o conteúdo. */
export type BarPos = 'topo' | 'fundo' | 'flutuante';
/** Posição da barra de apps: em baixo, numa coluna lateral, ou escondida (desliza para cima para a ver). */
export type DockPos = 'fundo' | 'lado' | 'escondida';
export type IconSize = 'mini' | 'pequeno' | 'medio' | 'grande' | 'enorme';
/** Ordem da gaveta: alfabética, pelas mais usadas ou pelas instaladas há menos tempo. */
export type SortMode = 'az' | 'uso' | 'recentes';
export type LabelSize = 'pequeno' | 'medio' | 'grande';
export type DockBg = 'nenhum' | 'vidro' | 'cartao';
/** Cor do texto dos widgets: automática (pelo contraste) ou fixa. */
export type InkPref = 'auto' | 'claro' | 'escuro';
export type LauncherPrefs = {
  style: HomeStyle; iconSize: IconSize; columns: 0 | 4 | 5 | 6;
  /** Apps escondidas: o nome do pacote para apps instaladas, a chave da entrada (m:, d:) para o resto. */
  hidden: string[];
  labels: boolean;
  sort: SortMode;
  /** Separadores na gaveta (Todas, Telefone, NOTHING, Pastas). */
  drawerTabs: boolean;
  /** Colunas da grelha de widgets do ecrã inicial; 0 escolhe conforme o ecrã. */
  homeCols: 0 | 3 | 4 | 5 | 6;
  /** Linhas que cabem no ecrã; define a altura das células dos widgets. 0 usa células quadradas. */
  homeRows: 0 | 4 | 5 | 6 | 7 | 8;
  labelSize: LabelSize;
  /** Margem lateral das páginas, em pontos. */
  margin: number;
  /** Raio dos cantos dos widgets; 0 escolhe conforme o tamanho da célula. */
  widgetRadius: number;
  /** Transparência dos widgets em percentagem (0 opaco, 100 invisível); null segue o fundo. */
  widgetTransparency: number | null;
  widgetBlur: boolean;
  widgetInk: InkPref;
  /** Quantas apps mostra a barra inferior e o fundo da barra. */
  dockCount: number;
  dockBg: DockBg;
  /** Posições do relógio, da barra FDAIE e da barra de apps (opcionais nas cópias antigas). */
  clockPos?: ClockPos;
  barPos?: BarPos;
  dockPos?: DockPos;
};
export const DEFAULT_PREFS: LauncherPrefs = {
  style: 'widgets', iconSize: 'medio', columns: 0, hidden: [], labels: true, sort: 'az', drawerTabs: true, homeCols: 0,
  homeRows: 0, labelSize: 'medio', margin: 20, widgetRadius: 0, widgetTransparency: null, widgetBlur: false, widgetInk: 'auto', dockCount: 5, dockBg: 'nenhum',
  clockPos: 'topo', barPos: 'topo', dockPos: 'fundo',
};
export const LABEL_PX: Record<LabelSize, number> = { pequeno: 11, medio: 12, grande: 14 };
export const ICON_SCALE: Record<IconSize, number> = { mini: 0.42, pequeno: 0.5, medio: 0.62, grande: 0.74, enorme: 0.86 };
let prefs: LauncherPrefs | null = null;
const prefListeners = new Set<(p: LauncherPrefs) => void>();
/** Preferências já lidas (ou as de origem), para componentes que não podem esperar. */
export const prefsNow = () => prefs ?? DEFAULT_PREFS;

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

// ---- gaveta: pastas, duplicados e ordem

/** Chaves estáveis das entradas da gaveta. */
export const appKey = (a: { package: string; activity?: string | null }) => `a:${a.package}/${a.activity ?? ''}`;
export const moduleKey = (id: string) => `m:${id}`;
export const dupKey = (id: string) => `d:${id}`;
export const folderKey = (id: string) => `f:${id}`;

export type FolderColor = 'neutra' | 'escura' | 'destaque' | 'laranja' | 'verde' | 'azul' | 'violeta' | 'amarelo' | 'rosa' | 'ciano';
export type Folder = { id: string; name: string; color: FolderColor; items: string[] };
/** Segunda entrada da mesma app, com nome próprio. target é a chave da app (a:) ou do módulo (m:). */
export type Duplicate = { id: string; target: string; label: string };
export type DrawerData = { folders: Folder[]; dups: Duplicate[] };

const EMPTY_DRAWER: DrawerData = { folders: [], dups: [] };
let drawer: DrawerData | null = null;
const drawerListeners = new Set<(d: DrawerData) => void>();
let uid = 0;
const newId = () => `${Date.now().toString(36)}${(uid++).toString(36)}`;

export async function getDrawer(): Promise<DrawerData> {
  if (!drawer) {
    const saved = await load<Partial<DrawerData> | null>('launcher:drawer', null);
    drawer = { folders: Array.isArray(saved?.folders) ? saved!.folders! : [], dups: Array.isArray(saved?.dups) ? saved!.dups! : [] };
  }
  return drawer;
}

async function setDrawer(next: DrawerData) {
  // Uma pasta com menos de duas apps deixa de fazer sentido: desfaz-se e a app volta à gaveta.
  drawer = { folders: next.folders.filter((f) => f.items.length > 1), dups: next.dups };
  await save('launcher:drawer', drawer);
  drawerListeners.forEach((l) => l(drawer!));
}

/** Substitui pastas e atalhos de uma vez (importação de configuração). */
export async function replaceDrawer(next: Partial<DrawerData>) {
  await setDrawer({ folders: Array.isArray(next.folders) ? next.folders : [], dups: Array.isArray(next.dups) ? next.dups : [] });
}

export function useDrawer() {
  const [d, setD] = useState<DrawerData>(drawer ?? EMPTY_DRAWER);
  useEffect(() => {
    drawerListeners.add(setD);
    getDrawer().then(setD);
    return () => { drawerListeners.delete(setD); };
  }, []);
  return d;
}

/** Cria uma pasta com as entradas dadas (tiradas de outras pastas) e devolve o seu id. */
export async function createFolder(keys: string[], name = 'Pasta'): Promise<string> {
  const d = await getDrawer();
  const id = newId();
  const items = [...new Set(keys)];
  const folders = d.folders.map((f) => ({ ...f, items: f.items.filter((k) => !items.includes(k)) }));
  await setDrawer({ ...d, folders: [...folders, { id, name, color: 'neutra', items }] });
  return id;
}

export async function addToFolder(folderId: string, key: string) {
  const d = await getDrawer();
  await setDrawer({ ...d, folders: d.folders.map((f) => (f.id === folderId ? { ...f, items: f.items.includes(key) ? f.items : [...f.items, key] } : { ...f, items: f.items.filter((k) => k !== key) })) });
}

export async function removeFromFolder(folderId: string, key: string) {
  const d = await getDrawer();
  await setDrawer({ ...d, folders: d.folders.map((f) => (f.id === folderId ? { ...f, items: f.items.filter((k) => k !== key) } : f)) });
}

export async function updateFolder(folderId: string, patch: Partial<Pick<Folder, 'name' | 'color'>>) {
  const d = await getDrawer();
  await setDrawer({ ...d, folders: d.folders.map((f) => (f.id === folderId ? { ...f, ...patch, name: (patch.name ?? f.name).trim() || 'Pasta' } : f)) });
}

/** Desfaz a pasta: as apps voltam à gaveta, nada é desinstalado. */
export async function deleteFolder(folderId: string) {
  const d = await getDrawer();
  await setDrawer({ ...d, folders: d.folders.filter((f) => f.id !== folderId) });
}

export async function duplicateEntry(target: string, label: string): Promise<string> {
  const d = await getDrawer();
  const id = newId();
  await setDrawer({ ...d, dups: [...d.dups, { id, target, label: label.trim() || 'Atalho' }] });
  return id;
}

export async function renameDuplicate(id: string, label: string) {
  const d = await getDrawer();
  await setDrawer({ ...d, dups: d.dups.map((x) => (x.id === id ? { ...x, label: label.trim() || x.label } : x)) });
}

export async function removeDuplicate(id: string) {
  const d = await getDrawer();
  const key = dupKey(id);
  await setDrawer({ folders: d.folders.map((f) => ({ ...f, items: f.items.filter((k) => k !== key) })), dups: d.dups.filter((x) => x.id !== id) });
  const p = await getPrefs();
  if (p.hidden.includes(key)) await setPrefs({ hidden: p.hidden.filter((x) => x !== key) });
}

/**
 * Quando o NOTHING viu cada app pela primeira vez, para a ordem "Instaladas recentemente".
 * O Android não dá a data de instalação a esta lista; na primeira leitura todas ficam com 0.
 */
let seen: Record<string, number> | null = null;
const seenListeners = new Set<(s: Record<string, number>) => void>();
async function markSeen(list: InstalledApp[]) {
  if (!seen) seen = await load<Record<string, number>>('launcher:seen', {});
  const first = Object.keys(seen).length === 0;
  let changed = false;
  const now = Date.now();
  for (const a of list) if (!(a.package in seen)) { seen[a.package] = first ? 0 : now; changed = true; }
  if (!changed) return;
  const next = { ...seen };
  seen = next;
  save('launcher:seen', next);
  seenListeners.forEach((l) => l(next));
}

export function useSeen() {
  const [s, setS] = useState<Record<string, number>>(seen ?? {});
  useEffect(() => {
    seenListeners.add(setS);
    if (!seen) load<Record<string, number>>('launcher:seen', {}).then((v) => { seen = seen ?? v; setS(seen); });
    return () => { seenListeners.delete(setS); };
  }, []);
  return s;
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
