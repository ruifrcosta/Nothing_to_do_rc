import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import { useTheme } from '@nothing/core/theme';
import { Card, Dot, DotArt, T, tap } from '@nothing/ui/kit';
import { isReduced } from '@nothing/ui/motion';
import { dotCells } from '@nothing/core/playerLogic';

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
      {playing ? <PauseGlyph size={size * 0.36} color={theme.accentInk} /> : <PlayGlyph size={size * 0.38} color={theme.accentInk} />}
    </Pressable>
  );
}

// ---- prateleiras e mosaicos (Início da Música e da Rádio)

/** Prateleira horizontal de capas, como nas apps de música. */
export function Shelf({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 20 }} style={{ marginHorizontal: -20 }}>
      <View style={{ width: 8 }} />
      {children}
    </ScrollView>
  );
}

/** Capa grande com título e linha secundária, para as prateleiras. */
export function Tile({ title, subtitle, uri, seed, width = 136, round, active, onPress, onLongPress, accessibilityLabel }: {
  title: string; subtitle?: string; uri?: string; seed?: string; width?: number; round?: boolean; active?: boolean; onPress: () => void; onLongPress?: () => void; accessibilityLabel?: string;
}) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} onLongPress={onLongPress ? () => { tap('warn'); onLongPress(); } : undefined} accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')} accessibilityState={{ selected: !!active }}
      style={({ pressed }) => ({ width, gap: 8, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View>
        <Cover uri={uri} seed={seed ?? title} width={width} radius={round ? width / 2 : 18} />
        {active && <View style={{ position: 'absolute', right: 10, bottom: 10, width: 12, height: 12, borderRadius: 6, backgroundColor: theme.accent, borderWidth: 2, borderColor: theme.bg }} />}
      </View>
      <View style={{ gap: 1 }}>
        <T size={14} weight="600" numberOfLines={1} style={[{ textAlign: round ? 'center' : 'left' }, active ? { color: theme.accent } : null]}>{title}</T>
        {!!subtitle && <T size={12} muted numberOfLines={1} style={{ textAlign: round ? 'center' : 'left' }}>{subtitle}</T>}
      </View>
    </Pressable>
  );
}

/** Mosaico de género: nome em pontos sobre o cartão, com arte em pontos no canto. */
export function GenreTile({ label, hint, onPress, half = true }: { label: string; hint?: string; onPress: () => void; half?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={hint ? `${label}, ${hint}` : label}
      style={({ pressed }) => ({ width: half ? '48.5%' : '100%', minHeight: 84, borderRadius: 20, padding: 14, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, justifyContent: 'space-between', overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <Dot size={18} numberOfLines={2} style={{ letterSpacing: 0, maxWidth: '78%' }}>{label}</Dot>
      {!!hint && <T size={12} muted numberOfLines={1}>{hint}</T>}
      <View pointerEvents="none" style={{ position: 'absolute', right: -6, bottom: -6, opacity: 0.55 }}><DotArt seed={label} size={48} dots={4} /></View>
    </Pressable>
  );
}

/** Grelha de dois em dois. */
export function Grid({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }}>{children}</View>;
}

/** Barra de progresso em pontos: tocar ou arrastar salta para essa parte. */
export function DotProgress({ fraction, onSeek, count = 36, disabled, label, valueText, onIncrement, onDecrement }: {
  fraction: number; onSeek: (f: number) => void; count?: number; disabled?: boolean; label: string; valueText: string; onIncrement?: () => void; onDecrement?: () => void;
}) {
  const { theme } = useTheme();
  const [w, setW] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const at = (x: number) => Math.max(0, Math.min(1, x / (w || 1)));
  const f = drag ?? fraction;
  const lit = dotCells(f, count);
  const size = w > 0 ? Math.max(3, Math.min(7, (w - (count - 1) * 3) / count)) : 5;
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => !disabled && w > 0}
      onMoveShouldSetResponder={() => !disabled && w > 0}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => setDrag(at(e.nativeEvent.locationX))}
      onResponderMove={(e) => setDrag(at(e.nativeEvent.locationX))}
      onResponderRelease={() => { if (drag != null) { tap('select'); onSeek(drag); } setDrag(null); }}
      onResponderTerminate={() => setDrag(null)}
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: valueText }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? onIncrement?.() : onDecrement?.())}
      style={{ height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} pointerEvents="none" style={{ width: size, height: i === lit - 1 && drag != null ? size * 2 : size, borderRadius: size, backgroundColor: i < lit ? theme.accent : theme.line }} />
      ))}
    </View>
  );
}

// ---- mais símbolos

export function ChevronGlyph({ color, dir = 'down', size = 10 }: { color: string; dir?: 'down' | 'up' | 'right'; size?: number }) {
  const rot = dir === 'down' ? '-45deg' : dir === 'up' ? '135deg' : '-135deg';
  return <View style={{ width: size, height: size, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: color, transform: [{ rotate: rot }], marginTop: dir === 'down' ? -size / 2 : dir === 'up' ? size / 2 : 0 }} />;
}

export function CloseGlyph({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', width: size, height: 1.5, borderRadius: 1, backgroundColor: color, transform: [{ rotate: '-45deg' }] }} />
    </View>
  );
}

/** Pega para arrastar: duas linhas finas. */
export function HandleGlyph({ color }: { color: string }) {
  return <View style={{ gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 16, height: 1.5, borderRadius: 1, backgroundColor: color }} />)}</View>;
}

/** Favorita: círculo de traço fino, cheio quando ligado. */
export function FavGlyph({ on, color, fill }: { on: boolean; color: string; fill: string }) {
  return <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: on ? fill : color, backgroundColor: on ? fill : 'transparent' }} />;
}

/** Transferir: seta para baixo sobre uma linha. */
export function DownGlyph({ color, done }: { color: string; done?: boolean }) {
  return (
    <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'flex-end' }}>
      {done ? <View style={{ width: 10, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: color, transform: [{ rotate: '-45deg' }], marginBottom: 5 }} /> : (
        <>
          <View style={{ position: 'absolute', top: 0, width: 2, height: 10, backgroundColor: color, borderRadius: 1 }} />
          <View style={{ position: 'absolute', top: 4, width: 7, height: 7, borderRightWidth: 2, borderBottomWidth: 2, borderColor: color, transform: [{ rotate: '45deg' }] }} />
        </>
      )}
      <View style={{ width: 14, height: 2, backgroundColor: color, borderRadius: 1 }} />
    </View>
  );
}

/** Transição suave: duas ondas que se cruzam, desenhadas com pontos. */
export function FadeGlyph({ color }: { color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 16 }}>
      {[4, 8, 12, 16, 12, 8, 4].map((h, i) => <View key={i} style={{ width: 2, height: h, borderRadius: 1, backgroundColor: color, opacity: i === 3 ? 1 : 0.6 }} />)}
    </View>
  );
}

/** Indicador de directo: ponto que pulsa devagar (parado se o movimento estiver reduzido). */
export function LiveDot({ on }: { on: boolean }) {
  const { theme } = useTheme();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on || isReduced()) { v.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.3, duration: 700, useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on, v]);
  return <Animated.View accessibilityElementsHidden style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: on ? theme.accent : theme.muted, opacity: v }} />;
}
