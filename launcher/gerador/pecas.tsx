import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Dot, T } from '@nothing/ui/componentes';
import { isReduced } from '@nothing/ui/motion';

/*
 * Peças visuais dos widgets gerados, na linguagem do NOTHING: números em matriz de pontos, anel de pontos acesos até
 * ao progresso, barras feitas de pontos e tendência em pontos soltos. Só cores do tema; o destaque marca hoje e o
 * valor actual. Sem movimento quando a pessoa reduziu as animações.
 */

export const caps = { textTransform: 'uppercase' as const, letterSpacing: 1.2 };

export function Rotulo({ children, destaque }: { children?: string; destaque?: boolean }) {
  const { theme } = useTheme();
  if (!children) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 14 }}>
      {destaque && <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: theme.accent }} />}
      <T size={10.5} muted numberOfLines={1} style={[caps, { lineHeight: 14 }]}>{children}</T>
    </View>
  );
}

// Matriz 5 x 7 dos algarismos e sinais (1 aceso), linha a linha.
const GLIFOS: Record<string, string[]> = {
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
  ',': ['00', '00', '00', '00', '00', '01', '10'],
  '-': ['000', '000', '000', '111', '000', '000', '000'],
  ' ': ['0', '0', '0', '0', '0', '0', '0'],
};
export const cabeEmMatriz = (s: string) => s.length > 0 && s.length <= 7 && [...s].every((c) => c in GLIFOS);
/** Largura de um texto em matriz, para escolher o tamanho do ponto. */
export function larguraMatriz(s: string, ponto: number) { const g = ponto * 0.4; return [...s].reduce((a, c) => a + (GLIFOS[c]?.[0].length ?? 0) * (ponto + g), 0) + Math.max(0, s.length - 1) * ponto; }

/** Número em matriz de pontos (só algarismos e sinais conhecidos); o resto vai na letra de pontos do tema. */
export const Matriz = memo(function Matriz({ texto, altura, largura, cor }: { texto: string; altura: number; largura: number; cor?: string }) {
  const { theme } = useTheme();
  const c = cor ?? theme.ink;
  if (!cabeEmMatriz(texto)) {
    const tam = Math.max(12, Math.min(altura * 0.8, largura / Math.max(1, texto.length * 0.62)));
    return <Dot size={tam} color={c} numberOfLines={1} adjustsFontSizeToFit>{texto}</Dot>;
  }
  // 7 pontos de altura e 6 intervalos de 0,4 ponto.
  const pAlt = altura / (7 + 6 * 0.4);
  const pLar = largura / Math.max(1, larguraMatriz(texto, 1));
  const p = Math.max(1.6, Math.min(pAlt, pLar, 9));
  const g = p * 0.4;
  return (
    <View style={{ flexDirection: 'row', gap: p }} importantForAccessibility="no-hide-descendants">
      {[...texto].map((ch, i) => (
        <View key={i} style={{ gap: g }}>
          {GLIFOS[ch].map((linha, r) => (
            <View key={r} style={{ flexDirection: 'row', gap: g }}>
              {[...linha].map((b, k) => <View key={k} style={{ width: p, height: p, borderRadius: p / 2, backgroundColor: b === '1' ? c : 'transparent' }} />)}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
});

/** Anel de pontos acesos até ao progresso; o ponto seguinte pisca devagar quando vivo. */
export const AnelPontos = memo(function AnelPontos({ tamanho, fraccao, vivo, children }: { tamanho: number; fraccao: number; vivo?: boolean; children?: React.ReactNode }) {
  const { theme } = useTheme();
  const pisca = useRef(new Animated.Value(1)).current;
  const mexe = !!vivo && !isReduced();
  useEffect(() => {
    if (!mexe) { pisca.setValue(1); return; }
    const l = Animated.loop(Animated.sequence([
      Animated.timing(pisca, { toValue: 0.2, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pisca, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    l.start();
    return () => l.stop();
  }, [mexe, pisca]);
  const n = tamanho >= 90 ? 32 : 24;
  const acesos = Math.round(Math.max(0, Math.min(1, fraccao)) * n);
  const d = Math.max(2.5, tamanho * 0.055);
  const r = tamanho / 2 - d;
  return (
    <View style={{ width: tamanho, height: tamanho, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: n }).map((_, i) => {
        const a = (i / n) * 2 * Math.PI;
        const seguinte = vivo && i === acesos && acesos < n;
        const s = { position: 'absolute' as const, width: d, height: d, borderRadius: d / 2, left: tamanho / 2 + r * Math.sin(a) - d / 2, top: tamanho / 2 - r * Math.cos(a) - d / 2, backgroundColor: i < acesos ? (fraccao >= 1 ? theme.accent : theme.ink) : seguinte ? theme.accent : theme.line };
        return seguinte ? <Animated.View key={i} style={[s, { opacity: pisca }]} /> : <View key={i} style={s} />;
      })}
      {children}
    </View>
  );
});

/** Barras em colunas de pontos, a mais recente em destaque. */
export const BarrasPontos = memo(function BarrasPontos({ valores, largura, altura }: { valores: number[]; largura: number; altura: number }) {
  const { theme } = useTheme();
  const n = Math.max(1, valores.length);
  const passo = largura / n;
  const p = Math.max(2.5, Math.min(passo * 0.55, 7));
  const linhas = Math.max(2, Math.min(8, Math.floor(altura / (p * 1.6))));
  const max = Math.max(...valores, 0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', width: largura, height: altura, justifyContent: 'space-between' }} importantForAccessibility="no-hide-descendants">
      {valores.map((v, i) => {
        const acesos = max > 0 ? Math.max(v > 0 ? 1 : 0, Math.round((v / max) * linhas)) : 0;
        const hoje = i === n - 1;
        return (
          <View key={i} style={{ width: passo, alignItems: 'center', gap: p * 0.6, flexDirection: 'column-reverse' }}>
            {Array.from({ length: linhas }).map((_, k) => <View key={k} style={{ width: p, height: p, borderRadius: p / 2, backgroundColor: k < acesos ? (hoje ? theme.accent : theme.ink) : theme.line, opacity: k < acesos ? 1 : 0.6 }} />)}
          </View>
        );
      })}
    </View>
  );
});

/** Tendência em pontos soltos (um por dia), o último maior e em destaque. Dias sem dados ficam de fora. */
export const TendenciaPontos = memo(function TendenciaPontos({ valores, largura, altura }: { valores: number[]; largura: number; altura: number }) {
  const { theme } = useTheme();
  const vals = valores.map((v, i) => ({ v, i })).filter((x) => x.v > 0);
  const n = Math.max(2, valores.length);
  const min = vals.length ? Math.min(...vals.map((x) => x.v)) : 0;
  const max = vals.length ? Math.max(...vals.map((x) => x.v)) : 1;
  const d = Math.max(3, Math.min(6, largura / n / 2.2));
  return (
    <View style={{ width: largura, height: altura }} importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', left: 0, right: 0, top: altura / 2, height: 1, backgroundColor: theme.line, opacity: 0.6 }} />
      {vals.map(({ v, i }) => {
        const ultimo = i === valores.length - 1;
        const s = ultimo ? d * 1.6 : d;
        const x = (i / (n - 1)) * (largura - s);
        const y = (1 - (max === min ? 0.5 : (v - min) / (max - min))) * (altura - s);
        return <View key={i} style={{ position: 'absolute', left: x, top: y, width: s, height: s, borderRadius: s / 2, backgroundColor: ultimo ? theme.accent : theme.ink }} />;
      })}
    </View>
  );
});
