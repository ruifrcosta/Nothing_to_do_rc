import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

import { load, save } from '../core/storage';

export type MotionPref = 'auto' | 'reduzidas' | 'completas';
let system = false;
let pref: MotionPref = 'auto';
let reduce = false;
const recompute = () => { reduce = pref === 'reduzidas' || (pref === 'auto' && system); };
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { system = v; recompute(); }).catch(() => {});
load<MotionPref>('motion', 'auto').then((v) => { pref = v; recompute(); });

export const getMotionPref = () => pref;
export function setMotionPref(v: MotionPref) { pref = v; recompute(); save('motion', v); }

/** Menos movimento: pedido pelo sistema (em Automático) ou escolhido nas Definições do NOTHING. */
export async function motionReduced() {
  try { system = (await AccessibilityInfo.isReduceMotionEnabled()) ?? system; } catch {}
  recompute();
  return reduce;
}

export function useReduceMotion() {
  const [v, setV] = useState(reduce);
  useEffect(() => {
    motionReduced().then(setV).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setV);
    return () => sub?.remove?.();
  }, []);
  return v;
}

/** Entrada subtil: aparece e sobe 8 px. Sem animação se o sistema pedir menos movimento. */
export function useFadeIn(delay = 0) {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return;
    Animated.timing(v, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay]);
  return { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
}
