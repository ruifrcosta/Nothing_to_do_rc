import { Linking, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { load, save } from '@nothing/core/storage';
import { ACCENTS, themeControl, type AccentName, type ThemePref } from '@nothing/core/theme';
import {
  DEFAULT_PREFS, getDock, getDrawer, getMono, getPrefs, replaceDrawer, setDock, setMono, setPrefs, type DockItem, type LauncherPrefs,
} from '@nothing/core/launcher';
import { getWall, setWall, type WallPrefs } from '@nothing/core/wallpaper';
import { LOCK_STYLES, getLockLook, lockEnabled, setLockEnabled, setLockLook, type LockLook } from '../system';
import { ICON_STYLES, getIconPrefs, setIconPrefs } from '@nothing/ui/themedIcons';
import { getMotionQuality, setMotionQuality, type MotionQuality } from '@nothing/ui/motion';
import { setBlur, setHaptics } from '@nothing/ui/componentes';
import { getPageGrids, getPages, setPageGrids, setPages, validPages } from './widgets';
import { LAYOUTS } from './ecra/disposicoes';
import { getActiveProfile, getProfiles, replaceProfiles, type Profile } from './profiles';

/*
 * Exportar e importar a configuração do NOTHING num só ficheiro JSON.
 * Vai no ficheiro: aparência, ecrã inicial, widgets e páginas, barra inferior, pastas e atalhos da gaveta,
 * ícones, cores dos widgets, aspecto do bloqueio, ambientes, animações, vibração, desfocagem e preferências de leitura.
 * Não vai: notas, carteira, conversas, tarefas, histórico, contas, chaves, nem as imagens de fundo (ficam no telefone).
 */

export const CONFIG_VERSION = 2;

type KeyDef = { key: string; label: string; valid: (v: any) => boolean; describe: (v: any) => string };

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const themeName = (t: ThemePref) => (t === 'dark' ? 'Escuro' : t === 'light' ? 'Claro' : 'Automático');
export const accentName = (a: string) => (a === 'indigo' ? 'Índigo' : a ? a[0].toUpperCase() + a.slice(1) : '');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const STYLE_NAMES: Record<string, string> = Object.fromEntries(LAYOUTS.map((l) => [l.id, l.label]));
const MOTION_NAMES: Record<MotionQuality, string> = { auto: 'Automática', completa: 'Completa', reduzida: 'Reduzida', desligada: 'Desligada' };

const validDock = (v: unknown) => Array.isArray(v) && v.every((d) => isObj(d) && ((d.kind === 'app' && typeof d.package === 'string') || (d.kind === 'module' && typeof d.id === 'string')));
const validProfiles = (v: unknown) => Array.isArray(v) && v.every((p) => isObj(p) && typeof p.id === 'string' && typeof p.name === 'string' && isObj(p.setup));

/** Chaves que entram no ficheiro, com validação e descrição para a pré-visualização. */
export const CONFIG_KEYS: KeyDef[] = [
  { key: 'theme', label: 'Modo claro ou escuro', valid: (v) => v === 'system' || v === 'light' || v === 'dark', describe: themeName },
  { key: 'accent', label: 'Cor de destaque', valid: (v) => typeof v === 'string' && v in ACCENTS, describe: accentName },
  { key: 'tema:estilo', label: 'Tema', valid: (v) => v === null || typeof v === 'string', describe: (v) => v ?? 'De origem' },
  { key: 'tema:destaque', label: 'Cor de destaque livre', valid: (v) => v === null || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)), describe: (v) => v ?? 'A do tema' },
  { key: 'home:pagegrids', label: 'Grelha de cada página', valid: (v) => Array.isArray(v) && v.every((g) => g === null || ['auto', '4x6', '5x7', '6x8'].includes(g)), describe: (v: unknown[]) => `${v.filter(Boolean).length} páginas com grelha própria` },
  { key: 'theme:ready', label: 'Tema pronto', valid: (v) => v === null || typeof v === 'string', describe: (v) => v ?? 'Nenhum' },
  {
    key: 'launcher:prefs', label: 'Ecrã inicial, grelha e gaveta', valid: (v) => isObj(v) && (v.hidden === undefined || Array.isArray(v.hidden)),
    describe: (v: LauncherPrefs) => `estilo ${STYLE_NAMES[v.style] ?? v.style}, ${v.homeCols ? `${v.homeCols} colunas` : 'colunas automáticas'}, ${plural(v.hidden?.length ?? 0, 'app escondida', 'apps escondidas')}`,
  },
  { key: 'home:pages', label: 'Páginas e widgets', valid: validPages, describe: (v: any[][]) => `${plural(v.length, 'página', 'páginas')}, ${plural(v.reduce((n, p) => n + p.length, 0), 'widget', 'widgets')}` },
  { key: 'launcher:dock', label: 'Barra inferior', valid: validDock, describe: (v: DockItem[]) => plural(v.length, 'app', 'apps') },
  { key: 'launcher:drawer', label: 'Pastas e atalhos da gaveta', valid: (v) => isObj(v) && Array.isArray(v.folders) && Array.isArray(v.dups), describe: (v) => `${plural(v.folders.length, 'pasta', 'pastas')}, ${plural(v.dups.length, 'atalho', 'atalhos')}` },
  { key: 'launcher:mono', label: 'Ícones em cinzento', valid: (v) => typeof v === 'boolean', describe: (v) => (v ? 'Sim' : 'Não') },
  { key: 'icons:prefs', label: 'Estilo dos ícones', valid: (v) => isObj(v) && ICON_STYLES.some((s) => s.id === v.style), describe: (v) => ICON_STYLES.find((s) => s.id === v.style)?.label ?? v.style },
  { key: 'wallpaper', label: 'Cores dos widgets sobre o fundo', valid: isObj, describe: (v: WallPrefs) => `${v.mode === 'manual' ? 'Manual' : 'Automático'}, escurecer ${Math.round((v.dim ?? 0) * 100)}%` },
  { key: 'lock:look', label: 'Aspecto do bloqueio', valid: (v) => isObj(v) && LOCK_STYLES.some((s) => s.id === v.style), describe: (v: LockLook) => LOCK_STYLES.find((s) => s.id === v.style)?.name ?? v.style },
  { key: 'lock:enabled', label: 'Bloqueio dinâmico', valid: (v) => typeof v === 'boolean', describe: (v) => (v ? 'Ligado' : 'Desligado') },
  { key: 'profiles:list', label: 'Ambientes', valid: validProfiles, describe: (v: Profile[]) => (v.length ? `${plural(v.length, 'ambiente', 'ambientes')}: ${v.map((p) => p.name).join(', ')}` : 'Nenhum') },
  { key: 'motion', label: 'Qualidade das animações', valid: (v) => ['auto', 'completa', 'reduzida', 'desligada', 'completas', 'reduzidas'].includes(v), describe: (v) => MOTION_NAMES[v as MotionQuality] ?? v },
  { key: 'haptics', label: 'Vibração ao tocar', valid: (v) => typeof v === 'boolean', describe: (v) => (v ? 'Ligada' : 'Desligada') },
  { key: 'blur', label: 'Desfocagem', valid: (v) => typeof v === 'boolean', describe: (v) => (v ? 'Ligada' : 'Desligada') },
  { key: 'reader:prefs', label: 'Preferências de leitura', valid: isObj, describe: () => 'Tema, tamanho e tipo de letra' },
];
const DEF = new Map(CONFIG_KEYS.map((d) => [d.key, d]));

/** O que vai no ficheiro, para mostrar antes de exportar. */
export const INCLUDED = ['Aparência e cor de destaque', 'Ecrã inicial, grelha, widgets e páginas', 'Barra inferior, pastas, atalhos e apps escondidas', 'Ícones e cores dos widgets', 'Aspecto do bloqueio', 'Ambientes', 'Animações, vibração, desfocagem e leitura'];
export const EXCLUDED = 'Não vão notas, carteira, conversas, tarefas, histórico, contas, chaves de API nem as imagens de fundo.';

/** Retira caminhos de imagens do telefone (não servem noutro aparelho e podem ser fotografias pessoais). */
function stripProfiles(list: Profile[]): Profile[] {
  return list.map((p) => ({ ...p, setup: { ...p.setup, wallUri: null, lockUri: null } }));
}

/** Valor actual de uma chave, lido das mesmas fontes que a app usa. */
async function readCurrent(key: string): Promise<unknown> {
  switch (key) {
    case 'launcher:prefs': return { ...(await getPrefs()) };
    case 'home:pages': return getPages();
    case 'home:pagegrids': return [...getPageGrids()];
    case 'launcher:dock': return getDock();
    case 'launcher:drawer': return getDrawer();
    case 'launcher:mono': return getMono();
    case 'icons:prefs': return { ...getIconPrefs() };
    case 'wallpaper': return { ...(await getWall()) };
    case 'lock:look': return getLockLook();
    case 'lock:enabled': return lockEnabled();
    case 'profiles:list': return getProfiles();
    case 'motion': return getMotionQuality();
    case 'theme': return load<ThemePref>('theme', 'system');
    case 'accent': return load<AccentName>('accent', 'vermelho');
    case 'haptics': return load<boolean>('haptics', true);
    case 'blur': return load<boolean>('blur', true);
    default: return load<unknown>(key, null);
  }
}

export type ConfigFile = { app: 'NOTHING'; kind: 'configuracao'; version: number; at: string; includes: string[]; data: Record<string, unknown> };

export async function buildConfig(): Promise<ConfigFile> {
  const data: Record<string, unknown> = {};
  for (const d of CONFIG_KEYS) {
    let v = await readCurrent(d.key);
    if (v === null || v === undefined) continue;
    if (d.key === 'profiles:list') v = stripProfiles(v as Profile[]);
    if (d.key === 'wallpaper') v = { ...(v as WallPrefs), analysis: null };
    data[d.key] = v;
  }
  return { app: 'NOTHING', kind: 'configuracao', version: CONFIG_VERSION, at: new Date().toISOString(), includes: INCLUDED, data };
}

const DIR = `${FileSystem.documentDirectory ?? ''}configuracoes/`;
const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };

/** Grava o ficheiro na pasta de documentos da app e devolve o nome. */
export async function saveConfigFile(): Promise<string> {
  if (!FileSystem.documentDirectory) throw new Error('sem pasta');
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
  const name = `nothing-configuracao-${stamp()}.json`;
  await FileSystem.writeAsStringAsync(DIR + name, JSON.stringify(await buildConfig(), null, 2));
  return name;
}

export async function listConfigFiles(): Promise<string[]> {
  if (!FileSystem.documentDirectory) return [];
  try { return (await FileSystem.readDirectoryAsync(DIR)).filter((f) => f.endsWith('.json')).sort().reverse(); } catch { return []; }
}
export const readConfigFile = (name: string) => FileSystem.readAsStringAsync(DIR + name);
export const deleteConfigFile = (name: string) => FileSystem.deleteAsync(DIR + name, { idempotent: true });

/** Partilha o JSON como texto (Drive, email, mensagens). */
export async function shareConfig(text?: string) {
  const body = text ?? JSON.stringify(await buildConfig());
  await Share.share({ message: body, title: 'Configuração do NOTHING' });
}

// ---- importar

export type Change = { key: string; label: string; from: string; to: string };
export type Parsed = { data: Record<string, unknown>; changes: Change[]; ignored: number; version: number; at: string | null };

/** Valida o texto: aplicação, versão e chaves. Aceita também as cópias antigas (versão 1). */
export async function parseConfig(text: string): Promise<Parsed> {
  let j: any;
  try { j = JSON.parse(text.trim()); } catch { throw new Error('O texto não é JSON válido. Confirme que copiou o ficheiro inteiro.'); }
  if (!isObj(j) || j.app !== 'NOTHING' || !isObj(j.data)) throw new Error('Este ficheiro não é uma configuração do NOTHING.');
  const version = Number(j.version);
  if (!Number.isFinite(version) || version < 1) throw new Error('A versão do ficheiro não é válida.');
  if (version > CONFIG_VERSION) throw new Error(`Este ficheiro vem de uma versão mais recente do NOTHING (formato ${version}). Actualize a app e tente de novo.`);
  let raw: Record<string, unknown> = j.data;
  // Versão 1: pares do armazenamento com o prefixo 'nothing:' e valores em texto.
  if (version === 1) {
    raw = {};
    for (const [k, v] of Object.entries(j.data)) {
      if (!k.startsWith('nothing:') || typeof v !== 'string') continue;
      try { raw[k.slice(8)] = JSON.parse(v); } catch {}
    }
  }
  const data: Record<string, unknown> = {};
  let ignored = 0;
  for (const [k, v] of Object.entries(raw)) {
    const d = DEF.get(k);
    if (d && d.valid(v)) data[k] = v; else ignored++;
  }
  if (!Object.keys(data).length) throw new Error('O ficheiro não tem preferências que o NOTHING reconheça.');
  const changes: Change[] = [];
  for (const d of CONFIG_KEYS) {
    if (!(d.key in data)) continue;
    const cur = await readCurrent(d.key);
    const next = data[d.key];
    const same = JSON.stringify(cur) === JSON.stringify(d.key === 'wallpaper' ? { ...(cur as object), ...(next as object), analysis: (cur as any)?.analysis, source: (cur as any)?.source, enabled: (cur as any)?.enabled } : next);
    if (same) continue;
    let from = 'Sem valor';
    try { if (cur !== null && cur !== undefined && d.valid(cur)) from = d.describe(cur); } catch {}
    let to = '';
    try { to = d.describe(next); } catch { to = 'Alterado'; }
    changes.push({ key: d.key, label: d.label, from, to });
  }
  return { data, changes, ignored, version, at: typeof j.at === 'string' ? j.at : null };
}

/** Aplica valores já validados, com efeito imediato onde a app os mantém em memória. */
async function applyValues(data: Record<string, unknown>) {
  for (const [k, v] of Object.entries(data)) {
    switch (k) {
      case 'theme': if (themeControl.setPref) themeControl.setPref(v as ThemePref); else await save(k, v); break;
      case 'accent': if (themeControl.setAccent) themeControl.setAccent(v as AccentName); else await save(k, v); break;
      case 'launcher:prefs': await setPrefs({ ...DEFAULT_PREFS, ...(v as Partial<LauncherPrefs>) }); break;
      case 'home:pages': setPages(v as any, { record: true }); break;
      case 'home:pagegrids': setPageGrids(v as any); break;
      case 'tema:estilo': if (themeControl.setStyle && typeof v === 'string') themeControl.setStyle(v); else await save(k, v); break;
      case 'tema:destaque': if (themeControl.setAccentHex) themeControl.setAccentHex(v as string | null); else await save(k, v); break;
      case 'launcher:dock': await setDock(v as DockItem[]); break;
      case 'launcher:drawer': await replaceDrawer(v as any); break;
      case 'launcher:mono': await setMono(v as boolean); break;
      case 'icons:prefs': setIconPrefs(v as any); break;
      case 'wallpaper': {
        // A imagem não vem no ficheiro: mantém-se a imagem, a análise e o estado deste telefone.
        const { analysis: _a, source: _s, enabled: _e, ...rest } = v as WallPrefs;
        await setWall(rest);
        break;
      }
      case 'lock:look': if (await lockEnabled()) await setLockLook(v as LockLook); else await save(k, v); break;
      case 'lock:enabled': await setLockEnabled(v as boolean).catch(() => {}); break;
      case 'profiles:list': {
        const act = await getActiveProfile();
        const list = v as Profile[];
        await replaceProfiles(list, list.some((p) => p.id === act) ? act : null);
        break;
      }
      case 'motion': setMotionQuality(v === 'completas' ? 'completa' : v === 'reduzidas' ? 'reduzida' : (v as MotionQuality)); break;
      case 'haptics': setHaptics(!!v); await save(k, v); break;
      case 'blur': setBlur(!!v); await save(k, v); break;
      default: await save(k, v);
    }
  }
}

/** Importa: guarda primeiro uma cópia do que vai mudar, para poder desfazer. */
export async function importConfig(p: Parsed) {
  const backup: Record<string, unknown> = {};
  for (const k of Object.keys(p.data)) backup[k] = await readCurrent(k);
  await save('config:undo', { at: new Date().toISOString(), data: backup });
  await applyValues(p.data);
}

export async function undoInfo() { return load<{ at: string; data: Record<string, unknown> } | null>('config:undo', null); }

export async function undoImport(): Promise<boolean> {
  const u = await undoInfo();
  if (!u || !isObj(u.data)) return false;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(u.data)) if (v !== null && v !== undefined && DEF.get(k)?.valid(v)) clean[k] = v;
  await applyValues(clean);
  await save('config:undo', null);
  return true;
}

// ---- ficheiros recebidos de outras apps (abrir com o NOTHING)

let pending: string | null = null;
const pendingListeners = new Set<(u: string | null) => void>();
const looksLikeConfig = (u: string) => /^(file|content):\/\//i.test(u) && (/\.json($|\?)/i.test(u) || /configura/i.test(u));
function onUrl(u?: string | null) {
  if (!u || !looksLikeConfig(u)) return;
  pending = u;
  pendingListeners.forEach((f) => f(u));
}
let watchingUrls = false;
/** Fica atento a ficheiros JSON abertos com o NOTHING; a importação continua em Definições, Cópia de segurança. */
export function watchIncomingConfig() {
  if (watchingUrls) return;
  watchingUrls = true;
  Linking.getInitialURL().then(onUrl).catch(() => {});
  Linking.addEventListener('url', (e) => onUrl(e.url));
}
export function pendingConfig() { return pending; }
export function onPendingConfig(f: (u: string | null) => void) { pendingListeners.add(f); return () => { pendingListeners.delete(f); }; }
export function clearPendingConfig() { pending = null; pendingListeners.forEach((f) => f(null)); }
export async function readUri(uri: string) { return FileSystem.readAsStringAsync(uri); }
