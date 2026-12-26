import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { setAudioModeAsync, useAudioPlayer, type AudioStatus } from 'expo-audio';
import { load, save } from './storage';

export type TrackKind = 'radio' | 'track' | 'podcast' | 'book' | 'story';
export type Track = { id: string; title: string; subtitle: string; uri: string; kind: TrackKind; homepage?: string; artwork?: string; artistId?: string };

/** Estado que muda pouco: faixa, fila, a tocar ou não. Não muda com o avanço da reprodução. */
type State = {
  track: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  error: string | null;
  sleepAt: number | null;
  play: (t: Track) => void;
  playQueue: (list: Track[], start?: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seekBy: (s: number) => void;
  seekTo: (s: number) => void;
  /** Pára, limpa a faixa e a fila, e liberta o áudio. O leitor flutuante desaparece. */
  stop: () => void;
  /** O mesmo que stop. */
  clear: () => void;
  setSleep: (minutes: number | null) => void;
};
type Progress = { position: number; duration: number };
type Ctx = State & Progress;

const noop = () => {};
const PlayerCtx = createContext<State>({
  track: null, queue: [], index: 0, playing: false, buffering: false, error: null, sleepAt: null,
  play: noop, playQueue: noop, toggle: noop, next: noop, previous: noop, seekBy: noop, seekTo: noop, stop: noop, clear: noop, setSleep: noop,
});

/*
 * Avanço da reprodução num armazenamento à parte: muda a cada segundo, por isso só os componentes
 * que o lêem voltam a desenhar (barra de progresso), e não a app inteira nem quem só quer a faixa.
 */
const EMPTY: Progress = { position: 0, duration: 0 };
let progressValue: Progress = EMPTY;
const progressListeners = new Set<() => void>();
function setProgress(p: Progress) {
  if (p.position === progressValue.position && p.duration === progressValue.duration) return;
  progressValue = p;
  progressListeners.forEach((l) => l());
}
const subscribeProgress = (l: () => void) => { progressListeners.add(l); return () => { progressListeners.delete(l); }; };
const getProgress = () => progressValue;

/** Posição e duração da faixa actual, em segundos. Volta a desenhar a cada actualização do leitor. */
export function usePlayerProgress(): Progress {
  return useSyncExternalStore(subscribeProgress, getProgress, getProgress);
}

/** Estado do leitor sem posição: não volta a desenhar com o avanço da reprodução. */
export function usePlayerState(): State {
  return useContext(PlayerCtx);
}

/**
 * Leitor completo. Por compatibilidade inclui position e duration, mas só passa a seguir o avanço
 * da reprodução depois de um componente ler um desses campos; quem não os lê não volta a desenhar a cada segundo.
 */
export function usePlayer(): Ctx {
  const s = useContext(PlayerCtx);
  const tracked = useRef(false);
  const snapshot = useCallback(() => (tracked.current ? progressValue : EMPTY), []);
  const p = useSyncExternalStore(subscribeProgress, snapshot, snapshot);
  return useMemo(() => {
    const o = { ...s } as Ctx;
    Object.defineProperty(o, 'position', { enumerable: true, get: () => { tracked.current = true; return progressValue.position; } });
    Object.defineProperty(o, 'duration', { enumerable: true, get: () => { tracked.current = true; return progressValue.duration; } });
    return o;
    // p entra nas dependências para quem segue o avanço receber um objecto novo.
  }, [s, p]); // eslint-disable-line react-hooks/exhaustive-deps
}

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

type Coarse = { playing: boolean; buffering: boolean; loaded: boolean; durationKnown: boolean };
const coarse = (s: Partial<AudioStatus> | null | undefined): Coarse => ({
  playing: !!s?.playing, buffering: !!s?.isBuffering, loaded: !!s?.isLoaded, durationKnown: (s?.duration ?? 0) > 0,
});
const sameCoarse = (a: Coarse, b: Coarse) => a.playing === b.playing && a.buffering === b.buffering && a.loaded === b.loaded && a.durationKnown === b.durationKnown;

/** Leitor único do NOTHING: rádio, música, podcasts e audiolivros continuam ao mudar de ecrã, com fila e temporizador. */
export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 1000 } as any);
  const [st, setSt] = useState<Coarse>(() => { try { return coarse(player.currentStatus); } catch { return coarse(null); } });
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const track = queue[index] ?? null;

  // Posição de reprodução: mapa em memória, gravado a cada 10 s e ao mudar de faixa.
  const positions = useRef<Positions>({});
  const pendingResume = useRef<string | null>(null);
  const live = useRef({ track: null as Track | null, queue: [] as Track[], index: 0, playing: false });
  live.current = { track, queue, index, playing: st.playing };
  const onFinish = useRef<() => void>(noop);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    getSavedPositions().then((saved) => { if (alive.current) positions.current = { ...saved, ...positions.current }; }).catch(() => {});
  }, []);

  // Estado do leitor: o avanço vai para o armazenamento próprio; o resto só muda o estado quando muda mesmo.
  useEffect(() => {
    let lastFinished = false;
    const sub = player.addListener('playbackStatusUpdate', (s: AudioStatus) => {
      setProgress({ position: s.currentTime ?? 0, duration: s.duration ?? 0 });
      const n = coarse(s);
      setSt((prev) => (sameCoarse(prev, n) ? prev : n));
      if (s.didJustFinish && !lastFinished) { lastFinished = true; onFinish.current(); } else if (!s.didJustFinish) lastFinished = false;
    });
    return () => sub.remove();
  }, [player]);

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
    const t = live.current.track;
    const { position, duration } = progressValue;
    if (!t || t.kind === 'radio' || duration <= LONG_TRACK || position < 5) return;
    writePosition(t.id, position >= duration - 10 ? null : position);
  }, [writePosition]);

  useEffect(() => {
    if (!st.playing) return;
    const t = setInterval(rememberPosition, 10000);
    return () => clearInterval(t);
  }, [rememberPosition, st.playing]);

  // Retoma onde ficou quando a faixa já está carregada e se sabe a duração.
  useEffect(() => {
    const { position, duration } = progressValue;
    // Espera pela fonte nova: logo após trocar, o estado ainda pode ser o da faixa anterior.
    if (!track || pendingResume.current !== track.id || !st.loaded || !(duration > 0) || position > 5) return;
    pendingResume.current = null;
    const pos = positions.current[track.id];
    if (track.kind !== 'radio' && duration > LONG_TRACK && pos && pos < duration - 10) {
      player.seekTo(pos).catch(() => {});
    }
  }, [track, st.loaded, st.durationKnown, player]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' } as any).catch(() => {});
  }, []);

  const start = useCallback((t: Track) => {
    setError(null);
    rememberPosition();
    pendingResume.current = t.id;
    setProgress(EMPTY);
    try {
      player.replace({ uri: t.uri });
      player.play();
      // Controlos no ecrã bloqueado e reprodução prolongada em segundo plano (Android).
      try { (player as any).setActiveForLockScreen?.(true, { title: t.title, artist: t.subtitle, artworkUrl: t.artwork }); } catch {}
      getListenHistory().then((h) => save('player:history', [t, ...h.filter((x) => x.id !== t.id)].slice(0, 30))).catch(() => {});
    } catch {
      setError('Este endereço não pode ser reproduzido aqui.');
    }
  }, [player, rememberPosition]);

  /** Pára e liberta tudo: sem faixa, sem fila, sem controlos no ecrã bloqueado. */
  const clear = useCallback(() => {
    rememberPosition();
    try { player.pause(); } catch {}
    try { (player as any).clearLockScreenControls?.(); } catch {}
    try { (player as any).setActiveForLockScreen?.(false); } catch {}
    try { player.replace(null); } catch {}
    pendingResume.current = null;
    setProgress(EMPTY);
    setQueue([]);
    setIndex(0);
    setError(null);
    setSleepAt(null);
  }, [player, rememberPosition]);

  const playQueue = useCallback((list: Track[], first = 0) => {
    if (!list.length) return;
    const i = Math.max(0, Math.min(first, list.length - 1));
    setQueue(list);
    setIndex(i);
    start(list[i]);
  }, [start]);

  const play = useCallback((t: Track) => playQueue([t], 0), [playQueue]);

  const goTo = useCallback((i: number) => {
    const q = live.current.queue;
    if (i < 0 || i >= q.length) return;
    setIndex(i);
    start(q[i]);
  }, [start]);

  const next = useCallback(() => goTo(live.current.index + 1), [goTo]);
  const previous = useCallback(() => {
    if (progressValue.position > 5 || live.current.index === 0) player.seekTo(0).catch(() => {});
    else goTo(live.current.index - 1);
  }, [goTo, player]);

  // Quando uma faixa termina: passa à seguinte; sem mais nada na fila, fecha o leitor.
  onFinish.current = () => {
    const { track: t, index: i, queue: q } = live.current;
    if (t && positions.current[t.id] !== undefined) writePosition(t.id, null);
    if (i + 1 < q.length) next();
    else clear();
  };

  // Temporizador para parar.
  useEffect(() => {
    if (!sleepAt) return;
    const t = setInterval(() => {
      if (Date.now() >= sleepAt) { try { player.pause(); } catch {} setSleepAt(null); }
    }, 5000);
    return () => clearInterval(t);
  }, [sleepAt, player]);

  const toggle = useCallback(() => {
    try {
      if (live.current.playing) { player.pause(); rememberPosition(); } else player.play();
    } catch { setError('O leitor não respondeu. Tente de novo.'); }
  }, [player, rememberPosition]);
  const seekBy = useCallback((s: number) => { player.seekTo(Math.max(0, progressValue.position + s)).catch(() => {}); }, [player]);
  const seekTo = useCallback((s: number) => {
    const d = progressValue.duration;
    player.seekTo(Math.max(0, d > 0 ? Math.min(s, d - 1) : s)).catch(() => {});
  }, [player]);
  const setSleep = useCallback((m: number | null) => setSleepAt(m ? Date.now() + m * 60000 : null), []);

  const value = useMemo<State>(() => ({
    track, queue, index, playing: st.playing, buffering: st.buffering, error, sleepAt,
    play, playQueue, toggle, next, previous, seekBy, seekTo, stop: clear, clear, setSleep,
  }), [track, queue, index, st.playing, st.buffering, error, sleepAt, play, playQueue, toggle, next, previous, seekBy, seekTo, clear, setSleep]);

  return <PlayerCtx.Provider value={value}>{children}</PlayerCtx.Provider>;
}
