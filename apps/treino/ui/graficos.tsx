// Mapa do corpo e gráficos em pontos (sem bibliotecas de gráficos).
import React, { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { withAlpha } from '@nothing/core/temas/cor';
import { T } from '@nothing/ui/componentes';
import { BODY_COLS, LEVEL_LABEL, bodyCells } from '../logica/volume';
import { Label } from './estilo';
import { tTreino } from '../i18n';

/** Frente e costas lado a lado; cada ponto toma a cor do nível do músculo (0 a 4). */
export function BodyMap({ levels, size = 6 }: { levels: Record<string, number>; size?: number }) {
  const { theme } = useTheme();
  const colorOf = (lvl: number) => (lvl <= 0 ? withAlpha(theme.ink, 0.22) : lvl === 1 ? withAlpha(theme.accent, 0.35) : lvl === 2 ? withAlpha(theme.accent, 0.6) : lvl === 3 ? theme.accent : theme.ink);
  const side = (s: 'frente' | 'costas') => (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <View style={{ gap: size * 0.45 }}>
        {bodyCells(s).map((row, y) => (
          <View key={y} style={{ flexDirection: 'row', gap: size * 0.45 }}>
            {row.map((c, x) => (
              <View key={x} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: !c.on ? 'transparent' : c.muscle ? colorOf(levels[c.muscle] ?? 0) : withAlpha(theme.ink, 0.1) }} />
            ))}
          </View>
        ))}
      </View>
      <Label>{s === 'frente' ? tTreino('ui_graficos.frente') : tTreino('ui_graficos.costas')}</Label>
    </View>
  );
  const width = BODY_COLS * size * 1.45;
  return (
    <View accessibilityLabel={tTreino('ui_graficos.mapa_corpo_volume_treino')} style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: Math.max(24, width * 0.25) }}>
        {side('frente')}
        {side('costas')}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 12 }}>
        {[0, 1, 2, 3, 4].map((l) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colorOf(l) }} />
            <T size={11} muted>{LEVEL_LABEL[l]}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Colunas de pontos: cada coluna é um valor, com tantos pontos quanto a altura relativa. O último em destaque. */
export function DotColumns({ values, labels, rows = 8, format }: { values: number[]; labels?: string[]; rows?: number; format?: (v: number) => string }) {
  const { theme } = useTheme();
  const [w, setW] = useState(0);
  const max = Math.max(1, ...values);
  const n = Math.max(1, values.length);
  const colW = w / n;
  const d = Math.max(4, Math.min(10, colW * 0.5));
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  return (
    <View onLayout={onLayout} accessibilityLabel={format ? tTreino('ui_graficos.valores', { v: values.map(format).join(', ') }) : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: rows * (d + 3) }}>
        {w > 0 && values.map((v, i) => {
          const lit = v > 0 ? Math.max(1, Math.round((v / max) * rows)) : 0;
          return (
            <View key={i} style={{ width: colW, alignItems: 'center', gap: 4 }}>
              {Array.from({ length: rows }, (_, r) => {
                const on = rows - r <= lit;
                return <View key={r} style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: on ? (i === values.length - 1 ? theme.accent : theme.ink) : withAlpha(theme.ink, 0.08) }} />;
              })}
            </View>
          );
        })}
      </View>
      {!!labels?.length && (
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          {labels.map((l, i) => <T key={i} size={10} muted style={{ width: colW || undefined, flex: colW ? undefined : 1, textAlign: 'center' }} numberOfLines={1}>{l}</T>)}
        </View>
      )}
    </View>
  );
}
