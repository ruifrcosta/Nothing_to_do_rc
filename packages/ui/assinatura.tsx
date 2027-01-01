import React, { useEffect, useRef } from 'react';
import { Animated, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useMotionQuality } from './motion';
import { espacoEtiqueta } from './marca';
import { sombraTexto } from './sombra';
import { tUi } from './i18n';

/*
 * Assinatura visual do FDAIE (docs/os/IDENTIDADE-FDAIE.md):
 * - Cursor: traço vertical de cantos redondos na cor de destaque, como o cursor de quem está a escrever. Marca o
 *   agora, o foco e a selecção. Pisca duas vezes quando aparece (só com movimento completo) e depois fica fixo.
 * - Marca: o Cursor, o Ponto ou nada, conforme a escolha do tema (assinatura).
 * - Etiqueta: texto pequeno em mono, com espaçamento largo, para datas, secções e metadados.
 * - Numeral: números grandes na letra dos números do tema, em peso normal.
 */

/** Proporção do Cursor em relação à altura da letra. */
export const CURSOR_ALTURA = 0.78;
export const CURSOR_LARGURA = 0.09;

/** Medidas do Cursor para uma letra de `size` pontos (lógica pura, testada). */
export function medidasCursor(size: number): { w: number; h: number; r: number } {
  const h = Math.max(8, Math.round(size * CURSOR_ALTURA));
  const w = Math.max(2, Math.round(size * CURSOR_LARGURA));
  return { w, h, r: w / 2 };
}

export function Cursor({ size = 16, color, blink = false, style }: { size?: number; color?: string; blink?: boolean; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const level = useMotionQuality();
  const op = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!blink || level !== 'completa') return;
    const a = Animated.sequence([0, 1, 2, 3].map((i) => Animated.timing(op, { toValue: i % 2 ? 1 : 0.15, duration: 260, useNativeDriver: true })));
    a.start();
    return () => a.stop();
  }, [blink, level, op]);
  const m = medidasCursor(size);
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no" style={[{ width: m.w, height: m.h, borderRadius: m.r, backgroundColor: color ?? theme.accent, opacity: op }, style]} />;
}

/** Marca do tema: Cursor, Ponto ou nada. */
export function Marca({ size = 12, color, blink }: { size?: number; color?: string; blink?: boolean }) {
  const { theme } = useTheme();
  if (theme.signature === 'nenhuma') return null;
  if (theme.signature === 'cursor') return <Cursor size={size} color={color} blink={blink} />;
  const d = Math.max(5, Math.round(size * 0.5));
  return <View accessibilityElementsHidden importantForAccessibility="no" style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: color ?? theme.accent }} />;
}

/** Etiqueta: mono pequena com espaçamento largo, ou a letra do texto se o tema preferir. */
export function Etiqueta({ children, size = 11, color, style, upper = true }: { children: React.ReactNode; size?: number; color?: string; style?: StyleProp<TextStyle>; upper?: boolean }) {
  const { theme } = useTheme();
  const mono = !!theme.label;
  return (
    <Text style={[{ fontFamily: theme.label ?? theme.font, fontWeight: mono ? undefined : '600', fontSize: size, letterSpacing: upper ? (mono ? espacoEtiqueta(theme, size) : 0.6) : (mono ? -0.2 : 0), color: color ?? theme.muted, textTransform: upper ? 'uppercase' : 'none' }, !color || color === theme.ink || color === theme.muted ? sombraTexto(theme, size) : null, style]}>
      {children}
    </Text>
  );
}

/**
 * Relógio da identidade: horas e minutos na letra dos números; entre eles o Cursor (FDAIE), dois pontos na cor de
 * destaque (temas de pontos e Ponto) ou dois pontos simples.
 */
export function Numeral({ hh, mm, size = 76, blink = false }: { hh: string; mm: string; size?: number; blink?: boolean }) {
  const { theme } = useTheme();
  const family = theme.numeral ?? theme.dot;
  const base: TextStyle = { fontFamily: family, fontWeight: family ? undefined : '300', color: theme.ink, fontSize: size, lineHeight: Math.round(size * (theme.dotIsMatrix ? 1.08 : 1.12)), letterSpacing: theme.dotIsMatrix ? theme.dotSpacing : -size * 0.035, ...sombraTexto(theme, size) };
  if (theme.signature === 'cursor' && !theme.dotIsMatrix) {
    return (
      <View accessible accessibilityLabel={tUi('assinatura.hora', { hh, mm })} style={{ flexDirection: 'row', alignItems: 'center', gap: Math.round(size * 0.1) }}>
        <Text style={base}>{hh}</Text>
        <Cursor size={size * 0.72} blink={blink} style={{ marginTop: size * 0.06 }} />
        <Text style={base}>{mm}</Text>
      </View>
    );
  }
  return (
    <Text accessibilityLabel={tUi('assinatura.hora', { hh, mm })} style={base}>
      {hh}<Text style={{ color: theme.signature === 'nenhuma' ? theme.ink : theme.accent }}>:</Text>{mm}
    </Text>
  );
}
