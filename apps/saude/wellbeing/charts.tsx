import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Dot, T, tap } from '@nothing/ui/kit';

/**
 * Gráficos da app Bem-estar, desenhados com Views: anel de pontos, barras, mapa de dias e linha de pontos.
 * Pontos como motivo, um só destaque (theme.accent) e linhas finas.
 */

/** Anel de pontos: os pontos acendem no destaque até à fracção pedida. */
export function DotRing({ value, size = 180, dots = 40, children, label }: { value: number; size?: number; dots?: number; children?: React.ReactNode; label?: string }) {
  const { theme } = useTheme();
  const v = Math.max(0, Math.min(1, isFinite(value) ? value : 0));
  const lit = Math.round(v * dots);
  const dot = Math.max(4, Math.round(size / 26));
  const r = size / 2 - dot;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={label ?? `${Math.round(v * 100)} por cento`}>
      {Array.from({ length: dots }, (_, i) => {
        const a = (i / dots) * Math.PI * 2 - Math.PI / 2;
        const on = i < lit;
        return (
          <View key={i} style={{
            position: 'absolute', width: dot, height: dot, borderRadius: dot / 2,
            left: size / 2 + r * Math.cos(a) - dot / 2, top: size / 2 + r * Math.sin(a) - dot / 2,
            backgroundColor: on ? theme.accent : theme.line,
          }} />
        );
      })}
      <View style={{ alignItems: 'center', paddingHorizontal: dot * 3 }}>{children}</View>
    </View>
  );
}

/** Barras verticais com etiqueta por baixo; a barra marcada (hoje) fica no destaque. */
export function Bars({ data, height = 120, goal, format }: { data: { label: string; value: number; highlight?: boolean }[]; height?: number; goal?: number; format?: (v: number) => string }) {
  const { theme } = useTheme();
  const max = Math.max(1, goal ?? 0, ...data.map((d) => d.value));
  const goalY = goal ? height - (goal / max) * height : null;
  return (
    <View accessible accessibilityLabel={data.map((d) => `${d.label}: ${format ? format(d.value) : Math.round(d.value)}`).join(', ')}>
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
        {goalY !== null && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: goalY, height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: theme.muted, opacity: 0.6 }} />}
        {data.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height }}>
            <View style={{ width: '62%', maxWidth: 26, height: Math.max(d.value > 0 ? 6 : 2, (d.value / max) * height), borderRadius: 8,
              backgroundColor: d.highlight ? theme.accent : d.value > 0 ? theme.ink : theme.line, opacity: d.highlight || d.value === 0 ? 1 : 0.78 }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
        {data.map((d, i) => <T key={i} size={11} muted={!d.highlight} weight={d.highlight ? '700' : undefined} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{d.label}</T>)}
      </View>
    </View>
  );
}

/** Barras de progresso horizontais em lista (estatísticas por semana ou mês). */
export function ProgressRows({ rows }: { rows: { label: string; done: number; expected: number }[] }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r, i) => {
        const f = r.expected > 0 ? Math.min(1, r.done / r.expected) : 0;
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} accessible accessibilityLabel={`${r.label}: ${r.done} de ${r.expected}`}>
            <T size={13} muted style={{ width: 56 }} numberOfLines={1}>{r.label}</T>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.line, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(f * 100)}%`, height: 8, borderRadius: 4, backgroundColor: i === rows.length - 1 ? theme.accent : theme.ink }} />
            </View>
            <T size={13} style={{ width: 44, textAlign: 'right' }}>{`${r.done}/${r.expected}`}</T>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Mapa de dias: colunas por semana (segunda a domingo), um ponto por dia com opacidade pela fracção feita.
 * Dias fora do plano ficam com contorno; o toque permite corrigir um dia passado.
 */
export function Heatmap({ weeks, cell = 14, onPressDay }: {
  weeks: { key: string; f: number; scheduled: boolean; future: boolean; today: boolean; label: string }[][];
  cell?: number; onPressDay?: (key: string) => void;
}) {
  const { theme } = useTheme();
  const gap = Math.max(3, Math.round(cell / 4));
  return (
    <View style={{ flexDirection: 'row', gap }}>
      {weeks.map((w, wi) => (
        <View key={wi} style={{ gap }}>
          {w.map((d) => {
            const box = (
              <View style={{
                width: cell, height: cell, borderRadius: cell / 2,
                backgroundColor: d.future ? 'transparent' : d.f > 0 ? theme.accent : d.scheduled ? theme.line : 'transparent',
                opacity: d.future ? 0 : d.f > 0 ? 0.3 + d.f * 0.7 : 1,
                borderWidth: d.today ? 1.5 : !d.scheduled && d.f === 0 ? StyleSheet.hairlineWidth : 0,
                borderColor: d.today ? theme.ink : theme.line,
              }} />
            );
            if (!onPressDay || d.future) return <View key={d.key}>{box}</View>;
            return (
              <Pressable key={d.key} onPress={() => { tap('select'); onPressDay(d.key); }} hitSlop={2} accessibilityRole="button" accessibilityLabel={d.label}>
                {box}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Linha de pontos de 0 a 100 (força do hábito ao longo do tempo). */
export function DotLine({ values, height = 90 }: { values: number[]; height?: number }) {
  const { theme } = useTheme();
  if (!values.length) return null;
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'stretch', gap: 2 }} accessible accessibilityLabel={`Força de ${values[0]} a ${values[values.length - 1]} por cento`}>
      {values.map((v, i) => (
        <View key={i} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <View style={{ height: 5, borderRadius: 3, marginBottom: Math.max(0, (Math.min(100, v) / 100) * (height - 5)), backgroundColor: i === values.length - 1 ? theme.accent : theme.ink, opacity: i === values.length - 1 ? 1 : 0.35 + (i / values.length) * 0.5 }} />
        </View>
      ))}
    </View>
  );
}

/** Cinco pontos para humor ou qualidade (1 a 5). */
export function LevelDots({ level, size = 8 }: { level: number; size?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: size / 2 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 2, 3, 4, 5].map((i) => <View key={i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: i <= level ? (level >= 4 ? theme.accent : theme.ink) : theme.line }} />)}
    </View>
  );
}

/** Escolha de 1 a 5 com nomes (humor, qualidade do sono). */
export function LevelPicker({ value, onChange, names }: { value: number; onChange: (v: number) => void; names: string[] }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {names.map((n, i) => {
        const v = i + 1;
        const on = value === v;
        return (
          <Pressable key={n} onPress={() => { tap('select'); onChange(v); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={n}
            style={({ pressed }) => ({ flex: 1, minHeight: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 2,
              backgroundColor: on ? theme.invert : 'transparent', borderWidth: on ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <View style={{ flexDirection: 'row', gap: 2 }}>
              {[1, 2, 3, 4, 5].map((j) => <View key={j} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: j <= v ? (on ? theme.onInvert : theme.ink) : on ? 'rgba(127,127,127,0.5)' : theme.line }} />)}
            </View>
            <T size={11} numberOfLines={2} style={{ textAlign: 'center', color: on ? theme.onInvert : theme.ink }}>{n}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Valor com botões de menos e mais (horas, metas, quantidades). */
export function Stepper({ value, onChange, step = 1, min = 0, max = 100000, format, label }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string; label: string }) {
  const { theme } = useTheme();
  const btn = (sign: 1 | -1) => {
    const next = Math.max(min, Math.min(max, value + sign * step));
    const disabled = next === value;
    return (
      <Pressable onPress={() => { if (disabled) return; tap('select'); onChange(next); }} disabled={disabled} accessibilityRole="button"
        accessibilityLabel={`${sign > 0 ? 'Aumentar' : 'Diminuir'} ${label.toLowerCase()}`} hitSlop={6}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.line, opacity: disabled ? 0.35 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
        <View style={{ width: 14, height: 2, borderRadius: 1, backgroundColor: theme.ink }} />
        {sign > 0 && <View style={{ position: 'absolute', width: 2, height: 14, borderRadius: 1, backgroundColor: theme.ink }} />}
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} accessibilityLabel={label}>
      {btn(-1)}
      <Dot size={26} style={{ minWidth: 88, textAlign: 'center' }} accessibilityLiveRegion="polite">{format ? format(value) : String(value)}</Dot>
      {btn(1)}
    </View>
  );
}

/** Botão redondo de marcar (hábitos): vazio, parcial (arco de pontos) ou feito. */
export function CheckDot({ f, onPress, onLongPress, label, text }: { f: number; onPress: () => void; onLongPress?: () => void; label: string; text?: string }) {
  const { theme } = useTheme();
  const done = f >= 1;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ checked: done }} hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
        backgroundColor: done ? theme.accent : 'transparent', borderWidth: done ? 0 : 1.5, borderColor: f > 0 ? theme.accent : theme.line, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      {done ? (
        <View style={{ width: 14, height: 8, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: '#FFFFFF', transform: [{ rotate: '-45deg' }], marginTop: -3 }} />
      ) : text ? <T size={11} weight="700">{text}</T> : null}
    </Pressable>
  );
}
