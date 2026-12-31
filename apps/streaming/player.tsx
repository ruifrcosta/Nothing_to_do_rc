import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { isPictureInPictureSupported, useVideoPlayer, VideoView, type SubtitleTrack, type AudioTrack, type VideoPlayer } from 'expo-video';
import { useTheme } from '@nothing/core/theme';
import { Dot, Sheet, T, tap, MEDIA } from '@nothing/ui/componentes';
import { DUR, EASE_OUT, isReduced } from '@nothing/ui/motion';
import { fmt, MediaRow, PauseGlyph, PlayGlyph } from '@nothing/services/media/audioUi';

/*
 * Leitor de vídeo do NOTHING sobre o expo-video, com controlos próprios:
 * tocar e pausar, 10 s para trás e para a frente (também com dois toques em cada metade),
 * barra com a parte já carregada, velocidade, legendas e faixas de áudio quando existem,
 * bloqueio dos controlos, ecrã inteiro na horizontal e imagem flutuante (picture-in-picture).
 */

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const HIDE_MS = 3000;
const DOUBLE_MS = 280;
const speedLabel = (s: number) => `${String(s).replace('.', ',')}x`;

export type VideoHandle = { player: VideoPlayer; currentTime: () => number; playing: () => boolean };

type Props = {
  uri: string;
  title: string;
  startAt?: number;
  onError?: () => void;
  onReady?: () => void;
  /** Mostra o botão para continuar numa janela pequena dentro da app. */
  onMini?: () => void;
};

/** Ícone de ecrã inteiro: quatro cantos com linhas finas. */
function FullGlyph({ color }: { color: string }) {
  const c = { position: 'absolute' as const, width: 6, height: 6, borderColor: color };
  return (
    <View style={{ width: 16, height: 16 }}>
      <View style={[c, { left: 0, top: 0, borderLeftWidth: 2, borderTopWidth: 2 }]} />
      <View style={[c, { right: 0, top: 0, borderRightWidth: 2, borderTopWidth: 2 }]} />
      <View style={[c, { left: 0, bottom: 0, borderLeftWidth: 2, borderBottomWidth: 2 }]} />
      <View style={[c, { right: 0, bottom: 0, borderRightWidth: 2, borderBottomWidth: 2 }]} />
    </View>
  );
}

/** Ícone de imagem flutuante: rectângulo com outro pequeno no canto. */
function PipGlyph({ color }: { color: string }) {
  return (
    <View style={{ width: 18, height: 14, borderRadius: 3, borderWidth: 2, borderColor: color }}>
      <View style={{ position: 'absolute', right: 1, bottom: 1, width: 7, height: 5, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

function LockGlyph({ color, open }: { color: string; open?: boolean }) {
  return (
    <View style={{ width: 14, height: 16, alignItems: 'center' }}>
      <View style={{ width: 9, height: 8, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderWidth: 2, borderBottomWidth: 0, borderColor: color, marginLeft: open ? 6 : 0 }} />
      <View style={{ width: 14, height: 9, borderRadius: 2, backgroundColor: color }} />
    </View>
  );
}

function CtrlButton({ label, onPress, children, size = 40 }: { label: string; onPress: () => void; children: React.ReactNode; size?: number }) {
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => ({ minWidth: size, height: size, paddingHorizontal: 8, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {children}
    </Pressable>
  );
}

export const VideoPlayerView = forwardRef<VideoHandle, Props>(function VideoPlayerView({ uri, title, startAt = 0, onError, onReady, onMini }, ref) {
  const { theme } = useTheme();
  const view = useRef<VideoView>(null);
  const player = useVideoPlayer({ uri, metadata: { title } }, (p) => {
    p.timeUpdateEventInterval = 0.5;
    p.showNowPlayingNotification = true;
    p.staysActiveInBackground = true;
    p.play();
  });
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loading, setLoading] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [subs, setSubs] = useState<SubtitleTrack[]>([]);
  const [sub, setSub] = useState<SubtitleTrack | null>(null);
  const [audios, setAudios] = useState<AudioTrack[]>([]);
  const [tracksOpen, setTracksOpen] = useState(false);
  const [shown, setShown] = useState(true);
  const [locked, setLocked] = useState(false);
  const [flash, setFlash] = useState<{ side: 'l' | 'r'; n: number } | null>(null);
  const [w, setW] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef<{ at: number; side: 'l' | 'r' } | null>(null);
  const started = useRef(false);
  const startRef = useRef(startAt);
  startRef.current = startAt;
  const jumped = useRef(false);
  const pip = (() => { try { return isPictureInPictureSupported(); } catch { return false; } })();
  const isFull = useRef(false);
  const { width: winW, height: winH } = useWindowDimensions();
  const landscape = winW > winH;

  useImperativeHandle(ref, () => ({
    player,
    currentTime: () => { try { return player.currentTime; } catch { return 0; } },
    playing: () => { try { return player.playing; } catch { return false; } },
  }), [player]);

  // Eventos do leitor.
  useEffect(() => {
    const subs$ = [
      player.addListener('playingChange', ({ isPlaying }) => setPlaying(isPlaying)),
      player.addListener('timeUpdate', ({ currentTime, bufferedPosition }) => { setTime(currentTime); setBuffered(bufferedPosition); }),
      player.addListener('statusChange', ({ status }) => {
        setLoading(status === 'loading');
        if (status === 'readyToPlay') {
          try { setDuration(player.duration); } catch {}
          if (!started.current) {
            started.current = true;
            const at = startRef.current;
            try { if (at > 5 && (!player.duration || at < player.duration - 20)) { player.currentTime = at; jumped.current = true; } } catch {}
            onReady?.();
          }
        }
        if (status === 'error') onError?.();
      }),
      player.addListener('sourceLoad', ({ duration: d, availableSubtitleTracks, availableAudioTracks }) => {
        if (d) setDuration(d);
        setSubs(availableSubtitleTracks ?? []);
        setAudios(availableAudioTracks ?? []);
      }),
      player.addListener('availableSubtitleTracksChange', ({ availableSubtitleTracks }) => setSubs(availableSubtitleTracks ?? [])),
      player.addListener('subtitleTrackChange', ({ subtitleTrack }) => setSub(subtitleTrack ?? null)),
    ];
    return () => subs$.forEach((s) => s.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);

  // A posição guardada pode chegar depois de o vídeo estar pronto: salta para ela uma vez.
  useEffect(() => {
    if (!started.current || jumped.current || startAt <= 5) return;
    jumped.current = true;
    try { if (player.currentTime < 5 && (!player.duration || startAt < player.duration - 20)) player.currentTime = startAt; } catch {}
  }, [startAt, player]);

  // Mostra ou esconde os controlos com uma passagem curta.
  useEffect(() => {
    if (isReduced()) { fade.setValue(shown ? 1 : 0); return; }
    Animated.timing(fade, { toValue: shown ? 1 : 0, duration: shown ? DUR.enter : DUR.exit, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [shown, fade]);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => { if (drag == null) setShown(false); }, HIDE_MS);
  }, [drag]);

  useEffect(() => {
    if (shown && playing && !tracksOpen) scheduleHide();
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, [shown, playing, tracksOpen, scheduleHide]);

  useEffect(() => () => { if (tapTimer.current) clearTimeout(tapTimer.current); }, []);

  const toggle = () => { try { if (player.playing) player.pause(); else player.play(); } catch {} };
  const seekBy = (s: number) => { try { player.seekBy(s); } catch {} };
  const seekTo = (frac: number) => { try { if (duration > 0) player.currentTime = Math.max(0, Math.min(duration - 1, frac * duration)); } catch {} };

  const onSurface = (x: number) => {
    const side: 'l' | 'r' = x < w / 2 ? 'l' : 'r';
    const now = Date.now();
    const prev = lastTap.current;
    if (!locked && prev && prev.side === side && now - prev.at < DOUBLE_MS) {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      lastTap.current = { at: now, side };
      seekBy(side === 'l' ? -10 : 10);
      tap('select');
      setFlash((f) => ({ side, n: f && f.side === side ? f.n + 1 : 1 }));
      setTimeout(() => setFlash(null), 700);
      return;
    }
    lastTap.current = { at: now, side };
    if (tapTimer.current) clearTimeout(tapTimer.current);
    tapTimer.current = setTimeout(() => setShown((v) => !v), DOUBLE_MS);
  };

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    try { player.playbackRate = next; } catch {}
  };
  const fullscreen = () => { try { view.current?.enterFullscreen().catch(() => {}); } catch {} };

  // Num aparelho que roda, virar para a horizontal com o vídeo a tocar abre o ecrã inteiro.
  const wasLandscape = useRef(landscape);
  useEffect(() => {
    if (landscape && !wasLandscape.current && !isFull.current && playing) fullscreen();
    wasLandscape.current = landscape;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landscape]);
  const floatOut = () => { try { view.current?.startPictureInPicture().catch(() => {}); } catch {} };
  const pickSub = (t: SubtitleTrack | null) => { try { player.subtitleTrack = t; setSub(t); } catch {} setTracksOpen(false); };
  const pickAudio = (t: AudioTrack) => { try { player.audioTrack = t; } catch {} setTracksOpen(false); };

  const at = (x: number) => Math.max(0, Math.min(1, x / (w || 1)));
  const frac = drag ?? (duration ? Math.min(1, time / duration) : 0);
  const bufFrac = duration ? Math.min(1, buffered / duration) : 0;
  const white = MEDIA.texto;

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: MEDIA.fundo, aspectRatio: 16 / 9 }}>
      <VideoView ref={view} player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain"
        allowsPictureInPicture={pip} startsPictureInPictureAutomatically={pip} fullscreenOptions={{ enable: true, orientation: 'landscape' }}
        onFullscreenEnter={() => { isFull.current = true; }} onFullscreenExit={() => { isFull.current = false; }} />

      <Pressable style={StyleSheet.absoluteFill} onPress={(e) => onSurface(e.nativeEvent.locationX)} accessibilityLabel={shown ? 'Esconder os controlos' : 'Mostrar os controlos'}
        accessibilityHint="Dois toques à esquerda recuam 10 segundos, à direita avançam 10 segundos" />

      {flash && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, [flash.side === 'l' ? 'left' : 'right']: 0, width: '40%', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' }}>
          <T size={15} weight="700" style={{ color: white }}>{`${flash.side === 'l' ? '-' : '+'}${flash.n * 10} s`}</T>
        </View>
      )}

      {locked ? (
        shown && (
          <View style={{ position: 'absolute', top: 10, right: 10 }}>
            <CtrlButton label="Desbloquear os controlos" onPress={() => { setLocked(false); setShown(true); }}><LockGlyph color={white} open={false} /></CtrlButton>
          </View>
        )
      ) : (
        <Animated.View pointerEvents={shown ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, { opacity: fade, backgroundColor: 'rgba(0,0,0,0.25)' }]}>
          {/* topo */}
          <View style={{ position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }} pointerEvents="box-none">
            <CtrlButton label="Bloquear os controlos" onPress={() => { setLocked(true); setShown(false); }}><LockGlyph color={white} open /></CtrlButton>
            {(subs.length > 0 || audios.length > 1) && (
              <CtrlButton label="Legendas e áudio" onPress={() => setTracksOpen(true)}><T size={12} weight="700" style={{ color: white }}>Legendas</T></CtrlButton>
            )}
            <CtrlButton label={`Velocidade ${speedLabel(speed)}. Tocar para mudar`} onPress={cycleSpeed}><T size={12} weight="700" style={{ color: white }}>{speedLabel(speed)}</T></CtrlButton>
          </View>

          {/* centro */}
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 }} pointerEvents="box-none">
            <CtrlButton label="Recuar 10 segundos" onPress={() => seekBy(-10)} size={48}><T size={14} weight="700" style={{ color: white }}>-10</T></CtrlButton>
            <Pressable onPress={() => { tap(); toggle(); }} accessibilityRole="button" accessibilityLabel={playing ? 'Pausa' : 'Tocar'} hitSlop={8}
              style={({ pressed }) => ({ width: 64, height: 64, borderRadius: 32, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              {playing ? <PauseGlyph size={22} color={white} /> : <PlayGlyph size={24} color={white} />}
            </Pressable>
            <CtrlButton label="Avançar 10 segundos" onPress={() => seekBy(10)} size={48}><T size={14} weight="700" style={{ color: white }}>+10</T></CtrlButton>
          </View>

          {/* fundo: barra e botões */}
          <View style={{ position: 'absolute', left: 12, right: 12, bottom: 8, gap: 2 }} pointerEvents="box-none">
            <View
              onStartShouldSetResponder={() => duration > 0}
              onMoveShouldSetResponder={() => duration > 0}
              onResponderTerminationRequest={() => false}
              onResponderGrant={(e) => setDrag(at(e.nativeEvent.locationX))}
              onResponderMove={(e) => setDrag(at(e.nativeEvent.locationX))}
              onResponderRelease={() => { if (drag != null) { tap('select'); seekTo(drag); } setDrag(null); scheduleHide(); }}
              accessible accessibilityRole="adjustable" accessibilityLabel="Posição no vídeo"
              accessibilityValue={{ text: `${fmt(time)} de ${fmt(duration)}` }}
              accessibilityActions={[{ name: 'increment', label: 'Avançar 10 segundos' }, { name: 'decrement', label: 'Recuar 10 segundos' }]}
              onAccessibilityAction={(e) => seekBy(e.nativeEvent.actionName === 'increment' ? 10 : -10)}
              style={{ height: 28, justifyContent: 'center' }}>
              <View pointerEvents="none" style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' }}>
                <View style={{ position: 'absolute', width: `${bufFrac * 100}%`, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.5)' }} />
                <View style={{ width: `${frac * 100}%`, height: 3, borderRadius: 2, backgroundColor: theme.accent }} />
              </View>
              <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, frac * (w - 24) - (drag != null ? 8 : 5)), width: drag != null ? 16 : 10, height: drag != null ? 16 : 10, borderRadius: 8, backgroundColor: theme.accent }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} pointerEvents="box-none">
              <T size={12} style={{ color: white, flex: 1 }}>{`${fmt(drag != null ? drag * duration : time)} / ${fmt(duration)}`}</T>
              {!!onMini && <CtrlButton label="Continuar numa janela pequena na app" onPress={onMini}><T size={12} weight="700" style={{ color: white }}>Janela</T></CtrlButton>}
              {pip && <CtrlButton label="Flutuar: imagem sobre outras apps" onPress={floatOut}><PipGlyph color={white} /></CtrlButton>}
              <CtrlButton label="Ecrã inteiro na horizontal" onPress={fullscreen}><FullGlyph color={white} /></CtrlButton>
            </View>
          </View>
        </Animated.View>
      )}

      {loading && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 52, alignItems: 'center' }}>
          <T size={13} style={{ color: white, opacity: 0.85 }}>A carregar</T>
        </View>
      )}

      <Sheet visible={tracksOpen} onClose={() => setTracksOpen(false)}>
        <Dot size={22}>Legendas e áudio</Dot>
        {subs.length > 0 && (
          <View>
            <MediaRow title="Sem legendas" active={!sub} onPress={() => pickSub(null)} last={false} />
            {subs.map((t, i) => <MediaRow key={`${t.id ?? t.language}-${i}`} title={t.label || t.language || `Legenda ${i + 1}`} subtitle={t.language} active={sub?.language === t.language && sub?.label === t.label} onPress={() => pickSub(t)} last={i === subs.length - 1} />)}
          </View>
        )}
        {audios.length > 1 && (
          <View>
            <T size={14} muted weight="600">Faixa de áudio</T>
            {audios.map((t, i) => <MediaRow key={`${t.id ?? t.language}-${i}`} title={t.label || t.language || `Áudio ${i + 1}`} onPress={() => pickAudio(t)} last={i === audios.length - 1} />)}
          </View>
        )}
      </Sheet>
    </View>
  );
});
