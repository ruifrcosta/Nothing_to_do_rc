import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Dot } from './kit';
import { load, save } from '@nothing/core/storage';
import { motionReduced } from './motion';
import { Etiqueta } from './assinatura';
import { Enquadrar, Mira, TresBarras, usaMarca } from './marca';

/**
 * Abertura do FDAIE: a palavra FDAIE na letra Display entra letra a letra, as três barras da marca acendem-se, a
 * legenda em mono aparece entre cantos de enquadramento e o ecrã abre. Nos temas de pontos, as letras são de pontos.
 */
export function Intro() {
  const { theme } = useTheme();
  const [done, setDone] = useState(false);
  const letters = 'FDAIE'.split('');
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
        Animated.delay(320),
        Animated.timing(fade, { toValue: 0, duration: 320, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      ]).start(() => alive && setDone(true));
    });
    return () => { alive = false; };
  }, [vals, dot, fade]);

  if (done) return null;
  const marca = usaMarca(theme);
  const palavra = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      {letters.map((l, i) => (
        <Animated.View key={i} style={{ opacity: vals[i], transform: [{ translateY: vals[i].interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
          <Dot size={48} style={{ letterSpacing: theme.dotIsMatrix ? 6 : -1 }}>{l}</Dot>
        </Animated.View>
      ))}
      {marca
        ? <Animated.View style={{ marginLeft: 12, marginBottom: 12, opacity: dot, transform: [{ scale: dot }] }}><TresBarras altura={26} /></Animated.View>
        : <Animated.View style={{ width: 12, height: 12, borderRadius: 6, marginLeft: 6, marginBottom: 10, backgroundColor: theme.accent, transform: [{ scale: dot }] }} />}
    </View>
  );
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.solid, alignItems: 'center', justifyContent: 'center', opacity: fade }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {marca && <Mira tamanho={16} style={{ position: 'absolute', top: 72, left: 32 }} />}
      {marca && <Mira tamanho={16} style={{ position: 'absolute', bottom: 72, right: 32 }} />}
      <Enquadrar tamanho={18} folga={24} style={{ alignItems: 'center' }}>
        {palavra}
        {marca && (
          <Animated.View style={{ opacity: dot, marginTop: 12 }}>
            <Etiqueta size={11} color={theme.muted}>Think. Engineer. Execute.</Etiqueta>
          </Animated.View>
        )}
      </Enquadrar>
    </Animated.View>
  );
}
