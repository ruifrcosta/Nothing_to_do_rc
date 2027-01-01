import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { Ponto } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { getJson, getText } from '@nothing/core/http';
import { isProjectDownload, LAUNCHER_ASSET, latestReleaseApi } from '@nothing/core/repos';
import { digestOf as digestOfAsset, parseSums, sumsAssetOf, verifiedSha } from '@nothing/services/net/releases';
import { selfUpdates } from '@nothing/core/solo';
import { palettes } from '@nothing/core/theme';
import { readEvents } from '@nothing/app-agenda';
import { getPlace } from '@nothing/services/geo/location';
import { describe, getWeather } from '@nothing/services/geo/weather';
import { QUOTES, dayIndex } from '@nothing/services/offline';
import { tLauncher } from './i18n';
import { formatTime } from '@nothing/core/i18n';

/* Ecrã de bloqueio dinâmico: a imagem do bloqueio é refeita quando a informação do dia muda. */

export async function lockEnabled() { return load<boolean>('lock:enabled', false); }
export async function setLockEnabled(on: boolean) { await save('lock:enabled', on); if (on) await refreshLockScreen(true); }

let dark = true;
export const setLockDark = (d: boolean) => { dark = d; };

/** Temas do ecrã de bloqueio, desenhados no telefone pelo NOTHING. */
export type LockStyle = 'semana' | 'data' | 'grelha' | 'anel' | 'linha' | 'minimo' | 'papel' | 'foto';
export const LOCK_STYLES: { id: LockStyle; name: string; note: string }[] = [
  { id: 'semana', name: 'Semana', note: 'Os sete dias em pontos e três cartões.' },
  { id: 'data', name: 'Data', note: 'O dia do mês em pontos grandes.' },
  { id: 'grelha', name: 'Grelha', note: 'O mês inteiro em pontos, hoje em destaque.' },
  { id: 'anel', name: 'Anel', note: 'Anéis finos com o ano e o mês.' },
  { id: 'linha', name: 'Linha', note: 'Uma linha fina com as horas do dia.' },
  { id: 'minimo', name: 'Mínimo', note: 'Um ponto e uma frase.' },
  { id: 'papel', name: 'Papel', note: 'Claro, com linhas finas.' },
  { id: 'foto', name: 'Fotografia', note: 'A sua imagem de fundo com cartões translúcidos.' },
];
export type LockLook = { style: LockStyle; dark: boolean; accent: string };
export async function getLockLook(): Promise<LockLook> { return load<LockLook>('lock:look', { style: 'semana', dark: true, accent: '#E5322D' }); }
export async function setLockLook(l: LockLook) { await save('lock:look', l); await setLockEnabled(true); }
export async function lockPreview(l: LockLook): Promise<string | null> {
  if (!Ponto?.lockPreview) return null;
  const items = await lockItems();
  const photo = l.style === 'foto' ? await load<string | null>('wallpaper:uri', null) : null;
  return Ponto.lockPreview(l.style, l.dark, l.accent, photo, items.map((i) => i.label), items.map((i) => i.text), (new Date().getDay() + 6) % 7);
}

async function lockItems() {
  const items: { label: string; text: string }[] = [];
  try {
    if (Platform.OS === 'android' && (await Calendar.getCalendarPermissionsAsync()).status === 'granted') {
      const r = await readEvents(2);
      const e = r.events.find((x) => x.end.getTime() > Date.now());
      if (e) {
        const today = e.start.toDateString() === new Date().toDateString();
        const when = e.allDay ? (today ? tLauncher('d_system.hoje') : tLauncher('d_system.amanha')) : `${today ? tLauncher('d_system.hoje') : tLauncher('d_system.amanha')}, ${formatTime(e.start)}`;
        items.push({ label: tLauncher('d_system.agenda', { when }), text: e.title });
      }
    }
  } catch {}
  try {
    const p = await getPlace();
    const w = await getWeather(p.lat, p.lon);
    items.push({ get label() { return tLauncher('d_system.tempo'); }, text: tLauncher('d_system.graus_maxima_minima', { Math: Math.round(w.temp), v: describe(w.code).toLowerCase(), Math2: Math.round(w.max), Math3: Math.round(w.min) }) });
  } catch {}
  const q = QUOTES[dayIndex(QUOTES.length)];
  items.push({ get label() { return tLauncher('d_system.frase_dia'); }, text: `${q.text} ${q.author}` });
  return items;
}

/** Refaz o bloqueio se a informação mudou desde a última vez (ou se for forçado). */
export async function refreshLockScreen(force = false) {
  if (!Ponto || !(await lockEnabled())) return false;
  const items = await lockItems();
  const day = (new Date().getDay() + 6) % 7;
  const look = await getLockLook();
  const photo = look.style === 'foto' ? await load<string | null>('wallpaper:uri', null) : null;
  const hour = look.style === 'linha' ? new Date().getHours() : 0;
  const sig = JSON.stringify([look, photo, day, hour, items]);
  if (!force && sig === (await load<string>('lock:last', ''))) return true;
  const ok = Ponto.setLockTheme
    ? await Ponto.setLockTheme(look.style, look.dark, look.accent, photo, items.map((i) => i.label), items.map((i) => i.text), day)
    : await Ponto.setLockScreen(dark, items.map((i) => i.label), items.map((i) => i.text), day);
  if (ok) await save('lock:last', sig);
  return ok;
}

let watching = false;
/** Ambientes com hora marcada: carregado só quando é preciso, para não criar uma dependência circular. */
function checkProfiles() {
  try {
    const m = require('./home/profiles') as typeof import('./home/profiles');
    m.checkAutoProfile().catch(() => {});
  } catch {}
}
export function watchSystem() {
  if (watching) return;
  watching = true;
  refreshLockScreen().catch(() => {});
  checkUpdate().catch(() => {});
  setTimeout(checkProfiles, 1500);
  try { (require('./home/config') as typeof import('./home/config')).watchIncomingConfig(); } catch {}
  AppState.addEventListener('change', (s) => {
    if (s === 'active') { refreshLockScreen().catch(() => {}); checkUpdate().catch(() => {}); checkProfiles(); }
  });
}

/* Actualizações: a app compara a sua versão com a última publicada no GitHub. */

export type Update = { version: string; code: number; url: string; notes: string; sha256: string | null };
let latest: Update | null = null;
let lastCheck = 0;
const upListeners = new Set<(u: Update | null) => void>();

export function currentVersion() {
  try { return Ponto?.appVersion() ?? null; } catch { return null; }
}

/** Resumo SHA-256 que o GitHub publica com cada ficheiro do lançamento (sha256:...), se existir. */
export const digestOf = digestOfAsset;

/**
 * Versão nova do launcher a partir do último lançamento, ou null. sha256 fica null quando nem o digest do GitHub nem
 * o SHA256SUMS do lançamento o confirmam: a versão aparece, mas a instalação é recusada (install, Updater.kt).
 * Só aceita ficheiros publicados numa origem do projecto (packages/core/repos.ts). Função pura.
 */
export function launcherUpdateFrom(r: any, mineCode: number | null, sums: Record<string, string> | null): Update | null {
  const tag = String(r?.tag_name ?? '');
  const code = Number(tag.split('.').pop());
  const asset = (r?.assets ?? []).find((a: any) => a?.name === LAUNCHER_ASSET);
  const url = String(asset?.browser_download_url ?? '');
  if (!asset || !code || !mineCode || code <= mineCode || !isProjectDownload(url)) return null;
  return { version: tag.replace(/^v/, ''), code, url, notes: String(r.body ?? '').split('\n').slice(0, 6).join('\n'), sha256: verifiedSha(asset, sums) };
}

export async function checkUpdate(force = false): Promise<Update | null> {
  if (!Ponto || !selfUpdates()) return null;
  if (!force && Date.now() - lastCheck < 6 * 3600000) return latest;
  lastCheck = Date.now();
  const r = await getJson<any>(latestReleaseApi(), { ttlMs: 0, retries: 1 });
  const asset = (r?.assets ?? []).find((a: any) => a?.name === LAUNCHER_ASSET);
  // Sem digest do GitHub, o resumo vem do SHA256SUMS que a compilação publica no mesmo lançamento.
  let sums: Record<string, string> | null = null;
  const s = sumsAssetOf(r);
  if (asset && !digestOfAsset(asset) && s) { try { sums = parseSums(await getText(s.url)); } catch { sums = null; } }
  latest = launcherUpdateFrom(r, currentVersion()?.code ?? null, sums);
  upListeners.forEach((f) => f(latest));
  return latest;
}

/** Frase para uma versão que não se consegue confirmar (sem SHA-256): nunca é instalada. */
export const UNVERIFIED_UPDATE = 'Não foi possível confirmar o ficheiro desta versão (falta o resumo SHA-256). Por segurança não é instalada. Tente mais tarde ou descarregue-a na página de versões do projecto.';

export function useUpdate() {
  const [u, setU] = useState<Update | null>(latest);
  useEffect(() => { upListeners.add(setU); return () => { upListeners.delete(setU); }; }, []);
  return u;
}

export type UpdateProgress = { state: string; progress: number; error: string | null };
/** Descarrega e entrega ao instalador do Android; devolve o progresso enquanto decorre. */
const BUSY_STATES = new Set(['downloading', 'verifying', 'installing']);
/** Intervalo de leitura do estado da actualização: rápido durante a descarga, lento em espera. Função pura. */
export function installerPollMs(state: string) { return BUSY_STATES.has(state) ? 700 : 5000; }

export function useInstaller(enabled = true) {
  const [p, setP] = useState<UpdateProgress>({ state: 'idle', progress: -1, error: null });
  useEffect(() => {
    if (!Ponto || !enabled) return;
    // Antes lia de 700 em 700 ms para sempre, mesmo sem actualização e com o ecrã inicial em segundo plano.
    let timer: ReturnType<typeof setTimeout> | null = null;
    let alive = true;
    let last = '';
    const read = () => {
      timer = null;
      if (!alive || AppState.currentState !== 'active') return;
      let next: UpdateProgress | null = null;
      try { next = Ponto!.updateState(); } catch {}
      if (next) {
        const sig = `${next.state}|${next.progress}|${next.error ?? ''}`;
        if (sig !== last) { last = sig; setP(next); }
      }
      timer = setTimeout(read, installerPollMs(next?.state ?? 'idle'));
    };
    read();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && !timer) read(); });
    return () => { alive = false; if (timer) clearTimeout(timer); sub.remove(); };
  }, [enabled]);
  const install = (u: Update) => {
    if (!Ponto) return 'unsupported' as const;
    // Sem resumo confirmado não se descarrega nada (o Updater.kt também recusa).
    if (!u.sha256) return 'unverified' as const;
    if (!Ponto.canInstallUpdates()) { Ponto.openInstallPermission(); return 'permission' as const; }
    Ponto.startUpdate(u.url, u.sha256);
    return 'started' as const;
  };
  return { progress: p, install };
}

