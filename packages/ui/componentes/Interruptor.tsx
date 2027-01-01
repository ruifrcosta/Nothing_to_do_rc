import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { animateValue } from '../motion';
import { InCard, RowPos } from './contexto';
import { tap } from './toque';
import { DESLIGADO, linha, MOLA, PRESSAO } from './tokens';
import { T } from './Texto';

export type InterruptorProps = {
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
  /** Nome para o TalkBack quando o interruptor está sozinho (numa SwitchRow, o título da linha já o diz). */
  label?: string;
};

const W = 52;
const H = 32;
const K = 24;

/**
 * Interruptor do FDAIE: pista em pílula e botão redondo que desliza com a mola rápida, sem ressalto.
 * Ligado: pista na cor de destaque. Lido pelo TalkBack como interruptor, com o estado.
 */
export function Switch({ value, onValueChange, disabled, label }: InterruptorProps) {
  const { theme } = useTheme();
  const x = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => { animateValue(x, value ? 1 : 0, { spring: MOLA.ui, duration: 160 }); }, [value, x]);
  const pad = (H - K) / 2;
  return (
    <Pressable onPress={() => { tap('select'); onValueChange(!value); }} disabled={disabled} hitSlop={8}
      accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled: !!disabled }}
      style={{ opacity: disabled ? DESLIGADO : 1 }}>
      <View style={{ width: W, height: H, borderRadius: H / 2, backgroundColor: value ? theme.accent : theme.line, justifyContent: 'center' }}>
        <Animated.View style={{
          width: K, height: K, borderRadius: K / 2, backgroundColor: value ? theme.accentInk : theme.solid,
          transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [pad, W - K - pad] }) }],
        }} />
      </View>
    </Pressable>
  );
}

export type LinhaInterruptorProps = InterruptorProps & { title: string; subtitle?: string; left?: React.ReactNode };

/**
 * Linha com interruptor: toda a linha alterna (alvo grande), o estado vê-se no interruptor e não no título.
 * Substitui as linhas "Coisa: ligado" e "Coisa: desligado" que mudavam de texto ao tocar.
 */
export function SwitchRow({ title, subtitle, value, onValueChange, disabled, left }: LinhaInterruptorProps) {
  const { theme } = useTheme();
  const flat = React.useContext(InCard);
  const pos = React.useContext(RowPos);
  return (
    <Pressable onPress={() => { tap('select'); onValueChange(!value); }} disabled={disabled}
      accessibilityRole="switch" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title} accessibilityState={{ checked: value, disabled: !!disabled }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: theme.sp(flat ? 12 : 16), minHeight: theme.touch(56), borderBottomWidth: pos === 'last' ? 0 : linha(theme, 1.5), borderColor: theme.line, opacity: disabled ? DESLIGADO : 1, transform: [{ scale: pressed ? PRESSAO.linha : 1 }] })}>
      {left}
      <View style={{ flex: 1 }}>
        <T size={16} weight="600" numberOfLines={2}>{title}</T>
        {!!subtitle && <T size="nota" muted numberOfLines={3}>{subtitle}</T>}
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch value={value} onValueChange={onValueChange} disabled={disabled} />
      </View>
    </Pressable>
  );
}
(SwitchRow as unknown as { linhaDeLista: boolean }).linhaDeLista = true;
