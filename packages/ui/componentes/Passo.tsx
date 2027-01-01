import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { IconButton } from './BotaoIcone';
import { T } from './Texto';

import { tUi } from '../i18n';
export type PassoProps = {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Nome para o TalkBack (por exemplo, "Repetições"). */
  label: string;
  /** Texto do valor no meio (por omissão, o número com vírgula decimal). */
  format?: (v: number) => string;
  /** Unidade por baixo do número (kg, min, copos). */
  unit?: string;
};

const fmt = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

function Sinal({ plus, color }: { plus?: boolean; color: string }) {
  return (
    <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 14, height: 2, borderRadius: 1, backgroundColor: color }} />
      {plus && <View style={{ position: 'absolute', width: 2, height: 14, borderRadius: 1, backgroundColor: color }} />}
    </View>
  );
}

/** Menos, valor e mais: números pequenos (repetições, copos de água, minutos). Ajustável pelo TalkBack. */
export function Stepper({ value, onChange, min = 0, max = 9999, step = 1, label, format = fmt, unit }: PassoProps) {
  const { theme } = useTheme();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 1000) / 1000)));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: `${format(value)}${unit ? ` ${unit}` : ''}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))}>
      <IconButton label={tUi('passo.menos', { label: label.toLowerCase() })} haptic="select" disabled={value <= min} onPress={() => set(value - step)}><Sinal color={theme.ink} /></IconButton>
      <View style={{ minWidth: 64, alignItems: 'center' }}>
        <T size="titulo" weight="700" style={{ fontVariant: ['tabular-nums'] }}>{format(value)}</T>
        {!!unit && <T size="legenda" muted>{unit}</T>}
      </View>
      <IconButton label={tUi('passo.mais', { label: label.toLowerCase() })} haptic="select" disabled={value >= max} onPress={() => set(value + step)}><Sinal plus color={theme.ink} /></IconButton>
    </View>
  );
}
