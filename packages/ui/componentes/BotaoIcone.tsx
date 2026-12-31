import React from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { tap, type Vibracao } from './toque';
import { contorno, DESLIGADO, PRESSAO, TOQUE } from './tokens';

export type BotaoIconeProps = {
  /** Nome lido pelos leitores de ecrã. Obrigatório: um símbolo sozinho não diz nada ao TalkBack. */
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  children: React.ReactNode;
  /** Activo: fundo na cor de destaque (por exemplo, gravar ou filtro ligado). */
  active?: boolean;
  disabled?: boolean;
  /** Diâmetro visível. Abaixo de 48 o alvo de toque cresce com hitSlop até 48. */
  size?: number;
  /** contorno (omissão: cartão com linha fina), cheio (cor invertida) ou nu (sem fundo). */
  kind?: 'contorno' | 'cheio' | 'nu';
  haptic?: Vibracao;
  style?: StyleProp<ViewStyle>;
};

/**
 * Botão redondo com um símbolo: voltar, definições, acções do cabeçalho, controlos do leitor.
 * Escala de 0,92 ao carregar, vibração curta e estado desligado a 40%.
 */
export function IconButton({ label, onPress, onLongPress, children, active, disabled, size = 44, kind = 'contorno', haptic = 'light', style }: BotaoIconeProps) {
  const { theme } = useTheme();
  const slop = Math.max(4, Math.ceil((TOQUE - size) / 2));
  const bg = active ? theme.accent : kind === 'cheio' ? theme.invert : kind === 'nu' ? 'transparent' : theme.card;
  return (
    <Pressable onPress={() => { tap(haptic); onPress(); }} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined}
      disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: active || undefined }} hitSlop={slop}
      style={({ pressed }) => [{
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg,
        borderWidth: active || kind !== 'contorno' ? 0 : contorno(theme), borderColor: theme.line,
        opacity: disabled ? DESLIGADO : 1, transform: [{ scale: pressed && !disabled ? PRESSAO.redondo : 1 }],
      }, style]}>
      {children}
    </Pressable>
  );
}
