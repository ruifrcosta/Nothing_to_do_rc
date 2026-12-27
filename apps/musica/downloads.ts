import { useEffect, useSyncExternalStore } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { load, save } from '@nothing/core/storage';
import type { Track } from '@nothing/core/player';
import { canDownload, fileNameFor } from '@nothing/core/playerLogic';

/*
 * Faixas transferidas para ouvir sem rede. Só faixas com licença que permite copiar
 * (Creative Commons ou domínio público: Internet Archive, ccMixter, Jamendo e LibriVox).
 * Os ficheiros ficam na pasta privada da app; a lista guarda a faixa original e o ficheiro.
 */

export type Download = { track: Track; file: string; at: number; bytes?: number };
type State = { items: Download[]; busy: Record<string, number>; ready: boolean };

const KEY = 'audio:downloads';
const DIR = FileSystem.documentDirectory ? `${FileSystem.documentDirectory}musica/` : null;

let state: State = { items: [], busy: {}, ready: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: Partial<State>, persist = false) => {
  state = { ...state, ...next };
  if (persist) save(KEY, state.items);
  emit();
};

let loading: Promise<void> | null = null;
function ensure() {
  if (!loading) {
    loading = load<Download[]>(KEY, []).then((items) => set({ items: Array.isArray(items) ? items.filter((d) => d?.track?.id && d.file) : [], ready: true }))
      .catch(() => set({ ready: true }));
  }
  return loading;
}

/** A faixa transferida, com o endereço local, para tocar sem rede. */
export function localTrack(t: Track): Track {
  const d = state.items.find((x) => x.track.id === t.id);
  return d ? { ...t, uri: d.file } : t;
}

/** Troca, numa lista, as faixas transferidas pelo ficheiro local. */
export const withLocal = (list: Track[]) => list.map(localTrack);

export async function download(t: Track): Promise<void> {
  await ensure();
  if (!DIR) throw new Error('Este telefone não deixa guardar ficheiros nesta app.');
  if (!canDownload(t)) throw new Error('Esta faixa não tem licença que permita guardá-la no telefone.');
  if (state.items.some((d) => d.track.id === t.id) || state.busy[t.id] !== undefined) return;
  set({ busy: { ...state.busy, [t.id]: 0 } });
  const file = `${DIR}${fileNameFor(t)}`;
  try {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
    const task = FileSystem.createDownloadResumable(t.uri, file, {}, (p) => {
      const f = p.totalBytesExpectedToWrite > 0 ? p.totalBytesWritten / p.totalBytesExpectedToWrite : 0;
      set({ busy: { ...state.busy, [t.id]: Math.round(f * 100) } });
    });
    const r = await task.downloadAsync();
    if (!r || r.status >= 400) throw new Error(`A fonte respondeu com erro ${r?.status ?? ''}.`.replace(' .', '.'));
    const info = await FileSystem.getInfoAsync(file).catch(() => null);
    const { [t.id]: _done, ...busy } = state.busy;
    set({ busy, items: [{ track: { ...t }, file, at: Date.now(), bytes: info && info.exists ? info.size : undefined }, ...state.items] }, true);
  } catch (e: any) {
    const { [t.id]: _fail, ...busy } = state.busy;
    set({ busy });
    FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
    throw new Error(e?.message ? `${e.message} Verifique a ligação e tente de novo.` : 'A transferência falhou. Verifique a ligação e tente de novo.');
  }
}

export async function removeDownload(id: string) {
  await ensure();
  const d = state.items.find((x) => x.track.id === id);
  if (!d) return;
  set({ items: state.items.filter((x) => x.track.id !== id) }, true);
  FileSystem.deleteAsync(d.file, { idempotent: true }).catch(() => {});
}

export function useDownloads() {
  useEffect(() => { ensure(); }, []);
  const s = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => state);
  return {
    ...s,
    has: (id: string) => s.items.some((d) => d.track.id === id),
    progress: (id: string) => s.busy[id],
    totalBytes: s.items.reduce((n, d) => n + (d.bytes ?? 0), 0),
  };
}
