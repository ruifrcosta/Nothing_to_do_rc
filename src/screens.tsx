import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View, useWindowDimensions } from 'react-native';
import { CentralScreen } from './central';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getModule, getModules } from './core/registry';
import { useNav } from './core/nav';
import { useTheme, type ThemePref } from './core/theme';
import { usePlayer } from './core/player';
import { globalSearch, type GroupedResults } from './core/search';
import { getUsage } from './core/usage';
import { isPreview } from './core/preview';
import { Button, Card, Chip, Chips, Dot, Field, Loading, Row, Screen, SectionTitle, T } from './ui/kit';
import { AppIcon, AppMenu, DOCK_SPACE, Dock, ModuleIcon, useGridColumns, type MenuTarget } from './ui/launcher';
import {
  device, fold, getMono, launcherAvailable, openHomeSettings, openInstalled, setMono, storeName, useInstalledApps, useIsDefaultLauncher,
} from './core/launcher';
import { load, save } from './core/storage';
import { useFadeIn } from './ui/motion';
import { Animated } from 'react-native';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 19 ? 'Boa tarde' : 'Boa noite';
}

function Clock() {
  const { theme } = useTheme();
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  return (
    <Dot size={76} accessibilityLabel={`São ${hh} e ${mm}`}>
      {hh}<Dot size={76} color={theme.accent}>:</Dot>{mm}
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

export function HomeScreen() {
  const { go } = useNav();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const { cols, cell, icon } = useGridColumns();
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  useEffect(() => { getUsage().then((u) => setUsage({ ...u })); }, []);
  const mods = [...getModules()].sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0) || (a.order ?? 99) - (b.order ?? 99));
  const cards = mods.filter((m) => m.HomeCard);
  const cardCols = width > 720 ? 2 : 1;
  const date = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const fade = useFadeIn();
  // Puxar para baixo no topo: lado esquerdo abre as notificações, lado direito o controlo.
  const pull = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 14 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (e, g) => { if (g.dy > 50) go(null, 'central', { tab: g.x0 > width / 2 ? 'controlo' : 'notificacoes' }); },
  })).current;

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Animated.View {...pull.panHandlers} style={[fade, { paddingTop: 12 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Dot size={20} style={{ letterSpacing: 4 }}>NOTHING</Dot>
            <View style={{ flexDirection: 'row' }}>
            <Pressable onPress={() => go(null, 'central')} accessibilityRole="button" accessibilityLabel="Central de notificações e controlo" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 18, gap: 4 }}>{[0, 1].map((i) => <View key={i} style={{ height: 3, borderRadius: 1.5, width: i ? 12 : 18, backgroundColor: theme.ink }} />)}</View>
            </Pressable>
            <Pressable onPress={() => go(null, 'settings')} accessibilityRole="button" accessibilityLabel="Definições" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>
            </Pressable>
            </View>
          </View>
          <Clock />
          <T muted style={{ textTransform: 'capitalize' }}>{greeting()}, {date}</T>
        </Animated.View>

        {isPreview() && (
          <Card>
            <T size={13}>Pré-visualização web. Esta página bloqueia ligações a outros servidores, por isso as fontes em directo aparecem como conteúdo offline. Na app instalada ligam-se normalmente. O assistente e o chat funcionam aqui.</T>
          </Card>
        )}

        <Pressable onPress={() => go(null, 'search')} accessibilityRole="search" accessibilityLabel="Pesquisar em tudo">
          <View pointerEvents="none"><Field placeholder={launcherAvailable() ? 'Pesquisar apps, rádios, livros, lugares' : 'Pesquisar rádios, séries, livros, versículos, lugares'} editable={false} /></View>
        </Pressable>

        <LauncherPrompt />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 }}>
          {mods.slice(0, cols * 3).map((m) => (
            <ModuleIcon key={m.id} m={m} size={icon} width={cell} onLongPress={() => setMenu({ kind: 'module', m })} />
          ))}
        </View>

        <SectionTitle>Para si</SectionTitle>
        <View style={{ flexDirection: cardCols === 2 ? 'row' : 'column', flexWrap: 'wrap', gap: 14 }}>
          {cards.map((m) => {
            const C = m.HomeCard!;
            return <View key={m.id} style={{ width: cardCols === 2 ? '48.5%' : '100%' }}><C /></View>;
          })}
        </View>
        <View style={{ height: DOCK_SPACE }} />
      </Screen>
      <Dock />
      <AppMenu target={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

/** Gaveta: as apps do NOTHING e todas as apps instaladas, com pesquisa. */
export function AppsScreen() {
  const { apps, loading } = useInstalledApps();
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

export function SettingsScreen() {
  const { pref, setPref } = useTheme();
  const opts: [ThemePref, string][] = [['system', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']];
  return (
    <Screen title="Definições">
      <LauncherSettings />
      <SectionTitle>Aparência</SectionTitle>
      <Chips>{opts.map(([v, l]) => <Chip key={v} label={l} active={pref === v} onPress={() => setPref(v)} />)}</Chips>
      <SectionTitle>Fontes e licenças</SectionTitle>
      {getModules().flatMap((m) => m.sources.map((s) => <Row key={m.id + s.name} title={`${m.title}: ${s.name}`} subtitle={s.licence} />))}
      <SectionTitle>Privacidade</SectionTitle>
      <T size={14} muted>Progresso, tarefas, favoritos e preferências ficam guardados só neste aparelho. A localização é usada no momento para o tempo e para lugares próximos, e não é guardada. O chat envia o nome escolhido e as mensagens para o servidor configurado.</T>
      <T size={12} muted>Fonte de pontos: DotoRedondo, licença SIL Open Font License.</T>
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
