import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { openInside } from '../../core/openInside';
import { useTheme } from '../../core/theme';
import { Card, Dot, DotArt, T, tap } from '../../ui/kit';

/*
 * Peças partilhadas pela Música, pela Rádio e pelos Filmes e séries:
 * capa com recurso a arte em pontos, linha de lista com separador fino e herói do ecrã.
 */

export const fmt = (s: number) => {
  if (!s || !isFinite(s)) return '0:00';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};

/** Duração legível: "1 h 12 min" ou "48 min". */
export const fmtLong = (s: number) => {
  if (!s || !isFinite(s)) return '';
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${Math.max(1, m)} min`;
};

/** Abre um endereço externo; se falhar, não rebenta a app. */
/** Página da fonte ou do artista, dentro do NOTHING. */
export const openLink = (url?: string) => { if (url) openInside(url); };

/** Capa com cantos arredondados; sem imagem (ou se falhar), arte em pontos com a mesma medida. */
export function Cover({ uri, seed, width, ratio = 1, radius = 14 }: { uri?: string; seed: string; width: number; ratio?: number; radius?: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const height = Math.round(width / ratio);
  const src = uri?.replace(/^http:\/\//, 'https://');
  if (!src || failed === src) {
    const side = Math.min(width, height);
    return (
      <View style={{ width, height, borderRadius: radius, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <DotArt seed={seed} size={side} dots={side > 120 ? 9 : 5} />
      </View>
    );
  }
  return <Image source={{ uri: src }} onError={() => setFailed(src)} resizeMode="cover" style={{ width, height, borderRadius: radius, backgroundColor: theme.card }} accessibilityIgnoresInvertColors />;
}

/** Linha de lista: separador fino em baixo, sem caixa à volta. */
export function MediaRow({ title, subtitle, left, right, onPress, onLongPress, active, last, accessibilityLabel }: {
  title: string; subtitle?: string; left?: React.ReactNode; right?: React.ReactNode; onPress?: () => void; onLongPress?: () => void;
  active?: boolean; last?: boolean; accessibilityLabel?: string;
}) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress ? () => { tap(); onPress(); } : undefined} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')} accessibilityState={{ selected: !!active }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16} weight="600" numberOfLines={1} style={active ? { color: theme.accent } : undefined}>{title}</T>
        {!!subtitle && <T size={13} muted numberOfLines={1}>{subtitle}</T>}
      </View>
      {right}
    </Pressable>
  );
}

/** Indicador de faixa a tocar: um ponto no destaque. */
export function NowDot() {
  const { theme } = useTheme();
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} accessibilityElementsHidden />;
}

/** Herói do topo do ecrã: capa, etiqueta com ponto, título em pontos e acções. */
export function Hero({ label, title, subtitle, art, onPress, children, accessibilityLabel }: {
  label: string; title: string; subtitle?: string; art: React.ReactNode; onPress?: () => void; children?: React.ReactNode; accessibilityLabel?: string;
}) {
  const { theme } = useTheme();
  return (
    <Card onPress={onPress} accessibilityLabel={accessibilityLabel}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        {art}
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
            <T size={13} muted weight="600">{label}</T>
          </View>
          <Dot size={26} numberOfLines={2} style={{ letterSpacing: 0 }}>{title}</Dot>
          {!!subtitle && <T size={14} muted numberOfLines={2}>{subtitle}</T>}
        </View>
      </View>
      {!!children && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>{children}</View>}
    </Card>
  );
}

// ---- símbolos dos controlos, desenhados com formas simples

export function PlayGlyph({ size = 18, color }: { size?: number; color: string }) {
  return <View style={{ width: 0, height: 0, marginLeft: size * 0.18, borderTopWidth: size / 2, borderBottomWidth: size / 2, borderLeftWidth: size * 0.86, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: color }} />;
}

export function PauseGlyph({ size = 18, color }: { size?: number; color: string }) {
  const bar = { width: size * 0.3, height: size, borderRadius: 2, backgroundColor: color };
  return <View style={{ flexDirection: 'row', gap: size * 0.25 }}><View style={bar} /><View style={bar} /></View>;
}

export function SkipGlyph({ size = 16, color, back }: { size?: number; color: string; back?: boolean }) {
  const tri = <View style={{ width: 0, height: 0, borderTopWidth: size / 2, borderBottomWidth: size / 2, [back ? 'borderRightWidth' : 'borderLeftWidth']: size * 0.8, borderTopColor: 'transparent', borderBottomColor: 'transparent', [back ? 'borderRightColor' : 'borderLeftColor']: color }} />;
  const bar = <View style={{ width: 3, height: size, borderRadius: 1.5, backgroundColor: color }} />;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>{back ? <>{bar}{tri}</> : <>{tri}{bar}</>}</View>;
}

export function QueueGlyph({ color }: { color: string }) {
  return (
    <View style={{ gap: 3 }}>
      {[16, 16, 10].map((w, i) => <View key={i} style={{ width: w, height: 2, borderRadius: 1, backgroundColor: color }} />)}
    </View>
  );
}

export function ClockGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: color }}>
      <View style={{ position: 'absolute', left: 6, top: 2, width: 2, height: 6, backgroundColor: color, borderRadius: 1 }} />
      <View style={{ position: 'absolute', left: 6, top: 6, width: 5, height: 2, backgroundColor: color, borderRadius: 1 }} />
    </View>
  );
}

/** Botão redondo de tocar/pausa, para heróis e linhas. */
export function PlayButton({ playing, onPress, label, size = 48 }: { playing: boolean; onPress: () => void; label: string; size?: number }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {playing ? <PauseGlyph size={size * 0.36} color="#FFFFFF" /> : <PlayGlyph size={size * 0.38} color="#FFFFFF" />}
    </Pressable>
  );
}
