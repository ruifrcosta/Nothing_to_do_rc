import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { isReduced } from '@nothing/ui/motion';
import { litDots, type GlyphState } from '../agentico/contexto';

/*
 * Anel de pontos do FDAIE, inspirado nas luzes de estado: um anel fino de 12 pontos que diz, sem texto, o que se
 * passa. Em repouso, um só ponto de destaque no topo; o agente a trabalhar faz rodar três pontos; a carga e o
 * jejum acendem os pontos até ao progresso; a música respira devagar. Sem movimento quando a pessoa reduziu as
 * animações. Tudo no fio nativo (transformações e opacidade).
 */

const N = 12;

export const GlyphRing = memo(function GlyphRing({ state, size = 28 }: { state: GlyphState; size?: number }) {
  const { theme } = useTheme();
  const spin = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const moving = !isReduced();

  useEffect(() => {
    spin.setValue(0);
    breathe.setValue(0);
    if (!moving) return;
    let loop: Animated.CompositeAnimation | null = null;
    if (state.kind === 'agente') {
      loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1300, easing: Easing.linear, useNativeDriver: true }));
    } else if (state.kind === 'musica' || state.kind === 'carga' || state.kind === 'jejum') {
      const d = state.kind === 'musica' ? 900 : 1600;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: d, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: d, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]));
    }
    loop?.start();
    return () => loop?.stop();
  }, [state.kind, moving, spin, breathe]);

  const dot = Math.max(2.5, size / 9);
  const r = size / 2 - dot / 2;
  const lit = litDots(state.progress, N);
  const colour = (i: number) => {
    if (state.kind === 'agente') return i < 3 ? theme.accent : theme.line;
    if (state.kind === 'carga') return i < lit ? theme.ink : theme.line;
    if (state.kind === 'jejum') return i < lit ? theme.accent : theme.line;
    if (state.kind === 'musica') return i % 3 === 0 ? theme.accent : theme.ink;
    return i === 0 ? theme.accent : theme.line;
  };
  const opacityOf = (i: number) => (state.kind === 'agente' ? (i === 0 ? 1 : i === 1 ? 0.6 : i === 2 ? 0.3 : 1) : 1);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const scale = breathe.interpolate({ inputRange: [0, 1], outputRange: [state.kind === 'musica' ? 0.86 : 0.94, 1] });
  // O ponto seguinte da carga ou do jejum pisca devagar, como uma luz de estado.
  const nextOpacity = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] });

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={state.label} style={{ width: size, height: size }}>
      <Animated.View style={{ width: size, height: size, transform: [{ rotate: state.kind === 'agente' ? rotate : '0deg' }, { scale: state.kind === 'musica' ? scale : 1 }] }}>
        {Array.from({ length: N }).map((_, i) => {
          // O ponto 0 fica no topo; os seguintes andam no sentido dos ponteiros, e no agente a cauda fica para trás.
          const k = state.kind === 'agente' ? -i : i;
          const a = (k / N) * Math.PI * 2;
          const pulse = (state.kind === 'carga' || state.kind === 'jejum') && i === lit && lit < N;
          return (
            <Animated.View key={i} style={{
              position: 'absolute', width: dot, height: dot, borderRadius: dot / 2,
              left: size / 2 + r * Math.sin(a) - dot / 2, top: size / 2 - r * Math.cos(a) - dot / 2,
              backgroundColor: pulse ? (state.kind === 'jejum' ? theme.accent : theme.ink) : colour(i),
              opacity: pulse ? nextOpacity : opacityOf(i),
            }} />
          );
        })}
      </Animated.View>
    </View>
  );
});
