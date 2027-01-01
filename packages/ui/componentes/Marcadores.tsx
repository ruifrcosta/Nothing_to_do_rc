import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { animateValue } from '../motion';
import { tap } from './toque';
import { elevacao, LETRA, MOLA, PRESSAO } from './tokens';
import { T } from './Texto';
import { usePlayerInset } from './Ecra';

/* Peças pequenas de estado: progresso, avatar, distintivo e botão flutuante. */

export type ProgressoProps = {
  /** 0 a 1. Sem valor, a barra fica indeterminada (um traço que vai e vem). */
  value?: number | null;
  /** Nome para o TalkBack (por exemplo, "Transferência"). */
  label?: string;
  /** accent (omissão), ink ou success. */
  tone?: 'accent' | 'ink' | 'success' | 'danger';
  height?: number;
  style?: StyleProp<ViewStyle>;
};

/** Barra de progresso fina: transferências, metas, leitura. A parte cheia cresce com a mola rápida. */
export function Progress({ value, label, tone = 'accent', height = 4, style }: ProgressoProps) {
  const { theme } = useTheme();
  const v = Math.max(0, Math.min(1, value ?? 0));
  const a = useRef(new Animated.Value(v)).current;
  const loop = useRef(new Animated.Value(0)).current;
  const indet = value === null || value === undefined;
  useEffect(() => { if (!indet) animateValue(a, v, { spring: MOLA.ui, duration: 200 }); }, [v, indet, a]);
  useEffect(() => {
    if (!indet) return;
    const l = Animated.loop(Animated.timing(loop, { toValue: 1, duration: 1100, useNativeDriver: false }));
    l.start();
    return () => l.stop();
  }, [indet, loop]);
  const cor = theme[tone];
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={indet ? undefined : { min: 0, max: 100, now: Math.round(v * 100) }}
      style={[{ height, borderRadius: height / 2, backgroundColor: theme.line, overflow: 'hidden' }, style]}>
      {indet
        ? <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: '30%', borderRadius: height / 2, backgroundColor: cor, left: loop.interpolate({ inputRange: [0, 1], outputRange: ['-30%', '100%'] }) }} />
        : <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: cor, width: a.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />}
    </View>
  );
}

/** Iniciais de um nome (duas no máximo), para avatares. */
export function iniciais(nome: string | null | undefined) {
  return (nome || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
}

const TONS = [0.12, 0.2, 0.28, 0.36, 0.44, 0.52];

export type AvatarProps = {
  /** Nome da pessoa ou do grupo: dá as iniciais. */
  name?: string | null;
  /** Iniciais já feitas (por exemplo, a partir de um endereço). */
  initials?: string;
  size?: number;
  /**
   * Tom: 0 cor de destaque, 1 invertido, 2 a 7 tons do texto. Sem tom, cartão com linha fina (ou cheio, com strong).
   */
  tone?: number | null;
  /** Cheio (por exemplo, mensagem por ler). */
  strong?: boolean;
  /** Marca de grupo no canto. */
  group?: boolean;
};

/** Círculo com iniciais, nas cores do tema. Decorativo: o nome lê-se na linha ao lado. */
export function Avatar({ name, initials, size = 44, tone, strong, group }: AvatarProps) {
  const { theme } = useTheme();
  const txt = initials ?? iniciais(name);
  let bg = theme.card; let fg = theme.ink; let op = 1; let border = !strong;
  if (strong) { bg = theme.invert; fg = theme.onInvert; }
  if (tone !== undefined && tone !== null) {
    const c = Math.max(0, Math.min(7, tone));
    border = false;
    bg = c === 0 ? theme.accent : c === 1 ? theme.invert : theme.ink;
    fg = c === 0 ? theme.accentInk : c === 1 ? theme.onInvert : theme.ink;
    op = c >= 2 ? TONS[c - 2] : 1;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: border ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: bg, opacity: op }]} />
      {!!txt && <T size={Math.round(size * 0.36)} weight="700" style={{ color: fg, letterSpacing: 0.5 }}>{txt}</T>}
      {group && <View style={{ position: 'absolute', right: 2, bottom: 2, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: theme.solid, borderWidth: 2, borderColor: theme.ink }} />}
    </View>
  );
}

export type DistintivoProps = {
  /** Texto curto (Novo, Acesso aberto) ou número (por ler). Sem texto, só um ponto. */
  label?: string | number;
  /** accent: chama a atenção (uma vez por ecrã). neutral: contorno. ink: cheio escuro. success, warning, danger: estado. */
  tone?: 'accent' | 'neutral' | 'ink' | 'success' | 'warning' | 'danger';
  accessibilityLabel?: string;
};

/** Distintivo em pílula: estado, contagem ou etiqueta curta junto de um título. */
export function Badge({ label, tone = 'neutral', accessibilityLabel }: DistintivoProps) {
  const { theme } = useTheme();
  const cheio = tone !== 'neutral';
  const bg = tone === 'neutral' ? 'transparent' : tone === 'ink' ? theme.invert : theme[tone];
  const fg = tone === 'neutral' ? theme.ink : tone === 'ink' ? theme.onInvert : tone === 'accent' ? theme.accentInk : theme.onInvert;
  if (label === undefined || label === '') {
    return <View accessibilityLabel={accessibilityLabel} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: cheio ? bg : theme.accent }} />;
  }
  return (
    <View accessibilityLabel={accessibilityLabel} style={{ alignSelf: 'flex-start', minWidth: 20, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, alignItems: 'center', backgroundColor: bg, borderWidth: cheio ? 0 : 1, borderColor: theme.line }}>
      <T size={LETRA.legenda} weight="600" style={{ color: fg }}>{String(label)}</T>
    </View>
  );
}

export type FabProps = {
  /** Nome da acção para o TalkBack (por exemplo, "Nova nota"). */
  label: string;
  onPress: () => void;
  /** Símbolo (por omissão, mais). */
  children?: React.ReactNode;
  /** Distância ao fundo, acima da barra de gestos e do leitor flutuante. */
  bottom?: number;
};

function Mais({ color }: { color: string }) {
  return (
    <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 22, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ position: 'absolute', width: 2, height: 22, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

/** Botão flutuante na cor de destaque, em baixo à direita: a acção principal de uma lista (criar). */
export function Fab({ label, onPress, children, bottom = 24 }: FabProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const player = usePlayerInset();
  return (
    <Pressable onPress={() => { tap('light'); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ position: 'absolute', right: 20, bottom: bottom + insets.bottom + player, width: 60, height: 60, borderRadius: 30, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? PRESSAO.redondo : 1 }] }, elevacao(theme, 2)]}>
      {children ?? <Mais color={theme.accentInk} />}
    </Pressable>
  );
}
