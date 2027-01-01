import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerModule } from '@nothing/core/registry';
import { SOLO } from '@nothing/core/solo';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, Field, Row, Screen, SectionTitle, Sheet, T, tap, usePlayerInset, alerta } from '@nothing/ui/componentes';
import { DUR, EASE_OUT, isReduced } from '@nothing/ui/motion';
import { copyText } from '@nothing/native/mail';
import {
  DESKTOP_UA, ENGINES, FIND_CLEAR, HOME, INTERNO, LONG_PRESS, READER, engineById, findScript, hostOf, isSecure, isWeb, toUrl as toUrlWith, type EngineId,
} from '@nothing/services/web/engine';
import { ZOOMS, addVisit, favourites, history, loadTabs, prefs, saveTabs, toggleFavourite } from './store';
import { FavouritesPanel, HistoryPanel, ReaderPanel, SettingsPanel, type Article } from './library';
import { PageScreen } from './page';
import { VideoScreen } from './video';
import { rememberStay, routeUrl, shouldAskLeave } from '@nothing/core/openInside';
import { useAskApp, useOpenInside } from '@nothing/services/ExternalAppSheet';
import { adblockPageScript, webBlocked } from '@nothing/services/adblock/web';
import { registerAdblock } from '@nothing/services/adblock/module';
import './tools';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;
type WebViewRef = { goBack(): void; goForward(): void; reload(): void; stopLoading(): void; injectJavaScript(js: string): void };

/** Converte o que foi escrito num endereço ou numa pesquisa (DuckDuckGo por omissão). Usado por outras apps. */
export function toUrl(input: string) {
  return toUrlWith(input, prefs.get().engine);
}

type Tab = {
  id: string;
  /** Endereço pedido à WebView. Só muda quando a pessoa navega; a página aberta fica em url. */
  src: string;
  url: string;
  title: string;
  private: boolean;
  desktop: boolean;
  key: number;
  back: boolean;
  fwd: boolean;
  loading: boolean;
  progress: number;
  failed: { url: string; desc: string } | null;
};
type Panel = null | 'history' | 'favourites' | 'settings' | 'tabs' | { reader: Article };
type Press = { href: string; text: string; img: string; priv: boolean };

const MAX_LIVE = 3;
let seq = 0;
const newId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;
const makeTab = (src: string, priv = false, desktop = false, title = ''): Tab => ({
  id: newId(), src, url: src, title, private: priv, desktop, key: 0, back: false, fwd: false, loading: src !== HOME, progress: 0, failed: null,
});

// ---------- símbolos de traço fino ----------

function Chevron({ dir, color }: { dir: 'left' | 'right'; color: string }) {
  return <View style={{ width: 10, height: 10, borderColor: color, borderLeftWidth: dir === 'left' ? 1.8 : 0, borderBottomWidth: dir === 'left' ? 1.8 : 0, borderRightWidth: dir === 'right' ? 1.8 : 0, borderTopWidth: dir === 'right' ? 1.8 : 0, transform: [{ rotate: '45deg' }], marginLeft: dir === 'left' ? 4 : -4 }} />;
}
function ShareGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', top: 0, width: 7, height: 7, borderLeftWidth: 1.8, borderTopWidth: 1.8, borderColor: color, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', top: 1, width: 1.8, height: 11, backgroundColor: color }} />
      <View style={{ width: 16, height: 9, borderWidth: 1.8, borderTopWidth: 0, borderColor: color, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }} />
    </View>
  );
}
function TabsGlyph({ color, count }: { color: string; count: number }) {
  return (
    <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.8, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <T size={10} weight="700" style={{ color, lineHeight: 12 }}>{String(Math.min(count, 99))}</T>
    </View>
  );
}
function DotsGlyph({ color }: { color: string }) {
  return <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />)}</View>;
}
function ReloadGlyph({ color }: { color: string }) {
  return <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.6, borderColor: color, borderTopColor: 'transparent', transform: [{ rotate: '45deg' }] }} />;
}
function CrossGlyph({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: 1.6, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', width: size, height: 1.6, backgroundColor: color, transform: [{ rotate: '-45deg' }] }} />
    </View>
  );
}
function Padlock({ color }: { color: string }) {
  return (
    <View style={{ width: 10, height: 13, alignItems: 'center' }} accessibilityLabel="Ligação segura">
      <View style={{ width: 7, height: 6, borderWidth: 1.5, borderBottomWidth: 0, borderColor: color, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
      <View style={{ width: 10, height: 7, borderRadius: 2, backgroundColor: color }} />
    </View>
  );
}

function ToolButton({ label, onPress, onLongPress, disabled, children }: { label: string; onPress: () => void; onLongPress?: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} disabled={disabled}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} hitSlop={4}
      style={({ pressed }) => ({ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.28 : pressed ? 0.55 : 1, transform: [{ scale: pressed && !disabled ? 0.94 : 1 }] })}>
      {children}
    </Pressable>
  );
}

/** Linha de menu: texto à esquerda, valor opcional à direita, separador fino. */
function MenuRow({ label, value, onPress, disabled }: { label: string; value?: string; onPress: () => void; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 50, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}>
      <T size={16} weight="500" style={{ flex: 1 }}>{label}</T>
      {!!value && <T size={14} muted>{value}</T>}
    </Pressable>
  );
}

// ---------- página inicial ----------

function StartPage({ priv, engine, onSearch, onOpen, onPanel }: { priv: boolean; engine: EngineId; onSearch: () => void; onOpen: (url: string) => void; onPanel: (p: 'history' | 'favourites') => void }) {
  const { theme } = useTheme();
  const favs = favourites.use();
  const hist = history.use();
  const removeFav = (url: string, title: string) => alerta('Retirar favorito', `Retirar "${title}" dos favoritos?`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Retirar', style: 'destructive', onPress: () => favourites.set(favourites.get().filter((f) => f.url !== url)) },
  ]);
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
      <Dot size={40} style={{ letterSpacing: -0.5 }} accessibilityRole="header">{priv ? 'Privado' : 'FDAIE'}</Dot>
      {priv && <T size={14} muted>Este separador não guarda histórico, cache nem dados de formulários. Ao abrir um separador privado, as sessões iniciadas nos sites terminam, também nos outros separadores.</T>}
      <Pressable onPress={() => { tap(); onSearch(); }} accessibilityRole="search" accessibilityLabel="Pesquisar ou escrever endereço"
        style={({ pressed }) => ({ minHeight: 52, borderRadius: 26, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
        <T size={15} muted>{`Pesquisar com ${engineById(engine).label} ou escrever endereço`}</T>
      </Pressable>
      <Chips>
        {ENGINES.map((e) => <Chip key={e.id} label={e.label} active={e.id === engine} onPress={() => prefs.set({ ...prefs.get(), engine: e.id })} />)}
      </Chips>

      <SectionTitle action={favs.length > 0 ? <Pressable onPress={() => onPanel('favourites')} accessibilityRole="button" hitSlop={12} style={{ minHeight: 32, justifyContent: 'center' }}><T size={13} weight="600">Ver todos</T></Pressable> : undefined}>Favoritos</SectionTitle>
      {favs.length === 0 ? <T size={14} muted>Sem favoritos. Numa página aberta, toque em Mais e depois em Juntar aos favoritos.</T> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
          {favs.slice(0, 12).map((f) => (
            <Pressable key={f.url} onPress={() => { tap(); onOpen(f.url); }} onLongPress={() => { tap('warn'); removeFav(f.url, f.title); }}
              accessibilityRole="link" accessibilityLabel={f.title} accessibilityHint="Toque longo para retirar dos favoritos"
              style={({ pressed }) => ({ width: '25%', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4, gap: 8, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
                <Dot size={24}>{(f.title || hostOf(f.url)).slice(0, 1).toUpperCase()}</Dot>
              </View>
              <T size={12} numberOfLines={1} style={{ textAlign: 'center' }}>{f.title}</T>
            </Pressable>
          ))}
        </View>
      )}

      {!priv && hist.length > 0 && (
        <>
          <SectionTitle action={<Pressable onPress={() => onPanel('history')} accessibilityRole="button" hitSlop={12} style={{ minHeight: 32, justifyContent: 'center' }}><T size={13} weight="600">Histórico</T></Pressable>}>Recentes</SectionTitle>
          <View>
            {hist.slice(0, 6).map((h) => (
              <Pressable key={h.url} onPress={() => { tap(); onOpen(h.url); }} accessibilityRole="link"
                style={({ pressed }) => ({ paddingVertical: 12, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                <T size={15} numberOfLines={1}>{h.title}</T>
                <T size={12} muted numberOfLines={1}>{hostOf(h.url)}</T>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

// ---------- navegador ----------

function Navegador({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { back, depth, go } = useNav();
  const inside = useOpenInside();
  const askApp = useAskApp();
  const insets = useSafeAreaInsets();
  const playerInset = usePlayerInset();
  const p = prefs.use();
  const favs = favourites.use();

  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [menu, setMenu] = useState(false);
  const [press, setPress] = useState<Press | null>(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [found, setFound] = useState<{ count: number; index: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [atTop, setAtTop] = useState<Record<string, boolean>>({});
  const webs = useRef<Record<string, WebViewRef | null>>({});
  const lru = useRef<string[]>([]);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const switcher = useRef(new Animated.Value(0)).current;
  /** Separador aberto por outra app: o voltar, sem histórico, regressa a essa app. */
  const fromApp = useRef<string | null>(null);

  const tab = tabs.find((t) => t.id === active) ?? tabs[0];
  const atHome = !tab || tab.src === HOME;

  const flash = useCallback((msg: string) => {
    setNote(msg);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 2200);
  }, []);
  useEffect(() => () => { if (noteTimer.current) clearTimeout(noteTimer.current); }, []);

  const touch = (id: string) => { lru.current = [id, ...lru.current.filter((x) => x !== id)].slice(0, 12); };
  const updateTab = useCallback((id: string, patch: Partial<Tab>) => setTabs((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t))), []);

  const openTab = useCallback((src: string, priv = false, activate = true) => {
    const t = makeTab(src, priv);
    setTabs((list) => [...list, t]);
    if (activate) { setActive(t.id); touch(t.id); }
    return t.id;
  }, []);

  // Arranque: repõe os separadores da última vez e abre o endereço pedido por outra app.
  useEffect(() => {
    let live = true;
    loadTabs().then((saved) => {
      if (!live) return;
      const restored = (saved?.tabs ?? []).filter((t) => t && typeof t.url === 'string').slice(0, 20).map((t) => ({ ...makeTab(t.url, false, !!t.desktop, t.title || ''), id: t.id || newId() }));
      let list = restored.length ? restored : [makeTab(HOME)];
      let act = saved?.active && list.some((t) => t.id === saved.active) ? saved.active : list[list.length - 1].id;
      if (params.url) {
        const src = toUrl(String(params.url));
        const cur = list.find((t) => t.id === act);
        if (cur && cur.src === HOME) list = list.map((t) => (t.id === act ? { ...t, src, url: src, loading: true } : t));
        else { const t = makeTab(src); list = [...list, t]; act = t.id; }
        if (depth > 1) fromApp.current = act;
      }
      setTabs(list);
      setActive(act);
      touch(act);
      setReady(true);
    }).catch(() => { const t = makeTab(params.url ? toUrl(String(params.url)) : HOME); setTabs([t]); setActive(t.id); setReady(true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outras apps (por exemplo, as Notícias) abrem artigos aqui com params.url.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (params.url) { const id = openTab(toUrl(String(params.url))); if (depth > 1) fromApp.current = id; }
  }, [params.url, params.nonce, openTab, depth]);

  // Guarda os separadores normais (os privados nunca).
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      const normal = tabs.filter((x) => !x.private);
      saveTabs({ tabs: normal.map((x) => ({ id: x.id, url: x.url, title: x.title, desktop: x.desktop })), active: normal.some((x) => x.id === active) ? active : normal[normal.length - 1]?.id ?? null });
    }, 600);
    return () => clearTimeout(t);
  }, [tabs, active, ready]);

  // Painel de separadores: entrada curta, sem animar em acções repetidas.
  useEffect(() => {
    const show = panel === 'tabs';
    if (isReduced()) { switcher.setValue(show ? 1 : 0); return; }
    Animated.timing(switcher, { toValue: show ? 1 : 0, duration: show ? DUR.enter : DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [panel, switcher]);

  const navigate = (input: string) => {
    if (!tab) return;
    const src = toUrl(input);
    setEditing(false);
    Keyboard.dismiss();
    if (src === HOME) { updateTab(tab.id, { src: HOME, url: HOME, title: '', loading: false, failed: null, back: false, fwd: false }); return; }
    updateTab(tab.id, { src, url: src, failed: null, loading: true, progress: 0, key: src === tab.src ? tab.key + 1 : tab.key });
  };
  const activate = (id: string) => {
    // Um separador que já não estava vivo volta a abrir a página onde ficou.
    const t = tabs.find((x) => x.id === id);
    if (t && t.src !== HOME && id !== tab?.id && !lru.current.slice(0, MAX_LIVE).includes(id)) updateTab(id, { src: t.url, key: t.key + 1, loading: true });
    setActive(id);
    touch(id);
    setPanel(null);
    setFinding(false);
  };
  const closeTab = (id: string) => {
    const rest = tabs.filter((t) => t.id !== id);
    const next = rest.length ? rest : [makeTab(HOME)];
    delete webs.current[id];
    lru.current = lru.current.filter((x) => x !== id);
    setTabs(next);
    if (id === tab?.id || !rest.length) {
      const prevId = lru.current.find((x) => next.some((t) => t.id === x)) ?? next[next.length - 1].id;
      setActive(prevId);
      touch(prevId);
    }
  };
  const closeAll = () => alerta('Fechar separadores', 'Fechar todos os separadores abertos?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Fechar todos', style: 'destructive', onPress: () => { const t = makeTab(HOME); setTabs([t]); setActive(t.id); lru.current = [t.id]; webs.current = {}; setPanel(null); } },
  ]);

  const web = () => (tab ? webs.current[tab.id] : null);
  const share = () => { if (tab && isWeb(tab.url)) Share.share({ message: tab.url, title: tab.title }).catch(() => {}); };
  const copy = async (value: string, label: string) => {
    if (await copyText(value)) { tap('success'); flash(`${label} copiado`); }
    else Share.share({ message: value }).catch(() => {});
  };

  /** Ligações para fora da Web: correio, mapas e chamadas seguem pelo FDAIE; outras apps só com a escolha da pessoa. */
  const openOutside = (target: string) => {
    const t = routeUrl(target);
    if (t.kind === 'app') {
      const host = tab ? hostOf(tab.url) : '';
      if (!shouldAskLeave(host, t.scheme)) return;
      askApp(target, { fallback: t.fallback, onStay: () => { rememberStay(host, t.scheme); if (t.fallback) navigate(t.fallback); } });
      return;
    }
    if (t.kind === 'page') { navigate(t.url); return; }
    if (t.kind !== 'invalid') inside(target);
  };

  const onShouldStart = (req: { url: string; isTopFrame?: boolean }) => {
    const u = req.url;
    if (req.isTopFrame === false) return true;
    // Redireccionamentos para domínios de anúncios (Definições, Bloqueio de anúncios).
    if (webBlocked(u)) return false;
    // Ficheiros (PDF, ZIP, ...) ficam a cargo do gestor de transferências do Android, sem sair do FDAIE.
    if (INTERNO.test(u)) return true;
    openOutside(u);
    return false;
  };

  const onNav = (t: Tab, e: { url: string; title?: string; loading: boolean; canGoBack: boolean; canGoForward: boolean }) => {
    const patch: Partial<Tab> = { back: e.canGoBack, fwd: e.canGoForward, loading: e.loading };
    if (isWeb(e.url)) {
      patch.url = e.url;
      if (e.title && !/^https?:\/\//.test(e.title)) patch.title = e.title;
      if (!e.loading && !t.private) addVisit(e.url, e.title && !/^https?:\/\//.test(e.title) ? e.title : hostOf(e.url));
    }
    if (e.loading && t.id === active && finding) { setFinding(false); setFound(null); }
    updateTab(t.id, patch);
  };

  const onMessage = (t: Tab, raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.type === 'press' && (m.href || m.img)) { tap('warn'); setPress({ href: String(m.href || ''), text: String(m.text || ''), img: String(m.img || ''), priv: t.private }); }
    else if (m?.type === 'reader') {
      const paras: string[] = Array.isArray(m.paras) ? m.paras.map(String) : [];
      if (paras.length < 3) { alerta('Sem artigo nesta página', 'O modo de leitura funciona em páginas com um texto longo, como notícias e artigos.'); return; }
      setPanel({ reader: { title: String(m.title || t.title || ''), byline: String(m.byline || ''), paras, site: String(m.site || hostOf(t.url)), url: String(m.url || t.url) } });
    } else if (m?.type === 'find') setFound({ count: Number(m.count) || 0, index: Number(m.index) || 0 });
  };

  const runFind = (dir: 1 | -1 | 0, value = findText) => { web()?.injectJavaScript(findScript(value, dir)); };
  const closeFind = () => { setFinding(false); setFound(null); setFindText(''); web()?.injectJavaScript(FIND_CLEAR); };

  // Botão voltar do Android: fecha o que estiver por cima e só depois volta na página.
  useBackIntercept(() => {
    if (panel) { setPanel(null); return true; }
    if (editing) { setEditing(false); Keyboard.dismiss(); return true; }
    if (finding) { closeFind(); return true; }
    if (tab && !atHome && tab.back) { updateTab(tab.id, { failed: null }); web()?.goBack(); return true; }
    if (tab && !atHome && !tab.back && fromApp.current === tab.id && depth > 1) { fromApp.current = null; return false; }
    if (tab && !atHome && !tab.back) { navigate(''); return true; }
    return false;
  });

  const isFav = !!tab && favs.some((f) => f.url === tab.url);
  const zi = ZOOMS.indexOf(p.zoom);
  const suggestions = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!editing) return [];
    const pool = [...favourites.get(), ...history.get()];
    const seen = new Set<string>();
    return pool.filter((v) => {
      if (seen.has(v.url)) return false;
      seen.add(v.url);
      return !q || v.title.toLowerCase().includes(q) || v.url.toLowerCase().includes(q);
    }).slice(0, 8);
  }, [text, editing]);

  if (Platform.OS === 'web') {
    return (
      <Screen title="Navegador">
        <Field placeholder="Pesquisar ou escrever endereço" value={text} onChangeText={setText} onSubmitEditing={() => { if (text.trim()) Linking.openURL(toUrl(text)).catch(() => {}); }} returnKeyType="go" accessibilityLabel="Pesquisar ou escrever endereço" />
        <T size="nota" muted>Na Web o endereço abre num separador novo. Separadores, modo privado e bloqueio de anúncios funcionam na app instalada.</T>
        {favs.length > 0 && (
          <>
            <SectionTitle>Favoritos</SectionTitle>
            <Card>
              {favs.slice(0, 12).map((f) => <Row key={f.url} title={f.title} subtitle={hostOf(f.url)} onPress={() => Linking.openURL(f.url).catch(() => {})} />)}
            </Card>
          </>
        )}
      </Screen>
    );
  }

  const live = new Set([...(tab ? [tab.id] : []), ...lru.current.slice(0, MAX_LIVE)]);
  const willSearch = !!text.trim() && toUrl(text) === engineById(p.engine).search(text.trim());
  const startEdit = () => { setText(tab && !atHome ? tab.url : ''); setEditing(true); };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        {/* Páginas: só os separadores recentes ficam vivos; os outros voltam a carregar ao abrir. */}
        <View style={{ flex: 1 }}>
          {tabs.map((t) => {
            const isActive = tab?.id === t.id;
            if (t.src === HOME) return isActive ? (
              <StartPage key={t.id} priv={t.private} engine={p.engine} onSearch={startEdit} onOpen={(u) => navigate(u)} onPanel={(x) => setPanel(x)} />
            ) : null;
            if (!live.has(t.id)) return null;
            return (
              <View key={t.id} style={[StyleSheet.absoluteFill, { opacity: isActive ? 1 : 0 }]} pointerEvents={isActive ? 'auto' : 'none'}
                importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}>
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flex: 1 }} scrollEnabled={false}
                  refreshControl={<RefreshControl refreshing={false} enabled={atTop[t.id] !== false} onRefresh={() => { tap('select'); webs.current[t.id]?.reload(); }} tintColor={theme.accent} colors={[theme.accent]} progressBackgroundColor={theme.card} />}>
                  <WebView
                    key={`${t.id}:${t.key}:${t.desktop ? 'pc' : 'm'}`}
                    ref={(r: WebViewRef | null) => { webs.current[t.id] = r; }}
                    source={{ uri: t.src }}
                    originWhitelist={['*']}
                    onShouldStartLoadWithRequest={onShouldStart}
                    onNavigationStateChange={(e: any) => onNav(t, e)}
                    onLoadProgress={(e: { nativeEvent: { progress: number } }) => updateTab(t.id, { progress: e.nativeEvent.progress })}
                    onMessage={(e: { nativeEvent: { data: string } }) => onMessage(t, e.nativeEvent.data)}
                    onOpenWindow={(e: { nativeEvent: { targetUrl: string } }) => { if (isWeb(e.nativeEvent.targetUrl) && !webBlocked(e.nativeEvent.targetUrl)) openTab(e.nativeEvent.targetUrl, t.private); }}
                    onScroll={(e: { nativeEvent: { contentOffset: { y: number } } }) => {
                      const top = e.nativeEvent.contentOffset.y <= 1;
                      if ((atTop[t.id] !== false) !== top) setAtTop((m) => ({ ...m, [t.id]: top }));
                    }}
                    onError={(e: { nativeEvent: { url?: string; description?: string } }) => updateTab(t.id, { failed: { url: e.nativeEvent.url || t.url, desc: e.nativeEvent.description || '' }, loading: false })}
                    onRenderProcessGone={() => updateTab(t.id, { key: t.key + 1, src: t.url })}
                    renderError={() => <View style={{ flex: 1, backgroundColor: theme.bg }} />}
                    injectedJavaScript={LONG_PRESS}
                    injectedJavaScriptBeforeContentLoaded={adblockPageScript()}
                    javaScriptCanOpenWindowsAutomatically={false}
                    setSupportMultipleWindows
                    incognito={t.private}
                    cacheEnabled={!t.private}
                    saveFormDataDisabled={t.private}
                    userAgent={t.desktop ? DESKTOP_UA : undefined}
                    textZoom={p.zoom}
                    forceDarkOn={theme.mode === 'dark'}
                    allowsFullscreenVideo
                    mediaPlaybackRequiresUserAction
                    downloadingMessage="A transferir o ficheiro"
                    lackPermissionToDownloadMessage="Sem autorização para guardar ficheiros. Autorize nas definições da app e tente de novo."
                    setBuiltInZoomControls
                    setDisplayZoomControls={false}
                    allowsBackForwardNavigationGestures
                    style={{ flex: 1, backgroundColor: theme.bg }}
                  />
                </ScrollView>
                {t.failed && (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, padding: 20, justifyContent: 'center' }]}>
                    <Card>
                      <Dot size={22}>Página indisponível</Dot>
                      <T muted size={14} style={{ marginTop: 8 }}>{`${hostOf(t.failed.url)} não respondeu. Confirme a ligação à Internet e o endereço, e tente de novo.`}</T>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                        <Button label="Tentar de novo" onPress={() => updateTab(t.id, { failed: null, src: t.failed?.url ?? t.url, key: t.key + 1, loading: true })} />
                        <Button kind="ghost" label="Página inicial" onPress={() => navigate('')} />
                      </View>
                    </Card>
                  </View>
                )}
              </View>
            );
          })}

          {/* Sugestões enquanto escreve o endereço. */}
          {editing && (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 4 }}>
                {!!text.trim() && (
                  <Pressable onPress={() => navigate(text)} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                    <T size={15} weight="600" numberOfLines={1}>{willSearch ? `Pesquisar "${text.trim()}"` : `Abrir ${text.trim()}`}</T>
                    <T size={12} muted>{willSearch ? engineById(p.engine).label : 'Endereço'}</T>
                  </Pressable>
                )}
                {suggestions.map((v) => (
                  <Pressable key={v.url} onPress={() => navigate(v.url)} accessibilityRole="link" style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                    <T size={15} numberOfLines={1}>{v.title}</T>
                    <T size={12} muted numberOfLines={1}>{hostOf(v.url)}</T>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {!!note && (
            <View pointerEvents="none" style={{ position: 'absolute', bottom: 12, alignSelf: 'center', backgroundColor: theme.invert, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}>
              <T size={13} weight="600" style={{ color: theme.onInvert }}>{note}</T>
            </View>
          )}
        </View>

        {/* Barra de baixo, ao alcance do polegar. */}
        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg, paddingBottom: (editing ? 8 : insets.bottom) + (editing ? 0 : playerInset), paddingTop: 8 }}>
          {finding && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 8 }}>
              <Field style={{ flex: 1, minHeight: 44 }} value={findText} autoFocus placeholder="Procurar na página" returnKeyType="search" accessibilityLabel="Procurar na página"
                onChangeText={(v) => { setFindText(v); if (v.length >= 2 || !v) runFind(0, v); }} onSubmitEditing={() => runFind(1)} />
              <T size={13} muted style={{ minWidth: 44, textAlign: 'center' }}>{found ? `${found.index} de ${found.count}` : ''}</T>
              <Pressable onPress={() => runFind(-1)} accessibilityRole="button" accessibilityLabel="Ocorrência anterior" hitSlop={6} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '90deg' }] }}>
                <Chevron dir="left" color={theme.ink} />
              </Pressable>
              <Pressable onPress={() => runFind(1)} accessibilityRole="button" accessibilityLabel="Ocorrência seguinte" hitSlop={6} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '90deg' }] }}>
                <Chevron dir="right" color={theme.ink} />
              </Pressable>
              <Pressable onPress={closeFind} accessibilityRole="button" accessibilityLabel="Fechar a procura" hitSlop={6} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <CrossGlyph color={theme.ink} />
              </Pressable>
            </View>
          )}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }}>
            {depth > 1 && !editing && (
              <Pressable onPress={() => { tap('select'); back(); }} accessibilityRole="button" accessibilityLabel="Fechar navegador" hitSlop={6} style={{ width: 36, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <CrossGlyph color={theme.muted} size={13} />
              </Pressable>
            )}
            <View style={{ flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: editing ? theme.ink : theme.line, overflow: 'hidden', justifyContent: 'center' }}>
              {editing ? (
                <TextInput
                  autoFocus
                  value={text}
                  onChangeText={setText}
                  onSubmitEditing={() => navigate(text)}
                  selectTextOnFocus
                  returnKeyType="go"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder={`Pesquisar com ${engineById(p.engine).label} ou escrever endereço`}
                  placeholderTextColor={theme.muted}
                  accessibilityLabel="Endereço"
                  style={{ minHeight: 48, paddingHorizontal: 20, fontSize: 16, color: theme.ink }}
                />
              ) : (
                <Pressable onPress={() => { tap(); startEdit(); }} accessibilityRole="button" accessibilityLabel={atHome ? 'Pesquisar ou escrever endereço' : `Endereço: ${tab?.url ?? ''}. Toque para mudar`}
                  style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, gap: 8 }}>
                  {!atHome && tab && isSecure(tab.url) && <Padlock color={theme.muted} />}
                  {tab?.private && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} accessibilityLabel="Separador privado" />}
                  <T size={15} weight="600" numberOfLines={1} style={{ flex: 1, textAlign: atHome ? 'left' : 'center', color: atHome ? theme.muted : theme.ink }}>
                    {atHome ? 'Pesquisar ou escrever endereço' : hostOf(tab?.url ?? '')}
                  </T>
                  {!atHome && tab && (
                    <Pressable onPress={() => { tap(); if (tab.loading) web()?.stopLoading(); else if (tab.failed) updateTab(tab.id, { failed: null, src: tab.failed.url, key: tab.key + 1, loading: true }); else web()?.reload(); }}
                      accessibilityRole="button" accessibilityLabel={tab.loading ? 'Parar' : 'Recarregar'} hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                      {tab.loading ? <CrossGlyph color={theme.ink} /> : <ReloadGlyph color={theme.ink} />}
                    </Pressable>
                  )}
                </Pressable>
              )}
              {!editing && !atHome && tab?.loading && (
                <View style={{ position: 'absolute', left: 0, bottom: 0, height: 2, width: `${Math.max(0.06, tab.progress) * 100}%`, backgroundColor: theme.accent }}
                  accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(tab.progress * 100) }} />
              )}
            </View>
            {editing && (
              <Pressable onPress={() => { setEditing(false); Keyboard.dismiss(); }} accessibilityRole="button" hitSlop={8} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 }}>
                <T size={15} weight="600">Cancelar</T>
              </Pressable>
            )}
          </View>

          {!editing && (
            <View style={{ flexDirection: 'row', paddingHorizontal: 8, marginTop: 4 }}>
              <ToolButton label="Voltar" disabled={atHome} onPress={() => { if (!tab) return; if (tab.back) { updateTab(tab.id, { failed: null }); web()?.goBack(); } else navigate(''); }}>
                <Chevron dir="left" color={theme.ink} />
              </ToolButton>
              <ToolButton label="Avançar" disabled={atHome || !tab?.fwd} onPress={() => web()?.goForward()}>
                <Chevron dir="right" color={theme.ink} />
              </ToolButton>
              <ToolButton label="Partilhar" disabled={atHome || !tab || !isWeb(tab.url)} onPress={share}>
                <ShareGlyph color={theme.ink} />
              </ToolButton>
              <ToolButton label={`Separadores, ${tabs.length} abertos`} onPress={() => setPanel('tabs')} onLongPress={() => openTab(HOME)}>
                <TabsGlyph color={theme.ink} count={tabs.length} />
              </ToolButton>
              <ToolButton label="Mais opções" onPress={() => setMenu(true)}>
                <DotsGlyph color={theme.ink} />
              </ToolButton>
            </View>
          )}
        </View>
      </View>

      {/* Separadores em grelha. */}
      {panel === 'tabs' && (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, paddingTop: insets.top, opacity: switcher, transform: [{ scale: switcher.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 }}>
            <Dot size={28} style={{ flex: 1 }} accessibilityRole="header">Separadores</Dot>
            <T size={14} muted>{tabs.length === 1 ? '1 aberto' : `${tabs.length} abertos`}</T>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, flexDirection: 'row', flexWrap: 'wrap' }}>
            {tabs.map((t) => {
              const sel = t.id === tab?.id;
              const name = t.src === HOME ? (t.private ? 'Separador privado' : 'Página inicial') : t.title || hostOf(t.url);
              return (
                <View key={t.id} style={{ width: '50%', padding: 8 }}>
                  <Pressable onPress={() => { tap('select'); activate(t.id); }} accessibilityRole="button" accessibilityLabel={`${name}${sel ? ', aberto' : ''}`}
                    style={({ pressed }) => ({ height: 168, borderRadius: 22, padding: 16, backgroundColor: theme.card, borderWidth: sel ? 1.5 : StyleSheet.hairlineWidth, borderColor: sel ? theme.accent : theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                      <T size={13} weight="600" numberOfLines={2} style={{ flex: 1 }}>{name}</T>
                      <Pressable onPress={() => { tap('select'); closeTab(t.id); }} accessibilityRole="button" accessibilityLabel={`Fechar ${name}`} hitSlop={10} style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
                        <CrossGlyph color={theme.muted} size={11} />
                      </Pressable>
                    </View>
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
                        <Dot size={22}>{t.src === HOME ? 'N' : (t.title || hostOf(t.url)).slice(0, 1).toUpperCase()}</Dot>
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {t.private && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
                      <T size={11} muted numberOfLines={1} style={{ flex: 1 }}>{t.src === HOME ? (t.private ? 'Privado' : 'FDAIE') : hostOf(t.url)}</T>
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 12 + playerInset, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <Button label="Novo" onPress={() => { openTab(HOME); setPanel(null); }} style={{ flex: 1 }} />
            <Button kind="ghost" label="Privado" onPress={() => { openTab(HOME, true); setPanel(null); }} style={{ flex: 1 }} />
            <Button kind="ghost" label="Fechar todos" onPress={closeAll} />
          </View>
        </Animated.View>
      )}

      {panel === 'history' && <View style={StyleSheet.absoluteFill}><HistoryPanel open={(u) => { setPanel(null); navigate(u); }} /></View>}
      {panel === 'favourites' && <View style={StyleSheet.absoluteFill}><FavouritesPanel open={(u) => { setPanel(null); navigate(u); }} /></View>}
      {panel === 'settings' && <View style={StyleSheet.absoluteFill}><SettingsPanel /></View>}
      {panel !== null && typeof panel === 'object' && <View style={StyleSheet.absoluteFill}><ReaderPanel article={panel.reader} open={(u) => { setPanel(null); if (u !== tab?.url) navigate(u); }} /></View>}

      {/* Menu. */}
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <View>
          <MenuRow label="Novo separador" onPress={() => { setMenu(false); openTab(HOME); }} />
          <MenuRow label="Novo separador privado" onPress={() => { setMenu(false); openTab(HOME, true); }} />
          {!atHome && tab && isWeb(tab.url) && (
            <>
              <MenuRow label={isFav ? 'Retirar dos favoritos' : 'Juntar aos favoritos'} onPress={() => { const on = toggleFavourite(tab.url, tab.title || hostOf(tab.url)); tap('success'); flash(on ? 'Guardado nos favoritos' : 'Retirado dos favoritos'); setMenu(false); }} />
              <MenuRow label="Modo de leitura" onPress={() => { setMenu(false); web()?.injectJavaScript(READER); }} />
              <MenuRow label="Procurar na página" onPress={() => { setMenu(false); setFinding(true); }} />
              <MenuRow label="Versão para computador" value={tab.desktop ? 'Ligada' : 'Desligada'} onPress={() => { updateTab(tab.id, { desktop: !tab.desktop, src: tab.url, key: tab.key + 1, loading: true }); setMenu(false); }} />
              <MenuRow label="Copiar endereço" onPress={() => { setMenu(false); copy(tab.url, 'Endereço'); }} />
            </>
          )}
          <MenuRow label="Favoritos" onPress={() => { setMenu(false); setPanel('favourites'); }} />
          <MenuRow label="Histórico" onPress={() => { setMenu(false); setPanel('history'); }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <T size={16} weight="500" style={{ flex: 1 }}>Tamanho do texto</T>
            <Pressable onPress={() => { if (zi > 0) { tap('select'); prefs.set({ ...p, zoom: ZOOMS[zi - 1] }); } }} accessibilityRole="button" accessibilityLabel="Diminuir texto" hitSlop={6}
              style={{ width: 44, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', opacity: zi > 0 ? 1 : 0.35 }}>
              <T size={14} weight="700">A-</T>
            </Pressable>
            <T size={14} muted style={{ width: 48, textAlign: 'center' }}>{`${p.zoom}%`}</T>
            <Pressable onPress={() => { if (zi < ZOOMS.length - 1) { tap('select'); prefs.set({ ...p, zoom: ZOOMS[zi + 1] }); } }} accessibilityRole="button" accessibilityLabel="Aumentar texto" hitSlop={6}
              style={{ width: 44, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', opacity: zi < ZOOMS.length - 1 ? 1 : 0.35 }}>
              <T size={17} weight="700">A+</T>
            </Pressable>
          </View>
          <MenuRow label="Definições do navegador" onPress={() => { setMenu(false); setPanel('settings'); }} />
          {!!SOLO && <MenuRow label="Definições da app" onPress={() => { setMenu(false); go(null, 'settings'); }} />}
        </View>
      </Sheet>

      {/* Toque longo numa ligação ou imagem. */}
      <Sheet visible={!!press} onClose={() => setPress(null)}>
        {press && (
          <View>
            <T size={13} muted numberOfLines={2} style={{ marginBottom: 4 }}>{press.text || press.href || press.img}</T>
            {!!press.href && (
              <>
                <MenuRow label="Abrir em separador novo" onPress={() => { const u = press.href; setPress(null); openTab(u, press.priv, false); flash('Aberto em separador novo'); }} />
                {!press.priv && <MenuRow label="Abrir em separador privado" onPress={() => { const u = press.href; setPress(null); openTab(u, true); }} />}
                <MenuRow label="Copiar ligação" onPress={() => { const u = press.href; setPress(null); copy(u, 'Endereço'); }} />
                <MenuRow label="Partilhar ligação" onPress={() => { const u = press.href; setPress(null); Share.share({ message: u }).catch(() => {}); }} />
              </>
            )}
            {!!press.img && isWeb(press.img) && (
              <>
                <MenuRow label="Abrir imagem em separador novo" onPress={() => { const u = press.img; setPress(null); openTab(u, press.priv); }} />
                <MenuRow label="Partilhar imagem" onPress={() => { const u = press.img; setPress(null); Share.share({ message: u }).catch(() => {}); }} />
              </>
            )}
          </View>
        )}
      </Sheet>
    </KeyboardAvoidingView>
  );
}

registerModule({
  id: 'browser',
  en: { title: "Browser", tagline: "FDAIE browser with private search" },
  title: 'Navegador',
  glyph: 'W',
  tagline: 'Navegador FDAIE com pesquisa privada',
  order: 12,
  screens: { index: Navegador, pagina: PageScreen, video: VideoScreen },
  search: async (q) => [{ id: `web:${q}`, moduleId: 'browser', title: `Pesquisar "${q}" na Web`, subtitle: engineById(prefs.get().engine).label, screen: 'index', params: { url: q } }],
  sources: [
    { name: 'DuckDuckGo', url: 'https://duckduckgo.com', licence: 'Motor de pesquisa por omissão; cada site tem os seus termos' },
    { name: 'Google, Bing, Startpage e Ecosia', url: 'https://www.startpage.com', licence: 'Motores de pesquisa à escolha; cada um tem os seus termos' },
  ],
});

// O ecrã do bloqueio de anúncios vem com o Navegador: a app autónoma mantém o DNS local (plugins/withSolo.js).
registerAdblock();
