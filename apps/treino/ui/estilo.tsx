// Peças visuais do Treino: números grandes em pontos, etiquetas pequenas, passos de mais e menos, anel de descanso
// em pontos, faixa da semana, barra de separadores e esqueletos de carregamento. Só tokens do tema.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { Dot, DotArt, T, surfaceStyle, tap, useLetra } from '@nothing/ui/componentes';
import { useReduceMotion } from '@nothing/ui/motion';
import { withAlpha } from '@nothing/core/temas/cor';
import { tTreino } from '../i18n';

const DB_IMG = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
export const imgOf = (path?: string | null) => (path ? (path.startsWith('http') ? path : DB_IMG + path) : null);
export const fmtKg = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
export const fmtInt = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const parseNum = (s: string) => { const n = parseFloat(s.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0; };

/** Linha fina para separar sem caixas. */
export function Hair({ style }: { style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  return <View style={[{ height: Math.max(StyleSheet.hairlineWidth, Math.min(theme.stroke, 1)), backgroundColor: theme.line }, style]} />;
}

/** Etiqueta pequena em maiúsculas, para contexto por cima de números. */
export function Label({ children, color, style }: { children: string; color?: string; style?: StyleProp<any> }) {
  const { theme } = useTheme();
  return <T size={11} weight="700" style={[{ color: color ?? theme.muted, textTransform: 'uppercase', letterSpacing: 1.3 }, style]}>{children}</T>;
}

/** Número grande em pontos com unidade pequena ao lado. */
export function Num({ value, unit, size = 44, color, label, align = 'left' }: { value: string; unit?: string; size?: number; color?: string; label?: string; align?: 'left' | 'center' }) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: align === 'center' ? 'center' : 'flex-start', flexShrink: 1 }} accessible accessibilityLabel={`${value}${unit ? ` ${unit}` : ''}${label ? `, ${label}` : ''}`}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
        <Dot size={size} color={color ?? theme.ink} numberOfLines={1} adjustsFontSizeToFit>{value}</Dot>
        {!!unit && <T size={Math.max(12, Math.round(size * 0.3))} muted style={{ marginBottom: Math.round(size * 0.12) }}>{unit}</T>}
      </View>
      {!!label && <Label style={{ marginTop: 2 }}>{label}</Label>}
    </View>
  );
}

/** Etiqueta curta arredondada. */
export function Pill({ label, tone = 'line', onPress }: { label: string; tone?: 'line' | 'accent' | 'ink'; onPress?: () => void }) {
  const { theme } = useTheme();
  const bg = tone === 'accent' ? theme.accent : tone === 'ink' ? theme.invert : 'transparent';
  const fg = tone === 'accent' ? theme.accentInk : tone === 'ink' ? theme.onInvert : theme.ink;
  const body = (
    <View style={{ paddingHorizontal: 12, height: 26, borderRadius: theme.r.pill, backgroundColor: bg, borderWidth: tone === 'line' ? 1 : 0, borderColor: theme.line, justifyContent: 'center' }}>
      <T size={12} weight="600" style={{ color: fg }}>{label}</T>
    </View>
  );
  return onPress ? <Pressable onPress={() => { tap('select'); onPress(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={label}>{body}</Pressable> : body;
}

/** Selector segmentado (2 a 4 opções). */
export function Seg<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', padding: 4, borderRadius: theme.r.pill, borderWidth: 1, borderColor: theme.line }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => { if (!on) { tap('select'); onChange(o.key); } }} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ flex: 1, minHeight: 36, borderRadius: theme.r.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? theme.invert : 'transparent' }}>
            <T size={13} weight="600" style={{ color: on ? theme.onInvert : theme.ink }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Botão grande para o polegar (fundo do ecrã). */
export function BigButton({ label, onPress, kind = 'accent', disabled, sub, style }: { label: string; onPress: () => void; kind?: 'accent' | 'solid' | 'ghost'; disabled?: boolean; sub?: string; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const letra = useLetra('700');
  const bg = kind === 'accent' ? theme.accent : kind === 'solid' ? theme.invert : 'transparent';
  const fg = kind === 'accent' ? theme.accentInk : kind === 'solid' ? theme.onInvert : theme.ink;
  return (
    <Pressable onPress={() => { tap(kind === 'accent' ? 'success' : 'light'); onPress(); }} disabled={disabled} accessibilityRole="button" accessibilityLabel={sub ? `${label}, ${sub}` : label} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [{ minHeight: 60, borderRadius: theme.r.pill, backgroundColor: bg, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed && !disabled ? 0.98 : 1 }] }, style]}>
      <T size={17} weight="700" style={[{ color: fg }, letra]}>{label}</T>
      {!!sub && <T size={12} style={{ color: fg, opacity: 0.75 }}>{sub}</T>}
    </Pressable>
  );
}

/** Passo de mais e menos, com o valor grande e editável ao tocar. */
export function Stepper({ label, value, step, unit, onChange, min = 0, decimals = true }: { label: string; value: number; step: number; unit?: string; onChange: (v: number) => void; min?: number; decimals?: boolean }) {
  const { theme } = useTheme();
  const [edit, setEdit] = useState<string | null>(null);
  const letra = useLetra('700');
  const round = (v: number) => (decimals ? Math.round(v * 100) / 100 : Math.round(v));
  const btn = (d: number) => (
    <Pressable onPress={() => { tap('select'); onChange(Math.max(min, round(value + d))); }} onLongPress={() => { tap('light'); onChange(Math.max(min, round(value + d * 4))); }}
      accessibilityRole="button" accessibilityLabel={`${d < 0 ? 'Menos' : 'Mais'} ${fmtKg(Math.abs(d))} ${unit ?? ''} em ${label.toLowerCase()}`} hitSlop={6}
      style={({ pressed }) => ({ width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? theme.card : 'transparent' })}>
      <View style={{ width: 18, height: 2, backgroundColor: theme.ink }} />
      {d > 0 && <View style={{ position: 'absolute', width: 2, height: 18, backgroundColor: theme.ink }} />}
    </Pressable>
  );
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 8 }}>
      <Label>{label}</Label>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {btn(-step)}
        {edit !== null ? (
          <TextInput value={edit} onChangeText={setEdit} keyboardType="decimal-pad" autoFocus selectTextOnFocus accessibilityLabel={label}
            onBlur={() => { onChange(Math.max(min, round(parseNum(edit)))); setEdit(null); }} onSubmitEditing={() => { onChange(Math.max(min, round(parseNum(edit)))); setEdit(null); }}
            style={[{ minWidth: 72, textAlign: 'center', fontSize: 34, color: theme.ink, fontWeight: '700', borderBottomWidth: 2, borderColor: theme.accent, paddingVertical: 0 }, letra]} />
        ) : (
          <Pressable onPress={() => setEdit(fmtKg(value))} accessibilityRole="button" accessibilityLabel={tTreino('ui_estilo.tocar_escrever', { label, v: fmtKg(value), v2: unit ?? '' })} style={{ minWidth: 72, alignItems: 'center' }}>
            <Dot size={38} numberOfLines={1} adjustsFontSizeToFit>{fmtKg(value)}</Dot>
          </Pressable>
        )}
        {btn(step)}
      </View>
      {!!unit && <T size={12} muted>{unit}</T>}
    </View>
  );
}

/** Fila de pontos de progresso (séries feitas e por fazer). */
export function DotRow({ total, done, current, size = 7, label }: { total: number; done: number; current?: number; size?: number; label?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }} accessible accessibilityLabel={label ?? tTreino('ui_estilo.series_feitas', { done, total })}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: i < done ? theme.accent : i === current ? theme.ink : withAlpha(theme.ink, 0.16) }} />
      ))}
    </View>
  );
}

/** Anel de descanso em pontos: 60 pontos à volta; os já passados apagam-se. */
export function DotRing({ progress, size = 220, children }: { progress: number; size?: number; children?: React.ReactNode }) {
  const { theme } = useTheme();
  const N = 60;
  const r = size / 2 - 8;
  const lit = Math.round((1 - Math.min(1, Math.max(0, progress))) * N);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2 - Math.PI / 2;
        const on = i < lit;
        const d = i % 5 === 0 ? 6 : 4;
        return <View key={i} style={{ position: 'absolute', left: size / 2 + r * Math.cos(a) - d / 2, top: size / 2 + r * Math.sin(a) - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: on ? theme.accent : withAlpha(theme.ink, 0.14) }} />;
      })}
      {children}
    </View>
  );
}

/** Imagem do exercício (ou arte em pontos quando não há); com duas imagens, alterna as posições. */
export function ExImage({ images, seed, size, radius, animate = false, label }: { images?: (string | null | undefined)[]; seed: string; size: number; radius?: number; animate?: boolean; label?: string }) {
  const { theme } = useTheme();
  const reduce = useReduceMotion();
  const list = (images ?? []).filter(Boolean) as string[];
  const [f, setF] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!animate || reduce || list.length < 2) return;
    const t = setInterval(() => setF((x) => (x + 1) % list.length), 1000);
    return () => clearInterval(t);
  }, [animate, reduce, list.length]);
  const uri = imgOf(list[f] ?? list[0]);
  if (!uri || failed) return <View style={{ width: size, height: size * (animate ? 0.66 : 1), borderRadius: radius ?? theme.r.m, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' }}><DotArt seed={seed} size={Math.min(size, size * (animate ? 0.66 : 1)) * 0.7} /></View>;
  return <Image source={{ uri }} onError={() => setFailed(true)} resizeMode="cover" accessibilityLabel={label} style={{ width: size, height: size * (animate ? 0.66 : 1), borderRadius: radius ?? theme.r.m, backgroundColor: theme.card }} />;
}

/** Esqueleto de carregamento com pulsação suave (parado com menos movimento). */
export function Skeleton({ h = 18, w = '100%', r, style }: { h?: number; w?: number | `${number}%`; r?: number; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(v, { toValue: 0.5, duration: 700, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [reduce, v]);
  return <Animated.View style={[{ height: h, width: w, borderRadius: r ?? theme.r.s, backgroundColor: withAlpha(theme.ink, 0.08), opacity: v }, style]} />;
}
export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <View style={{ gap: 20 }} accessibilityLabel={tTreino('ui_estilo.carregar')}>
      <Skeleton h={120} r={24} />
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          <Skeleton h={48} w={48} r={14} />
          <View style={{ flex: 1, gap: 8 }}><Skeleton h={14} w="60%" /><Skeleton h={12} w="40%" /></View>
        </View>
      ))}
    </View>
  );
}

/** Bloco com a superfície do tema, sem sombra. Para o essencial; o resto vive em listas com linhas finas. */
export function Panel({ children, style, onPress, label }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const { theme } = useTheme();
  const box = [surfaceStyle(theme), { borderRadius: theme.r.l, padding: theme.sp(20) }, style];
  if (!onPress) return <View style={box}>{children}</View>;
  return <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [...box, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}>{children}</Pressable>;
}

export type TabKey = 'hoje' | 'planos' | 'exercicios' | 'progresso';
export const TABS: { key: TabKey; label: string }[] = [
  { key: 'hoje', get label() { return tTreino('ui_estilo.hoje'); } }, { key: 'planos', get label() { return tTreino('ui_estilo.planos'); } }, { key: 'exercicios', get label() { return tTreino('ui_estilo.exercicios'); } }, { key: 'progresso', get label() { return tTreino('ui_estilo.progresso'); } },
];
export const TAB_H = 64;

/** Barra de separadores em baixo: nome e um ponto de destaque no activo. */
export function TabBar({ value, onChange }: { value: TabKey; onChange: (k: TabKey) => void }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(8, insets.bottom), backgroundColor: theme.bg, borderTopWidth: Math.max(StyleSheet.hairlineWidth, Math.min(theme.stroke, 1)), borderColor: theme.line, flexDirection: 'row' }} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === value;
        return (
          <Pressable key={t.key} onPress={() => { if (!on) { tap('select'); onChange(t.key); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}
            style={{ flex: 1, height: TAB_H - 8, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: on ? theme.accent : 'transparent' }} />
            <T size={13} weight={on ? '700' : '500'} style={{ color: on ? theme.ink : theme.muted }}>{t.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Opção grande de escolha (perguntas iniciais e geradores). */
export function Choice({ title, sub, on, onPress }: { title: string; sub?: string; on: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
      style={({ pressed }) => ({ minHeight: 60, borderRadius: theme.r.m, borderWidth: on ? 2 : 1, borderColor: on ? theme.ink : theme.line, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <View style={{ flex: 1 }}>
        <T size={16} weight="600">{title}</T>
        {!!sub && <T size={13} muted>{sub}</T>}
      </View>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 7 : 1.5, borderColor: on ? theme.accent : theme.line }} />
    </Pressable>
  );
}
