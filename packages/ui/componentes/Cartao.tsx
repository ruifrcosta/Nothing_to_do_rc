import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type Theme } from '@nothing/core/theme';
import { withAlpha } from '@nothing/core/temas/cor';
import { DUR, EASE_OUT, useFadeIn } from '../motion';
import { flatChildren, InCard, RowPos } from './contexto';
import { withTap } from './toque';
import { PRESSAO } from './tokens';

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

export type CartaoProps = {
  children: React.ReactNode;
  /** Cartão tocável: escala de 0,97 ao carregar e vibração curta. */
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Atraso da entrada (ms), para cascatas curtas. */
  delay?: number;
  /** card (superfície do tema), invert (destaque escuro) ou accent (cor de destaque, uma vez por ecrã). */
  tone?: 'card' | 'invert' | 'accent';
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

/** Cartão: agrupa conteúdo relacionado. A hierarquia faz-se com a letra; cartão só quando agrupa. */
export function Card({ children, onPress, onLongPress, style, delay = 0, tone = 'card', accessibilityLabel, accessibilityHint }: CartaoProps) {
  const { theme } = useTheme();
  const fade = useFadeIn(delay);
  const scale = useRef(new Animated.Value(1)).current;
  const surface: ViewStyle = tone === 'invert' ? { backgroundColor: theme.invert } : tone === 'accent' ? { backgroundColor: theme.accent } : surfaceStyle(theme);
  const to = (v: number) => Animated.timing(scale, { toValue: v, duration: DUR.press, easing: EASE_OUT, useNativeDriver: true }).start();
  const kids = flatChildren(children);
  const list = kids.length > 0 && kids.every((c) => React.isValidElement(c) && (c.type as { linhaDeLista?: boolean })?.linhaDeLista);
  const body = list
    ? kids.map((c, i) => <RowPos.Provider key={(React.isValidElement(c) && c.key) || i} value={i === kids.length - 1 ? 'last' : 'mid'}>{c}</RowPos.Provider>)
    : children;
  const inner = <InCard.Provider value><View style={[surface, { borderRadius: theme.r.l, padding: theme.sp(20) }, list && { paddingVertical: theme.sp(4) }, style]}>{body}</View></InCard.Provider>;
  return (
    <Animated.View style={[fade, { transform: [...fade.transform, { scale }] }]}>
      {onPress || onLongPress ? (
        <Pressable onPress={withTap(onPress)} onLongPress={onLongPress ? withTap(onLongPress, 'warn') : undefined} onPressIn={() => to(PRESSAO.cartao)} onPressOut={() => to(1)}
          accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint}>{inner}</Pressable>
      ) : inner}
    </Animated.View>
  );
}
