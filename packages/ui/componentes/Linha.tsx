import React from 'react';
import { I18nManager, Pressable, View, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { InCard, RowPos } from './contexto';
import { tap } from './toque';
import { DESLIGADO, linha, PRESSAO } from './tokens';
import { T } from './Texto';

/** Seta para a direita (abre um ecrã). Espelha nas línguas da direita para a esquerda. */
export function Chevron({ color }: { color: string }) {
  return <View style={{ width: 8, height: 8, borderRightWidth: 2, borderTopWidth: 2, borderColor: color, transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }, { rotate: '45deg' }], marginEnd: 4 }} />;
}

export type LinhaProps = {
  title: string;
  subtitle?: string;
  /** Valor actual à direita, em letra secundária (por exemplo, "Automático"). Fica antes da seta. */
  value?: string;
  /** Peça à direita (interruptor, distintivo, botão). Substitui a seta. */
  right?: React.ReactNode;
  left?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Acção destrutiva (apagar, sair): título na cor de perigo, sem seta. */
  destructive?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
};

/**
 * Linha de lista: título, apoio, valor e seta. Dentro de um cartão, com separador fino entre linhas e sem
 * separador depois da última. 56 de altura mínima. Tocar abre ou alterna; toque longo abre o menu.
 */
export function Row({ title, subtitle, value, right, onPress, left, onLongPress, destructive, disabled, accessibilityHint }: LinhaProps) {
  const { theme } = useTheme();
  const flat = React.useContext(InCard);
  const pos = React.useContext(RowPos);
  const box: ViewStyle = { paddingVertical: theme.sp(flat ? 12 : 16), minHeight: theme.touch(56), borderBottomWidth: pos === 'last' ? 0 : linha(theme, 1.5), borderColor: theme.line };
  const interactive = !!(onPress || onLongPress) && !disabled;
  return (
    <Pressable onPress={onPress ? () => { tap(destructive ? 'warn' : 'light'); onPress(); } : undefined} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined}
      disabled={!interactive} accessibilityRole={onPress ? 'button' : undefined} accessibilityHint={accessibilityHint}
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: disabled ? DESLIGADO : 1, transform: [{ scale: pressed ? PRESSAO.linha : 1 }] }, box]}>
      {left}
      <View style={{ flex: 1 }}>
        <T size={16} weight="600" numberOfLines={2} tone={destructive ? 'danger' : undefined}>{title}</T>
        {!!subtitle && <T size="nota" muted numberOfLines={2}>{subtitle}</T>}
      </View>
      {!!value && <T size="apoio" muted numberOfLines={1} style={{ maxWidth: '40%' }}>{value}</T>}
      {right ?? (onPress && !destructive ? <Chevron color={theme.muted} /> : null)}
    </Pressable>
  );
}
(Row as unknown as { linhaDeLista: boolean }).linhaDeLista = true;
