import { getQuoteOfDay } from '@nothing/app-motivacao/quotes';
import { LearnWidget } from '../learnUi';
import React, { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { openSetup } from '@nothing/services/setup/store';
import { ThemeOverride, useTheme, type Theme } from '@nothing/core/theme';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { usePlayer } from '@nothing/core/player';
import { load, save } from '@nothing/core/storage';
import { usePrefs, type InkPref } from '@nothing/core/launcher';
import { INK_DARK, INK_LIGHT, contrast, parseColor, surfaceFor, underColor, useWall } from '@nothing/core/wallpaper';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentActions, DOCK_SPACE } from '../launcherUi';
import { WIDGET_APPS, appActions } from '../agentico/pesquisa';
import { openAgentPanel } from '../agentico/store';
import { listTools } from '@nothing/services/agente/tools';
import { Ponto } from '@nothing/native';
import { Chip, Chips, Dot, Row, Sheet, T, blurTarget, tap } from '@nothing/ui/kit';
import { SPRING, animateValue, isReduced, motionReduced } from '@nothing/ui/motion';
import { getPlace } from '@nothing/services/geo/location';
import { describe, getWeather, type Weather } from '@nothing/services/geo/weather';
import { readEvents } from '@nothing/app-agenda';
import { QUOTES, dayIndex } from '@nothing/services/offline';

/**
 * Motor de widgets do ecrã inicial, editado como no One UI: toque sem largar num widget mostra a moldura
 * com quatro pegas para redimensionar em células e o menu flutuante; arrastar o widget muda-o de célula
 * e os outros afastam-se. Cada widget guarda colunas e linhas (w x h) e desenha-se conforme o espaço.
 */

export type Size = 's' | 'm' | 'l';
export type WidgetType = 'clock' | 'digital' | 'date' | 'weather' | 'battery' | 'torch' | 'music' | 'event' | 'holiday' | 'quote' | 'fdaie' | 'search' | 'aprende';
export type WidgetBg = 'cartao' | 'transparente' | 'invertido';
/** ink e transparency sobrepõem-se às escolhas gerais (Definições, Ecrã inicial); sem eles, seguem-nas. */
export type WidgetOpts = { bg?: WidgetBg; seconds?: boolean; showDate?: boolean; ink?: InkPref; transparency?: number | null };
/** size fica por compatibilidade com temas antigos; w, h, x e y mandam quando existem. */
export type Placed = { id: string; type: WidgetType; size: Size; w?: number; h?: number; x?: number; y?: number; opts?: WidgetOpts };

type Def = { label: string; sizes: Size[]; min: [number, number]; max: [number, number]; round?: boolean; heavy?: boolean; bg?: WidgetBg; options?: ('seconds' | 'date')[] };
export const WIDGETS: Record<WidgetType, Def> = {
  clock: { label: 'Relógio analógico', sizes: ['l', 's'], min: [1, 1], max: [4, 4], round: true, bg: 'transparente', options: ['seconds'] },
  digital: { label: 'Relógio em pontos', sizes: ['m', 'l'], min: [2, 1], max: [4, 2], options: ['date'] },
  date: { label: 'Data', sizes: ['s', 'm'], min: [1, 1], max: [4, 2] },
  weather: { label: 'Tempo', sizes: ['m', 's'], min: [1, 1], max: [4, 2], heavy: true },
  battery: { label: 'Bateria', sizes: ['s'], min: [1, 1], max: [2, 2], round: true },
  torch: { label: 'Lanterna', sizes: ['s'], min: [1, 1], max: [2, 1], round: true },
  music: { label: 'Música a tocar', sizes: ['m', 'l'], min: [2, 1], max: [4, 2], heavy: true },
  event: { label: 'Próximo evento', sizes: ['m', 'l'], min: [2, 1], max: [4, 3], heavy: true },
  holiday: { label: 'Próximo feriado', sizes: ['s', 'm'], min: [1, 1], max: [4, 1] },
  quote: { label: 'Frase do dia', sizes: ['m', 'l'], min: [2, 1], max: [4, 3] },
  fdaie: { label: 'FDAIE', sizes: ['m', 's'], min: [1, 1], max: [4, 1] },
  aprende: { label: 'Próximas apps', sizes: ['m', 'l'], min: [2, 1], max: [4, 2] },
  search: { label: 'Pesquisa', sizes: ['m'], min: [2, 1], max: [4, 1] },
};

const DEFAULT_LAYOUT: Placed[] = [
  { id: 'w1', type: 'clock', size: 'l' },
  { id: 'w2', type: 'weather', size: 'm' },
  { id: 'w3', type: 'date', size: 's' },
  { id: 'w4', type: 'torch', size: 's' },
  { id: 'w5', type: 'music', size: 'm' },
  { id: 'w6', type: 'battery', size: 's' },
  { id: 'w7', type: 'holiday', size: 's' },
  { id: 'w8', type: 'event', size: 'm' },
  { id: 'w9', type: 'fdaie', size: 'm' },
  { id: 'w10', type: 'quote', size: 'm' },
];

const KEY = 'home:pages';
let pagesCache: Placed[][] | null = null;
const listeners = new Set<(l: Placed[][]) => void>();
async function loadPages(): Promise<Placed[][]> {
  const saved = await load<Placed[][] | null>(KEY, null);
  if (Array.isArray(saved) && saved.length) return saved.map((p) => (Array.isArray(p) ? p.filter((x) => x && x.type in WIDGETS) : []));
  // Migração: a disposição de uma só página passa a ser a primeira página.
  const old = await load<Placed[] | null>('home:widgets', null);
  return [old ?? DEFAULT_LAYOUT];
}
export function usePages() {
  const [l, setL] = useState<Placed[][]>(pagesCache ?? [DEFAULT_LAYOUT]);
  useEffect(() => {
    listeners.add(setL);
    if (!pagesCache) loadPages().then((v) => { pagesCache = pagesCache ?? v; listeners.forEach((f) => f(pagesCache!)); });
    else setL(pagesCache);
    return () => { listeners.delete(setL); };
  }, []);
  return l;
}
export function setPages(p: Placed[][]) {
  pagesCache = p;
  listeners.forEach((f) => f(p));
  save(KEY, p);
}
const currentPages = () => pagesCache ?? [DEFAULT_LAYOUT];
/** Páginas actuais (lidas do armazenamento na primeira vez). */
export async function getPages(): Promise<Placed[][]> { if (!pagesCache) pagesCache = await loadPages(); return pagesCache; }
/** Página válida: só widgets conhecidos, com id e tipo. */
export const validPages = (v: unknown): v is Placed[][] => Array.isArray(v) && v.length > 0 && v.every((p) => Array.isArray(p) && p.every((x) => x && typeof x.id === 'string' && typeof x.type === 'string' && x.type in WIDGETS));
export const resetLayout = () => setPages([DEFAULT_LAYOUT]);
export const addPage = () => setPages([...currentPages(), []]);
export const removePage = (i: number) => { const p = currentPages(); if (p.length > 1) setPages(p.filter((_, k) => k !== i)); };
function setPageLayout(page: number, l: Placed[]) {
  setPages(currentPages().map((x, i) => (i === page ? l : x)));
}

/** Junta um widget a uma página (a primeira por omissão; usado também pelo FDAIE). */
export async function addWidget(type: WidgetType, page = 0) {
  const pages = pagesCache ?? (await loadPages());
  const size = WIDGETS[type].sizes[0];
  setPages(pages.map((p, i) => (i === page ? [...p, { id: `w${Date.now()}`, type, size }] : p)));
}

// ---- grelha: tamanhos e posições

const LEGACY: Record<Size, [number, number]> = { s: [1, 1], m: [2, 1], l: [2, 2] };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function spanOf(p: Placed, cols: number): [number, number] {
  const d = WIDGETS[p.type];
  const [lw, lh] = LEGACY[p.size] ?? [1, 1];
  const maxW = Math.min(d.max[0], cols);
  return [clamp(p.w ?? lw, Math.min(d.min[0], maxW), maxW), clamp(p.h ?? lh, d.min[1], d.max[1])];
}
const sizeOf = (w: number, h: number): Size => (w >= 2 && h >= 2 ? 'l' : w >= 2 ? 'm' : 's');

type Box = { item: Placed; x: number; y: number; w: number; h: number };
type Rect = { x: number; y: number; w: number; h: number };

/**
 * Coloca os widgets na grelha. O que está a ser mexido (fixed) fica onde o dedo o pôs;
 * os outros mantêm a sua célula se couberem, senão passam ao primeiro espaço livre a seguir.
 */
function resolve(items: Placed[], cols: number, fixed?: Rect & { id: string }): Box[] {
  const occ: boolean[][] = [];
  const fits = (x: number, y: number, w: number, h: number) => {
    if (x < 0 || y < 0 || x + w > cols) return false;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occ[j]?.[i]) return false;
    return true;
  };
  const mark = (x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) { occ[j] = occ[j] ?? []; for (let i = x; i < x + w; i++) occ[j][i] = true; } };
  const out: Box[] = [];
  const f = fixed ? items.find((i) => i.id === fixed.id) : undefined;
  if (f && fixed) {
    const w = Math.min(fixed.w, cols), x = clamp(fixed.x, 0, cols - w), y = Math.max(0, fixed.y);
    mark(x, y, w, fixed.h);
    out.push({ item: f, x, y, w, h: fixed.h });
  }
  const has = (p: Placed) => typeof p.x === 'number' && typeof p.y === 'number';
  const rest = items.filter((i) => i !== f).map((it, idx) => ({ it, idx }));
  rest.sort((a, b) => {
    const ap = has(a.it), bp = has(b.it);
    if (ap !== bp) return ap ? -1 : 1;
    if (ap) return a.it.y! - b.it.y! || a.it.x! - b.it.x! || a.idx - b.idx;
    return a.idx - b.idx;
  });
  for (const { it } of rest) {
    const [w, h] = spanOf(it, cols);
    if (has(it)) {
      const x = clamp(it.x!, 0, cols - w);
      if (fits(x, it.y!, w, h)) { mark(x, it.y!, w, h); out.push({ item: it, x, y: it.y!, w, h }); continue; }
    }
    let done = false;
    for (let y = has(it) ? it.y! : 0; y < 400 && !done; y++) {
      for (let x = 0; x <= cols - w; x++) {
        if (fits(x, y, w, h)) { mark(x, y, w, h); out.push({ item: it, x, y, w, h }); done = true; break; }
      }
    }
  }
  return out;
}

/** Posições em células de uma página, para pré-visualizações (Definições, Ambientes). */
export const layoutBoxes = (items: Placed[], cols: number) => resolve(items, cols).map((b) => ({ id: b.item.id, type: b.item.type, x: b.x, y: b.y, w: b.w, h: b.h, bg: b.item.opts?.bg ?? WIDGETS[b.item.type].bg ?? 'cartao' }));

/** Grava as posições resolvidas: o que se vê é o que fica. */
const normalize = (boxes: Box[]): Placed[] =>
  [...boxes].sort((a, b) => a.y - b.y || a.x - b.x).map((b) => ({ ...b.item, x: b.x, y: b.y, w: b.w, h: b.h, size: sizeOf(b.w, b.h) }));

/** Tamanhos propostos por "Redimensionar", dentro dos limites de cada widget. */
const PRESETS: [number, number][] = [[1, 1], [2, 1], [2, 2], [3, 2], [4, 1], [4, 2], [4, 3], [4, 4], [3, 3], [1, 2], [2, 3]];
function presetsFor(type: WidgetType, cols: number) {
  const d = WIDGETS[type];
  return PRESETS.filter(([w, h]) => w >= d.min[0] && h >= d.min[1] && w <= Math.min(d.max[0], cols) && h <= d.max[1]).sort((a, b) => a[0] * a[1] - b[0] * b[1] || a[0] - b[0]);
}

// ---- relógio partilhado: um só temporizador por passo, parado com a app em segundo plano

const tickSubs = new Map<number, Set<(d: Date) => void>>();
const tickTimers = new Map<number, ReturnType<typeof setTimeout>>();
let appActive = AppState.currentState !== 'background';
function schedule(step: number) {
  const t = tickTimers.get(step);
  if (t) clearTimeout(t);
  tickTimers.delete(step);
  const subs = tickSubs.get(step);
  if (!appActive || !subs || !subs.size) return;
  const delay = step - (Date.now() % step) + 15;
  tickTimers.set(step, setTimeout(() => { const d = new Date(); tickSubs.get(step)?.forEach((f) => f(d)); schedule(step); }, delay));
}

/** Hora actual que só redesenha quem a usa, alinhada ao segundo, minuto ou hora. */
export function useTick(step: 1000 | 60000 | 3600000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let s = tickSubs.get(step);
    if (!s) { s = new Set(); tickSubs.set(step, s); }
    s.add(setNow);
    setNow(new Date());
    if (s.size === 1) schedule(step);
    return () => { s!.delete(setNow); if (!s!.size) schedule(step); };
  }, [step]);
  return now;
}

/** Leitura periódica partilhada (bateria, lanterna, música de outras apps): um intervalo para todos os widgets. */
export type Poller<T> = { subs: Set<(v: T) => void>; value: T; timer: ReturnType<typeof setInterval> | null; sync: () => void; read: () => void };
const pollers: Poller<any>[] = [];
function makePoller<T>(ms: number, read: () => T, initial: T): Poller<T> {
  const p: Poller<T> = {
    subs: new Set(), value: initial, timer: null,
    read: () => { try { p.value = read(); p.subs.forEach((f) => f(p.value)); } catch {} },
    sync: () => {
      const want = appActive && p.subs.size > 0;
      if (want && !p.timer) { p.read(); p.timer = setInterval(p.read, ms); }
      else if (!want && p.timer) { clearInterval(p.timer); p.timer = null; }
    },
  };
  pollers.push(p);
  return p;
}
/** Lê um valor do telefone a intervalos, só com a app à frente e com alguém a ouvir (partilhado com o início agêntico). */
export function usePoller<T>(p: Poller<T>, enabled = true) {
  const [v, setV] = useState<T>(p.value);
  useEffect(() => {
    if (!enabled) return;
    p.subs.add(setV);
    p.sync();
    setV(p.value);
    return () => { p.subs.delete(setV); p.sync(); };
  }, [p, enabled]);
  return v;
}
type Control = ReturnType<NonNullable<typeof Ponto>['controlState']> | null;
export const controlPoll = makePoller<Control>(15000, () => (Ponto ? Ponto.controlState() : null), null);
type Media = ReturnType<NonNullable<typeof Ponto>['media']> | null;
export const mediaPoll = makePoller<Media>(5000, () => { if (!Ponto) return null; const v = Ponto.media(); return v.title ? v : null; }, null);

AppState.addEventListener('change', (s) => {
  const a = s === 'active';
  if (a === appActive) return;
  appActive = a;
  tickSubs.forEach((subs, step) => {
    if (a) { const d = new Date(); subs.forEach((f) => f(d)); }
    schedule(step);
  });
  pollers.forEach((p) => p.sync());
});

/** Monta os widgets pesados (rede, calendário) depois de o ecrã inicial aparecer. */
function useDeferred(enabled: boolean) {
  const [ready, setReady] = useState(!enabled);
  useEffect(() => {
    if (!enabled) return;
    // Depois do primeiro desenho, quando o fio de JavaScript fica livre.
    const ric = (globalThis as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => number);
    const cic = (globalThis as any).cancelIdleCallback as undefined | ((id: number) => void);
    if (ric) { const id = ric(() => setReady(true), { timeout: 600 }); return () => cic?.(id); }
    const t = setTimeout(() => setReady(true), 120);
    return () => clearTimeout(t);
  }, [enabled]);
  return ready;
}

/** Toque sem largar dentro de um widget com botões próprios: entra na edição como no resto do widget. */
const PressCtx = createContext<{ onLongPress?: () => void; onPressOut?: () => void; delayLongPress?: number }>({});
const usePress = () => useContext(PressCtx);

// ---- widgets

type WProps = { size: Size; w: number; h: number; cell: number; width: number; height: number; theme: Theme; opts: WidgetOpts };
const caps = { textTransform: 'uppercase' as const, letterSpacing: 1 };

const AnalogClock = memo(function AnalogClock({ width, height, theme, opts }: WProps) {
  const seconds = opts.seconds !== false;
  const now = useTick(seconds ? 1000 : 60000);
  const d = Math.min(width, height) - (opts.bg && opts.bg !== 'transparente' ? 16 : 0);
  const face = theme.mode === 'dark' ? '#F2F2EF' : '#FFFFFF';
  const hand = (deg: number, len: number, w: number, color: string) => (
    <View style={{ position: 'absolute', left: d / 2 - w / 2, top: d / 2 - len, width: w, height: len * 2, transform: [{ rotate: `${deg}deg` }] }}>
      <View style={{ width: w, height: len, borderRadius: w / 2, backgroundColor: color }} />
    </View>
  );
  const s = now.getSeconds(), m = now.getMinutes() + (seconds ? s / 60 : 0), h = (now.getHours() % 12) + m / 60;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View accessible accessibilityLabel={`São ${now.getHours()} e ${now.getMinutes()}`} style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: face }}>
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i * 30 * Math.PI) / 180, r = d / 2 - d * 0.08;
          const dd = i % 3 === 0 ? d * 0.035 : d * 0.02;
          return <View key={i} style={{ position: 'absolute', width: dd, height: dd, borderRadius: dd / 2, backgroundColor: '#111111', left: d / 2 + r * Math.sin(a) - dd / 2, top: d / 2 - r * Math.cos(a) - dd / 2 }} />;
        })}
        {hand(h * 30, d * 0.24, d * 0.035, '#111111')}
        {hand(m * 6, d * 0.36, d * 0.025, '#111111')}
        {seconds && hand(s * 6, d * 0.4, Math.max(1.5, d * 0.008), theme.accent)}
        <View style={{ position: 'absolute', left: d / 2 - d * 0.03, top: d / 2 - d * 0.03, width: d * 0.06, height: d * 0.06, borderRadius: d * 0.03, backgroundColor: theme.accent }} />
      </View>
    </View>
  );
});

const DigitalClock = memo(function DigitalClock({ h, width, height, theme, opts }: WProps) {
  const now = useTick(60000);
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  const showDate = opts.showDate ?? h >= 2;
  const fs = Math.min(height * (showDate ? 0.5 : 0.64), width / 3.1);
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Dot size={fs} accessibilityLabel={`São ${hh} e ${mm}`}>{hh}<Dot size={fs} color={theme.accent}>:</Dot>{mm}</Dot>
      {showDate && <T muted size={Math.min(16, height * 0.12)} style={{ textTransform: 'capitalize' }}>{now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</T>}
    </View>
  );
});

const DateW = memo(function DateW({ w, h, width, height }: WProps) {
  const now = useTick(60000);
  const wide = w >= 2;
  const big = Math.min(height * (h >= 2 ? 0.42 : 0.5), wide ? width / 2.6 : width * 0.55);
  return (
    <View style={{ flex: 1, flexDirection: wide && h < 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: wide ? 12 : 0, padding: 8 }}>
      <Dot size={big}>{now.getDate()}</Dot>
      <T size={13} muted numberOfLines={2} style={[caps, { textAlign: 'center' }]}>
        {wide ? now.toLocaleDateString('pt-PT', { weekday: 'long', month: 'long' }) : now.toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '')}
      </T>
    </View>
  );
});

const WeatherW = memo(function WeatherW({ w, h, width, height }: WProps) {
  const [wx, setW] = useState<(Weather & { label: string }) | null>(null);
  const [err, setErr] = useState(false);
  const [n, setN] = useState(0);
  const press = usePress();
  useEffect(() => {
    let alive = true;
    setErr(false);
    getPlace().then(async (p) => { const r = await getWeather(p.lat, p.lon); if (alive) setW({ ...r, label: p.approximate ? p.label : 'Aqui' }); }).catch(() => { if (alive) setErr(true); });
    return () => { alive = false; };
  }, [n]);
  if (!wx) {
    return (
      <Pressable onPress={() => { if (err) setN((x) => x + 1); }} {...press} accessibilityRole="button" style={{ flex: 1, justifyContent: 'center', padding: 14 }}>
        <T muted size={13}>{err ? 'Tempo indisponível. Toque para tentar de novo.' : 'A ler o tempo'}</T>
      </Pressable>
    );
  }
  const t = Math.min(height * 0.42, width * (w >= 2 ? 0.26 : 0.36));
  if (w < 2) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Dot size={t}>{Math.round(wx.temp)}°</Dot><T size={11} muted numberOfLines={1}>{describe(wx.code)}</T></View>;
  return (
    <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <T size={12} muted style={caps} numberOfLines={1}>{wx.label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Dot size={t}>{Math.round(wx.temp)}°</Dot>
        <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
          <T size={h >= 2 ? 15 : 13} numberOfLines={1}>{describe(wx.code)}</T>
          <T size={12} muted>Máx. {Math.round(wx.max)}°, mín. {Math.round(wx.min)}°</T>
        </View>
      </View>
    </View>
  );
});

const BatteryW = memo(function BatteryW({ w, width, height, theme }: WProps) {
  const s = usePoller(controlPoll);
  const pct = s?.battery ?? null;
  const d = Math.min(height, w >= 2 ? height : width);
  const n = 20, r = d / 2 - d * 0.1;
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }} accessible accessibilityLabel={pct == null ? 'Bateria' : `Bateria a ${pct} por cento`}>
      <View style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}>
        {Array.from({ length: n }).map((_, i) => {
          const a = (i / n) * 2 * Math.PI, on = pct != null && i / n < pct / 100, dd = d * 0.045;
          return <View key={i} style={{ position: 'absolute', width: dd, height: dd, borderRadius: dd / 2, left: d / 2 + r * Math.sin(a) - dd / 2, top: d / 2 - r * Math.cos(a) - dd / 2, backgroundColor: on ? (pct! <= 15 ? theme.accent : theme.ink) : theme.line }} />;
        })}
        <Dot size={d * 0.24}>{pct == null ? '--' : pct}</Dot>
        {w < 2 && <T size={10} muted>{s?.charging ? 'a carregar' : '%'}</T>}
      </View>
      {w >= 2 && <View style={{ flexShrink: 1 }}><T weight="600">Bateria</T><T size={13} muted>{pct == null ? 'Sem leitura' : s?.charging ? `${pct}%, a carregar` : `${pct}%`}</T></View>}
    </View>
  );
});

const TorchW = memo(function TorchW({ w, width, height, theme }: WProps) {
  const s = usePoller(controlPoll);
  const press = usePress();
  const on = !!s?.torch;
  const d = Math.min(height, w >= 2 ? height : width);
  return (
    <Pressable onPress={() => { if (!Ponto) return; tap('light'); try { Ponto.setTorch(!on); } catch {} controlPoll.read(); }} {...press} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel="Lanterna"
      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: d, backgroundColor: on ? theme.accent : 'transparent' }}>
      <View style={{ width: d * 0.3, height: d * 0.3, borderRadius: d * 0.15, borderWidth: d * 0.04, borderColor: on ? '#FFFFFF' : theme.accent, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: d * 0.08, height: d * 0.08, borderRadius: d * 0.04, backgroundColor: on ? '#FFFFFF' : theme.accent }} />
      </View>
      {w >= 2 && <T weight="600" style={{ color: on ? '#FFFFFF' : theme.ink }}>{on ? 'Lanterna ligada' : 'Lanterna'}</T>}
    </Pressable>
  );
});

const MusicW = memo(function MusicW({ h, theme }: WProps) {
  const p = usePlayer();
  const { go } = useNav();
  const press = usePress();
  const ext = usePoller(mediaPoll, !p.track);
  const title = p.track?.title ?? ext?.title ?? 'Nada a tocar';
  const sub = p.track?.subtitle ?? ext?.artist ?? 'Toque para abrir a Música';
  const playing = p.track ? p.playing : !!ext?.playing;
  const tall = h >= 2;
  const ctl = !p.track && !!ext?.active;
  const media = (a: 'previous' | 'toggle' | 'next') => { try { Ponto?.mediaAction(a); } catch {} mediaPoll.read(); };
  const toggle = () => { tap('light'); if (p.track) p.toggle(); else if (ctl) media('toggle'); else go('audio'); };
  const btn = (label: string, onPress: () => void, child: React.ReactNode, solid = false) => (
    <Pressable onPress={onPress} {...press} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: solid ? theme.invert : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{child}</Pressable>
  );
  const playIcon = playing
    ? <View style={{ flexDirection: 'row', gap: 4 }}><View style={{ width: 4, height: 14, backgroundColor: theme.onInvert, borderRadius: 1 }} /><View style={{ width: 4, height: 14, backgroundColor: theme.onInvert, borderRadius: 1 }} /></View>
    : <View style={{ marginLeft: 3, width: 0, height: 0, borderTopWidth: 8, borderBottomWidth: 8, borderLeftWidth: 13, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: theme.onInvert }} />;
  const skip = (next: boolean) => (
    <View style={{ flexDirection: next ? 'row' : 'row-reverse', alignItems: 'center' }}>
      <View style={next
        ? { width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderLeftWidth: 9, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: theme.ink }
        : { width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderRightWidth: 9, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderRightColor: theme.ink }} />
      <View style={{ width: 2, height: 12, backgroundColor: theme.ink }} />
    </View>
  );
  return (
    <Pressable onPress={() => (p.track ? go('audio', 'player') : go('audio'))} {...press} style={{ flex: 1, padding: 14, flexDirection: tall ? 'column' : 'row', alignItems: tall ? 'stretch' : 'center', justifyContent: 'space-between', gap: 10 }} accessibilityRole="button" accessibilityLabel={`${title}. Abrir a Música`}>
      <View style={{ flex: tall ? 0 : 1 }}>
        <Bars playing={playing} color={theme.accent} />
        <T size={tall ? 17 : 14} weight="600" numberOfLines={tall ? 2 : 1} style={{ marginTop: 6 }}>{title}</T>
        <T size={12} muted numberOfLines={1}>{sub}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: tall ? 'flex-end' : 'center', gap: 4 }}>
        {tall && ctl && btn('Anterior', () => media('previous'), skip(false))}
        {btn(playing ? 'Pausa' : 'Tocar', toggle, playIcon, true)}
        {tall && ctl && btn('Seguinte', () => media('next'), skip(true))}
      </View>
    </Pressable>
  );
});

/** Barras animadas do leitor; param quando nada toca ou quando o movimento está reduzido. */
function Bars({ playing, color }: { playing: boolean; color: string }) {
  const vals = useRef([0, 1, 2, 3].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    motionReduced().then((reduce) => {
      if (!alive || !playing || reduce) return;
      loop = Animated.loop(Animated.parallel(vals.map((v, i) => Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.3, duration: 260 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]))));
      loop.start();
    });
    return () => { alive = false; loop?.stop(); };
  }, [playing, vals]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 16 }}>
      {vals.map((v, i) => <Animated.View key={i} style={{ width: 4, height: 16, borderRadius: 2, backgroundColor: color, transform: [{ scaleY: v }] }} />)}
    </View>
  );
}

type Ev = { title: string; when: string };
const EventW = memo(function EventW({ h, theme }: WProps) {
  const { go } = useNav();
  const press = usePress();
  const [st, setSt] = useState<{ kind: 'loading' | 'denied' | 'none' | 'ok'; list?: Ev[]; total?: number }>({ kind: 'loading' });
  // Relê ao voltar ao NOTHING: depois de autorizar o calendário na configuração, o widget mostra logo os eventos.
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (st.kind !== 'denied') return;
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') setAgain((n) => n + 1); });
    return () => sub.remove();
  }, [st.kind]);
  useEffect(() => {
    if (Platform.OS === 'web') { setSt({ kind: 'none' }); return; }
    let alive = true;
    Calendar.getCalendarPermissionsAsync().then(async (p) => {
      if (p.status !== 'granted') { if (alive) setSt({ kind: 'denied' }); return; }
      const r = await readEvents(7);
      const next = r.events.filter((e) => e.end.getTime() > Date.now());
      if (!alive) return;
      if (!next.length) { setSt({ kind: 'none' }); return; }
      const today = new Date().toDateString();
      const list = next.slice(0, 6).map((e) => {
        const day = e.start.toDateString() === today ? 'Hoje' : e.start.toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '');
        return { title: e.title, when: e.allDay ? day : `${day}, ${e.start.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` };
      });
      setSt({ kind: 'ok', list, total: next.length });
    }).catch(() => { if (alive) setSt({ kind: 'none' }); });
    return () => { alive = false; };
  }, [again]);
  const show = Math.max(1, h * 2 - 1);
  const first = st.list?.[0];
  const many = st.kind === 'ok' && h >= 2;
  return (
    <Pressable onPress={() => { if (st.kind === 'denied' && openSetup('calendario')) return; go('calendar'); }} {...press} accessibilityRole="button" style={{ flex: 1, padding: 16, justifyContent: many ? 'flex-start' : 'space-between', gap: many ? 8 : 0 }}>
      <T size={12} muted style={caps}>{st.kind === 'ok' && !many ? first!.when : 'Agenda'}</T>
      {many ? (
        st.list!.slice(0, show).map((e, i, arr) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'baseline', paddingBottom: 6, borderBottomWidth: i < arr.length - 1 ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
            <T size={12} muted style={{ width: 86 }} numberOfLines={1}>{e.when}</T>
            <T size={15} weight="600" numberOfLines={1} style={{ flex: 1 }}>{e.title}</T>
          </View>
        ))
      ) : (
        <T size={15} weight="600" numberOfLines={2}>
          {st.kind === 'ok' ? first!.title : st.kind === 'denied' ? 'Configurar o calendário' : st.kind === 'loading' ? 'A ler a agenda' : 'Sem eventos nos próximos dias'}
        </T>
      )}
      {many && st.total! > show && <T size={12} muted>Mais {st.total! - show} esta semana</T>}
    </Pressable>
  );
});

const FERIADOS_AO: [number, number, string][] = [
  [1, 1, 'Ano Novo'], [2, 4, 'Início da Luta Armada'], [3, 8, 'Dia da Mulher'], [3, 23, 'Libertação da África Austral'], [4, 4, 'Dia da Paz'],
  [5, 1, 'Dia do Trabalhador'], [9, 17, 'Dia do Fundador da Nação'], [11, 2, 'Dia dos Finados'], [11, 11, 'Dia da Independência'], [12, 25, 'Natal'],
];
function nextHoliday(from = new Date()) {
  const t0 = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const all = [0, 1].flatMap((k) => FERIADOS_AO.map(([m, d, n]) => ({ n, t: new Date(from.getFullYear() + k, m - 1, d).getTime() })));
  const nx = all.filter((x) => x.t >= t0).sort((a, b) => a.t - b.t)[0];
  return { name: nx.n, days: Math.round((nx.t - t0) / 86400000) };
}

const HolidayW = memo(function HolidayW({ w, width, height, theme }: WProps) {
  const hd = nextHoliday(useTick(3600000));
  const big = Math.min(height * 0.4, width * (w >= 2 ? 0.22 : 0.4));
  return (
    <View style={{ flex: 1, padding: 12, flexDirection: w >= 2 ? 'row' : 'column', gap: w >= 2 ? 12 : 0, justifyContent: 'center', alignItems: 'center' }} accessible accessibilityLabel={`${hd.name} daqui a ${hd.days} dias`}>
      <Dot size={big}>{hd.days === 0 ? 'Hoje' : hd.days}<Dot size={big * 0.48} color={theme.accent}>{hd.days ? 'd' : ''}</Dot></Dot>
      <T size={w >= 2 ? 14 : 11} muted numberOfLines={2} style={{ textAlign: w >= 2 ? 'left' : 'center', flexShrink: 1 }}>{hd.name}</T>
    </View>
  );
});

const QuoteW = memo(function QuoteW({ w, h }: WProps) {
  const q = getQuoteOfDay() as any;
  const { go } = useNav();
  const press = usePress();
  const big = h >= 2;
  return (
    <Pressable onPress={() => go('motivation')} {...press} accessibilityRole="button" style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <T size={big ? (w >= 4 ? 20 : 17) : 14} numberOfLines={big ? h * 3 : 3}>{q.q ?? q.text}</T>
      <T size={12} muted numberOfLines={1}>{q.a ?? q.author}</T>
    </Pressable>
  );
});

const LearnW = memo(function LearnW({ height }: WProps) { return <LearnWidget height={height} />; });

const FdaieW = memo(function FdaieW({ w, theme }: WProps) {
  const press = usePress();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    motionReduced().then((r) => {
      if (r || !alive) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]));
      loop.start();
    });
    return () => { alive = false; loop?.stop(); };
  }, [pulse]);
  return (
    <Pressable onPress={() => openAgentPanel({ kind: 'escrever' })} onLongPress={() => openAgentPanel({ kind: 'escrever', voice: true })} {...press} accessibilityRole="button" accessibilityLabel="Abrir a barra FDAIE" accessibilityHint="Toque sem largar para falar" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: w < 2 ? 'center' : 'flex-start', paddingHorizontal: 16, gap: 12 }}>
      <Animated.View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: theme.accent, transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.25] }) }] }} />
      {w >= 2 && <View style={{ flex: 1 }}><Dot size={20}>FDAIE</Dot><T size={12} muted numberOfLines={1}>Peça ou descreva um objectivo</T></View>}
    </Pressable>
  );
});

const SearchW = memo(function SearchW({ theme }: WProps) {
  const { go } = useNav();
  const press = usePress();
  return (
    <Pressable onPress={() => go(null, 'search')} {...press} accessibilityRole="search" accessibilityLabel="Pesquisar" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 10 }}>
      <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: theme.ink }} />
      <T muted>Pesquisar</T>
    </Pressable>
  );
});

const RENDER: Record<WidgetType, React.ComponentType<WProps>> = {
  clock: AnalogClock, digital: DigitalClock, date: DateW, weather: WeatherW, battery: BatteryW, torch: TorchW,
  music: MusicW, event: EventW, holiday: HolidayW, quote: QuoteW, fdaie: FdaieW, search: SearchW, aprende: LearnW,
};

// ---- caixa de cada widget

type BoxProps = {
  item: Placed; left: number; top: number; w: number; h: number; wPx: number; hPx: number; cell: number; radius: number;
  editing: boolean; selected: boolean; dragging: boolean;
  register: (id: string, v: Animated.ValueXY | null) => void;
  onLongPress: (id: string) => void; onPressIn: (id: string) => void; onPressOut: (id: string) => void;
};

/** Aparência comum dos widgets de uma página: cor por baixo, transparência, texto e desfocagem gerais. */
type Look = { under: string; wall: boolean; transparency: number | null; ink: InkPref; blur: boolean };
const LookCtx = createContext<Look>({ under: '#000000', wall: false, transparency: null, ink: 'auto', blur: false });

const toHexColor = (c: string) => { const [r, g, b] = parseColor(c); return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''); };

const WidgetBox = memo(function WidgetBox(p: BoxProps) {
  const { theme } = useTheme();
  const look = useContext(LookCtx);
  const def = WIDGETS[p.item.type];
  const W = RENDER[p.item.type];
  const opts = p.item.opts ?? {};
  const bg = opts.bg ?? def.bg ?? 'cartao';
  const ready = useDeferred(!!def.heavy);
  const pos = useRef(new Animated.ValueXY({ x: p.left, y: p.top })).current;
  const first = useRef(true);
  useEffect(() => { p.register(p.item.id, pos); return () => p.register(p.item.id, null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (p.dragging) return;
    animateValue(pos, { x: p.left, y: p.top }, { spring: SPRING.ui });
  }, [p.left, p.top]); // eslint-disable-line react-hooks/exhaustive-deps
  const inkPref: InkPref = opts.ink ?? look.ink;
  const tr = opts.transparency !== undefined ? opts.transparency : look.transparency;
  // Contraste automático: cor do texto e opacidade escolhidas para 4,5:1; as escolhas manuais mandam quando existem.
  const surf = useMemo(() => {
    if (bg === 'invertido') return null;
    if (bg === 'transparente') {
      if (inkPref === 'auto' && !look.wall) return null;
      const ink = inkPref === 'claro' ? INK_LIGHT : inkPref === 'escuro' ? INK_DARK : contrast(INK_LIGHT, look.under) >= contrast(INK_DARK, look.under) ? INK_LIGHT : INK_DARK;
      return surfaceFor(ink === INK_LIGHT ? '#141414' : '#FFFFFF', 0, look.under, ink === INK_LIGHT ? 'claro' : 'escuro', false);
    }
    if (tr === null && inkPref === 'auto') return null;
    const alpha = tr === null ? parseColor(theme.card)[3] : 1 - Math.max(0, Math.min(100, tr)) / 100;
    return surfaceFor(toHexColor(theme.card), alpha, look.under, inkPref, tr === null);
  }, [bg, inkPref, tr, look.under, look.wall, theme.card]);
  const patch = useMemo<Partial<Theme> | null>(() => {
    if (bg === 'invertido') return { ink: theme.onInvert, muted: theme.onInvert, card: theme.invert, invert: theme.ink, onInvert: theme.bg, line: theme.muted };
    if (!surf) return null;
    const lightText = surf.ink === INK_LIGHT;
    return { card: surf.card, ink: surf.ink, muted: surf.muted, soft: surf.soft, line: surf.line, invert: surf.ink, onInvert: lightText ? INK_DARK : INK_LIGHT };
  }, [bg, theme, surf]);
  // Os widgets estão dentro do alvo da desfocagem (BlurTargetView do App.tsx): uma desfocagem aqui faria o Android
  // desenhar o alvo dentro de si mesmo e fechar a app (ver Glass em packages/ui/kit.tsx). Com o fundo do Android
  // visível, por trás do widget só há esse fundo, que fica fora do alvo: a desfocagem nem se via.
  const blur = false;
  const wTheme = useMemo(() => (patch ? { ...theme, ...patch } : theme), [patch, theme]);
  const id = p.item.id;
  const press = useMemo(() => ({ onLongPress: () => p.onLongPress(id), onPressOut: () => p.onPressOut(id), delayLongPress: 350 }), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const round = def.round && p.w === p.h;
  const radius = round ? Math.min(p.wPx, p.hPx) / 2 : p.radius;
  const content = (
    <View style={{ flex: 1 }} pointerEvents={p.editing || p.selected ? 'none' : 'auto'}>
      <PressCtx.Provider value={press}>
        {ready
          ? <W size={sizeOf(p.w, p.h)} w={p.w} h={p.h} cell={p.cell} width={p.wPx} height={p.hPx} theme={wTheme} opts={opts} />
          : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.line }} /></View>}
      </PressCtx.Provider>
    </View>
  );
  return (
    <Animated.View style={{ position: 'absolute', left: 0, top: 0, width: p.wPx, height: p.hPx, zIndex: p.selected || p.dragging ? 10 : 1, transform: [...pos.getTranslateTransform(), { scale: p.dragging ? 1.04 : 1 }] }}>
      <Pressable onLongPress={press.onLongPress} onPressIn={() => p.onPressIn(id)} onPressOut={press.onPressOut} delayLongPress={350}
        accessibilityRole="button" accessibilityLabel={def.label} accessibilityHint="Toque sem largar para mover, redimensionar ou remover"
        style={{ flex: 1, borderRadius: radius, backgroundColor: bg === 'transparente' ? 'transparent' : bg === 'invertido' ? theme.invert : (surf?.card ?? theme.card), overflow: 'hidden', opacity: p.dragging ? 0.92 : 1 }}>
        {blur && <BlurView style={StyleSheet.absoluteFill} intensity={45} tint={(patch?.ink ?? theme.ink) === INK_DARK ? 'light' : 'dark'} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget as any} blurReductionFactor={4} />}
        {patch ? <ThemeOverride patch={patch}>{content}</ThemeOverride> : content}
      </Pressable>
    </Animated.View>
  );
});

type Side = 'top' | 'bottom' | 'left' | 'right';

/** Pega da moldura: arrastar muda o tamanho célula a célula. */
function Handle({ side, rect, onStart, onMove, onEnd }: {
  side: Side; rect: { left: number; top: number; width: number; height: number };
  onStart: () => void; onMove: (side: Side, dx: number, dy: number) => void; onEnd: () => void;
}) {
  const { theme } = useTheme();
  const live = useRef({ onStart, onMove, onEnd });
  live.current = { onStart, onMove, onEnd };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => live.current.onStart(),
    onPanResponderMove: (_, g) => live.current.onMove(side, g.dx, g.dy),
    onPanResponderRelease: () => live.current.onEnd(),
    onPanResponderTerminate: () => live.current.onEnd(),
    onPanResponderTerminationRequest: () => false,
  })).current;
  const d = 18;
  const cx = side === 'left' ? rect.left : side === 'right' ? rect.left + rect.width : rect.left + rect.width / 2;
  const cy = side === 'top' ? rect.top : side === 'bottom' ? rect.top + rect.height : rect.top + rect.height / 2;
  return (
    <View {...pan.panHandlers} accessibilityLabel={side === 'top' || side === 'bottom' ? 'Pega para mudar a altura' : 'Pega para mudar a largura'} hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: theme.accent, borderWidth: 3, borderColor: '#FFFFFF', zIndex: 30 }} />
  );
}

export function WidgetGrid({ page = 0, editing = false, scale = 1, clearSignal = 0, onBusyChange, onAddWidget }: {
  page?: number; editing?: boolean; scale?: number; clearSignal?: number;
  onBusyChange?: (busy: boolean) => void; onAddWidget?: () => void;
}) {
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const wall = useWall();
  const pages = usePages();
  const layout = useMemo(() => pages[page] ?? [], [pages, page]);
  const [sel, setSel] = useState<string | null>(null);
  const [preview, setPreviewState] = useState<Box[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [settings, setSettings] = useState<string | null>(null);
  const [agentFor, setAgentFor] = useState<string | null>(null);
  const [menuW, setMenuW] = useState(280);
  const gap = 12;
  const usable = Math.min(width, 720) - 2 * (prefs.margin ?? 20);
  const cols = prefs.homeCols || (width >= 600 ? 6 : 4);
  const cell = (usable - gap * (cols - 1)) / cols;
  // Com linhas escolhidas, a altura das células reparte o ecrã por essas linhas (dentro de limites legíveis).
  const wantRows = prefs.homeRows || 0;
  const cellH = wantRows ? clamp((height - insets.top - insets.bottom - DOCK_SPACE - 72 - gap * (wantRows - 1)) / wantRows, cell * 0.6, cell * 1.4) : cell;
  const stepX = cell + gap;
  const stepY = cellH + gap;
  const look = useMemo<Look>(() => ({
    under: wall.enabled && Platform.OS === 'android' ? underColor(wall, '#333333') : toHexColor(theme.bg === 'transparent' ? (theme.mode === 'dark' ? '#0A0A0A' : '#EEEEEB') : theme.bg),
    wall: wall.enabled && Platform.OS === 'android',
    transparency: prefs.widgetTransparency ?? null,
    ink: prefs.widgetInk ?? 'auto',
    blur: !!prefs.widgetBlur,
  }), [wall, theme.bg, theme.mode, prefs.widgetTransparency, prefs.widgetInk, prefs.widgetBlur]);
  const boxes = useMemo(() => resolve(layout, cols), [layout, cols]);
  const shown = preview ?? boxes;
  const rowsUsed = shown.reduce((m, b) => Math.max(m, b.y + b.h), 0);
  const rows = rowsUsed + (editing || sel ? 1 : 0);
  const posMap = useRef(new Map<string, Animated.ValueXY>()).current;
  const previewRef = useRef<Box[] | null>(null);
  const pending = useRef<string | null>(null);
  const handleActive = useRef(false);
  const mode = useRef<'idle' | 'move' | 'resize'>('idle');
  const start = useRef<Box | null>(null);
  const lastRect = useRef('');
  const busyCb = useRef(onBusyChange);
  busyCb.current = onBusyChange;
  const setPreview = (b: Box[] | null) => { previewRef.current = b; setPreviewState(b); };

  const commit = useCallback((b: Box[]) => setPageLayout(page, normalize(b)), [page]);
  const select = useCallback((id: string | null) => { setSel(id); busyCb.current?.(!!id); }, []);
  useEffect(() => { if (clearSignal) select(null); }, [clearSignal, select]);
  useEffect(() => { if (sel && !layout.some((l) => l.id === sel)) select(null); }, [layout, sel, select]);
  useBackIntercept(() => { if (sel) { select(null); return true; } return false; });
  // Se a grelha sair do ecrã com um widget seleccionado, o ecrã inicial volta a aceitar gestos.
  useEffect(() => () => busyCb.current?.(false), []);

  const register = useCallback((id: string, v: Animated.ValueXY | null) => { if (v) posMap.set(id, v); else posMap.delete(id); }, [posMap]);
  const onLongPress = useCallback((id: string) => { tap('warn'); pending.current = id; select(id); }, [select]);
  const live = useRef({ sel, boxes, layout, cols, stepX, stepY, scale, commit });
  live.current = { sel, boxes, layout, cols, stepX, stepY, scale, commit };
  const onPressIn = useCallback((id: string) => { if (live.current.sel === id) pending.current = id; }, []);
  const onPressOut = useCallback((id: string) => { if (mode.current === 'idle' && pending.current === id) pending.current = null; }, []);

  const rectKey = (r: Rect) => `${r.x},${r.y},${r.w},${r.h}`;
  const tryRect = (id: string, r: Rect) => {
    const k = rectKey(r);
    if (k === lastRect.current) return;
    lastRect.current = k;
    tap('select');
    setPreview(resolve(live.current.layout, live.current.cols, { id, ...r }));
  };

  // Arrastar o widget: segue o dedo e encaixa na célula mais próxima; os outros afastam-se.
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => {
      if (pending.current && !handleActive.current && Math.hypot(g.dx, g.dy) > 8) { mode.current = 'move'; return true; }
      return false;
    },
    onPanResponderGrant: () => {
      const box = live.current.boxes.find((b) => b.item.id === pending.current);
      if (!box) { mode.current = 'idle'; return; }
      start.current = box;
      lastRect.current = rectKey(box);
      setDragId(box.item.id);
    },
    onPanResponderMove: (_, g) => {
      const b = start.current;
      if (mode.current !== 'move' || !b) return;
      const { stepX: sx, stepY: sy, scale: sc, cols: cs } = live.current;
      const left = b.x * sx + g.dx / sc, top = b.y * sy + g.dy / sc;
      posMap.get(b.item.id)?.setValue({ x: left, y: top });
      tryRect(b.item.id, { x: clamp(Math.round(left / sx), 0, cs - b.w), y: Math.max(0, Math.round(top / sy)), w: b.w, h: b.h });
    },
    onPanResponderRelease: () => endMove(),
    onPanResponderTerminate: () => endMove(),
    onPanResponderTerminationRequest: () => false,
  })).current;

  function endMove() {
    const b = start.current;
    if (mode.current === 'move' && b) {
      const pv = previewRef.current;
      const final = (pv ?? live.current.boxes).find((x) => x.item.id === b.item.id);
      const v = posMap.get(b.item.id);
      if (final && v) {
        const to = { x: final.x * live.current.stepX, y: final.y * live.current.stepY };
        animateValue(v, to, { spring: SPRING.flick });
      }
      if (pv) live.current.commit(pv);
      setPreview(null);
    }
    mode.current = 'idle';
    pending.current = null;
    start.current = null;
    setDragId(null);
  }

  // Pegas da moldura: redimensionar em células, com um toque leve a cada célula.
  const handleStart = () => {
    handleActive.current = true;
    mode.current = 'resize';
    const box = live.current.boxes.find((b) => b.item.id === live.current.sel) ?? null;
    start.current = box;
    if (box) lastRect.current = rectKey(box);
  };
  const handleMove = (side: Side, dxRaw: number, dyRaw: number) => {
    const b = start.current;
    if (!b) return;
    const d = WIDGETS[b.item.type], cs = live.current.cols;
    const dc = Math.round(dxRaw / (live.current.stepX * live.current.scale)), dr = Math.round(dyRaw / (live.current.stepY * live.current.scale));
    const minW = Math.min(d.min[0], cs), maxW = Math.min(d.max[0], cs);
    let { x, y, w, h } = b;
    if (side === 'right') w = clamp(b.w + dc, minW, Math.min(maxW, cs - b.x));
    if (side === 'left') { x = Math.max(0, clamp(b.x + dc, b.x + b.w - maxW, b.x + b.w - minW)); w = b.x + b.w - x; }
    if (side === 'bottom') h = clamp(b.h + dr, d.min[1], d.max[1]);
    if (side === 'top') { y = Math.max(0, clamp(b.y + dr, b.y + b.h - d.max[1], b.y + b.h - d.min[1])); h = b.y + b.h - y; }
    tryRect(b.item.id, { x, y, w, h });
  };
  const handleEnd = () => {
    handleActive.current = false;
    mode.current = 'idle';
    start.current = null;
    const pv = previewRef.current;
    if (pv) live.current.commit(pv);
    setPreview(null);
  };

  const remove = (id: string) => { tap('warn'); select(null); commit(boxes.filter((b) => b.item.id !== id)); };
  const resizeTo = (id: string, w: number, h: number) => {
    const b = boxes.find((x) => x.item.id === id);
    if (b) commit(resolve(layout, cols, { id, x: Math.min(b.x, cols - w), y: b.y, w, h }));
  };
  const cycleSize = (id: string) => {
    const b = boxes.find((x) => x.item.id === id);
    if (!b) return;
    const list = presetsFor(b.item.type, cols);
    if (!list.length) return;
    const i = list.findIndex(([w, h]) => w === b.w && h === b.h);
    const [w, h] = list[(i + 1) % list.length];
    tap('select');
    resizeTo(id, w, h);
  };
  const setOpts = (id: string, patch: WidgetOpts) => setPageLayout(page, layout.map((l) => (l.id === id ? { ...l, opts: { ...l.opts, ...patch } } : l)));

  if (!layout.length && !editing) {
    return (
      <Pressable onPress={onAddWidget} accessibilityRole="button" style={{ padding: 28, borderRadius: 28, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.line, alignItems: 'center', gap: 6 }}>
        <Dot size={22}>Página vazia</Dot>
        <T muted size={13}>Toque para adicionar widgets</T>
      </Pressable>
    );
  }

  const radius = prefs.widgetRadius ? prefs.widgetRadius : Math.min(Math.min(cell, cellH) * 0.42, 28);
  const selBox = sel ? shown.find((b) => b.item.id === sel) : undefined;
  const selRect = selBox ? { left: selBox.x * stepX - 4, top: selBox.y * stepY - 4, width: selBox.w * cell + (selBox.w - 1) * gap + 8, height: selBox.h * cellH + (selBox.h - 1) * gap + 8 } : null;
  const menuTop = selRect ? (selRect.top >= 56 ? selRect.top - 54 : selRect.top + selRect.height + 10) : 0;
  const menuLeft = selRect ? clamp(selRect.left + selRect.width / 2 - menuW / 2, -12, usable - menuW + 12) : 0;
  const settingsItem = settings ? layout.find((l) => l.id === settings) ?? null : null;

  return (
    <LookCtx.Provider value={look}>
    <View {...pan.panHandlers} style={{ height: Math.max(1, rows) * cellH + Math.max(0, rows - 1) * gap, width: usable, alignSelf: 'center' }}>
      {(editing || !!sel) && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: rows * cols }).map((_, i) => {
            const cx = (i % cols) * stepX + cell / 2, cy = Math.floor(i / cols) * stepY + cellH / 2;
            return <View key={i} style={{ position: 'absolute', left: cx - 2, top: cy - 2, width: 4, height: 4, borderRadius: 2, backgroundColor: theme.line }} />;
          })}
        </View>
      )}
      {!!sel && <Pressable onPress={() => select(null)} accessibilityLabel="Terminar a edição do widget" style={StyleSheet.absoluteFill} />}
      {shown.map((b) => (
        <WidgetBox key={b.item.id} item={b.item} left={b.x * stepX} top={b.y * stepY} w={b.w} h={b.h}
          wPx={b.w * cell + (b.w - 1) * gap} hPx={b.h * cellH + (b.h - 1) * gap} cell={Math.min(cell, cellH)} radius={radius}
          editing={editing} selected={sel === b.item.id} dragging={dragId === b.item.id}
          register={register} onLongPress={onLongPress} onPressIn={onPressIn} onPressOut={onPressOut} />
      ))}
      {selRect && selBox && !dragId && (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', left: selRect.left, top: selRect.top, width: selRect.width, height: selRect.height, borderRadius: radius + 4, borderWidth: 2, borderColor: theme.accent, zIndex: 20 }} />
          {(['top', 'bottom', 'left', 'right'] as const).map((side) => <Handle key={side} side={side} rect={selRect} onStart={handleStart} onMove={handleMove} onEnd={handleEnd} />)}
          <View pointerEvents="none" style={{ position: 'absolute', left: selRect.left + selRect.width - 52, top: selRect.top + selRect.height - 30, zIndex: 25, paddingHorizontal: 8, height: 20, borderRadius: 10, backgroundColor: theme.invert, justifyContent: 'center' }}>
            <T size={11} weight="700" style={{ color: theme.onInvert }}>{`${selBox.w} x ${selBox.h}`}</T>
          </View>
          {!preview && (
            <View onLayout={(e) => setMenuW(e.nativeEvent.layout.width)}
              style={{ position: 'absolute', top: menuTop, left: menuLeft, zIndex: 40, maxWidth: usable + 24, flexDirection: 'row', alignItems: 'stretch', backgroundColor: theme.invert, borderRadius: 22, overflow: 'hidden' }}>
              {[
                { label: 'Remover', on: () => remove(selBox.item.id) },
                { label: 'Definições do widget', on: () => setSettings(selBox.item.id) },
                { label: 'Redimensionar', on: () => cycleSize(selBox.item.id) },
                ...(appActions(WIDGET_APPS[selBox.item.type] ?? [], listTools(), {}, 1).length ? [{ label: 'Acções FDAIE', on: () => setAgentFor(selBox.item.type) }] : []),
              ].map((a, i) => (
                <Pressable key={a.label} onPress={a.on} accessibilityRole="button" accessibilityLabel={a.label}
                  style={({ pressed }) => ({ minHeight: 44, flexShrink: 1, paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center', borderLeftWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: theme.muted, opacity: pressed ? 0.6 : 1 })}>
                  <T size={12} weight="600" numberOfLines={2} style={{ color: i === 0 ? theme.accent : theme.onInvert, textAlign: 'center', lineHeight: 15 }}>{a.label}</T>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
      <Sheet visible={!!agentFor} onClose={() => setAgentFor(null)} style={{ paddingHorizontal: 24, gap: 8 }}>
        <Dot size={22}>{agentFor ? WIDGETS[agentFor as WidgetType]?.label ?? 'Widget' : 'Widget'}</Dot>
        <T size={14} muted>O que o FDAIE pode fazer a partir deste widget. O que é externo pede sempre confirmação.</T>
        {!!agentFor && <AgentActions apps={WIDGET_APPS[agentFor] ?? []} onClose={() => setAgentFor(null)} max={6} />}
      </Sheet>
      <WidgetSettings item={settingsItem} cols={cols} onClose={() => setSettings(null)}
        onSize={(w, h) => { if (settingsItem) resizeTo(settingsItem.id, w, h); }}
        onOpts={(o) => { if (settingsItem) setOpts(settingsItem.id, o); }}
        onRemove={() => { if (settingsItem) { setSettings(null); remove(settingsItem.id); } }} />
    </View>
    </LookCtx.Provider>
  );
}

/** Definições de um widget: tamanho em células, fundo e opções próprias. */
function WidgetSettings({ item, cols, onClose, onSize, onOpts, onRemove }: {
  item: Placed | null; cols: number; onClose: () => void; onSize: (w: number, h: number) => void; onOpts: (o: WidgetOpts) => void; onRemove: () => void;
}) {
  if (!item) return null;
  const def = WIDGETS[item.type];
  const [w, h] = spanOf(item, cols);
  const opts = item.opts ?? {};
  const bg = opts.bg ?? def.bg ?? 'cartao';
  return (
    <Sheet visible onClose={onClose} style={{ paddingHorizontal: 24 }}>
      <Dot size={22}>{def.label}</Dot>
      <T size={14} muted>Tamanho, em colunas e linhas</T>
      <Chips>{presetsFor(item.type, cols).map(([pw, ph]) => <Chip key={`${pw}x${ph}`} label={`${pw} x ${ph}`} active={pw === w && ph === h} onPress={() => onSize(pw, ph)} />)}</Chips>
      <T size={14} muted>Fundo</T>
      <Chips>
        {([['cartao', 'Cartão'], ['transparente', 'Transparente'], ['invertido', 'Invertido']] as const).map(([id, label]) => <Chip key={id} label={label} active={bg === id} onPress={() => onOpts({ bg: id })} />)}
      </Chips>
      {bg !== 'invertido' && (
        <>
          <T size={14} muted>Cor do texto</T>
          <Chips>
            {([[undefined, 'Como os outros'], ['auto', 'Automática'], ['claro', 'Clara'], ['escuro', 'Escura']] as const).map(([id, label]) => <Chip key={label} label={label} active={opts.ink === id} onPress={() => onOpts({ ink: id })} />)}
          </Chips>
          <T size={12} muted>Automática escolhe o texto claro ou escuro com contraste de pelo menos 4,5 para 1 sobre o fundo.</T>
        </>
      )}
      {bg === 'cartao' && (
        <>
          <T size={14} muted>Transparência do fundo</T>
          <Chips>
            <Chip label="Como os outros" active={opts.transparency === undefined} onPress={() => onOpts({ transparency: undefined })} />
            <Chip label="Automática" active={opts.transparency === null} onPress={() => onOpts({ transparency: null })} />
            {[0, 20, 40, 60, 80, 100].map((v) => <Chip key={v} label={`${v}%`} active={opts.transparency === v} onPress={() => onOpts({ transparency: v })} />)}
          </Chips>
        </>
      )}
      {def.options?.includes('seconds') && (
        <>
          <T size={14} muted>Ponteiro dos segundos</T>
          <Chips>
            <Chip label="Ligado" active={opts.seconds !== false} onPress={() => onOpts({ seconds: true })} />
            <Chip label="Desligado, gasta menos bateria" active={opts.seconds === false} onPress={() => onOpts({ seconds: false })} />
          </Chips>
        </>
      )}
      {def.options?.includes('date') && (
        <>
          <T size={14} muted>Data por baixo da hora</T>
          <Chips>
            <Chip label="Automática" active={opts.showDate === undefined} onPress={() => onOpts({ showDate: undefined })} />
            <Chip label="Mostrar" active={opts.showDate === true} onPress={() => onOpts({ showDate: true })} />
            <Chip label="Esconder" active={opts.showDate === false} onPress={() => onOpts({ showDate: false })} />
          </Chips>
        </>
      )}
      <Row title="Remover widget" onPress={onRemove} />
    </Sheet>
  );
}

/** Escolha de widgets para a página: lista com os tamanhos possíveis de cada um. */
export function WidgetPicker({ open, onClose, page = 0 }: { open: boolean; onClose: () => void; page?: number }) {
  if (!open) return null;
  return (
    <Sheet visible onClose={onClose} style={{ paddingHorizontal: 24 }} maxWidth={620}>
      <Dot size={22}>Widgets</Dot>
      <T size={13} muted>Toque para juntar à página. Depois, toque sem largar no widget para o mover ou redimensionar.</T>
      <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false}>
        {(Object.keys(WIDGETS) as WidgetType[]).map((t) => {
          const d = WIDGETS[t];
          return <Row key={t} title={d.label} subtitle={`De ${d.min[0]} x ${d.min[1]} a ${d.max[0]} x ${d.max[1]} células`} onPress={() => { tap('success'); addWidget(t, page); onClose(); }} />;
        })}
        <Row title="Repor a disposição original" subtitle="Volta aos widgets de origem, numa só página" onPress={() => { resetLayout(); onClose(); }} />
      </ScrollView>
    </Sheet>
  );
}
