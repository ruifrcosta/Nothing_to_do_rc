import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { hasModule } from '@nothing/core/registry';
import { usePlayerProgress, usePlayerState } from '@nothing/core/player';
import { Glass, IconButton as MpIconButton, T, tap } from '@nothing/ui/componentes';
import { DUR as mpDur, EASE_OUT as mpEase, SPRING as mpSpring, isReduced as mpReduced } from '@nothing/ui/motion';

function MiniProgress({ color }: { color: string }) {
  const { position, duration } = usePlayerProgress();
  if (!(duration > 0)) return null;
  const f = Math.min(1, Math.max(0, position / duration));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 28, right: 28, bottom: 0, height: 2, borderRadius: 1, overflow: 'hidden' }}>
      <View style={{ width: `${f * 100}%`, height: 2, backgroundColor: color }} />
    </View>
  );
}

/**
 * Leitor flutuante, partilhado pelo launcher e pelas apps autónomas: abre o leitor completo ao tocar (se a Música
 * estiver no pacote; senão pausa e continua); fecha com o botão de fechar ou arrastando
 * para baixo ou para o lado (pára e liberta o áudio). Desaparece quando a reprodução termina sem fila
 * e enquanto o leitor completo está aberto.
 */
export function MiniPlayer({ homeOffset = 0 }: { homeOffset?: number }) {
  const p = usePlayerState();
  const { theme } = useTheme();
  const { go, route } = useNav();
  const insets = useSafeAreaInsets();
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const clearRef = useRef(p.clear);
  clearRef.current = p.clear;
  const trackId = p.track?.id;
  useEffect(() => { pan.setValue({ x: 0, y: 0 }); }, [trackId, pan]);
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 || g.dy > 12,
    onPanResponderMove: (_, g) => pan.setValue({ x: g.dx, y: g.dy > 0 ? g.dy : g.dy * 0.2 }),
    onPanResponderRelease: (_, g) => {
      const side = Math.abs(g.dx) > 110 || Math.abs(g.vx) > 0.8;
      const down = g.dy > 60 || g.vy > 0.6;
      if (side || down) {
        tap('select');
        const to = side ? { x: (g.dx + g.vx >= 0 ? 1 : -1) * 600, y: 0 } : { x: 0, y: 220 };
        Animated.timing(pan, { toValue: to, duration: mpReduced() ? 0 : mpDur.exit, easing: mpEase, useNativeDriver: true }).start(() => clearRef.current());
      } else {
        Animated.spring(pan, { toValue: { x: 0, y: 0 }, ...mpSpring.flick, useNativeDriver: true }).start();
      }
    },
    onPanResponderTerminate: () => { Animated.spring(pan, { toValue: { x: 0, y: 0 }, ...mpSpring.ui, useNativeDriver: true }).start(); },
  }), [pan]);
  const fullOpen = route.moduleId === 'audio' && route.screen === 'player';
  if (!p.track || fullOpen) return null;
  const onHome = route.moduleId === null && route.screen === 'home';
  const opacity = Animated.add(pan.x.interpolate({ inputRange: [-320, 0, 320], outputRange: [-1, 0, -1], extrapolate: 'clamp' }), pan.y.interpolate({ inputRange: [0, 160], outputRange: [1, 0], extrapolate: 'clamp' }));
  return (
    <Animated.View {...responder.panHandlers} accessibilityActions={[{ name: 'dismiss', label: 'Fechar o leitor' }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'dismiss') p.clear(); }}
      style={{ position: 'absolute', left: 12, right: 12, bottom: (onHome && homeOffset ? homeOffset : 16) + insets.bottom, maxWidth: 560, alignSelf: 'center', opacity, transform: [{ translateX: pan.x }, { translateY: pan.y }] }}>
      <Glass invert strong outside style={{ borderRadius: 999 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingLeft: 8, paddingRight: 8 }}>
          <Pressable onPress={() => { tap(); if (hasModule('audio')) go('audio', 'player'); else p.toggle(); }} accessibilityRole="button" accessibilityLabel={hasModule('audio') ? `Abrir o leitor: ${p.track.title}` : `${p.playing ? 'Pausa' : 'Continuar'}: ${p.track.title}`} accessibilityHint="Arraste para baixo ou para o lado para fechar"
            style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingLeft: 12, borderRadius: 999, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.playing ? theme.accent : theme.muted }} />
            <View style={{ flex: 1 }}>
              <T size={14} weight="600" numberOfLines={1} style={{ color: theme.onInvert }}>{p.track.title}</T>
              <T size={12} numberOfLines={1} style={{ color: theme.onInvert, opacity: 0.6 }}>{p.buffering ? 'A carregar' : p.error ?? p.track.subtitle}</T>
            </View>
          </Pressable>
          <Pressable onPress={() => { tap(); p.toggle(); }} accessibilityRole="button" accessibilityLabel={p.playing ? 'Pausa' : 'Continuar'} style={({ pressed }) => ({ minWidth: 72, height: 40, borderRadius: 20, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <T size={14} weight="700" style={{ color: theme.accentInk }}>{p.playing ? 'Pausa' : 'Tocar'}</T>
          </Pressable>
          <MpIconButton label="Fechar o leitor" onPress={p.clear} size={40}>
            <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', width: 14, height: 1.5, borderRadius: 1, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }] }} />
              <View style={{ position: 'absolute', width: 14, height: 1.5, borderRadius: 1, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }] }} />
            </View>
          </MpIconButton>
        </View>
        <MiniProgress color={theme.accent} />
      </Glass>
    </Animated.View>
  );
}
