import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Dot, T } from '@nothing/ui/componentes';
import { isReduced } from '@nothing/ui/motion';
import { usePress } from './base';

/*
 * Peças visuais dos widgets: anel de pontos (como as luzes de estado), números em matriz de pontos, barras
 * finas, ícones de traço fino, etiquetas e o convite dos estados vazios. Só cores do tema.
 */

export const caps = { textTransform: 'uppercase' as const, letterSpacing: 1.2 };

/** Etiqueta pequena em maiúsculas, com um ponto de destaque opcional. */
export function Label({ children, accent, style }: { children: string; accent?: boolean; style?: StyleProp<any> }) {
  const { theme } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]}>
      {accent && <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: theme.accent }} />}
      <T size={11} muted numberOfLines={1} style={caps}>{children}</T>
    </View>
  );
}

/**
 * Anel de pontos acesos até ao progresso (0 a 1). O ponto seguinte pisca devagar quando live, como uma luz de
 * estado; parado com menos movimento.
 */
export const Ring = memo(function Ring({ size, progress, dots = 24, color, track, live, children, label }: {
  size: number; progress: number | null; dots?: number; color?: string; track?: string; live?: boolean; children?: React.ReactNode; label?: string;
}) {
  const { theme } = useTheme();
  const blink = useRef(new Animated.Value(1)).current;
  const moving = !!live && !isReduced();
  useEffect(() => {
    if (!moving) { blink.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(blink, { toValue: 0.2, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(blink, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [moving, blink]);
  const p = progress === null ? 0 : Math.max(0, Math.min(1, progress));
  const lit = Math.round(p * dots);
  const d = Math.max(2.5, size * 0.055);
  const r = size / 2 - d;
  const on = color ?? theme.ink;
  return (
    <View accessible={!!label} accessibilityLabel={label} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: dots }).map((_, i) => {
        const a = (i / dots) * 2 * Math.PI;
        const isNext = live && i === lit && lit < dots;
        const style = { position: 'absolute' as const, width: d, height: d, borderRadius: d / 2, left: size / 2 + r * Math.sin(a) - d / 2, top: size / 2 - r * Math.cos(a) - d / 2, backgroundColor: i < lit || isNext ? on : track ?? theme.line };
        return isNext ? <Animated.View key={i} style={[style, { opacity: blink }]} /> : <View key={i} style={style} />;
      })}
      {children}
    </View>
  );
});

// Matriz 5 x 7 dos algarismos e de alguns sinais, linha a linha (1 aceso).
const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '1', '0', '0', '0', '1', '0'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
};

/** Texto em matriz de pontos desenhada (algarismos, dois pontos, hífen e percentagem). */
export const Matrix = memo(function Matrix({ text, dot, color, dim, accentColon, gap }: { text: string; dot: number; color?: string; dim?: boolean; accentColon?: boolean; gap?: number }) {
  const { theme } = useTheme();
  const on = color ?? theme.ink;
  const off = dim ? theme.line : 'transparent';
  const g = gap ?? dot * 0.35;
  return (
    <View accessible accessibilityLabel={text} style={{ flexDirection: 'row', gap: dot * 1.1 }}>
      {text.split('').map((ch, ci) => {
        const rows = GLYPHS[ch] ?? GLYPHS[' '];
        const c = ch === ':' && accentColon ? theme.accent : on;
        return (
          <View key={ci} style={{ gap: g }}>
            {rows.map((row, ri) => (
              <View key={ri} style={{ flexDirection: 'row', gap: g }}>
                {row.split('').map((b, bi) => <View key={bi} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: b === '1' ? c : off }} />)}
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
});
/** Largura de um texto em Matrix, para escolher o tamanho do ponto. */
export function matrixWidth(text: string, dot: number, gap = dot * 0.35) {
  return text.split('').reduce((w, ch, i) => { const cols = (GLYPHS[ch] ?? GLYPHS[' '])[0].length; return w + cols * dot + (cols - 1) * gap + (i ? dot * 1.1 : 0); }, 0);
}
export const matrixHeight = (dot: number, gap = dot * 0.35) => 7 * dot + 6 * gap;

/** Barras finas de uma série (semana, horas). O índice marcado fica com a cor de destaque. */
export function Bars({ values, height, mark, max, color, labels }: { values: (number | null)[]; height: number; mark?: number; max?: number; color?: string; labels?: string[] }) {
  const { theme } = useTheme();
  const top = max ?? Math.max(1, ...values.map((v) => v ?? 0));
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height }}>
        {values.map((v, i) => (
          <View key={i} style={{ flex: 1, height: Math.max(2, ((v ?? 0) / top) * height), borderRadius: 3, backgroundColor: v === null ? theme.line : i === mark ? theme.accent : color ?? theme.ink, opacity: v === null ? 0.5 : 1 }} />
        ))}
      </View>
      {labels && <View style={{ flexDirection: 'row', gap: 4 }}>{labels.map((l, i) => <T key={i} size={9} muted style={{ flex: 1, textAlign: 'center' }}>{l}</T>)}</View>}
    </View>
  );
}

/** Barra de progresso fina. */
export function Progress({ value, height = 4, color }: { value: number; height?: number; color?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: theme.line, overflow: 'hidden' }}>
      <View style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, height, borderRadius: height / 2, backgroundColor: color ?? theme.accent }} />
    </View>
  );
}

export type IconName = 'gota' | 'passos' | 'lua' | 'sol' | 'nota' | 'check' | 'play' | 'pausa' | 'seguinte' | 'anterior' | 'onda' | 'ficheiro' | 'mensagem'
  | 'carteira' | 'alarme' | 'escudo' | 'rede' | 'disco' | 'raio' | 'livro' | 'estrela' | 'mais' | 'pessoa' | 'foto' | 'coracao' | 'chama' | 'ampulheta';

/** Ícones de traço fino, desenhados com vistas (sem imagens), na cor do tema. */
export const Icon = memo(function Icon({ name, size = 18, color }: { name: IconName; size?: number; color?: string }) {
  const { theme } = useTheme();
  const c = color ?? theme.ink;
  const s = size, t = Math.max(1.2, s / 12);
  const box: ViewStyle = { width: s, height: s, alignItems: 'center', justifyContent: 'center' };
  const ring = (d: number, extra?: ViewStyle) => <View style={[{ width: d, height: d, borderRadius: d / 2, borderWidth: t, borderColor: c }, extra]} />;
  const line = (w: number, h: number, extra?: ViewStyle) => <View style={[{ width: w, height: h, borderRadius: t, backgroundColor: c }, extra]} />;
  const tri = (dir: 'r' | 'l', h: number) => <View style={{ width: 0, height: 0, borderTopWidth: h / 2, borderBottomWidth: h / 2, borderTopColor: 'transparent', borderBottomColor: 'transparent', ...(dir === 'r' ? { borderLeftWidth: h * 0.8, borderLeftColor: c } : { borderRightWidth: h * 0.8, borderRightColor: c }) }} />;
  switch (name) {
    case 'gota': return <View style={box}><View style={{ width: s * 0.62, height: s * 0.62, borderWidth: t, borderColor: c, borderRadius: s, borderTopLeftRadius: 0, transform: [{ rotate: '45deg' }] }} /></View>;
    case 'passos': return <View style={[box, { flexDirection: 'row', gap: s * 0.12, alignItems: 'flex-end' }]}>{ring(s * 0.34, { height: s * 0.5, marginBottom: s * 0.2 })}{ring(s * 0.34, { height: s * 0.5 })}</View>;
    case 'lua': return <View style={box}><View style={{ width: s * 0.7, height: s * 0.7, borderRadius: s, borderWidth: t, borderColor: c, borderRightColor: 'transparent', transform: [{ rotate: '-30deg' }] }} /></View>;
    case 'sol': return <View style={box}>{ring(s * 0.42)}{[0, 45, 90, 135].map((r) => <View key={r} style={{ position: 'absolute', width: s * 0.9, height: t, transform: [{ rotate: `${r}deg` }], flexDirection: 'row', justifyContent: 'space-between' }}>{line(s * 0.12, t)}{line(s * 0.12, t)}</View>)}</View>;
    case 'nota': return <View style={box}><View style={{ width: s * 0.66, height: s * 0.8, borderWidth: t, borderColor: c, borderRadius: t * 2, padding: s * 0.1, gap: s * 0.09 }}>{line(s * 0.36, t)}{line(s * 0.28, t)}{line(s * 0.36, t)}</View></View>;
    case 'check': return <View style={box}><View style={{ width: s * 0.5, height: s * 0.28, borderLeftWidth: t * 1.3, borderBottomWidth: t * 1.3, borderColor: c, transform: [{ rotate: '-45deg' }], marginTop: -s * 0.1 }} /></View>;
    case 'play': return <View style={[box, { paddingLeft: s * 0.1 }]}>{tri('r', s * 0.62)}</View>;
    case 'pausa': return <View style={[box, { flexDirection: 'row', gap: s * 0.16 }]}>{line(t * 2, s * 0.6)}{line(t * 2, s * 0.6)}</View>;
    case 'seguinte': return <View style={[box, { flexDirection: 'row' }]}>{tri('r', s * 0.5)}{line(t * 1.5, s * 0.5)}</View>;
    case 'anterior': return <View style={[box, { flexDirection: 'row' }]}>{line(t * 1.5, s * 0.5)}{tri('l', s * 0.5)}</View>;
    case 'onda': return <View style={[box, { flexDirection: 'row', gap: s * 0.08, alignItems: 'center' }]}>{[0.3, 0.6, 0.9, 0.6, 0.3].map((h, i) => <View key={i} style={{ width: t * 1.4, height: s * h, borderRadius: t, backgroundColor: c }} />)}</View>;
    case 'ficheiro': return <View style={box}><View style={{ width: s * 0.62, height: s * 0.8, borderWidth: t, borderColor: c, borderRadius: t * 2, borderTopRightRadius: s * 0.25 }} /></View>;
    case 'mensagem': return <View style={box}><View style={{ width: s * 0.82, height: s * 0.6, borderWidth: t, borderColor: c, borderRadius: s * 0.3, borderBottomLeftRadius: t }} /></View>;
    case 'carteira': return <View style={box}><View style={{ width: s * 0.84, height: s * 0.62, borderWidth: t, borderColor: c, borderRadius: t * 2.5, alignItems: 'flex-end', justifyContent: 'center', paddingRight: s * 0.08 }}><View style={{ width: s * 0.14, height: s * 0.14, borderRadius: s, backgroundColor: c }} /></View></View>;
    case 'alarme': return <View style={box}>{ring(s * 0.72)}<View style={{ position: 'absolute', width: t, height: s * 0.24, backgroundColor: c, top: s * 0.28 }} /><View style={{ position: 'absolute', width: s * 0.18, height: t, backgroundColor: c, top: s * 0.5, left: s * 0.5 }} /></View>;
    case 'escudo': return <View style={box}><View style={{ width: s * 0.66, height: s * 0.78, borderWidth: t, borderColor: c, borderTopLeftRadius: t * 2, borderTopRightRadius: t * 2, borderBottomLeftRadius: s * 0.4, borderBottomRightRadius: s * 0.4 }} /></View>;
    case 'rede': return <View style={[box, { flexDirection: 'row', alignItems: 'flex-end', gap: s * 0.08 }]}>{[0.3, 0.5, 0.7, 0.9].map((h, i) => <View key={i} style={{ width: s * 0.13, height: s * h, borderRadius: t, backgroundColor: c }} />)}</View>;
    case 'disco': return <View style={box}><View style={{ width: s * 0.84, height: s * 0.5, borderWidth: t, borderColor: c, borderRadius: t * 2, justifyContent: 'center', paddingLeft: s * 0.1 }}><View style={{ width: s * 0.1, height: s * 0.1, borderRadius: s, backgroundColor: c }} /></View></View>;
    case 'raio': return <View style={box}><View style={{ width: t * 1.6, height: s * 0.8, backgroundColor: c, transform: [{ rotate: '20deg' }], borderRadius: t }} /></View>;
    case 'livro': return <View style={[box, { flexDirection: 'row' }]}><View style={{ width: s * 0.38, height: s * 0.66, borderWidth: t, borderColor: c, borderTopLeftRadius: t * 2, borderBottomLeftRadius: t * 2 }} /><View style={{ width: s * 0.38, height: s * 0.66, borderWidth: t, borderLeftWidth: 0, borderColor: c, borderTopRightRadius: t * 2, borderBottomRightRadius: t * 2 }} /></View>;
    case 'estrela': return <View style={box}>{[0, 60, 120].map((r) => <View key={r} style={{ position: 'absolute', width: s * 0.8, height: t, backgroundColor: c, transform: [{ rotate: `${r}deg` }] }} />)}</View>;
    case 'mais': return <View style={box}>{line(s * 0.6, t)}<View style={{ position: 'absolute', width: t, height: s * 0.6, backgroundColor: c }} /></View>;
    case 'pessoa': return <View style={[box, { gap: s * 0.06 }]}>{ring(s * 0.36)}<View style={{ width: s * 0.66, height: s * 0.3, borderWidth: t, borderColor: c, borderTopLeftRadius: s, borderTopRightRadius: s, borderBottomWidth: 0 }} /></View>;
    case 'foto': return <View style={box}><View style={{ width: s * 0.84, height: s * 0.64, borderWidth: t, borderColor: c, borderRadius: t * 2.5, alignItems: 'center', justifyContent: 'center' }}>{ring(s * 0.26)}</View></View>;
    case 'coracao': return <View style={box}>{ring(s * 0.62, { borderColor: c })}<View style={{ position: 'absolute', width: s * 0.14, height: s * 0.14, borderRadius: s, backgroundColor: c }} /></View>;
    case 'chama': return <View style={box}><View style={{ width: s * 0.5, height: s * 0.5, borderWidth: t, borderColor: c, borderRadius: s, borderTopRightRadius: 0, transform: [{ rotate: '-45deg' }], marginTop: s * 0.15 }} /></View>;
    case 'ampulheta': return <View style={box}><View style={{ width: 0, height: 0, borderLeftWidth: s * 0.28, borderRightWidth: s * 0.28, borderTopWidth: s * 0.34, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: c }} /><View style={{ width: 0, height: 0, borderLeftWidth: s * 0.28, borderRightWidth: s * 0.28, borderBottomWidth: s * 0.34, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: c }} /></View>;
    default: return <View style={box}>{ring(s * 0.5)}</View>;
  }
});

/** Estado vazio que convida a configurar: título, uma frase e o destino ao tocar. */
export function Invite({ title, hint, icon, onPress, compact }: { title: string; hint?: string; icon?: IconName; onPress?: () => void; compact?: boolean }) {
  const { theme } = useTheme();
  const press = usePress();
  // Em widgets baixos (uma linha da grelha) o símbolo, o título e a ajuda não cabiam e ficavam cortados:
  // abaixo de 120 px sai a ajuda e abaixo de 84 px sai também o símbolo. O nome lido inclui sempre a ajuda.
  const [boxH, setBoxH] = React.useState(0);
  const short = boxH > 0 && boxH < 120;
  const tiny = boxH > 0 && boxH < 84;
  return (
    <Pressable onPress={onPress} {...press} onLayout={(e) => setBoxH(e.nativeEvent.layout.height)} accessibilityRole="button" accessibilityLabel={hint ? `${title}. ${hint}` : title}
      style={({ pressed }) => ({ flex: 1, padding: compact ? 10 : 16, justifyContent: 'center', alignItems: compact ? 'center' : 'flex-start', gap: 8, opacity: pressed ? 0.6 : 1 })}>
      {!tiny && (
        <View style={{ width: compact ? 30 : 34, height: compact ? 30 : 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon ?? 'mais'} size={compact ? 14 : 16} color={theme.muted} />
        </View>
      )}
      <T size={compact ? 12 : 14} weight="600" numberOfLines={2} style={{ textAlign: compact ? 'center' : 'left' }}>{title}</T>
      {!compact && !short && hint && <T size={12} muted numberOfLines={2}>{hint}</T>}
    </Pressable>
  );
}

/** Área tocável de um widget que abre um ecrã, com o toque sem largar da edição. */
export function Tap({ onPress, label, children, style }: { onPress?: () => void; label: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const press = usePress();
  return (
    <Pressable onPress={onPress} {...press} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.75 : 1 }, style as any]}>
      {children}
    </Pressable>
  );
}

/** Botão redondo pequeno dentro de um widget (44 de área de toque). */
export function RoundBtn({ label, onPress, children, solid, size = 40 }: { label: string; onPress: () => void; children: React.ReactNode; solid?: boolean; size?: number }) {
  const { theme } = useTheme();
  const press = usePress();
  return (
    <Pressable onPress={onPress} {...press} accessibilityRole="button" accessibilityLabel={label} hitSlop={Math.max(0, (44 - size) / 2)}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: solid ? theme.invert : 'transparent', borderWidth: solid ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      {children}
    </Pressable>
  );
}

/** Número grande na letra de pontos, com unidade pequena. */
export function BigNum({ value, unit, size, color }: { value: string; unit?: string; size: number; color?: string }) {
  const { theme } = useTheme();
  return (
    <Dot size={size} color={color} numberOfLines={1} adjustsFontSizeToFit>
      {value}{unit ? <Dot size={size * 0.42} color={theme.muted}>{unit}</Dot> : null}
    </Dot>
  );
}

/** Pílula de acção dentro de um widget. */
export function Pill({ label, onPress, accent }: { label: string; onPress: () => void; accent?: boolean }) {
  const { theme } = useTheme();
  const press = usePress();
  return (
    <Pressable onPress={onPress} {...press} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => ({ minHeight: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', backgroundColor: accent ? theme.invert : 'transparent', borderWidth: accent ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <T size={12} weight="600" numberOfLines={1} style={{ color: accent ? theme.onInvert : theme.ink }}>{label}</T>
    </Pressable>
  );
}
