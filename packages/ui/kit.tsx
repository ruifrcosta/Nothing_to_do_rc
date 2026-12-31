import React, { useRef } from 'react';
import {
  Animated, Image, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputInstance, type TextProps, type TextStyle, type ViewStyle, useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '@nothing/core/player';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, type Theme } from '@nothing/core/theme';
import { estiloLetra } from '@nothing/core/temas/tokens';
import { withAlpha } from '@nothing/core/temas/cor';
import { runBackInterceptors, useNav } from '@nothing/core/nav';
import type { Source } from '@nothing/core/useResource';
import { DUR, EASE_OUT, SPRING, isReduced, rubberband, useCountUp, useFadeIn, useHeroFade, usePressScale, useStagger } from './motion';
import { BlurView } from 'expo-blur';
import { Modal, PanResponder } from 'react-native';
import { MODULE_ICONS, HairIcon, hasHairline } from './icons';
import { getModule } from '@nothing/core/registry';
import { load } from '@nothing/core/storage';
import { SOLO, soloRoot } from '@nothing/core/solo';

/** Vibração curta ao tocar, como nos sistemas Android recentes. Pode ser desligada nas Definições. */
let hapticsOn = true;
load<boolean>('haptics', true).then((v) => { hapticsOn = v; });
export function setHaptics(v: boolean) { hapticsOn = v; }
export function tap(kind: 'light' | 'select' | 'success' | 'warn' = 'light') {
  if (!hapticsOn || Platform.OS === 'web') return;
  try {
    if (kind === 'select') Haptics.selectionAsync();
    else if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (kind === 'warn') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {}
}
const withTap = (f?: () => void, kind: Parameters<typeof tap>[0] = 'light') => (f ? () => { tap(kind); f(); } : undefined);

/** Alvo da desfocagem no Android: o conteúdo das apps fica dentro dele (ver App.tsx). */
export const blurTarget = React.createRef<View>();
let blurOn = true;
load<boolean>('blur', true).then((v) => { blurOn = v; });
export function setBlur(v: boolean) { blurOn = v; }

function alpha(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Material translúcido (vidro): desfoca o que está por trás, com uma camada da cor do tema por cima
 * e um fio claro no topo, como a luz a bater no material. Superfícies maiores ficam mais espessas.
 * Sem desfocagem (Android antigo, menos movimento ou desligada), fica uma cor sólida quase opaca.
 */
/**
 * No Android, uma desfocagem só pode ficar fora do alvo que desfoca (BlurTargetView do App.tsx): uma
 * desfocagem dentro do próprio alvo faz o Android desenhar o alvo dentro de si mesmo, sem fim, e a app fecha
 * com um erro nativo no desenho (SIGSEGV em RenderNode::prepareTreeImpl). Por isso o vidro só desfoca quando
 * se sabe que está fora do alvo: prop outside ou este contexto. Dentro das apps e do ecrã inicial fica uma cor
 * quase opaca, igual à de quem desliga a desfocagem.
 */
export const BlurOutside = React.createContext(false);

export function Glass({ children, style, strong = false, invert = false, outside = false }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; strong?: boolean; invert?: boolean; outside?: boolean }) {
  const { theme } = useTheme();
  const dark = invert ? theme.mode === 'light' : theme.mode === 'dark';
  // Sobre a imagem de fundo o tema do início tem fundo transparente: o vidro usa então a cor base do modo.
  const raw = invert ? theme.invert : theme.bg;
  const base = raw.startsWith('#') ? raw : dark ? '#111111' : '#FFFFFF';
  const outsideCtx = React.useContext(BlurOutside);
  const use = blurOn && !isReduced() && Platform.OS !== 'web' && (Platform.OS !== 'android' || outside || outsideCtx);
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      {use && (
        <BlurView style={StyleSheet.absoluteFill} intensity={strong ? 80 : 55} tint={dark ? 'dark' : 'light'}
          blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget as any} blurReductionFactor={4} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(base, use ? (strong ? 0.72 : 0.6) : 0.96) }]} />
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: dark ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.9)' }} />
      {children}
    </View>
  );
}

/**
 * Folha inferior partilhada: o fundo escurece em 200 ms, a folha sobe com uma mola sem ressalto
 * a partir de baixo (o mesmo caminho por onde sai), e pode ser arrastada para baixo para fechar.
 * Um gesto rápido chega para fechar, sem ter de passar de um limite. Para cima, resiste.
 */
/*
 * Interface ocupada: folhas abertas e superfícies que se registam (gaveta). Perguntas que aparecem sozinhas
 * (relatórios de erros, novidades) esperam que a pessoa não esteja a meio de outra coisa.
 */
const busy = new Set<string>();
let sheetSeq = 0;
/** Marca ou desmarca uma superfície como aberta (por exemplo, a gaveta). */
export function setUiBusy(key: string, on: boolean) { if (on) busy.add(key); else busy.delete(key); }
/** Há uma folha ou outra superfície aberta por cima do ecrã. */
export function uiBusy() { return busy.size > 0; }

export function Sheet({ visible, onClose, children, style, maxWidth = 560 }: { visible: boolean; onClose: () => void; children: React.ReactNode; style?: StyleProp<ViewStyle>; maxWidth?: number }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = React.useState(visible);
  const last = useRef(children);
  if (visible) last.current = children;
  const y = useRef(new Animated.Value(600)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;
  const busyKey = useRef(`folha:${++sheetSeq}`).current;
  React.useEffect(() => { setUiBusy(busyKey, mounted); return () => setUiBusy(busyKey, false); }, [busyKey, mounted]);
  React.useEffect(() => {
    if (visible) {
      setMounted(true);
      if (isReduced()) { y.setValue(0); fade.setValue(1); return; }
      y.setValue(420);
      Animated.parallel([
        Animated.spring(y, { toValue: 0, ...SPRING.sheet, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: DUR.exit, easing: EASE_OUT, useNativeDriver: true }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(y, { toValue: 520, duration: isReduced() ? 0 : DUR.exit, easing: EASE_OUT, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: isReduced() ? 0 : DUR.exit, easing: EASE_OUT, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
    onPanResponderMove: (_, g) => y.setValue(g.dy >= 0 ? g.dy : rubberband(g.dy, 400)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 120 || g.vy > 0.5) { tap('select'); close.current(); }
      else Animated.spring(y, { toValue: 0, velocity: g.vy, ...SPRING.flick, useNativeDriver: true }).start();
    },
  })).current;
  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)', opacity: fade }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Fechar" />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignSelf: 'center', width: '100%', maxWidth, maxHeight: '88%', transform: [{ translateY: y }] }}>
        <View style={[{ backgroundColor: theme.bg, borderTopLeftRadius: theme.r.xl, borderTopRightRadius: theme.r.xl, paddingHorizontal: 24, paddingBottom: 24 + insets.bottom, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }, style]}>
          <View {...pan.panHandlers} style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 8, marginHorizontal: -24 }} accessibilityLabel="Arrastar para fechar">
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.line }} />
          </View>
          <Gutter.Provider value={24}>{last.current}</Gutter.Provider>
        </View>
      </Animated.View>
    </Modal>
  );
}

/** Espaço que o leitor flutuante ocupa no fundo do ecrã, para não tapar botões nem listas. */
export function usePlayerInset() {
  const p = usePlayer();
  return p.track ? 76 : 0;
}

/**
 * Letra do tema para um texto: com uma letra incluída, usa o ficheiro negrito em vez de engrossar a letra.
 * Um estilo com fontFamily próprio (serifada, monoespaçada) fica como está.
 */
export function useLetra(weight?: TextStyle['fontWeight'], style?: StyleProp<TextStyle>): TextStyle | null {
  const { theme } = useTheme();
  if (!theme.font) return null;
  const flat = (style ? StyleSheet.flatten(style) : null) as TextStyle | null;
  if (flat?.fontFamily) return null;
  return estiloLetra(theme, (weight ?? flat?.fontWeight) as string | undefined) as TextStyle;
}

export function T({ style, muted, size = 16, weight, ...p }: TextProps & { muted?: boolean; size?: number; weight?: TextStyle['fontWeight'] }) {
  const { theme } = useTheme();
  const letra = useLetra(weight, style);
  return <Text {...p} style={[{ color: muted ? theme.muted : theme.ink, fontSize: size, lineHeight: Math.round(size * 1.45), fontWeight: weight }, style, letra]} />;
}

/** Títulos na fonte de pontos. */
export function Dot({ style, size = 34, color, ...p }: TextProps & { size?: number; color?: string }) {
  const { theme } = useTheme();
  // Títulos em pontos, em letra grotesca ou na do sistema (em negrito), conforme o tema.
  return <Text {...p} style={[{ fontFamily: theme.dot, fontWeight: theme.dot ? undefined : '700', color: color ?? theme.ink, fontSize: size, lineHeight: Math.round(size * (theme.dotIsMatrix ? 1.08 : 1.18)), letterSpacing: theme.dotSpacing }, style]} />;
}

const InCard = React.createContext(false);
/**
 * Margem lateral do contentor (20 no corpo do Screen, 24 nas folhas). As filas de Chips usam-na para rolar até à
 * beira do ecrã em vez de serem cortadas a 20 px da margem.
 */
const Gutter = React.createContext(0);
/** Posição de uma Row dentro de um cartão: a última não desenha o separador de baixo. */
const RowPos = React.createContext<'mid' | 'last' | null>(null);

/** Filhos de um cartão, com fragmentos desfeitos, para saber qual é a última linha. */
function flatChildren(children: React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  React.Children.toArray(children).forEach((c) => {
    if (React.isValidElement(c) && c.type === React.Fragment) out.push(...flatChildren((c.props as { children?: React.ReactNode }).children));
    else out.push(c);
  });
  return out;
}

/**
 * Tamanho do título grande para caber numa linha: a letra em pontos é larga e um título como "Antes de começar"
 * ficava cortado a meio. Desce de 38 até 26 conforme o comprimento; abaixo disso passa a duas linhas.
 */
export function titleSize(title: string, available: number, max = 38, min = 26) {
  const perChar = 0.62;
  const fit = Math.floor(available / Math.max(1, title.length * perChar));
  return Math.max(min, Math.min(max, fit));
}

/** Ícone da app em pontos, pintado com as cores do tema. */
export function AppMark({ id, size = 28 }: { id?: string | null; size?: number }) {
  const { theme } = useTheme();
  const icon = id ? MODULE_ICONS[id] : undefined;
  // Estilo dos ícones do tema: traço fino (com a espessura do tema), cheios (traço sobre um disco) ou em pontos.
  const traco = theme.stroke >= 2 ? 2.2 : theme.stroke < 1 ? 1 : undefined;
  if (id && hasHairline(id) && !(theme.icons === 'pontos' && icon)) {
    if (theme.icons === 'cheio') {
      return (
        <View style={{ width: size, height: size, borderRadius: theme.rad(size / 2), backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}>
          <HairIcon id={id} size={size * 0.68} color={theme.onInvert} accent={theme.accent} stroke={traco} />
        </View>
      );
    }
    return <HairIcon id={id} size={size} color={theme.ink} accent={theme.accent} stroke={traco} />;
  }
  if (!icon) return null;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={icon.base} style={{ position: 'absolute', width: size, height: size, tintColor: theme.ink }} />
      <Image source={icon.accent} style={{ position: 'absolute', width: size, height: size, tintColor: theme.accent }} />
    </View>
  );
}

/**
 * Ecrã das apps do NOTHING: barra com voltar e acções, título grande em pontos com o ícone da app
 * (como nas apps de sistema do Android), e conteúdo com margens e espaçamento iguais em todo o lado.
 */
/** Três linhas com um ponto cada (comandos de ajuste): símbolo das Definições. */
function SettingsGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 16, gap: 3.5 }}>
      {[10, 4, 8].map((x, i) => (
        <View key={i} style={{ height: 1.5, borderRadius: 1, backgroundColor: color, justifyContent: 'center' }}>
          <View style={{ position: 'absolute', left: x - 2, width: 5, height: 5, borderRadius: 2.5, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

/** true no ecrã principal de uma app autónoma (a primeira app do pacote, na raiz da pilha). */
export function useSoloHome() {
  const { depth, route } = useNav();
  return !!SOLO && route.moduleId !== null && route.screen === 'index' && route.moduleId === soloRoot() && depth <= 2;
}

/**
 * Botão das Definições de uma app autónoma, que não tem as Definições do launcher. Só aparece no ecrã principal
 * da app autónoma; no launcher não desenha nada. Os ecrãs com cabeçalho próprio põem-no no cabeçalho.
 */
export function SoloSettingsButton() {
  const { theme } = useTheme();
  const { go } = useNav();
  if (!useSoloHome()) return null;
  return (
    <Pressable onPress={() => { tap('select'); go(null, 'settings'); }} accessibilityRole="button" accessibilityLabel="Definições da app" hitSlop={12}
      style={({ pressed }) => [s.round, { backgroundColor: theme.card, borderColor: theme.line, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <SettingsGlyph color={theme.ink} />
    </Pressable>
  );
}

/** Botão voltar redondo do cabeçalho (ou as Definições, no ecrã principal de uma app autónoma). */
function BackSlot() {
  const { theme } = useTheme();
  const { depth, back } = useNav();
  const soloHome = useSoloHome();
  if (soloHome) return <SoloSettingsButton />;
  if (depth <= 1) return <View style={{ width: 44 }} />;
  return (
    <Pressable onPress={() => { tap('select'); if (!runBackInterceptors()) back(); }} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12} style={({ pressed }) => [s.round, { backgroundColor: theme.card, borderColor: theme.line, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginLeft: 4 }} />
    </Pressable>
  );
}

/**
 * Barra de cima para ecrãs com rolagem própria (Notas, Tarefas): voltar à esquerda e acções à direita, igual à do
 * Screen, para que todas as apps abram com o mesmo cabeçalho.
 */
export function ScreenBar({ right }: { right?: React.ReactNode }) {
  return (
    <View style={s.header}>
      <BackSlot />
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 44, justifyContent: 'flex-end' }}>{right}</View>
    </View>
  );
}

/** Título grande da app (ícone e nome em pontos) com a linha de apoio por baixo, igual ao do Screen. */
export function BigTitle({ title, subtitle, moduleId }: { title: string; subtitle?: string; moduleId?: string | null }) {
  const { route } = useNav();
  const { width } = useWindowDimensions();
  const id = moduleId ?? route.moduleId;
  return (
    <View style={{ gap: 6, paddingTop: 4, paddingBottom: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppMark id={id} size={30} />
        <Dot size={titleSize(title, width - 82)} numberOfLines={2} style={{ flex: 1 }} accessibilityRole="header">{title}</Dot>
      </View>
      {!!subtitle && <T muted size={14}>{subtitle}</T>}
    </View>
  );
}

export function Screen({ title, children, right, scroll = true, padded = true, subtitle, onRefresh, refreshing = false, scrollRef }: { title?: string; children: React.ReactNode; right?: React.ReactNode; scroll?: boolean; padded?: boolean; subtitle?: string; onRefresh?: () => void; refreshing?: boolean; scrollRef?: React.Ref<any> }) {
  const { theme } = useTheme();
  const { route } = useNav();
  const insets = useSafeAreaInsets();
  const fade = useFadeIn();
  const inset = usePlayerInset();
  const { width: winW } = useWindowDimensions();
  const isAppHome = route.moduleId !== null && route.screen === 'index';
  const big = title !== undefined && scroll && isAppHome;
  // App autónoma, no ecrã principal: BackSlot mostra as Definições da app em vez de voltar.
  const bar = title !== undefined && (
    <View style={s.header}>
      <BackSlot />
      {big ? <View style={{ flex: 1 }} /> : <Dot size={20} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</Dot>}
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
  const head = big && (
    <Animated.View style={[fade, { paddingHorizontal: padded ? 20 : 0, paddingTop: 4, paddingBottom: 6, gap: 6 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppMark id={route.moduleId} size={30} />
        <Dot size={titleSize(title ?? '', winW - (padded ? 40 : 0) - 42)} numberOfLines={2} style={{ flex: 1 }} accessibilityRole="header">{title}</Dot>
      </View>
      {!!(subtitle ?? getModule(route.moduleId ?? '')?.tagline) && <T muted size={14}>{subtitle ?? getModule(route.moduleId ?? '')?.tagline}</T>}
    </Animated.View>
  );
  const body = <Gutter.Provider value={padded ? 20 : 0}><View style={{ paddingHorizontal: padded ? 20 : 0, paddingBottom: 48 + insets.bottom + inset, gap: theme.sp(14) }}>{children}</View></Gutter.Provider>;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      {bar}
      {scroll ? (
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 4 }}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={() => { tap('select'); onRefresh(); }} tintColor={theme.accent} colors={[theme.accent]} progressBackgroundColor={theme.card} /> : undefined}>
          {head}{body}
        </ScrollView>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1, paddingBottom: inset }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>{children}</KeyboardAvoidingView>
      )}
    </View>
  );
}

/**
 * Superfície de um cartão ou widget segundo o tema: cartão (cor própria e linha fina), plano (cor própria, sem
 * linha), contorno (só a linha) ou vidro (cor translúcida e linha). Também serve aos widgets do ecrã inicial.
 */
export function surfaceStyle(theme: Theme, kind: Theme['surface'] = theme.surface): ViewStyle {
  const line = Math.max(StyleSheet.hairlineWidth, Math.min(theme.stroke, 2));
  if (kind === 'plano') return { backgroundColor: theme.card, borderWidth: 0 };
  if (kind === 'contorno') return { backgroundColor: 'transparent', borderWidth: Math.max(1, line), borderColor: theme.line };
  if (kind === 'vidro') return { backgroundColor: withAlpha(theme.card, theme.mode === 'dark' ? 0.78 : 0.72), borderWidth: line, borderColor: withAlpha(theme.ink, 0.12) };
  return { backgroundColor: theme.card, borderWidth: line, borderColor: theme.line };
}

export function Card({ children, onPress, style, delay = 0, tone = 'card', accessibilityLabel }: { children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; delay?: number; tone?: 'card' | 'invert' | 'accent'; accessibilityLabel?: string }) {
  const { theme } = useTheme();
  const fade = useFadeIn(delay);
  const scale = useRef(new Animated.Value(1)).current;
  const surface: ViewStyle = tone === 'invert' ? { backgroundColor: theme.invert } : tone === 'accent' ? { backgroundColor: theme.accent } : surfaceStyle(theme);
  const to = (v: number) => Animated.timing(scale, { toValue: v, duration: DUR.press, easing: EASE_OUT, useNativeDriver: true }).start();
  // Cartão só com linhas (lista de definições): menos margem em cima e em baixo e sem separador depois da última.
  const kids = flatChildren(children);
  const list = kids.length > 0 && kids.every((c) => React.isValidElement(c) && c.type === Row);
  const body = list
    ? kids.map((c, i) => <RowPos.Provider key={(React.isValidElement(c) && c.key) || i} value={i === kids.length - 1 ? 'last' : 'mid'}>{c}</RowPos.Provider>)
    : children;
  const inner = <InCard.Provider value><View style={[surface, { borderRadius: theme.r.l, padding: theme.sp(20) }, list && { paddingVertical: theme.sp(4) }, style]}>{body}</View></InCard.Provider>;
  return (
    <Animated.View style={[fade, { transform: [...fade.transform, { scale }] }]}>
      {onPress ? (
        <Pressable onPress={withTap(onPress)} onPressIn={() => to(0.97)} onPressOut={() => to(1)} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>{inner}</Pressable>
      ) : inner}
    </Animated.View>
  );
}

export function Button({ label, onPress, kind = 'solid', disabled, style }: { label: string; onPress?: () => void; kind?: 'solid' | 'ghost' | 'accent'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const bg = kind === 'solid' ? theme.invert : kind === 'accent' ? theme.accent : 'transparent';
  const fg = kind === 'solid' ? theme.onInvert : kind === 'accent' ? theme.accentInk : theme.ink;
  const letra = useLetra('600');
  return (
    <Pressable onPress={withTap(onPress)} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => [{ minHeight: theme.touch(46), paddingHorizontal: theme.sp(18), borderRadius: theme.r.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: kind === 'ghost' ? Math.max(1, theme.stroke) : 0, borderColor: theme.line, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed && !disabled ? 0.97 : 1 }] }, style]}>
      <Text style={[{ color: fg, fontSize: 15, fontWeight: '600' }, letra]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const { theme } = useTheme();
  const letra = useLetra();
  return (
    <Pressable onPress={withTap(onPress, 'select')} hitSlop={6} accessibilityRole="button" accessibilityState={{ selected: !!active }} style={{ paddingHorizontal: theme.sp(14), minHeight: Math.max(32, theme.sp(36)), justifyContent: 'center', borderRadius: theme.r.pill, backgroundColor: active ? theme.invert : 'transparent', borderWidth: Math.max(1, theme.stroke), borderColor: active ? theme.invert : theme.line }}>
      <Text style={[{ color: active ? theme.onInvert : theme.ink, fontSize: 14 }, letra]}>{label}</Text>
    </Pressable>
  );
}

export function Chips({ children }: { children: React.ReactNode }) {
  const inCard = React.useContext(InCard);
  const gutter = React.useContext(Gutter);
  const g = inCard ? 0 : gutter;
  // Rola até à beira do ecrã: o último chip vê-se a entrar, em vez de cortado na margem.
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={g ? { marginHorizontal: -g } : undefined} contentContainerStyle={{ gap: 8, paddingHorizontal: g }}>{children}</ScrollView>;
}

export type FieldProps = React.ComponentProps<typeof TextInput> & {
  /** Etiqueta por cima da caixa; também é o nome lido pelos leitores de ecrã. */
  label?: string;
  /** Ajuda por baixo da caixa (desaparece quando há erro). */
  helper?: string;
  /** Erro por baixo da caixa, com a linha na cor de destaque. */
  error?: string | null;
  /** Botão para limpar. Por omissão aparece em caixas de uma linha com texto e onChangeText. */
  clearable?: boolean;
  /** Mostra o número de caracteres (e o limite, se houver maxLength). */
  counter?: boolean;
  /** Altura máxima de uma caixa de várias linhas que cresce com o texto. */
  maxHeight?: number;
  /** Estilo do bloco inteiro (etiqueta, caixa e ajuda). */
  containerStyle?: StyleProp<ViewStyle>;
};

// Propriedades de posição que pertencem ao bloco e não ao texto, para manter os usos antigos (flex: 1, marginTop).
const OUTER_KEYS = ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'width', 'maxWidth', 'minWidth', 'position', 'top', 'left', 'right', 'bottom', 'zIndex'] as const;

/**
 * Caixa de texto do NOTHING: etiqueta em cima, ajuda ou erro em baixo, linha fina na cor de destaque
 * quando está activa, botão para limpar, mostrar ou ocultar a palavra-passe, várias linhas que crescem
 * com o texto e contador de caracteres. Altura mínima de 50 e nomes para leitores de ecrã.
 */
export function Field({ label, helper, error, clearable, counter, maxHeight = 200, containerStyle, ...p }: FieldProps) {
  const { theme } = useTheme();
  const [focused, setFocused] = React.useState(false);
  const [reveal, setReveal] = React.useState(false);
  const [contentH, setContentH] = React.useState(0);
  const [inner, setInner] = React.useState(String(p.defaultValue ?? ''));
  const input = useRef<TextInputInstance | null>(null);
  const extRef = (p as { ref?: React.Ref<TextInputInstance> }).ref;
  const setRef = React.useCallback((r: TextInputInstance | null) => {
    input.current = r;
    if (typeof extRef === 'function') extRef(r);
    else if (extRef && typeof extRef === 'object') (extRef as React.MutableRefObject<TextInputInstance | null>).current = r;
  }, [extRef]);
  const flat = (StyleSheet.flatten(p.style) ?? {}) as TextStyle;
  const outer: Record<string, unknown> = {};
  const rest: Record<string, unknown> = { ...flat };
  for (const k of OUTER_KEYS) if (k in rest) { outer[k] = rest[k]; delete rest[k]; }
  const value = p.value ?? inner;
  const secret = !!p.secureTextEntry;
  const multi = !!p.multiline;
  const editable = p.editable !== false;
  const showClear = (clearable ?? (!multi && !secret && !!p.onChangeText)) && editable && value.length > 0;
  const minH = typeof rest.minHeight === 'number' ? rest.minHeight : multi ? 96 : 50;
  const height = multi && contentH ? Math.min(maxHeight, Math.max(minH, contentH + 24)) : undefined;
  const lineColor = error ? theme.accent : focused ? theme.accent : theme.line;
  const padRight = (showClear ? 40 : 0) + (secret ? 76 : 0);
  const name = p.accessibilityLabel ?? label ?? p.placeholder;
  const below = error || helper;
  const clear = () => {
    tap('select');
    if (p.value === undefined) { input.current?.clear(); setInner(''); }
    p.onChangeText?.('');
    input.current?.focus();
  };
  return (
    <View style={[outer as ViewStyle, containerStyle]}>
      {!!label && <T size={13} weight="600" muted style={{ marginBottom: 6, marginLeft: 4 }}>{label}</T>}
      <View style={{ justifyContent: multi ? 'flex-start' : 'center' }}>
        <TextInput
          placeholderTextColor={theme.muted}
          selectionColor={theme.accent}
          cursorColor={theme.accent}
          {...p}
          ref={setRef}
          accessibilityLabel={name}
          accessibilityHint={p.accessibilityHint ?? (error || helper || undefined)}
          secureTextEntry={secret && !reveal}
          onChangeText={(t) => { if (p.value === undefined) setInner(t); p.onChangeText?.(t); }}
          onFocus={(e) => { setFocused(true); p.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); p.onBlur?.(e); }}
          onContentSizeChange={(e) => { if (multi) setContentH(e.nativeEvent.contentSize.height); p.onContentSizeChange?.(e); }}
          style={[
            { minHeight: theme.touch(50), borderRadius: theme.r.m, paddingHorizontal: 16, fontSize: 16, fontFamily: theme.font, color: theme.ink, backgroundColor: theme.card, borderWidth: focused || error ? Math.max(1, theme.stroke) : Math.max(StyleSheet.hairlineWidth, theme.stroke), borderColor: lineColor, opacity: editable ? 1 : 0.6 },
            multi && { paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' as const },
            // Na web o navegador desenhava um rectângulo preto por cima da linha de foco da própria caixa.
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as unknown as TextStyle),
            rest as TextStyle,
            padRight > 0 && { paddingRight: Math.max(Number(rest.paddingRight ?? 16), padRight + 8) },
            height !== undefined && { height },
          ]}
        />
        {(showClear || secret) && (
          <View style={{ position: 'absolute', right: 8, top: multi ? 8 : undefined, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {showClear && (
              <Pressable onPress={clear} accessibilityRole="button" accessibilityLabel={label ? `Limpar ${label.toLowerCase()}` : 'Limpar texto'} hitSlop={10}
                style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.line }}>
                <View style={{ width: 11, height: 1.5, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }], position: 'absolute' }} />
                <View style={{ width: 11, height: 1.5, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }], position: 'absolute' }} />
              </Pressable>
            )}
            {secret && (
              <Pressable onPress={() => { tap('select'); setReveal((v) => !v); }} accessibilityRole="button" accessibilityLabel={reveal ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'} hitSlop={8}
                style={{ minHeight: 36, minWidth: 68, paddingHorizontal: 10, borderRadius: 999, alignItems: 'center', justifyContent: 'center' }}>
                <T size={13} weight="600" style={{ color: theme.accent }}>{reveal ? 'Ocultar' : 'Mostrar'}</T>
              </Pressable>
            )}
          </View>
        )}
      </View>
      {(!!below || counter) && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 6, marginHorizontal: 4 }}>
          {!!error && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent, marginTop: 6 }} />}
          <T size={13} muted={!error} style={[{ flex: 1 }, error ? { color: theme.ink } : null]} accessibilityLiveRegion={error ? 'polite' : 'none'}>{error || helper || ''}</T>
          {counter && <T size={12} muted style={p.maxLength && value.length >= p.maxLength ? { color: theme.accent } : undefined}>{p.maxLength ? `${value.length}/${p.maxLength}` : String(value.length)}</T>}
        </View>
      )}
    </View>
  );
}

export function Row({ title, subtitle, right, onPress, left, onLongPress }: { title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; left?: React.ReactNode; onLongPress?: () => void }) {
  const { theme } = useTheme();
  const flat = React.useContext(InCard);
  const pos = React.useContext(RowPos);
  // Lista, não cartões: linhas com separador fino, como nas definições do Android. A última linha de um cartão
  // não tem separador (a borda do cartão já fecha a lista).
  const box: ViewStyle = { paddingVertical: theme.sp(flat ? 12 : 16), minHeight: theme.touch(56), borderBottomWidth: pos === 'last' ? 0 : Math.max(StyleSheet.hairlineWidth, Math.min(theme.stroke, 1.5)), borderColor: theme.line };
  return (
    <Pressable onPress={withTap(onPress)} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : undefined} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, transform: [{ scale: pressed ? 0.985 : 1 }] }, box]}>
      {left}
      <View style={{ flex: 1 }}>
        <T size={16} weight="600" numberOfLines={2}>{title}</T>
        {!!subtitle && <T size={13} muted numberOfLines={2}>{subtitle}</T>}
      </View>
      {right ?? (onPress ? <View style={{ width: 8, height: 8, borderRightWidth: 2, borderTopWidth: 2, borderColor: theme.muted, transform: [{ rotate: '45deg' }], marginRight: 4 }} /> : null)}
    </Pressable>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }} accessibilityRole="header">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {/* Assinatura do tema: o Cursor do FDAIE, o ponto, ou nada. */}
        {theme.signature === 'cursor'
          ? <View style={{ width: 3, height: 11, borderRadius: 1.5, backgroundColor: theme.accent }} />
          : theme.signature === 'nenhuma' ? null : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
        {theme.label
          ? <Text style={{ fontFamily: theme.label, fontSize: 11.5, letterSpacing: 1.4, textTransform: 'uppercase', color: theme.muted }}>{children}</Text>
          : <T size={12} muted weight="700" style={{ textTransform: 'uppercase', letterSpacing: 1.4 }}>{children}</T>}
      </View>
      {action}
    </View>
  );
}

/** Lista vazia: diz o que falta e como começar. */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: { label: string; onPress: () => void } }) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28, paddingHorizontal: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === 1 ? theme.accent : theme.line }} />)}
      </View>
      <T weight="700" style={{ textAlign: 'center' }}>{title}</T>
      {!!hint && <T size={14} muted style={{ textAlign: 'center', maxWidth: 320 }}>{hint}</T>}
      {action && <Button kind="ghost" label={action.label} onPress={action.onPress} style={{ marginTop: 6 }} />}
    </View>
  );
}

/** Botão redondo com um símbolo; o nome para leitores de ecrã é obrigatório. */
export function IconButton({ label, onPress, children, active, size = 44 }: { label: string; onPress: () => void; children: React.ReactNode; active?: boolean; size?: number }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={withTap(onPress)} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? theme.accent : theme.card, borderWidth: active ? 0 : 1, borderColor: theme.line, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      {children}
    </Pressable>
  );
}

/** Caixa de pesquisa com botão para limpar; pesquisa ao confirmar no teclado. */
export function SearchField({ value, onChangeText, onSubmit, placeholder = 'Pesquisar' }: { value: string; onChangeText: (v: string) => void; onSubmit: (v: string) => void; placeholder?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ justifyContent: 'center' }}>
      <Field value={value} onChangeText={onChangeText} placeholder={placeholder} returnKeyType="search" onSubmitEditing={() => onSubmit(value.trim())} style={{ paddingRight: 48 }} accessibilityLabel={placeholder} clearable={false} />
      {!!value && (
        <Pressable onPress={() => { tap('select'); onChangeText(''); onSubmit(''); }} accessibilityRole="button" accessibilityLabel="Limpar pesquisa" hitSlop={10}
          style={{ position: 'absolute', right: 12, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.line }}>
          <View style={{ width: 12, height: 2, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }], position: 'absolute' }} />
          <View style={{ width: 12, height: 2, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }], position: 'absolute' }} />
        </Pressable>
      )}
    </View>
  );
}

/** Balão de conversa, igual no FDAIE e no Chat. */
export function Bubble({ mine, text, meta }: { mine: boolean; text: string; meta?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', backgroundColor: mine ? theme.invert : theme.card, borderRadius: theme.rad(20), borderBottomRightRadius: theme.rad(mine ? 6 : 20), borderBottomLeftRadius: theme.rad(mine ? 20 : 6), paddingVertical: 10, paddingHorizontal: 14, borderWidth: mine ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <T style={{ color: mine ? theme.onInvert : theme.ink }} selectable>{text}</T>
      {!!meta && <T size={11} style={{ color: mine ? theme.onInvert : theme.muted, opacity: 0.7, marginTop: 2, textAlign: 'right' }}>{meta}</T>}
    </View>
  );
}

/** A carregar: três pontos que acendem em sequência, como no resto do NOTHING. */
export function Loading({ label = 'A carregar' }: { label?: string }) {
  const { theme } = useTheme();
  const vals = useRef([0, 1, 2].map(() => new Animated.Value(0.25))).current;
  React.useEffect(() => {
    const loop = Animated.loop(Animated.stagger(160, vals.map((v) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 260, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.25, duration: 260, useNativeDriver: true }),
    ]))));
    loop.start();
    return () => loop.stop();
  }, [vals]);
  return (
    <View style={{ paddingVertical: 28, alignItems: 'center', gap: 12 }} accessibilityLiveRegion="polite" accessibilityLabel={label}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {vals.map((v, i) => <Animated.View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i === 1 ? theme.accent : theme.ink, opacity: v }} />)}
      </View>
      <T muted size={14}>{label}</T>
    </View>
  );
}

/**
 * Falha ao carregar: título curto em letra normal (frases em pontos lêem-se mal) e a mensagem da fonte por baixo.
 * Antes o título fixo "Sem ligação à fonte" repetia a mensagem, que muitas vezes começa da mesma forma.
 */
export function ErrorState({ message, onRetry, children, title = 'Não foi possível carregar' }: { message: string; onRetry?: () => void; children?: React.ReactNode; title?: string }) {
  return (
    <Card>
      <T size={17} weight="700" accessibilityRole="header">{title}</T>
      <T muted size={14} style={{ marginTop: 4 }}>{message}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {onRetry && <Button label="Tentar de novo" onPress={onRetry} />}
        {children}
      </View>
    </Card>
  );
}

const SOURCE_LABEL: Record<Source, string> = { live: '', cache: 'A mostrar a última versão guardada', offline: 'A mostrar conteúdo offline do NOTHING' };

export function SourceNote({ source, error, onRetry }: { source: Source | null; error?: string | null; onRetry?: () => void }) {
  const { theme } = useTheme();
  if (!source || source === 'live') return null;
  return (
    <Pressable onPress={onRetry} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: theme.sp(12), borderRadius: theme.rad(14), borderWidth: Math.max(1, theme.stroke), borderColor: theme.line }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
      <T size={13} style={{ flex: 1 }}>{SOURCE_LABEL[source]}{error ? `. ${error}` : ''}</T>
      {onRetry && <T size={13} weight="600">Repetir</T>}
    </Pressable>
  );
}

/** Capa gerada em pontos a partir de um texto: identidade própria, sem imagens externas. */
export function DotArt({ seed, size = 56, dots = 6 }: { seed: string; size?: number; dots?: number }) {
  const { theme } = useTheme();
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const cells = Array.from({ length: dots * dots }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177) ^ i;
    return (h >>> 0) % 7;
  });
  const accentAt = (h >>> 0) % (dots * dots);
  const d = size / dots;
  return (
    <View style={{ width: size, height: size, borderRadius: theme.rad(14), backgroundColor: theme.invert, flexDirection: 'row', flexWrap: 'wrap', padding: d * 0.15 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {cells.map((v, i) => (
        <View key={i} style={{ width: (size - d * 0.3) / dots, height: (size - d * 0.3) / dots, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: d * 0.5, height: d * 0.5, borderRadius: d, backgroundColor: i === accentAt ? theme.accent : theme.onInvert, opacity: i === accentAt ? 1 : v < 3 ? 0.12 : v < 5 ? 0.45 : 0.9 }} />
        </View>
      ))}
    </View>
  );
}

/** Item de lista com entrada em cascata: passe a posição (0, 1, 2...). Só os primeiros esperam. */
export function Stagger({ index, children, style }: { index: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const a = useStagger(index);
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
}

/** Herói que troca com uma passagem suave quando a chave muda (capa, faixa, livro em curso). */
export function HeroFade({ id, children, style }: { id: string | number | null | undefined; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const a = useHeroFade(id);
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
}

/** Número que conta até ao valor novo. format recebe o valor intermédio (por omissão, inteiro com espaço nos milhares). */
export function CountUp({ value, format, size = 16, muted, weight, dot, style }: { value: number; format?: (n: number) => string; size?: number; muted?: boolean; weight?: TextStyle['fontWeight']; dot?: boolean; style?: StyleProp<TextStyle> }) {
  const n = useCountUp(value);
  const text = format ? format(n) : Math.round(n).toLocaleString('pt-PT');
  return dot ? <Dot size={size} style={style}>{text}</Dot> : <T size={size} muted={muted} weight={weight} style={style}>{text}</T>;
}

/** Pressable com escala de 0,97 e vibração curta, para cartões e linhas próprios. */
export function PressScale({ onPress, onLongPress, children, style, accessibilityLabel, disabled }: { onPress?: () => void; onLongPress?: () => void; children: React.ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string; disabled?: boolean }) {
  const ps = usePressScale();
  return (
    <Animated.View style={ps.style}>
      <Pressable onPress={withTap(onPress)} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} onPressIn={ps.onPressIn} onPressOut={ps.onPressOut}
        disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={style}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function Attribution({ children }: { children: string }) {
  return <T size={12} muted style={{ marginTop: 8 }}>{children}</T>;
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 60, gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
