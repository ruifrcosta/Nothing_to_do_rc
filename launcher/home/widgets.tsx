import React, { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ThemeOverride, useTheme, type Theme } from '@nothing/core/theme';
import { useBackIntercept } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { usePrefs, type InkPref } from '@nothing/core/launcher';
import { INK_DARK, INK_LIGHT, contrast, parseColor, surfaceFor, underColor, useWall } from '@nothing/core/wallpaper';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentActions, DOCK_SPACE } from '../launcherUi';
import { WIDGET_APPS, appActions } from '../agentico/pesquisa';
import { listTools } from '@nothing/services/agente/tools';
import { Dot, Sheet, T, blurTarget, tap } from '@nothing/ui/kit';
import { SPRING, animateValue } from '@nothing/ui/motion';
import {
  defaultSpan, getWidgetDef, limitsOf, listWidgetDefs, migratePages, onRegistryChange, presetsFor as registryPresets, registryVersion, validPagesShape,
  type Placed, type WidgetDef, type WidgetOpts, type WProps,
} from './widgetRegistry';
import { clamp, emptyHistory, firstFree, normalize, record, redo as redoH, resolve, sizeOf, spanOf as gridSpan, undo as undoH, type Box, type GridId, type History, type Rect } from './ecra/grelha';
import { PressCtx, useDeferred } from './ecra/base';
import { registerOrigem } from './ecra/widgets/origem';
import { registerHomeWidgets } from './ecra/widgets';
import { WidgetSettings } from './ecra/definicoesWidget';
import { tLauncher } from '../i18n';

export { useTick, usePoller, controlPoll, mediaPoll, type Poller } from './ecra/base';
export type { Placed, Size, WidgetBg, WidgetOpts, WProps } from './widgetRegistry';
export { WidgetPicker } from './ecra/adicionar';

/*
 * Motor de widgets do ecrã inicial, editado como no One UI: toque sem largar num widget mostra a moldura com
 * quatro pegas para redimensionar em células e o menu flutuante; arrastar o widget muda-o de célula e os outros
 * afastam-se. Os tipos de widget vêm do registo (widgetRegistry.ts); cada widget guarda colunas e linhas
 * (w x h) e desenha-se conforme o espaço. Cada mudança fica no histórico (desfazer e refazer).
 */

registerOrigem();
registerHomeWidgets();

/** Tipo de widget: qualquer tipo registado (os de origem mantêm os nomes de sempre). */
export type WidgetType = string;

/** Vista do registo como objecto (compatibilidade com o código que lia WIDGETS[tipo]); sempre actual. */
export const WIDGETS: Record<string, WidgetDef> = new Proxy({} as Record<string, WidgetDef>, {
  get: (_, k) => (typeof k === 'string' ? getWidgetDef(k) : undefined),
  has: (_, k) => typeof k === 'string' && !!getWidgetDef(k),
  ownKeys: () => listWidgetDefs().map((d) => d.type),
  getOwnPropertyDescriptor: (_, k) => {
    const d = typeof k === 'string' ? getWidgetDef(k) : undefined;
    return d ? { enumerable: true, configurable: true, writable: false, value: d } : undefined;
  },
});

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
const GRIDS_KEY = 'home:pagegrids';
let pagesCache: Placed[][] | null = null;
let history: History<Placed[][]> = emptyHistory(40);
const listeners = new Set<(l: Placed[][]) => void>();
const histListeners = new Set<(h: { canUndo: boolean; canRedo: boolean }) => void>();
const emitHist = () => { const s = { canUndo: history.past.length > 0, canRedo: history.future.length > 0 }; histListeners.forEach((f) => f(s)); };

/** Lê as páginas gravadas em qualquer versão (página única antiga incluída), sem perder ids nem tipos. */
async function loadPages(): Promise<Placed[][]> {
  const saved = migratePages(await load<unknown>(KEY, null));
  if (saved) return saved;
  const old = migratePages(await load<unknown>('home:widgets', null));
  return old ?? [DEFAULT_LAYOUT];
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
/** Grava as páginas. record guarda o estado anterior para Desfazer (mudanças feitas na edição). */
export function setPages(p: Placed[][], o: { record?: boolean } = {}) {
  if (o.record && pagesCache) { history = record(history, pagesCache); emitHist(); }
  pagesCache = p;
  listeners.forEach((f) => f(p));
  save(KEY, p);
}
const currentPages = () => pagesCache ?? [DEFAULT_LAYOUT];
/** Páginas actuais (lidas do armazenamento na primeira vez). */
export async function getPages(): Promise<Placed[][]> { if (!pagesCache) pagesCache = await loadPages(); return pagesCache; }
/** Forma válida de páginas (configurações importadas e ambientes): ids e tipos em texto; tipos desconhecidos ficam guardados. */
export const validPages = validPagesShape;
export const resetLayout = () => setPages([DEFAULT_LAYOUT], { record: true });
export const addPage = () => { setPages([...currentPages(), []], { record: true }); setPageGrids([...pageGridsCache, null]); };
export const removePage = (i: number) => {
  const p = currentPages();
  if (p.length <= 1) return;
  setPages(p.filter((_, k) => k !== i), { record: true });
  setPageGrids(pageGridsCache.filter((_, k) => k !== i));
};
function setPageLayout(page: number, l: Placed[]) {
  setPages(currentPages().map((x, i) => (i === page ? l : x)), { record: true });
}

/** Desfazer e refazer a última mudança nas páginas. */
export function undoPages(): boolean { const r = undoH(history, currentPages()); if (!r) return false; history = r.h; setPages(r.value); emitHist(); return true; }
export function redoPages(): boolean { const r = redoH(history, currentPages()); if (!r) return false; history = r.h; setPages(r.value); emitHist(); return true; }
export function useHistoryState() {
  const [s, setS] = useState({ canUndo: history.past.length > 0, canRedo: history.future.length > 0 });
  useEffect(() => { histListeners.add(setS); return () => { histListeners.delete(setS); }; }, []);
  return s;
}

/** Grelha própria de cada página (null segue a escolha geral). */
let pageGridsCache: (GridId | null)[] = [];
const gridListeners = new Set<(g: (GridId | null)[]) => void>();
load<(GridId | null)[]>(GRIDS_KEY, []).then((v) => { if (Array.isArray(v)) { pageGridsCache = v; gridListeners.forEach((f) => f(v)); } }).catch(() => {});
export function setPageGrids(g: (GridId | null)[]) { pageGridsCache = g; gridListeners.forEach((f) => f(g)); save(GRIDS_KEY, g); }
export const getPageGrids = () => pageGridsCache;
export function setPageGrid(page: number, g: GridId | null) { const next = [...pageGridsCache]; while (next.length <= page) next.push(null); next[page] = g; setPageGrids(next); }
export function usePageGrids() {
  const [g, setG] = useState(pageGridsCache);
  useEffect(() => { gridListeners.add(setG); setG(pageGridsCache); return () => { gridListeners.delete(setG); }; }, []);
  return g;
}

/** Volta a desenhar quando um módulo regista um tipo novo de widget. */
export function useRegistryVersion() {
  const [v, setV] = useState(registryVersion());
  useEffect(() => onRegistryChange(() => setV(registryVersion())), []);
  return v;
}

/** Junta um widget a uma página no primeiro espaço livre (usado também pelo FDAIE e pela folha de adicionar). */
export async function addWidget(type: WidgetType, page = 0, span?: [number, number], opts?: WidgetOpts, cols = 4) {
  const pages = pagesCache ?? (await loadPages());
  const [w, h] = span ?? defaultSpan(type, cols);
  const target = pages[page] ?? [];
  const at = firstFree(target, cols, w, h);
  const item: Placed = { id: `w${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, type, size: sizeOf(w, h), w, h, x: at.x, y: at.y, ...(opts ? { opts } : {}) };
  setPages(pages.map((p, i) => (i === page ? [...p, item] : p)), { record: true });
  return item.id;
}

// ---- grelha: tamanhos e posições

export const spanOf = gridSpan;
/** Posições em células de uma página, para pré-visualizações (Definições, Ambientes, galeria). */
export const layoutBoxes = (items: Placed[], cols: number) => resolve(items, cols).map((b) => ({ id: b.item.id, type: b.item.type, x: b.x, y: b.y, w: b.w, h: b.h, bg: b.item.opts?.bg ?? getWidgetDef(b.item.type)?.bg ?? 'cartao' }));
export const presetsFor = (type: string, cols: number) => registryPresets(type, cols);
/** Nomes dos tipos visíveis, para o FDAIE juntar widgets por nome. Lido no momento (inclui tipos registados depois). */
export const widgetLabels = () => Object.fromEntries(listWidgetDefs().filter((d) => !d.hidden).map((d) => [d.type, d.label])) as Record<string, string>;

/** Colunas e altura das células de uma página. */
export function useGridGeometry(page = 0) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const grids = usePageGrids();
  const own = grids[page];
  const gap = 12;
  const usable = Math.min(width, 720) - 2 * (prefs.margin ?? 20);
  const g = own === '4x6' ? { c: 4, r: 6 } : own === '5x7' ? { c: 5, r: 7 } : own === '6x8' ? { c: 6, r: 8 } : own === 'auto' ? { c: 0, r: 0 } : { c: prefs.homeCols, r: prefs.homeRows };
  const cols = g.c || (width >= 600 ? 6 : 4);
  const cell = (usable - gap * (cols - 1)) / cols;
  const cellH = g.r ? clamp((height - insets.top - insets.bottom - DOCK_SPACE - 72 - gap * (g.r - 1)) / g.r, cell * 0.6, cell * 1.4) : cell;
  return { cols, cell, cellH, gap, usable, rows: g.r };
}

// ---- espaço reservado para tipos que este telefone ainda não conhece

function Placeholder({ theme }: WProps) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 10 }}><T size={12} muted style={{ textAlign: 'center' }}>{tLauncher('widgets.widget_indisponivel_nesta_versao')}</T><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.line, marginTop: 6 }} /></View>;
}
const placeholderDef = (type: string): WidgetDef => ({ type, get label() { return tLauncher('widgets.widget_indisponivel'); }, family: 'ferramentas', sizes: ['1x1', '2x2', '4x4'], defaultSize: '2x2', render: Placeholder, hidden: true });
export const defOf = (type: string): WidgetDef => getWidgetDef(type) ?? placeholderDef(type);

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

/** Superfície e cores de um widget (fundo, texto com contraste automático, transparência). */
export function useWidgetSurface(type: string, opts: WidgetOpts) {
  const { theme } = useTheme();
  const look = useContext(LookCtx);
  const def = defOf(type);
  const bg = opts.bg ?? def.bg ?? 'cartao';
  const inkPref: InkPref = opts.ink ?? look.ink;
  const tr = opts.transparency !== undefined ? opts.transparency : look.transparency;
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
    if (bg === 'invertido') return { ink: theme.onInvert, muted: theme.onInvert, card: theme.invert, invert: theme.ink, onInvert: theme.solid, line: theme.muted };
    if (!surf) return null;
    const lightText = surf.ink === INK_LIGHT;
    return { card: surf.card, ink: surf.ink, muted: surf.muted, soft: surf.soft, line: surf.line, invert: surf.ink, onInvert: lightText ? INK_DARK : INK_LIGHT };
  }, [bg, theme, surf]);
  const wTheme = useMemo(() => (patch ? { ...theme, ...patch } : theme), [patch, theme]);
  const background = bg === 'transparente' ? 'transparent' : bg === 'invertido' ? theme.invert : (surf?.card ?? theme.card);
  // Linha fina dos temas com superfície de cartão ou contorno (tokens do tema), excepto nos widgets transparentes.
  const border = bg === 'cartao' && (theme.surface === 'cartao' || theme.surface === 'contorno') ? { borderWidth: Math.max(StyleSheet.hairlineWidth, Math.min(theme.stroke, 2)), borderColor: surf?.line ?? theme.line } : null;
  return { def, bg, patch, wTheme, background, border };
}

/** Desenha um widget registado num tamanho em píxeis, fora da grelha (disposições, pilhas, pré-visualizações). */
export const WidgetView = memo(function WidgetView({ type, w, h, width, height, opts, radius, preview, accessibilityLabel, onLongPress }: {
  type: string; w: number; h: number; width: number; height: number; opts?: WidgetOpts; radius?: number; preview?: boolean; accessibilityLabel?: string; onLongPress?: () => void;
}) {
  const { theme } = useTheme();
  const o = opts ?? {};
  const s = useWidgetSurface(type, o);
  const ready = useDeferred(!!s.def.heavy && !preview);
  const W = s.def.render;
  const r = radius ?? Math.min(theme.r?.l ?? 28, Math.min(width / w, height / h) * 0.42);
  const press = useMemo(() => ({ onLongPress, delayLongPress: 400 }), [onLongPress]);
  const content = (
    <View style={{ flex: 1 }} pointerEvents={preview ? 'none' : 'auto'}>
      <PressCtx.Provider value={press}>
        {ready ? <W size={sizeOf(w, h)} w={w} h={h} cell={Math.min(width / w, height / h)} width={width} height={height} theme={s.wTheme} opts={o} preview={preview} /> : <View style={{ flex: 1 }} />}
      </PressCtx.Provider>
    </View>
  );
  return (
    <View accessibilityLabel={accessibilityLabel} style={[{ width, height, borderRadius: s.def.round && w === h ? Math.min(width, height) / 2 : r, backgroundColor: s.background, overflow: 'hidden' }, s.border]}>
      {s.patch ? <ThemeOverride patch={s.patch}>{content}</ThemeOverride> : content}
      {!ready && <View style={{ position: 'absolute', alignSelf: 'center', top: height / 2 - 3, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.line }} />}
    </View>
  );
});

const WidgetBox = memo(function WidgetBox(p: BoxProps) {
  const { theme } = useTheme();
  const opts = p.item.opts ?? {};
  const s = useWidgetSurface(p.item.type, opts);
  const def = s.def;
  const W = def.render;
  const ready = useDeferred(!!def.heavy);
  const pos = useRef(new Animated.ValueXY({ x: p.left, y: p.top })).current;
  const first = useRef(true);
  useEffect(() => { p.register(p.item.id, pos); return () => p.register(p.item.id, null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (p.dragging) return;
    animateValue(pos, { x: p.left, y: p.top }, { spring: SPRING.ui });
  }, [p.left, p.top]); // eslint-disable-line react-hooks/exhaustive-deps
  // Os widgets estão dentro do alvo da desfocagem (BlurTargetView do App.tsx): uma desfocagem aqui faria o Android
  // desenhar o alvo dentro de si mesmo e fechar a app (ver Glass em packages/ui/kit.tsx).
  const blur = false;
  const id = p.item.id;
  const press = useMemo(() => ({ onLongPress: () => p.onLongPress(id), onPressOut: () => p.onPressOut(id), delayLongPress: 350 }), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const round = def.round && p.w === p.h;
  const radius = round ? Math.min(p.wPx, p.hPx) / 2 : p.radius;
  const content = (
    <View style={{ flex: 1 }} pointerEvents={p.editing || p.selected ? 'none' : 'auto'}>
      <PressCtx.Provider value={press}>
        {ready
          ? <W size={sizeOf(p.w, p.h)} w={p.w} h={p.h} cell={p.cell} width={p.wPx} height={p.hPx} theme={s.wTheme} opts={opts} />
          : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.line }} /></View>}
      </PressCtx.Provider>
    </View>
  );
  return (
    <Animated.View style={{ position: 'absolute', left: 0, top: 0, width: p.wPx, height: p.hPx, zIndex: p.selected || p.dragging ? 10 : 1, transform: [...pos.getTranslateTransform(), { scale: p.dragging ? 1.04 : 1 }] }}>
      <Pressable onLongPress={press.onLongPress} onPressIn={() => p.onPressIn(id)} onPressOut={press.onPressOut} delayLongPress={350}
        accessibilityRole="button" accessibilityLabel={def.label} accessibilityHint={tLauncher('widgets.toque_sem_largar_mover')}
        style={[{ flex: 1, borderRadius: radius, backgroundColor: s.background, overflow: 'hidden', opacity: p.dragging ? 0.92 : 1 }, s.border]}>
        {blur && <BlurView style={StyleSheet.absoluteFill} intensity={45} tint={(s.patch?.ink ?? theme.ink) === INK_DARK ? 'light' : 'dark'} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget as any} blurReductionFactor={4} />}
        {s.patch ? <ThemeOverride patch={s.patch}>{content}</ThemeOverride> : content}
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
  const vertical = side === 'top' || side === 'bottom';
  const lw = vertical ? 34 : 10, lh = vertical ? 10 : 34;
  const cx = side === 'left' ? rect.left : side === 'right' ? rect.left + rect.width : rect.left + rect.width / 2;
  const cy = side === 'top' ? rect.top : side === 'bottom' ? rect.top + rect.height : rect.top + rect.height / 2;
  return (
    <View {...pan.panHandlers} accessibilityLabel={vertical ? tLauncher('widgets.pega_mudar_altura') : tLauncher('widgets.pega_mudar_largura')} hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      style={{ position: 'absolute', left: cx - lw / 2, top: cy - lh / 2, width: lw, height: lh, borderRadius: 5, backgroundColor: theme.accent, borderWidth: 2, borderColor: '#FFFFFF', zIndex: 30 }} />
  );
}

export function WidgetGrid({ page = 0, editing = false, scale = 1, clearSignal = 0, onBusyChange, onAddWidget }: {
  page?: number; editing?: boolean; scale?: number; clearSignal?: number;
  onBusyChange?: (busy: boolean) => void; onAddWidget?: () => void;
}) {
  const { theme } = useTheme();
  const prefs = usePrefs();
  const wall = useWall();
  const pages = usePages();
  useRegistryVersion();
  const layout = useMemo(() => pages[page] ?? [], [pages, page]);
  const [sel, setSel] = useState<string | null>(null);
  const [preview, setPreviewState] = useState<Box[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [settings, setSettings] = useState<string | null>(null);
  const [agentFor, setAgentFor] = useState<string | null>(null);
  const [menuW, setMenuW] = useState(280);
  const { cols, cell, cellH, gap, usable } = useGridGeometry(page);
  const stepX = cell + gap;
  const stepY = cellH + gap;
  const look = useMemo<Look>(() => ({
    under: wall.enabled && Platform.OS === 'android' ? underColor(wall, '#333333') : toHexColor(theme.solid === 'transparent' ? (theme.mode === 'dark' ? '#0A0A0A' : '#EEEEEB') : theme.solid),
    wall: wall.enabled && Platform.OS === 'android',
    transparency: prefs.widgetTransparency ?? null,
    ink: prefs.widgetInk ?? 'auto',
    blur: !!prefs.widgetBlur,
  }), [wall, theme.solid, theme.mode, prefs.widgetTransparency, prefs.widgetInk, prefs.widgetBlur]);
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
      if (final && v) animateValue(v, { x: final.x * live.current.stepX, y: final.y * live.current.stepY }, { spring: SPRING.flick });
      if (pv) { tap('success'); live.current.commit(pv); }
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
    const { min, max } = limitsOf(b.item.type);
    const cs = live.current.cols;
    const dc = Math.round(dxRaw / (live.current.stepX * live.current.scale)), dr = Math.round(dyRaw / (live.current.stepY * live.current.scale));
    const minW = Math.min(min[0], cs), maxW = Math.min(max[0], cs);
    let { x, y, w, h } = b;
    if (side === 'right') w = clamp(b.w + dc, minW, Math.min(maxW, cs - b.x));
    if (side === 'left') { x = Math.max(0, clamp(b.x + dc, b.x + b.w - maxW, b.x + b.w - minW)); w = b.x + b.w - x; }
    if (side === 'bottom') h = clamp(b.h + dr, min[1], max[1]);
    if (side === 'top') { y = Math.max(0, clamp(b.y + dr, b.y + b.h - max[1], b.y + b.h - min[1])); h = b.y + b.h - y; }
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
        <Dot size={22}>{tLauncher('widgets.pagina_vazia')}</Dot>
        <T muted size={13}>{tLauncher('widgets.toque_adicionar_widgets')}</T>
      </Pressable>
    );
  }

  const radius = prefs.widgetRadius ? prefs.widgetRadius : Math.min(Math.min(cell, cellH) * 0.42, theme.r?.l ?? 28);
  const selBox = sel ? shown.find((b) => b.item.id === sel) : undefined;
  const selRect = selBox ? { left: selBox.x * stepX - 4, top: selBox.y * stepY - 4, width: selBox.w * cell + (selBox.w - 1) * gap + 8, height: selBox.h * cellH + (selBox.h - 1) * gap + 8 } : null;
  const menuTop = selRect ? (selRect.top >= 56 ? selRect.top - 54 : selRect.top + selRect.height + 10) : 0;
  const menuLeft = selRect ? clamp(selRect.left + selRect.width / 2 - menuW / 2, -12, usable - menuW + 12) : 0;
  const settingsItem = settings ? layout.find((l) => l.id === settings) ?? null : null;
  const appsOf = (type: string) => getWidgetDef(type)?.apps ?? WIDGET_APPS[type] ?? [];

  return (
    <LookCtx.Provider value={look}>
    <View {...pan.panHandlers} style={{ height: Math.max(1, rows) * cellH + Math.max(0, rows - 1) * gap, width: usable, alignSelf: 'center' }}>
      {(editing || !!sel) && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: rows * cols }).map((_, i) => {
            const x = (i % cols) * stepX, y = Math.floor(i / cols) * stepY;
            return <View key={i} style={{ position: 'absolute', left: x, top: y, width: cell, height: cellH, borderRadius: Math.min(cell, cellH) * 0.3, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, borderStyle: 'dashed', opacity: 0.7 }} />;
          })}
        </View>
      )}
      {!!sel && <Pressable onPress={() => select(null)} accessibilityLabel={tLauncher('widgets.terminar_edicao_widget')} style={StyleSheet.absoluteFill} />}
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
                { get label() { return tLauncher('widgets.remover'); }, on: () => remove(selBox.item.id) },
                { get label() { return tLauncher('widgets.definicoes'); }, on: () => setSettings(selBox.item.id) },
                { get label() { return tLauncher('widgets.tamanho'); }, on: () => cycleSize(selBox.item.id) },
                ...(appActions(appsOf(selBox.item.type), listTools(), {}, 1).length ? [{ get label() { return tLauncher('widgets.accoes_fdaie'); }, on: () => setAgentFor(selBox.item.type) }] : []),
              ].map((a, i) => (
                <Pressable key={a.label} onPress={a.on} accessibilityRole="button" accessibilityLabel={a.label === 'Tamanho' ? tLauncher('widgets.mudar_tamanho_seguinte') : a.label}
                  style={({ pressed }) => ({ minHeight: 44, flexShrink: 1, paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center', borderLeftWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: theme.muted, opacity: pressed ? 0.6 : 1 })}>
                  <T size={12} weight="600" numberOfLines={2} style={{ color: i === 0 ? theme.accent : theme.onInvert, textAlign: 'center', lineHeight: 15 }}>{a.label}</T>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
      <Sheet visible={!!agentFor} onClose={() => setAgentFor(null)} style={{ paddingHorizontal: 24, gap: 8 }}>
        <Dot size={22}>{agentFor ? defOf(agentFor).label : tLauncher('widgets.widget')}</Dot>
        <T size={14} muted>{tLauncher('widgets.fdaie_pode_fazer_partir')}</T>
        {!!agentFor && <AgentActions apps={appsOf(agentFor)} onClose={() => setAgentFor(null)} max={6} />}
      </Sheet>
      <WidgetSettings item={settingsItem} cols={cols} layout={layout} onClose={() => setSettings(null)}
        onSize={(w, h) => { if (settingsItem) resizeTo(settingsItem.id, w, h); }}
        onOpts={(o) => { if (settingsItem) setOpts(settingsItem.id, o); }}
        onLayout={(next) => setPageLayout(page, next)}
        onRemove={() => { if (settingsItem) { setSettings(null); remove(settingsItem.id); } }} />
    </View>
    </LookCtx.Provider>
  );
}
