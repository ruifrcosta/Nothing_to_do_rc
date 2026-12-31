// Peças partilhadas pelas apps de produtividade do NOTHING (Tarefas, Notas, Carteira, Treino, PDF).
import React, { useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { newId } from '@nothing/core/schema';
import { DUR, EASE_OUT, isReduced } from '@nothing/ui/motion';
import { Button, Chip, Chips, Dot, Field, Sheet, T, tap } from '@nothing/ui/componentes';

/** Identificador estável e curto, para chaves de listas e registos guardados. */
/** Identificador novo (UUID v4 em texto). Os ids antigos continuam válidos: as tabelas guardam o id como texto. */
export const uid = () => newId();

// Datas no formato AAAA-MM-DD, sempre na hora local do telefone.
const pad = (n: number) => String(n).padStart(2, '0');
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const MES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const DIA_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoOf(new Date());
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map((x) => parseInt(x, 10));
  return new Date(y || 1970, (m || 1) - 1, d || 1);
}
export const addDays = (iso: string, n: number) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return isoOf(d); };
export function addMonths(iso: string, n: number) {
  const d = parseISO(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return isoOf(d);
}
export const monthKey = (iso: string) => iso.slice(0, 7);
export const monthLabel = (key: string) => { const [y, m] = key.split('-'); return `${MESES[(parseInt(m, 10) || 1) - 1]} de ${y}`; };
export const daysBetween = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);

/** Data curta e legível: hoje, amanhã, ontem, ou "seg, 3 jan". */
export function fmtDay(iso: string) {
  const diff = daysBetween(todayISO(), iso);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'amanhã';
  if (diff === -1) return 'ontem';
  const d = parseISO(iso);
  const y = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${DIA_CURTO[d.getDay()]}, ${d.getDate()} ${MES_CURTO[d.getMonth()]}${y}`;
}
export const fmtDateTime = (ts: number | string) => {
  const d = new Date(ts);
  return `${fmtDay(isoOf(d))}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** Valida "HH:MM" e devolve-o normalizado, ou null. */
export function cleanTime(t: string): string | null {
  const m = /^(\d{1,2})[:h.](\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const mi = parseInt(m[2], 10);
  return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : null;
}

/** Caixa de visto redonda, com alvo de toque largo. Ao marcar, o círculo enche e dá um pequeno salto. */
export function Check({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  const { theme } = useTheme();
  const pop = useRef(new Animated.Value(1)).current;
  const was = useRef(on);
  React.useEffect(() => {
    if (on && !was.current && !isReduced()) {
      pop.setValue(0.86);
      Animated.spring(pop, { toValue: 1, speed: 26, bounciness: 10, useNativeDriver: true }).start();
    }
    was.current = on;
  }, [on, pop]);
  return (
    <Pressable onPress={() => { tap(on ? 'select' : 'success'); onPress(); }} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={({ pressed }) => ({ width: 28, height: 28, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.9 : 1 }] })}>
      <Animated.View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: on ? 0 : 1.5, borderColor: theme.muted, backgroundColor: on ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pop }] }}>
        {on && <View style={{ width: 12, height: 7, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: theme.accentInk, transform: [{ rotate: '-45deg' }], marginTop: -4 }} />}
      </Animated.View>
    </Pressable>
  );
}

/** Barra de progresso fina. Passa do limite: fica na cor de destaque. */
export function Progress({ value, over }: { value: number; over?: boolean }) {
  const { theme } = useTheme();
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, overflow: 'hidden' }}>
      <View style={{ width: `${v * 100}%`, height: 6, borderRadius: 3, backgroundColor: over ? theme.accent : theme.ink }} />
    </View>
  );
}

/** Grupo de linhas: uma lista com separadores finos dentro de um contorno arredondado. */
export function Group({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  return <View style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, paddingHorizontal: 16, overflow: 'hidden' }}>{children}</View>;
}

/**
 * Linha que se arrasta para os lados: para a direita conclui, para a esquerda apaga.
 * Os mesmos gestos existem em botões, para quem não arrasta.
 */
export function SwipeRow({ children, onRight, onLeft, rightLabel = 'Concluir', leftLabel = 'Apagar' }: { children: React.ReactNode; onRight?: () => void; onLeft?: () => void; rightLabel?: string; leftLabel?: string }) {
  const { theme } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const cbs = useRef({ onRight, onLeft });
  cbs.current = { onRight, onLeft };
  const [dir, setDirState] = useState<0 | 1 | -1>(0);
  const dirRef = useRef<0 | 1 | -1>(0);
  const setDir = (d: 0 | 1 | -1) => { if (dirRef.current !== d) { dirRef.current = d; setDirState(d); } };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      const allowed = (g.dx > 0 && cbs.current.onRight) || (g.dx < 0 && cbs.current.onLeft) ? g.dx : g.dx * 0.15;
      x.setValue(allowed);
      setDir(g.dx > 0 ? 1 : g.dx < 0 ? -1 : 0);
    },
    onPanResponderRelease: (_, g) => {
      const reset = () => Animated.timing(x, { toValue: 0, duration: isReduced() ? 0 : DUR.small, easing: EASE_OUT, useNativeDriver: true }).start(() => setDir(0));
      if (g.dx > 96 && cbs.current.onRight) { tap('success'); reset(); cbs.current.onRight(); return; }
      if (g.dx < -96 && cbs.current.onLeft) { tap('warn'); reset(); cbs.current.onLeft(); return; }
      reset();
    },
    onPanResponderTerminate: () => { x.setValue(0); setDir(0); },
  })).current;
  return (
    <View style={{ overflow: 'hidden' }}>
      {dir !== 0 && (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: dir > 0 ? 'flex-start' : 'flex-end', paddingHorizontal: 16, backgroundColor: dir > 0 ? theme.accent : theme.invert }]}>
          <T size={14} weight="700" style={{ color: dir > 0 ? theme.accentInk : theme.onInvert }}>{dir > 0 ? rightLabel : leftLabel}</T>
        </View>
      )}
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }], backgroundColor: theme.card }}>{children}</Animated.View>
    </View>
  );
}

/** Linha de lista com conteúdo livre à esquerda e à direita, separador fino. */
export function Line({ left, title, subtitle, right, onPress, onLongPress, strike, last }: { left?: React.ReactNode; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; onLongPress?: () => void; strike?: boolean; last?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress ? () => { tap(); onPress(); } : undefined} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 60, paddingVertical: 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
      {left}
      <View style={{ flex: 1 }}>
        <T size={16} weight="600" numberOfLines={2} style={strike ? { textDecorationLine: 'line-through', color: theme.muted } : undefined}>{title}</T>
        {!!subtitle && <T size={13} muted numberOfLines={2}>{subtitle}</T>}
      </View>
      {right}
    </Pressable>
  );
}

/** Folha com um calendário de mês para escolher uma data. */
export function DateSheet({ visible, value, onPick, onClose, allowNone, title = 'Escolher data' }: { visible: boolean; value: string | null; onPick: (iso: string | null) => void; onClose: () => void; allowNone?: boolean; title?: string }) {
  const { theme } = useTheme();
  const [cursor, setCursor] = useState(() => (value ?? todayISO()).slice(0, 7) + '-01');
  React.useEffect(() => { if (visible) setCursor((value ?? todayISO()).slice(0, 7) + '-01'); }, [visible, value]);
  const first = parseISO(cursor);
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // semana começa à segunda
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => isoOf(new Date(first.getFullYear(), first.getMonth(), i + 1)))];
  while (cells.length % 7) cells.push(null);
  const today = todayISO();
  const pick = (v: string | null) => { tap('select'); onPick(v); onClose(); };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Dot size={22}>{title}</Dot>
      <Chips>
        <Chip label="Hoje" active={value === today} onPress={() => pick(today)} />
        <Chip label="Amanhã" active={value === addDays(today, 1)} onPress={() => pick(addDays(today, 1))} />
        <Chip label="Daqui a uma semana" onPress={() => pick(addDays(today, 7))} />
        {allowNone && <Chip label="Sem data" active={!value} onPress={() => pick(null)} />}
      </Chips>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
        <Button kind="ghost" label="Anterior" onPress={() => setCursor(addMonths(cursor, -1))} />
        <T weight="700">{monthLabel(cursor.slice(0, 7))}</T>
        <Button kind="ghost" label="Seguinte" onPress={() => setCursor(addMonths(cursor, 1))} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((l, i) => <T key={i} size={12} muted style={{ flex: 1, textAlign: 'center' }}>{l}</T>)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((c, i) => (
          <View key={c ?? `v${i}`} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 }}>
            {c && (
              <Pressable onPress={() => pick(c)} accessibilityRole="button" accessibilityLabel={fmtDay(c)} accessibilityState={{ selected: c === value }}
                style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: c === value ? theme.invert : 'transparent', borderWidth: c === today && c !== value ? 1 : 0, borderColor: theme.accent }}>
                <T size={15} style={{ color: c === value ? theme.onInvert : theme.ink }}>{String(parseISO(c).getDate())}</T>
              </Pressable>
            )}
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/** Botão de campo que mostra a data e abre o calendário. */
export function DateField({ value, onChange, allowNone, placeholder = 'Sem data', label }: { value: string | null; onChange: (v: string | null) => void; allowNone?: boolean; placeholder?: string; label: string }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => { tap('select'); setOpen(true); }} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? fmtDay(value) : placeholder}`}
        style={{ minHeight: 50, borderRadius: 16, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        <T size={16} muted={!value}>{value ? fmtDay(value) : placeholder}</T>
      </Pressable>
      <DateSheet visible={open} value={value} onPick={onChange} onClose={() => setOpen(false)} allowNone={allowNone} title={label} />
    </>
  );
}

/** Campo com etiqueta curta por cima. */
export function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={{ gap: 8 }}><T size={13} muted weight="600">{label}</T>{children}</View>;
}

export { Field };

// Gráficos simples desenhados com Views, nas cores do tema.

/** Barras verticais. A barra marcada fica na cor de destaque. */
export function Bars({ data, height = 120, format = (v: number) => String(Math.round(v)) }: { data: { label: string; value: number; mark?: boolean }[]; height?: number; format?: (v: number) => string }) {
  const { theme } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View accessibilityLabel={data.map((d) => `${d.label}: ${format(d.value)}`).join(', ')}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height, gap: 8 }}>
        {data.map((d, i) => (
          <View key={`${d.label}-${i}`} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height }}>
            {d.value > 0 && <T size={10} muted numberOfLines={1}>{format(d.value)}</T>}
            <View style={{ width: '70%', maxWidth: 28, height: Math.max(d.value > 0 ? 4 : 2, (d.value / max) * (height - 18)), borderRadius: 6, backgroundColor: d.mark ? theme.accent : d.value > 0 ? theme.ink : theme.line }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        {data.map((d, i) => <T key={`${d.label}-l${i}`} size={10} muted numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{d.label}</T>)}
      </View>
    </View>
  );
}

/** Barras horizontais com etiqueta e valor, para partes de um total. */
export function HBars({ data, format }: { data: { label: string; value: number; mark?: boolean }[]; format: (v: number) => string }) {
  const { theme } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={{ gap: 12 }}>
      {data.map((d) => (
        <View key={d.label} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <T size={14} numberOfLines={1} style={{ flex: 1 }}>{d.label}</T>
            <T size={14} weight="600">{format(d.value)}</T>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line }}>
            <View style={{ width: `${(d.value / max) * 100}%`, height: 6, borderRadius: 3, backgroundColor: d.mark ? theme.accent : theme.ink }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Linha de evolução com pontos e segmentos; meta opcional como linha tracejada. */
export function LineChart({ values, labels, height = 140, goal, format = (v: number) => String(Math.round(v * 10) / 10) }: { values: number[]; labels?: string[]; height?: number; goal?: number | null; format?: (v: number) => string }) {
  const { theme } = useTheme();
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  if (!values.length) return null;
  const all = goal != null ? [...values, goal] : values;
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (max - min < 1e-6) { min -= 1; max += 1; }
  const padY = 12;
  const pts = values.map((v, i) => ({
    x: values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 12) + 6,
    y: padY + (1 - (v - min) / (max - min)) * (height - padY * 2),
  }));
  const gy = goal != null ? padY + (1 - (goal - min) / (max - min)) * (height - padY * 2) : null;
  return (
    <View accessibilityLabel={`Evolução: de ${format(values[0])} a ${format(values[values.length - 1])}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={11} muted>{`máx. ${format(max)}`}</T>
        <T size={11} muted>{`mín. ${format(min)}`}</T>
      </View>
      <View onLayout={onLayout} style={{ height, marginTop: 4 }}>
        {w > 0 && gy != null && (
          <View style={{ position: 'absolute', left: 0, right: 0, top: gy, borderTopWidth: 1, borderStyle: 'dashed', borderColor: theme.accent }} />
        )}
        {w > 0 && pts.slice(1).map((p, i) => {
          const a = pts[i];
          const dx = p.x - a.x;
          const dy = p.y - a.y;
          const len = Math.sqrt(dx * dx + dy * dy);
          const ang = Math.atan2(dy, dx);
          return <View key={`s${i}`} style={{ position: 'absolute', left: (a.x + p.x) / 2 - len / 2, top: (a.y + p.y) / 2 - 1, width: len, height: 2, backgroundColor: theme.ink, transform: [{ rotate: `${ang}rad` }] }} />;
        })}
        {w > 0 && pts.map((p, i) => (
          <View key={`p${i}`} style={{ position: 'absolute', left: p.x - 4, top: p.y - 4, width: 8, height: 8, borderRadius: 4, backgroundColor: i === pts.length - 1 ? theme.accent : theme.ink }} />
        ))}
      </View>
      {!!labels?.length && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          <T size={11} muted>{labels[0]}</T>
          {labels.length > 1 && <T size={11} muted>{labels[labels.length - 1]}</T>}
        </View>
      )}
    </View>
  );
}

/** Número grande com etiqueta, para o herói das apps. */
export function Stat({ value, label, invert, accent }: { value: string; label: string; invert?: boolean; accent?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 2, flexShrink: 1 }}>
      <Dot size={28} numberOfLines={1} adjustsFontSizeToFit color={accent ? theme.accent : invert ? theme.onInvert : theme.ink}>{value}</Dot>
      <T size={12} style={{ color: invert ? theme.onInvert : theme.muted, opacity: invert ? 0.7 : 1 }}>{label}</T>
    </View>
  );
}
