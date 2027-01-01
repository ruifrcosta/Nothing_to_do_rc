import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { estiloLetra } from '@nothing/core/temas/tokens';
import { LETRA, type Letra } from './tokens';
import { sombraTexto } from '../sombra';

/**
 * Letra do tema para um texto: com uma letra incluída, usa o ficheiro negrito em vez de engrossar a letra.
 * Um estilo com fontFamily próprio (serifada, monoespaçada) fica como está. Nenhum ecrã escreve nomes de letras:
 * a família vem sempre do tema (theme.font, theme.dot, theme.label, theme.numeral).
 */
export function useLetra(weight?: TextStyle['fontWeight'], style?: StyleProp<TextStyle>): TextStyle | null {
  const { theme } = useTheme();
  if (!theme.font) return null;
  const flat = (style ? StyleSheet.flatten(style) : null) as TextStyle | null;
  if (flat?.fontFamily) return null;
  return estiloLetra(theme, (weight ?? flat?.fontWeight) as string | undefined) as TextStyle;
}

export { sombraTexto } from '../sombra';

const tamanho = (size: number | Letra | undefined, omissao: number) => (typeof size === 'string' ? LETRA[size] : size ?? omissao);

export type TextoProps = TextProps & {
  /** Cor secundária do tema. */
  muted?: boolean;
  /** Tamanho em pontos ou o nome na escala (legenda, nota, apoio, corpo, destaque, titulo, grande, ecra). */
  size?: number | Letra;
  weight?: TextStyle['fontWeight'];
  /** Cor de um papel do tema em vez de uma cor escrita à mão. */
  tone?: 'ink' | 'muted' | 'accent' | 'accentInk' | 'danger' | 'success' | 'warning' | 'onInvert';
};

/** Texto do corpo na letra do tema, com altura de linha de 1,45. */
export function T({ style, muted, size, weight, tone, ...p }: TextoProps) {
  const { theme } = useTheme();
  const px = tamanho(size, LETRA.corpo) * (theme.fontScale || 1);
  const letra = useLetra(weight, style);
  const cor = tone ? theme[tone] : muted ? theme.muted : theme.ink;
    // A sombra só serve à tinta do tema sobre a imagem: um texto com cor própria está numa pílula ou botão com fundo.
  const propria = (StyleSheet.flatten(style) as TextStyle | undefined)?.color;
  const semFundo = (!tone || tone === 'ink' || tone === 'muted') && (!propria || propria === theme.ink || propria === theme.muted);
  return <Text {...p} style={[{ color: cor, fontSize: px, lineHeight: Math.round(px * 1.45), fontWeight: weight }, semFundo ? sombraTexto(theme, px) : null, style, letra]} />;
}

/** Títulos na letra dos títulos do tema (pontos, grotesca ou a do sistema em negrito). */
export function Dot({ style, size, color, ...p }: Omit<TextProps, 'children'> & { size?: number | Letra; color?: string; children?: React.ReactNode }) {
  const { theme } = useTheme();
  const px = tamanho(size, LETRA.ecra) * (theme.fontScale || 1);
  return <Text {...p} style={[{ fontFamily: theme.dot, fontWeight: theme.dot ? undefined : '700', color: color ?? theme.ink, fontSize: px, lineHeight: Math.round(px * (theme.dotIsMatrix ? 1.08 : 1.18)), letterSpacing: theme.dotSpacing }, !color || color === theme.ink ? sombraTexto(theme, px) : null, style]} />;
}

/** Fonte dos dados (APIs públicas), em letra pequena no fim do ecrã. */
export function Attribution({ children }: { children: string }) {
  return <T size="legenda" muted style={{ marginTop: 8 }}>{children}</T>;
}

/**
 * Tamanho do título grande para caber numa linha: a letra em pontos é larga e um título como "Antes de começar"
 * ficava cortado a meio. Desce de 38 até 26 conforme o comprimento; abaixo disso passa a duas linhas.
 */
export function titleSize(title: string, available: number, max = 38, min = 26) {
  const perChar = 0.62;
  const fit = Math.floor(available / Math.max(1, title.length * perChar));
  return Math.max(min, Math.min(max, fit));
}
