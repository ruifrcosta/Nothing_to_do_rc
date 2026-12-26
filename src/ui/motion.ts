import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

let reduce = false;
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => (reduce = v)).catch(() => {});

export function useReduceMotion() {
  const [v, setV] = useState(reduce);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(setV).catch(() => {});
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
