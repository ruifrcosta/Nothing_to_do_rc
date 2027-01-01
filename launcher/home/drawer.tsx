import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Keyboard, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ponto, type InstalledApp } from '@nothing/native';
import { Opaco, useTheme } from '@nothing/core/theme';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { getModules, type ModuleDefinition } from '@nothing/core/registry';
import { getUsage } from '@nothing/core/usage';
import { nextApps, noteQuery, searchBoost } from '@nothing/core/learn';
import { NextApps } from '../learnUi';
import { searchActions } from '@nothing/core/search';
import { CATEGORY_LABEL, categoriesIn, categoryOf, type Category } from '../agentico/organizar';
import {
  addToFolder, appKey, createFolder, deleteFolder, dupKey, fold, folderKey, launcherAvailable, moduleKey, openInstalled, setPrefs,
  updateFolder, useDrawer, useInstalledApps, usePrefs, useSeen, type Duplicate, type Folder, type SortMode,
} from '@nothing/core/launcher';
import { Button, Chip, Chips, Dot, EmptyState, Expansao, Field, IconButton, Loading, MARGEM, Row, SearchField, Sheet, T, setUiBusy, tap } from '@nothing/ui/componentes';
import { AppIcon, AppMenu, FOLDER_COLORS, FolderIcon, IconFace, folderTint, useGridColumns, type FolderPreviewItem, type MenuTarget } from '../launcherUi';
import { SPRING, animateValue, isReduced, rubberband } from '@nothing/ui/motion';
import type { Retangulo } from '@nothing/ui/origem';
import { IconPlayContext } from '@nothing/ui/themedIcons';
import { ESPECIAIS, nomeDa, type CatId } from './gaveta/categorias';
import { demo, setArrumacao, useArrumacao, useMetaApps } from './gaveta/estado';
import { Biblioteca, CategoriaAberta, categoriaItem, itensDaGaveta, useMosaicos, type AccoesBiblioteca, type MosaicoGaveta } from './gaveta/biblioteca';
import { ListaAZ } from './gaveta/listaAZ';
import { GerirCategoria, GerirCategorias, MoverFolha } from './gaveta/gerir';
import { OrganizarGaveta } from './gaveta/definicoes';
import { tLauncher } from '../i18n';

/**
 * Gaveta de apps do FDAIE: três arrumações (docs/GAVETA.md). Categorias, por omissão, como a Biblioteca de apps
 * do iPhone (launcher/home/gaveta); Lista de A a Z com índice de letras; Grelha virtualizada com pastas, apps
 * escondidas, atalhos duplicados, três ordens, separadores, barra de letras e pesquisa instantânea.
 * Ideias de organização inspiradas no Lawnchair (Apache-2.0) e no One UI; código escrito de raiz.
 */

export type Entry = {
  key: string;
  kind: 'app' | 'module' | 'dup' | 'folder';
  label: string;
  /** Nome sem acentos e em minúsculas, para ordenar e procurar depressa. */
  sortKey: string;
  letter: string;
  app?: InstalledApp;
  module?: ModuleDefinition;
  dup?: Duplicate;
  folder?: Folder;
  children?: Entry[];
};

type ViewRef = React.ComponentRef<typeof View>;
const letterOf = (k: string) => { const c = k.charAt(0).toUpperCase(); return c >= 'A' && c <= 'Z' ? c : '#'; };
const usageOf = (e: Entry, u: Record<string, number>): number =>
  e.kind === 'folder' ? (e.children ?? []).reduce((s, c) => s + usageOf(c, u), 0) : e.app ? u[`app:${e.app.package}`] ?? 0 : e.module ? u[e.module.id] ?? 0 : 0;
const seenOf = (e: Entry, s: Record<string, number>): number =>
  e.kind === 'folder' ? Math.max(0, ...(e.children ?? []).map((c) => seenOf(c, s))) : e.app ? s[e.app.package] ?? 0 : 0;
const byName = (a: Entry, b: Entry) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0);

export function previewOf(e: Entry): FolderPreviewItem {
  return { key: e.key, image: e.app?.icon ?? null, glyph: e.module?.glyph, label: e.label, moduleId: e.module?.id, app: e.app ?? null };
}

export function toMenuTarget(e: Entry, folderId?: string): MenuTarget | null {
  if (e.app) return { kind: 'app', app: e.app, dup: e.dup, folderId };
  if (e.module) return { kind: 'module', m: e.module, dup: e.dup, folderId };
  return null;
}

/** Todas as entradas da gaveta, já com pastas, duplicados e apps escondidas resolvidos. */
export function useDrawerEntries() {
  const instaladas = useInstalledApps();
  // Na exportação web, uma página de revisão pode fingir apps instaladas (gaveta/estado.ts, demo).
  const d = demo();
  const apps = d ? d.apps : instaladas.apps;
  const loading = d ? false : instaladas.loading;
  const prefs = usePrefs();
  const data = useDrawer();
  const base = useMemo(() => {
    const map = new Map<string, Entry>();
    for (const m of getModules()) {
      const sortKey = fold(m.title);
      map.set(moduleKey(m.id), { key: moduleKey(m.id), kind: 'module', label: m.title, sortKey, letter: letterOf(sortKey), module: m });
    }
    const byPkg = new Map<string, Entry>();
    for (const a of apps) {
      const sortKey = fold(a.label);
      const e: Entry = { key: appKey(a), kind: 'app', label: a.label, sortKey, letter: letterOf(sortKey), app: a };
      map.set(e.key, e);
      if (!byPkg.has(a.package)) byPkg.set(a.package, e);
    }
    for (const d of data.dups) {
      // Se a app foi actualizada e mudou de actividade, o atalho segue o pacote.
      const t = map.get(d.target) ?? (d.target.startsWith('a:') ? byPkg.get(d.target.slice(2).split('/')[0]) : undefined);
      if (!t || t.kind === 'dup') continue;
      const sortKey = fold(d.label);
      map.set(dupKey(d.id), { ...t, key: dupKey(d.id), kind: 'dup', label: d.label, sortKey, letter: letterOf(sortKey), dup: d });
    }
    return map;
  }, [apps, data.dups]);

  return useMemo(() => {
    const hidden = new Set(prefs.hidden);
    const isHidden = (e: Entry) => (e.kind === 'app' ? hidden.has(e.app!.package) : hidden.has(e.key));
    const visible: Entry[] = [];
    const hiddenList: Entry[] = [];
    base.forEach((e) => (isHidden(e) ? hiddenList : visible).push(e));
    const folders: Entry[] = data.folders.map((f) => {
      const sortKey = fold(f.name);
      const children = f.items.map((k) => base.get(k)).filter((e): e is Entry => !!e && !isHidden(e));
      return { key: folderKey(f.id), kind: 'folder' as const, label: f.name, sortKey, letter: letterOf(sortKey), folder: f, children };
    }).filter((f) => f.children!.length > 0);
    const inFolder = new Set(folders.flatMap((f) => f.children!.map((c) => c.key)));
    const top = [...visible.filter((e) => !inFolder.has(e.key)), ...folders];
    return { base, visible, hiddenList, folders, top, loading, apps };
  }, [base, data.folders, prefs.hidden, loading, apps]);
}

// ---- movimento da gaveta

export type DrawerMotion = {
  progress: Animated.Value;
  isOpen: boolean;
  mounted: boolean;
  open: () => void;
  close: (instant?: boolean) => void;
  /** Gesto vertical: dyUp é a distância para cima desde o início; vyUp a velocidade para cima em px/ms. */
  drag: { begin: () => void; move: (dyUp: number) => void; end: (dyUp: number, vyUp: number) => void };
};

/**
 * Gaveta que segue o dedo: 0 fechada, 1 aberta. Mola do NOTHING ao largar, com a velocidade do gesto;
 * resistência elástica para lá dos limites; sem mola quando o sistema pede menos movimento.
 */
export function useDrawerMotion(): DrawerMotion {
  const { height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;
  const [isOpen, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const openRef = useRef(false);
  const start = useRef(0);
  const h = useRef(height);
  h.current = height;

  // A gaveta aberta conta como interface ocupada: as perguntas automáticas esperam que feche.
  useEffect(() => { setUiBusy('gaveta', isOpen); return () => setUiBusy('gaveta', false); }, [isOpen]);

  const settle = useCallback((to: 0 | 1, velocity = 0, instant = false) => {
    openRef.current = to === 1;
    setOpen(to === 1);
    if (to === 1) setMounted(true);
    else Keyboard.dismiss();
    progress.stopAnimation();
    if (instant) { progress.setValue(to); return; }
    // Completa: mola com a velocidade do gesto; Reduzida: transição curta; Desligada: salta.
    animateValue(progress, to, { spring: SPRING.sheet, velocity });
  }, [progress]);

  // Prepara a grelha pouco depois de o ecrã inicial aparecer, para a primeira abertura não engasgar.
  useEffect(() => { const t = setTimeout(() => setMounted(true), 1500); return () => clearTimeout(t); }, []);

  // O botão de início do telefone fecha a gaveta, como no One UI.
  useEffect(() => {
    if (!Ponto?.addListener) return;
    try {
      const sub = Ponto.addListener('onHome', () => settle(0, 0, true));
      return () => sub.remove();
    } catch { return undefined; }
  }, [settle]);

  const drag = useMemo(() => ({
    begin: () => { setMounted(true); progress.stopAnimation(); start.current = openRef.current ? 1 : 0; },
    move: (dyUp: number) => {
      const H = h.current;
      let px = start.current * H + dyUp;
      if (px > H) px = H + rubberband(px - H, H);
      else if (px < 0) px = rubberband(px, H);
      progress.setValue(px / H);
    },
    end: (dyUp: number, vyUp: number) => {
      const p = start.current + dyUp / h.current;
      const to: 0 | 1 = vyUp > 0.35 ? 1 : vyUp < -0.35 ? 0 : p > 0.4 ? 1 : 0;
      settle(to, (vyUp * 1000) / h.current);
    },
  }), [progress, settle]);

  return useMemo(() => ({ progress, isOpen, mounted, open: () => settle(1), close: (instant?: boolean) => settle(0, 0, instant), drag }), [progress, isOpen, mounted, settle, drag]);
}

/** Camada da gaveta por cima do ecrã inicial. Monta a grelha só na primeira abertura e mantém-na pronta. */
export const DrawerOverlay = memo(function DrawerOverlay({ motion }: { motion: DrawerMotion }) {
  const { theme } = useTheme();
  const { height } = useWindowDimensions();
  useBackIntercept(() => { if (motion.isOpen) { motion.close(); return true; } return false; });
  if (!motion.mounted) return null;
  const translateY = motion.progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0], extrapolate: 'clamp' });
  const opacity = motion.progress.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.92, 1], extrapolate: 'clamp' });
  return (
    <Animated.View pointerEvents={motion.isOpen ? 'auto' : 'none'} importantForAccessibility={motion.isOpen ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, { opacity, transform: [{ translateY }] }]}>
      {/* Opaca por inteiro: a 0,97 uma imagem de fundo com muito detalhe via-se por trás dos nomes das apps. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.solid }]} />
      <Opaco><DrawerPanel active={motion.isOpen} motion={motion} onClose={motion.close} /></Opaco>
    </Animated.View>
  );
});

/** Transformação do ecrã inicial enquanto a gaveta sobe: esbate, recua e encolhe um pouco. */
export function homeStyleFor(progress: Animated.Value) {
  return {
    opacity: progress.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }),
    transform: [
      { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94], extrapolate: 'clamp' }) },
      { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -36], extrapolate: 'clamp' }) },
    ],
  };
}

// ---- grelha

type Handlers = { press: (e: Entry, origem?: Retangulo) => void; longPress: (e: Entry) => void; pressOut: (e: Entry) => void };

const Cell = memo(function Cell({ entry, width, size, labels, labelSize, hover, lifted, selected, h }: {
  entry: Entry; width: number; size: number; labels: boolean; labelSize?: number; hover: boolean; lifted: boolean; selected?: boolean; h: Handlers;
}) {
  if (entry.kind === 'folder') {
    return (
      <FolderIcon label={entry.label} size={size} width={width} color={entry.folder!.color} items={entry.children!.slice(0, 4).map(previewOf)} showLabel={labels}
        hover={hover} lifted={lifted} onPress={(o) => h.press(entry, o)} onLongPress={() => h.longPress(entry)} onPressOut={() => h.pressOut(entry)} />
    );
  }
  return (
    <AppIcon label={entry.label} image={entry.app?.icon} app={entry.app ?? null} glyph={entry.module?.glyph} moduleId={entry.module?.id} accent={entry.module?.id === 'assistant'}
      size={size} width={width} showLabel={labels} labelSize={labelSize} hover={hover} lifted={lifted} selected={selected} badge={entry.kind === 'dup'}
      onPress={() => h.press(entry)} onLongPress={selected === undefined ? () => h.longPress(entry) : undefined} onPressOut={() => h.pressOut(entry)} />
  );
});

type Tab = 'todas' | 'telefone' | 'nothing' | 'pastas';
const TABS: { id: Tab; label: string }[] = [{ id: 'todas', get label() { return tLauncher('gaveta.todas'); } }, { id: 'telefone', get label() { return tLauncher('gaveta.telefone'); } }, { id: 'nothing', label: 'FDAIE' }, { id: 'pastas', get label() { return tLauncher('gaveta.pastas'); } }];
const SORTS: { id: SortMode; label: string; desc: string }[] = [
  { id: 'az', get label() { return tLauncher('gaveta.z'); }, get desc() { return tLauncher('gaveta.ordem_alfabetica_barra_letras'); } },
  { id: 'uso', get label() { return tLauncher('gaveta.mais_usadas'); }, get desc() { return tLauncher('gaveta.abre_mais_vezes_primeiro'); } },
  { id: 'recentes', get label() { return tLauncher('gaveta.instaladas_recentemente'); }, get desc() { return tLauncher('gaveta.conta_desde_nothing_viu'); } },
];

/** Pontuação da pesquisa: começa pelo termo, depois uma palavra que começa pelo termo, depois contém. */
function matchScore(e: Entry, f: string) {
  if (e.sortKey.startsWith(f)) return 3;
  if (e.sortKey.includes(` ${f}`)) return 2;
  if (e.sortKey.includes(f)) return 1;
  if (e.app && e.app.package.toLowerCase().includes(f)) return 0.5;
  return 0;
}

export function DrawerPanel({ active, onClose, motion, standalone }: { active: boolean; onClose: () => void; motion?: DrawerMotion; standalone?: boolean }) {
  const { theme } = useTheme();
  const { go, showRecents } = useNav();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const { cols, cell, icon, labels, labelSize } = useGridColumns();
  const { visible, folders, top, loading, apps } = useDrawerEntries();
  // Arrumação da gaveta (docs/GAVETA.md): Categorias, Lista A a Z ou Grelha.
  const arr = useArrumacao();
  const meta = useMetaApps(apps);
  const modo = arr.modo;
  /** Lista de A a Z por cima dos mosaicos: aberta por um toque na pesquisa (com teclado) ou a puxar para baixo. */
  const [az, setAz] = useState<null | 'toque' | 'puxar'>(null);
  const [aberta, setAberta] = useState<MosaicoGaveta['id'] | null>(null);
  const [gerirCat, setGerirCat] = useState<CatId | null>(null);
  const [gerirTodas, setGerirTodas] = useState(false);
  const [mover, setMover] = useState<Entry | null>(null);
  const [menuEntry, setMenuEntry] = useState<Entry | null>(null);
  const [previstas, setPrevistas] = useState<string[]>([]);

  const seen = useSeen();
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('todas');
  const [cat, setCat] = useState<Category | null>(null);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [folderOpen, setFolderOpen] = useState<string | null>(null);
  // Rectângulo do ícone da pasta tocada: a pasta abre a crescer dali e fecha de volta para lá.
  const [folderOrigem, setFolderOrigem] = useState<Retangulo | null>(null);
  const [catOrigem, setCatOrigem] = useState<Retangulo | null>(null);
  const [options, setOptions] = useState(false);
  const [select, setSelect] = useState<{ keys: string[]; folderId?: string } | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [dragEntry, setDragEntry] = useState<Entry | null>(null);
  const [railLetter, setRailLetter] = useState<string | null>(null);
  const listRef = useRef<FlatList<Entry[]>>(null);
  const rootRef = useRef<ViewRef>(null);
  const listBox = useRef<ViewRef>(null);
  const railRef = useRef<ViewRef>(null);
  const scrollY = useRef(0);
  const geo = useRef({ rootX: 0, rootY: 0, listX: 0, listY: 0, listH: 0, railY: 0, railH: 1 });
  /** O toque começou no corpo (mosaicos, lista) e não no cabeçalho: os toques sobem do filho para o pai. */
  const toqueNoCorpo = useRef(false);
  const ghost = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const mode = useRef<'idle' | 'pending' | 'drag' | 'close'>('idle');
  const pendingEntry = useRef<Entry | null>(null);
  const railActive = useRef(false);
  const hoverRef = useRef<string | null>(null);
  const pullTop = useRef(false);
  const letterRef = useRef<string | null>(null);
  const PAD = prefs.margin ?? 20;
  // Altura da linha: ícone, margens e a linha inteira do nome (1,45 da letra), para os descendentes (g, p) não ficarem cortados.
  const rowH = icon + 20 + (labels ? Math.round(labelSize * 1.45) + 12 : 0);

  useEffect(() => {
    if (!active) return;
    const dm = demo();
    if (dm) { setUsage({ ...(dm.usage ?? {}) }); setPrevistas(dm.previstas ?? []); return; }
    getUsage().then((u) => setUsage({ ...u })).catch(() => {});
    // Sugestões: as apps previstas para esta hora (packages/core/learn.ts), lidas uma vez por abertura.
    nextApps(12).then((p) => setPrevistas(p.map((x) => x.id))).catch(() => {});
  }, [active]);
  // Ícones: ao abrir a gaveta, os desenhos de traço fino visíveis repetem a animação curta, depois da mola assentar.
  const [playKey, setPlayKey] = useState(0);
  useEffect(() => {
    if (!active || isReduced()) return;
    const t = setTimeout(() => setPlayKey((k) => k + 1), 160);
    return () => clearTimeout(t);
  }, [active]);
  // A grelha sobe e aparece com a gaveta, no fio nativo (sem trabalho por fotograma no JavaScript).
  const progress = motion?.progress;
  const gridIn = useMemo(() => (progress ? {
    opacity: progress.interpolate({ inputRange: [0.3, 1], outputRange: [0.35, 1], extrapolate: 'clamp' }),
    transform: [
      { translateY: progress.interpolate({ inputRange: [0.3, 1], outputRange: [28, 0], extrapolate: 'clamp' }) },
      { scale: progress.interpolate({ inputRange: [0.3, 1], outputRange: [0.96, 1], extrapolate: 'clamp' }) },
    ],
  } : null), [progress]);
  // Ao fechar, a gaveta volta ao início, sem pesquisa nem selecção.
  useEffect(() => {
    if (active) return;
    setQ(''); setSelect(null); setMenu(null); setFolderOpen(null); setOptions(false); setCat(null);
    setAz(null); setAberta(null); setGerirCat(null); setGerirTodas(false); setMover(null);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [active]);

  const f = fold(q.trim());
  useEffect(() => { if (f) noteQuery(f, 'gaveta'); }, [f]);
  const showTabs = modo === 'grelha' && prefs.drawerTabs && launcherAvailable() && !f;
  /** Que vista mostra o corpo da gaveta. A selecção para pastas usa sempre a grelha. */
  const vista: 'biblioteca' | 'lista' | 'grelha' = select || modo === 'grelha' ? 'grelha' : modo === 'lista' || az || f ? 'lista' : 'biblioteca';
  const itensG = useMemo(() => (modo === 'grelha' ? [] : itensDaGaveta(visible, meta)), [modo, visible, meta]);
  const mosaicos = useMosaicos({ itens: itensG, arrumacao: arr, uso: usage, previstas, meta, seen });
  const nomeCat = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of itensG) m.set(it.key, nomeDa(categoriaItem(it, arr.mover), arr));
    return m;
  }, [itensG, arr]);
  const contagem = useMemo(() => {
    const c: Partial<Record<CatId, number>> = {};
    for (const m of mosaicos) if (!m.especial) c[m.id as CatId] = m.itens.length;
    return c;
  }, [mosaicos]);
  const mosaicoAberto = aberta ? mosaicos.find((m) => m.id === aberta) ?? null : null;
  useEffect(() => { scrollY.current = 0; }, [vista]);
  const effTab: Tab = showTabs ? (tab === 'pastas' && !folders.length ? 'todas' : tab) : 'todas';

  const list = useMemo(() => {
    if (f) {
      const pool = [...visible, ...folders];
      return pool.map((e) => [e, matchScore(e, f) > 0 ? matchScore(e, f) + searchBoost(f, e.app ? `app:${e.app.package}` : e.module?.id ?? '') : 0] as const).filter(([, s]) => s > 0)
        .sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).map(([e]) => e);
    }
    let pool: Entry[];
    if (effTab === 'telefone') pool = visible.filter((e) => !!e.app);
    else if (effTab === 'nothing') pool = visible.filter((e) => !!e.module);
    else if (effTab === 'pastas') pool = folders;
    else pool = top;
    // Categorias das apps do NOTHING (Saúde, Música e vídeo, Leitura...), no separador NOTHING ou sem separadores.
    const byCat = cat && (effTab === 'nothing' || !showTabs);
    if (byCat) pool = pool.filter((e) => !!e.module && categoryOf(e.module.id) === cat);
    const sorted = [...pool];
    if (prefs.sort === 'uso') sorted.sort((a, b) => usageOf(b, usage) - usageOf(a, usage) || byName(a, b));
    else if (prefs.sort === 'recentes') sorted.sort((a, b) => seenOf(b, seen) - seenOf(a, seen) || byName(a, b));
    else sorted.sort(byName);
    return sorted;
  }, [f, visible, folders, top, effTab, prefs.sort, usage, seen, cat, showTabs]);

  const rows = useMemo(() => {
    const out: Entry[][] = [];
    for (let i = 0; i < list.length; i += cols) out.push(list.slice(i, i + cols));
    return out;
  }, [list, cols]);

  const showRail = vista === 'grelha' && !f && prefs.sort === 'az' && effTab !== 'pastas' && rows.length > 3;
  const letters = useMemo(() => {
    const at: Record<string, number> = {};
    rows.forEach((r, i) => r.forEach((e) => { if (at[e.letter] === undefined) at[e.letter] = i; }));
    return { order: Object.keys(at).sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a < b ? -1 : 1)), at };
  }, [rows]);

  const openEntry = (e: Entry) => {
    if (e.app) {
      openInstalled(e.app);
      // A app abre por cima; a gaveta fecha por baixo sem animação, como no One UI ao voltar ao início.
      setTimeout(() => (standalone ? undefined : motion?.close(true)), 400);
    } else if (e.module) {
      // A app do NOTHING abre por cima (ou volta onde estava); a gaveta fecha por baixo, para o início estar
      // limpo quando se voltar a ele.
      if (standalone) onClose();
      go(e.module.id);
      if (!standalone) setTimeout(() => motion?.close(true), 400);
    }
  };

  const measure = () => {
    rootRef.current?.measureInWindow((x, y) => { geo.current.rootX = x; geo.current.rootY = y; });
    listBox.current?.measureInWindow((x, y, _w, hh) => { geo.current.listX = x; geo.current.listY = y; geo.current.listH = hh; });
    railRef.current?.measureInWindow((_x, y, _w, hh) => { geo.current.railY = y; geo.current.railH = Math.max(1, hh); });
  };

  const entryAt = (px: number, py: number): Entry | null => {
    const g = geo.current;
    const x = px - g.listX - PAD, y = py - g.listY + scrollY.current - 8;
    if (x < 0 || y < 0) return null;
    const r = Math.floor(y / rowH), c = Math.floor(x / cell);
    return rows[r]?.[c] ?? null;
  };

  const drop = async (src: Entry, target: Entry | null) => {
    if (!target || target.key === src.key) return;
    if (src.kind === 'folder' && target.kind === 'folder') {
      for (const c of src.folder!.items) await addToFolder(target.folder!.id, c);
      tap('success');
      return;
    }
    if (target.kind === 'folder') { await addToFolder(target.folder!.id, src.key); tap('success'); return; }
    if (src.kind === 'folder') { await addToFolder(src.folder!.id, target.key); tap('success'); return; }
    const id = await createFolder([target.key, src.key], tLauncher('gaveta.pasta_2'));
    tap('success');
    setFolderOpen(id);
  };

  // Mãos do toque: estáveis para a grelha não se redesenhar a cada gesto.
  const hRef = useRef<Handlers>({ press: () => {}, longPress: () => {}, pressOut: () => {} });
  hRef.current.press = (e, origem) => {
    if (select) {
      if (e.kind === 'folder') return;
      tap('select');
      setSelect((s) => s && ({ ...s, keys: s.keys.includes(e.key) ? s.keys.filter((k) => k !== e.key) : [...s.keys, e.key] }));
      return;
    }
    if (e.kind === 'folder') { setFolderOrigem(origem ?? null); setFolderOpen(e.folder!.id); return; }
    openEntry(e);
  };
  hRef.current.longPress = (e) => { measure(); mode.current = 'pending'; pendingEntry.current = e; };
  hRef.current.pressOut = (e) => {
    if (mode.current !== 'pending' || pendingEntry.current?.key !== e.key) return;
    mode.current = 'idle';
    pendingEntry.current = null;
    if (e.kind === 'folder') setFolderOpen(e.folder!.id);
    else setMenu(toMenuTarget(e));
  };
  const handlers = useMemo<Handlers>(() => ({ press: (e, o) => hRef.current.press(e, o), longPress: (e) => hRef.current.longPress(e), pressOut: (e) => hRef.current.pressOut(e) }), []);

  // Nos mosaicos (e numa categoria aberta) o puxar para baixo do corpo abre a lista de A a Z: fechar a gaveta
  // fica para o gesto que começa no cabeçalho.
  const soCabecalho = vista === 'biblioteca' || !!mosaicoAberto;
  const live = useRef({ entryAt, drop, standalone, motion, select, dragEntry, rowH, soCabecalho });
  live.current = { entryAt, drop, standalone, motion, select, dragEntry, rowH, soCabecalho };

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => {
      if (mode.current === 'pending' && Math.hypot(g.dx, g.dy) > 10) { mode.current = 'drag'; return true; }
      if (mode.current === 'idle' && !railActive.current && !live.current.standalone && !live.current.select && scrollY.current <= 0
        && !(live.current.soCabecalho && toqueNoCorpo.current)
        && g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4) { mode.current = 'close'; return true; }
      return false;
    },
    onPanResponderGrant: (_, g) => {
      if (mode.current === 'drag') {
        const e = pendingEntry.current;
        setDragEntry(e);
        ghost.setValue({ x: g.moveX - geo.current.rootX, y: g.moveY - geo.current.rootY });
      } else if (mode.current === 'close') {
        Keyboard.dismiss();
        live.current.motion?.drag.begin();
      }
    },
    onPanResponderMove: (_, g) => {
      if (mode.current === 'drag') {
        ghost.setValue({ x: g.moveX - geo.current.rootX, y: g.moveY - geo.current.rootY });
        const t = live.current.entryAt(g.moveX, g.moveY);
        const k = t && t.key !== pendingEntry.current?.key ? t.key : null;
        if (k !== hoverRef.current) { if (k) tap('select'); hoverRef.current = k; setHoverKey(k); }
        // Perto das margens, a lista rola para dar acesso às apps fora do ecrã.
        const gg = geo.current;
        if (g.moveY > gg.listY + gg.listH - 60) listRef.current?.scrollToOffset({ offset: scrollY.current + 14, animated: false });
        else if (g.moveY < gg.listY + 40 && scrollY.current > 0) listRef.current?.scrollToOffset({ offset: Math.max(0, scrollY.current - 14), animated: false });
      } else if (mode.current === 'close') {
        live.current.motion?.drag.move(-g.dy);
      }
    },
    onPanResponderRelease: (_, g) => finish(g, false),
    onPanResponderTerminate: (_, g) => finish(g, true),
    onPanResponderTerminationRequest: () => false,
  })).current;

  function finish(g: { moveX: number; moveY: number; dy: number; vy: number }, cancelled: boolean) {
    if (mode.current === 'drag') {
      const src = pendingEntry.current;
      const target = cancelled ? null : live.current.entryAt(g.moveX, g.moveY);
      if (src) live.current.drop(src, target).catch(() => {});
      setDragEntry(null);
      hoverRef.current = null;
      setHoverKey(null);
    } else if (mode.current === 'close') {
      live.current.motion?.drag.end(-g.dy, -g.vy);
    }
    mode.current = 'idle';
    pendingEntry.current = null;
  }

  const rail = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => { railActive.current = true; return true; },
    onPanResponderGrant: (e) => { measure(); pickLetter(e.nativeEvent.pageY); },
    onPanResponderMove: (_, g) => pickLetter(g.moveY),
    onPanResponderRelease: () => { railActive.current = false; letterRef.current = null; setRailLetter(null); },
    onPanResponderTerminate: () => { railActive.current = false; letterRef.current = null; setRailLetter(null); },
  })).current;
  const railLive = useRef(letters);
  railLive.current = letters;
  function pickLetter(pageY: number) {
    const L = railLive.current.order;
    if (!L.length) return;
    const i = Math.max(0, Math.min(L.length - 1, Math.floor(((pageY - geo.current.railY) / geo.current.railH) * L.length)));
    const letter = L[i];
    if (letter === letterRef.current) return;
    letterRef.current = letter;
    tap('select');
    const row = railLive.current.at[letter];
    if (row !== undefined) listRef.current?.scrollToIndex({ index: row, animated: false, viewOffset: 0 });
    setRailLetter(letter);
  }

  const selectKeys = select?.keys;
  const renderRow = useCallback(({ item: row }: { item: Entry[] }) => (
    <View style={{ flexDirection: 'row', height: rowH, paddingHorizontal: PAD }}>
      {row.map((e) => (
        <Cell key={e.key} entry={e} width={cell} size={icon} labels={labels} labelSize={labelSize} h={handlers}
          hover={hoverKey === e.key} lifted={dragEntry?.key === e.key} selected={selectKeys ? selectKeys.includes(e.key) : undefined} />
      ))}
    </View>
  ), [rowH, cell, icon, labels, labelSize, PAD, handlers, hoverKey, dragEntry, selectKeys]);

  const getItemLayout = useCallback((_: unknown, index: number) => ({ length: rowH, offset: rowH * index + 8, index }), [rowH]);

  const confirmSelect = async () => {
    if (!select) return;
    if (select.folderId) {
      for (const k of select.keys) await addToFolder(select.folderId, k);
      const id = select.folderId;
      setSelect(null);
      setFolderOpen(id);
    } else if (select.keys.length >= 2) {
      const id = await createFolder(select.keys, tLauncher('gaveta.pasta_2'));
      setSelect(null);
      setFolderOpen(id);
    }
    tap('success');
  };

  const openFolder = folderOpen ? folders.find((x) => x.folder!.id === folderOpen) ?? null : null;

  // ---- gaveta por categorias e lista de A a Z
  const abrirMenu = (e: Entry) => { setMenuEntry(e); setMenu(toMenuTarget(e)); };
  const accoes: AccoesBiblioteca = {
    abrir: openEntry,
    menu: abrirMenu,
    categoria: (m, origem) => { setCatOrigem(origem ?? null); setAberta(m.id); },
    gerir: (m) => { if (!m.especial) setGerirCat(m.id as CatId); },
  };
  const listaPesquisa = useMemo(() => (f ? list.filter((e) => e.kind !== 'folder') : []), [f, list]);
  const rodape = !launcherAvailable() && !demo() ? <T size="apoio" muted style={{ paddingHorizontal: PAD, marginTop: 8 }}>{tLauncher('gaveta.apps_instaladas_aparecem_aqui')}</T> : undefined;
  const semResultados = (
    <EmptyState title={tLauncher('gaveta.nenhuma_app_esse_nome')} hint={tLauncher('gaveta.procure_tambem_musica_livros')}
      action={{ get label() { return tLauncher('gaveta.procurar_tudo'); }, onPress: () => { const term = q; if (standalone) onClose(); else motion?.close(true); go(null, 'search', { q: term }); } }} />
  );
  const itemMover = mover ? itensG.find((it) => it.key === mover.key) ?? null : null;
  const podeMover = modo === 'categorias' && !!menuEntry && menuEntry.kind !== 'dup' && itensG.some((it) => it.key === menuEntry.key);
  const canConfirm = select ? (select.folderId ? select.keys.length >= 1 : select.keys.length >= 2) : false;

  return (
    <View ref={rootRef} onLayout={measure} onTouchEnd={() => { toqueNoCorpo.current = false; }} onTouchCancel={() => { toqueNoCorpo.current = false; }}
      style={{ flex: 1, paddingTop: insets.top + (standalone ? 8 : 4) }} {...pan.panHandlers}>
      {!standalone && (
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tLauncher('gaveta.fechar_gaveta')} hitSlop={10} style={{ alignItems: 'center', paddingBottom: 8 }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.line }} />
        </Pressable>
      )}
      <View onTouchStart={() => { toqueNoCorpo.current = false; }} style={{ paddingHorizontal: PAD, gap: 12 }}>
        {select ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Dot size={22}>{select.keys.length === 1 ? tLauncher('gaveta.1_seleccionada') : `${select.keys.length} seleccionadas`}</Dot>
              <T size={13} muted>{select.folderId ? tLauncher('gaveta.toque_nas_apps_juntar') : tLauncher('gaveta.escolha_duas_apps_ou')}</T>
            </View>
            <Button kind="ghost" label={tLauncher('gaveta.cancelar')} onPress={() => setSelect(null)} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              {vista === 'biblioteca' ? (
                // Nos mosaicos, tocar na pesquisa abre a lista de A a Z com o teclado, como no iPhone.
                <Pressable onPress={() => { tap('light'); setAz('toque'); }} accessibilityRole="button" accessibilityLabel={tLauncher('gaveta.procurar_apps')} accessibilityHint={tLauncher('gaveta.abre_todas_apps_z')}>
                  <View pointerEvents="none" importantForAccessibility="no-hide-descendants"><SearchField value="" onChangeText={() => {}} placeholder={tLauncher('gaveta.procurar_apps')} /></View>
                </Pressable>
              ) : (
                <SearchField key={az ?? 'pesquisa'} value={q} onChangeText={setQ} placeholder={tLauncher('gaveta.procurar_apps')} autoFocus={az === 'toque'}
                  onSubmit={() => { if (list[0] && list[0].kind !== 'folder') openEntry(list[0]); }} />
              )}
            </View>
            {az ? (
              <Button kind="text" label={tLauncher('gaveta.categorias')} accessibilityHint={tLauncher('gaveta.volta_aos_mosaicos_categorias')} onPress={() => { setQ(''); setAz(null); Keyboard.dismiss(); }} />
            ) : (
              <IconButton label={tLauncher('gaveta.apps_recentes_fdaie')} onPress={() => { tap('select'); showRecents(); }}>
                <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1].map((i) => <View key={i} style={{ width: 7, height: 12, borderRadius: 2.5, borderWidth: 1.5, borderColor: i ? theme.accent : theme.ink }} />)}</View>
              </IconButton>
            )}
            <IconButton label={tLauncher('gaveta.opcoes_gaveta')} onPress={() => setOptions(true)}>
              <View style={{ gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: i === 1 ? theme.accent : theme.ink }} />)}</View>
            </IconButton>
          </View>
        )}
        {!!f && !select && <DrawerActions q={q} onRun={() => { if (standalone) onClose(); else motion?.close(true); }} />}
        {!f && !select && vista === 'grelha' && <NextApps entries={visible} onOpen={(e) => openEntry(e as Entry)} refreshKey={active} />}
        {showTabs && !select && (
          <Chips>
            {TABS.filter((t) => t.id !== 'pastas' || folders.length).map((t) => <Chip key={t.id} label={t.label} active={effTab === t.id} onPress={() => { setTab(t.id); setCat(null); listRef.current?.scrollToOffset({ offset: 0, animated: false }); }} />)}
          </Chips>
        )}
        {!f && !select && vista === 'grelha' && (effTab === 'nothing' || !showTabs) && (
          <Chips>
            <Chip label={tLauncher('gaveta.todas_categorias')} active={!cat} onPress={() => setCat(null)} />
            {categoriesIn(visible.filter((e) => !!e.module).map((e) => e.module!.id)).map((c) => <Chip key={c} label={CATEGORY_LABEL[c]} active={cat === c} onPress={() => { setCat(c); listRef.current?.scrollToOffset({ offset: 0, animated: false }); }} />)}
          </Chips>
        )}
      </View>

      <View ref={listBox} onLayout={measure} onTouchStart={() => { toqueNoCorpo.current = true; }} style={{ flex: 1, marginTop: 8 }}>
        {vista === 'biblioteca' ? (
          loading && !mosaicos.length ? <Loading label={tLauncher('gaveta.ler_apps_instaladas')} /> : (
            <Animated.View style={[{ flex: 1 }, gridIn]}>
              <IconPlayContext.Provider value={playKey}>
                <Biblioteca mosaicos={mosaicos} margem={PAD} accoes={accoes} onScrollY={(y) => { scrollY.current = y; }} onPuxar={() => setAz('puxar')} rodape={rodape} />
              </IconPlayContext.Provider>
            </Animated.View>
          )
        ) : vista === 'lista' ? (
          loading && !visible.length ? <Loading label={tLauncher('gaveta.ler_apps_instaladas')} /> : f && !listaPesquisa.length ? semResultados : (
            <ListaAZ entradas={f ? listaPesquisa : visible} pesquisa={!!f} margem={PAD} onAbrir={openEntry} onMenu={abrirMenu}
              onVoltar={az ? () => { setQ(''); setAz(null); Keyboard.dismiss(); } : undefined}
              onScrollY={(y) => { scrollY.current = y; }} categoriaDe={modo === 'categorias' ? (e) => nomeCat.get(e.key) : undefined} rodape={rodape} />
          )
        ) : loading && !list.length ? <Loading label={tLauncher('gaveta.ler_apps_instaladas')} /> : !list.length ? (
          <EmptyState
            title={f ? tLauncher('gaveta.nenhuma_app_esse_nome') : effTab === 'pastas' ? tLauncher('gaveta.ainda_nao_ha_pastas') : tLauncher('gaveta.sem_apps_mostrar')}
            hint={f ? tLauncher('gaveta.procure_tambem_musica_livros') : effTab === 'pastas' ? tLauncher('gaveta.arraste_app_cima_outra') : undefined}
            action={f ? { get label() { return tLauncher('gaveta.procurar_tudo'); }, onPress: () => { const term = q; if (standalone) onClose(); else motion?.close(true); go(null, 'search', { q: term }); } } : undefined}
          />
        ) : (
          <Animated.View style={[{ flex: 1 }, gridIn]}>
          <IconPlayContext.Provider value={playKey}>
          <FlatList
            ref={listRef}
            data={rows}
            renderItem={renderRow}
            keyExtractor={(_, i) => `r${i}`}
            getItemLayout={getItemLayout}
            extraData={renderRow}
            initialNumToRender={7}
            maxToRenderPerBatch={6}
            windowSize={7}
            removeClippedSubviews
            scrollEnabled={!dragEntry}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={!showRail}
            onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
            // No Android a lista rola de forma nativa e pode ganhar o gesto ao JavaScript: puxar para baixo no topo
            // (a lista começa e acaba o arrasto no topo, sem rolar) também fecha a gaveta.
            onScrollBeginDrag={(e) => { pullTop.current = e.nativeEvent.contentOffset.y <= 0; }}
            onScrollEndDrag={(e) => {
              if (pullTop.current && e.nativeEvent.contentOffset.y <= 0 && mode.current === 'idle' && !standalone && !select && !dragEntry) motion?.close();
              pullTop.current = false;
            }}
            scrollEventThrottle={32}
            onScrollToIndexFailed={() => {}}
            contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + (select ? 96 : 32) }}
            ListFooterComponent={rodape}
          />
          </IconPlayContext.Provider>
          </Animated.View>
        )}
        {showRail && (
          <View ref={railRef} onLayout={measure} {...rail.panHandlers} accessibilityLabel={tLauncher('gaveta.barra_letras_deslize_saltar')}
            style={{ position: 'absolute', right: 2, top: 8, bottom: insets.bottom + 24, width: 18, justifyContent: 'space-around', alignItems: 'center' }}>
            {letters.order.map((l) => <T key={l} size={10} weight="700" muted={railLetter !== l} style={railLetter === l ? { color: theme.accent } : undefined}>{l}</T>)}
          </View>
        )}
        {railLetter && (
          <View pointerEvents="none" style={{ position: 'absolute', right: 40, top: '40%', width: 64, height: 64, borderRadius: 32, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}>
            <Dot size={30} color={theme.onInvert}>{railLetter}</Dot>
          </View>
        )}
        {vista === 'biblioteca' && mosaicoAberto && (
          <CategoriaAberta key={mosaicoAberto.id} m={mosaicoAberto} origem={catOrigem} onFechar={() => setAberta(null)} accoes={accoes} podeGerir={!mosaicoAberto.especial} />
        )}
      </View>

      {select && (
        <View style={{ position: 'absolute', left: PAD, right: PAD, bottom: insets.bottom + 16 }}>
          <Button kind="accent" disabled={!canConfirm} label={select.folderId ? tLauncher('gaveta.juntar_pasta') : tLauncher('gaveta.criar_pasta')} onPress={confirmSelect} />
        </View>
      )}

      {dragEntry && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -icon / 2, top: -icon / 2, transform: [...ghost.getTranslateTransform(), { scale: 1.1 }] }}>
          {dragEntry.kind === 'folder'
            ? <View style={{ width: icon, height: icon, borderRadius: icon / 2, backgroundColor: folderTint(dragEntry.folder!.color, theme).bg }} />
            : <IconFace size={icon} image={dragEntry.app?.icon} app={dragEntry.app ?? null} glyph={dragEntry.module?.glyph} moduleId={dragEntry.module?.id} label={dragEntry.label} badge={dragEntry.kind === 'dup'} />}
        </Animated.View>
      )}

      <AppMenu target={menu} onClose={() => { setMenu(null); setMenuEntry(null); }} onSelectForFolder={(key) => { setFolderOpen(null); setQ(''); setSelect({ keys: [key] }); }}
        extra={podeMover ? (
          <Row title={tLauncher('gaveta.mover_categoria')} subtitle={nomeCat.get(menuEntry!.key)} onPress={() => { const e = menuEntry; setMenu(null); setMenuEntry(null); setMover(e); }} />
        ) : undefined} />
      <MoverFolha app={itemMover} actual={itemMover ? categoriaItem(itemMover, arr.mover) : null} onFechar={() => setMover(null)} />
      <GerirCategoria id={gerirCat} onFechar={() => setGerirCat(null)} onTodas={() => setGerirTodas(true)} />
      <GerirCategorias aberta={gerirTodas} onFechar={() => setGerirTodas(false)} contagem={contagem} />
      <FolderSheet entry={openFolder} origem={folderOrigem} onClose={() => setFolderOpen(null)} onOpen={(e) => { setFolderOpen(null); openEntry(e); }}
        onMenu={(e) => setMenu(toMenuTarget(e, openFolder?.folder?.id))}
        onAddApps={() => { const id = openFolder?.folder?.id; setFolderOpen(null); if (id) { setQ(''); setSelect({ keys: [], folderId: id }); } }} />
      <OptionsSheet open={options} onClose={() => setOptions(false)} modo={modo} onGerir={() => { setOptions(false); setGerirTodas(true); }}
        onSelect={() => { setOptions(false); setQ(''); setSelect({ keys: [] }); }}
        onHidden={() => { setOptions(false); if (!standalone) motion?.close(true); go(null, 'settings', { section: 'inicio' }); }} />
    </View>
  );
}

/** "Fazer: ..." do agente para o texto escrito na gaveta: corre no painel do agente, com as regras de segurança. */
function DrawerActions({ q, onRun }: { q: string; onRun: () => void }) {
  const { theme } = useTheme();
  const actions = useMemo(() => searchActions(q, 2), [q]);
  if (!actions.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {actions.map((a) => (
        <Pressable key={a.id} onPress={() => { tap('light'); onRun(); a.run(); }} accessibilityRole="button" accessibilityLabel={`${a.title}. ${a.subtitle ?? ''}`}
          style={({ pressed }) => ({ minHeight: 44, maxWidth: '100%', paddingHorizontal: 16, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
          <T size={13} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>{a.title}</T>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Pasta aberta: cresce a partir do ícone tocado e volta para lá ao fechar, como no iPhone. Abre no que interessa,
 * as apps; o nome, a cor, juntar e desfazer ficam em Editar, para não aparecerem a cada abertura.
 */
function FolderSheet({ entry, origem, onClose, onOpen, onMenu, onAddApps }: { entry: Entry | null; origem: Retangulo | null; onClose: () => void; onOpen: (e: Entry) => void; onMenu: (e: Entry) => void; onAddApps: () => void }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const prefs = usePrefs();
  // A pasta continua desenhada enquanto fecha: guarda a última entrada aberta.
  const last = useRef<Entry | null>(entry);
  if (entry) last.current = entry;
  const shown = entry ?? last.current;
  const folder = shown?.folder;
  const [name, setName] = useState(folder?.name ?? '');
  const [editar, setEditar] = useState(false);
  useEffect(() => { setName(folder?.name ?? ''); setEditar(false); }, [folder?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!entry) setEditar(false); }, [entry]);
  if (!shown || !folder) return null;
  const panelW = Math.min(width - 2 * MARGEM.folha, 400);
  const inner = panelW - 2 * MARGEM.folha;
  const cols = 4;
  const cellW = inner / cols;
  const size = Math.min(60, Math.round(cellW * 0.66));
  const saveName = () => { if (name.trim() && name.trim() !== folder.name) updateFolder(folder.id, { name }); };
  const fechar = () => { saveName(); onClose(); };
  return (
    <Expansao visible={!!entry} origem={origem} onClose={fechar} accessibilityLabel={tLauncher('gaveta.pasta', { folderName: folder.name })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}>
        {editar
          ? <View style={{ flex: 1 }}><Field value={name} onChangeText={setName} onEndEditing={saveName} onSubmitEditing={saveName} placeholder={tLauncher('gaveta.nome_pasta')} accessibilityLabel={tLauncher('gaveta.nome_pasta')} maxLength={30} returnKeyType="done" /></View>
          : <Dot size="titulo" numberOfLines={1} accessibilityRole="header" style={{ flex: 1 }}>{folder.name}</Dot>}
        <Button kind="text" size="s" label={editar ? tLauncher('gaveta.feito') : tLauncher('gaveta.editar')} onPress={() => { if (editar) saveName(); setEditar(!editar); }} />
      </View>
      {editar && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 4 }} accessibilityLabel={tLauncher('gaveta.cor_pasta')}>
          {FOLDER_COLORS.map((c) => {
            const t = folderTint(c.id, theme);
            const on = folder.color === c.id;
            return (
              <Pressable key={c.id} onPress={() => { tap('select'); updateFolder(folder.id, { color: c.id }); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={tLauncher('gaveta.cor', { cLabel: c.label })} hitSlop={8}
                style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.bg, borderWidth: on ? 3 : t.border ? StyleSheet.hairlineWidth : 0, borderColor: on ? theme.ink : theme.line }} />
            );
          })}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 }}>
        {shown.children!.map((c) => (
          <AppIcon key={c.key} label={c.label} image={c.app?.icon} app={c.app ?? null} glyph={c.module?.glyph} moduleId={c.module?.id} badge={c.kind === 'dup'} size={size} width={cellW} showLabel={prefs.labels}
            onPress={() => onOpen(c)} onLongPress={() => onMenu(c)} />
        ))}
      </View>
      {editar && (
        <>
          <Row title={tLauncher('gaveta.juntar_apps')} subtitle={tLauncher('gaveta.escolha_gaveta_apps_nesta')} onPress={onAddApps} />
          <Row title={tLauncher('gaveta.desfazer_pasta')} destructive subtitle={tLauncher('gaveta.apps_voltam_gaveta')} onPress={() => { onClose(); deleteFolder(folder.id); }} />
        </>
      )}
    </Expansao>
  );
}

/** Opções da gaveta: ordem, separadores, selecção e apps escondidas. */
function OptionsSheet({ open, onClose, onSelect, onHidden, modo, onGerir }: { open: boolean; onClose: () => void; onSelect: () => void; onHidden: () => void; modo: 'categorias' | 'lista' | 'grelha'; onGerir: () => void }) {
  const { theme } = useTheme();
  const prefs = usePrefs();
  if (!open) return null;
  const dot = <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />;
  return (
    <Sheet visible onClose={onClose} title={tLauncher('gaveta.gaveta')} style={{ paddingHorizontal: 24, gap: 4 }}>
      <OrganizarGaveta titulo={false} onGerir={onGerir} />
      {modo === 'grelha' && SORTS.map((s) => <Row key={s.id} title={s.label} subtitle={s.desc} right={prefs.sort === s.id ? dot : <View style={{ width: 10 }} />} onPress={() => setPrefs({ sort: s.id })} />)}
      {modo === 'grelha' && launcherAvailable() && <Row title={prefs.drawerTabs ? tLauncher('gaveta.esconder_separadores') : tLauncher('gaveta.mostrar_separadores')} subtitle={tLauncher('gaveta.todas_telefone_fdaie_pastas')} onPress={() => setPrefs({ drawerTabs: !prefs.drawerTabs })} />}
      <Row title={tLauncher('gaveta.seleccionar')} subtitle={tLauncher('gaveta.escolher_varias_apps_pasta')} onPress={onSelect} />
      <Row title={tLauncher('gaveta.apps_escondidas')} subtitle={prefs.hidden.length ? tLauncher('gaveta.escondidas_mostrar_novo_nas', { hiddenLength: prefs.hidden.length }) : tLauncher('gaveta.nenhuma_app_escondida')} onPress={onHidden} />
    </Sheet>
  );
}
