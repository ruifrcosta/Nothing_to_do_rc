import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, PanResponder, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { CentralScreen } from './central';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getModule, getModules } from './core/registry';
import { useNav } from './core/nav';
import { useTheme, type ThemePref } from './core/theme';
import { usePlayer } from './core/player';
import { globalSearch, type GroupedResults } from './core/search';
import { Ponto } from '../modules/ponto';
import { WidgetGrid } from './home/widgets';
import { checkUpdate, currentVersion, lockEnabled, refreshLockScreen, setLockEnabled, useInstaller, useUpdate } from './core/system';
import { clearUsage, learningEnabled, scoreNow, setLearning } from './core/usage';
import { isPreview } from './core/preview';
import { Button, Card, Chip, Chips, Dot, Field, Loading, Row, Screen, SectionTitle, T } from './ui/kit';
import { AppIcon, AppMenu, DOCK_SPACE, Dock, ModuleIcon, useGridColumns, type MenuTarget } from './ui/launcher';
import {
  device, fold, getMono, launcherAvailable, openHomeSettings, openInstalled, setMono, setPrefs, storeName, toggleHidden,
  useInstalledApps, useIsDefaultLauncher, usePrefs, type HomeStyle,
} from './core/launcher';
import { load, save } from './core/storage';
import { useFadeIn } from './ui/motion';
import { Animated } from 'react-native';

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
  const isDefault = useIsDefaultLauncher();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => { load('launcher:promptDismissed', false).then(setDismissed); }, []);
  if (!launcherAvailable() || isDefault || dismissed) return null;
  return (
    <Card>
      <Dot size={20}>Ecrã inicial</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>Use o NOTHING como ecrã inicial: o botão de início do telefone passa a abrir esta página, com as suas apps e as do NOTHING. O Android pede que o escolha na lista.</T>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <View style={{ flex: 1 }}><Button kind="accent" label="Escolher" onPress={() => openHomeSettings()} /></View>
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
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} accessibilityLabel="Fechar" />
      <View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 36, gap: 10, maxWidth: 560, alignSelf: 'center', width: '100%' }}>
        <Dot size={22}>Estilo do ecrã</Dot>
        {STYLES.map((st) => (
          <Row key={st.id} title={st.label} subtitle={st.desc} right={prefs.style === st.id ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} /> : undefined} onPress={() => { setPrefs({ style: st.id }); onClose(); }} />
        ))}
      </View>
    </Modal>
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
      {items.map((it) => <AppIcon key={it.key} label={it.label} glyph={it.glyph} image={it.image} accent={it.accent} size={icon} width={cell} showLabel={labels} onPress={it.open} onLongPress={() => onMenu(it.menu)} />)}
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

export function HomeScreen() {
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
    return (
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: DOCK_SPACE + insets.bottom + 20, gap: 16 }} showsVerticalScrollIndicator={false}>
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
          <LauncherPrompt />
          <UpdateBanner />
          <WidgetGrid onOpenMenu={() => setPicker(true)} />
        </ScrollView>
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
  const { go } = useNav();
  const [q, setQ] = useState('');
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

function SystemSettings() {
  const [lock, setLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const v = currentVersion();
  useEffect(() => { lockEnabled().then(setLock); }, []);
  if (!Ponto) return null;
  return (
    <>
      <SectionTitle>Ecrã de bloqueio</SectionTitle>
      <T size={14} muted>O NOTHING desenha o fundo do bloqueio com a semana, a agenda, o tempo e a frase do dia, e refaz-o quando a informação muda. O relógio, o PIN e a impressão digital continuam a ser os do Android.</T>
      <Chips>
        <Chip label="Dinâmico" active={lock} onPress={async () => { setLock(true); setBusy(true); await setLockEnabled(true); setBusy(false); setMsg('Fundo do bloqueio aplicado.'); }} />
        <Chip label="Desligado" active={!lock} onPress={() => { setLock(false); setLockEnabled(false); setMsg('O fundo actual fica até escolher outro.'); }} />
      </Chips>
      {lock && <Button kind="ghost" label={busy ? 'A aplicar' : 'Actualizar agora'} onPress={async () => { setBusy(true); const ok = await refreshLockScreen(true); setBusy(false); setMsg(ok ? 'Fundo do bloqueio actualizado.' : 'O Android não deixou mudar o fundo do bloqueio.'); }} />}
      <T size={14} muted>Fundo animado: relógio em pontos, semana e bateria, redesenhado a cada minuto. Nos aparelhos que o permitem, o Android deixa aplicá-lo também ao bloqueio.</T>
      <Button kind="ghost" label="Escolher o fundo animado" onPress={() => Ponto?.openLiveWallpaper()} />
      {msg && <T size={13} muted>{msg}</T>}
      <SectionTitle>Actualizações</SectionTitle>
      <T size={14} muted>{v ? `Versão instalada: ${v.name} (${v.code}).` : ''} O NOTHING verifica as versões novas ao abrir e mostra um aviso no ecrã inicial.</T>
      <Button kind="ghost" label="Procurar actualização" onPress={async () => { try { const u = await checkUpdate(true); setMsg(u ? `Versão ${u.version} disponível no ecrã inicial.` : 'Já tem a versão mais recente.'); } catch { setMsg('Sem ligação ao servidor de versões.'); } }} />
    </>
  );
}

function HomeSettings() {
  const prefs = usePrefs();
  const [learn, setLearn] = useState(true);
  useEffect(() => { learningEnabled().then(setLearn); }, []);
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
      <SectionTitle>Aprendizagem no aparelho</SectionTitle>
      <T size={14} muted>O NOTHING conta as apps que abre e a que horas, para sugerir a app certa no estilo Inteligente. Os dados ficam só neste aparelho.</T>
      <Chips>
        <Chip label="Ligada" active={learn} onPress={() => { setLearn(true); setLearning(true); }} />
        <Chip label="Desligada" active={!learn} onPress={() => { setLearn(false); setLearning(false); }} />
      </Chips>
      <Button kind="ghost" label="Apagar o que foi aprendido" onPress={() => clearUsage()} />
    </>
  );
}

function LauncherSettings() {
  const isDefault = useIsDefaultLauncher();
  const [mono, setMonoState] = useState(true);
  useEffect(() => { getMono().then(setMonoState); }, []);
  if (!launcherAvailable()) return null;
  const d = device();
  const choose = (v: boolean) => { setMonoState(v); setMono(v); };
  return (
    <>
      <SectionTitle>Ecrã inicial</SectionTitle>
      <Row title={isDefault ? 'O NOTHING é o ecrã inicial' : 'O NOTHING não é o ecrã inicial'} subtitle="Tocar para escolher na lista do Android" onPress={() => openHomeSettings()} />
      <T size={14} muted>Ícones das apps</T>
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

export function SettingsScreen() {
  const { pref, setPref } = useTheme();
  const opts: [ThemePref, string][] = [['system', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']];
  return (
    <Screen title="Definições">
      <LauncherSettings />
      <HomeSettings />
      <SystemSettings />
      <SectionTitle>Aparência</SectionTitle>
      <Chips>{opts.map(([v, l]) => <Chip key={v} label={l} active={pref === v} onPress={() => setPref(v)} />)}</Chips>
      <SectionTitle>Fontes e licenças</SectionTitle>
      {getModules().flatMap((m) => m.sources.map((s) => <Row key={m.id + s.name} title={`${m.title}: ${s.name}`} subtitle={s.licence} />))}
      <SectionTitle>Privacidade</SectionTitle>
      <T size={14} muted>Progresso, tarefas, favoritos e preferências ficam guardados só neste aparelho. A localização é usada no momento para o tempo e para lugares próximos, e não é guardada. O chat envia o nome escolhido e as mensagens para o servidor configurado.</T>
      <T size={12} muted>Fonte de pontos: DotoRedondo, licença SIL Open Font License.</T>
      <InternalAccess />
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
      <Pressable onPress={() => go('audio', 'player')} accessibilityRole="button" accessibilityLabel="Abrir o leitor" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.invert, borderRadius: 999, paddingVertical: 10, paddingLeft: 18, paddingRight: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.playing ? theme.accent : theme.muted }} />
        <View style={{ flex: 1 }}>
          <T size={14} weight="600" numberOfLines={1} style={{ color: theme.onInvert }}>{p.track.title}</T>
          <T size={12} numberOfLines={1} style={{ color: theme.onInvert, opacity: 0.6 }}>{p.buffering ? 'A carregar' : p.error ?? p.track.subtitle}</T>
        </View>
        <Pressable onPress={p.toggle} accessibilityRole="button" accessibilityLabel={p.playing ? 'Pausa' : 'Continuar'} style={{ minWidth: 72, height: 40, borderRadius: 20, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
          <T size={14} weight="700" style={{ color: '#FFFFFF' }}>{p.playing ? 'Pausa' : 'Tocar'}</T>
        </Pressable>
      </Pressable>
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
