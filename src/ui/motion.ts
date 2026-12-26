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

/*
 * Curvas e molas do NOTHING, segundo as regras de animação de interfaces (Emil Kowalski, Apple):
 * entradas e saídas com ease-out forte; movimento no ecrã com ease-in-out; nunca ease-in;
 * interface abaixo de 300 ms (folhas até 400 ms); molas criticamente amortecidas por omissão,
 * com um pouco de ressalto só quando há um gesto com velocidade.
 */
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
export const EASE_DRAWER = Easing.bezier(0.32, 0.72, 0, 1);
export const DUR = { press: 160, small: 180, enter: 220, sheet: 320, exit: 200 } as const;

/** Converte a mola da Apple (resposta em segundos, amortecimento 0 a 1) para o Animated do React Native. */
export function spring(response: number, damping = 1) {
  const k = Math.pow((2 * Math.PI) / response, 2);
  return { stiffness: k, damping: 2 * damping * Math.sqrt(k), mass: 1, overshootClamping: damping >= 1 };
}
export const SPRING = { ui: spring(0.35, 1), sheet: spring(0.32, 0.86), flick: spring(0.38, 0.8) };

/** Resistência progressiva para lá do limite, em vez de parar de repente. */
export function rubberband(overshoot: number, dimension = 600, c = 0.55) {
  return (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));
}

export const isReduced = () => reduce;

/** Entrada subtil: aparece e sobe 8 px com ease-out forte. Sem animação se o sistema pedir menos movimento. */
export function useFadeIn(delay = 0) {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return;
    Animated.timing(v, { toValue: 1, duration: DUR.enter, delay, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [v, delay]);
  return { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
}
