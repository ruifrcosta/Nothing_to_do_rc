import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { load, save } from './storage';

export type TrackKind = 'radio' | 'track' | 'podcast' | 'book' | 'story';
export type Track = { id: string; title: string; subtitle: string; uri: string; kind: TrackKind; homepage?: string; artwork?: string; artistId?: string };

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
  seekTo: (s: number) => void;
  stop: () => void;
  setSleep: (minutes: number | null) => void;
};

const noop = () => {};
const PlayerCtx = createContext<Ctx>({
  track: null, queue: [], index: 0, playing: false, buffering: false, position: 0, duration: 0, error: null, sleepAt: null,
  play: noop, playQueue: noop, toggle: noop, next: noop, previous: noop, seekBy: noop, seekTo: noop, stop: noop, setSleep: noop,
});

/** Histórico de audição, para continuar a ouvir e para recomendações locais. */
export async function getListenHistory() {
  return load<Track[]>('player:history', []);
}

/** Faixas longas (podcasts, audiolivros) guardam a posição para retomar onde ficaram. */
const LONG_TRACK = 5 * 60;
const MAX_POSITIONS = 200;
type Positions = Record<string, number>;

/** Posições guardadas, por id de faixa, em segundos. */
export async function getSavedPositions() {
  return load<Positions>('player:pos', {});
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

  // Posição de reprodução: mapa em memória, gravado a cada 10 s e ao mudar de faixa.
  const positions = useRef<Positions>({});
  const pendingResume = useRef<string | null>(null);
  const live = useRef({ track: null as Track | null, position: 0, duration: 0 });
  live.current = { track, position: status.currentTime ?? 0, duration: status.duration ?? 0 };

  useEffect(() => {
    getSavedPositions().then((saved) => { positions.current = { ...saved, ...positions.current }; });
  }, []);

  const writePosition = useCallback((id: string, pos: number | null) => {
    const next = { ...positions.current };
    delete next[id];
    if (pos != null) next[id] = Math.floor(pos);
    const keys = Object.keys(next);
    if (keys.length > MAX_POSITIONS) keys.slice(0, keys.length - MAX_POSITIONS).forEach((k) => delete next[k]);
    positions.current = next;
    save('player:pos', next);
  }, []);

  /** Grava a posição da faixa actual, se for longa; perto do fim conta como ouvida. */
  const rememberPosition = useCallback(() => {
    const { track: t, position, duration } = live.current;
    if (!t || t.kind === 'radio' || duration <= LONG_TRACK || position < 5) return;
    writePosition(t.id, position >= duration - 10 ? null : position);
  }, [writePosition]);

  useEffect(() => {
    const t = setInterval(() => { if (status.playing) rememberPosition(); }, 10000);
    return () => clearInterval(t);
  }, [rememberPosition, status.playing]);

  // Retoma onde ficou quando a faixa já está carregada e se sabe a duração.
  useEffect(() => {
    // Espera pela fonte nova: logo após trocar, o estado ainda pode ser o da faixa anterior.
    if (!track || pendingResume.current !== track.id || !status.isLoaded || !(status.duration > 0) || (status.currentTime ?? 0) > 5) return;
    pendingResume.current = null;
    const pos = positions.current[track.id];
    if (track.kind !== 'radio' && status.duration > LONG_TRACK && pos && pos < status.duration - 10) {
      player.seekTo(pos).catch(() => {});
    }
  }, [track, status.isLoaded, status.duration, status.currentTime, player]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' } as any).catch(() => {});
  }, []);

  const start = useCallback((t: Track) => {
    setError(null);
    rememberPosition();
    pendingResume.current = t.id;
    try {
      player.replace({ uri: t.uri });
      player.play();
      // Controlos no ecrã bloqueado e reprodução prolongada em segundo plano (Android).
      (player as any).setActiveForLockScreen?.(true, { title: t.title, artist: t.subtitle, artworkUrl: t.artwork });
      getListenHistory().then((h) => save('player:history', [t, ...h.filter((x) => x.id !== t.id)].slice(0, 30)));
    } catch {
      setError('Este endereço não pode ser reproduzido aqui.');
    }
  }, [player, rememberPosition]);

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
      if (track && positions.current[track.id] !== undefined) writePosition(track.id, null);
      if (index + 1 < queue.length) next();
    } else if (!status.didJustFinish) {
      lastFinished.current = false;
    }
  }, [status.didJustFinish, index, queue.length, next, track, writePosition]);

  // Temporizador para parar.
  useEffect(() => {
    if (!sleepAt) return;
    const t = setInterval(() => {
      if (Date.now() >= sleepAt) { player.pause(); setSleepAt(null); }
    }, 5000);
    return () => clearInterval(t);
  }, [sleepAt, player]);

  const toggle = () => {
    if (status.playing) { player.pause(); rememberPosition(); } else player.play();
  };
  const seekBy = (s: number) => { player.seekTo(Math.max(0, (status.currentTime ?? 0) + s)).catch(() => {}); };
  const seekTo = (s: number) => {
    const d = status.duration ?? 0;
    player.seekTo(Math.max(0, d > 0 ? Math.min(s, d - 1) : s)).catch(() => {});
  };
  const stop = () => {
    rememberPosition();
    player.pause();
    try { (player as any).setActiveForLockScreen?.(false); } catch {}
    setQueue([]);
    setIndex(0);
  };
  const setSleep = (m: number | null) => setSleepAt(m ? Date.now() + m * 60000 : null);

  return (
    <PlayerCtx.Provider value={{
      track, queue, index, playing: status.playing, buffering: status.isBuffering, position: status.currentTime ?? 0, duration: status.duration ?? 0,
      error, sleepAt, play, playQueue, toggle, next, previous, seekBy, seekTo, stop, setSleep,
    }}>
      {children}
    </PlayerCtx.Provider>
  );
}

export const usePlayer = () => useContext(PlayerCtx);
