import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { Ponto } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { ACCENTS, themeControl, useTheme, type AccentName, type ThemePref } from '@nothing/core/theme';
import { DEFAULT_PREFS, getDock, getMono, getPrefs, setDock, setMono, setPrefs, type DockItem, type LauncherPrefs } from '@nothing/core/launcher';
import { applyImage, getWall, setWall, type WallPrefs } from '@nothing/core/wallpaper';
import { getLockLook, lockEnabled, setLockLook, type LockLook } from '../system';
import { getIconPrefs, setIconPrefs, type IconPrefs } from '@nothing/ui/themedIcons';
import { EASE_OUT, motionDuration, motionQuality } from '@nothing/ui/motion';
import { Dot } from '@nothing/ui/componentes';
import { getPageGrids, getPages, setPageGrids, setPages, validPages, type Placed } from './widgets';
import type { GridId } from './ecra/grelha';
import { tLauncher } from '../i18n';

/*
 * Ambientes: várias configurações completas do ecrã inicial, guardadas com nome.
 * Cada ambiente guarda o modo e a cor de destaque, a imagem de fundo e os seus ajustes, as páginas e os widgets,
 * a barra inferior, o estilo dos ícones, a grelha, a gaveta e o aspecto do bloqueio.
 * Pode mudar sozinho pela hora do dia; a verificação corre ao abrir o NOTHING e sempre que volta a ele.
 */

export type Setup = {
  theme?: ThemePref; accent?: AccentName;
  prefs?: LauncherPrefs; pages?: Placed[][]; dock?: DockItem[];
  wall?: WallPrefs; wallUri?: string | null; lockUri?: string | null;
  icons?: IconPrefs; mono?: boolean; lock?: LockLook; ready?: string | null;
  /** Tema do catálogo (tema:estilo) e cor de destaque livre (tema:destaque, null segue o tema). */
  estilo?: string | null; destaque?: string | null;
  /** Grelha própria de cada página do ecrã inicial. */
  pageGrids?: (string | null)[];
  /** Letra (par, tamanho, peso, pontos) e ajustes ao tema escolhidos em Personalizar. */
  letra?: unknown; ajustes?: unknown;
};
export type AutoDays = 'todos' | 'uteis' | 'fim';
export type AutoRule = { from: number; to: number; days: AutoDays };
export type Profile = { id: string; name: string; setup: Setup; auto: AutoRule | null; at: number };

const KEY = 'profiles:list';
let list: Profile[] | null = null;
let active: string | null | undefined;
const listeners = new Set<(l: Profile[], a: string | null) => void>();
let uid = 0;
const newId = () => `p${Date.now().toString(36)}${(uid++).toString(36)}`;

export async function getProfiles(): Promise<Profile[]> {
  if (!list) {
    const saved = await load<Profile[] | null>(KEY, null);
    list = Array.isArray(saved) ? saved.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.setup) : [];
  }
  return list;
}
export async function getActiveProfile(): Promise<string | null> {
  if (active === undefined) active = await load<string | null>('profiles:active', null);
  return active ?? null;
}
async function commit(next: Profile[], act?: string | null) {
  list = next;
  if (act !== undefined) { active = act; await save('profiles:active', act); }
  await save(KEY, next);
  const a = active ?? null;
  listeners.forEach((f) => f(next, a));
}
/** Substitui a lista inteira (importação de configuração). */
export async function replaceProfiles(next: Profile[], act: string | null = null) { await commit(next, act); }

export function useProfiles() {
  const [state, setState] = useState<{ list: Profile[]; active: string | null }>({ list: list ?? [], active: active ?? null });
  useEffect(() => {
    const f = (l: Profile[], a: string | null) => setState({ list: l, active: a });
    listeners.add(f);
    Promise.all([getProfiles(), getActiveProfile()]).then(([l, a]) => setState({ list: l, active: a }));
    return () => { listeners.delete(f); };
  }, []);
  return state;
}

/** Lê a configuração actual inteira. */
export async function captureSetup(): Promise<Setup> {
  const [theme, accent, prefs, pages, dock, wall, wallUri, lockUri, mono, lock, ready, estilo, destaque, letra, ajustes] = await Promise.all([
    load<ThemePref>('theme', 'system'), load<AccentName>('accent', 'vermelho'), getPrefs(), getPages(), getDock(), getWall(),
    load<string | null>('wallpaper:uri', null), load<string | null>('wallpaper:lockUri', null), getMono(), getLockLook(), load<string | null>('theme:ready', null),
    load<string | null>('tema:estilo', null), load<string | null>('tema:destaque', null),
    load<unknown>('tema:letra', null), load<unknown>('tema:ajustes', null),
  ]);
  return {
    theme, accent, prefs: { ...prefs }, pages: JSON.parse(JSON.stringify(pages)), dock: [...dock], wall: { ...wall }, wallUri, lockUri, icons: { ...getIconPrefs() }, mono, lock: { ...lock }, ready,
    estilo, destaque, pageGrids: [...getPageGrids()], letra, ajustes,
  };
}

async function exists(uri: string | null | undefined) {
  if (!uri) return false;
  if (!uri.startsWith('file:')) return true;
  try { return (await FileSystem.getInfoAsync(uri)).exists; } catch { return false; }
}

/**
 * Aplica uma configuração. Só mexe no que mudou: o fundo do Android só é refeito se a imagem ou os ajustes mudaram.
 * Devolve o que não foi possível aplicar (por exemplo, uma imagem que já não está no telefone).
 */
export async function applySetup(s: Setup): Promise<{ skipped: string[] }> {
  const skipped: string[] = [];
  const cur = await captureSetup();
  // O tema do catálogo primeiro (muda o modo e repõe a cor do tema); depois a cor livre e o modo guardados.
  if (s.estilo !== undefined && s.estilo !== null && s.estilo !== cur.estilo) { if (themeControl.setStyle) themeControl.setStyle(s.estilo); else await save('tema:estilo', s.estilo); }
  if (s.destaque !== undefined && (s.destaque !== cur.destaque || (s.estilo && s.estilo !== cur.estilo))) {
    if (themeControl.setAccentHex) themeControl.setAccentHex(s.destaque); else await save('tema:destaque', s.destaque);
  }
  // Ajustes e letra depois do tema (escolher um tema repõe os ajustes).
  if (s.ajustes !== undefined && s.ajustes !== null) { if (themeControl.setAjustes) themeControl.setAjustes(s.ajustes as any); else await save('tema:ajustes', s.ajustes); }
  if (s.letra !== undefined && s.letra !== null) { if (themeControl.setLetra) themeControl.setLetra(s.letra as any); else await save('tema:letra', s.letra); }
  if (s.theme && (s.theme !== cur.theme || (s.estilo && s.estilo !== cur.estilo))) { if (themeControl.setPref) themeControl.setPref(s.theme); else await save('theme', s.theme); }
  if (s.destaque === undefined && s.accent && s.accent in ACCENTS && s.accent !== cur.accent) { if (themeControl.setAccent) themeControl.setAccent(s.accent); else await save('accent', s.accent); }
  if (s.prefs && typeof s.prefs === 'object') await setPrefs({ ...DEFAULT_PREFS, ...s.prefs });
  if (s.pages && validPages(s.pages)) setPages(s.pages, { record: true });
  if (Array.isArray(s.pageGrids)) setPageGrids(s.pageGrids.map((g) => (g === 'auto' || g === '4x6' || g === '5x7' || g === '6x8' ? (g as GridId) : null)));
  if (Array.isArray(s.dock)) await setDock(s.dock);
  if (s.icons && typeof s.icons === 'object') setIconPrefs(s.icons);
  if (typeof s.mono === 'boolean' && s.mono !== cur.mono) await setMono(s.mono);
  if (s.lock && typeof s.lock === 'object') {
    try { if (await lockEnabled()) await setLockLook(s.lock); else await save('lock:look', s.lock); } catch { skipped.push('bloqueio'); }
  }
  if (s.wall && typeof s.wall === 'object') {
    const w = s.wall;
    await setWall(w);
    const canApply = Platform.OS === 'android' && !!Ponto;
    const homeSig = (x: Setup) => JSON.stringify([x.wallUri ?? null, x.wall?.dim ?? 0, x.wall?.blur ?? false]);
    const lockSig = (x: Setup) => JSON.stringify([x.wall?.lockOwn ? x.lockUri ?? null : x.wallUri ?? null, x.wall?.lockDim ?? 0, x.wall?.lockBlur ?? false]);
    if (w.source === 'imagem' && s.wallUri && homeSig(s) !== homeSig(cur)) {
      if (canApply && (await exists(s.wallUri))) {
        const ok = await applyImage(s.wallUri, 'home').catch(() => false);
        if (ok) await save('wallpaper:uri', s.wallUri); else skipped.push('fundo');
      } else skipped.push('fundo');
    }
    const lockImg = w.lockOwn ? s.lockUri : s.wallUri;
    if (w.source === 'imagem' && lockImg && lockSig(s) !== lockSig(cur)) {
      if (canApply && (await exists(lockImg))) {
        const ok = await applyImage(lockImg, 'lock').catch(() => false);
        if (ok) await save('wallpaper:lockUri', w.lockOwn ? lockImg : null); else skipped.push('bloqueio');
      } else if (!skipped.includes('fundo')) skipped.push('bloqueio');
    }
  }
  if (s.ready !== undefined) await save('theme:ready', s.ready);
  return { skipped };
}

// ---- transição suave ao mudar de ambiente

type VeilJob = { name: string; work: () => Promise<void>; done: () => void };
let veilHandler: ((j: VeilJob) => void) | null = null;
function withVeil(name: string, work: () => Promise<void>) {
  return new Promise<void>((resolve) => {
    if (!veilHandler || motionQuality() === 'desligada') { work().catch(() => {}).finally(resolve); return; }
    veilHandler({ name, work, done: resolve });
  });
}

/** Cortina curta que cobre a troca de ambiente: esbate para a cor do fundo, troca tudo por baixo e volta a mostrar. */
export function ProfileVeil() {
  const { theme } = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    veilHandler = (job) => {
      setName(job.name);
      v.setValue(0);
      Animated.timing(v, { toValue: 1, duration: motionDuration(180), easing: EASE_OUT, useNativeDriver: true }).start(async () => {
        try { await job.work(); } catch {}
        setTimeout(() => {
          Animated.timing(v, { toValue: 0, duration: motionDuration(260), easing: EASE_OUT, useNativeDriver: true }).start(() => { setName(null); job.done(); });
        }, 90);
      });
    };
    return () => { veilHandler = null; };
  }, [v]);
  if (name === null) return null;
  return (
    <Animated.View pointerEvents="auto" accessibilityLiveRegion="polite" accessibilityLabel={tLauncher('perfis.mudar_ambiente', { name })}
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.solid, opacity: v, alignItems: 'center', justifyContent: 'center', gap: 16 }]}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}
      </View>
      <Dot size={28}>{name}</Dot>
    </Animated.View>
  );
}

// ---- operações

export async function createProfile(name: string): Promise<Profile> {
  const p: Profile = { id: newId(), name: name.trim() || tLauncher('perfis.ambiente'), setup: await captureSetup(), auto: null, at: Date.now() };
  await commit([...(await getProfiles()), p], p.id);
  return p;
}

/** Guarda a configuração actual por cima do ambiente. */
export async function updateProfileSetup(id: string) {
  const setup = await captureSetup();
  await commit((await getProfiles()).map((p) => (p.id === id ? { ...p, setup, at: Date.now() } : p)));
}

export async function renameProfile(id: string, name: string) {
  await commit((await getProfiles()).map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)));
}

export async function duplicateProfile(id: string) {
  const all = await getProfiles();
  const src = all.find((p) => p.id === id);
  if (!src) return null;
  const copy: Profile = { ...JSON.parse(JSON.stringify(src)), id: newId(), name: `${src.name} (cópia)`, auto: null, at: Date.now() };
  await commit([...all, copy]);
  return copy;
}

export async function deleteProfile(id: string) {
  const act = await getActiveProfile();
  await commit((await getProfiles()).filter((p) => p.id !== id), act === id ? null : undefined);
}

export async function setProfileAuto(id: string, auto: AutoRule | null) {
  await commit((await getProfiles()).map((p) => (p.id === id ? { ...p, auto } : p)));
}

let switching = false;
/** Muda para um ambiente, com a cortina de transição. */
export async function switchProfile(id: string): Promise<{ ok: boolean; skipped: string[] }> {
  if (switching) return { ok: false, skipped: [] };
  const p = (await getProfiles()).find((x) => x.id === id);
  if (!p) return { ok: false, skipped: [] };
  switching = true;
  let skipped: string[] = [];
  try {
    await withVeil(p.name, async () => { skipped = (await applySetup(p.setup)).skipped; });
    await commit(await getProfiles(), id);
  } finally { switching = false; }
  return { ok: skipped.length === 0, skipped };
}

// ---- mudança automática pela hora

const fmtH = (h: number) => `${Math.floor(h)}h${h % 1 ? '30' : ''}`;
export function describeAuto(a: AutoRule | null) {
  if (!a) return tLauncher('perfis.so_mao');
  const d = a.days === 'uteis' ? tLauncher('perfis.dias_uteis') : a.days === 'fim' ? tLauncher('perfis.fim_semana') : '';
  return tLauncher('perfis.das_as', { v: fmtH(a.from), v2: fmtH(a.to), d });
}
const inWindow = (h: number, a: AutoRule) => (a.from <= a.to ? h >= a.from && h < a.to : h >= a.from || h < a.to);
const length = (a: AutoRule) => (a.to - a.from + 24) % 24 || 24;
const dayOk = (day: number, a: AutoRule) => a.days === 'todos' || (a.days === 'uteis' ? day >= 1 && day <= 5 : day === 0 || day === 6);

/**
 * Procura o ambiente cuja janela horária inclui agora. Muda uma só vez por janela:
 * se a pessoa voltar a outro ambiente à mão, o NOTHING não insiste até à janela seguinte.
 */
export async function checkAutoProfile(now = new Date()): Promise<string | null> {
  const all = await getProfiles();
  const h = now.getHours() + now.getMinutes() / 60;
  const candidates = all.filter((p) => {
    if (!p.auto) return false;
    // Numa janela que passa a meia-noite, depois da meia-noite conta o dia em que começou.
    const started = p.auto.from > p.auto.to && h < p.auto.to ? new Date(now.getTime() - 86400000) : now;
    return inWindow(h, p.auto) && dayOk(started.getDay(), p.auto);
  }).sort((a, b) => length(a.auto!) - length(b.auto!));
  const pick = candidates[0];
  if (!pick || !pick.auto) return null;
  const startDay = pick.auto.from > pick.auto.to && h < pick.auto.to ? new Date(now.getTime() - 86400000) : now;
  const key = `${pick.id}@${startDay.toDateString()}@${pick.auto.from}`;
  if (key === (await load<string>('profiles:autoLast', ''))) return null;
  await save('profiles:autoLast', key);
  if ((await getActiveProfile()) === pick.id) return null;
  await switchProfile(pick.id);
  return pick.id;
}
