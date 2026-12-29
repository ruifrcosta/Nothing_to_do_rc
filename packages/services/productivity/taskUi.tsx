// Peças de interface das Notas, Tarefas e PDF: símbolos de traço fino, aviso flutuante com
// Desfazer, escolha de hora e separadores. Tudo com as cores do tema e um só destaque.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { DUR, EASE_OUT, isReduced } from '@nothing/ui/motion';
import { Chip, Chips, Dot, Sheet, T, tap } from '@nothing/ui/kit';

export type GlyphName =
  | 'plus' | 'minus' | 'search' | 'share' | 'grid' | 'list' | 'more' | 'pin' | 'close' | 'up' | 'down'
  | 'pages' | 'send' | 'bold' | 'bullets' | 'checkbox' | 'heading' | 'done' | 'folder' | 'flag' | 'clock' | 'calendar' | 'repeat' | 'bell';

/** Símbolos de traço fino desenhados com Views (sem imagens), 1,5 de espessura. */
export function Glyph({ name, color, size = 20, accent }: { name: GlyphName; color?: string; size?: number; accent?: string }) {
  const { theme } = useTheme();
  const c = color ?? theme.ink;
  const a = accent ?? theme.accent;
  const w = 1.6;
  const k = size / 20;
  const line = (st: ViewStyle) => <View style={[{ position: 'absolute', backgroundColor: c, borderRadius: w }, st]} />;
  const box = (st: ViewStyle) => <View style={[{ position: 'absolute', borderColor: c, borderWidth: w }, st]} />;
  let body: React.ReactNode = null;
  switch (name) {
    case 'plus': body = <>{line({ left: 3 * k, right: 3 * k, top: 10 * k - w / 2, height: w })}{line({ top: 3 * k, bottom: 3 * k, left: 10 * k - w / 2, width: w })}</>; break;
    case 'minus': body = line({ left: 3 * k, right: 3 * k, top: 10 * k - w / 2, height: w }); break;
    case 'close': body = <>{line({ left: 3 * k, right: 3 * k, top: 10 * k - w / 2, height: w, transform: [{ rotate: '45deg' }] })}{line({ left: 3 * k, right: 3 * k, top: 10 * k - w / 2, height: w, transform: [{ rotate: '-45deg' }] })}</>; break;
    case 'search': body = <>{box({ left: 3 * k, top: 3 * k, width: 11 * k, height: 11 * k, borderRadius: 6 * k })}{line({ left: 12.5 * k, top: 14.5 * k, width: 5 * k, height: w, transform: [{ rotate: '45deg' }] })}</>; break;
    case 'share': body = <>{box({ left: 4 * k, top: 8 * k, width: 12 * k, height: 9 * k, borderRadius: 2 * k, borderTopWidth: 0 })}{line({ top: 2.5 * k, height: 10 * k, left: 10 * k - w / 2, width: w })}{line({ left: 7 * k, top: 4 * k, width: 4.5 * k, height: w, transform: [{ rotate: '-45deg' }] })}{line({ left: 8.6 * k, top: 4 * k, width: 4.5 * k, height: w, transform: [{ rotate: '45deg' }] })}</>; break;
    case 'grid': body = <>{[[3, 3], [11, 3], [3, 11], [11, 11]].map(([x, y]) => <React.Fragment key={`${x}${y}`}>{box({ left: x * k, top: y * k, width: 6 * k, height: 6 * k, borderRadius: 1.5 * k })}</React.Fragment>)}</>; break;
    case 'list': body = <>{[5, 10, 15].map((y) => <React.Fragment key={y}>{line({ left: 3 * k, right: 3 * k, top: y * k - w / 2, height: w })}</React.Fragment>)}</>; break;
    case 'more': body = <>{[4, 10, 16].map((x) => <View key={x} style={{ position: 'absolute', left: x * k - 1.5 * k, top: 8.5 * k, width: 3 * k, height: 3 * k, borderRadius: 1.5 * k, backgroundColor: c }} />)}</>; break;
    case 'pin': body = <>{box({ left: 6 * k, top: 2.5 * k, width: 8 * k, height: 9 * k, borderRadius: 4 * k })}{line({ top: 11.5 * k, height: 6 * k, left: 10 * k - w / 2, width: w })}</>; break;
    case 'up': body = <>{line({ left: 4.5 * k, top: 9 * k, width: 7 * k, height: w, transform: [{ rotate: '-45deg' }] })}{line({ left: 8.5 * k, top: 9 * k, width: 7 * k, height: w, transform: [{ rotate: '45deg' }] })}</>; break;
    case 'down': body = <>{line({ left: 4.5 * k, top: 10 * k, width: 7 * k, height: w, transform: [{ rotate: '45deg' }] })}{line({ left: 8.5 * k, top: 10 * k, width: 7 * k, height: w, transform: [{ rotate: '-45deg' }] })}</>; break;
    case 'pages': body = <>{box({ left: 6 * k, top: 2.5 * k, width: 10 * k, height: 13 * k, borderRadius: 2 * k })}{box({ left: 3.5 * k, top: 5 * k, width: 10 * k, height: 13 * k, borderRadius: 2 * k, borderColor: c, backgroundColor: theme.card })}</>; break;
    case 'send': body = <>{line({ top: 4 * k, height: 12 * k, left: 10 * k - w / 2, width: w })}{line({ left: 5 * k, top: 7 * k, width: 6.5 * k, height: w, transform: [{ rotate: '-45deg' }] })}{line({ left: 8.5 * k, top: 7 * k, width: 6.5 * k, height: w, transform: [{ rotate: '45deg' }] })}</>; break;
    case 'bold': body = <T size={16 * k} weight="800" style={{ color: c, position: 'absolute', left: 0, right: 0, textAlign: 'center', top: -1 * k }}>B</T>; break;
    case 'heading': body = <T size={15 * k} weight="700" style={{ color: c, position: 'absolute', left: 0, right: 0, textAlign: 'center', top: 0 }}>T</T>; break;
    case 'bullets': body = <>{[5, 10, 15].map((y) => <React.Fragment key={y}><View style={{ position: 'absolute', left: 3 * k, top: y * k - 1.5 * k, width: 3 * k, height: 3 * k, borderRadius: 1.5 * k, backgroundColor: y === 5 ? a : c }} />{line({ left: 8 * k, right: 3 * k, top: y * k - w / 2, height: w })}</React.Fragment>)}</>; break;
    case 'checkbox': body = <>{box({ left: 3 * k, top: 3 * k, width: 14 * k, height: 14 * k, borderRadius: 4 * k })}{line({ left: 6 * k, top: 10.5 * k, width: 3.5 * k, height: w, transform: [{ rotate: '45deg' }] })}{line({ left: 8 * k, top: 9.5 * k, width: 6.5 * k, height: w, transform: [{ rotate: '-50deg' }] })}</>; break;
    case 'done': body = <>{line({ left: 3.5 * k, top: 11 * k, width: 5.5 * k, height: w, transform: [{ rotate: '45deg' }] })}{line({ left: 6.5 * k, top: 9.5 * k, width: 11 * k, height: w, transform: [{ rotate: '-50deg' }] })}</>; break;
    case 'folder': body = <>{box({ left: 2.5 * k, top: 5.5 * k, width: 15 * k, height: 11 * k, borderRadius: 2 * k })}{line({ left: 3.5 * k, top: 4 * k, width: 5 * k, height: w })}</>; break;
    case 'flag': body = <>{line({ top: 3 * k, bottom: 2.5 * k, left: 4.5 * k, width: w })}{box({ left: 4.5 * k, top: 3.5 * k, width: 11 * k, height: 7.5 * k, borderRadius: 1.5 * k, borderLeftWidth: 0 })}</>; break;
    case 'clock': body = <>{box({ left: 2.5 * k, top: 2.5 * k, width: 15 * k, height: 15 * k, borderRadius: 7.5 * k })}{line({ top: 6 * k, height: 4.5 * k, left: 10 * k - w / 2, width: w })}{line({ top: 10 * k - w / 2, left: 10 * k - w / 2, width: 3.5 * k, height: w })}</>; break;
    case 'calendar': body = <>{box({ left: 2.5 * k, top: 4 * k, width: 15 * k, height: 13 * k, borderRadius: 2.5 * k })}{line({ left: 2.5 * k, right: 2.5 * k, top: 8 * k, height: w })}{line({ top: 2.5 * k, height: 3.5 * k, left: 6.5 * k, width: w })}{line({ top: 2.5 * k, height: 3.5 * k, left: 12 * k, width: w })}</>; break;
    case 'repeat': body = <>{box({ left: 3 * k, top: 5 * k, width: 14 * k, height: 10 * k, borderRadius: 5 * k })}<View style={{ position: 'absolute', left: 13 * k, top: 3 * k, width: 5 * k, height: 5 * k, backgroundColor: theme.bg }} /></>; break;
    case 'bell': body = <>{box({ left: 5 * k, top: 3 * k, width: 10 * k, height: 11 * k, borderTopLeftRadius: 5 * k, borderTopRightRadius: 5 * k, borderBottomWidth: 0 })}{line({ left: 3 * k, right: 3 * k, top: 14 * k, height: w })}{line({ left: 8.5 * k, top: 16.5 * k, width: 3 * k, height: w })}</>; break;
  }
  return <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{body}</View>;
}

/** Botão só com símbolo, sem caixa à volta (alvo de toque de 44). */
export function GlyphButton({ name, label, onPress, active, color, size = 22, disabled }: { name: GlyphName; label: string; onPress: () => void; active?: boolean; color?: string; size?: number; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active, disabled: !!disabled }} hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1, backgroundColor: active ? theme.card : 'transparent', borderWidth: active ? StyleSheet.hairlineWidth : 0, borderColor: theme.line, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <Glyph name={name} size={size} color={color ?? (active ? theme.accent : theme.ink)} />
    </Pressable>
  );
}

/** Botão redondo na cor de destaque, em baixo à direita (a acção principal do ecrã). */
export function Fab({ label, onPress, bottom = 24 }: { label: string; onPress: () => void; bottom?: number }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Pressable onPress={() => { tap('light'); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: bottom + insets.bottom, width: 60, height: 60, borderRadius: 30, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <Glyph name="plus" size={26} color={theme.accentInk} />
    </Pressable>
  );
}

/** Separadores em texto com um ponto de destaque debaixo do activo. */
export function Tabs<K extends string>({ tabs, value, onChange, style }: { tabs: [K, string, number?][]; value: K; onChange: (k: K) => void; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', gap: 22, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }, style]} accessibilityRole="tablist">
      {tabs.map(([k, label, count]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => { if (!on) { tap('select'); onChange(k); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={count ? `${label}, ${count}` : label}
            style={{ minHeight: 44, justifyContent: 'center', paddingTop: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <T size={16} weight={on ? '700' : '500'} muted={!on}>{label}</T>
              {!!count && <T size={13} muted>{String(count)}</T>}
            </View>
            <View style={{ height: 2, marginTop: 8, borderRadius: 1, backgroundColor: on ? theme.accent : 'transparent' }} />
          </Pressable>
        );
      })}
    </View>
  );
}

type Snack = { id: number; label: string; action?: { label: string; run: () => void } };

/**
 * Aviso flutuante no fundo do ecrã, com acção (por exemplo, Desfazer), durante alguns segundos.
 * Fica por cima da lista, por isso vê-se mesmo com a página deslocada.
 */
export function useSnack(ms = 5000) {
  const [s, setS] = useState<Snack | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((label: string, action?: Snack['action']) => {
    clearTimeout(timer.current);
    setS({ id: ++seq.current, label, action });
    timer.current = setTimeout(() => setS(null), ms);
  }, [ms]);
  const hide = useCallback(() => { clearTimeout(timer.current); setS(null); }, []);
  const node = s ? <SnackBar key={s.id} snack={s} onDone={hide} /> : null;
  return { show, hide, node };
}

function SnackBar({ snack, onDone, bottom = 96 }: { snack: Snack; onDone: () => void; bottom?: number }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const v = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: isReduced() ? 0 : DUR.enter, easing: EASE_OUT, useNativeDriver: true }).start(); }, [v]);
  return (
    <Animated.View accessibilityLiveRegion="polite" pointerEvents="box-none"
      style={{ position: 'absolute', left: 16, right: 16, bottom: bottom + insets.bottom, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 18, paddingRight: 6, minHeight: 52, borderRadius: 20, backgroundColor: theme.invert }}>
        <T size={14} style={{ flex: 1, color: theme.onInvert }} numberOfLines={2}>{snack.label}</T>
        {snack.action && (
          <Pressable onPress={() => { tap('select'); snack.action?.run(); onDone(); }} accessibilityRole="button" accessibilityLabel={snack.action.label} hitSlop={8}
            style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
            <T size={15} weight="700" style={{ color: theme.accent }}>{snack.action.label}</T>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Folha para escolher a hora sem teclado: horas em grelha e minutos de 5 em 5. */
export function TimeSheet({ visible, value, onPick, onClose, title = 'Escolher hora' }: { visible: boolean; value: string | null; onPick: (v: string | null) => void; onClose: () => void; title?: string }) {
  const { theme } = useTheme();
  const [h, setH] = useState(9);
  const [m, setM] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const mm = /^(\d{2}):(\d{2})$/.exec(value ?? '');
    setH(mm ? parseInt(mm[1], 10) : 9);
    setM(mm ? parseInt(mm[2], 10) : 0);
  }, [visible, value]);
  const pick = (v: string | null) => { tap('select'); onPick(v); onClose(); };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Dot size={22}>{title}</Dot>
        <Dot size={30} color={theme.accent}>{`${pad(h)}:${pad(m)}`}</Dot>
      </View>
      <Chips>
        <Chip label="Manhã, 09:00" onPress={() => pick('09:00')} />
        <Chip label="Tarde, 15:00" onPress={() => pick('15:00')} />
        <Chip label="Noite, 20:00" onPress={() => pick('20:00')} />
        {!!value && <Chip label="Sem hora" onPress={() => pick(null)} />}
      </Chips>
      <T size={13} muted weight="600">Hora</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 24 }, (_, i) => i).map((i) => (
          <View key={i} style={{ width: `${100 / 6}%`, alignItems: 'center', paddingVertical: 3 }}>
            <Pressable onPress={() => { tap('select'); setH(i); }} accessibilityRole="button" accessibilityLabel={`${i} horas`} accessibilityState={{ selected: i === h }}
              style={{ width: 46, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: i === h ? theme.invert : 'transparent' }}>
              <T size={15} style={{ color: i === h ? theme.onInvert : theme.ink, fontVariant: ['tabular-nums'] }}>{pad(i)}</T>
            </Pressable>
          </View>
        ))}
      </View>
      <T size={13} muted weight="600">Minutos</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 12 }, (_, i) => i * 5).map((i) => (
          <View key={i} style={{ width: `${100 / 6}%`, alignItems: 'center', paddingVertical: 3 }}>
            <Pressable onPress={() => { tap('select'); setM(i); }} accessibilityRole="button" accessibilityLabel={`${i} minutos`} accessibilityState={{ selected: i === m }}
              style={{ width: 46, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: i === m ? theme.invert : 'transparent' }}>
              <T size={15} style={{ color: i === m ? theme.onInvert : theme.ink, fontVariant: ['tabular-nums'] }}>{pad(i)}</T>
            </Pressable>
          </View>
        ))}
      </View>
      <Pressable onPress={() => pick(`${pad(h)}:${pad(m)}`)} accessibilityRole="button" accessibilityLabel={`Usar ${pad(h)}:${pad(m)}`}
        style={({ pressed }) => ({ minHeight: 50, borderRadius: 999, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', marginTop: 6, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <T size={15} weight="700" style={{ color: theme.accentInk }}>{`Usar ${pad(h)}:${pad(m)}`}</T>
      </Pressable>
    </Sheet>
  );
}

/** Linha fina de progresso, com a parte feita na cor de destaque. */
export function Meter({ value, height = 3 }: { value: number; height?: number }) {
  const { theme } = useTheme();
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: theme.line, overflow: 'hidden' }} accessibilityLabel={`${Math.round(v * 100)} por cento`}>
      <View style={{ width: `${v * 100}%`, height, borderRadius: height, backgroundColor: theme.accent }} />
    </View>
  );
}
