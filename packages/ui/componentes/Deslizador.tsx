import React, { useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { tap } from './toque';
import { DESLIGADO, TOQUE } from './tokens';
import { T } from './Texto';

export type DeslizadorProps = {
  value: number;
  onChange: (v: number) => void;
  /** Ao largar (gravar, pedir ao servidor). */
  onCommit?: (v: number) => void;
  min?: number;
  max?: number;
  /** Passo (por exemplo 1 para inteiros, 0.05 para volume). */
  step?: number;
  /** Nome para o TalkBack (por exemplo, "Volume"). Obrigatório. */
  label: string;
  /** Texto do valor para o TalkBack (por omissão, o número). */
  format?: (v: number) => string;
  disabled?: boolean;
  /** Ponto de partida da parte cheia (por exemplo 0 num equalizador de -12 a +12 dB). Por omissão, o mínimo. */
  origin?: number;
  /** Mostra o nome e o valor por cima da pista. */
  heading?: boolean;
  style?: StyleProp<ViewStyle>;
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Valor do deslizador para uma posição x numa pista de largura w (lógica pura, testada). */
export function valorNaPista(x: number, w: number, min: number, max: number, step: number) {
  if (w <= 0) return min;
  const raw = min + clamp(x / w, 0, 1) * (max - min);
  const v = step > 0 ? Math.round((raw - min) / step) * step + min : raw;
  return clamp(Number(v.toFixed(6)), min, max);
}

/**
 * Deslizador: pista fina, parte cheia na cor de destaque e botão redondo. Tocar ou arrastar em qualquer ponto
 * da pista; vibração ao passar por cada passo inteiro. Para o TalkBack é ajustável (deslizar para cima ou baixo).
 */
export function Slider({ value, onChange, onCommit, min = 0, max = 1, step = 0, label, format, disabled, origin, heading, style }: DeslizadorProps) {
  const { theme } = useTheme();
  const [w, setW] = useState(0);
  const ref = useRef({ w: 0, last: value, start: 0, onChange, onCommit, min, max, step, disabled });
  ref.current = { ...ref.current, w, onChange, onCommit, min, max, step, disabled };
  const set = (x: number, fim = false) => {
    const r = ref.current;
    const v = valorNaPista(x, r.w, r.min, r.max, r.step);
    if (v !== r.last) { if (r.step >= 1 || (r.step > 0 && (r.max - r.min) / r.step <= 20)) tap('select'); r.last = v; r.onChange(v); }
    if (fim) r.onCommit?.(v);
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !ref.current.disabled,
    onMoveShouldSetPanResponder: () => !ref.current.disabled,
    onPanResponderTerminationRequest: () => false,
    // Posição do toque no início e depois o deslocamento: locationX muda de referência quando o dedo sai da pista.
    onPanResponderGrant: (e) => { ref.current.start = e.nativeEvent.locationX; set(ref.current.start); },
    onPanResponderMove: (_, g) => set(ref.current.start + g.dx),
    onPanResponderRelease: (_, g) => set(ref.current.start + g.dx, true),
  })).current;
  const frac = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;
  const passo = step > 0 ? step : (max - min) / 20;
  const texto = format ? format(value) : String(Math.round(value * 100) / 100);
  const o = origin !== undefined && max > min ? clamp((origin - min) / (max - min), 0, 1) : 0;
  const pista = (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} {...pan.panHandlers}
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: texto }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const v = clamp(value + (e.nativeEvent.actionName === 'increment' ? passo : -passo), min, max);
        onChange(v); onCommit?.(v);
      }}
      style={[{ height: TOQUE, justifyContent: 'center', opacity: disabled ? DESLIGADO : 1 }, style]}>
      <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: theme.line }}>
        <View style={{ position: 'absolute', left: `${Math.min(frac, o) * 100}%`, width: `${Math.abs(frac - o) * 100}%`, height: 4, borderRadius: 2, backgroundColor: theme.accent }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, Math.min(w - 24, frac * w - 12)), width: 24, height: 24, borderRadius: 12, backgroundColor: theme.solid, borderWidth: 2, borderColor: theme.accent }} />
    </View>
  );
  if (!heading) return pista;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <T size="apoio">{label}</T>
        <T size="apoio" muted style={{ fontVariant: ['tabular-nums'] }}>{texto}</T>
      </View>
      {pista}
    </View>
  );
}
