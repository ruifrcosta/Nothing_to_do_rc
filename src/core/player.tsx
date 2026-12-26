import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { load, save } from './storage';

export type TrackKind = 'radio' | 'track' | 'podcast' | 'book' | 'story';
export type Track = { id: string; title: string; subtitle: string; uri: string; kind: TrackKind; homepage?: string; artwork?: string };

type Ctx = {
  track: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  error: string | null;
  sleepAt: number | null;
  play: (t: Track) => void;
  playQueue: (list: Track[], start?: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seekBy: (s: number) => void;
  stop: () => void;
  setSleep: (minutes: number | null) => void;
};

const noop = () => {};
const PlayerCtx = createContext<Ctx>({
  track: null, queue: [], index: 0, playing: false, buffering: false, position: 0, duration: 0, error: null, sleepAt: null,
  play: noop, playQueue: noop, toggle: noop, next: noop, previous: noop, seekBy: noop, stop: noop, setSleep: noop,
});

/** Histórico de audição, para continuar a ouvir e para recomendações locais. */
export async function getListenHistory() {
  return load<Track[]>('player:history', []);
}

/** Leitor único do NOTHING: rádio, música, podcasts e audiolivros continuam ao mudar de ecrã, com fila e temporizador. */
export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 1000 } as any);
  const status = useAudioPlayerStatus(player);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const track = queue[index] ?? null;
  const lastFinished = useRef(false);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' } as any).catch(() => {});
  }, []);

  const start = useCallback((t: Track) => {
    setError(null);
    try {
      player.replace({ uri: t.uri });
      player.play();
      // Controlos no ecrã bloqueado e reprodução prolongada em segundo plano (Android).
      (player as any).setActiveForLockScreen?.(true, { title: t.title, artist: t.subtitle, artworkUrl: t.artwork });
      getListenHistory().then((h) => save('player:history', [t, ...h.filter((x) => x.id !== t.id)].slice(0, 30)));
    } catch {
      setError('Este endereço não pode ser reproduzido aqui.');
    }
  }, [player]);

  const playQueue = useCallback((list: Track[], first = 0) => {
    if (!list.length) return;
    setQueue(list);
    setIndex(first);
    start(list[first]);
  }, [start]);

  const play = useCallback((t: Track) => playQueue([t], 0), [playQueue]);

  const go = useCallback((i: number) => {
    if (i < 0 || i >= queue.length) return;
    setIndex(i);
    start(queue[i]);
  }, [queue, start]);

  const next = useCallback(() => go(index + 1), [go, index]);
  const previous = useCallback(() => {
    if ((status.currentTime ?? 0) > 5 || index === 0) player.seekTo(0);
    else go(index - 1);
  }, [go, index, player, status.currentTime]);

  // Passa à faixa seguinte quando uma termina.
  useEffect(() => {
    if (status.didJustFinish && !lastFinished.current) {
      lastFinished.current = true;
      if (index + 1 < queue.length) next();
    } else if (!status.didJustFinish) {
      lastFinished.current = false;
    }
  }, [status.didJustFinish, index, queue.length, next]);

  // Temporizador para parar.
  useEffect(() => {
    if (!sleepAt) return;
    const t = setInterval(() => {
      if (Date.now() >= sleepAt) { player.pause(); setSleepAt(null); }
    }, 5000);
    return () => clearInterval(t);
  }, [sleepAt, player]);

  const toggle = () => (status.playing ? player.pause() : player.play());
  const seekBy = (s: number) => player.seekTo(Math.max(0, (status.currentTime ?? 0) + s));
  const stop = () => {
    player.pause();
    try { (player as any).setActiveForLockScreen?.(false); } catch {}
    setQueue([]);
    setIndex(0);
  };
  const setSleep = (m: number | null) => setSleepAt(m ? Date.now() + m * 60000 : null);

  return (
    <PlayerCtx.Provider value={{
      track, queue, index, playing: status.playing, buffering: status.isBuffering, position: status.currentTime ?? 0, duration: status.duration ?? 0,
      error, sleepAt, play, playQueue, toggle, next, previous, seekBy, stop, setSleep,
    }}>
      {children}
    </PlayerCtx.Provider>
  );
}

export const usePlayer = () => useContext(PlayerCtx);
