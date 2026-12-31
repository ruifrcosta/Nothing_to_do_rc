import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { WebView as RNWebView } from 'react-native-webview';
import { EMBED_ORIGIN, parseYouTube, youtubeEmbed, youtubeHtml } from '@nothing/core/openInside';
import { useNav, useRootApp } from '@nothing/core/nav';
import { frontRoot } from '@nothing/core/tasks';
import { useTheme } from '@nothing/core/theme';
import { T, tap, MEDIA } from '@nothing/ui/componentes';
import { isReduced, SPRING } from '@nothing/ui/motion';
import { PauseGlyph, PlayGlyph } from './audioUi';
import { viewerModule } from '../web/viewer';
import { hasModule } from '@nothing/core/registry';

/*
 * Janela de vídeo flutuante dentro do NOTHING: ao sair do filme a tocar, o vídeo continua
 * numa janela pequena que se arrasta para qualquer canto. Tocar abre o filme de novo.
 * O componente FloatingVideo tem de estar montado na raiz da app (junto ao leitor de áudio).
 */

export type FloatItem = {
  uri: string; title: string; src: string; id: string; position: number;
  /** Vídeo ou emissão do YouTube: toca no leitor incorporado oficial em vez do expo-video. */
  youtube?: { videoId?: string; channelId?: string; embed: string };
};

const WebView = RNWebView as unknown as React.ComponentType<any>;

let current: FloatItem | null = null;
/** Superfície onde a janela foi aberta (launcher ou app na sua tarefa própria): só ela a mostra, nunca duas a tocar. */
let currentRoot: string | null = null;
let hosts = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Há uma janela flutuante montada na app? Sem ela, o botão de mini janela não aparece. */
export const floatAvailable = () => hosts > 0;
export function openFloat(item: FloatItem) { if (hosts > 0) { current = item; currentRoot = frontRoot(); emit(); } }
export function closeFloat() { if (current) { current = null; emit(); } }
export const useFloatItem = () => useSyncExternalStore(subscribe, () => current, () => current);

const W = 208;
const H = Math.round(W * 9 / 16);
const M = 12;

export function FloatingVideo() {
  useEffect(() => { hosts += 1; emit(); return () => { hosts -= 1; emit(); }; }, []);
  const item = useFloatItem();
  const root = useRootApp();
  if (!item || root !== currentRoot) return null;
  if (item.youtube) return <FloatYouTube key={`${item.src}:${item.id}`} item={item} yt={item.youtube} />;
  return <FloatWindow key={`${item.src}:${item.id}`} item={item} />;
}

function FloatWindow({ item }: { item: FloatItem }) {
  const { go } = useNav();
  const [playing, setPlaying] = useState(true);
  const player = useVideoPlayer(item.uri, (p) => {
    try { if (item.position > 1) p.currentTime = item.position; p.play(); } catch {}
  });

  useEffect(() => {
    const sub = player.addListener('playingChange', ({ isPlaying }) => setPlaying(isPlaying));
    const err = player.addListener('statusChange', ({ status }) => { if (status === 'error') closeFloat(); });
    return () => { sub.remove(); err.remove(); };
  }, [player]);

  // Sem a app Filmes no pacote (app autónoma), a mini janela não tem ecrã grande para onde voltar: fica aberta.
  const canExpand = hasModule('streaming');
  const expand = () => {
    if (!canExpand) return;
    let at = item.position;
    try { at = player.currentTime; } catch {}
    closeFloat();
    if (hasModule('streaming')) go('streaming', 'film', { src: item.src, id: item.id, startAt: at });
  };
  const toggle = () => { try { if (player.playing) player.pause(); else player.play(); } catch {} };

  return (
    <FloatShell title={item.title} playing={playing} onExpand={expand} onToggle={toggle}>
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" />
    </FloatShell>
  );
}

/** Mini janela do YouTube: o mesmo leitor incorporado oficial, sem extrair o vídeo. */
function FloatYouTube({ item, yt }: { item: FloatItem; yt: NonNullable<FloatItem['youtube']> }) {
  const { go } = useNav();
  const [playing, setPlaying] = useState(true);
  const web = useRef<{ injectJavaScript(js: string): void } | null>(null);
  const time = useRef(item.position);
  const html = useMemo(() => {
    const ref = yt.videoId ? { type: 'video' as const, id: yt.videoId, start: 0 } : yt.channelId ? { type: 'channel' as const, id: yt.channelId } : parseYouTube(yt.embed);
    const embed = ref ? youtubeEmbed(ref, { autoplay: true, start: item.position }) : null;
    return embed ? youtubeHtml(embed) : null;
  }, [yt.videoId, yt.channelId, yt.embed, item.position]);
  if (!html) return null;

  const onMessage = (raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.type === 'time' && Number.isFinite(m.t)) time.current = m.t;
    else if (m?.type === 'state') { if (m.s === 1) setPlaying(true); else if (m.s === 2 || m.s === 0) setPlaying(false); }
    else if (m?.type === 'error') closeFloat();
  };
  const expand = () => {
    closeFloat();
    go(viewerModule(), 'video', { videoId: yt.videoId, channelId: yt.channelId, embed: yt.embed, title: item.title, start: Math.floor(time.current) });
  };
  const toggle = () => {
    web.current?.injectJavaScript(`window.nothingCmd&&window.nothingCmd('${playing ? 'pauseVideo' : 'playVideo'}');true;`);
    setPlaying(!playing);
  };

  return (
    <FloatShell title={item.title} playing={playing} onExpand={expand} onToggle={toggle}>
      <WebView
        ref={(r: { injectJavaScript(js: string): void } | null) => { web.current = r; }}
        source={{ html, baseUrl: EMBED_ORIGIN }}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={(r: { url: string; isTopFrame?: boolean }) => r.isTopFrame === false || /^about:/i.test(r.url) || r.url.startsWith(EMBED_ORIGIN)}
        onMessage={(e: { nativeEvent: { data: string } }) => onMessage(e.nativeEvent.data)}
        onRenderProcessGone={() => closeFloat()}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        scrollEnabled={false}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: MEDIA.fundo }]}
      />
    </FloatShell>
  );
}

/** Moldura arrastável comum às duas janelas: tocar abre em grande, botões de pausa e fechar. */
function FloatShell({ title, playing, onExpand, onToggle, children }: { title: string; playing: boolean; onExpand: () => void; onToggle: () => void; children: React.ReactNode }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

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
    onExpand();
  };
  const toggle = () => { tap(); onToggle(); };

  return (
    <Animated.View {...pan.panHandlers} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transform: pos.getTranslateTransform(), borderRadius: 20, overflow: 'hidden', backgroundColor: MEDIA.fundo, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      {children}
      <Pressable onPress={expand} accessibilityRole="button" accessibilityLabel={`Abrir ${title} em ecrã grande`} style={StyleSheet.absoluteFill} />
      <View style={{ position: 'absolute', left: 8, right: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }} pointerEvents="box-none">
        <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={playing ? 'Pausa' : 'Continuar'} hitSlop={8}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}>
          {playing ? <PauseGlyph size={13} color={theme.accentInk} /> : <PlayGlyph size={14} color={theme.accentInk} />}
        </Pressable>
        <View style={{ flex: 1 }} pointerEvents="none">
          <T size={12} weight="600" numberOfLines={1} style={{ color: MEDIA.texto }}>{title}</T>
        </View>
        <Pressable onPress={() => { tap(); closeFloat(); }} accessibilityRole="button" accessibilityLabel="Fechar a janela do vídeo" hitSlop={8}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 14, height: 2, backgroundColor: MEDIA.texto, transform: [{ rotate: '45deg' }], position: 'absolute' }} />
          <View style={{ width: 14, height: 2, backgroundColor: MEDIA.texto, transform: [{ rotate: '-45deg' }], position: 'absolute' }} />
        </Pressable>
      </View>
    </Animated.View>
  );
}
