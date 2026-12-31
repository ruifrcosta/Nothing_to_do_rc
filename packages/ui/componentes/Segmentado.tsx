import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { animateValue } from '../motion';
import { tap } from './toque';
import { linha, MOLA } from './tokens';
import { T } from './Texto';

export type SegmentadoProps<K extends string> = {
  /** Duas a quatro opções: [chave, nome]. Mais do que isso, usar Chips. */
  options: readonly (readonly [K, string])[];
  value: K;
  onChange: (k: K) => void;
  style?: StyleProp<ViewStyle>;
  /** Nome do grupo para o TalkBack (por exemplo, "Ordenar por"). */
  label?: string;
};

/**
 * Controlo segmentado: escolha exclusiva entre duas a quatro vistas (Dia, Semana, Mês). A pastilha escolhida
 * desliza com a mola rápida até à nova opção; com menos movimento, salta. 44 de altura com alvo de 48.
 */
export function Segmented<K extends string>({ options, value, onChange, style, label }: SegmentadoProps<K>) {
  const { theme } = useTheme();
  const [w, setW] = useState(0);
  const idx = Math.max(0, options.findIndex(([k]) => k === value));
  const x = useRef(new Animated.Value(idx)).current;
  useEffect(() => { animateValue(x, idx, { spring: MOLA.ui, duration: 180 }); }, [idx, x]);
  const seg = w > 0 ? (w - 8) / options.length : 0;
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  return (
    <View onLayout={onLayout} accessibilityRole="tablist" accessibilityLabel={label}
      style={[{ flexDirection: 'row', padding: 4, minHeight: 44, borderRadius: theme.r.pill, backgroundColor: theme.card, borderWidth: linha(theme), borderColor: theme.line }, style]}>
      {seg > 0 && (
        <Animated.View pointerEvents="none" style={{
          position: 'absolute', top: 4, bottom: 4, left: 4, width: seg, borderRadius: theme.r.pill, backgroundColor: theme.invert,
          transform: [{ translateX: x.interpolate({ inputRange: [0, Math.max(1, options.length - 1)], outputRange: [0, seg * Math.max(1, options.length - 1)] }) }],
        }} />
      )}
      {options.map(([k, nome]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => { if (!on) { tap('select'); onChange(k); } }} hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={nome}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: theme.r.pill, ...(seg > 0 ? null : on ? { backgroundColor: theme.invert } : null) }}>
            <T size="apoio" weight="600" numberOfLines={1} style={{ color: on ? theme.onInvert : theme.ink }}>{nome}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
