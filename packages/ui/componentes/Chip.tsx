import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Gutter, InCard } from './contexto';
import { withTap } from './toque';
import { contorno, DESLIGADO, LETRA } from './tokens';
import { useLetra } from './Texto';

export type ChipProps = {
  label: string;
  /** Escolhido: fundo invertido. Lido pelo TalkBack como seleccionado. */
  active?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  /** Número à direita (resultados, filtros). */
  count?: number;
  accessibilityLabel?: string;
};

/**
 * Pastilha de escolha: filtros, categorias e escolhas curtas. 36 de altura com alvo de toque de 48.
 * Para duas a quatro opções exclusivas que mudam a vista, usar Segmented.
 */
export function Chip({ label, active, onPress, disabled, count, accessibilityLabel }: ChipProps) {
  const { theme } = useTheme();
  const letra = useLetra();
  const fg = active ? theme.onInvert : theme.ink;
  return (
    <Pressable onPress={withTap(onPress, 'select')} disabled={disabled} hitSlop={6} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? (count !== undefined ? `${label}, ${count}` : label)}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={({ pressed }) => ({ paddingHorizontal: theme.sp(16), minHeight: Math.max(32, theme.sp(36)), flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: theme.r.pill, backgroundColor: active ? theme.invert : 'transparent', borderWidth: contorno(theme), borderColor: active ? theme.invert : theme.line, opacity: disabled ? DESLIGADO : pressed ? 0.7 : 1 })}>
      <Text style={[{ color: fg, fontSize: LETRA.apoio }, letra]}>{label}</Text>
      {count !== undefined && <Text style={[{ color: active ? theme.onInvert : theme.muted, fontSize: LETRA.legenda }, letra]}>{count}</Text>}
    </Pressable>
  );
}

/** Fila de chips que rola na horizontal até à beira do ecrã (o último vê-se a entrar, em vez de cortado). */
export function Chips({ children, wrap = false }: { children: React.ReactNode; /** Em várias linhas, sem rolar. */ wrap?: boolean }) {
  const inCard = React.useContext(InCard);
  const gutter = React.useContext(Gutter);
  if (wrap) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
  const g = inCard ? 0 : gutter;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={g ? { marginHorizontal: -g } : undefined} contentContainerStyle={{ gap: 8, paddingHorizontal: g }}>{children}</ScrollView>;
}
