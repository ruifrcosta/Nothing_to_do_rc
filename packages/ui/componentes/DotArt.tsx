import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';

/** Capa gerada em pontos a partir de um texto: identidade própria, sem imagens externas. */
export function DotArt({ seed: seedIn, size = 56, dots = 6 }: { seed?: string | number | null; size?: number; dots?: number }) {
  const seed = String(seedIn ?? "");
  const { theme } = useTheme();
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const cells = Array.from({ length: dots * dots }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177) ^ i;
    return (h >>> 0) % 7;
  });
  const accentAt = (h >>> 0) % (dots * dots);
  const d = size / dots;
  return (
    <View style={{ width: size, height: size, borderRadius: theme.rad(14), backgroundColor: theme.invert, flexDirection: 'row', flexWrap: 'wrap', padding: d * 0.15 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {cells.map((v, i) => (
        <View key={i} style={{ width: (size - d * 0.3) / dots, height: (size - d * 0.3) / dots, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: d * 0.5, height: d * 0.5, borderRadius: d, backgroundColor: i === accentAt ? theme.accent : theme.onInvert, opacity: i === accentAt ? 1 : v < 3 ? 0.12 : v < 5 ? 0.45 : 0.9 }} />
        </View>
      ))}
    </View>
  );
}
