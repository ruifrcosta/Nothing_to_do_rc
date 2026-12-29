import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Modal, PanResponder, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CentralScreen, beginCentralPull, centralDrag, systemShadeAvailable, useCentralPrefs, setCentralPrefs } from '@nothing/services/central';
import { canPinShortcuts } from '@nothing/core/appShortcuts';
import { pinToPhone } from './recents';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getModule, getModules } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { ACCENTS, ThemeOverride, useTheme, type AccentName, type ThemePref } from '@nothing/core/theme';
import { usePlayer } from '@nothing/core/player';
import { globalSearch, type GroupedResults } from '@nothing/core/search';
import { LearnSearchEmpty } from './learnUi';
import { Ponto } from '@nothing/native';
import { clearErrorLog, getErrorLog, type ErrorEntry } from '@nothing/core/errors';
import { DiagSettings } from './diagUi';
import { IconSettings } from './home/iconSettings';
import { AmbientesSection, ConfigSection, ContrastSection, GridSection, MotionSection, WallImageSection } from './home/personalise';
import { DataSyncSettings } from './syncSettings';
import { AdBlockPanel } from './adblock';
import { WidgetGrid, WidgetPicker, addPage, removePage, useTick, usePages } from './home/widgets';
import { DrawerOverlay, DrawerPanel, homeStyleFor, useDrawerEntries, useDrawerMotion } from './home/drawer';
import { deleteFolder, moduleKey, removeDuplicate, useDrawer, type SortMode } from '@nothing/core/launcher';
import { useBackIntercept } from '@nothing/core/nav';
import { SPRING as homeSpring, isReduced as homeReduced } from '@nothing/ui/motion';
import { applySystemWallpaper, placementFor, setWall, useWall, wallTheme } from '@nothing/core/wallpaper';
import { CANAL } from '@nothing/core/solo';
import { checkUpdate, currentVersion, lockEnabled, refreshLockScreen, setLockEnabled, useInstaller, useUpdate } from './system';
import { clearUsage, learningEnabled, scoreNow, setLearning } from '@nothing/core/usage';
import { isPreview } from '@nothing/core/preview';
import { Button, Card, Chip, Chips, Dot, Field, Loading, Row, Screen, SectionTitle, T, Glass, Sheet, setBlur, setHaptics, tap } from '@nothing/ui/kit';
import { AppIcon, AppMenu, DOCK_SPACE, Dock, ModuleIcon, useGridColumns, type MenuTarget } from './launcherUi';
import {
  currentHome, device, fold, isHuaweiChina, getMono, launcherAvailable, openHomeSettings, openInstalled, setMono, setPrefs, storeName, toggleHidden,
  useInstalledApps, useIsDefaultLauncher, usePrefs, type HomeStyle,
} from '@nothing/core/launcher';
import { load, save } from '@nothing/core/storage';
import { useFadeIn } from '@nothing/ui/motion';
import { Animated } from 'react-native';
import { ModelManager } from './apps/assistant/ModelsScreen';
import { useDeviceSpecs } from '@nothing/core/device';
import { SecuritySettings } from '@nothing/services/lock';
import { ModuleIconSettings, PanelHandleSettings } from '@nothing/app-store/moduleIcons';
// Leitor flutuante (MiniPlayer): nomes próprios para não colidir com outras importações deste ficheiro.
import { usePlayerProgress, usePlayerState } from '@nothing/core/player';
import { IconButton as MpIconButton } from '@nothing/ui/kit';
import { DUR as mpDur, EASE_OUT as mpEase, SPRING as mpSpring, isReduced as mpReduced } from '@nothing/ui/motion';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 19 ? 'Boa tarde' : 'Boa noite';
}

function Clock({ big }: { big?: boolean }) {
  const { theme } = useTheme();
  const size = big ? 112 : 76;
  // Relógio partilhado: um só temporizador alinhado ao minuto, parado com a app em segundo plano.
  const now = useTick(60000);
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  return (
    <Dot size={size} accessibilityLabel={`São ${hh} e ${mm}`}>
      {hh}<Dot size={size} color={theme.accent}>:</Dot>{mm}
    </Dot>
  );
}

/** Cartão que pede para escolher o NOTHING como ecrã inicial, até ser escolhido ou dispensado. */
function LauncherPrompt() {
  const { go } = useNav();
  const isDefault = useIsDefaultLauncher();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => { load('launcher:promptDismissed', false).then(setDismissed); }, []);
  if (!launcherAvailable() || isDefault || dismissed || isHuaweiChina()) return null;
  return (
    <Card>
      <Dot size={20}>Ecrã inicial</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>Use o NOTHING como ecrã inicial: o botão de início do telefone passa a abrir esta página, com as suas apps e as do NOTHING. O Android pede que o escolha na lista.</T>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <View style={{ flex: 1 }}><Button kind="accent" label="Escolher" onPress={() => { const r = openHomeSettings(); if (r === 'none') go(null, 'settings', { section: 'inicio' }); }} /></View>
        <View style={{ flex: 1 }}><Button kind="ghost" label="Agora não" onPress={() => { setDismissed(true); save('launcher:promptDismissed', true); }} /></View>
      </View>
    </Card>
  );
}

const STYLES: { id: HomeStyle; label: string; desc: string }[] = [
  { id: 'widgets', label: 'Widgets', desc: 'Widgets com dados reais. Toque sem largar num widget para editar.' },
  { id: 'inteligente', label: 'Inteligente', desc: 'Sugere apps conforme a hora e o uso.' },
  { id: 'grelha', label: 'Grelha', desc: 'Todas as apps do NOTHING numa grelha.' },
  { id: 'minimal', label: 'Minimal', desc: 'Relógio grande e nomes das apps, sem ícones.' },
  { id: 'paginas', label: 'Páginas', desc: 'Ecrãs na horizontal, sem deslizar para baixo.' },
  { id: 'painel', label: 'Painel', desc: 'Só os cartões com a informação do dia.' },
];

/** Escolha do estilo do ecrã inicial, ao tocar sem largar no relógio. */
function StylePicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const prefs = usePrefs();
  if (!open) return null;
  return (
    <Sheet visible onClose={onClose}>
        <Dot size={22}>Estilo do ecrã</Dot>
        {STYLES.map((st) => (
          <Row key={st.id} title={st.label} subtitle={st.desc} right={prefs.style === st.id ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} /> : undefined} onPress={() => { setPrefs({ style: st.id }); onClose(); }} />
        ))}
    </Sheet>
  );
}

type Item = { key: string; label: string; glyph?: string; image?: string | null; accent?: boolean; open: () => void; menu: MenuTarget };

function useHomeItems() {
  const { go } = useNav();
  const { apps } = useInstalledApps();
  const prefs = usePrefs();
  const [score, setScore] = useState<Record<string, number>>({});
  useEffect(() => { scoreNow().then(setScore).catch(() => {}); }, []);
  return useMemo(() => {
    const modItems: Item[] = getModules().filter((m) => !prefs.hidden.includes(moduleKey(m.id))).map((m) => ({ key: `m:${m.id}`, label: m.title, glyph: m.glyph, accent: m.id === 'assistant', open: () => go(m.id), menu: { kind: 'module', m } }));
    const appItems: Item[] = apps.filter((a) => !prefs.hidden.includes(a.package)).map((a) => ({ key: `a:${a.package}:${a.activity}`, label: a.label, image: a.icon, open: () => openInstalled(a), menu: { kind: 'app', app: a } }));
    const scoreOf = (it: Item) => score[it.key.startsWith('m:') ? it.key.slice(2) : `app:${it.key.split(':')[1]}`] ?? 0;
    const byScore = (list: Item[]) => [...list].sort((a, b) => scoreOf(b) - scoreOf(a));
    const suggested = byScore([...modItems, ...appItems]).filter((it) => scoreOf(it) > 0);
    return { modItems, appItems, suggested, byScore };
  }, [apps, prefs.hidden, score, go]);
}

function IconGrid({ items, onMenu }: { items: Item[]; onMenu: (m: MenuTarget) => void }) {
  const { cell, icon, labels } = useGridColumns();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 }}>
      {items.map((it) => <AppIcon key={it.key} label={it.label} glyph={it.glyph} moduleId={it.key.startsWith('m:') ? it.key.slice(2) : undefined} image={it.image} accent={it.accent} size={icon} width={cell} showLabel={labels} onPress={it.open} onLongPress={() => onMenu(it.menu)} />)}
    </View>
  );
}

function Cards() {
  const { width } = useWindowDimensions();
  const cardCols = width > 720 ? 2 : 1;
  const cards = getModules().filter((m) => m.HomeCard);
  return (
    <View style={{ flexDirection: cardCols === 2 ? 'row' : 'column', flexWrap: 'wrap', gap: 14 }}>
      {cards.map((m) => {
        const C = m.HomeCard!;
        return <View key={m.id} style={{ width: cardCols === 2 ? '48.5%' : '100%' }}><C /></View>;
      })}
    </View>
  );
}

/** O ecrã inicial com a imagem de fundo: as cores dos widgets seguem a imagem ou as escolhas manuais. */
export function HomeScreen() {
  const { theme } = useTheme();
  const wall = useWall();
  const patch = useMemo(() => wallTheme(theme, wall), [theme, wall]);
  return <ThemeOverride patch={patch}><HomeInner /></ThemeOverride>;
}

function HomeInner() {
  const { go, openCentral, central, homeTick, showRecents } = useNav();
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const { cols } = useGridColumns();
  const { modItems, appItems, suggested, byScore } = useHomeItems();
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [picker, setPicker] = useState(false);
  const [widgetPicker, setWidgetPicker] = useState(false);
  const [page, setPage] = useState(0);
  // Edição do ecrã inicial ao estilo One UI (toque sem largar num espaço vazio) e widget seleccionado.
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clearSel, setClearSel] = useState(0);
  const pages = usePages();
  const wall = useWall();
  const motion = useDrawerMotion();
  const date = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const fade = useFadeIn();
  const style = prefs.style;
  const homeAnim = useMemo(() => homeStyleFor(motion.progress), [motion.progress]);
  const editAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const to = edit ? 1 : 0;
    if (homeReduced()) editAnim.setValue(to);
    else Animated.spring(editAnim, { toValue: to, ...homeSpring.ui, useNativeDriver: true }).start();
  }, [edit, editAnim]);
  useEffect(() => { if (page > pages.length - 1) setPage(Math.max(0, pages.length - 1)); }, [pages.length, page]);
  useBackIntercept(() => { if (edit) { setEdit(false); return true; } return false; });
  const enterEdit = () => { if (busy || motion.isOpen) return; tap('warn'); setEdit(true); };
  // Botão de início do telefone com o início à frente: sai da edição (a gaveta fecha-se sozinha).
  useEffect(() => { if (homeTick) setEdit(false); }, [homeTick]);

  // Dois gestos verticais no ecrã inicial, um para cada lado:
  // - para cima, em qualquer ponto, abre a gaveta a seguir o dedo (numa página com scroll, só no fim da página);
  // - para baixo, a partir da metade de cima, abre a Central a seguir o dedo (lado direito com os mosaicos abertos);
  //   numa página com scroll, só com a página no topo. Nenhum deles corre durante a edição ou a mexer num widget.
  const metrics = useRef<Record<number, { h: number; ch: number; y: number }>>({});
  const endAtBegin = useRef(false);
  const topAtBegin = useRef(false);
  const gesture = useRef<'gaveta' | 'central' | 'sistema' | null>(null);
  // A Central desce proporcionalmente: chega ao fundo quando o dedo chega ao fundo, mesmo começando a meio.
  const pullScale = useRef(1);
  const live = useRef<{ canOpen: () => boolean; atEnd: () => boolean; atTop: () => boolean; motion: typeof motion; openCentral: typeof openCentral; width: number; height: number }>({ canOpen: () => false, atEnd: () => false, atTop: () => false, motion, openCentral, width, height });
  live.current = {
    canOpen: () => !edit && !busy && !motion.isOpen && !central,
    atEnd: () => {
      if (style !== 'widgets') return false;
      const m = metrics.current[page];
      return !m || m.ch <= m.h + 4 || m.y + m.h >= m.ch - 4;
    },
    atTop: () => {
      if (style !== 'widgets') return false;
      const m = metrics.current[page];
      return !m || m.y <= 2;
    },
    motion,
    openCentral,
    width,
    height,
  };
  const up = (g: { dx: number; dy: number }) => g.dy < -14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.6;
  const down = (g: { dx: number; dy: number; y0: number }) => g.dy > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.6 && g.y0 < live.current.height / 2;
  const swipe = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => live.current.canOpen() && ((up(g) && live.current.atEnd()) || (down(g) && live.current.atTop())),
    onMoveShouldSetPanResponder: (_, g) => live.current.canOpen() && (up(g) || down(g)),
    onPanResponderGrant: (_, g) => {
      if (g.dy > 0) {
        const tab = g.x0 > live.current.width / 2 ? 'controlo' : 'notificacoes';
        gesture.current = beginCentralPull(live.current.openCentral, tab) === 'sistema' ? 'sistema' : 'central';
        pullScale.current = live.current.height / Math.max(200, live.current.height - g.y0);
        if (gesture.current === 'central') { tap('light'); centralDrag.move(g.dy * pullScale.current); }
      } else {
        gesture.current = 'gaveta';
        live.current.motion.drag.begin();
      }
    },
    onPanResponderMove: (_, g) => {
      if (gesture.current === 'gaveta') live.current.motion.drag.move(-g.dy);
      else if (gesture.current === 'central') centralDrag.move(g.dy * pullScale.current);
    },
    onPanResponderRelease: (_, g) => {
      if (gesture.current === 'gaveta') live.current.motion.drag.end(-g.dy, -g.vy);
      else if (gesture.current === 'central') centralDrag.end(g.dy * pullScale.current, g.vy * pullScale.current);
      gesture.current = null;
    },
    onPanResponderTerminate: (_, g) => {
      if (gesture.current === 'gaveta') live.current.motion.drag.end(-g.dy, -g.vy);
      else if (gesture.current === 'central') centralDrag.end(g.dy * pullScale.current, g.vy * pullScale.current);
      gesture.current = null;
    },
    onPanResponderTerminationRequest: () => false,
  })).current;
  const track = (i: number) => ({
    onLayout: (e: { nativeEvent: { layout: { height: number } } }) => { metrics.current[i] = { ...(metrics.current[i] ?? { ch: 0, y: 0 }), h: e.nativeEvent.layout.height }; },
    onContentSizeChange: (_w: number, ch: number) => { metrics.current[i] = { ...(metrics.current[i] ?? { h: 0, y: 0 }), ch }; },
    onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => { metrics.current[i] = { ...(metrics.current[i] ?? { h: 0, ch: 0 }), y: e.nativeEvent.contentOffset.y }; },
    // No Android a página rola de forma nativa e pode ganhar o gesto: puxar para cima no fim da página
    // (o arrasto começa e acaba no fim, sem rolar) também abre a gaveta.
    // Do mesmo modo, puxar para baixo com a página no topo (o arrasto começa e acaba no topo de uma página que
    // rola, sem rolar) abre a Central.
    onScrollBeginDrag: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      metrics.current[i] = { ...(metrics.current[i] ?? { h: 0, ch: 0 }), y: e.nativeEvent.contentOffset.y };
      endAtBegin.current = live.current.atEnd();
      topAtBegin.current = live.current.atTop();
    },
    onScrollEndDrag: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      metrics.current[i] = { ...(metrics.current[i] ?? { h: 0, ch: 0 }), y: e.nativeEvent.contentOffset.y };
      if (endAtBegin.current && live.current.atEnd() && live.current.canOpen()) live.current.motion.open();
      else if (topAtBegin.current && live.current.atTop() && live.current.canOpen() && gesture.current === null) {
        if (beginCentralPull(live.current.openCentral, 'notificacoes') === 'painel') centralDrag.end(live.current.height * 0.5, 1);
      }
      endAtBegin.current = false;
      topAtBegin.current = false;
    },
    scrollEventThrottle: 64,
  });

  const header = (
    <Animated.View style={[fade, { paddingTop: 12 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable onPress={() => go('assistant')} onLongPress={() => { tap('select'); showRecents(); }} delayLongPress={400} accessibilityRole="button" accessibilityLabel="Falar com o FDAIE" accessibilityHint="Toque sem largar para ver as apps recentes" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />
          <Dot size={20} style={{ letterSpacing: 4 }}>NOTHING</Dot>
        </Pressable>
        <View style={{ flexDirection: 'row' }}>
          <Pressable onPress={() => go(null, 'central')} accessibilityRole="button" accessibilityLabel="Central de notificações e controlo" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 18, gap: 4 }}>{[0, 1].map((i) => <View key={i} style={{ height: 3, borderRadius: 1.5, width: i ? 12 : 18, backgroundColor: theme.ink }} />)}</View>
          </Pressable>
          <Pressable onPress={() => go(null, 'settings')} accessibilityRole="button" accessibilityLabel="Definições" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>
          </Pressable>
        </View>
      </View>
      <Pressable onLongPress={() => setPicker(true)} delayLongPress={400} accessibilityRole="button" accessibilityLabel="Relógio. Toque sem largar para mudar o estilo do ecrã inicial">
        {style === 'minimal' ? <View style={{ paddingVertical: 24 }}><Clock big /></View> : <Clock />}
      </Pressable>
      <T muted style={{ textTransform: 'capitalize' }}>{greeting()}, {date}</T>
    </Animated.View>
  );

  const search = (
    <Pressable onPress={() => go(null, 'search')} accessibilityRole="search" accessibilityLabel="Pesquisar em tudo">
      <View pointerEvents="none"><Field placeholder={launcherAvailable() ? 'Pesquisar apps, música, livros, lugares' : 'Pesquisar música, séries, livros, lugares'} editable={false} /></View>
    </Pressable>
  );

  const editScale = { transform: [{ scale: editAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }) }] };
  let content: React.ReactNode;

  if (style === 'widgets') {
    const pw = Math.min(width, 1100);
    const where = placementFor(wall);
    const head = (
      <Animated.View style={[fade, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', maxWidth: 720, width: '100%', alignSelf: 'center' }]}>
        <T muted size={13} style={{ textTransform: 'capitalize' }}>{date}</T>
        <View style={{ flexDirection: 'row' }}>
          <Pressable onPress={() => go(null, 'search')} accessibilityRole="search" accessibilityLabel="Pesquisar" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 15, height: 15, borderRadius: 8, borderWidth: 2, borderColor: theme.ink }} />
          </Pressable>
          <Pressable onPress={() => go(null, 'central')} accessibilityRole="button" accessibilityLabel="Central de notificações e controlo" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 18, gap: 4 }}>{[0, 1].map((i) => <View key={i} style={{ height: 3, borderRadius: 1.5, width: i ? 12 : 18, backgroundColor: theme.ink }} />)}</View>
          </Pressable>
          <Pressable onPress={() => go(null, 'settings')} accessibilityRole="button" accessibilityLabel="Definições" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>
          </Pressable>
        </View>
      </Animated.View>
    );
    content = (
      <View style={{ flex: 1 }}>
        <Animated.View style={[{ flex: 1 }, editScale]}>
          <ScrollView horizontal pagingEnabled scrollEnabled={!busy && pages.length > 1} showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pw))}>
            {pages.map((_, i) => (
              <ScrollView key={i} style={{ width: pw }} scrollEnabled={!busy} {...track(i)} showsVerticalScrollIndicator={false}
                contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + (edit ? 40 : 8), paddingHorizontal: 20, paddingBottom: DOCK_SPACE + insets.bottom + (edit ? 120 : 24) }}>
                <Pressable onLongPress={enterEdit} onPress={() => { if (busy) setClearSel((n) => n + 1); }} delayLongPress={450} accessible={false}
                  style={{ flexGrow: 1, gap: 16, justifyContent: where === 'baixo' && !edit ? 'flex-end' : 'flex-start' }}>
                  {i === 0 && where !== 'baixo' && !edit && head}
                  {i === 0 && !edit && <LauncherPrompt />}
                  {i === 0 && !edit && <UpdateBanner />}
                  {Math.abs(i - page) <= 1
                    ? <WidgetGrid page={i} editing={edit} scale={edit ? 0.9 : 1} clearSignal={clearSel} onBusyChange={setBusy} onAddWidget={() => setWidgetPicker(true)} />
                    : <View style={{ height: 240 }} />}
                  {i === 0 && where === 'baixo' && !edit && head}
                </Pressable>
              </ScrollView>
            ))}
          </ScrollView>
        </Animated.View>
        {pages.length > 1 && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: (edit ? 150 : DOCK_SPACE - 4) + insets.bottom, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={`Página ${page + 1} de ${pages.length}`}>
            {pages.map((_, i) => <View key={i} style={{ width: i === page ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? theme.accent : theme.line }} />)}
          </View>
        )}
      </View>
    );
  } else if (style === 'paginas') {
    const perPage = cols * Math.max(3, Math.floor((height - insets.top - DOCK_SPACE - 140) / 104));
    const all = [...modItems, ...appItems];
    const grid = Array.from({ length: Math.max(1, Math.ceil(all.length / perPage)) }, (_, i) => all.slice(i * perPage, (i + 1) * perPage));
    const pw = Math.min(width, 1100);
    content = (
      <Pressable onLongPress={enterEdit} delayLongPress={450} accessible={false} style={{ flex: 1, paddingTop: insets.top }}>
        <Animated.View style={[{ flex: 1 }, editScale]}>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pw))}>
            <View style={{ width: pw, paddingHorizontal: 20, gap: 14 }}>
              {header}
              {search}
              <LauncherPrompt />
              <UpdateBanner />
              <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: DOCK_SPACE }} showsVerticalScrollIndicator={false}><Cards /></ScrollView>
            </View>
            {grid.map((items, i) => (
              <View key={i} style={{ width: pw, paddingHorizontal: 20, paddingTop: 20 }}>
                <IconGrid items={items} onMenu={setMenu} />
              </View>
            ))}
          </ScrollView>
        </Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', bottom: DOCK_SPACE + insets.bottom - 6, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={`Página ${page + 1} de ${grid.length + 1}`}>
          {Array.from({ length: grid.length + 1 }).map((_, i) => <View key={i} style={{ width: i === page ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? theme.accent : theme.line }} />)}
        </View>
      </Pressable>
    );
  } else {
    content = (
      <Pressable onLongPress={enterEdit} delayLongPress={450} accessible={false} style={{ flex: 1 }}>
        <Screen>
          {header}
          {isPreview() && (
            <Card>
              <T size={13}>Pré-visualização web. Esta página bloqueia ligações a outros servidores, por isso as fontes em directo aparecem como conteúdo offline.</T>
            </Card>
          )}
          {style !== 'minimal' && search}
          <LauncherPrompt />
          <UpdateBanner />
          {style === 'inteligente' && (
            <>
              <SectionTitle>{suggested.length ? 'Para agora' : 'Apps do NOTHING'}</SectionTitle>
              <IconGrid items={(suggested.length ? suggested : modItems).slice(0, cols * 2)} onMenu={setMenu} />
              <SectionTitle>Apps do NOTHING</SectionTitle>
              <IconGrid items={byScore(modItems)} onMenu={setMenu} />
              <SectionTitle>Para si</SectionTitle>
              <Cards />
            </>
          )}
          {style === 'grelha' && (
            <>
              <IconGrid items={modItems} onMenu={setMenu} />
              <SectionTitle>Para si</SectionTitle>
              <Cards />
            </>
          )}
          {style === 'painel' && (
            <>
              <IconGrid items={(suggested.length ? suggested : modItems).slice(0, cols)} onMenu={setMenu} />
              <Cards />
            </>
          )}
          {style === 'minimal' && (
            <View style={{ gap: 4 }}>
              {[...(suggested.length ? suggested : modItems)].slice(0, 9).map((it) => (
                <Pressable key={it.key} onPress={it.open} onLongPress={() => setMenu(it.menu)} accessibilityRole="button" accessibilityLabel={it.label} style={({ pressed }) => ({ paddingVertical: 8, opacity: pressed ? 0.5 : 1 })}>
                  <Dot size={30} numberOfLines={1}>{it.label}</Dot>
                </Pressable>
              ))}
              <Pressable onPress={motion.open} accessibilityRole="button" style={{ paddingVertical: 8, minHeight: 44 }}><T muted>Todas as apps</T></Pressable>
            </View>
          )}
          <View style={{ height: DOCK_SPACE + (edit ? 120 : 0) }} />
        </Screen>
      </Pressable>
    );
  }

  return (
    <View style={{ flex: 1 }} {...swipe.panHandlers}>
      <Animated.View style={[{ flex: 1 }, homeAnim]}>
        {content}
        {!edit && <Dock onOpenDrawer={motion.open} />}
        {edit && (
          <EditBar
            widgets={style === 'widgets'}
            pageCount={pages.length}
            onNewPage={() => { addPage(); tap('success'); }}
            onRemovePage={() => Alert.alert('Apagar esta página?', 'Os widgets desta página saem do ecrã inicial.', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Apagar', style: 'destructive', onPress: () => { removePage(page); setPage(Math.max(0, page - 1)); } },
            ])}
            onStyle={() => setPicker(true)}
            onWidgets={() => { if (style !== 'widgets') setPrefs({ style: 'widgets' }); setWidgetPicker(true); }}
            onWall={() => { setEdit(false); go(null, 'settings', { section: 'fundo' }); }}
            onThemes={() => { setEdit(false); go('ponto'); }}
            onSettings={() => { setEdit(false); go(null, 'settings', { section: 'inicio' }); }}
            onDone={() => setEdit(false)}
          />
        )}
      </Animated.View>
      <AppMenu target={menu} onClose={() => setMenu(null)} />
      <StylePicker open={picker} onClose={() => setPicker(false)} />
      <WidgetPicker open={widgetPicker} onClose={() => setWidgetPicker(false)} page={page} />
      <DrawerOverlay motion={motion} />
    </View>
  );
}

function EditPill({ label, onPress, accent }: { label: string; onPress: () => void; accent?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('light'); onPress(); }} accessibilityRole="button"
      style={({ pressed }) => ({ paddingHorizontal: 16, height: 44, borderRadius: 22, justifyContent: 'center', backgroundColor: accent ? theme.accent : theme.card, borderWidth: accent ? 0 : 1, borderColor: theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <T size={13} weight="600" style={{ color: accent ? '#FFFFFF' : theme.ink }}>{label}</T>
    </Pressable>
  );
}

/** Barra de edição do ecrã inicial, como no One UI: fundos, temas, widgets e definições. */
function EditBar({ widgets, pageCount, onNewPage, onRemovePage, onStyle, onWidgets, onWall, onThemes, onSettings, onDone }: {
  widgets: boolean; pageCount: number; onNewPage: () => void; onRemovePage: () => void; onStyle: () => void;
  onWidgets: () => void; onWall: () => void; onThemes: () => void; onSettings: () => void; onDone: () => void;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const fade = useFadeIn();
  const glyph = (kind: number) => {
    if (kind === 0) return <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} /></View>;
    if (kind === 1) return <View style={{ flexDirection: 'row', gap: 3 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 14 + (i === 1 ? 6 : 0), borderRadius: 3, backgroundColor: i === 1 ? theme.accent : theme.ink }} />)}</View>;
    if (kind === 2) return <View style={{ width: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 9.5, height: 9.5, borderRadius: 3, backgroundColor: i === 3 ? theme.accent : theme.ink }} />)}</View>;
    return <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>;
  };
  const items = [
    { label: 'Fundos e estilo', on: onWall },
    { label: 'Temas', on: onThemes },
    { label: 'Widgets', on: onWidgets },
    { label: 'Definições', on: onSettings },
  ];
  return (
    <Animated.View style={[fade, { position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 12, paddingHorizontal: 16, gap: 12, alignItems: 'center' }]}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {widgets && <EditPill label="Nova página" onPress={onNewPage} />}
        {widgets && pageCount > 1 && <EditPill label="Apagar esta página" onPress={onRemovePage} />}
        <EditPill label="Estilo do ecrã" onPress={onStyle} />
        <EditPill label="Concluído" accent onPress={onDone} />
      </View>
      <Glass strong style={{ borderRadius: 28, width: '100%', maxWidth: 560 }}>
        <View style={{ flexDirection: 'row', paddingVertical: 10 }}>
          {items.map((it, i) => (
            <Pressable key={it.label} onPress={() => { tap('light'); it.on(); }} accessibilityRole="button" accessibilityLabel={it.label}
              style={({ pressed }) => ({ flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              {glyph(i)}
              <T size={12} weight="600" numberOfLines={1}>{it.label}</T>
            </Pressable>
          ))}
        </View>
      </Glass>
    </Animated.View>
  );
}

/** Gaveta como ecrã próprio (atalhos e ligações): a mesma grelha da gaveta animada do ecrã inicial. */
export function AppsScreen() {
  const { back } = useNav();
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <DrawerPanel standalone active onClose={back} />
    </View>
  );
}

export function SearchScreen() {
  const { go, route } = useNav();
  const [q, setQ] = useState(typeof route.params.q === 'string' ? (route.params.q as string) : '');
  const [res, setRes] = useState<GroupedResults | null>(null);
  const [busy, setBusy] = useState(false);
  const runId = useRef(0);

  useEffect(() => {
    // Espera 600 ms depois da última letra: protege as fontes com limites por segundo.
    if (q.trim().length < 2) { setRes(null); return; }
    const id = ++runId.current;
    const t = setTimeout(async () => {
      setBusy(true);
      const r = await globalSearch(q);
      if (id === runId.current) { setRes(r); setBusy(false); }
    }, 600);
    return () => clearTimeout(t);
  }, [q]);

  const { apps } = useInstalledApps();
  const { cell, icon } = useGridColumns();
  const fq = fold(q.trim());
  const appHits = fq.length >= 1 ? apps.filter((a) => fold(a.label).includes(fq)).slice(0, 8) : [];
  return (
    <Screen title="Pesquisar">
      <Field autoFocus placeholder="O que procura?" value={q} onChangeText={setQ} returnKeyType="search" accessibilityLabel="Pesquisa global" />
      {appHits.length > 0 && (
        <View>
          <SectionTitle>Apps</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {appHits.map((a) => <AppIcon key={a.package + a.activity} label={a.label} image={a.icon} size={icon} width={cell} onPress={() => openInstalled(a)} />)}
          </View>
        </View>
      )}
      {!q.trim() && <LearnSearchEmpty />}
      {busy && <Loading label="A procurar em todos os módulos" />}
      {res?.length === 0 && !busy && <T muted>Sem resultados.</T>}
      {res?.map((g) => (
        <View key={g.moduleId}>
          <SectionTitle>{g.title}</SectionTitle>
          {g.error && <T size={13} muted>{g.error}</T>}
          {g.results.map((r) => <Row key={r.id} title={r.title} subtitle={r.subtitle} onPress={() => go(r.moduleId, r.screen, r.params ?? {})} />)}
        </View>
      ))}
    </Screen>
  );
}

/** Aviso de versão nova no ecrã inicial, com instalação num toque. */
const UPDATE_ERRORS: Record<string, string> = {
  origem: 'O endereço da versão não é o do projecto.',
  confirmacao: 'O Android não abriu o ecrã de confirmação.',
  verificacao: 'O ficheiro descarregado não corresponde ao publicado. Por segurança não foi instalado; tente de novo.',
};
function updateErrorText(e: string | null) {
  if (!e) return 'A actualização falhou. Tente de novo.';
  if (UPDATE_ERRORS[e]) return UPDATE_ERRORS[e];
  if (/^http /.test(e)) return `O servidor de versões respondeu ${e.slice(5)}. Tente de novo dentro de minutos.`;
  if (/timeout|timed out|Unable to resolve|failed to connect/i.test(e)) return 'Sem ligação estável durante a descarga. Tente de novo com Wi-Fi.';
  if (/conflict|signature|assinatura|INSTALL_FAILED_UPDATE_INCOMPATIBLE/i.test(e)) return 'O Android recusou: a versão instalada foi assinada de outra forma. Instale a nova a partir do link directo.';
  if (/storage|space|espaço/i.test(e)) return 'Falta espaço no telefone para a versão nova.';
  return `A actualização falhou (${e}). Tente de novo.`;
}

function UpdateBanner() {
  const u = useUpdate();
  const { progress, install } = useInstaller();
  const [note, setNote] = useState<string | null>(null);
  if (!u) return null;
  const st = progress.state;
  const start = () => { setNote(null); const r = install(u); if (r === 'permission') setNote('Autorize o NOTHING a instalar actualizações e toque de novo em Actualizar.'); };
  const text = st === 'downloading' ? `A descarregar, ${Math.max(0, progress.progress)}%`
    : st === 'installing' ? 'A entregar ao instalador do Android.'
    : st === 'confirm' ? 'Falta confirmar a instalação no ecrã do Android.'
    : st === 'done' ? 'Instalada. O NOTHING reinicia com a versão nova.'
    : 'Há uma versão nova do NOTHING. Descarrega aqui e o Android pede para confirmar a instalação.';
  return (
    <Card>
      <Dot size={20}>Versão {u.version}</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>{text}</T>
      {st === 'error' && <T size={13} style={{ marginTop: 6, color: '#E5322D' }}>{updateErrorText(progress.error)}</T>}
      {note && <T size={13} muted style={{ marginTop: 6 }}>{note}</T>}
      {st === 'confirm' && !!Ponto?.confirmUpdate && <View style={{ marginTop: 12 }}><Button kind="accent" label="Confirmar instalação" onPress={() => { if (!Ponto?.confirmUpdate?.()) setNote('O Android não abriu a confirmação. Toque em Actualizar para descarregar de novo.'); }} /></View>}
      {(st === 'idle' || st === 'error' || st === 'confirm') && <View style={{ marginTop: 12 }}><Button kind={st === 'confirm' ? 'ghost' : 'accent'} label={st === 'confirm' ? 'Descarregar de novo' : 'Actualizar'} onPress={start} /></View>}
      {st === 'installing' && <View style={{ marginTop: 12 }}><Button kind="ghost" label="Tentar de novo" onPress={start} /></View>}
    </Card>
  );
}

function LockSettings() {
  const [lock, setLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { lockEnabled().then(setLock); }, []);
  if (!Ponto) return <T muted>Disponível na app instalada no Android.</T>;
  return (
    <>
      <SectionTitle>Fundo do bloqueio</SectionTitle>
      <T size={14} muted>O NOTHING desenha o fundo do bloqueio com a semana, a agenda, o tempo e a frase do dia, e refaz-o quando a informação muda. O relógio, o PIN e a impressão digital continuam a ser os do Android.</T>
      <Chips>
        <Chip label="Dinâmico" active={lock} onPress={async () => { setLock(true); setBusy(true); const ok = await setLockEnabled(true).then(() => true).catch(() => false); setBusy(false); setMsg(ok ? 'Fundo do bloqueio aplicado.' : 'O Android não deixou mudar o fundo do bloqueio.'); }} />
        <Chip label="Desligado" active={!lock} onPress={() => { setLock(false); setLockEnabled(false); setMsg('O fundo actual fica até escolher outro.'); }} />
      </Chips>
      {lock && <Button kind="ghost" label={busy ? 'A aplicar' : 'Actualizar agora'} onPress={async () => { setBusy(true); const ok = await refreshLockScreen(true); setBusy(false); setMsg(ok ? 'Fundo do bloqueio actualizado.' : 'O Android não deixou mudar o fundo do bloqueio.'); }} />}
      <SectionTitle>Fundo animado</SectionTitle>
      <T size={14} muted>Relógio em pontos, semana e bateria, redesenhado a cada minuto e parado com o ecrã desligado. Nos aparelhos que o permitem, o Android deixa aplicá-lo também ao bloqueio.</T>
      <Button kind="ghost" label="Escolher o fundo animado" onPress={() => Ponto?.openLiveWallpaper()} />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

function UpdateSettings() {
  const [msg, setMsg] = useState<string | null>(null);
  const v = currentVersion();
  return (
    <>
      <SectionTitle>Versão e actualizações</SectionTitle>
      <T size={14} muted>{v ? `Versão instalada: ${v.name} (compilação ${v.code}). ` : ''}O NOTHING procura versões novas ao abrir e mostra um aviso no ecrã inicial. A instalação pede sempre a sua confirmação.</T>
      {CANAL === 'play' && <T size={14} muted>Esta versão veio da Play Store, que trata das actualizações.</T>}
      {!!Ponto && CANAL !== 'play' && <Button kind="ghost" label="Procurar actualização" onPress={async () => { try { const u = await checkUpdate(true); setMsg(u ? `Versão ${u.version} disponível no ecrã inicial.` : 'Já tem a versão mais recente.'); } catch { setMsg('Sem ligação ao servidor de versões.'); } }} />}
      <UpdateBanner />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

const DRAWER_SORTS: { id: SortMode; label: string }[] = [{ id: 'az', label: 'A a Z' }, { id: 'uso', label: 'Mais usadas' }, { id: 'recentes', label: 'Instaladas recentemente' }];

function HomeSettings() {
  const { theme } = useTheme();
  const prefs = usePrefs();
  const { base, hiddenList, folders } = useDrawerEntries();
  const drawer = useDrawer();
  const showLabel = <T size={14} weight="600" style={{ color: theme.accent }}>Mostrar</T>;
  return (
    <>
      <SectionTitle>Ecrã inicial, estilo</SectionTitle>
      <Chips>{STYLES.map((st) => <Chip key={st.id} label={st.label} active={prefs.style === st.id} onPress={() => setPrefs({ style: st.id })} />)}</Chips>
      <T size={13} muted>{STYLES.find((x) => x.id === prefs.style)?.desc}</T>
      <T size={13} muted>Toque sem largar num espaço vazio do ecrã inicial para editar páginas, widgets, fundo e temas. Toque sem largar num widget para o mover, redimensionar ou remover.</T>
      <GridSection />
      <T size={14} muted>Colunas de apps na gaveta e nas grelhas</T>
      <Chips>{([0, 4, 5, 6] as const).map((v) => <Chip key={v} label={v ? String(v) : 'Automático'} active={prefs.columns === v} onPress={() => setPrefs({ columns: v })} />)}</Chips>

      <SectionTitle>Gaveta de apps</SectionTitle>
      <T size={14} muted>Ordem</T>
      <Chips>{DRAWER_SORTS.map((s) => <Chip key={s.id} label={s.label} active={prefs.sort === s.id} onPress={() => setPrefs({ sort: s.id })} />)}</Chips>
      {prefs.sort === 'recentes' && <T size={13} muted>O Android não dá a data de instalação a esta lista: conta a partir do momento em que o NOTHING viu a app pela primeira vez.</T>}
      {launcherAvailable() && (
        <Chips>
          <Chip label="Com separadores" active={prefs.drawerTabs} onPress={() => setPrefs({ drawerTabs: true })} />
          <Chip label="Sem separadores" active={!prefs.drawerTabs} onPress={() => setPrefs({ drawerTabs: false })} />
        </Chips>
      )}
      <T size={13} muted>Deslize para cima no ecrã inicial para abrir a gaveta e para baixo, no topo da lista, para a fechar. Toque sem largar numa app para a esconder, duplicar ou juntar numa pasta; arraste uma app para cima de outra para criar uma pasta.</T>

      <SectionTitle>Apps escondidas</SectionTitle>
      {hiddenList.length === 0 ? <T size={14} muted>Nenhuma app escondida. Para esconder, toque sem largar numa app e escolha Esconder.</T> : (
        <Card>
          {hiddenList.map((e) => (
            <Row key={e.key} title={e.label} subtitle={e.kind === 'dup' ? 'Atalho duplicado' : e.kind === 'module' ? 'App do NOTHING' : 'App do telefone'} right={showLabel}
              onPress={() => toggleHidden(e.kind === 'app' ? e.app!.package : e.key)} />
          ))}
        </Card>
      )}

      {drawer.dups.length > 0 && (
        <>
          <SectionTitle>Atalhos duplicados</SectionTitle>
          <Card>
            {drawer.dups.map((d) => {
              const e = base.get(`d:${d.id}`);
              return <Row key={d.id} title={d.label} subtitle={e ? 'Toque para apagar o atalho. A app continua instalada.' : 'A app original já não está instalada. Toque para apagar.'} right={<T size={14} weight="600" style={{ color: theme.accent }}>Apagar</T>} onPress={() => removeDuplicate(d.id)} />;
            })}
          </Card>
        </>
      )}

      {folders.length > 0 && (
        <>
          <SectionTitle>Pastas</SectionTitle>
          <Card>
            {folders.map((f) => (
              <Row key={f.key} title={f.label} subtitle={`${f.children!.length} apps. Toque para desfazer a pasta`} right={<T size={14} weight="600" style={{ color: theme.accent }}>Desfazer</T>} onPress={() => deleteFolder(f.folder!.id)} />
            ))}
          </Card>
        </>
      )}
    </>
  );
}

function LauncherSettings() {
  const isDefault = useIsDefaultLauncher();
  const [mono, setMonoState] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { getMono().then(setMonoState); }, []);
  if (!launcherAvailable()) return null;
  const d = device();
  const home = currentHome();
  const choose = (v: boolean) => { setMonoState(v); setMono(v); };
  const ask = () => {
    const r = openHomeSettings();
    setMsg(r === 'held' ? 'O NOTHING já é o ecrã inicial.' : r === 'requested' ? 'Escolha NOTHING na janela do Android.' : r === 'settings' ? 'Escolha NOTHING em Ecrã inicial (ou Iniciador) e volte aqui.' : 'Este aparelho não abriu nenhuma escolha. Siga os passos abaixo.');
  };
  return (
    <>
      <SectionTitle>Ecrã inicial do telefone</SectionTitle>
      <Row title={isDefault ? 'O NOTHING é o ecrã inicial' : 'Tornar o NOTHING o ecrã inicial'} subtitle={isDefault ? 'O botão de início abre o NOTHING' : home ? `Hoje o botão de início abre ${home}` : 'Toque para escolher'} onPress={ask} />
      {!isDefault && (
        <>
          <Row title="Abrir as apps predefinidas" subtitle="Escolher o ecrã inicial nas definições do Android" onPress={() => { Ponto?.openDefaultAppsSettings(); }} />
          <Row title="Mostrar a escolha do Android" subtitle="Funciona quando nenhum ecrã inicial está fixado como predefinido" onPress={() => { Ponto?.showHomeChooser(); }} />
          {isHuaweiChina(d) && (
            <Card>
              <T weight="600">{`${d?.model ?? 'Este Huawei'}: versão chinesa`}</T>
              <T size={14} muted style={{ marginTop: 6 }}>Nos Huawei e Honor vendidos na China, a Huawei bloqueia a escolha de outro ecrã inicial desde o EMUI 9, e o HarmonyOS 4 mantém esse bloqueio. Não é uma falha do NOTHING e não há forma oficial de o contornar sem mexer no sistema.</T>
              <T size={14} muted style={{ marginTop: 6 }}>Neste telefone, o NOTHING funciona como app: ponha o ícone do NOTHING na barra do ecrã inicial da Huawei, junte os widgets do NOTHING (toque sem largar no ecrã da Huawei, Widgets) e use os atalhos FDAIE e Música nas Definições rápidas.</T>
            </Card>
          )}
          {d?.isHuawei && !isHuaweiChina(d) && (
            <Card>
              <T weight="600">No Huawei</T>
              <T size={14} muted style={{ marginTop: 6 }}>1. Definições, Apps, Apps predefinidas, Iniciador (ou Ecrã inicial): escolha NOTHING.</T>
              <T size={14} muted>2. Definições, Bateria, Arranque de apps: em NOTHING, desligue Gerir automaticamente e ligue as três opções.</T>
              <T size={14} muted>3. Se o Iniciador não mostrar o NOTHING, reinicie o telefone depois de instalar e volte a ver.</T>
              <T size={14} muted>4. Em alguns EMUI, a navegação por gestos só funciona com o ecrã inicial da Huawei; use os três botões.</T>
              <T size={13} muted style={{ marginTop: 6 }}>O HarmonyOS NEXT (5.0 e seguintes) não instala APKs, por isso não pode usar o NOTHING.</T>
            </Card>
          )}
        </>
      )}
      {msg && <T size={13} muted>{msg}</T>}
      {d && <T size={12} muted>{`${d.manufacturer} ${d.model}, ${d.isTablet ? 'tablet' : 'telefone'}. Loja usada para instalar apps: ${storeName()}.`}</T>}
    </>
  );
}

/** Área interna: o registo de APIs abre ao tocar sem largar durante dois segundos. */
function InternalAccess() {
  const { go } = useNav();
  return (
    <Pressable onLongPress={() => go('catalog')} delayLongPress={2000} accessible={false}>
      <T size={12} muted>NOTHING, edição Ponto</T>
    </Pressable>
  );
}

const SECTIONS: { id: string; title: string; desc: string }[] = [
  { id: 'aparencia', title: 'Aparência', desc: 'Ambientes, tema, cor de destaque e temas prontos' },
  { id: 'fundo', title: 'Fundo e widgets', desc: 'Imagem de fundo do início e do bloqueio, cores e contraste dos widgets' },
  { id: 'inicio', title: 'Ecrã inicial', desc: 'Estilo, grelha e espaçamento, ícones, barra inferior e apps ocultas' },
  { id: 'bloqueio', title: 'Bloqueio e fundos', desc: 'Fundo dinâmico do bloqueio e fundo animado' },
  { id: 'notificacoes', title: 'Notificações e atalhos', desc: 'Central, acesso às notificações e Definições rápidas' },
  { id: 'desempenho', title: 'Desempenho', desc: 'Qualidade das animações, segundo plano, armazenamento' },
  { id: 'privacidade', title: 'Privacidade', desc: 'Bloqueio das apps com PIN ou impressão digital, dados e permissões' },
  { id: 'anuncios', title: 'Bloqueio de anúncios', desc: 'Anúncios e rastreadores, listas de bloqueio e permitidos' },
  { id: 'copia', title: 'Cópia de segurança', desc: 'Exportar e importar a configuração num ficheiro' },
  { id: 'assistente', title: 'Assistente FDAIE', desc: 'Modelo no telefone, voz, memória' },
  { id: 'sobre', title: 'Sobre', desc: 'Versão, actualizações e avisos legais' },
];

function WallpaperSettings() {
  const { theme } = useTheme();
  const wall = useWall();
  const [msg, setMsg] = useState<string | null>(null);
  const patch = wallTheme(theme, { ...wall, enabled: true });
  if (!Ponto) return <T muted>Disponível na app instalada no Android.</T>;
  const a = wall.analysis;
  return (
    <>
      <WallImageSection />
      <Button kind="ghost" label="Usar o fundo actual do Android" onPress={async () => { const ok = await applySystemWallpaper(); setMsg(ok ? 'A usar o fundo actual, com as cores que o Android extrai dele.' : 'A usar o fundo actual. Este Android não dá as cores do fundo, por isso use o modo Manual.'); }} />
      <Chips>
        <Chip label="Fundo visível no início" active={wall.enabled} onPress={() => setWall({ enabled: true })} />
        <Chip label="Fundo do tema" active={!wall.enabled} onPress={() => setWall({ enabled: false })} />
      </Chips>
      {a && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {[a.dominant, a.secondary, a.vivid].map((c, i) => <View key={i} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, borderWidth: 1, borderColor: theme.line }} />)}
          <T size={13} muted style={{ flex: 1 }}>{`Luz ${Math.round(a.luminance * 100)}%. Widgets ${placementFor(wall) === 'baixo' ? 'em baixo, para não tapar o motivo da imagem' : 'em cima'}.`}</T>
        </View>
      )}
      <SectionTitle>Cores dos widgets</SectionTitle>
      <Chips>
        <Chip label="Automático" active={wall.mode === 'auto'} onPress={() => setWall({ mode: 'auto' })} />
        <Chip label="Manual" active={wall.mode === 'manual'} onPress={() => setWall({ mode: 'manual' })} />
      </Chips>
      {wall.mode === 'manual' && (
        <>
          <T size={14} muted>Superfície</T>
          <Chips>{([['claro', 'Claro'], ['escuro', 'Escuro'], ['vidro-claro', 'Vidro claro'], ['vidro-escuro', 'Vidro escuro']] as const).map(([k, l]) => <Chip key={k} label={l} active={wall.surface === k} onPress={() => setWall({ surface: k })} />)}</Chips>
          <T size={14} muted>Opacidade do vidro</T>
          <Chips>{[0.4, 0.6, 0.8, 0.95].map((v) => <Chip key={v} label={`${Math.round(v * 100)}%`} active={Math.abs(wall.opacity - v) < 0.05} onPress={() => setWall({ opacity: v })} />)}</Chips>
          <T size={14} muted>Posição dos widgets</T>
          <Chips>{([['auto', 'Automática'], ['topo', 'Em cima'], ['baixo', 'Em baixo']] as const).map(([k, l]) => <Chip key={k} label={l} active={wall.placement === k} onPress={() => setWall({ placement: k })} />)}</Chips>
        </>
      )}
      <Chips>
        <Chip label="Destaque do tema" active={!wall.tintAccent} onPress={() => setWall({ tintAccent: false })} />
        <Chip label="Destaque da imagem" active={wall.tintAccent} onPress={() => setWall({ tintAccent: true })} />
      </Chips>
      <View style={{ padding: 16, borderRadius: 24, backgroundColor: a?.dominant ?? theme.line }}>
        <View style={{ padding: 16, borderRadius: 20, backgroundColor: patch?.card }}>
          <T weight="600" style={{ color: patch?.ink }}>Pré-visualização</T>
          <T size={13} style={{ color: patch?.muted }}>Assim ficam os widgets sobre esta imagem.</T>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: patch?.accent, marginTop: 8 }} />
        </View>
      </View>
      <ContrastSection />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

function AppearanceSettings() {
  const { theme, pref, setPref, accent, setAccent } = useTheme();
  const { go } = useNav();
  const opts: [ThemePref, string][] = [['system', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']];
  return (
    <>
      <AmbientesSection />
      <SectionTitle>Tema</SectionTitle>
      <Chips>{opts.map(([v, l]) => <Chip key={v} label={l} active={pref === v} onPress={() => setPref(v)} />)}</Chips>
      <T size={13} muted>Automático segue o modo claro ou escuro do Android.</T>
      <SectionTitle>Cor de destaque</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
        {(Object.keys(ACCENTS) as AccentName[]).map((a) => (
          <Pressable key={a} onPress={() => setAccent(a)} accessibilityRole="radio" accessibilityState={{ selected: accent === a }} accessibilityLabel={a}
            style={{ width: 48, height: 48, borderRadius: 24, borderWidth: accent === a ? 3 : 0, borderColor: theme.ink, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: ACCENTS[a] }} />
          </Pressable>
        ))}
      </View>
      <T size={13} muted>A cor muda em todo o NOTHING. Os widgets do Android mantêm o vermelho do tema Ponto. O fundo do bloqueio segue esta cor ao escolher um tema de bloqueio.</T>
      <SectionTitle>Fundos, ícones e widgets do Android</SectionTitle>
      <Row title="Tema Ponto" subtitle="Fundos em pontos, ícones e widgets nativos" onPress={() => go('ponto')} />
    </>
  );
}

function NotificationSettings() {
  const [st, setSt] = useState(() => { try { return Ponto?.controlState() ?? null; } catch { return null; } });
  const [msg, setMsg] = useState<string | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const { go, showRecents } = useNav();
  const { theme } = useTheme();
  const cp = useCentralPrefs();
  useEffect(() => {
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') try { setSt(Ponto?.controlState() ?? null); } catch {} });
    return () => sub.remove();
  }, []);
  if (!Ponto) return <T muted>Disponível na app instalada no Android.</T>;
  const shade = systemShadeAvailable();
  const canPin = canPinShortcuts();
  const tile = (k: 'fdaie' | 'music') => { const ok = Ponto!.requestTile(k); setMsg(ok ? 'O Android vai perguntar se quer juntar o atalho.' : 'Junte o atalho ao editar as Definições rápidas, no lápis do painel do Android.'); };
  return (
    <>
      <SectionTitle>Central do NOTHING</SectionTitle>
      <T size={14} muted>Puxe para baixo na metade de cima do ecrã inicial: o painel desce com o dedo, com os mosaicos em cima e as notificações por baixo. A partir do lado direito, ou puxando mais, abre os mosaicos todos. Dentro das apps do NOTHING, puxe logo abaixo da barra de estado.</T>
      <Row title="Abrir a Central" onPress={() => go(null, 'central')} />
      <T size={13} muted weight="600">Ao puxar para baixo no ecrã inicial</T>
      <Chips>
        <Chip label="Central do NOTHING" active={cp.pull === 'nothing'} onPress={() => setCentralPrefs({ pull: 'nothing' })} />
        {shade && <Chip label="Painel do Android" active={cp.pull === 'sistema'} onPress={() => setCentralPrefs({ pull: 'sistema' })} />}
      </Chips>
      {shade && cp.pull === 'sistema' && (
        <T size={13} muted>O NOTHING abre o painel de notificações do próprio Android. Funciona melhor com o controlo do telefone ligado em Acessibilidade; se o sistema recusar, abre a Central do NOTHING.</T>
      )}
      <Row title={cp.edge ? 'Puxar do topo nas apps: ligado' : 'Puxar do topo nas apps: desligado'} subtitle="Abre a Central a partir da faixa logo abaixo da barra de estado" onPress={() => setCentralPrefs({ edge: !cp.edge })} />
      <Row title={st?.notificationAccess ? 'Acesso às notificações: ligado' : 'Acesso às notificações: desligado'} subtitle="Necessário para ver e limpar notificações e controlar a música de outras apps" onPress={() => Ponto?.openNotificationAccess()} />
      <Row title={st?.dndAccess ? 'Não incomodar: autorizado' : 'Não incomodar: por autorizar'} subtitle="Permite ligar o Não incomodar a partir da Central" onPress={() => Ponto?.openDndAccess()} />
      <Row title="Notificações do NOTHING" subtitle="Leitor de música e avisos da app, nas definições do Android" onPress={() => Ponto?.openAppNotifications()} />
      <SectionTitle>Definições rápidas do Android</SectionTitle>
      <T size={14} muted>Dois atalhos para o painel do Android: FDAIE e Música. Abrem o NOTHING no ecrã certo.</T>
      <Row title="Juntar o atalho FDAIE" onPress={() => tile('fdaie')} />
      <Row title="Juntar o atalho Música" onPress={() => tile('music')} />
      {msg && <T size={13} muted>{msg}</T>}
      <SectionTitle>Apps do NOTHING</SectionTitle>
      <T size={14} muted>Cada app do NOTHING guarda o ecrã onde estava quando sai dela. Toque sem largar no ícone do NOTHING, em qualquer ecrã inicial, para abrir as apps mais usadas.</T>
      <Row title="Apps recentes" subtitle="Voltar a uma app aberta ou fechá-la" onPress={showRecents} />
      {canPin && <Row title="Pôr uma app no ecrã do telefone" subtitle="Ícone próprio noutro ecrã inicial, por exemplo a Carteira" onPress={() => setPinOpen(true)} />}
      <Sheet visible={pinOpen} onClose={() => setPinOpen(false)} style={{ paddingHorizontal: 24, gap: 4 }}>
        <Dot size={22}>Pôr no ecrã do telefone</Dot>
        <T size={14} muted style={{ marginBottom: 8 }}>O ecrã inicial do telefone pede confirmação. O ícone abre a app directamente no NOTHING.</T>
        <ScrollView style={{ maxHeight: 420 }}>
          {getModules().map((m) => <Row key={m.id} title={m.title} subtitle={m.tagline} onPress={() => { setPinOpen(false); pinToPhone(m.id, theme.accent); }} />)}
        </ScrollView>
      </Sheet>
    </>
  );
}

const fmtBytes = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

function PerformanceSettings() {
  const [haptic, setHaptic] = useState(true);
  const [blur, setBlurS] = useState(true);
  useEffect(() => { load<boolean>('haptics', true).then(setHaptic); load<boolean>('blur', true).then(setBlurS); }, []);
  const [info, setInfo] = useState<{ cache: number; data: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [bg, setBg] = useState<boolean | null>(null);
  const isDefault = useIsDefaultLauncher();
  const d = device();
  const v = currentVersion();
  const read = () => { try { setInfo(Ponto?.storageInfo() ?? null); setBg(Ponto?.ignoresBatteryOptimizations() ?? null); } catch {} };
  useEffect(() => { read(); const sub = AppState.addEventListener('change', (a) => a === 'active' && read()); return () => sub.remove(); }, []);
  const clear = async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('nothing:http:'));
    await AsyncStorage.multiRemove(keys);
    try { Ponto?.clearIconCache(); } catch {}
    read();
    setMsg(`Cache limpa: ${keys.length} respostas guardadas e os ícones das apps. Os ícones voltam a ser criados ao abrir a gaveta.`);
  };
  return (
    <>
      <MotionSection />
      <SectionTitle>Vibração ao tocar</SectionTitle>
      <Chips>
        <Chip label="Ligada" active={haptic} onPress={() => { setHaptic(true); setHaptics(true); save('haptics', true); }} />
        <Chip label="Desligada" active={!haptic} onPress={() => { setHaptic(false); setHaptics(false); save('haptics', false); }} />
      </Chips>
      <SectionTitle>Desfocagem</SectionTitle>
      <Chips>
        <Chip label="Ligada" active={blur} onPress={() => { setBlurS(true); setBlur(true); save('blur', true); }} />
        <Chip label="Desligada" active={!blur} onPress={() => { setBlurS(false); setBlur(false); save('blur', false); }} />
      </Chips>
      <T size={13} muted>Vidro translúcido no leitor e nos painéis, a partir do Android 12. Desligar poupa bateria em telefones mais lentos.</T>
      {!!Ponto && (
        <>
          <SectionTitle>Segundo plano</SectionTitle>
          <T size={14} muted>{d?.isHuawei ? 'No Huawei, o gestor de arranque pode fechar o NOTHING e voltar ao ecrã inicial da Huawei. Em Arranque de apps, desligue Gerir automaticamente e ligue as três opções para o NOTHING.' : 'Se o Android fechar o NOTHING em segundo plano, o ecrã inicial demora a voltar. Retire o NOTHING da optimização de bateria.'}</T>
          <Row title={bg ? 'Optimização de bateria: o NOTHING está isento' : 'Optimização de bateria: o NOTHING pode ser fechado'} subtitle={d?.isHuawei ? 'Abrir o gestor de arranque' : 'Abrir as definições de bateria'} onPress={() => Ponto?.openBackgroundSettings()} />
          <SectionTitle>Armazenamento</SectionTitle>
          {info && <T size={14} muted>{`Cache: ${fmtBytes(info.cache)}. Dados da app: ${fmtBytes(info.data)}.`}</T>}
          <Button kind="ghost" label="Limpar a cache" onPress={clear} />
          {msg && <T size={13} muted>{msg}</T>}
          <SectionTitle>Diagnóstico</SectionTitle>
          <T size={13} muted selectable>{[
            d ? `${d.manufacturer} ${d.model}, Android API ${d.sdk}, ${d.isTablet ? 'tablet' : 'telefone'}` : '',
            d ? `Serviços: ${d.hasPlayStore ? 'Google Play' : 'sem Google Play'}${d.hasAppGallery ? ', AppGallery' : ''}` : '',
            `Ecrã inicial: ${isDefault ? 'NOTHING' : 'outro launcher'}`,
            v ? `Versão ${v.name} (${v.code})` : '',
          ].filter(Boolean).join('\n')}</T>
          <T size={12} muted>Pode copiar este texto e enviá-lo quando relatar um problema.</T>
        </>
      )}
    </>
  );
}

function PrivacySettings() {
  const [learn, setLearn] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { learningEnabled().then(setLearn); }, []);
  return (
    <>
      <SecuritySettings />
      <SectionTitle>Dados</SectionTitle>
      <T size={14} muted>Tarefas, progresso, favoritos, widgets e preferências ficam só neste aparelho. A localização é usada no momento para o tempo e para lugares próximos, e não é guardada. O chat e o FDAIE, quando ligados a um servidor, enviam o que escrever para esse servidor.</T>
      <SectionTitle>Aprendizagem no aparelho</SectionTitle>
      <T size={14} muted>O FDAIE aprende com as apps que abre, as pesquisas, os pedidos e a música, para prever a próxima app e sugerir rotinas. Pode ver, corrigir ou apagar tudo em Assistente FDAIE, O que o FDAIE aprendeu. Nada disto sai do telefone; a sincronização com a nuvem é opcional e não inclui o que o FDAIE aprende.</T>
      <Chips>
        <Chip label="Ligada" active={learn} onPress={() => { setLearn(true); setLearning(true); }} />
        <Chip label="Desligada" active={!learn} onPress={() => { setLearn(false); setLearning(false); }} />
      </Chips>
      <Button kind="ghost" label="Apagar o que foi aprendido" onPress={async () => { await clearUsage(); setMsg('Aprendizagem apagada.'); }} />
      {!!Ponto && (
        <>
          <SectionTitle>Permissões</SectionTitle>
          <Row title="Permissões do NOTHING" subtitle="Localização, calendário, notificações e outras, nas definições do Android" onPress={() => Ponto?.openOwnAppInfo()} />
        </>
      )}
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

function BackupSettings() {
  return <><ConfigSection /><DataSyncSettings /></>;
}

/** Registo dos erros apanhados (JavaScript e nativos), para o utilizador poder enviar ao programador. */
function ErrorLogSettings() {
  const [log, setLog] = useState<ErrorEntry[]>([]);
  const [native, setNative] = useState<{ text?: string; at?: number } | null>(null);
  const refresh = useCallback(() => {
    getErrorLog().then(setLog).catch(() => setLog([]));
    try { setNative((Ponto as any)?.lastNativeCrash?.() ?? null); } catch { setNative(null); }
  }, []);
  useEffect(refresh, [refresh]);
  const text = [
    native ? `Nativo ${native.at ? new Date(native.at).toLocaleString('pt-PT') : ''}: ${(native.text ?? '').slice(0, 600)}` : '',
    ...log.map((e) => `${new Date(e.at).toLocaleString('pt-PT')} ${e.module}${e.fatal ? ' (fechou)' : ''}: ${e.message}\n${e.stack ?? ''}`),
  ].filter(Boolean).join('\n\n');
  return (
    <>
      <SectionTitle>Registo de erros</SectionTitle>
      {!log.length && !native
        ? <T size={14} muted>Sem erros registados.</T>
        : <>
            <T size={14} muted>{`${log.length} ${log.length === 1 ? 'erro' : 'erros'} na app${native ? ' e 1 erro nativo' : ''}. O último: ${log[0]?.message ?? (native?.text ?? '').split('\n')[0]}`}</T>
            <Row title="Partilhar o registo" subtitle="Envia o texto dos erros para análise" onPress={() => Share.share({ message: text.slice(0, 20000) }).catch(() => {})} />
            <Row title="Limpar o registo" onPress={async () => { await clearErrorLog(); try { (Ponto as any)?.clearNativeCrash?.(); } catch {} refresh(); }} />
          </>}
      <DiagSettings />
    </>
  );
}

function AboutSettings() {
  return (
    <>
      <UpdateSettings />
      <ErrorLogSettings />
      <SectionTitle>Avisos legais</SectionTitle>
      <T size={13} muted>NOTHING, código aberto com licença MIT. A fonte Doto segue a SIL Open Font License 1.1. As fontes de dados e as suas licenças estão listadas no repositório.</T>
      <Row title="Licença e fontes de dados" subtitle="github.com/ruifrcosta/Nothing_to_do_rc" onPress={() => { openInside('https://github.com/ruifrcosta/Nothing_to_do_rc#2-fontes-de-dados', { title: 'Licença e fontes de dados' }); }} />
      <InternalAccess />
    </>
  );
}

function AssistantSettings() {
  const { go } = useNav();
  const { specs, refresh } = useDeviceSpecs();
  const [voice, setVoice] = useState(false);
  useEffect(() => { load<boolean>('fdaie:voice', false).then(setVoice); }, []);
  return (
    <>
      <SectionTitle>Modelo no telefone</SectionTitle>
      <T size={14} muted>O FDAIE conversa com um modelo de linguagem que corre no telefone. Só pode escolher os modelos que este aparelho aguenta.</T>
      <ModelManager specs={specs} refresh={refresh} />
      <Row title="Abrir o ecrã Modelos" subtitle="A mesma lista, em ecrã próprio" onPress={() => go('assistant', 'models')} />
      <SectionTitle>Voz</SectionTitle>
      <Chips>
        <Chip label="Respostas em voz" active={voice} onPress={() => { setVoice(true); save('fdaie:voice', true); }} />
        <Chip label="Só texto" active={!voice} onPress={() => { setVoice(false); save('fdaie:voice', false); }} />
      </Chips>
      <SectionTitle>Memória</SectionTitle>
      <Row title="O que o FDAIE aprendeu" subtitle="Factos, preferências, rotinas e uso: ver, corrigir, apagar, pausar, exportar" onPress={() => go('assistant', 'aprendeu')} />
      <Row title="Apagar a memória do FDAIE" subtitle="Esquece o que lhe pediu para lembrar" onPress={() => Alert.alert('Apagar a memória?', 'O FDAIE esquece tudo o que lhe pediu para lembrar.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: () => { save('fdaie:memory', []); } }])} />
      <Row title="Apagar a conversa" subtitle="Limpa o histórico guardado no telefone" onPress={() => { save('fdaie:history', []); }} />
    </>
  );
}

export function SettingsScreen({ params }: { params?: { section?: string } }) {
  const { go } = useNav();
  const section = SECTIONS.find((x) => x.id === params?.section);
  if (!section) {
    return (
      <Screen title="Definições">
        {SECTIONS.map((x) => <Row key={x.id} title={x.title} subtitle={x.desc} onPress={() => go(null, 'settings', { section: x.id })} />)}
      </Screen>
    );
  }
  return (
    <Screen title={section.title}>
      {section.id === 'aparencia' && <AppearanceSettings />}
      {section.id === 'fundo' && <WallpaperSettings />}
      {section.id === 'inicio' && <><LauncherSettings /><IconSettings /><HomeSettings /><ModuleIconSettings /></>}
      {section.id === 'bloqueio' && <LockSettings />}
      {section.id === 'notificacoes' && <><NotificationSettings /><PanelHandleSettings /></>}
      {section.id === 'desempenho' && <PerformanceSettings />}
      {section.id === 'privacidade' && <PrivacySettings />}
      {section.id === 'anuncios' && <AdBlockPanel />}
      {section.id === 'copia' && <BackupSettings />}
      {section.id === 'assistente' && <AssistantSettings />}
      {section.id === 'sobre' && <AboutSettings />}
    </Screen>
  );
}

/** Barra fina de progresso do leitor flutuante: só ela volta a desenhar a cada segundo. */
function MiniProgress({ color }: { color: string }) {
  const { position, duration } = usePlayerProgress();
  if (!(duration > 0)) return null;
  const f = Math.min(1, Math.max(0, position / duration));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 28, right: 28, bottom: 0, height: 2, borderRadius: 1, overflow: 'hidden' }}>
      <View style={{ width: `${f * 100}%`, height: 2, backgroundColor: color }} />
    </View>
  );
}

/**
 * Leitor flutuante: abre o leitor completo ao tocar; fecha com o botão de fechar ou arrastando
 * para baixo ou para o lado (pára e liberta o áudio). Desaparece quando a reprodução termina sem fila
 * e enquanto o leitor completo está aberto.
 */
export function MiniPlayer() {
  const p = usePlayerState();
  const { theme } = useTheme();
  const { go, route } = useNav();
  const insets = useSafeAreaInsets();
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const clearRef = useRef(p.clear);
  clearRef.current = p.clear;
  const trackId = p.track?.id;
  useEffect(() => { pan.setValue({ x: 0, y: 0 }); }, [trackId, pan]);
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 || g.dy > 12,
    onPanResponderMove: (_, g) => pan.setValue({ x: g.dx, y: g.dy > 0 ? g.dy : g.dy * 0.2 }),
    onPanResponderRelease: (_, g) => {
      const side = Math.abs(g.dx) > 110 || Math.abs(g.vx) > 0.8;
      const down = g.dy > 60 || g.vy > 0.6;
      if (side || down) {
        tap('select');
        const to = side ? { x: (g.dx + g.vx >= 0 ? 1 : -1) * 600, y: 0 } : { x: 0, y: 220 };
        Animated.timing(pan, { toValue: to, duration: mpReduced() ? 0 : mpDur.exit, easing: mpEase, useNativeDriver: true }).start(() => clearRef.current());
      } else {
        Animated.spring(pan, { toValue: { x: 0, y: 0 }, ...mpSpring.flick, useNativeDriver: true }).start();
      }
    },
    onPanResponderTerminate: () => { Animated.spring(pan, { toValue: { x: 0, y: 0 }, ...mpSpring.ui, useNativeDriver: true }).start(); },
  }), [pan]);
  const fullOpen = route.moduleId === 'audio' && route.screen === 'player';
  if (!p.track || fullOpen) return null;
  const onHome = route.moduleId === null && route.screen === 'home';
  const opacity = Animated.add(pan.x.interpolate({ inputRange: [-320, 0, 320], outputRange: [-1, 0, -1], extrapolate: 'clamp' }), pan.y.interpolate({ inputRange: [0, 160], outputRange: [1, 0], extrapolate: 'clamp' }));
  return (
    <Animated.View {...responder.panHandlers} accessibilityActions={[{ name: 'dismiss', label: 'Fechar o leitor' }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'dismiss') p.clear(); }}
      style={{ position: 'absolute', left: 12, right: 12, bottom: (onHome ? DOCK_SPACE : 16) + insets.bottom, maxWidth: 560, alignSelf: 'center', opacity, transform: [{ translateX: pan.x }, { translateY: pan.y }] }}>
      <Glass invert strong style={{ borderRadius: 999 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingLeft: 6, paddingRight: 8 }}>
          <Pressable onPress={() => { tap(); go('audio', 'player'); }} accessibilityRole="button" accessibilityLabel={`Abrir o leitor: ${p.track.title}`} accessibilityHint="Arraste para baixo ou para o lado para fechar"
            style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingLeft: 12, borderRadius: 999, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.playing ? theme.accent : theme.muted }} />
            <View style={{ flex: 1 }}>
              <T size={14} weight="600" numberOfLines={1} style={{ color: theme.onInvert }}>{p.track.title}</T>
              <T size={12} numberOfLines={1} style={{ color: theme.onInvert, opacity: 0.6 }}>{p.buffering ? 'A carregar' : p.error ?? p.track.subtitle}</T>
            </View>
          </Pressable>
          <Pressable onPress={() => { tap(); p.toggle(); }} accessibilityRole="button" accessibilityLabel={p.playing ? 'Pausa' : 'Continuar'} style={({ pressed }) => ({ minWidth: 72, height: 40, borderRadius: 20, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <T size={14} weight="700" style={{ color: '#FFFFFF' }}>{p.playing ? 'Pausa' : 'Tocar'}</T>
          </Pressable>
          <MpIconButton label="Fechar o leitor" onPress={p.clear} size={40}>
            <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', width: 14, height: 1.5, borderRadius: 1, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }] }} />
              <View style={{ position: 'absolute', width: 14, height: 1.5, borderRadius: 1, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }] }} />
            </View>
          </MpIconButton>
        </View>
        <MiniProgress color={theme.accent} />
      </Glass>
    </Animated.View>
  );
}

export function NotFound() {
  return <Screen title="NOTHING"><T>Este ecrã não existe.</T></Screen>;
}

export function resolveScreen(moduleId: string | null, screen: string) {
  if (moduleId === null) return screen === 'search' ? SearchScreen : screen === 'settings' ? SettingsScreen : screen === 'apps' ? AppsScreen : screen === 'central' ? CentralScreen : HomeScreen;
  return getModule(moduleId)?.screens[screen] ?? NotFound;
}
