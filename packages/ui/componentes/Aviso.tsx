import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { DUR, EASE_OUT, isReduced } from '../motion';
import { tap } from './toque';
import { elevacao } from './tokens';
import { T } from './Texto';
import { usePlayerInset } from './Ecra';

/*
 * Aviso flutuante (toast) no fundo do ecrã, com uma acção opcional (Desfazer), durante alguns segundos.
 * Confirma o que acabou de acontecer sem interromper: "Nota apagada. Desfazer". Para perguntas, usar alerta().
 *   aviso('Copiado')                                  (global, qualquer ecrã)
 *   const s = useAviso(); s.show('Apagada', { label: 'Desfazer', run }); ... {s.node}   (local a um ecrã)
 */

export type AccaoAviso = { label: string; run: () => void };
type Item = { id: number; label: string; action?: AccaoAviso; ms: number };

/** Barra do aviso, invertida (contraste com qualquer ecrã), a subir 16 pontos ao entrar. */
export function AvisoBarra({ label, action, onDone, bottom = 96 }: { label: string; action?: AccaoAviso; onDone: () => void; bottom?: number }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const player = usePlayerInset();
  const v = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: isReduced() ? 0 : DUR.enter, easing: EASE_OUT, useNativeDriver: true }).start(); }, [v]);
  return (
    <Animated.View accessibilityLiveRegion="polite" pointerEvents="box-none"
      style={{ position: 'absolute', left: 16, right: 16, bottom: bottom + insets.bottom + player, alignItems: 'center', opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] }}>
      <View style={[{ width: '100%', maxWidth: 520, flexDirection: 'row', alignItems: 'center', gap: 12, paddingStart: 20, paddingEnd: 8, minHeight: 52, borderRadius: theme.rad(20), backgroundColor: theme.invert }, elevacao(theme, 2)]}>
        <T size="apoio" style={{ flex: 1, color: theme.onInvert, paddingVertical: 12 }} numberOfLines={3}>{label}</T>
        {action && (
          <Pressable onPress={() => { tap('select'); action.run(); onDone(); }} accessibilityRole="button" accessibilityLabel={action.label} hitSlop={8}
            style={{ minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' }}>
            <T size={15} weight="700" tone="accent">{action.label}</T>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

/** Aviso local a um ecrã (por exemplo, por cima de uma lista com Desfazer). Pôr {node} no fim do ecrã. */
export function useAviso(ms = 5000) {
  const [s, setS] = useState<Item | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((label: string, action?: AccaoAviso) => {
    clearTimeout(timer.current);
    setS({ id: ++seq.current, label, action, ms });
    timer.current = setTimeout(() => setS(null), action ? ms : Math.min(ms, 3500));
  }, [ms]);
  const hide = useCallback(() => { clearTimeout(timer.current); setS(null); }, []);
  const node = s ? <AvisoBarra key={s.id} label={s.label} action={s.action} onDone={hide} /> : null;
  return { show, hide, node };
}

let gseq = 0;
let actual: Item | null = null;
const ouvintes = new Set<(i: Item | null) => void>();

/** Aviso global, mostrado pelo anfitrião da moldura. Um aviso novo substitui o anterior. */
export function aviso(label: string, action?: AccaoAviso, ms = 4000) {
  actual = { id: ++gseq, label, action, ms: action ? Math.max(ms, 5000) : ms };
  ouvintes.forEach((f) => f(actual));
}

/** Anfitrião dos avisos globais: montado uma vez na moldura (CamadaUi). */
export function AvisoHost() {
  const [i, setI] = useState<Item | null>(actual);
  useEffect(() => { ouvintes.add(setI); return () => { ouvintes.delete(setI); }; }, []);
  useEffect(() => {
    if (!i) return;
    const t = setTimeout(() => { if (actual?.id === i.id) actual = null; setI(null); }, i.ms);
    return () => clearTimeout(t);
  }, [i]);
  return i ? <AvisoBarra key={i.id} label={i.label} action={i.action} onDone={() => { actual = null; setI(null); }} bottom={40} /> : null;
}
