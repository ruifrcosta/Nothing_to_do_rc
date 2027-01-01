import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Modal, PanResponder, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CentralScreen, beginCentralPull, centralDrag, useCentralPrefs, setCentralPrefs } from '@nothing/services/central';
import { migrateToSystemShade, openNotificationShade, openQuickSettings, pullOpensSystem, shadeFor, systemShadeSupported } from './shade';
import { usePhoneAccentSync } from './systemTheme';
import { CentroProprioSettings } from './centroProprio';
import { shade } from '@nothing/native/centro';
import { SafeModeNote, startSafeModeWatch } from './safeMode';
import { markSubScreen } from '@nothing/core/perf';
import { canPinShortcuts } from '@nothing/core/appShortcuts';
import { pinToPhone } from './recents';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getModule, getModules } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { ThemeOverride, useTheme } from '@nothing/core/theme';
import { usePlayer } from '@nothing/core/player';
import { globalSearch, searchActions, type GroupedResults } from '@nothing/core/search';
import { LearnSearchEmpty } from './learnUi';
import { Ponto } from '@nothing/native';
import { clearErrorLog, getErrorLog, type ErrorEntry } from '@nothing/core/errors';
import { DiagSettings } from './diagUi';
import { ConfigSection, MotionSection } from './home/personalise';
import { DataSyncSettings } from './syncSettings';
import { MeusDispositivos } from './circle/dispositivos';
import { AdBlockPanel } from './adblock';
import { limitations, useCapabilities } from '@nothing/core/capabilities';
import { WidgetGrid, WidgetPicker, addPage, redoPages, removePage, undoPages, useHistoryState, useTick, usePages } from './home/widgets';
import { isNewLayout, positionsOf } from './home/ecra/disposicoes';
import { ClockBlock, DockRail, FloatingBar, HiddenDock, NewLayoutHome } from './home/ecra/disposicoesUi';
import { useFundoSegueTema, useToqueNoFundo } from './home/fundosUi';
import { Etiqueta, Marca, Numeral } from '@nothing/ui/assinatura';
import { Enquadrar, TresBarras, usaMarca } from '@nothing/ui/marca';
import { AbrirPersonalizar, AmbientesSettings, IrPersonalizar, LinhaPersonalizar } from './personalizar/definicoes';
import { WidgetFeeders } from './home/ecra/dados';
import { DrawerOverlay, DrawerPanel, homeStyleFor, useDrawerEntries, useDrawerMotion } from './home/drawer';
import { OrganizarGaveta } from './home/gaveta/definicoes';
import { deleteFolder, moduleKey, removeDuplicate, useDrawer, type SortMode } from '@nothing/core/launcher';
import { useBackIntercept } from '@nothing/core/nav';
import { SPRING as homeSpring, isReduced as homeReduced } from '@nothing/ui/motion';
import { placementFor, useWall, wallTheme } from '@nothing/core/wallpaper';
import { CANAL } from '@nothing/core/solo';
import { checkUpdate, currentVersion, lockEnabled, refreshLockScreen, setLockEnabled, UNVERIFIED_UPDATE, useInstaller, useUpdate } from './system';
import { clearUsage, learningEnabled, scoreNow, setLearning } from '@nothing/core/usage';
import { isPreview } from '@nothing/core/preview';
import { Button, Card, Chip, Chips, Dot, Field, Loading, Row, Screen, SectionTitle, Stagger, T, Glass, Sheet, setBlur, setHaptics, tap, alerta, aviso, Segmented, SwitchRow, LanguageSection } from '@nothing/ui/componentes';
import { AppIcon, AppMenu, DOCK_SPACE, Dock, ModuleIcon, useGridColumns, type MenuTarget } from './launcherUi';
import { currentHome, device, fold, isHuaweiChina, getMono, launcherAvailable, openHomeSettings, openInstalled, setMono, setPrefs, storeName, toggleHidden, useInstalledApps, useIsDefaultLauncher, usePrefs, type HomeStyle } from '@nothing/core/launcher';
import { load, save } from '@nothing/core/storage';
import { useFadeIn } from '@nothing/ui/motion';
import { Animated } from 'react-native';
import { ModelManager } from './apps/assistant/ModelsScreen';
import { useDeviceSpecs } from '@nothing/core/device';
import { SecuritySettings } from '@nothing/services/lock';
import { capitalise } from '@nothing/services/dados/format';
import { ModuleIconSettings, PanelHandleSettings } from '@nothing/app-store/moduleIcons';
import { MiniPlayer as SharedMiniPlayer } from '@nothing/services/media/miniPlayer';
import { KeyboardSettings } from './apps/ponto/keyboardSettings';
import { SetupBanner, SetupStatusSection, openSetup } from '@nothing/services/setup';
import { AgentBlock } from './home/barra';
import { SETTINGS_GROUPS, SETTINGS_SECTIONS, settingsGroupLabel } from './settingsSections';
import { filterSections, groupSections } from './agentico/organizar';
import { clearActionFb, setAgentPrefs, useAgentPrefs } from './agentico/store';
import { tLauncher } from './i18n';
import { formatDate, formatDateTime } from '@nothing/core/i18n';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? tLauncher('inicio.bom_dia') : h < 19 ? tLauncher('inicio.boa_tarde') : tLauncher('inicio.boa_noite');
}

function Clock({ big }: { big?: boolean }) {
  const { theme } = useTheme();
  const size = big ? 112 : 76;
  // Relógio partilhado: um só temporizador alinhado ao minuto, parado com a app em segundo plano.
  const now = useTick(60000);
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  // Relógio da identidade: números leves e o Cursor do FDAIE entre horas e minutos (ou os dois pontos do tema).
  return <Numeral hh={hh} mm={mm} size={size} blink />;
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
    <View style={{ flexDirection: cardCols === 2 ? 'row' : 'column', flexWrap: 'wrap', gap: 16 }}>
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
  useFundoSegueTema();
  // Fundo animado desenhado pelo NOTHING: os toques sobem até aqui sem tirar o gesto aos ícones.
  const toqueFundo = useToqueNoFundo();
  return (
    <View style={{ flex: 1 }} {...toqueFundo}>
      {/* O fundo desenhado pelo NOTHING (modo local) fica na moldura (App.tsx), fora desta camada: assim não
          cresce nem esbate com a animação do início e nunca aparece por cima de outro fundo. */}
      <ThemeOverride patch={patch}><HomeInner /></ThemeOverride>
    </View>
  );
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
  const [gallery, setGallery] = useState<null | 'predefinicoes' | 'disposicao' | 'posicoes'>(null);
  const [page, setPage] = useState(0);
  // Edição do ecrã inicial ao estilo One UI (toque sem largar num espaço vazio) e widget seleccionado.
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clearSel, setClearSel] = useState(0);
  const pages = usePages();
  const wall = useWall();
  const motion = useDrawerMotion();
  const date = formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
  // "Terça-feira, 29 de dezembro": maiúscula só no início, como se escreve em português.
  const dateLabel = capitalise(date);
  // O cabeçalho usa Stagger (valor animado próprio): um valor partilhado parava a meio quando a disposição
  // guardada chegava depois do primeiro desenho, e o relógio e a data ficavam quase transparentes.
  const style = prefs.style;
  const pos = positionsOf(prefs);
  const hist = useHistoryState();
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
  // - para baixo, em qualquer ponto, abre o painel de notificações do telefone, e com dois dedos as definições
  //   rápidas, como nos ecrãs iniciais da Samsung e do Pixel. Numa página com scroll, só com a página no topo.
  //   Quem escolheu a Central do NOTHING em Definições (ou num telefone que recusa abrir o painel) vê a Central
  //   a seguir o dedo. Nenhum dos gestos corre durante a edição ou a mexer num widget.
  useEffect(() => { migrateToSystemShade().catch(() => {}); return startSafeModeWatch(); }, []);
  usePhoneAccentSync();
  const metrics = useRef<Record<number, { h: number; ch: number; y: number }>>({});
  const endAtBegin = useRef(false);
  const topAtBegin = useRef(false);
  const gesture = useRef<'gaveta' | 'central' | 'sistema' | 'sistema-rapidas' | null>(null);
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
  const down = (g: { dx: number; dy: number }) => g.dy > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.6;
  const swipe = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => live.current.canOpen() && ((up(g) && live.current.atEnd()) || (down(g) && live.current.atTop())),
    onMoveShouldSetPanResponder: (_, g) => live.current.canOpen() && (up(g) || down(g)),
    onPanResponderGrant: (_, g) => {
      if (g.dy > 0) {
        const what = shadeFor(g.numberActiveTouches);
        if (pullOpensSystem() && (what === 'definicoes' ? openQuickSettings() : openNotificationShade())) {
          gesture.current = what === 'definicoes' ? 'sistema-rapidas' : 'sistema';
          return;
        }
        const tab = what === 'definicoes' ? 'controlo' : 'notificacoes';
        gesture.current = 'central';
        beginCentralPull(live.current.openCentral, tab);
        pullScale.current = live.current.height / Math.max(200, live.current.height - g.y0);
        tap('light');
        centralDrag.move(g.dy * pullScale.current);
      } else {
        gesture.current = 'gaveta';
        live.current.motion.drag.begin();
      }
    },
    onPanResponderMove: (_, g) => {
      if (gesture.current === 'gaveta') live.current.motion.drag.move(-g.dy);
      else if (gesture.current === 'central') centralDrag.move(g.dy * pullScale.current);
      // O segundo dedo chegou depois do primeiro: passa das notificações às definições rápidas.
      else if (gesture.current === 'sistema' && g.numberActiveTouches >= 2) { gesture.current = 'sistema-rapidas'; openQuickSettings(); }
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
        if (!(pullOpensSystem() && openNotificationShade()) && beginCentralPull(live.current.openCentral, 'notificacoes') === 'painel') centralDrag.end(live.current.height * 0.5, 1);
      }
      endAtBegin.current = false;
      topAtBegin.current = false;
    },
    scrollEventThrottle: 64,
  });

  // Hierarquia do início: marca e atalhos, relógio em pontos com a data, depois a barra FDAIE e as acções.
  const iconBtn = (label: string, onPress: () => void, child: React.ReactNode, role: 'button' | 'search' = 'button') => (
    <Pressable onPress={onPress} accessibilityRole={role} accessibilityLabel={label} hitSlop={6} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>{child}</Pressable>
  );
  const searchGlyph = <View style={{ width: 15, height: 15, borderRadius: 8, borderWidth: 1.6, borderColor: theme.ink }} />;
  const moreGlyph = <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>;
  const header = (
    <Stagger index={0} style={{ paddingTop: 8, gap: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable onPress={() => go('assistant')} onLongPress={() => { tap('select'); showRecents(); }} delayLongPress={400} accessibilityRole="button" accessibilityLabel={tLauncher('inicio.falar_fdaie')} accessibilityHint={tLauncher('inicio.toque_sem_largar_ver')} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <Marca size={14} />
          <Etiqueta size={12} color={theme.ink} style={{ letterSpacing: 3 }}>FDAIE</Etiqueta>
          {usaMarca(theme) && <TresBarras altura={10} />}
        </Pressable>
        <View style={{ flexDirection: 'row' }}>
          {iconBtn(tLauncher('inicio.pesquisar_tudo'), () => go(null, 'search'), searchGlyph, 'search')}
          {iconBtn(tLauncher('inicio.definicoes'), () => go(null, 'settings'), moreGlyph)}
        </View>
      </View>
      {pos.clock === 'lado' ? (
        <View style={{ paddingTop: 8 }}><ClockBlock pos="lado" onLongPress={() => setPicker(true)} /></View>
      ) : pos.clock !== 'escondido' && (
        <View style={{ alignItems: pos.clock === 'centro' ? 'center' : 'flex-start', paddingVertical: pos.clock === 'centro' ? 16 : 0 }}>
          <Pressable onLongPress={() => setPicker(true)} delayLongPress={400} accessibilityRole="button" accessibilityLabel={tLauncher('inicio.relogio_toque_sem_largar')} style={{ paddingTop: style === 'minimal' ? 24 : 8 }}>
            <Enquadrar tamanho={12} folga={8}>{style === 'minimal' || pos.clock === 'centro' ? <Clock big /> : <Clock />}</Enquadrar>
          </Pressable>
          <Etiqueta size={12} upper={false} style={{ marginTop: 4 }}>{`${greeting()}, ${date}`}</Etiqueta>
        </View>
      )}
    </Stagger>
  );

  const search = (
    <Pressable onPress={() => go(null, 'search')} accessibilityRole="search" accessibilityLabel={tLauncher('inicio.pesquisar_tudo')}>
      <View pointerEvents="none"><Field placeholder={launcherAvailable() ? tLauncher('inicio.pesquisar_apps_musica_livros') : tLauncher('inicio.pesquisar_musica_series_livros')} editable={false} /></View>
    </Pressable>
  );

  const editScale = { transform: [{ scale: editAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }) }] };
  let content: React.ReactNode;

  if (style === 'widgets') {
    const pw = Math.min(width, 1100);
    const where = placementFor(wall);
    const headBottom = where === 'baixo' || pos.clock === 'fundo';
    const barBottom = where === 'baixo' || pos.bar === 'fundo';
    const barTop = !barBottom && pos.bar === 'topo';
    const clockExtra = pos.clock === 'centro' || pos.clock === 'lado'
      ? <View style={{ maxWidth: 720, width: '100%', alignSelf: 'center', paddingVertical: pos.clock === 'centro' ? 18 : 4 }}><ClockBlock pos={pos.clock} onLongPress={() => setGallery('disposicao')} /></View>
      : null;
    const head = (
      <Stagger index={0} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {/* Sobre a imagem de fundo, a data e os dois botões ficam numa pílula do mesmo material dos widgets: os
            pontos e o círculo não têm sombra e perdiam-se em imagens claras ou com muito detalhe. */}
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, theme.sobreImagem && { backgroundColor: theme.card, borderRadius: theme.r.pill, paddingHorizontal: 12, minHeight: 36 }]}>
          <Marca size={12} />
          <Etiqueta size={12} upper={false} color={theme.sobreImagem ? theme.ink : undefined}>{pos.clock === 'escondido' || pos.clock === 'lado' ? 'FDAIE' : dateLabel}</Etiqueta>
          {usaMarca(theme) && <TresBarras altura={9} />}
        </View>
        <View style={[{ flexDirection: 'row' }, theme.sobreImagem && { backgroundColor: theme.card, borderRadius: theme.r.pill }]}>
          <Pressable onPress={() => go(null, 'search')} accessibilityRole="search" accessibilityLabel={tLauncher('inicio.pesquisar')} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 15, height: 15, borderRadius: 8, borderWidth: 2, borderColor: theme.ink }} />
          </Pressable>
          <Pressable onPress={() => go(null, 'settings')} accessibilityRole="button" accessibilityLabel={tLauncher('inicio.definicoes')} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>
          </Pressable>
        </View>
      </Stagger>
    );
    content = (
      <View style={{ flex: 1 }}>
        <Animated.View style={[{ flex: 1 }, editScale]}>
          <ScrollView horizontal pagingEnabled scrollEnabled={!busy && pages.length > 1} showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pw))}>
            {pages.map((_, i) => (
              <ScrollView key={i} style={{ width: pw }} scrollEnabled={!busy} {...track(i)} showsVerticalScrollIndicator={false}
                contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + (edit ? 40 : 8), paddingHorizontal: 20, paddingBottom: DOCK_SPACE + insets.bottom + (edit ? 120 : 24) }}>
                <Pressable onLongPress={enterEdit} onPress={() => { if (busy) setClearSel((n) => n + 1); }} delayLongPress={450} accessible={false}
                  style={{ flexGrow: 1, gap: 16, justifyContent: (headBottom || barBottom) && !edit ? 'flex-end' : 'flex-start' }}>
                  {i === 0 && !headBottom && !edit && head}
                  {i === 0 && !headBottom && !edit && clockExtra}
                  {i === 0 && barTop && !edit && <View style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}><AgentBlock /></View>}
                  {i === 0 && !edit && <SetupBanner />}
                  {i === 0 && !edit && <UpdateBanner />}
                  {Math.abs(i - page) <= 1
                    ? <WidgetGrid page={i} editing={edit} scale={edit ? 0.9 : 1} clearSignal={clearSel} onBusyChange={setBusy} onAddWidget={() => setWidgetPicker(true)} />
                    : <View style={{ height: 240 }} />}
                  {i === 0 && barBottom && !edit && <View style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}><AgentBlock /></View>}
                  {i === 0 && headBottom && !edit && clockExtra}
                  {i === 0 && headBottom && !edit && head}
                </Pressable>
              </ScrollView>
            ))}
          </ScrollView>
        </Animated.View>
        {pages.length > 1 && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: (edit ? 150 : DOCK_SPACE - 4) + insets.bottom, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={tLauncher('inicio.pagina', { v: page + 1, pagesLength: pages.length })}>
            {pages.map((_, i) => <View key={i} style={{ width: i === page ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? theme.accent : theme.line }} />)}
          </View>
        )}
      </View>
    );
  } else if (isNewLayout(style)) {
    content = (
      <Animated.View style={[{ flex: 1 }, editScale]}>
        <NewLayoutHome style={style} header={header} items={[...modItems, ...appItems]} suggested={suggested} onMenu={setMenu} onEdit={enterEdit} edit={edit}
          openDrawer={motion.open} onAddWidget={() => setWidgetPicker(true)} />
      </Animated.View>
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
              {pos.bar === 'topo' ? <AgentBlock fallback={search} compact /> : pos.bar === 'fundo' ? null : search}
              <SetupBanner />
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
        <View pointerEvents="none" style={{ position: 'absolute', bottom: DOCK_SPACE + insets.bottom - 6, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={tLauncher('inicio.pagina_2', { v: page + 1, v2: grid.length + 1 })}>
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
              <T size={13}>{tLauncher('inicio.pre_visualizacao_web_esta')}</T>
            </Card>
          )}
          {pos.bar === 'topo' && <AgentBlock fallback={style !== 'minimal' ? search : null} compact={style === 'minimal'} />}
          <SetupBanner />
          <UpdateBanner />
          {style === 'inteligente' && (
            <>
              {/* Sem sugestões, a primeira secção mostra as mais usadas e a segunda só as restantes (antes repetia as mesmas apps com o mesmo título). */}
              <SectionTitle>{suggested.length ? tLauncher('inicio.agora') : tLauncher('inicio.mais_usadas')}</SectionTitle>
              <IconGrid items={suggested.length ? suggested.slice(0, cols * 2) : byScore(modItems).slice(0, cols * 2)} onMenu={setMenu} />
              <SectionTitle>{suggested.length ? tLauncher('inicio.apps_nothing') : tLauncher('inicio.outras_apps')}</SectionTitle>
              <IconGrid items={suggested.length ? byScore(modItems) : byScore(modItems).slice(cols * 2)} onMenu={setMenu} />
              <SectionTitle>{tLauncher('inicio.si')}</SectionTitle>
              <Cards />
            </>
          )}
          {style === 'grelha' && (
            <>
              <IconGrid items={modItems} onMenu={setMenu} />
              <SectionTitle>{tLauncher('inicio.si')}</SectionTitle>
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
              <Pressable onPress={motion.open} accessibilityRole="button" style={{ paddingVertical: 8, minHeight: 44 }}><T muted>{tLauncher('inicio.todas_apps')}</T></Pressable>
            </View>
          )}
          {pos.bar === 'fundo' && <AgentBlock compact />}
          <View style={{ height: DOCK_SPACE + (edit ? 120 : 0) + (pos.bar === 'flutuante' ? 64 : 0) }} />
        </Screen>
      </Pressable>
    );
  }

  return (
    <View style={{ flex: 1 }} {...swipe.panHandlers}>
      <Animated.View style={[{ flex: 1 }, homeAnim]}>
        {content}
        {!edit && pos.dock === 'fundo' && <Dock onOpenDrawer={motion.open} />}
        {!edit && pos.dock === 'lado' && <DockRail onOpenDrawer={motion.open} />}
        {!edit && pos.dock === 'escondida' && <HiddenDock onOpenDrawer={motion.open} />}
        {!edit && pos.bar === 'flutuante' && !motion.isOpen && <FloatingBar dock={pos.dock} />}
        {edit && (
          <EditBar
            widgets={style === 'widgets'}
            pageCount={pages.length}
            onNewPage={() => { addPage(); tap('success'); }}
            onRemovePage={() => Alert.alert(tLauncher('inicio.apagar_esta_pagina_2'), tLauncher('inicio.widgets_desta_pagina_saem'), [
              { text: tLauncher('inicio.cancelar'), style: 'cancel' },
              { text: tLauncher('inicio.apagar'), style: 'destructive', onPress: () => { removePage(page); setPage(Math.max(0, page - 1)); } },
            ])}
            onStyle={() => setGallery('disposicao')}
            onGallery={() => setGallery('predefinicoes')}
            onGrid={() => setGallery('posicoes')}
            canUndo={hist.canUndo} canRedo={hist.canRedo}
            onUndo={() => { tap('light'); undoPages(); }} onRedo={() => { tap('light'); redoPages(); }}
            onWidgets={() => { if (style !== 'widgets' && !isNewLayout(style)) setPrefs({ style: 'widgets' }); setWidgetPicker(true); }}
            onWall={() => { setEdit(false); go('ponto', 'index', { sep: 'fundo' }); }}
            onThemes={() => { setEdit(false); go('ponto'); }}
            onSettings={() => { setEdit(false); go(null, 'settings', { section: 'inicio' }); }}
            onDone={() => setEdit(false)}
          />
        )}
      </Animated.View>
      <AppMenu target={menu} onClose={() => setMenu(null)} />
      <WidgetPicker open={widgetPicker} onClose={() => setWidgetPicker(false)} page={style === 'widgets' ? page : 0} />
      {/* O estilo, a disposição, a grelha e as predefinições vivem no Personalizar (docs/PERSONALIZAR.md). */}
      <AbrirPersonalizar pedido={gallery ?? (picker ? 'disposicao' : null)} onAberto={() => { setGallery(null); setPicker(false); setEdit(false); }} />
      <WidgetFeeders />
      <DrawerOverlay motion={motion} />
    </View>
  );
}

function EditPill({ label, onPress, accent, disabled }: { label: string; onPress: () => void; accent?: boolean; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { if (disabled) return; tap('light'); onPress(); }} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => ({ paddingHorizontal: 16, height: 44, borderRadius: 22, justifyContent: 'center', backgroundColor: accent ? theme.accent : theme.card, borderWidth: accent ? 0 : 1, borderColor: theme.line, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <T size={13} weight="600" style={{ color: accent ? theme.accentInk : theme.ink }}>{label}</T>
    </Pressable>
  );
}

/** Barra de edição do ecrã inicial: páginas e widgets no sítio; o resto do aspecto abre o Personalizar. */
function EditBar({ widgets, pageCount, onNewPage, onRemovePage, onStyle, onGallery, onGrid, canUndo, canRedo, onUndo, onRedo, onWidgets, onWall, onThemes, onSettings, onDone }: {
  widgets: boolean; pageCount: number; onNewPage: () => void; onRemovePage: () => void; onStyle: () => void; onGallery: () => void; onGrid: () => void;
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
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
  // Uma só entrada para o aspecto: Personalizar (estilo, cores, letra, fundo, ícones, widgets e disposição).
  const items = [
    { get label() { return tLauncher('inicio.personalizar'); }, on: onThemes },
    { get label() { return tLauncher('inicio.fundo'); }, on: onWall },
    { get label() { return tLauncher('inicio.widgets'); }, on: onWidgets },
    { get label() { return tLauncher('inicio.definicoes'); }, on: onSettings },
  ];
  return (
    <Animated.View style={[fade, { position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 12, paddingHorizontal: 16, gap: 12, alignItems: 'center' }]}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        <EditPill label={tLauncher('inicio.desfazer')} onPress={onUndo} disabled={!canUndo} />
        <EditPill label={tLauncher('inicio.refazer')} onPress={onRedo} disabled={!canRedo} />
        {widgets && <EditPill label={tLauncher('inicio.nova_pagina')} onPress={onNewPage} />}
        {widgets && pageCount > 1 && <EditPill label={tLauncher('inicio.apagar_esta_pagina')} onPress={onRemovePage} />}
        <EditPill label={tLauncher('inicio.concluido')} accent onPress={onDone} />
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
    <View style={{ flex: 1, backgroundColor: theme.solid }}>
      <DrawerPanel standalone active onClose={back} />
    </View>
  );
}

export function SearchScreen() {
  const { go, route } = useNav();
  const { theme } = useTheme();
  const [q, setQ] = useState(typeof route.params.q === 'string' ? (route.params.q as string) : '');
  const [res, setRes] = useState<GroupedResults | null>(null);
  const [busy, setBusy] = useState(false);
  const runId = useRef(0);

  useEffect(() => {
    // Espera 600 ms depois da última letra: protege as fontes com limites por segundo.
    // Um pedido em curso deixa de contar quando o texto muda: antes, apagar letras a meio deixava o indicador
    // "A procurar" no ecrã para sempre.
    const id = ++runId.current;
    if (q.trim().length < 2) { setRes(null); setBusy(false); return; }
    const t = setTimeout(async () => {
      setBusy(true);
      // Os grupos aparecem à medida que cada fonte responde; uma fonte lenta já não atrasa as outras.
      const r = await globalSearch(q, (partial) => { if (id === runId.current) setRes(partial); }).catch(() => [] as GroupedResults);
      if (id === runId.current) { setRes(r); setBusy(false); }
    }, 600);
    return () => clearTimeout(t);
  }, [q]);

  const { apps } = useInstalledApps();
  const { cell, icon } = useGridColumns();
  const fq = fold(q.trim());
  const appHits = fq.length >= 1 ? apps.filter((a) => fold(a.label).includes(fq)).slice(0, 8) : [];
  // Acções do agente para o texto escrito: sem rede, logo à primeira letra que chega.
  const actions = useMemo(() => searchActions(q, 3), [q]);
  return (
    <Screen title={tLauncher('inicio.pesquisar')}>
      <Field autoFocus placeholder={tLauncher('inicio.procure_ou_peca_accao')} value={q} onChangeText={setQ} returnKeyType="search" accessibilityLabel={tLauncher('inicio.pesquisa_global')} />
      {actions.length > 0 && (
        <View>
          <SectionTitle>{tLauncher('inicio.fazer')}</SectionTitle>
          {actions.map((a) => <Row key={a.id} title={a.title} subtitle={a.subtitle} onPress={a.run} left={<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: a.risk === 'external' ? 'transparent' : theme.accent, borderWidth: a.risk === 'external' ? 1.5 : 0, borderColor: theme.accent }} />} />)}
        </View>
      )}
      {appHits.length > 0 && (
        <View>
          <SectionTitle>{tLauncher('inicio.apps')}</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {appHits.map((a) => <AppIcon key={a.package + a.activity} label={a.label} image={a.icon} size={icon} width={cell} onPress={() => openInstalled(a)} />)}
          </View>
        </View>
      )}
      {!q.trim() && <LearnSearchEmpty />}
      {busy && (res?.length ? <T size={13} muted>{tLauncher('inicio.procurar_noutras_fontes')}</T> : <Loading label={tLauncher('inicio.procurar_todos_modulos')} />)}
      {res?.length === 0 && !busy && <T muted>{tLauncher('inicio.sem_resultados')}</T>}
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
  'sem-resumo': UNVERIFIED_UPDATE,
};
function updateErrorText(e: string | null) {
  if (!e) return tLauncher('inicio.actualizacao_falhou_tente_novo');
  if (UPDATE_ERRORS[e]) return UPDATE_ERRORS[e];
  if (/^http /.test(e)) return tLauncher('inicio.servidor_versoes_respondeu_tente', { e: e.slice(5) });
  if (/timeout|timed out|Unable to resolve|failed to connect/i.test(e)) return tLauncher('inicio.sem_ligacao_estavel_durante');
  if (/conflict|signature|assinatura|INSTALL_FAILED_UPDATE_INCOMPATIBLE/i.test(e)) return tLauncher('inicio.android_recusou_versao_instalada');
  if (/storage|space|espaço/i.test(e)) return tLauncher('inicio.falta_espaco_telefone_versao');
  return tLauncher('inicio.actualizacao_falhou_tente_novo_2', { e });
}

function UpdateBanner() {
  const { theme } = useTheme();
  const u = useUpdate();
  const { progress, install } = useInstaller(!!u);
  const [note, setNote] = useState<string | null>(null);
  if (!u) return null;
  const st = progress.state;
  const start = () => {
    setNote(null);
    const r = install(u);
    if (r === 'permission') setNote(tLauncher('inicio.autorize_nothing_instalar_actualizacoes'));
    if (r === 'unverified') setNote(UNVERIFIED_UPDATE);
  };
  const text = st === 'downloading' ? tLauncher('inicio.descarregar', { Math: Math.max(0, progress.progress) })
    : st === 'installing' ? tLauncher('inicio.entregar_ao_instalador_android')
    : st === 'confirm' ? tLauncher('inicio.falta_confirmar_instalacao_ecra')
    : st === 'done' ? tLauncher('inicio.instalada_nothing_reinicia_versao')
    : u.sha256 ? tLauncher('inicio.ha_versao_nova_nothing')
    : UNVERIFIED_UPDATE;
  return (
    <Card>
      <Dot size={20}>{tLauncher('inicio.versao', { version: u.version })}</Dot>
      <T size={14} muted style={{ marginTop: 8 }}>{text}</T>
      {st === 'error' && <T size={13} style={{ marginTop: 8, color: theme.danger }}>{updateErrorText(progress.error)}</T>}
      {note && <T size={13} muted style={{ marginTop: 8 }}>{note}</T>}
      {st === 'confirm' && !!Ponto?.confirmUpdate && <View style={{ marginTop: 12 }}><Button kind="accent" label={tLauncher('inicio.confirmar_instalacao')} onPress={() => { if (!Ponto?.confirmUpdate?.()) setNote(tLauncher('inicio.android_nao_abriu_confirmacao')); }} /></View>}
      {(st === 'idle' || st === 'error' || st === 'confirm') && !!u.sha256 && <View style={{ marginTop: 12 }}><Button kind={st === 'confirm' ? 'ghost' : 'accent'} label={st === 'confirm' ? tLauncher('inicio.descarregar_novo') : tLauncher('inicio.actualizar')} onPress={start} /></View>}
      {st === 'installing' && <View style={{ marginTop: 12 }}><Button kind="ghost" label={tLauncher('inicio.tentar_novo')} onPress={start} /></View>}
    </Card>
  );
}

function LockSettings() {
  const [lock, setLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { lockEnabled().then(setLock); }, []);
  if (!Ponto) return <T muted>{tLauncher('inicio.disponivel_app_instalada_android')}</T>;
  return (
    <>
      <SectionTitle>{tLauncher('inicio.fundo_bloqueio')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.nothing_desenha_fundo_bloqueio')}</T>
      <Chips>
        <Chip label={tLauncher('inicio.dinamico')} active={lock} onPress={async () => { setLock(true); setBusy(true); const ok = await setLockEnabled(true).then(() => true).catch(() => false); setBusy(false); setMsg(ok ? tLauncher('inicio.fundo_bloqueio_aplicado') : tLauncher('inicio.android_nao_deixou_mudar')); }} />
        <Chip label={tLauncher('inicio.desligado')} active={!lock} onPress={() => { setLock(false); setLockEnabled(false); setMsg(tLauncher('inicio.fundo_actual_fica_ate')); }} />
      </Chips>
      {lock && <Button kind="ghost" label={busy ? tLauncher('inicio.aplicar') : tLauncher('inicio.actualizar_agora')} onPress={async () => { setBusy(true); const ok = await refreshLockScreen(true); setBusy(false); setMsg(ok ? tLauncher('inicio.fundo_bloqueio_actualizado') : tLauncher('inicio.android_nao_deixou_mudar')); }} />}
      <SectionTitle>{tLauncher('inicio.fundo_animado')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.relogio_pontos_semana_bateria')}</T>
      <Button kind="ghost" label={tLauncher('inicio.escolher_fundo_animado')} onPress={() => Ponto?.openLiveWallpaper()} />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

function UpdateSettings() {
  const [msg, setMsg] = useState<string | null>(null);
  const v = currentVersion();
  return (
    <>
      <SectionTitle>{tLauncher('inicio.versao_actualizacoes')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.nothing_procura_versoes_novas', { v: v ? tLauncher('inicio.versao_instalada_compilacao', { vName: v.name, code: v.code }) : '' })}</T>
      {CANAL === 'play' && <T size={14} muted>{tLauncher('inicio.esta_versao_veio_play')}</T>}
      {!!Ponto && CANAL !== 'play' && <Button kind="ghost" label={tLauncher('inicio.procurar_actualizacao')} onPress={async () => { try { const u = await checkUpdate(true); setMsg(u ? tLauncher('inicio.versao_disponivel_ecra_inicial', { version: u.version }) : tLauncher('inicio.ja_tem_versao_mais')); } catch { setMsg(tLauncher('inicio.sem_ligacao_ao_servidor')); } }} />}
      <UpdateBanner />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

const DRAWER_SORTS: { id: SortMode; label: string }[] = [{ id: 'az', get label() { return tLauncher('inicio.z'); } }, { id: 'uso', get label() { return tLauncher('inicio.mais_usadas'); } }, { id: 'recentes', get label() { return tLauncher('inicio.instaladas_recentemente'); } }];

function HomeSettings() {
  const { theme } = useTheme();
  const prefs = usePrefs();
  const { go } = useNav();
  const { base, hiddenList, folders } = useDrawerEntries();
  const drawer = useDrawer();
  const showLabel = <T size={14} weight="600" style={{ color: theme.accent }}>{tLauncher('inicio.mostrar')}</T>;
  return (
    <>
      <Row title={tLauncher('inicio.disposicao_grelha_posicoes_icones')} subtitle={tLauncher('inicio.personalizar_pre_visualizacao')} onPress={() => go('ponto', 'index', { sep: 'disposicao' })} />
      <T size={13} muted>{tLauncher('inicio.toque_sem_largar_num')}</T>
      <T size={14} muted>{tLauncher('inicio.colunas_apps_gaveta_nas')}</T>
      <Chips>{([0, 4, 5, 6] as const).map((v) => <Chip key={v} label={v ? String(v) : tLauncher('inicio.automatico')} active={prefs.columns === v} onPress={() => setPrefs({ columns: v })} />)}</Chips>

      <SectionTitle>{tLauncher('inicio.gaveta_apps')}</SectionTitle>
      <OrganizarGaveta titulo={false} />
      <T size={14} muted>{tLauncher('inicio.ordem_grelha')}</T>
      <Chips>{DRAWER_SORTS.map((s) => <Chip key={s.id} label={s.label} active={prefs.sort === s.id} onPress={() => setPrefs({ sort: s.id })} />)}</Chips>
      {prefs.sort === 'recentes' && <T size={13} muted>{tLauncher('inicio.android_nao_data_instalacao')}</T>}
      {launcherAvailable() && (
        <Segmented label={tLauncher('inicio.separadores_gaveta')} options={[['sim', tLauncher('inicio.separadores')], ['nao', tLauncher('inicio.sem_separadores')]] as const} value={prefs.drawerTabs ? 'sim' : 'nao'} onChange={(k) => setPrefs({ drawerTabs: k === 'sim' })} />
      )}
      <T size={13} muted>{tLauncher('inicio.deslize_cima_ecra_inicial')}</T>

      <SectionTitle>{tLauncher('inicio.apps_escondidas')}</SectionTitle>
      {hiddenList.length === 0 ? <T size={14} muted>{tLauncher('inicio.nenhuma_app_escondida_esconder')}</T> : (
        <Card>
          {hiddenList.map((e) => (
            <Row key={e.key} title={e.label} subtitle={e.kind === 'dup' ? tLauncher('inicio.atalho_duplicado') : e.kind === 'module' ? tLauncher('inicio.app_nothing') : tLauncher('inicio.app_telefone')} right={showLabel}
              onPress={() => toggleHidden(e.kind === 'app' ? e.app!.package : e.key)} />
          ))}
        </Card>
      )}

      {drawer.dups.length > 0 && (
        <>
          <SectionTitle>{tLauncher('inicio.atalhos_duplicados')}</SectionTitle>
          <Card>
            {drawer.dups.map((d) => {
              const e = base.get(`d:${d.id}`);
              return <Row key={d.id} title={d.label} subtitle={e ? tLauncher('inicio.toque_apagar_atalho_app') : tLauncher('inicio.app_original_ja_nao')} right={<T size={14} weight="600" style={{ color: theme.accent }}>{tLauncher('inicio.apagar')}</T>} onPress={() => removeDuplicate(d.id)} />;
            })}
          </Card>
        </>
      )}

      {folders.length > 0 && (
        <>
          <SectionTitle>{tLauncher('inicio.pastas')}</SectionTitle>
          <Card>
            {folders.map((f) => (
              <Row key={f.key} title={f.label} subtitle={tLauncher('inicio.apps_toque_desfazer_pasta', { length: f.children!.length })} right={<T size={14} weight="600" style={{ color: theme.accent }}>{tLauncher('inicio.desfazer')}</T>} onPress={() => deleteFolder(f.folder!.id)} />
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
    setMsg(r === 'held' ? tLauncher('inicio.nothing_ja_ecra_inicial') : r === 'requested' ? tLauncher('inicio.escolha_nothing_janela_android') : r === 'settings' ? tLauncher('inicio.escolha_nothing_ecra_inicial') : tLauncher('inicio.este_aparelho_nao_abriu'));
  };
  return (
    <>
      <SectionTitle>{tLauncher('inicio.ecra_inicial_telefone')}</SectionTitle>
      <Row title={isDefault ? tLauncher('inicio.nothing_ecra_inicial') : tLauncher('inicio.tornar_nothing_ecra_inicial')} subtitle={isDefault ? tLauncher('inicio.botao_inicio_abre_nothing') : home ? tLauncher('inicio.hoje_botao_inicio_abre', { home }) : tLauncher('inicio.toque_escolher')} onPress={ask} />
      {!isDefault && (
        <>
          <Row title={tLauncher('inicio.abrir_apps_predefinidas')} subtitle={tLauncher('inicio.escolher_ecra_inicial_nas')} onPress={() => { Ponto?.openDefaultAppsSettings(); }} />
          <Row title={tLauncher('inicio.mostrar_escolha_android')} subtitle={tLauncher('inicio.funciona_quando_nenhum_ecra')} onPress={() => { Ponto?.showHomeChooser(); }} />
          {isHuaweiChina(d) && (
            <Card>
              <T weight="600">{tLauncher('inicio.versao_chinesa', { v: d?.model ?? tLauncher('inicio.este_huawei') })}</T>
              <T size={14} muted style={{ marginTop: 8 }}>{tLauncher('inicio.nos_huawei_honor_vendidos')}</T>
              <T size={14} muted style={{ marginTop: 8 }}>{tLauncher('inicio.neste_telefone_nothing_funciona')}</T>
            </Card>
          )}
          {d?.isHuawei && !isHuaweiChina(d) && (
            <Card>
              <T weight="600">{tLauncher('inicio.huawei')}</T>
              <T size={14} muted style={{ marginTop: 8 }}>{tLauncher('inicio.1_definicoes_apps_apps')}</T>
              <T size={14} muted>{tLauncher('inicio.2_definicoes_bateria_arranque')}</T>
              <T size={14} muted>{tLauncher('inicio.3_iniciador_nao_mostrar')}</T>
              <T size={14} muted>{tLauncher('inicio.4_alguns_emui_navegacao')}</T>
              <T size={13} muted style={{ marginTop: 8 }}>{tLauncher('inicio.harmonyos_next_5_0')}</T>
            </Card>
          )}
        </>
      )}
      {msg && <T size={13} muted>{msg}</T>}
      <DeviceLimits />
      {d && <T size={12} muted>{tLauncher('inicio.loja_usada_instalar_apps', { manufacturer: d.manufacturer, model: d.model, v: d.isTablet ? 'tablet' : 'telefone', v2: storeName() })}</T>}
    </>
  );
}

/** Funções que funcionam de outra forma ou não existem neste telefone (por exemplo Huawei sem serviços Google). */
function DeviceLimits() {
  const caps = useCapabilities();
  const list = limitations(caps).filter((x) => x.feature !== 'defaultLauncher');
  if (!caps.android || list.length === 0) return null;
  return (
    <Card>
      <T weight="600">{caps.hasGms ? tLauncher('inicio.neste_telefone') : tLauncher('inicio.neste_telefone_sem_servicos')}</T>
      {list.map((x) => <T key={x.feature} size={14} muted style={{ marginTop: 8 }}>{x.support.reason}</T>)}
    </Card>
  );
}

/** Área interna: o registo de APIs abre ao tocar sem largar durante dois segundos. */
function InternalAccess() {
  const { go } = useNav();
  return (
    <Pressable onLongPress={() => go('catalog')} delayLongPress={2000} accessible={false}>
      <T size={12} muted>{tLauncher('inicio.nothing_edicao_ponto')}</T>
    </Pressable>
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
  // Sem o nativo, a secção do Centro (acima) já diz que só existe na app instalada: não repetir a frase.
  if (!Ponto) return null;
  const shade = systemShadeSupported();
  const canPin = canPinShortcuts();
  const tile = (k: 'fdaie' | 'music') => { const ok = Ponto!.requestTile(k); setMsg(ok ? tLauncher('inicio.android_vai_perguntar_quer') : tLauncher('inicio.junte_atalho_ao_editar')); };
  return (
    <>
      <SectionTitle>{tLauncher('inicio.painel_telefone')}</SectionTitle>
      <T size={14} muted>{shade
        ? tLauncher('inicio.puxe_baixo_qualquer_ponto')
        : tLauncher('inicio.este_telefone_nao_deixa')}</T>
      <T size={13} muted weight="600">{tLauncher('inicio.ao_puxar_baixo_ecra')}</T>
      <Chips>
        {shade && <Chip label={tLauncher('inicio.painel_telefone')} active={cp.pull === 'sistema'} onPress={() => setCentralPrefs({ pull: 'sistema' })} />}
        <Chip label={tLauncher('inicio.central_nothing')} active={cp.pull === 'nothing' || !shade} onPress={() => setCentralPrefs({ pull: 'nothing' })} />
      </Chips>
      <SectionTitle>{tLauncher('inicio.central_nothing')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.fica_disponivel_aqui_painel')}</T>
      <Row title={tLauncher('inicio.abrir_central')} onPress={() => go(null, 'central')} />
      <SwitchRow title={tLauncher('inicio.puxar_topo_nas_apps')} subtitle={tLauncher('inicio.abre_central_partir_faixa')} value={!!cp.edge} onValueChange={(v) => setCentralPrefs({ edge: v })} />
      <Row title={tLauncher('inicio.acesso_notificacoes')} value={st?.notificationAccess ? tLauncher('inicio.ligado_2') : tLauncher('inicio.desligado')} subtitle={tLauncher('inicio.necessario_ver_limpar_notificacoes')} onPress={() => { if (!openSetup('acesso_notificacoes')) Ponto?.openNotificationAccess(); }} />
      <Row title={tLauncher('inicio.nao_incomodar')} value={st?.dndAccess ? tLauncher('inicio.autorizado') : tLauncher('inicio.autorizar')} subtitle={tLauncher('inicio.permite_ligar_nao_incomodar')} onPress={() => Ponto?.openDndAccess()} />
      <Row title={tLauncher('inicio.notificacoes_nothing')} subtitle={tLauncher('inicio.leitor_musica_avisos_app')} onPress={() => Ponto?.openAppNotifications()} />
      <SectionTitle>{tLauncher('inicio.definicoes_rapidas_android')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.dois_atalhos_painel_android')}</T>
      <Row title={tLauncher('inicio.juntar_atalho_fdaie')} onPress={() => tile('fdaie')} />
      <Row title={tLauncher('inicio.juntar_atalho_musica')} onPress={() => tile('music')} />
      {msg && <T size={13} muted>{msg}</T>}
      <SectionTitle>{tLauncher('inicio.apps_nothing')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.cada_app_nothing_guarda')}</T>
      <Row title={tLauncher('inicio.apps_recentes')} subtitle={tLauncher('inicio.voltar_app_aberta_ou')} onPress={showRecents} />
      {canPin && <Row title={tLauncher('inicio.app_ecra_telefone')} subtitle={tLauncher('inicio.icone_proprio_noutro_ecra')} onPress={() => setPinOpen(true)} />}
      <Sheet visible={pinOpen} onClose={() => setPinOpen(false)} style={{ paddingHorizontal: 24, gap: 4 }}>
        <Dot size={22}>{tLauncher('inicio.ecra_telefone')}</Dot>
        <T size={14} muted style={{ marginBottom: 8 }}>{tLauncher('inicio.ecra_inicial_telefone_pede')}</T>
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
    setMsg(tLauncher('inicio.cache_limpa_respostas_guardadas', { keysLength: keys.length }));
  };
  return (
    <>
      <MotionSection />
      <SectionTitle>{tLauncher('inicio.vibracao_ao_tocar')}</SectionTitle>
      <Chips>
        <Chip label={tLauncher('inicio.ligada')} active={haptic} onPress={() => { setHaptic(true); setHaptics(true); save('haptics', true); }} />
        <Chip label={tLauncher('inicio.desligada')} active={!haptic} onPress={() => { setHaptic(false); setHaptics(false); save('haptics', false); }} />
      </Chips>
      <SafeModeNote onBlurChange={setBlurS} />
      <SectionTitle>{tLauncher('inicio.desfocagem')}</SectionTitle>
      <Chips>
        <Chip label={tLauncher('inicio.ligada')} active={blur} onPress={() => { setBlurS(true); setBlur(true); save('blur', true); }} />
        <Chip label={tLauncher('inicio.desligada')} active={!blur} onPress={() => { setBlurS(false); setBlur(false); save('blur', false); }} />
      </Chips>
      <T size={13} muted>{tLauncher('inicio.vidro_translucido_leitor_nos')}</T>
      {!!Ponto && (
        <>
          <SectionTitle>{tLauncher('inicio.segundo_plano')}</SectionTitle>
          <T size={14} muted>{d?.isHuawei ? tLauncher('inicio.huawei_gestor_arranque_pode') : tLauncher('inicio.android_fechar_nothing_segundo')}</T>
          <Row title={bg ? tLauncher('inicio.optimizacao_bateria_nothing_esta') : tLauncher('inicio.optimizacao_bateria_nothing_pode')} subtitle={d?.isHuawei ? tLauncher('inicio.abrir_gestor_arranque') : tLauncher('inicio.abrir_definicoes_bateria')} onPress={() => Ponto?.openBackgroundSettings()} />
          <SectionTitle>{tLauncher('inicio.armazenamento')}</SectionTitle>
          {info && <T size={14} muted>{tLauncher('inicio.cache_dados_app', { v: fmtBytes(info.cache), v2: fmtBytes(info.data) })}</T>}
          <Button kind="ghost" label={tLauncher('inicio.limpar_cache')} onPress={clear} />
          {msg && <T size={13} muted>{msg}</T>}
          <SectionTitle>{tLauncher('inicio.diagnostico')}</SectionTitle>
          <T size={13} muted selectable>{[
            d ? tLauncher('inicio.android_api', { manufacturer: d.manufacturer, model: d.model, sdk: d.sdk, v: d.isTablet ? 'tablet' : 'telefone' }) : '',
            d ? tLauncher('inicio.servicos', { v: d.hasPlayStore ? tLauncher('inicio.google_play') : tLauncher('inicio.sem_google_play'), v2: d.hasAppGallery ? tLauncher('inicio.appgallery') : '' }) : '',
            tLauncher('inicio.ecra_inicial', { v: isDefault ? 'NOTHING' : tLauncher('inicio.outro_launcher') }),
            v ? tLauncher('inicio.versao_2', { vName: v.name, code: v.code }) : '',
          ].filter(Boolean).join('\n')}</T>
          <T size={12} muted>{tLauncher('inicio.pode_copiar_este_texto')}</T>
        </>
      )}
    </>
  );
}

function PrivacySettings() {
  const { go } = useNav();
  const [learn, setLearn] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { learningEnabled().then(setLearn); }, []);
  return (
    <>
      <SecuritySettings />
      <SectionTitle>{tLauncher('inicio.dados')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.tarefas_progresso_favoritos_widgets')}</T>
      <SectionTitle>{tLauncher('inicio.aprendizagem_aparelho')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.fdaie_aprende_apps_abre')}</T>
      <Chips>
        <Chip label={tLauncher('inicio.ligada')} active={learn} onPress={() => { setLearn(true); setLearning(true); }} />
        <Chip label={tLauncher('inicio.desligada')} active={!learn} onPress={() => { setLearn(false); setLearning(false); }} />
      </Chips>
      <Button kind="ghost" label={tLauncher('inicio.apagar_foi_aprendido')} onPress={async () => { await clearUsage(); setMsg(tLauncher('inicio.aprendizagem_apagada')); }} />
      {!!Ponto && (
        <>
          <SectionTitle>{tLauncher('inicio.permissoes')}</SectionTitle>
          <Row title={tLauncher('inicio.estado_autorizacoes')} subtitle={tLauncher('inicio.esta_pronto_falta_ecra')} onPress={() => go(null, 'settings', { section: 'autorizacoes' })} />
          <Row title={tLauncher('inicio.permissoes_nothing')} subtitle={tLauncher('inicio.localizacao_calendario_notificacoes_outras')} onPress={() => Ponto?.openOwnAppInfo()} />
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
    native ? tLauncher('inicio.nativo', { v: native.at ? formatDateTime(new Date(native.at), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '', v2: (native.text ?? '').slice(0, 600) }) : '',
    ...log.map((e) => `${formatDateTime(new Date(e.at), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })} ${e.module}${e.fatal ? ' (fechou)' : ''}: ${e.message}\n${e.stack ?? ''}`),
  ].filter(Boolean).join('\n\n');
  return (
    <>
      <SectionTitle>{tLauncher('inicio.registo_erros')}</SectionTitle>
      {!log.length && !native
        ? <T size={14} muted>{tLauncher('inicio.sem_erros_registados')}</T>
        : <>
            <T size={14} muted>{tLauncher('inicio.app_ultimo', { logLength: log.length, v: log.length === 1 ? 'erro' : 'erros', v2: native ? tLauncher('inicio.1_erro_nativo') : '', v3: log[0]?.message ?? (native?.text ?? '').split('\n')[0] })}</T>
            <Row title={tLauncher('inicio.partilhar_registo')} subtitle={tLauncher('inicio.envia_texto_erros_analise')} onPress={() => Share.share({ message: text.slice(0, 20000) }).catch(() => {})} />
            <Row title={tLauncher('inicio.limpar_registo')} onPress={async () => { await clearErrorLog(); try { (Ponto as any)?.clearNativeCrash?.(); } catch {} refresh(); }} />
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
      <SectionTitle>{tLauncher('inicio.avisos_legais')}</SectionTitle>
      <T size={13} muted>{tLauncher('inicio.nothing_codigo_aberto_licenca')}</T>
      <Row title={tLauncher('inicio.licenca_fontes_dados')} subtitle={tLauncher('inicio.github_ruifrcosta_nothing_to')} onPress={() => { openInside('https://github.com/ruifrcosta/Nothing_to_do_rc#2-fontes-de-dados', { get title() { return tLauncher('inicio.licenca_fontes_dados'); } }); }} />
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
      <SectionTitle>{tLauncher('inicio.modelo_telefone')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.fdaie_conversa_modelo_linguagem')}</T>
      <ModelManager specs={specs} refresh={refresh} />
      <Row title={tLauncher('inicio.abrir_ecra_modelos')} subtitle={tLauncher('inicio.mesma_lista_ecra_proprio')} onPress={() => go('assistant', 'models')} />
      <SectionTitle>{tLauncher('inicio.voz')}</SectionTitle>
      <SwitchRow title={tLauncher('inicio.respostas_voz')} subtitle={tLauncher('inicio.fdaie_le_respostas_voz')} value={voice} onValueChange={(v) => { setVoice(v); save('fdaie:voice', v); }} />
      <SectionTitle>{tLauncher('inicio.memoria')}</SectionTitle>
      <Row title={tLauncher('inicio.fdaie_aprendeu')} subtitle={tLauncher('inicio.factos_preferencias_rotinas_uso')} onPress={() => go('assistant', 'aprendeu')} />
      <Row title={tLauncher('inicio.apagar_memoria_fdaie')} destructive subtitle={tLauncher('inicio.esquece_lhe_pediu_lembrar')} onPress={() => alerta(tLauncher('inicio.apagar_memoria'), tLauncher('inicio.fdaie_esquece_tudo_lhe'), [{ text: tLauncher('inicio.cancelar'), style: 'cancel' }, { text: tLauncher('inicio.apagar'), style: 'destructive', onPress: () => { save('fdaie:memory', []); } }])} />
      <Row title={tLauncher('inicio.apagar_conversa')} destructive subtitle={tLauncher('inicio.limpa_historico_guardado_telefone')} onPress={() => alerta(tLauncher('inicio.apagar_conversa_2'), tLauncher('inicio.historico_conversa_fdaie_sai'), [{ text: tLauncher('inicio.cancelar'), style: 'cancel' }, { text: tLauncher('inicio.apagar'), style: 'destructive', onPress: () => { save('fdaie:history', []); aviso(tLauncher('inicio.conversa_apagada')); } }])} />
    </>
  );
}

export function SettingsScreen({ params }: { params?: { section?: string } }) {
  const { go } = useNav();
  // O diagnóstico guarda a secção aberta: um fecho nas Definições diz em que secção estava a pessoa.
  useEffect(() => { if (params?.section) markSubScreen(null, 'settings', params.section); }, [params?.section]);
  // Aparência e Fundo e widgets passaram para o Personalizar: as ligações antigas abrem-no no separador certo.
  if (params?.section === 'aparencia' || params?.section === 'personalizar') return <IrPersonalizar sep="estilo" />;
  if (params?.section === 'fundo') return <IrPersonalizar sep="fundo" />;
  const section = SETTINGS_SECTIONS.find((x) => x.id === params?.section);
  if (!section) return <SettingsIndex />;
  return (
    <Screen title={section.title}>
      {section.id === 'lingua' && <LanguageSection title={false} />}
      {section.id === 'autorizacoes' && <SetupStatusSection title={null} />}
      {section.id === 'ambientes' && <AmbientesSettings />}
      {section.id === 'inicio' && <><LauncherSettings /><AgentHomeSettings /><HomeSettings /><ModuleIconSettings /></>}
      {section.id === 'bloqueio' && <LockSettings />}
      {section.id === 'notificacoes' && <><CentroProprioSettings /><NotificationSettings />{!shade.available() && <PanelHandleSettings />}</>}
      {section.id === 'desempenho' && <PerformanceSettings />}
      {section.id === 'privacidade' && <PrivacySettings />}
      {section.id === 'teclado' && <KeyboardSettings />}
      {section.id === 'anuncios' && <AdBlockPanel />}
      {section.id === 'dispositivos' && <MeusDispositivos />}
      {section.id === 'copia' && <BackupSettings />}
      {section.id === 'assistente' && <AssistantSettings />}
      {section.id === 'sobre' && <AboutSettings />}
      {section.id === 'agentes' && <Row title={tLauncher('inicio.abrir_agentes')} subtitle={section.desc} onPress={() => go('agentes')} />}
    </Screen>
  );
}

/** Índice das Definições: pesquisa por cima, secções por grupos em cartões, nomes claros. */
function SettingsIndex() {
  const { go } = useNav();
  const [q, setQ] = useState('');
  const open = (id: string) => { if (id === 'agentes') go('agentes'); else if (id === 'personalizar') go('ponto'); else go(null, 'settings', { section: id }); };
  const found = q.trim() ? filterSections(SETTINGS_SECTIONS, q) : null;
  return (
    <Screen title={tLauncher('inicio.definicoes')}>
      <Field placeholder={tLauncher('inicio.procurar_nas_definicoes')} value={q} onChangeText={setQ} returnKeyType="search" accessibilityLabel={tLauncher('inicio.procurar_nas_definicoes')} />
      {!found && <LinhaPersonalizar />}
      {found ? (
        found.length ? (
          <Card>{found.map((x) => <Row key={x.id} title={x.title} subtitle={`${settingsGroupLabel(x.group)}. ${x.desc}`} onPress={() => open(x.id)} />)}</Card>
        ) : <T muted>{tLauncher('inicio.nada_nas_definicoes_peca', { q: q.trim() })}</T>
      ) : groupSections(SETTINGS_SECTIONS.filter((x) => x.id !== 'personalizar'), SETTINGS_GROUPS).map((g) => (
        <View key={g.group} style={{ gap: 8 }}>
          {/* Mesmo título de secção que o resto das apps; os pontos cinzentos de 13 px quase não se liam.
              Um grupo com uma só linha do mesmo nome ("Sobre") dispensa o título, que só repetia a linha. */}
          {!(g.items.length === 1 && g.items[0].title === settingsGroupLabel(g.group)) && <SectionTitle>{settingsGroupLabel(g.group)}</SectionTitle>}
          <Card>{g.items.map((x) => <Row key={x.id} title={x.title} subtitle={x.desc} onPress={() => open(x.id)} />)}</Card>
        </View>
      ))}
    </Screen>
  );
}

/** O FDAIE no ecrã inicial: barra, acções sugeridas e cartões dos agentes, cada um com o seu interruptor. */
function AgentHomeSettings() {
  const p = useAgentPrefs();
  const [msg, setMsg] = useState<string | null>(null);
  const opt = (label: string, on: boolean, set: (v: boolean) => void) => (
    <Chips>
      <Chip label={tLauncher('inicio.ligado', { label })} active={on} onPress={() => set(true)} />
      <Chip label={tLauncher('inicio.desligado')} active={!on} onPress={() => set(false)} />
    </Chips>
  );
  return (
    <>
      <SectionTitle>{tLauncher('inicio.fdaie_ecra_inicial')}</SectionTitle>
      <T size={14} muted>{tLauncher('inicio.barra_fdaie_aparece_todos')}</T>
      {opt(tLauncher('inicio.barra_fdaie'), p.bar, (v) => { setAgentPrefs({ bar: v }).catch(() => {}); })}
      <T size={14} muted>{tLauncher('inicio.accoes_sugeridas_agora_mudam')}</T>
      {opt(tLauncher('inicio.accoes_sugeridas'), p.actions, (v) => { setAgentPrefs({ actions: v }).catch(() => {}); })}
      <T size={14} muted>{tLauncher('inicio.cartoes_agentes_automaticos_ligou')}</T>
      {opt(tLauncher('inicio.cartoes_agentes'), p.cards, (v) => { setAgentPrefs({ cards: v }).catch(() => {}); })}
      <Button kind="ghost" label={tLauncher('inicio.esquecer_sugestoes_aprenderam')} onPress={() => { clearActionFb().then(() => setMsg(tLauncher('inicio.sugestoes_voltam_ordem_origem'))).catch(() => {}); }} />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

/** Barra fina de progresso do leitor flutuante: só ela volta a desenhar a cada segundo. */
/** Leitor flutuante partilhado (@nothing/services/media/miniPlayer), acima da barra no ecrã inicial. */
export const MiniPlayer = () => <SharedMiniPlayer homeOffset={DOCK_SPACE} />;

export function NotFound() {
  return <Screen title="NOTHING"><T>{tLauncher('inicio.este_ecra_nao_existe')}</T></Screen>;
}

export function resolveScreen(moduleId: string | null, screen: string) {
  if (moduleId === null) return screen === 'search' ? SearchScreen : screen === 'settings' ? SettingsScreen : screen === 'apps' ? AppsScreen : screen === 'central' ? CentralScreen : HomeScreen;
  return getModule(moduleId)?.screens[screen] ?? NotFound;
}
