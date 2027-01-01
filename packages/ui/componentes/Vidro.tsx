import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '@nothing/core/theme';
import { withAlpha } from '@nothing/core/temas/cor';
import { isReduced } from '../motion';
import { BlurOutside, blurLigado, blurTarget } from './contexto';

/**
 * Material translúcido (vidro): desfoca o que está por trás, com uma camada da cor do tema por cima
 * e um fio claro no topo, como a luz a bater no material. Superfícies maiores ficam mais espessas.
 * Sem desfocagem (Android antigo, menos movimento ou desligada), fica uma cor sólida quase opaca.
 * Dentro das apps e do ecrã inicial fica uma cor quase opaca (ver BlurOutside em contexto.ts).
 */
export function Glass({ children, style, strong = false, invert = false, outside = false }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; strong?: boolean; invert?: boolean; outside?: boolean }) {
  const { theme } = useTheme();
  const dark = invert ? theme.mode === 'light' : theme.mode === 'dark';
  // Sobre a imagem de fundo o tema do início tem fundo transparente: o vidro usa então a cor base do modo.
  const raw = invert ? theme.invert : theme.solid;
  const base = raw.startsWith('#') ? raw : dark ? '#111111' : '#FFFFFF';
  const outsideCtx = React.useContext(BlurOutside);
  const use = blurLigado() && !isReduced() && Platform.OS !== 'web' && (Platform.OS !== 'android' || outside || outsideCtx);
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      {use && (
        <BlurView style={StyleSheet.absoluteFill} intensity={strong ? 80 : 55} tint={dark ? 'dark' : 'light'}
          blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget as any} blurReductionFactor={4} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(base, use ? (strong ? 0.72 : 0.6) : 0.96) }]} />
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 16, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: dark ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.9)' }} />
      {children}
    </View>
  );
}
