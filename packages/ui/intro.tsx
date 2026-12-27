import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Dot } from './kit';
import { load, save } from '@nothing/core/storage';
import { motionReduced } from './motion';

/** Abertura do NOTHING: as letras acendem-se uma a uma, o ponto vermelho pulsa e o ecrã abre. */
export function Intro() {
  const { theme } = useTheme();
  const [done, setDone] = useState(false);
  const letters = 'NOTHING'.split('');
  const vals = useRef(letters.map(() => new Animated.Value(0))).current;
  const dot = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let alive = true;
    // A abertura aparece no máximo uma vez em cada 12 horas: um ecrã inicial não deve fazer esperar.
    Promise.all([motionReduced(), load<number>('intro:last', 0)]).then(([reduce, last]) => {
      if (!alive) return;
      if (reduce || Date.now() - last < 12 * 3600000) { setDone(true); return; }
      save('intro:last', Date.now());
      Animated.sequence([
        Animated.stagger(70, vals.map((v) => Animated.timing(v, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }))),
        Animated.timing(dot, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
        Animated.delay(260),
        Animated.timing(fade, { toValue: 0, duration: 320, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      ]).start(() => alive && setDone(true));
    });
    return () => { alive = false; };
  }, [vals, dot, fade]);

  if (done) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center', opacity: fade }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        {letters.map((l, i) => (
          <Animated.View key={i} style={{ opacity: vals[i], transform: [{ translateY: vals[i].interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
            <Dot size={44} style={{ letterSpacing: 6 }}>{l}</Dot>
          </Animated.View>
        ))}
        <Animated.View style={{ width: 12, height: 12, borderRadius: 6, marginLeft: 6, marginBottom: 10, backgroundColor: theme.accent, transform: [{ scale: dot }] }} />
      </View>
    </Animated.View>
  );
}
