import React, { useRef } from 'react';
import {
  ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../core/theme';
import { useNav } from '../core/nav';
import type { Source } from '../core/useResource';
import { useFadeIn } from './motion';

export function T({ style, muted, size = 16, weight, ...p }: TextProps & { muted?: boolean; size?: number; weight?: TextStyle['fontWeight'] }) {
  const { theme } = useTheme();
  return <Text {...p} style={[{ color: muted ? theme.muted : theme.ink, fontSize: size, lineHeight: Math.round(size * 1.45), fontWeight: weight }, style]} />;
}

/** Títulos na fonte de pontos. */
export function Dot({ style, size = 34, color, ...p }: TextProps & { size?: number; color?: string }) {
  const { theme } = useTheme();
  return <Text {...p} style={[{ fontFamily: theme.dot, color: color ?? theme.ink, fontSize: size, lineHeight: Math.round(size * 1.08), letterSpacing: 0.5 }, style]} />;
}

export function Screen({ title, children, right, scroll = true, padded = true }: { title?: string; children: React.ReactNode; right?: React.ReactNode; scroll?: boolean; padded?: boolean }) {
  const { theme } = useTheme();
  const { depth, back } = useNav();
  const insets = useSafeAreaInsets();
  const body = <View style={{ paddingHorizontal: padded ? 20 : 0, paddingBottom: 40 + insets.bottom, gap: 14 }}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      {title !== undefined && (
        <View style={s.header}>
          {depth > 1 ? (
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12} style={[s.round, { borderColor: theme.line }]}>
              <T size={20}>‹</T>
            </Pressable>
          ) : <View style={{ width: 44 }} />}
          <Dot size={22} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</Dot>
          <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
        </View>
      )}
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8 }}>{body}</ScrollView> : <View style={{ flex: 1 }}>{children}</View>}
    </View>
  );
}

export function Card({ children, onPress, style, delay = 0, tone = 'card', accessibilityLabel }: { children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; delay?: number; tone?: 'card' | 'invert' | 'accent'; accessibilityLabel?: string }) {
  const { theme } = useTheme();
  const fade = useFadeIn(delay);
  const scale = useRef(new Animated.Value(1)).current;
  const bg = tone === 'invert' ? theme.invert : tone === 'accent' ? theme.accent : theme.card;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  const inner = <View style={[{ backgroundColor: bg, borderRadius: theme.radius, padding: 18, borderWidth: tone === 'card' ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }, style]}>{children}</View>;
  return (
    <Animated.View style={[fade, { transform: [...fade.transform, { scale }] }]}>
      {onPress ? (
        <Pressable onPress={onPress} onPressIn={() => to(0.98)} onPressOut={() => to(1)} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>{inner}</Pressable>
      ) : inner}
    </Animated.View>
  );
}

export function Button({ label, onPress, kind = 'solid', disabled, style }: { label: string; onPress?: () => void; kind?: 'solid' | 'ghost' | 'accent'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const bg = kind === 'solid' ? theme.invert : kind === 'accent' ? theme.accent : 'transparent';
  const fg = kind === 'solid' ? theme.onInvert : kind === 'accent' ? '#FFFFFF' : theme.ink;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [{ minHeight: 46, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: theme.line, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}>
      <Text style={{ color: fg, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }} style={{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 999, backgroundColor: active ? theme.invert : 'transparent', borderWidth: 1, borderColor: active ? theme.invert : theme.line }}>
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

export function Row({ title, subtitle, right, onPress, left }: { title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; left?: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 }]}>
      {left}
      <View style={{ flex: 1 }}>
        <T size={16} weight="600" numberOfLines={2}>{title}</T>
        {!!subtitle && <T size={13} muted numberOfLines={2}>{subtitle}</T>}
      </View>
      {right}
    </Pressable>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
      <T size={13} muted weight="600">{children}</T>
      {action}
    </View>
  );
}

export function Loading({ label = 'A carregar' }: { label?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ paddingVertical: 28, alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
      <ActivityIndicator color={theme.accent} />
      <T muted size={14}>{label}</T>
    </View>
  );
}

export function ErrorState({ message, onRetry, children }: { message: string; onRetry?: () => void; children?: React.ReactNode }) {
  return (
    <Card>
      <Dot size={20}>Fonte indisponível</Dot>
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
