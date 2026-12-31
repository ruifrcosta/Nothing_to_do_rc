import React from 'react';
import { ActivityIndicator, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { tap } from './toque';
import { contorno, DESLIGADO, LETRA, PRESSAO, TOQUE } from './tokens';
import { useLetra } from './Texto';

export type BotaoProps = {
  label: string;
  onPress?: () => void;
  /**
   * solid: acção principal (uma por ecrã). accent: a acção que pede atenção (gravar, começar).
   * ghost: secundária, com contorno. danger: apagar, sair, retirar (pede confirmação antes).
   * text: terciária, só texto (Cancelar, Ver tudo).
   */
  kind?: 'solid' | 'ghost' | 'accent' | 'danger' | 'text';
  /** m: 48 de altura (omissão). s: 40, com alvo de toque de 48. */
  size?: 'm' | 's';
  disabled?: boolean;
  /** A trabalhar: mostra um indicador no lugar do texto e não aceita toques. */
  loading?: boolean;
  /** Símbolo antes do texto. */
  icon?: React.ReactNode;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

/** Botão em pílula. Escala de 0,97 ao carregar, vibração curta, desligado a 40%. */
export function Button({ label, onPress, kind = 'solid', size = 'm', disabled, loading, icon, accessibilityHint, style }: BotaoProps) {
  const { theme } = useTheme();
  const off = !!disabled || !!loading;
  const bg = kind === 'solid' ? theme.invert : kind === 'accent' ? theme.accent : kind === 'danger' ? theme.danger : 'transparent';
  const fg = kind === 'solid' ? theme.onInvert : kind === 'accent' ? theme.accentInk : kind === 'danger' ? theme.onInvert : kind === 'text' ? theme.accent : theme.ink;
  const letra = useLetra('600');
  const h = size === 's' ? 40 : theme.touch(TOQUE);
  return (
    <Pressable onPress={onPress ? () => { tap(kind === 'danger' ? 'warn' : 'light'); onPress(); } : undefined} disabled={off}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint} accessibilityState={{ disabled: off, busy: !!loading }}
      hitSlop={size === 's' ? 4 : undefined}
      style={({ pressed }) => [{
        minHeight: h, paddingHorizontal: kind === 'text' ? theme.sp(12) : theme.sp(size === 's' ? 16 : 20), borderRadius: theme.r.pill,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: bg,
        borderWidth: kind === 'ghost' ? contorno(theme) : 0, borderColor: theme.line,
        opacity: disabled ? DESLIGADO : 1, transform: [{ scale: pressed && !off ? PRESSAO.cartao : 1 }],
      }, style]}>
      {loading ? <ActivityIndicator size="small" color={fg} /> : (
        <>
          {icon ? <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{icon}</View> : null}
          <Text numberOfLines={1} style={[{ color: fg, fontSize: size === 's' ? LETRA.apoio : 15, fontWeight: '600' }, letra]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}
