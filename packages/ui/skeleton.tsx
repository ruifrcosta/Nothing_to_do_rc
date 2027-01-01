import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { getModule } from '@nothing/core/registry';
import { AppMark, Dot, T } from './kit';
import { isReduced } from './motion';

import { tUi } from './i18n';
/**
 * Esqueleto do primeiro ecrã de uma app: aparece no instante em que se toca no ícone, com o mesmo cabeçalho
 * do kit (ícone e título em pontos) e linhas finas no lugar do conteúdo, enquanto o ecrã verdadeiro monta.
 */
export function AppSkeleton({ moduleId }: { moduleId: string | null }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const m = moduleId ? getModule(moduleId) : undefined;
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (isReduced()) return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 520, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.55, duration: 520, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [pulse]);
  const bar = (w: number | `${number}%`, h = 12) => <View style={{ width: w, height: h, borderRadius: h / 2, backgroundColor: theme.line }} />;
  return (
    <View style={{ flex: 1, backgroundColor: theme.solid, paddingTop: insets.top }} accessibilityLabel={m ? tUi('skeleton.abrir', { mTitle: m.title }) : tUi('skeleton.abrir_2')} accessible>
      <View style={{ height: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.line }} />
      </View>
      <View style={{ paddingHorizontal: 20, gap: 6, paddingTop: 4 }}>
        {m ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <AppMark id={m.id} size={30} />
              <Dot size={38} numberOfLines={1} style={{ flex: 1 }}>{m.title}</Dot>
            </View>
            {!!m.tagline && <T muted size={14}>{m.tagline}</T>}
          </>
        ) : bar(160, 28)}
      </View>
      <Animated.View style={{ opacity: pulse, paddingHorizontal: 20, paddingTop: 24, gap: 24 }}>
        <View style={{ height: 160, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card }} />
        <View style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.line }} />
              <View style={{ flex: 1, gap: 8 }}>
                {bar(i % 2 ? '55%' : '70%')}
                {bar(i % 2 ? '35%' : '45%', 10)}
              </View>
            </View>
          ))}
        </View>
      </Animated.View>
    </View>
  );
}
