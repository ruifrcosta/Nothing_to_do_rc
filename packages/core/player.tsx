import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, type AudioStatus } from 'expo-audio';
import { load, save } from './storage';
import { tComum } from './i18n/comum';
import { fadeVolume, indexAfterMove, queueAppend, queueInsertNext, queueMove, queueRemove, retryDelay } from './playerLogic';

export type TrackKind = 'radio' | 'track' | 'podcast' | 'book' | 'story';
export type Track = {
  id: string; title: string; subtitle: string; uri: string; kind: TrackKind; homepage?: string; artwork?: string; artistId?: string;
  /** Licença em texto curto (catálogo de música aberta) e endereço oficial dela. */
  licence?: string; licenceUrl?: string; attribution?: string;
  /** A licença deixa guardar no telefone, e o ficheiro a transferir (pode ser diferente do de ouvir). */
  download?: boolean; downloadUrl?: string;
  duration?: number; genre?: string;
};

/*
 * Fila sem fim (rádio): quem toca uma rádio de faixas regista aqui uma função que devolve mais faixas.
 * O leitor chama-a quando faltam duas ou menos faixas na fila e junta o que vier, sem repetir.
 * Fica fora do estado do React porque todas as superfícies partilham o mesmo JavaScript (ver PlayerProvider).
 */
type Extender = (queue: Track[], index: number) => Promise<Track[]>;
let extender: { id: number; fn: Extender } | null = null;
let extenderSeq = 0;
const extenderListeners = new Set<() => void>();
/** Liga a fila sem fim; devolve a função que a desliga (só se ainda for a mesma). */
export function setQueueExtender(fn: Extender | null): () => void {
  const id = ++extenderSeq;
  extender = fn ? { id, fn } : null;
  extenderListeners.forEach((l) => l());
  return () => { if (extender?.id === id) { extender = null; extenderListeners.forEach((l) => l()); } };
}
/** A fila sem fim está ligada. */
export function useQueueExtender(): boolean {
  return useSyncExternalStore((l) => { extenderListeners.add(l); return () => { extenderListeners.delete(l); }; }, () => !!extender, () => !!extender);
}

/** Estado que muda pouco: faixa, fila, a tocar ou não. Não muda com o avanço da reprodução. */
type State = {
  track: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  error: string | null;
  sleepAt: number | null;
  /** Pára no fim da faixa actual (temporizador). */
  sleepEndOfTrack: boolean;
  /** Tentativa de nova ligação em curso (0 quando não há). */
  reconnecting: number;
  /** Segundos de transição suave entre faixas (0 desliga). */
  fade: number;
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
  setSleepEndOfTrack: (on: boolean) => void;
  setFade: (seconds: number) => void;
  /** Toca a faixa da fila nesta posição. */
  jumpTo: (i: number) => void;
  /** Muda uma faixa de sítio na fila. */
  moveInQueue: (from: number, to: number) => void;
  /** Tira uma faixa da fila (a actual não sai). */
  removeFromQueue: (i: number) => void;
  /** Toca esta faixa a seguir à actual. */
  playNext: (t: Track) => void;
  /** Junta esta faixa ao fim da fila. */
  addToQueue: (t: Track) => void;
};
type Progress = { position: number; duration: number };
type Ctx = State & Progress;

const noop = () => {};
const DEFAULT_STATE: State = {
  track: null, queue: [], index: 0, playing: false, buffering: false, error: null, sleepAt: null, sleepEndOfTrack: false, reconnecting: 0, fade: 0,
  play: noop, playQueue: noop, toggle: noop, next: noop, previous: noop, seekBy: noop, seekTo: noop, stop: noop, clear: noop, setSleep: noop,
  setSleepEndOfTrack: noop, setFade: noop, jumpTo: noop, moveInQueue: noop, removeFromQueue: noop, playNext: noop, addToQueue: noop,
};
const PlayerCtx = createContext<State>(DEFAULT_STATE);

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

/** Mensagem para a pessoa quando a fonte falha de vez. */
const failText = (t: Track) => (t.kind === 'radio'
  ? 'Sem sinal da estação. Pode estar fora do ar ou a ligação caiu.'
  : 'Não foi possível tocar esta faixa. A ligação caiu ou a fonte não respondeu.');

/** Opções do ecrã bloqueado: rádio em directo sem barra; faixas com recuar 15 s e avançar 30 s. */
const lockOptions = (t: Track) => (t.kind === 'radio'
  ? { isLiveStream: true, showSeekForward: false, showSeekBackward: false }
  : { showSeekForward: true, showSeekBackward: true, seekForwardIntervalSeconds: 30, seekBackwardIntervalSeconds: 15 });

/*
 * Um só leitor para todas as superfícies React (o launcher e as apps nas suas tarefas próprias, docs/APPS-REAIS.md).
 * O primeiro PlayerProvider montado é o dono do áudio; os outros espelham o estado dele e mandam-lhe as ordens.
 * Assim a Música aberta na sua tarefa e o leitor flutuante do launcher mostram e controlam a mesma faixa.
 */
let ownerTaken = false;
let sharedValue: State | null = null;
const sharedListeners = new Set<() => void>();
const subscribeShared = (l: () => void) => { sharedListeners.add(l); return () => { sharedListeners.delete(l); }; };
const getShared = () => sharedValue;
function publish(v: State | null) {
  sharedValue = v;
  sharedListeners.forEach((l) => l());
}

/** Leitor único do NOTHING: rádio, música, podcasts e audiolivros continuam ao mudar de ecrã, com fila e temporizador. */
export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [owner] = useState(() => { if (ownerTaken) return false; ownerTaken = true; return true; });
  useEffect(() => (owner ? () => { ownerTaken = false; } : undefined), [owner]);
  return (
    <OwnerCtx.Provider value={owner}>
      {owner ? <PlayerOwner>{children}</PlayerOwner> : <PlayerMirror>{children}</PlayerMirror>}
    </OwnerCtx.Provider>
  );
}

const OwnerCtx = createContext(true);
/** Esta superfície é a dona do áudio (se fechar, o som pára). */
export const usePlayerOwner = () => useContext(OwnerCtx);

/** Superfície que não é dona do áudio: mostra o estado do dono e encaminha as ordens para ele. */
function PlayerMirror({ children }: { children: React.ReactNode }) {
  const v = useSyncExternalStore(subscribeShared, getShared, getShared);
  return <PlayerCtx.Provider value={v ?? DEFAULT_STATE}>{children}</PlayerCtx.Provider>;
}

function PlayerOwner({ children }: { children: React.ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 1000 } as any);
  const [st, setSt] = useState<Coarse>(() => { try { return coarse(player.currentStatus); } catch { return coarse(null); } });
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const [sleepEndOfTrack, setSleepEnd] = useState(false);
  const [reconnecting, setReconnecting] = useState(0);
  const [fade, setFadeState] = useState(0);
  const track = queue[index] ?? null;

  // Posição de reprodução: mapa em memória, gravado a cada 10 s e ao mudar de faixa.
  const positions = useRef<Positions>({});
  const pendingResume = useRef<string | null>(null);
  /** Posição a retomar depois de uma nova ligação (faixas, não rádio). */
  const retryAt = useRef<number | null>(null);
  const live = useRef({ track: null as Track | null, queue: [] as Track[], index: 0, playing: false, sleepEnd: false, fade: 0 });
  live.current = { track, queue, index, playing: st.playing, sleepEnd: sleepEndOfTrack, fade };
  const onFinish = useRef<() => void>(noop);
  const onError = useRef<(msg: string) => void>(noop);
  const alive = useRef(true);
  /** A pessoa quer ouvir (tocou em tocar e não pausou): decide se se volta a ligar sozinho. */
  const wantPlay = useRef(false);
  /** Cada fonte carregada tem um número; um erro só conta uma vez por fonte. */
  const loadToken = useRef(0);
  const erroredToken = useRef(-1);
  const attempts = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVolume = useRef(1);
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (retryTimer.current) clearTimeout(retryTimer.current); }; }, []);

  useEffect(() => {
    getSavedPositions().then((saved) => { if (alive.current) positions.current = { ...saved, ...positions.current }; }).catch(() => {});
    load<number>('player:fade', 0).then((v) => { if (alive.current && typeof v === 'number' && v >= 0 && v <= 12) setFadeState(v); }).catch(() => {});
  }, []);

  const setVolume = useCallback((v: number) => {
    if (Math.abs(v - lastVolume.current) < 0.04) return;
    lastVolume.current = v;
    try { player.volume = v; } catch {}
  }, [player]);

  // Estado do leitor: o avanço vai para o armazenamento próprio; o resto só muda o estado quando muda mesmo.
  useEffect(() => {
    let lastFinished = false;
    const sub = player.addListener('playbackStatusUpdate', (s: AudioStatus) => {
      const position = s.currentTime ?? progressValue.position;
      const duration = s.duration ?? progressValue.duration;
      if (s.currentTime !== undefined || s.duration !== undefined) setProgress({ position: position ?? 0, duration: duration ?? 0 });
      const n = coarse(s);
      // Actualizações parciais (só o estado de reprodução) não trazem todos os campos: mantém os anteriores.
      setSt((prev) => {
        const merged: Coarse = {
          playing: s.playing !== undefined ? n.playing : prev.playing,
          buffering: s.isBuffering !== undefined ? n.buffering : prev.buffering,
          loaded: s.isLoaded !== undefined ? n.loaded : prev.loaded,
          durationKnown: s.duration !== undefined ? n.durationKnown : prev.durationKnown,
        };
        return sameCoarse(prev, merged) ? prev : merged;
      });
      if (s.playing) { attempts.current = 0; setReconnecting((r) => (r ? 0 : r)); }
      // Transição suave: volume sobe no início e desce no fim da faixa.
      const t = live.current.track;
      if (t && t.kind !== 'radio') setVolume(fadeVolume(position ?? 0, duration ?? 0, live.current.fade));
      if (typeof s.error === 'string' && s.error) onError.current(s.error);
      if (s.didJustFinish && !lastFinished) { lastFinished = true; onFinish.current(); } else if (s.didJustFinish === false) lastFinished = false;
    });
    return () => sub.remove();
  }, [player, setVolume]);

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
    const again = retryAt.current;
    retryAt.current = null;
    const pos = again ?? positions.current[track.id];
    if (track.kind !== 'radio' && (again != null || duration > LONG_TRACK) && pos && pos < duration - 10) {
      player.seekTo(pos).catch(() => {});
    }
  }, [track, st.loaded, st.durationKnown, player]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' } as any).catch(() => {});
  }, []);

  const cancelRetry = useCallback(() => {
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
  }, []);

  /** Carrega a fonte da faixa; `fresh` é uma escolha nova (não uma nova ligação) e conta para o histórico. */
  const load_ = useCallback((t: Track, autoplay: boolean, fresh: boolean) => {
    cancelRetry();
    loadToken.current += 1;
    pendingResume.current = t.id;
    if (fresh) { attempts.current = 0; setReconnecting(0); retryAt.current = null; }
    setProgress(EMPTY);
    lastVolume.current = -1;
    setVolume(t.kind !== 'radio' && live.current.fade > 0 ? 0.05 : 1);
    wantPlay.current = autoplay;
    try {
      player.replace({ uri: t.uri });
      // Controlos no ecrã bloqueado e reprodução prolongada em segundo plano (Android).
      try { (player as any).setActiveForLockScreen?.(true, { title: t.title, artist: t.subtitle, artworkUrl: t.artwork }, lockOptions(t)); } catch {}
      if (autoplay) player.play();
      if (fresh) getListenHistory().then((h) => save('player:history', [t, ...h.filter((x) => x.id !== t.id)].slice(0, 50))).catch(() => {});
    } catch {
      setError(tComum('erro.leitor_endereco'));
    }
  }, [player, cancelRetry, setVolume]);

  const start = useCallback((t: Track, autoplay = true) => {
    setError(null);
    rememberPosition();
    load_(t, autoplay, true);
  }, [load_, rememberPosition]);

  /** Pára e liberta tudo: sem faixa, sem fila, sem controlos no ecrã bloqueado. */
  const clear = useCallback(() => {
    if (extender) { extender = null; extenderListeners.forEach((l) => l()); }
    rememberPosition();
    cancelRetry();
    wantPlay.current = false;
    loadToken.current += 1;
    try { player.pause(); } catch {}
    try { (player as any).clearLockScreenControls?.(); } catch {}
    try { (player as any).setActiveForLockScreen?.(false); } catch {}
    try { player.replace(null); } catch {}
    pendingResume.current = null;
    retryAt.current = null;
    attempts.current = 0;
    setProgress(EMPTY);
    setQueue([]);
    setIndex(0);
    setError(null);
    setReconnecting(0);
    setSleepAt(null);
    setSleepEnd(false);
  }, [player, rememberPosition, cancelRetry]);

  // Falha da fonte: volta a ligar sozinho com esperas crescentes; esgotadas as tentativas, mostra o erro.
  onError.current = () => {
    const t = live.current.track;
    if (!t || erroredToken.current === loadToken.current) return;
    erroredToken.current = loadToken.current;
    const delay = wantPlay.current ? retryDelay(attempts.current, t.kind) : null;
    if (delay == null) {
      setReconnecting(0);
      setError(failText(t));
      return;
    }
    attempts.current += 1;
    setReconnecting(attempts.current);
    if (t.kind !== 'radio' && progressValue.position > 5) retryAt.current = progressValue.position;
    cancelRetry();
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      const cur = live.current.track;
      if (!alive.current || !cur || cur.id !== t.id || !wantPlay.current) return;
      load_(cur, true, false);
    }, delay);
  };

  // Rádio presa a carregar durante muito tempo conta como falha (rede que caiu sem erro).
  useEffect(() => {
    if (!st.buffering || !track || track.kind !== 'radio' || !wantPlay.current) return;
    const tok = loadToken.current;
    const t = setTimeout(() => { if (loadToken.current === tok && wantPlay.current) onError.current('parado a carregar'); }, 25000);
    return () => clearTimeout(t);
  }, [st.buffering, track]);

  // Ao voltar à app com a fonte em erro, tenta uma vez de novo.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      const t = live.current.track;
      if (s === 'active' && t && wantPlay.current && erroredToken.current === loadToken.current && !retryTimer.current) {
        attempts.current = 0;
        setError(null);
        load_(t, true, false);
      }
    });
    return () => sub.remove();
  }, [load_]);

  const playQueue = useCallback((list: Track[], first = 0) => {
    if (!list.length) return;
    // Uma escolha nova desliga a rádio; quem a quer liga-a de novo logo a seguir (setQueueExtender).
    if (extender) { extender = null; extenderListeners.forEach((l) => l()); }
    const i = Math.max(0, Math.min(first, list.length - 1));
    setQueue(list);
    setIndex(i);
    start(list[i]);
  }, [start]);

  const play = useCallback((t: Track) => playQueue([t], 0), [playQueue]);

  const goTo = useCallback((i: number, autoplay = true) => {
    const q = live.current.queue;
    if (i < 0 || i >= q.length) return;
    setIndex(i);
    start(q[i], autoplay);
  }, [start]);

  const next = useCallback(() => goTo(live.current.index + 1), [goTo]);
  const previous = useCallback(() => {
    if (progressValue.position > 5 || live.current.index === 0) player.seekTo(0).catch(() => {});
    else goTo(live.current.index - 1);
  }, [goTo, player]);

  // Quando uma faixa termina: passa à seguinte; sem mais nada na fila, fecha o leitor.
  // Com o temporizador "no fim da faixa", prepara a seguinte em pausa.
  onFinish.current = () => {
    const { track: t, index: i, queue: q, sleepEnd } = live.current;
    if (t && positions.current[t.id] !== undefined) writePosition(t.id, null);
    if (sleepEnd) {
      setSleepEnd(false);
      if (i + 1 < q.length) goTo(i + 1, false);
      else { wantPlay.current = false; try { player.pause(); } catch {} }
      return;
    }
    if (i + 1 < q.length) next();
    else clear();
  };

  // Temporizador para parar.
  useEffect(() => {
    if (!sleepAt) return;
    const t = setInterval(() => {
      if (Date.now() >= sleepAt) { wantPlay.current = false; try { player.pause(); } catch {} setSleepAt(null); }
    }, 5000);
    return () => clearInterval(t);
  }, [sleepAt, player]);

  const toggle = useCallback(() => {
    const t = live.current.track;
    try {
      if (live.current.playing) { wantPlay.current = false; cancelRetry(); player.pause(); rememberPosition(); return; }
      if (!t) return;
      // Depois de uma falha (ou durante uma nova ligação), tocar volta a carregar a fonte.
      if (erroredToken.current === loadToken.current || retryTimer.current) {
        setError(null);
        attempts.current = 0;
        setReconnecting(0);
        if (t.kind !== 'radio' && progressValue.position > 5) retryAt.current = progressValue.position;
        load_(t, true, false);
        return;
      }
      wantPlay.current = true;
      player.play();
    } catch { setError(tComum('erro.leitor_sem_resposta')); }
  }, [player, rememberPosition, cancelRetry, load_]);
  const seekBy = useCallback((s: number) => { player.seekTo(Math.max(0, progressValue.position + s)).catch(() => {}); }, [player]);
  const seekTo = useCallback((s: number) => {
    const d = progressValue.duration;
    player.seekTo(Math.max(0, d > 0 ? Math.min(s, d - 1) : s)).catch(() => {});
  }, [player]);
  const setSleep = useCallback((m: number | null) => { setSleepAt(m ? Date.now() + m * 60000 : null); if (m) setSleepEnd(false); }, []);
  const setSleepEndOfTrack = useCallback((on: boolean) => { setSleepEnd(on); if (on) setSleepAt(null); }, []);
  const setFade = useCallback((sec: number) => {
    const v = Math.max(0, Math.min(12, Math.round(sec)));
    setFadeState(v);
    save('player:fade', v);
    if (!v) setVolume(1);
  }, [setVolume]);

  const jumpTo = useCallback((i: number) => goTo(i), [goTo]);
  const moveInQueue = useCallback((from: number, to: number) => {
    const { queue: q, index: cur } = live.current;
    if (from === to || from < 0 || from >= q.length) return;
    const target = Math.max(0, Math.min(to, q.length - 1));
    setQueue(queueMove(q, from, target));
    setIndex(indexAfterMove(cur, from, target));
  }, []);
  const removeFromQueue = useCallback((i: number) => {
    const r = queueRemove(live.current.queue, i, live.current.index);
    setQueue(r.list);
    setIndex(r.index);
  }, []);
  const playNext = useCallback((t: Track) => {
    if (!live.current.track) { playQueue([t], 0); return; }
    const r = queueInsertNext(live.current.queue, live.current.index, t);
    setQueue(r.list);
    setIndex(r.index);
  }, [playQueue]);
  const addToQueue = useCallback((t: Track) => {
    if (!live.current.track) { playQueue([t], 0); return; }
    setQueue(queueAppend(live.current.queue, t));
  }, [playQueue]);

  // Fila sem fim: com a rádio ligada, junta mais faixas quando faltam duas ou menos.
  const extending = useRef(false);
  useEffect(() => {
    const e = extender;
    if (!e || extending.current || !queue.length || queue.length - 1 - index > 2) return;
    extending.current = true;
    e.fn(queue, index).then((more) => {
      if (!alive.current || extender?.id !== e.id || !more.length) return;
      setQueue((q) => more.reduce((acc, t) => queueAppend(acc, t), q));
    }).catch(() => {}).finally(() => { extending.current = false; });
  }, [queue, index]);

  const value = useMemo<State>(() => ({
    track, queue, index, playing: st.playing, buffering: st.buffering, error, sleepAt, sleepEndOfTrack, reconnecting, fade,
    play, playQueue, toggle, next, previous, seekBy, seekTo, stop: clear, clear, setSleep, setSleepEndOfTrack, setFade,
    jumpTo, moveInQueue, removeFromQueue, playNext, addToQueue,
  }), [track, queue, index, st.playing, st.buffering, error, sleepAt, sleepEndOfTrack, reconnecting, fade, play, playQueue, toggle, next, previous, seekBy, seekTo, clear, setSleep, setSleepEndOfTrack, setFade, jumpTo, moveInQueue, removeFromQueue, playNext, addToQueue]);

  // As outras superfícies seguem este leitor; ao desmontar, deixam de ver uma faixa que já não toca.
  useEffect(() => { publish(value); }, [value]);
  useEffect(() => () => publish(null), []);
  return <PlayerCtx.Provider value={value}>{children}</PlayerCtx.Provider>;
}
