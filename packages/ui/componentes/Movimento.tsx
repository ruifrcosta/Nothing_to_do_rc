import React from 'react';
import { Animated, Pressable, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useCountUp, useHeroFade, usePressScale, useStagger } from '../motion';
import { withTap } from './toque';
import { Dot, T } from './Texto';
import { formatNumber } from '@nothing/core/i18n';

/** Item de lista com entrada em cascata: passe a posição (0, 1, 2...). Só os primeiros esperam. */
export function Stagger({ index, children, style }: { index: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const a = useStagger(index);
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
}

/** Herói que troca com uma passagem suave quando a chave muda (capa, faixa, livro em curso). */
export function HeroFade({ id, children, style }: { id: string | number | null | undefined; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const a = useHeroFade(id);
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
}

/** Número que conta até ao valor novo. format recebe o valor intermédio (por omissão, inteiro com espaço nos milhares). */
export function CountUp({ value, format, size = 16, muted, weight, dot, style }: { value: number; format?: (n: number) => string; size?: number; muted?: boolean; weight?: TextStyle['fontWeight']; dot?: boolean; style?: StyleProp<TextStyle> }) {
  const n = useCountUp(value);
  const text = format ? format(n) : formatNumber(Math.round(n));
  return dot ? <Dot size={size} style={style}>{text}</Dot> : <T size={size} muted={muted} weight={weight} style={style}>{text}</T>;
}

/** Pressable com escala de 0,97 e vibração curta, para cartões e linhas próprios. */
export function PressScale({ onPress, onLongPress, children, style, accessibilityLabel, disabled }: { onPress?: () => void; onLongPress?: () => void; children: React.ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string; disabled?: boolean }) {
  const ps = usePressScale();
  return (
    <Animated.View style={ps.style}>
      <Pressable onPress={withTap(onPress)} onLongPress={onLongPress ? withTap(onLongPress, 'warn') : undefined} onPressIn={ps.onPressIn} onPressOut={ps.onPressOut}
        disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={style}>
        {children}
      </Pressable>
    </Animated.View>
  );
}
