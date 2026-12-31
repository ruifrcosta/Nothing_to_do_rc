import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type Theme } from '@nothing/core/theme';
import { withAlpha } from '@nothing/core/temas/cor';

/*
 * Motivos da marca FDE/AI (docs/os/IDENTIDADE-FDAIE.md, secção Motivos), usados com conta nos temas da família
 * FDAIE: as três barras inclinadas (///), a mira (+), os cantos de enquadramento e a barra vermelha do item activo.
 * Fora da família FDAIE, cada peça desaparece ou volta ao traço simples do tema, para não pesar noutros estilos.
 * Nenhum motivo é tocável nem é lido pelo TalkBack: são decoração da identidade, nunca a única pista de estado.
 */

/** Inclinação das barras da marca, em graus (a mesma da barra da letra FDAIE e dos fundos gerados). */
export const INCLINACAO_MARCA = 22;

/** Os motivos da marca aparecem nos temas da família FDAIE. */
export const usaMarca = (theme: Pick<Theme, 'family'>) => theme.family === 'fdaie';

/** Medidas das três barras para uma altura (lógica pura, testada). */
export function medidasBarras(altura: number): { largura: number; passo: number; total: number; desvio: number } {
  const h = Math.max(6, altura);
  const largura = Math.max(2, Math.round(h * 0.26));
  const passo = Math.round(largura * 1.9);
  const desvio = Math.round(h * Math.tan((INCLINACAO_MARCA * Math.PI) / 180));
  return { largura, passo, total: 2 * passo + largura + desvio, desvio };
}

/** Três barras inclinadas (///) na cor de destaque. */
export function TresBarras({ altura = 12, cor, style }: { altura?: number; cor?: string; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const m = medidasBarras(altura);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[{ width: m.total, height: altura, flexDirection: 'row' }, style]}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ position: 'absolute', left: m.desvio / 2 + i * m.passo, top: 0, width: m.largura, height: altura, backgroundColor: cor ?? theme.accent, transform: [{ skewX: `-${INCLINACAO_MARCA}deg` }] }} />
      ))}
    </View>
  );
}

/** Mira (+) fina, como as marcas de registo dos desenhos técnicos. */
export function Mira({ tamanho = 12, cor, espessura = 1.5, style }: { tamanho?: number; cor?: string; espessura?: number; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const c = cor ?? withAlpha(theme.ink, 0.5);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[{ width: tamanho, height: tamanho }, style]}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: (tamanho - espessura) / 2, height: espessura, backgroundColor: c }} />
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: (tamanho - espessura) / 2, width: espessura, backgroundColor: c }} />
    </View>
  );
}

/**
 * Cantos de enquadramento em L à volta do conteúdo (como nas peças da marca): por omissão, o de cima à esquerda e
 * o de baixo à direita na cor de destaque. Só nos temas FDAIE; nos outros, mostra só o conteúdo.
 */
export function Enquadrar({ children, tamanho = 14, espessura = 2, folga = 0, todos = false, cor, style }: {
  children: React.ReactNode; tamanho?: number; espessura?: number; folga?: number; todos?: boolean; cor?: string; style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  if (!usaMarca(theme)) return <View style={style}>{children}</View>;
  const c = cor ?? theme.accent;
  const canto = (pos: ViewStyle, borda: ViewStyle) => <View style={[{ position: 'absolute', width: tamanho, height: tamanho, borderColor: c }, pos, borda]} />;
  const o = -folga;
  return (
    <View style={style}>
      {children}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        {canto({ top: o, left: o }, { borderTopWidth: espessura, borderLeftWidth: espessura })}
        {todos && canto({ top: o, right: o }, { borderTopWidth: espessura, borderRightWidth: espessura })}
        {todos && canto({ bottom: o, left: o }, { borderBottomWidth: espessura, borderLeftWidth: espessura })}
        {canto({ bottom: o, right: o }, { borderBottomWidth: espessura, borderRightWidth: espessura })}
      </View>
    </View>
  );
}

/**
 * Barra do item activo: nos temas FDAIE, uma barra recta e grossa na cor de destaque (a faixa vermelha da marca);
 * nos outros, o traço fino de cantos redondos.
 */
export function BarraActiva({ on, style }: { on: boolean; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const marca = usaMarca(theme);
  return <View style={[{ height: marca ? 3 : 2, borderRadius: marca ? 0 : 1, backgroundColor: on ? theme.accent : 'transparent' }, style]} />;
}

/** Espaçamento das etiquetas em mono: largo nos temas FDAIE, como as legendas da marca. */
export const espacoEtiqueta = (theme: Pick<Theme, 'family'>, size: number) => (usaMarca(theme) ? Math.round(size * 0.2 * 10) / 10 : 1.2);
