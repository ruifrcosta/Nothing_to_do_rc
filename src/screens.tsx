import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking, Modal, PanResponder, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CentralScreen } from './central';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getModule, getModules } from './core/registry';
import { useNav } from './core/nav';
import { ACCENTS, ThemeOverride, useTheme, type AccentName, type ThemePref } from './core/theme';
import { usePlayer } from './core/player';
import { globalSearch, type GroupedResults } from './core/search';
import { Ponto } from '../modules/ponto';
import { WidgetGrid, usePages } from './home/widgets';
import { applySystemWallpaper, pickWallpaper, placementFor, reapply, setWall, useWall, wallTheme } from './core/wallpaper';
import { checkUpdate, currentVersion, lockEnabled, refreshLockScreen, setLockEnabled, useInstaller, useUpdate } from './core/system';
import { clearUsage, learningEnabled, scoreNow, setLearning } from './core/usage';
import { isPreview } from './core/preview';
import { Button, Card, Chip, Chips, Dot, Field, Loading, Row, Screen, SectionTitle, T, Glass, Sheet, setBlur, setHaptics, tap } from './ui/kit';
import { AppIcon, AppMenu, DOCK_SPACE, Dock, ModuleIcon, useGridColumns, type MenuTarget } from './ui/launcher';
import {
  currentHome, device, fold, isHuaweiChina, getMono, launcherAvailable, openHomeSettings, openInstalled, setMono, setPrefs, storeName, toggleHidden,
  useInstalledApps, useIsDefaultLauncher, usePrefs, type HomeStyle,
} from './core/launcher';
import { load, save } from './core/storage';
import { getMotionPref, setMotionPref, useFadeIn, type MotionPref } from './ui/motion';
import { Animated } from 'react-native';
import { MODELS, cancelDownload, downloadModel, removeModel, useLlm } from './core/llm';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 19 ? 'Boa tarde' : 'Boa noite';
}

function Clock({ big }: { big?: boolean }) {
  const { theme } = useTheme();
  const size = big ? 112 : 76;
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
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
  useEffect(() => { scoreNow().then(setScore); }, []);
  const modItems: Item[] = getModules().map((m) => ({ key: `m:${m.id}`, label: m.title, glyph: m.glyph, accent: m.id === 'assistant', open: () => go(m.id), menu: { kind: 'module', m } }));
  const appItems: Item[] = apps.filter((a) => !prefs.hidden.includes(a.package)).map((a) => ({ key: `a:${a.package}:${a.activity}`, label: a.label, image: a.icon, open: () => openInstalled(a), menu: { kind: 'app', app: a } }));
  const scoreOf = (it: Item) => score[it.key.startsWith('m:') ? it.key.slice(2) : `app:${it.key.split(':')[1]}`] ?? 0;
  const byScore = (list: Item[]) => [...list].sort((a, b) => scoreOf(b) - scoreOf(a));
  const suggested = byScore([...modItems, ...appItems]).filter((it) => scoreOf(it) > 0);
  return { modItems, appItems, suggested, byScore };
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
  const { go } = useNav();
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const { cols } = useGridColumns();
  const { modItems, appItems, suggested, byScore } = useHomeItems();
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [picker, setPicker] = useState(false);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState(false);
  const pages = usePages();
  const wall = useWall();
  const date = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const fade = useFadeIn();
  const style = prefs.style;
  // Puxar para baixo no topo: lado esquerdo abre as notificações, lado direito o controlo.
  const pull = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 14 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (e, g) => { if (g.dy > 50) go(null, 'central', { tab: g.x0 > width / 2 ? 'controlo' : 'notificacoes' }); },
  })).current;

  const header = (
    <Animated.View {...pull.panHandlers} style={[fade, { paddingTop: 12 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable onPress={() => go('assistant')} accessibilityRole="button" accessibilityLabel="Falar com o FDAIE" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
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

  const overlays = (
    <>
      <Dock />
      <AppMenu target={menu} onClose={() => setMenu(null)} />
      <StylePicker open={picker} onClose={() => setPicker(false)} />
    </>
  );

  if (style === 'widgets') {
    const pw = Math.min(width, 1100);
    const where = placementFor(wall);
    const head = (
      <Animated.View {...pull.panHandlers} style={[fade, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', maxWidth: 720, width: '100%', alignSelf: 'center' }]}>
        <T muted size={13} style={{ textTransform: 'capitalize' }}>{date}</T>
        <View style={{ flexDirection: 'row' }}>
          <Pressable onPress={() => go(null, 'search')} accessibilityRole="search" accessibilityLabel="Pesquisar" hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 15, height: 15, borderRadius: 8, borderWidth: 2, borderColor: theme.ink }} />
          </Pressable>
          <Pressable onPress={() => go(null, 'central')} accessibilityRole="button" accessibilityLabel="Central de notificações e controlo" hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 18, gap: 4 }}>{[0, 1].map((i) => <View key={i} style={{ height: 3, borderRadius: 1.5, width: i ? 12 : 18, backgroundColor: theme.ink }} />)}</View>
          </Pressable>
          <Pressable onPress={() => go(null, 'settings')} accessibilityRole="button" accessibilityLabel="Definições" hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>
          </Pressable>
        </View>
      </Animated.View>
    );
    return (
      <View style={{ flex: 1 }}>
        <ScrollView horizontal pagingEnabled scrollEnabled={!editing && pages.length > 1} showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pw))}>
          {pages.map((_, i) => (
            <ScrollView key={i} style={{ width: pw }} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: DOCK_SPACE + insets.bottom + 24, gap: 16, justifyContent: where === 'baixo' ? 'flex-end' : 'flex-start' }} showsVerticalScrollIndicator={false}>
              {i === 0 && where !== 'baixo' && head}
              {i === 0 && <LauncherPrompt />}
              {i === 0 && <UpdateBanner />}
              <WidgetGrid page={i} onOpenMenu={() => setPicker(true)} onEditChange={setEditing} />
              {i === 0 && where === 'baixo' && head}
            </ScrollView>
          ))}
        </ScrollView>
        {pages.length > 1 && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: DOCK_SPACE + insets.bottom - 4, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={`Página ${page + 1} de ${pages.length}`}>
            {pages.map((_, i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === page ? theme.accent : theme.line }} />)}
          </View>
        )}
        {overlays}
      </View>
    );
  }

  if (style === 'paginas') {
    const perPage = cols * Math.max(3, Math.floor((height - insets.top - DOCK_SPACE - 140) / 104));
    const all = [...modItems, ...appItems];
    const pages = Array.from({ length: Math.max(1, Math.ceil(all.length / perPage)) }, (_, i) => all.slice(i * perPage, (i + 1) * perPage));
    const pw = Math.min(width, 1100);
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pw))}>
          <View style={{ width: pw, paddingHorizontal: 20, gap: 14 }}>
            {header}
            {search}
            <LauncherPrompt />
          <UpdateBanner />
            <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: DOCK_SPACE }} showsVerticalScrollIndicator={false}><Cards /></ScrollView>
          </View>
          {pages.map((items, i) => (
            <View key={i} style={{ width: pw, paddingHorizontal: 20, paddingTop: 20 }}>
              <IconGrid items={items} onMenu={setMenu} />
            </View>
          ))}
        </ScrollView>
        <View style={{ position: 'absolute', bottom: DOCK_SPACE + insets.bottom - 6, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={`Página ${page + 1} de ${pages.length + 1}`}>
          {Array.from({ length: pages.length + 1 }).map((_, i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === page ? theme.accent : theme.line }} />)}
        </View>
        {overlays}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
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
            <Pressable onPress={() => go(null, 'apps')} accessibilityRole="button" style={{ paddingVertical: 8 }}><T muted>Todas as apps</T></Pressable>
          </View>
        )}
        <View style={{ height: DOCK_SPACE }} />
      </Screen>
      {overlays}
    </View>
  );
}

/** Gaveta: as apps do NOTHING e todas as apps instaladas, com pesquisa. */
export function AppsScreen() {
  const { apps: allApps, loading } = useInstalledApps();
  const prefs = usePrefs();
  const [showHidden, setShowHidden] = useState(false);
  const apps = useMemo(() => allApps.filter((a) => showHidden === prefs.hidden.includes(a.package)), [allApps, prefs.hidden, showHidden]);
  const { cell, icon } = useGridColumns();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const f = fold(q.trim());
  const mods = getModules().filter((m) => !f || fold(m.title).includes(f));
  const list = useMemo(() => apps.filter((a) => !f || fold(a.label).includes(f)), [apps, f]);
  const one = f ? list.length + mods.length === 1 : false;
  return (
    <Screen title="Apps">
      <Field
        placeholder="Procurar apps"
        value={q}
        onChangeText={setQ}
        accessibilityLabel="Procurar apps"
        returnKeyType="go"
        onSubmitEditing={() => { if (list[0]) openInstalled(list[0]); }}
      />
      {mods.length > 0 && <SectionTitle>NOTHING</SectionTitle>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {mods.map((m) => <ModuleIcon key={m.id} m={m} size={icon} width={cell} onLongPress={() => setMenu({ kind: 'module', m })} />)}
      </View>
      {launcherAvailable() ? (
        <>
          <SectionTitle>{`Todas as apps${list.length ? `, ${list.length}` : ''}`}</SectionTitle>
          {loading && <Loading label="A ler as apps instaladas" />}
          {!loading && list.length === 0 && <T muted>{f ? 'Nenhuma app com esse nome.' : 'Sem apps para mostrar.'}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {list.map((a) => (
              <AppIcon key={a.package + a.activity} label={a.label} image={a.icon} size={icon} width={cell} onPress={() => openInstalled(a)} onLongPress={() => setMenu({ kind: 'app', app: a })} />
            ))}
          </View>
          {one && <T size={13} muted>Toque em Ir no teclado para abrir.</T>}
          {(prefs.hidden.length > 0 || showHidden) && <Button kind="ghost" label={showHidden ? 'Voltar às apps visíveis' : `Ver apps ocultas, ${prefs.hidden.length}`} onPress={() => setShowHidden((v) => !v)} />}
          {showHidden && <T size={13} muted>Toque sem largar numa app oculta para a voltar a mostrar.</T>}
        </>
      ) : (
        <T size={14} muted>As apps instaladas aparecem aqui na app Android.</T>
      )}
      <AppMenu target={menu} onClose={() => setMenu(null)} />
    </Screen>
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
function UpdateBanner() {
  const u = useUpdate();
  const { progress, install } = useInstaller();
  const [note, setNote] = useState<string | null>(null);
  if (!u) return null;
  const busy = progress.state === 'downloading' || progress.state === 'installing' || progress.state === 'confirm';
  return (
    <Card>
      <Dot size={20}>Versão {u.version}</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>{busy ? (progress.state === 'downloading' ? `A descarregar, ${Math.max(0, progress.progress)}%` : 'Confirme a instalação no ecrã do Android.') : 'Há uma versão nova do NOTHING. Descarrega aqui e o Android pede para confirmar a instalação.'}</T>
      {progress.state === 'error' && <T size={13} style={{ marginTop: 6, color: '#E5322D' }}>A actualização falhou. Tente de novo.</T>}
      {note && <T size={13} muted style={{ marginTop: 6 }}>{note}</T>}
      {!busy && <View style={{ marginTop: 12 }}><Button kind="accent" label="Actualizar" onPress={() => { const r = install(u); if (r === 'permission') setNote('Autorize o NOTHING a instalar actualizações e toque de novo em Actualizar.'); }} /></View>}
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
      {!!Ponto && <Button kind="ghost" label="Procurar actualização" onPress={async () => { try { const u = await checkUpdate(true); setMsg(u ? `Versão ${u.version} disponível no ecrã inicial.` : 'Já tem a versão mais recente.'); } catch { setMsg('Sem ligação ao servidor de versões.'); } }} />}
      <UpdateBanner />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

function HomeSettings() {
  const prefs = usePrefs();
  return (
    <>
      <SectionTitle>Ecrã inicial, estilo</SectionTitle>
      <Chips>{STYLES.map((st) => <Chip key={st.id} label={st.label} active={prefs.style === st.id} onPress={() => setPrefs({ style: st.id })} />)}</Chips>
      <T size={13} muted>{STYLES.find((x) => x.id === prefs.style)?.desc}</T>
      <T size={14} muted>Tamanho dos ícones</T>
      <Chips>{(['pequeno', 'medio', 'grande'] as const).map((v) => <Chip key={v} label={v === 'medio' ? 'Médio' : v[0].toUpperCase() + v.slice(1)} active={prefs.iconSize === v} onPress={() => setPrefs({ iconSize: v })} />)}</Chips>
      <T size={14} muted>Colunas</T>
      <Chips>{([0, 4, 5, 6] as const).map((v) => <Chip key={v} label={v ? String(v) : 'Automático'} active={prefs.columns === v} onPress={() => setPrefs({ columns: v })} />)}</Chips>
      <Chips>
        <Chip label="Com nomes" active={prefs.labels} onPress={() => setPrefs({ labels: true })} />
        <Chip label="Só ícones" active={!prefs.labels} onPress={() => setPrefs({ labels: false })} />
      </Chips>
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
      <T size={14} muted>Ícones das apps instaladas</T>
      <Chips>
        <Chip label="Monocromáticos" active={mono} onPress={() => choose(true)} />
        <Chip label="Originais" active={!mono} onPress={() => choose(false)} />
      </Chips>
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
  { id: 'aparencia', title: 'Aparência', desc: 'Tema, cor de destaque, fundos e ícones' },
  { id: 'fundo', title: 'Fundo e widgets', desc: 'Imagem de fundo e cores dos widgets, automáticas ou à sua escolha' },
  { id: 'inicio', title: 'Ecrã inicial', desc: 'Estilo, widgets, grelha, ícones e apps ocultas' },
  { id: 'bloqueio', title: 'Bloqueio e fundos', desc: 'Fundo dinâmico do bloqueio e fundo animado' },
  { id: 'notificacoes', title: 'Notificações e atalhos', desc: 'Central, acesso às notificações e Definições rápidas' },
  { id: 'desempenho', title: 'Desempenho', desc: 'Animações, funcionamento em segundo plano, armazenamento' },
  { id: 'privacidade', title: 'Privacidade', desc: 'Dados no aparelho, aprendizagem e permissões' },
  { id: 'copia', title: 'Cópia de segurança', desc: 'Exportar e restaurar a configuração' },
  { id: 'assistente', title: 'Assistente FDAIE', desc: 'Modelo no telefone, voz, memória' },
  { id: 'sobre', title: 'Sobre', desc: 'Versão, actualizações e avisos legais' },
];

function WallpaperSettings() {
  const { theme } = useTheme();
  const wall = useWall();
  const [both, setBoth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const patch = wallTheme(theme, { ...wall, enabled: true });
  if (!Ponto) return <T muted>Disponível na app instalada no Android.</T>;
  const a = wall.analysis;
  const pick = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await pickWallpaper(both ? 'both' : 'home');
      setMsg(r === 'ok' ? 'Imagem aplicada. Os widgets já seguem as cores dela.' : r === 'cancelled' ? null : 'O Android não deixou aplicar esta imagem.');
    } catch { setMsg('Não foi possível abrir a galeria.'); }
    setBusy(false);
  };
  return (
    <>
      <SectionTitle>Imagem de fundo</SectionTitle>
      <T size={14} muted>Escolha uma fotografia. O NOTHING analisa-a no telefone (cores, luz e zonas com mais detalhe), aplica-a como fundo e adapta os widgets. A imagem não sai do aparelho.</T>
      <Chips>
        <Chip label="Só no início" active={!both} onPress={() => setBoth(false)} />
        <Chip label="Início e bloqueio" active={both} onPress={() => setBoth(true)} />
      </Chips>
      <Button kind="accent" label={busy ? 'A aplicar' : 'Escolher da galeria'} onPress={pick} />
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
      {wall.source === 'imagem' && (
        <>
          <SectionTitle>Ajustes da imagem</SectionTitle>
          <T size={14} muted>Escurecer</T>
          <Chips>{[0, 0.2, 0.4].map((v) => <Chip key={v} label={v ? `${Math.round(v * 100)}%` : 'Sem'} active={Math.abs(wall.dim - v) < 0.05} onPress={async () => { setBusy(true); await reapply({ dim: v }); setBusy(false); }} />)}</Chips>
          <Chips>
            <Chip label="Nítida" active={!wall.blur} onPress={async () => { setBusy(true); await reapply({ blur: false }); setBusy(false); }} />
            <Chip label="Desfocada" active={wall.blur} onPress={async () => { setBusy(true); await reapply({ blur: true }); setBusy(false); }} />
          </Chips>
        </>
      )}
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
  const { go } = useNav();
  useEffect(() => {
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') try { setSt(Ponto?.controlState() ?? null); } catch {} });
    return () => sub.remove();
  }, []);
  if (!Ponto) return <T muted>Disponível na app instalada no Android.</T>;
  const tile = (k: 'fdaie' | 'music') => { const ok = Ponto!.requestTile(k); setMsg(ok ? 'O Android vai perguntar se quer juntar o atalho.' : 'Junte o atalho ao editar as Definições rápidas, no lápis do painel do Android.'); };
  return (
    <>
      <SectionTitle>Central do NOTHING</SectionTitle>
      <T size={14} muted>Puxe para baixo no topo do ecrã inicial: à esquerda abre as notificações, à direita o controlo. O Android não deixa substituir a cortina de notificações do sistema.</T>
      <Row title="Abrir a Central" onPress={() => go(null, 'central')} />
      <Row title={st?.notificationAccess ? 'Acesso às notificações: ligado' : 'Acesso às notificações: desligado'} subtitle="Necessário para ver e limpar notificações e controlar a música de outras apps" onPress={() => Ponto?.openNotificationAccess()} />
      <Row title={st?.dndAccess ? 'Não incomodar: autorizado' : 'Não incomodar: por autorizar'} subtitle="Permite ligar o Não incomodar a partir da Central" onPress={() => Ponto?.openDndAccess()} />
      <Row title="Notificações do NOTHING" subtitle="Leitor de música e avisos da app, nas definições do Android" onPress={() => Ponto?.openAppNotifications()} />
      <SectionTitle>Definições rápidas do Android</SectionTitle>
      <T size={14} muted>Dois atalhos para o painel do Android: FDAIE e Música. Abrem o NOTHING no ecrã certo.</T>
      <Row title="Juntar o atalho FDAIE" onPress={() => tile('fdaie')} />
      <Row title="Juntar o atalho Música" onPress={() => tile('music')} />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

const fmtBytes = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

function PerformanceSettings() {
  const [motion, setMotion] = useState<MotionPref>(getMotionPref());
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
      <SectionTitle>Animações</SectionTitle>
      <Chips>
        {([['auto', 'Automático'], ['completas', 'Completas'], ['reduzidas', 'Reduzidas']] as [MotionPref, string][]).map(([k, l]) => <Chip key={k} label={l} active={motion === k} onPress={() => { setMotion(k); setMotionPref(k); }} />)}
      </Chips>
      <T size={13} muted>Reduzidas desliga a abertura, o abanar dos widgets e as barras do leitor. Automático segue a opção do Android.</T>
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
      <SectionTitle>Dados</SectionTitle>
      <T size={14} muted>Tarefas, progresso, favoritos, widgets e preferências ficam só neste aparelho. A localização é usada no momento para o tempo e para lugares próximos, e não é guardada. O chat e o FDAIE, quando ligados a um servidor, enviam o que escrever para esse servidor.</T>
      <SectionTitle>Aprendizagem no aparelho</SectionTitle>
      <T size={14} muted>O NOTHING conta as apps que abre e a que horas, para sugerir a app certa. Os dados ficam só neste aparelho.</T>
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
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const exportAll = async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('nothing:') && !k.startsWith('nothing:http:'));
    const pairs = await AsyncStorage.multiGet(keys);
    const data = { app: 'NOTHING', version: 1, at: new Date().toISOString(), data: Object.fromEntries(pairs) };
    await Share.share({ message: JSON.stringify(data), title: 'Cópia do NOTHING' });
  };
  const restore = async () => {
    try {
      const j = JSON.parse(text.trim());
      if (j?.app !== 'NOTHING' || typeof j.data !== 'object') throw new Error('formato');
      const pairs = Object.entries(j.data).filter(([k, v]) => k.startsWith('nothing:') && !k.startsWith('nothing:http:') && typeof v === 'string') as [string, string][];
      await AsyncStorage.multiSet(pairs);
      setMsg(`Restaurados ${pairs.length} itens. Feche e volte a abrir o NOTHING para os ver.`);
      setText(''); setConfirm(false);
    } catch {
      setMsg('O texto colado não é uma cópia do NOTHING.');
    }
  };
  return (
    <>
      <SectionTitle>Exportar</SectionTitle>
      <T size={14} muted>Cria uma cópia de preferências, widgets, barra inferior, tarefas e progresso. Pode guardá-la no Drive, enviá-la para si por email ou para outro telefone.</T>
      <Button kind="accent" label="Exportar a configuração" onPress={exportAll} />
      <SectionTitle>Restaurar</SectionTitle>
      <T size={14} muted>Cole aqui o texto de uma cópia. Os itens com o mesmo nome são substituídos.</T>
      <Field value={text} onChangeText={(t) => { setText(t); setConfirm(false); }} placeholder="Cole a cópia aqui" multiline style={{ minHeight: 90 }} />
      {!confirm
        ? <Button kind="ghost" label="Restaurar" disabled={!text.trim()} onPress={() => setConfirm(true)} />
        : <Button kind="accent" label="Confirmar: substituir a configuração" onPress={restore} />}
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

function AboutSettings() {
  return (
    <>
      <UpdateSettings />
      <SectionTitle>Avisos legais</SectionTitle>
      <T size={13} muted>NOTHING, código aberto com licença MIT. A fonte Doto segue a SIL Open Font License 1.1. As fontes de dados e as suas licenças estão listadas no repositório.</T>
      <Row title="Licença e fontes de dados" subtitle="github.com/ruifrcosta/Nothing_to_do_rc" onPress={() => Linking.openURL('https://github.com/ruifrcosta/Nothing_to_do_rc#2-fontes-de-dados')} />
      <InternalAccess />
    </>
  );
}

function AssistantSettings() {
  const llm = useLlm();
  const [voice, setVoice] = useState(false);
  useEffect(() => { load<boolean>('fdaie:voice', false).then(setVoice); }, []);
  const cur = llm.status === 'ready' ? MODELS.find((m) => m.id === llm.id) : null;
  return (
    <>
      <SectionTitle>Modelo no telefone</SectionTitle>
      <T size={14} muted>O FDAIE conversa com um modelo de linguagem que corre no telefone. Nada sai do aparelho.</T>
      {MODELS.map((m) => (
        <Row key={m.id} title={`${m.label}${cur?.id === m.id ? ', em uso' : ''}`} subtitle={m.detail}
          right={llm.status === 'downloading' && llm.id === m.id ? <T size={13} muted>{`${Math.round(llm.progress * 100)}%`}</T> : undefined}
          onPress={() => {
            if (cur?.id === m.id) Alert.alert('Apagar o modelo?', `Liberta ${Math.round(m.bytes / 1e6)} MB. Pode voltar a descarregar quando quiser.`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: () => removeModel(m.id) }]);
            else if (llm.status !== 'downloading') downloadModel(m.id);
          }} />
      ))}
      {llm.status === 'downloading' && <Button kind="ghost" label="Cancelar a descarga" onPress={cancelDownload} />}
      {llm.status === 'error' && <T size={13} muted>{llm.message}</T>}
      <SectionTitle>Voz</SectionTitle>
      <Chips>
        <Chip label="Respostas em voz" active={voice} onPress={() => { setVoice(true); save('fdaie:voice', true); }} />
        <Chip label="Só texto" active={!voice} onPress={() => { setVoice(false); save('fdaie:voice', false); }} />
      </Chips>
      <SectionTitle>Memória</SectionTitle>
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
      {section.id === 'inicio' && <><LauncherSettings /><HomeSettings /></>}
      {section.id === 'bloqueio' && <LockSettings />}
      {section.id === 'notificacoes' && <NotificationSettings />}
      {section.id === 'desempenho' && <PerformanceSettings />}
      {section.id === 'privacidade' && <PrivacySettings />}
      {section.id === 'copia' && <BackupSettings />}
      {section.id === 'assistente' && <AssistantSettings />}
      {section.id === 'sobre' && <AboutSettings />}
    </Screen>
  );
}

export function MiniPlayer() {
  const p = usePlayer();
  const { theme } = useTheme();
  const { go, route } = useNav();
  const insets = useSafeAreaInsets();
  if (!p.track) return null;
  const onHome = route.moduleId === null && route.screen === 'home';
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: (onHome ? DOCK_SPACE : 16) + insets.bottom, maxWidth: 560, alignSelf: 'center' }}>
      <Glass invert strong style={{ borderRadius: 999 }}>
      <Pressable onPress={() => { tap(); go('audio', 'player'); }} accessibilityRole="button" accessibilityLabel="Abrir o leitor" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 999, paddingVertical: 10, paddingLeft: 18, paddingRight: 8, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.playing ? theme.accent : theme.muted }} />
        <View style={{ flex: 1 }}>
          <T size={14} weight="600" numberOfLines={1} style={{ color: theme.onInvert }}>{p.track.title}</T>
          <T size={12} numberOfLines={1} style={{ color: theme.onInvert, opacity: 0.6 }}>{p.buffering ? 'A carregar' : p.error ?? p.track.subtitle}</T>
        </View>
        <Pressable onPress={p.toggle} accessibilityRole="button" accessibilityLabel={p.playing ? 'Pausa' : 'Continuar'} style={{ minWidth: 72, height: 40, borderRadius: 20, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
          <T size={14} weight="700" style={{ color: '#FFFFFF' }}>{p.playing ? 'Pausa' : 'Tocar'}</T>
        </Pressable>
      </Pressable>
      </Glass>
    </View>
  );
}

export function NotFound() {
  return <Screen title="NOTHING"><T>Este ecrã não existe.</T></Screen>;
}

export function resolveScreen(moduleId: string | null, screen: string) {
  if (moduleId === null) return screen === 'search' ? SearchScreen : screen === 'settings' ? SettingsScreen : screen === 'apps' ? AppsScreen : screen === 'central' ? CentralScreen : HomeScreen;
  return getModule(moduleId)?.screens[screen] ?? NotFound;
}
