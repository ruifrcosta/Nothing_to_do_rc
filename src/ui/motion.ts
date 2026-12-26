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

/*
 * Ajudas partilhadas para os ecrãs. Tudo abaixo de 300 ms, com ease-out forte e sem animar a partir de escala 0.
 * Com menos movimento pedido, os valores ficam logo no fim.
 */

/** Passo e limite da entrada em cascata: só os primeiros itens esperam, para a lista não demorar. */
export const STAGGER = { step: 24, max: 3 } as const;

/** Entrada em cascata de uma lista: cada item aparece e sobe 8 px, com um atraso pequeno conforme a posição. */
export function useStagger(index: number) {
  return useFadeIn(Math.min(Math.max(0, index), STAGGER.max) * STAGGER.step);
}

/** Escala ao carregar (0,97 em 160 ms), para Pressables próprios. */
export function usePressScale(to = 0.97) {
  const scale = useRef(new Animated.Value(1)).current;
  const run = (v: number) => {
    if (reduce) { scale.setValue(1); return; }
    Animated.timing(scale, { toValue: v, duration: DUR.press, easing: EASE_OUT, useNativeDriver: true }).start();
  };
  return { style: { transform: [{ scale }] }, onPressIn: () => run(to), onPressOut: () => run(1) };
}

/**
 * Troca de herói (capa, título do que está a tocar, livro em curso): quando a chave muda,
 * o conteúdo novo aparece com opacidade e escala de 0,97 para 1, como uma passagem suave entre ecrãs.
 */
export function useHeroFade(key: string | number | null | undefined) {
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduce) { v.setValue(1); return; }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: DUR.enter, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [key, v]);
  return { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] };
}

/** Número que conta até ao valor novo em até 280 ms (passos, totais, saldos). */
export function useCountUp(value: number, duration = 280) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (reduce || !Number.isFinite(value) || start === value) { from.current = value; setShown(value); return; }
    const v = new Animated.Value(0);
    const id = v.addListener(({ value: t }) => setShown(start + (value - start) * t));
    Animated.timing(v, { toValue: 1, duration: Math.min(duration, 290), easing: EASE_OUT, useNativeDriver: false }).start(() => { from.current = value; setShown(value); });
    return () => { v.removeListener(id); v.stopAnimation(); from.current = value; };
  }, [value, duration]);
  return shown;
}

/** Valor de 0 a 1 que corre uma vez ao montar e de novo sempre que o gatilho muda (ícones animados). */
export function usePlay(trigger: unknown, duration = 280, auto = true) {
  const v = useRef(new Animated.Value(auto && !reduce ? 0 : 1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; if (!auto) return; }
    if (reduce) { v.setValue(1); return; }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: Math.min(duration, 290), easing: EASE_OUT, useNativeDriver: true }).start();
  }, [trigger, v]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
