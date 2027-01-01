import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemePreview, useTheme } from '@nothing/core/theme';
import { temaPorId } from '@nothing/core/temas/catalogo';
import { type HomeStyle } from '@nothing/core/launcher';
import { resolve } from './grelha';
import { type Preset } from './disposicoes';

/*
 * Miniaturas das disposições e das predefinições do ecrã inicial, usadas pelo Personalizar (separadores Estilo e
 * Disposição). A galeria antiga em folha foi substituída pelo Personalizar (docs/PERSONALIZAR.md).
 */

/** Esquema de uma disposição em miniatura, nas cores do tema que está à volta. */
export function Schematic({ style, width, pages }: { style: HomeStyle; width: number; pages?: Preset['pages'] }) {
  const { theme } = useTheme();
  const H = width * 1.9, k = width / 100;
  const box = (x: number, y: number, w: number, h: number, accent = false, key?: string) => (
    <View key={key ?? `${x}-${y}-${w}-${h}`} style={{ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k, borderRadius: Math.min(w, h) * k * 0.22, backgroundColor: accent ? theme.accent : theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
  );
  const dots = (y: number, n: number) => Array.from({ length: n }).map((_, i) => <View key={`d${y}-${i}`} style={{ position: 'absolute', left: (12 + i * 20) * k, top: y * k, width: 12 * k, height: 12 * k, borderRadius: 6 * k, backgroundColor: theme.ink, opacity: 0.8 }} />);
  const page = (pages?.[0] ?? []).map(([type, w, h], i) => ({ id: String(i), type, size: 's' as const, w, h }));
  const grid = () => resolve(page, 4).map((b) => box(8 + b.x * 21.5, 30 + b.y * 21.5, b.w * 21.5 - 3, b.h * 21.5 - 3, b.item.type === 'pilha', b.item.id));
  let body: React.ReactNode;
  switch (style) {
    case 'editorial': body = <>{box(8, 10, 84, 14)}{box(8, 30, 84, 40, true)}{[0, 1, 2, 3, 4, 5].map((i) => box(8 + (i % 2) * 44, 80 + Math.floor(i / 2) * 12, 40, 8, false, `e${i}`))}</>; break;
    case 'colunas': body = <>{box(8, 10, 40, 40)}{box(52, 10, 40, 24)}{box(8, 54, 40, 24)}{box(52, 38, 40, 40, true)}{box(8, 82, 40, 40)}{box(52, 82, 40, 24)}</>; break;
    case 'foco': body = <>{box(8, 12, 84, 84, true)}{dots(104, 4)}{box(8, 124, 84, 12)}</>; break;
    case 'matriz': body = <>{Array.from({ length: 24 }).map((_, i) => <View key={`m${i}`} style={{ position: 'absolute', left: (14 + (i % 12) * 6) * k, top: (18 + Math.floor(i / 12) * 8) * k, width: 3.5 * k, height: 3.5 * k, borderRadius: 2 * k, backgroundColor: i % 5 ? theme.ink : theme.accent }} />)}{[0, 1, 2].map((i) => <View key={`r${i}`} style={{ position: 'absolute', left: (10 + i * 28) * k, top: 48 * k, width: 24 * k, height: 24 * k, borderRadius: 12 * k, borderWidth: 2 * k, borderColor: i === 1 ? theme.accent : theme.line, borderStyle: 'dotted' }} />)}{dots(90, 4)}{dots(110, 4)}</>; break;
    case 'periferico': body = <>{box(20, 30, 60, 14)}{box(8, 90, 40, 40)}{box(52, 90, 40, 40, true)}{dots(138, 4)}{box(8, 156, 84, 12)}</>; break;
    case 'laterais': body = <>{box(-30, 20, 34, 80)}{box(96, 20, 34, 80)}{box(20, 50, 60, 20)}{box(8, 150, 84, 12, true)}</>; break;
    case 'linha': body = <><View style={{ position: 'absolute', left: 22 * k, top: 30 * k, width: 1.5, height: 130 * k, backgroundColor: theme.line }} />{[0, 1, 2, 3, 4, 5].map((i) => <React.Fragment key={`l${i}`}><View style={{ position: 'absolute', left: 19 * k, top: (34 + i * 22) * k, width: 7 * k, height: 7 * k, borderRadius: 4 * k, backgroundColor: i === 2 ? theme.accent : theme.ink }} />{box(32, 32 + i * 22, i === 2 ? 30 : 58, 8)}</React.Fragment>)}</>; break;
    case 'mosaico': body = <>{box(8, 10, 84, 40)}{box(8, 54, 40, 40, true)}{box(52, 54, 40, 40)}{box(8, 98, 40, 18)}{box(52, 98, 40, 18)}{box(8, 120, 84, 18)}</>; break;
    case 'grelha': case 'inteligente': case 'paginas': body = <>{box(8, 10, 50, 16)}{dots(40, 4)}{dots(62, 4)}{dots(84, 4)}{box(8, 108, 84, 30)}</>; break;
    case 'lista': body = <>{box(8, 12, 46, 16)}{[0, 1, 2, 3, 4, 5].map((i) => <View key={`li${i}`} style={{ position: 'absolute', left: 8 * k, top: (44 + i * 17) * k, width: (66 - (i % 3) * 12) * k, height: 9 * k, borderRadius: 3 * k, backgroundColor: theme.ink, opacity: 0.85 }} />)}<View style={{ position: 'absolute', left: 8 * k, top: 150 * k, width: 2.5 * k, height: 10 * k, borderRadius: 2 * k, backgroundColor: theme.accent }} />{Array.from({ length: 14 }).map((_, i) => <View key={`ab${i}`} style={{ position: 'absolute', right: 5 * k, top: (40 + i * 9) * k, width: 3 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: i === 5 ? theme.accent : theme.muted }} />)}</>; break;
    case 'minimal': body = <>{box(8, 16, 60, 22)}{[0, 1, 2, 3, 4].map((i) => box(8, 52 + i * 14, 50 - i * 4, 8, false, `n${i}`))}</>; break;
    case 'painel': body = <>{box(8, 10, 50, 16)}{box(8, 34, 84, 30)}{box(8, 70, 84, 30)}{box(8, 106, 84, 30)}</>; break;
    default: body = page.length ? grid() : <>{box(8, 10, 84, 40)}{box(8, 54, 40, 40)}{box(52, 54, 40, 40)}</>;
  }
  return (
    <View style={{ width, height: H, borderRadius: 14 * k, backgroundColor: theme.solid === 'transparent' ? theme.card : theme.solid, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      {body}
      <View style={{ position: 'absolute', left: 30 * k, right: 30 * k, bottom: 6 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: theme.line }} />
    </View>
  );
}

/** Uma predefinição no seu próprio tema. */
export function InTheme({ preset, children }: { preset: Preset; children: React.ReactNode }) {
  const { theme } = useTheme();
  const t = preset.theme ? temaPorId(preset.theme.estilo) : undefined;
  if (!t) return <>{children}</>;
  const mode = t.modo === 'claro' ? 'light' : t.modo === 'escuro' ? 'dark' : theme.mode;
  return <ThemePreview tema={t} mode={mode as any}>{children}</ThemePreview>;
}
