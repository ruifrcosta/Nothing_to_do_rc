import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { getModule, getModules } from './core/registry';
import { useNav } from './core/nav';
import { useTheme, type ThemePref } from './core/theme';
import { usePlayer } from './core/player';
import { globalSearch, type GroupedResults } from './core/search';
import { getUsage } from './core/usage';
import { isPreview } from './core/preview';
import { Card, Chip, Chips, Dot, Field, Loading, Row, Screen, SectionTitle, T } from './ui/kit';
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

export function HomeScreen() {
  const { go } = useNav();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const [usage, setUsage] = useState<Record<string, number>>({});
  useEffect(() => { getUsage().then((u) => setUsage({ ...u })); }, []);
  const mods = [...getModules()].sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0) || (a.order ?? 99) - (b.order ?? 99));
  const cards = mods.filter((m) => m.HomeCard);
  const cols = width > 720 ? 2 : 1;
  const date = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const fade = useFadeIn();

  return (
    <Screen>
      <Animated.View style={[fade, { paddingTop: 12 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Dot size={20} style={{ letterSpacing: 4 }}>NOTHING</Dot>
          <Pressable onPress={() => go(null, 'settings')} accessibilityRole="button" accessibilityLabel="Definições" hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === 2 ? theme.accent : theme.ink }} />)}</View>
          </Pressable>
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
        <View pointerEvents="none"><Field placeholder="Pesquisar rádios, séries, livros, versículos, lugares" editable={false} /></View>
      </Pressable>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {mods.map((m) => (
          <Pressable key={m.id} onPress={() => go(m.id)} accessibilityRole="button" accessibilityLabel={m.title} style={({ pressed }) => ({ width: cols === 2 ? '18.5%' : '30.8%', minWidth: 92, flexGrow: 1, aspectRatio: 1.15, borderRadius: 20, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line, padding: 14, justifyContent: 'space-between', opacity: pressed ? 0.7 : 1 })}>
            <Dot size={30} color={m.id === 'assistant' ? theme.accent : theme.ink}>{m.glyph}</Dot>
            <T size={13} weight="600" numberOfLines={1}>{m.title}</T>
          </Pressable>
        ))}
      </View>

      <SectionTitle>Para si</SectionTitle>
      <View style={{ flexDirection: cols === 2 ? 'row' : 'column', flexWrap: 'wrap', gap: 14 }}>
        {cards.map((m) => {
          const C = m.HomeCard!;
          return <View key={m.id} style={{ width: cols === 2 ? '48.5%' : '100%' }}><C /></View>;
        })}
      </View>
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

  return (
    <Screen title="Pesquisar">
      <Field autoFocus placeholder="O que procura?" value={q} onChangeText={setQ} returnKeyType="search" accessibilityLabel="Pesquisa global" />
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

export function SettingsScreen() {
  const { pref, setPref } = useTheme();
  const opts: [ThemePref, string][] = [['system', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']];
  return (
    <Screen title="Definições">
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
  const { go } = useNav();
  if (!p.track) return null;
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 16, maxWidth: 560, alignSelf: 'center' }}>
      <Pressable onPress={() => go('music')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.invert, borderRadius: 999, paddingVertical: 10, paddingLeft: 18, paddingRight: 8 }}>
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
  if (moduleId === null) return screen === 'search' ? SearchScreen : screen === 'settings' ? SettingsScreen : HomeScreen;
  return getModule(moduleId)?.screens[screen] ?? NotFound;
}
