import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing } from 'react-native';

import { load, save } from '@nothing/core/storage';
import { noteTaskOrigin } from '@nothing/core/tasks';
import { Ponto } from '@nothing/native';

/*
 * Qualidade das animações do NOTHING.
 * Completa: todas as animações. Reduzida: sem movimento decorativo (cascatas, escalas, contagens),
 * as passagens entre ecrãs ficam em fades curtos. Desligada: nada se anima, os valores saltam para o fim.
 * Automática decide pela opção de menos movimento do Android, pela poupança de bateria,
 * pela versão do Android e pela fluidez medida no próprio telefone.
 */
export type MotionQuality = 'auto' | 'completa' | 'reduzida' | 'desligada';
export type MotionLevel = Exclude<MotionQuality, 'auto'>;
/** Nomes antigos, guardados por versões anteriores. */
export type MotionPref = MotionQuality;

let system = false;
let powerSave = false;
let oldAndroid = false;
let framesSlow = false;
let pref: MotionQuality = 'auto';
let level: MotionLevel = 'completa';
let reduce = false;
let autoReason = 'O telefone está fluido e sem poupança de bateria.';
const levelListeners = new Set<(l: MotionLevel) => void>();

const migrate = (v: unknown): MotionQuality =>
  v === 'completas' ? 'completa' : v === 'reduzidas' ? 'reduzida' : v === 'completa' || v === 'reduzida' || v === 'desligada' ? v : 'auto';

function recompute() {
  let next: MotionLevel;
  if (pref !== 'auto') next = pref;
  else if (system) { next = 'reduzida'; autoReason = 'O Android pede menos movimento.'; }
  else if (powerSave) { next = 'reduzida'; autoReason = 'A poupança de bateria está ligada.'; }
  else if (oldAndroid) { next = 'reduzida'; autoReason = 'Esta versão do Android é antiga e as animações completas pesam.'; }
  else if (framesSlow) { next = 'reduzida'; autoReason = 'Este telefone mostrou quebras de fluidez em duas medições.'; }
  else { next = 'completa'; autoReason = 'O telefone está fluido e sem poupança de bateria.'; }
  reduce = next !== 'completa';
  if (next !== level) { level = next; levelListeners.forEach((f) => f(next)); }
}

function readPower() {
  try { powerSave = !!Ponto?.controlState()?.powerSave; } catch {}
  try { const d = Ponto?.device(); oldAndroid = !!d && !!d.sdk && d.sdk < 28; } catch {}
}

/**
 * Mede a fluidez: média dos intervalos entre 45 imagens. Corre duas vezes, longe do arranque;
 * só conta como telefone lento se as duas medições mostrarem quebras.
 */
let slowRuns = 0;
function measureFrames(last = false) {
  if (typeof requestAnimationFrame !== 'function' || AppState.currentState !== 'active') return;
  let n = 0; let prev = 0; let total = 0; let long = 0;
  const step = (t: number) => {
    if (prev) { const d = t - prev; total += d; if (d > 34) long++; n++; }
    prev = t;
    if (n < 45) { requestAnimationFrame(step); return; }
    if (total / n > 24 && long > 6) slowRuns++;
    if (last) { framesSlow = slowRuns >= 2; recompute(); }
  };
  requestAnimationFrame(step);
}

AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { system = v; recompute(); }).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => { system = v; recompute(); });
load<unknown>('motion', 'auto').then((v) => { pref = migrate(v); readPower(); recompute(); });
setTimeout(() => measureFrames(false), 8000);
setTimeout(() => measureFrames(true), 40000);
AppState.addEventListener('change', (s) => { if (s === 'active') { readPower(); recompute(); } });

/** Preferência escolhida nas Definições (pode ser Automática). */
export const getMotionQuality = () => pref;
export function setMotionQuality(v: MotionQuality) { pref = v; readPower(); recompute(); save('motion', v); }
/** Nível em vigor agora: completa, reduzida ou desligada. Todas as animações podem ler este valor. */
export const motionQuality = (): MotionLevel => level;
/** Porque é que a qualidade Automática escolheu o nível actual. */
export const motionAutoReason = () => autoReason;
export function useMotionQuality(): MotionLevel {
  const [l, setL] = useState<MotionLevel>(level);
  useEffect(() => { levelListeners.add(setL); setL(level); return () => { levelListeners.delete(setL); }; }, []);
  return l;
}

/** Compatibilidade com as Definições antigas. */
export const getMotionPref = getMotionQuality;
export const setMotionPref = setMotionQuality;

/** Menos movimento: qualidade Reduzida ou Desligada, escolhida ou decidida em Automática. */
export async function motionReduced() {
  try { system = (await AccessibilityInfo.isReduceMotionEnabled()) ?? system; } catch {}
  recompute();
  return reduce;
}

export function useReduceMotion() {
  const l = useMotionQuality();
  return l !== 'completa';
}

/** Duração ajustada à qualidade: inteira em Completa, 60% em Reduzida, zero em Desligada. */
export function motionDuration(ms: number) {
  return level === 'completa' ? ms : level === 'reduzida' ? Math.round(ms * 0.6) : 0;
}

/**
 * Anima um valor conforme a qualidade: mola em Completa, transição curta em Reduzida, salto em Desligada.
 * Devolve a animação iniciada (ou null quando saltou).
 */
export function animateValue(v: Animated.Value | Animated.ValueXY, toValue: number | { x: number; y: number },
  opts: { spring?: { stiffness: number; damping: number; mass: number; overshootClamping: boolean }; duration?: number; velocity?: number; done?: () => void } = {}) {
  if (level === 'desligada') { (v as any).setValue(toValue); opts.done?.(); return null; }
  let a: Animated.CompositeAnimation;
  // Atenção: com Animated.ValueXY, o React Native desdobra cada chave da configuração em x e y,
  // por isso uma chave com valor undefined (por exemplo velocity) rebenta com "Cannot read property 'x'".
  if (level === 'completa' && opts.spring) {
    const cfg: any = { toValue, ...opts.spring, useNativeDriver: true };
    if (typeof opts.velocity === 'number') cfg.velocity = v instanceof Animated.ValueXY ? { x: opts.velocity, y: opts.velocity } : opts.velocity;
    a = Animated.spring(v as any, cfg);
  }
  else a = Animated.timing(v as any, { toValue: toValue as any, duration: level === 'completa' ? (opts.duration ?? DUR.enter) : 140, easing: EASE_OUT, useNativeDriver: true });
  a.start(() => opts.done?.());
  return a;
}

/* Origem do último toque num ícone, para a app abrir a crescer a partir dele. */
let origin: { x: number; y: number; at: number } | null = null;
export function setLaunchOrigin(x: number, y: number) { origin = { x, y, at: Date.now() }; noteTaskOrigin(x, y); }
/** Devolve a origem se o toque foi há menos de 1,2 segundos (e esquece-a). */
export function takeLaunchOrigin() {
  const o = origin;
  origin = null;
  return o && Date.now() - o.at < 1200 ? o : null;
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
