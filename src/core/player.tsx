import React, { createContext, useContext, useEffect, useState } from 'react';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';

export type Track = { id: string; title: string; subtitle: string; uri: string; kind: 'radio' | 'track'; homepage?: string };

type Ctx = { track: Track | null; playing: boolean; buffering: boolean; error: string | null; play: (t: Track) => void; toggle: () => void; stop: () => void };
const PlayerCtx = createContext<Ctx>({ track: null, playing: false, buffering: false, error: null, play: () => {}, toggle: () => {}, stop: () => {} });

/** Leitor único para toda a app: rádio e faixas continuam ao mudar de ecrã. */
export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [track, setTrack] = useState<Track | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => {});
  }, []);

  const play = (t: Track) => {
    setError(null);
    setTrack(t);
    try {
      player.replace({ uri: t.uri });
      player.play();
    } catch {
      setError('Este endereço não pode ser reproduzido aqui.');
    }
  };
  const toggle = () => (status.playing ? player.pause() : player.play());
  const stop = () => {
    player.pause();
    setTrack(null);
  };

  return (
    <PlayerCtx.Provider value={{ track, playing: status.playing, buffering: status.isBuffering, error, play, toggle, stop }}>{children}</PlayerCtx.Provider>
  );
}

export const usePlayer = () => useContext(PlayerCtx);
