// Conversas: peças visuais (matriz de pontos, autocolantes, forma de onda, linha deslizante, progresso).
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { FONTES, FONTE_PONTOS } from '@nothing/core/temas';
import { T, tap } from '@nothing/ui/kit';
import { useReduceMotion } from '@nothing/ui/motion';
import { unpackGrid, type Grid, type Sticker } from './stickers';

/** Cores dos autocolantes e estados: tiradas do tema (0 = destaque, 1 = tinta, 2 = invertida, depois tons). */
export function useSwatch() {
  const { theme } = useTheme();
  const list = [theme.accent, theme.ink, theme.invert, '#E5322D', '#2F6BEA', '#1E9A5A', '#D9A21B', '#7A4FE0', '#E0457B', '#1BA3B8', '#EE6A1F', '#9CA3AF'];
  return (i: number) => list[((i % list.length) + list.length) % list.length];
}

/** Desenha uma grelha de pontos (acesos e apagados), como os mostradores NOTHING. */
export function DotGrid({ grid, size, color, dim = 0.08 }: { grid: Grid; size: number; color: string; dim?: number }) {
  const { theme } = useTheme();
  const cell = size / Math.max(grid.w, grid.h);
  const d = Math.max(1.5, cell * 0.78);
  const rows: React.ReactNode[] = [];
  for (let y = 0; y < grid.h; y++) {
    const cols: React.ReactNode[] = [];
    for (let x = 0; x < grid.w; x++) {
      const on = grid.bits[y * grid.w + x] === 1;
      cols.push(<View key={x} style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: on ? color : theme.ink, opacity: on ? 1 : dim }} /></View>);
    }
    rows.push(<View key={y} style={{ flexDirection: 'row' }}>{cols}</View>);
  }
  return <View>{rows}</View>;
}

/** Autocolante: pontos animados, texto com letra NOTHING ou imagem recortada. */
export function StickerView({ s, size = 140, label }: { s: Sticker; size?: number; label?: string }) {
  const swatch = useSwatch();
  const reduce = useReduceMotion();
  const [frame, setFrame] = useState(0);
  const frames = s.tipo === 'pontos' ? s.f : [];
  useEffect(() => {
    if (s.tipo !== 'pontos' || frames.length < 2 || reduce) { setFrame(frames.length ? frames.length - 1 : 0); return; }
    const t = setInterval(() => setFrame((f) => (f + 1) % frames.length), 1000 / s.fps);
    return () => clearInterval(t);
  }, [s, reduce]); // eslint-disable-line react-hooks/exhaustive-deps
  const a11y = label ?? (s.tipo === 'pontos' ? `Autocolante: ${s.texto}` : s.tipo === 'texto' ? `Autocolante: ${s.t}` : 'Autocolante com imagem');
  if (s.tipo === 'pontos') {
    const g = unpackGrid(frames[Math.min(frame, frames.length - 1)] ?? '', s.w, s.h);
    return <View accessible accessibilityRole="image" accessibilityLabel={a11y} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>{g && <DotGrid grid={g} size={size} color={swatch(s.cor)} />}</View>;
  }
  if (s.tipo === 'texto') {
    const font = s.letra === FONTE_PONTOS ? FONTE_PONTOS : (Object.values(FONTES).find((f) => f.regular === s.letra)?.negrito ?? undefined);
    const c = swatch(s.cor);
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={a11y} style={{ width: size, minHeight: size * 0.5, alignItems: 'center', justifyContent: 'center', padding: 10, borderRadius: 18, backgroundColor: s.fundo ? c : 'transparent' }}>
        <T size={Math.max(16, Math.min(40, (size * 1.6) / Math.max(4, s.t.length)))} weight="800" style={{ textAlign: 'center', color: s.fundo ? '#FFFFFF' : c, fontFamily: font }}>{s.t}</T>
      </View>
    );
  }
  const radius = s.forma === 'circulo' ? size / 2 : s.forma === 'arredondado' ? size * 0.22 : 4;
  return <Image accessibilityLabel={a11y} source={{ uri: `data:${s.mime};base64,${s.dados}` }} style={{ width: size, height: size, borderRadius: radius }} resizeMode="cover" />;
}

/** Forma de onda da nota de voz, com o que já foi ouvido a cor. */
export function Waveform({ bars, progress = 0, color, height = 28 }: { bars: number[]; progress?: number; color: string; height?: number }) {
  const { theme } = useTheme();
  const list = bars.length ? bars : Array(32).fill(2);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {list.map((b, i) => (
        <View key={i} style={{ width: 3, borderRadius: 2, height: Math.max(3, (b / 15) * height), backgroundColor: i / list.length <= progress ? color : theme.muted, opacity: i / list.length <= progress ? 1 : 0.5 }} />
      ))}
    </View>
  );
}

/** Barra de progresso fina (envio e descarga de anexos). */
export function Progress({ value, color }: { value: number; color?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, height: 3, backgroundColor: color ?? theme.accent }} />
    </View>
  );
}

export type SwipeAction = { label: string; onPress: () => void; tone?: 'accent' | 'ink' };

/**
 * Linha que desliza: para a esquerda mostra as acções da direita, para a direita as da esquerda.
 * Cada acção também está disponível pelos leitores de ecrã (accessibilityActions) e no toque longo.
 */
export function SwipeRow({ children, left = [], right = [], style }: { children: React.ReactNode; left?: SwipeAction[]; right?: SwipeAction[]; style?: ViewStyle }) {
  const { theme } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const open = useRef(0);
  const W = 84;
  const settle = (to: number) => { open.current = to; Animated.spring(x, { toValue: to, useNativeDriver: true, bounciness: 0, speed: 18 }).start(); };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_, g) => {
      const max = left.length * W; const min = -right.length * W;
      x.setValue(Math.max(min, Math.min(max, open.current + g.dx)));
    },
    onPanResponderRelease: (_, g) => {
      const v = open.current + g.dx;
      if (v > W * 0.6 && left.length) { tap('select'); settle(left.length * W); }
      else if (v < -W * 0.6 && right.length) { tap('select'); settle(-right.length * W); }
      else settle(0);
    },
    onPanResponderTerminate: () => settle(0),
  })).current;
  const all = [...left, ...right];
  const run = (a: SwipeAction) => { settle(0); a.onPress(); };
  return (
    <View style={[{ overflow: 'hidden' }, style]}
      accessibilityActions={all.map((a) => ({ name: a.label, label: a.label }))}
      onAccessibilityAction={(e) => { const a = all.find((z) => z.label === e.nativeEvent.actionName); if (a) a.onPress(); }}>
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', justifyContent: 'space-between' }]}>
        <View style={{ flexDirection: 'row' }}>
          {left.map((a) => <Pressable key={a.label} onPress={() => run(a)} style={{ width: W, alignItems: 'center', justifyContent: 'center', backgroundColor: a.tone === 'accent' ? theme.accent : theme.invert }}><T size={12} weight="700" style={{ color: a.tone === 'accent' ? '#FFFFFF' : theme.onInvert, textAlign: 'center' }}>{a.label}</T></Pressable>)}
        </View>
        <View style={{ flexDirection: 'row' }}>
          {right.map((a) => <Pressable key={a.label} onPress={() => run(a)} style={{ width: W, alignItems: 'center', justifyContent: 'center', backgroundColor: a.tone === 'accent' ? theme.accent : theme.invert }}><T size={12} weight="700" style={{ color: a.tone === 'accent' ? '#FFFFFF' : theme.onInvert, textAlign: 'center' }}>{a.label}</T></Pressable>)}
        </View>
      </View>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }], backgroundColor: theme.bg }}>{children}</Animated.View>
    </View>
  );
}

/** Interruptor em linha (definições). */
export function Interruptor({ title, subtitle, value, onChange, disabled }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={disabled ? undefined : () => { tap('select'); onChange(!value); }} accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} accessibilityLabel={title} accessibilityHint={subtitle}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flex: 1 }}>
        <T size={16} weight="600">{title}</T>
        {!!subtitle && <T size={13} muted>{subtitle}</T>}
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: value ? theme.accent : theme.line, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' }} />
      </View>
    </Pressable>
  );
}

/** Anel de pontos à volta do avatar nos estados (aceso = por ver). */
export function StatusRing({ children, unseen, total, size = 60 }: { children: React.ReactNode; unseen: number; total: number; size?: number }) {
  const { theme } = useTheme();
  const n = Math.min(24, Math.max(12, total * 6));
  const dots = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r = size / 2 - 2;
    const seg = Math.floor((i / n) * total);
    const lit = seg >= total - unseen;
    return <View key={i} style={{ position: 'absolute', left: size / 2 + Math.cos(a) * r - 2, top: size / 2 + Math.sin(a) * r - 2, width: 4, height: 4, borderRadius: 2, backgroundColor: lit ? theme.accent : theme.muted, opacity: lit ? 1 : 0.4 }} />;
  });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {dots}
      {children}
    </View>
  );
}

/** Efeito "pontos": uma onda de pontos que se acendem e apagam por trás do balão. Respeita movimento reduzido. */
export function DotsEffect({ play, onDone }: { play: boolean; onDone?: () => void }) {
  const { theme } = useTheme();
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!play) return;
    if (reduce) { onDone?.(); return; }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 1100, useNativeDriver: true }).start(() => onDone?.());
  }, [play]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!play || reduce) return null;
  const dots = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return (
      <Animated.View key={i} pointerEvents="none" style={{
        position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent,
        opacity: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * 70] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * 40] }) }],
      }} />
    );
  });
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>{dots}</View>;
}
