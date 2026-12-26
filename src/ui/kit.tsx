import React, { useRef } from 'react';
import {
  Animated, Image, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../core/player';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../core/theme';
import { runBackInterceptors, useNav } from '../core/nav';
import type { Source } from '../core/useResource';
import { useFadeIn } from './motion';
import { MODULE_ICONS } from './icons';
import { getModule } from '../core/registry';
import { load } from '../core/storage';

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

/** Espaço que o leitor flutuante ocupa no fundo do ecrã, para não tapar botões nem listas. */
export function usePlayerInset() {
  const p = usePlayer();
  return p.track ? 76 : 0;
}

export function T({ style, muted, size = 16, weight, ...p }: TextProps & { muted?: boolean; size?: number; weight?: TextStyle['fontWeight'] }) {
  const { theme } = useTheme();
  return <Text {...p} style={[{ color: muted ? theme.muted : theme.ink, fontSize: size, lineHeight: Math.round(size * 1.45), fontWeight: weight }, style]} />;
}

/** Títulos na fonte de pontos. */
export function Dot({ style, size = 34, color, ...p }: TextProps & { size?: number; color?: string }) {
  const { theme } = useTheme();
  return <Text {...p} style={[{ fontFamily: theme.dot, color: color ?? theme.ink, fontSize: size, lineHeight: Math.round(size * 1.08), letterSpacing: 0.5 }, style]} />;
}

const InCard = React.createContext(false);

/** Ícone da app em pontos, pintado com as cores do tema. */
export function AppMark({ id, size = 28 }: { id?: string | null; size?: number }) {
  const { theme } = useTheme();
  const icon = id ? MODULE_ICONS[id] : undefined;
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
export function Screen({ title, children, right, scroll = true, padded = true, subtitle, onRefresh, refreshing = false, scrollRef }: { title?: string; children: React.ReactNode; right?: React.ReactNode; scroll?: boolean; padded?: boolean; subtitle?: string; onRefresh?: () => void; refreshing?: boolean; scrollRef?: React.Ref<any> }) {
  const { theme } = useTheme();
  const { depth, back, route } = useNav();
  const insets = useSafeAreaInsets();
  const fade = useFadeIn();
  const inset = usePlayerInset();
  const isAppHome = route.moduleId !== null && route.screen === 'index';
  const big = title !== undefined && scroll && isAppHome;
  const bar = title !== undefined && (
    <View style={s.header}>
      {depth > 1 ? (
        <Pressable onPress={() => { tap('select'); if (!runBackInterceptors()) back(); }} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12} style={({ pressed }) => [s.round, { backgroundColor: theme.card, borderColor: theme.line, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
          <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginLeft: 4 }} />
        </Pressable>
      ) : <View style={{ width: 44 }} />}
      {big ? <View style={{ flex: 1 }} /> : <Dot size={20} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</Dot>}
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
  const head = big && (
    <Animated.View style={[fade, { paddingHorizontal: padded ? 20 : 0, paddingTop: 4, paddingBottom: 6, gap: 6 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppMark id={route.moduleId} size={30} />
        <Dot size={38} numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">{title}</Dot>
      </View>
      {!!(subtitle ?? getModule(route.moduleId ?? '')?.tagline) && <T muted size={14}>{subtitle ?? getModule(route.moduleId ?? '')?.tagline}</T>}
    </Animated.View>
  );
  const body = <View style={{ paddingHorizontal: padded ? 20 : 0, paddingBottom: 48 + insets.bottom + inset, gap: 14 }}>{children}</View>;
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

export function Card({ children, onPress, style, delay = 0, tone = 'card', accessibilityLabel }: { children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; delay?: number; tone?: 'card' | 'invert' | 'accent'; accessibilityLabel?: string }) {
  const { theme } = useTheme();
  const fade = useFadeIn(delay);
  const scale = useRef(new Animated.Value(1)).current;
  const bg = tone === 'invert' ? theme.invert : tone === 'accent' ? theme.accent : theme.card;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  const inner = <InCard.Provider value><View style={[{ backgroundColor: bg, borderRadius: 28, padding: 20, borderWidth: tone === 'card' ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }, style]}>{children}</View></InCard.Provider>;
  return (
    <Animated.View style={[fade, { transform: [...fade.transform, { scale }] }]}>
      {onPress ? (
        <Pressable onPress={withTap(onPress)} onPressIn={() => to(0.98)} onPressOut={() => to(1)} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>{inner}</Pressable>
      ) : inner}
    </Animated.View>
  );
}

export function Button({ label, onPress, kind = 'solid', disabled, style }: { label: string; onPress?: () => void; kind?: 'solid' | 'ghost' | 'accent'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const bg = kind === 'solid' ? theme.invert : kind === 'accent' ? theme.accent : 'transparent';
  const fg = kind === 'solid' ? theme.onInvert : kind === 'accent' ? '#FFFFFF' : theme.ink;
  return (
    <Pressable onPress={withTap(onPress)} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => [{ minHeight: 46, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: theme.line, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}>
      <Text style={{ color: fg, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={withTap(onPress, 'select')} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: !!active }} style={{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 999, backgroundColor: active ? theme.invert : 'transparent', borderWidth: 1, borderColor: active ? theme.invert : theme.line }}>
      <Text style={{ color: active ? theme.onInvert : theme.ink, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Chips({ children }: { children: React.ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{children}</ScrollView>;
}

export function Field(p: React.ComponentProps<typeof TextInput>) {
  const { theme } = useTheme();
  return <TextInput placeholderTextColor={theme.muted} {...p} style={[{ minHeight: 50, borderRadius: 16, paddingHorizontal: 16, fontSize: 16, color: theme.ink, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }, p.style]} />;
}

export function Row({ title, subtitle, right, onPress, left, onLongPress }: { title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; left?: React.ReactNode; onLongPress?: () => void }) {
  const { theme } = useTheme();
  const flat = React.useContext(InCard);
  const box: ViewStyle = flat
    ? { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }
    : { paddingVertical: 14, paddingHorizontal: 16, marginBottom: 6, borderRadius: 20, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line };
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
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
        <T size={12} muted weight="700" style={{ textTransform: 'uppercase', letterSpacing: 1.4 }}>{children}</T>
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
      {!!hint && <T size={14} muted style={{ textAlign: 'center' }}>{hint}</T>}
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
      <Field value={value} onChangeText={onChangeText} placeholder={placeholder} returnKeyType="search" onSubmitEditing={() => onSubmit(value.trim())} style={{ paddingRight: 48 }} accessibilityLabel={placeholder} />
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
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', backgroundColor: mine ? theme.invert : theme.card, borderRadius: 20, borderBottomRightRadius: mine ? 6 : 20, borderBottomLeftRadius: mine ? 20 : 6, paddingVertical: 10, paddingHorizontal: 14, borderWidth: mine ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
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

export function ErrorState({ message, onRetry, children }: { message: string; onRetry?: () => void; children?: React.ReactNode }) {
  return (
    <Card>
      <Dot size={20}>Sem ligação à fonte</Dot>
      <T muted size={14} style={{ marginTop: 6 }}>{message}</T>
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
    <Pressable onPress={onRetry} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: 14, borderWidth: 1, borderColor: theme.line }}>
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
    <View style={{ width: size, height: size, borderRadius: 14, backgroundColor: theme.invert, flexDirection: 'row', flexWrap: 'wrap', padding: d * 0.15 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {cells.map((v, i) => (
        <View key={i} style={{ width: (size - d * 0.3) / dots, height: (size - d * 0.3) / dots, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: d * 0.5, height: d * 0.5, borderRadius: d, backgroundColor: i === accentAt ? theme.accent : theme.onInvert, opacity: i === accentAt ? 1 : v < 3 ? 0.12 : v < 5 ? 0.45 : 0.9 }} />
        </View>
      ))}
    </View>
  );
}

export function Attribution({ children }: { children: string }) {
  return <T size={12} muted style={{ marginTop: 8 }}>{children}</T>;
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 60, gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
