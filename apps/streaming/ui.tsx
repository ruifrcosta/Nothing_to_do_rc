import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, FlatList, Image, Platform, Pressable, StyleSheet, View, useWindowDimensions, type ListRenderItem } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Dot, DotArt, T, tap, MEDIA } from '@nothing/ui/componentes';
import { DUR, EASE_OUT, isReduced } from '@nothing/ui/motion';
import { PlayGlyph } from '@nothing/services/media/audioUi';
import type { Person } from './sources';

/*
 * Peças visuais dos Filmes e séries: herói em carrossel, filas horizontais de capas,
 * fundo largo das fichas e elenco. Monocromático, um só destaque, linhas finas.
 */

export type Tile = { key: string; title: string; subtitle?: string; image?: string; progress?: number; badge?: string; onPress: () => void; onLongPress?: () => void };

const POSTER_W = 116;
const POSTER_H = Math.round(POSTER_W * 1.5);
const WIDE_W = 220;
const WIDE_H = Math.round(WIDE_W * 9 / 16);
const GAP = 12;
/** Margem lateral do Screen: as filas vão de ponta a ponta e alinham o primeiro item com o texto. */
export const SIDE = 20;

/** Imagem com recurso em pontos; redimensionada no Android para poupar memória em listas grandes. */
export function Art({ uri, seed, width, height, radius = 16 }: { uri?: string; seed: string; width: number | '100%'; height: number; radius?: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const src = uri?.replace(/^http:\/\//, 'https://');
  if (!src || failed === src) {
    return (
      <View style={{ width, height, borderRadius: radius, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <DotArt seed={seed} size={Math.min(typeof width === 'number' ? width : height, height)} dots={height > 140 ? 9 : 6} />
      </View>
    );
  }
  return (
    <Image source={{ uri: src }} onError={() => setFailed(src)} resizeMode="cover" resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
      fadeDuration={isReduced() ? 0 : 160} accessibilityIgnoresInvertColors style={{ width, height, borderRadius: radius, backgroundColor: theme.card }} />
  );
}

/** Barra fina de progresso por baixo de uma capa. */
export function ProgressLine({ value }: { value: number }) {
  const { theme } = useTheme();
  if (!value) return null;
  return (
    <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden' }} accessibilityElementsHidden>
      <View style={{ width: `${Math.round(value * 100)}%`, height: 3, backgroundColor: theme.accent }} />
    </View>
  );
}

const TileView = memo(function TileView({ t, wide }: { t: Tile; wide: boolean }) {
  const { theme } = useTheme();
  const w = wide ? WIDE_W : POSTER_W;
  const h = wide ? WIDE_H : POSTER_H;
  return (
    <Pressable onPress={() => { tap(); t.onPress(); }} onLongPress={t.onLongPress ? () => { tap('warn'); t.onLongPress?.(); } : undefined}
      accessibilityRole="button" accessibilityLabel={[t.title, t.subtitle, t.progress ? `visto ${Math.round(t.progress * 100)} por cento` : ''].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ width: w, gap: 8, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View>
        <Art uri={t.image} seed={t.title} width={w} height={h} />
        {!!t.badge && (
          <View style={{ position: 'absolute', left: 8, top: 8, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: theme.invert }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
            <T size={11} weight="700" style={{ color: theme.onInvert }}>{t.badge}</T>
          </View>
        )}
      </View>
      {t.progress ? <ProgressLine value={t.progress} /> : null}
      <View style={{ gap: 2 }}>
        <T size={14} weight="600" numberOfLines={2}>{t.title}</T>
        {!!t.subtitle && <T size={12} muted numberOfLines={1}>{t.subtitle}</T>}
      </View>
    </Pressable>
  );
});

function SkeletonRow({ wide }: { wide: boolean }) {
  const { theme } = useTheme();
  const w = wide ? WIDE_W : POSTER_W;
  const h = wide ? WIDE_H : POSTER_H;
  return (
    <View style={{ flexDirection: 'row', gap: GAP, marginHorizontal: -SIDE, paddingHorizontal: SIDE, overflow: 'hidden' }} accessibilityLabel="A carregar">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ width: w, gap: 8 }}>
          <View style={{ width: w, height: h, borderRadius: 16, backgroundColor: theme.card }} />
          <View style={{ width: w * 0.8, height: 12, borderRadius: 6, backgroundColor: theme.card }} />
        </View>
      ))}
    </View>
  );
}

/** Fila horizontal de capas com título. Lista virtualizada com medida fixa (getItemLayout). */
export function PosterRow({ title, tiles, wide = false, loading, error, onRetry, hint }: {
  title: string; tiles: Tile[]; wide?: boolean; loading?: boolean; error?: string | null; onRetry?: () => void; hint?: string;
}) {
  const { theme } = useTheme();
  const step = (wide ? WIDE_W : POSTER_W) + GAP;
  const render = useCallback<ListRenderItem<Tile>>(({ item }) => <TileView t={item} wide={wide} />, [wide]);
  const layout = useCallback((_: ArrayLike<Tile> | null | undefined, index: number) => ({ length: step, offset: SIDE + step * index, index }), [step]);
  if (!loading && !tiles.length && !error) return null;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }} accessibilityRole="header">
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
        <T size={17} weight="700" style={{ flex: 1, letterSpacing: -0.2 }} numberOfLines={1}>{title}</T>
      </View>
      {!!hint && <T size={13} muted>{hint}</T>}
      {loading && !tiles.length ? <SkeletonRow wide={wide} /> : error && !tiles.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }} accessibilityLiveRegion="polite">
          <T size="apoio" muted style={{ flex: 1 }} numberOfLines={2}>{String(error).replace(/\s*(Tente de novo|Verifique a internet)\.?\s*$/i, '').trim() || 'A fonte não respondeu.'}</T>
          {!!onRetry && <Button kind="ghost" size="s" label="Tentar de novo" onPress={onRetry} />}
        </View>
      ) : (
        <FlatList
          horizontal
          data={tiles}
          keyExtractor={(t) => t.key}
          renderItem={render}
          getItemLayout={layout}
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -SIDE }}
          contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          decelerationRate="fast"
          snapToInterval={step}
          snapToAlignment="start"
        />
      )}
    </View>
  );
}

export type Slide = { key: string; title: string; label: string; meta?: string; image?: string; onPress: () => void; onPlay?: () => void };

/** Herói em carrossel: imagem larga, etiqueta com ponto, título em pontos e botão Ver. Avança sozinho a cada 7 s. */
export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 760) - SIDE * 2;
  const h = Math.round(w * 9 / 16);
  const list = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const touching = useRef(false);
  const at = useRef(0);
  const count = slides.length;

  useEffect(() => {
    slides.slice(0, 3).forEach((s) => { if (s.image) Image.prefetch(s.image).catch(() => {}); });
  }, [slides]);

  useEffect(() => {
    if (count < 2 || isReduced()) return;
    const t = setInterval(() => {
      if (touching.current) return;
      const next = (at.current + 1) % count;
      at.current = next;
      setIndex(next);
      try { list.current?.scrollToIndex({ index: next, animated: true }); } catch {}
    }, 7000);
    return () => clearInterval(t);
  }, [count]);

  if (!count) return null;
  return (
    <View style={{ gap: 12 }}>
      <FlatList
        ref={list}
        horizontal
        data={slides}
        keyExtractor={(s) => s.key}
        showsHorizontalScrollIndicator={false}
        snapToInterval={w + GAP}
        decelerationRate="fast"
        style={{ marginHorizontal: -SIDE }}
        contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}
        getItemLayout={(_, i) => ({ length: w + GAP, offset: SIDE + (w + GAP) * i, index: i })}
        onScrollBeginDrag={() => { touching.current = true; }}
        onMomentumScrollEnd={(e) => { touching.current = false; at.current = Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / (w + GAP)))); setIndex(at.current); }}
        onScrollToIndexFailed={() => {}}
        initialNumToRender={2}
        windowSize={3}
        renderItem={({ item }) => (
          <Pressable onPress={() => { tap(); item.onPress(); }} accessibilityRole="button" accessibilityLabel={`${item.label}: ${item.title}. Abrir`}
            style={({ pressed }) => ({ width: w, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <Art uri={item.image} seed={item.title} width={w} height={h} radius={24} />
            <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 8, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, backgroundColor: 'rgba(0,0,0,0.55)' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
                <T size={12} weight="700" style={{ color: MEDIA.texto, opacity: 0.9 }} numberOfLines={1}>{item.label}</T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Dot size={24} numberOfLines={2} color={MEDIA.texto} style={{ letterSpacing: 0 }}>{item.title}</Dot>
                  {!!item.meta && <T size={13} style={{ color: MEDIA.texto, opacity: 0.8 }} numberOfLines={1}>{item.meta}</T>}
                </View>
                {!!item.onPlay && (
                  <Pressable onPress={() => { tap(); item.onPlay?.(); }} accessibilityRole="button" accessibilityLabel={`Ver ${item.title}`} hitSlop={8}
                    style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                    <PlayGlyph size={20} color={theme.accentInk} />
                  </Pressable>
                )}
              </View>
            </View>
          </Pressable>
        )}
      />
      {count > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityLabel={`Destaque ${index + 1} de ${count}`}>
          {slides.map((s, i) => <View key={s.key} style={{ width: i === index ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? theme.accent : theme.line }} />)}
        </View>
      )}
    </View>
  );
}

/** Fundo largo de uma ficha, com o conteúdo por baixo. Entra com uma passagem curta. */
export function Backdrop({ uri, seed, children }: { uri?: string; seed: string; children?: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const w = Math.min(width, 760) - SIDE * 2;
  const h = Math.round(w * 9 / 16);
  const fade = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;
  useEffect(() => {
    if (isReduced()) return;
    Animated.timing(fade, { toValue: 1, duration: DUR.enter, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [fade]);
  return (
    <Animated.View style={{ opacity: fade, transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) }] }}>
      <Art uri={uri} seed={seed} width={w} height={h} radius={24} />
      {children ? <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="box-none">{children}</View> : null}
    </Animated.View>
  );
}

/** Botão grande de tocar ao centro do fundo. */
export function BigPlay({ label, onPress }: { label: string; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={10}
      style={({ pressed }) => ({ width: 72, height: 72, borderRadius: 36, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <PlayGlyph size={26} color={theme.accentInk} />
    </Pressable>
  );
}

/** Elenco numa fila horizontal: foto redonda, nome e papel. */
export function CastRow({ people }: { people: Person[] }) {
  if (!people.length) return null;
  return (
    <FlatList
      horizontal
      data={people}
      keyExtractor={(p, i) => `${p.name}-${i}`}
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -SIDE }}
      contentContainerStyle={{ paddingHorizontal: SIDE, gap: 16 }}
      getItemLayout={(_, i) => ({ length: 86, offset: SIDE + 86 * i, index: i })}
      renderItem={({ item }) => (
        <View style={{ width: 72, gap: 8, alignItems: 'center' }} accessible accessibilityLabel={[item.name, item.role].filter(Boolean).join(', ')}>
          <Art uri={item.photo} seed={item.name} width={64} height={64} radius={32} />
          <T size={12} weight="600" numberOfLines={2} style={{ textAlign: 'center' }}>{item.name}</T>
          {!!item.role && <T size={11} muted numberOfLines={1} style={{ textAlign: 'center' }}>{item.role}</T>}
        </View>
      )}
    />
  );
}
