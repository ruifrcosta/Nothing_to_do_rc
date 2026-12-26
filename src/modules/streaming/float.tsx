import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { T, tap } from '../../ui/kit';
import { isReduced, SPRING } from '../../ui/motion';
import { PauseGlyph, PlayGlyph } from '../audio/ui';

/*
 * Janela de vídeo flutuante dentro do NOTHING: ao sair do filme a tocar, o vídeo continua
 * numa janela pequena que se arrasta para qualquer canto. Tocar abre o filme de novo.
 * O componente FloatingVideo tem de estar montado na raiz da app (junto ao leitor de áudio).
 */

export type FloatItem = { uri: string; title: string; src: string; id: string; position: number };

let current: FloatItem | null = null;
let hosts = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Há uma janela flutuante montada na app? Sem ela, o botão de mini janela não aparece. */
export const floatAvailable = () => hosts > 0;
export function openFloat(item: FloatItem) { if (hosts > 0) { current = item; emit(); } }
export function closeFloat() { if (current) { current = null; emit(); } }
export const useFloatItem = () => useSyncExternalStore(subscribe, () => current, () => current);

const W = 208;
const H = Math.round(W * 9 / 16);
const M = 12;

export function FloatingVideo() {
  useEffect(() => { hosts += 1; emit(); return () => { hosts -= 1; emit(); }; }, []);
  const item = useFloatItem();
  if (!item) return null;
  return <FloatWindow key={`${item.src}:${item.id}`} item={item} />;
}

function FloatWindow({ item }: { item: FloatItem }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [playing, setPlaying] = useState(true);
  const player = useVideoPlayer(item.uri, (p) => {
    try { if (item.position > 1) p.currentTime = item.position; p.play(); } catch {}
  });

  useEffect(() => {
    const sub = player.addListener('playingChange', ({ isPlaying }) => setPlaying(isPlaying));
    const err = player.addListener('statusChange', ({ status }) => { if (status === 'error') closeFloat(); });
    return () => { sub.remove(); err.remove(); };
  }, [player]);

  const maxX = width - W - M;
  const minY = insets.top + M;
  const maxY = height - H - insets.bottom - 96;
  const pos = useRef(new Animated.ValueXY({ x: maxX, y: maxY })).current;
  const start = useRef({ x: maxX, y: maxY });
  const moved = useRef(false);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 6,
    onPanResponderGrant: () => {
      moved.current = true;
      pos.stopAnimation((v) => { start.current = v; });
    },
    onPanResponderMove: (_, g) => pos.setValue({ x: start.current.x + g.dx, y: start.current.y + g.dy }),
    onPanResponderRelease: (_, g) => {
      const x = start.current.x + g.dx + g.vx * 120;
      const y = Math.max(minY, Math.min(maxY, start.current.y + g.dy + g.vy * 120));
      const to = { x: x + W / 2 < width / 2 ? M : maxX, y };
      start.current = to;
      if (isReduced()) pos.setValue(to);
      else Animated.spring(pos, { toValue: to, ...SPRING.flick, useNativeDriver: false }).start();
      setTimeout(() => { moved.current = false; }, 50);
    },
  })).current;

  const expand = () => {
    if (moved.current) return;
    tap();
    let at = item.position;
    try { at = player.currentTime; } catch {}
    closeFloat();
    go('streaming', 'film', { src: item.src, id: item.id, startAt: at });
  };
  const toggle = () => { tap(); try { if (player.playing) player.pause(); else player.play(); } catch {} };

  return (
    <Animated.View {...pan.panHandlers} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transform: pos.getTranslateTransform(), borderRadius: 20, overflow: 'hidden', backgroundColor: '#000', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" />
      <Pressable onPress={expand} accessibilityRole="button" accessibilityLabel={`Abrir ${item.title} em ecrã grande`} style={StyleSheet.absoluteFill} />
      <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }} pointerEvents="box-none">
        <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={playing ? 'Pausa' : 'Continuar'} hitSlop={8}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}>
          {playing ? <PauseGlyph size={13} color="#FFFFFF" /> : <PlayGlyph size={14} color="#FFFFFF" />}
        </Pressable>
        <View style={{ flex: 1 }} pointerEvents="none">
          <T size={12} weight="600" numberOfLines={1} style={{ color: '#FFFFFF' }}>{item.title}</T>
        </View>
        <Pressable onPress={() => { tap(); closeFloat(); }} accessibilityRole="button" accessibilityLabel="Fechar a janela do vídeo" hitSlop={8}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 14, height: 2, backgroundColor: '#FFFFFF', transform: [{ rotate: '45deg' }], position: 'absolute' }} />
          <View style={{ width: 14, height: 2, backgroundColor: '#FFFFFF', transform: [{ rotate: '-45deg' }], position: 'absolute' }} />
        </Pressable>
      </View>
    </Animated.View>
  );
}
