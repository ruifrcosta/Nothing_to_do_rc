import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { Ponto } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import type { Track } from '@nothing/core/player';
import { canDownload, downloadUrlOf, fileNameFor } from '@nothing/core/playerLogic';
import {
  autoCandidates, done, emptyState, forStorage, list, nextToStart, percent, reduce, usedBytes, waitingReason,
  type DlEvent, type DlItem, type DlSettings, type DlState, type NetState,
} from '@nothing/services/musica/transferencias';

/*
 * Transferências da Música para ouvir sem rede. Só faixas cuja licença o permite (packages/services/musica/licencas.ts):
 * Creative Commons, domínio público, faixas do Audius que o artista deixou transferir, episódios de podcast.
 * Regras (fila, paralelo, pausa, novas tentativas, limite de espaço, Wi-Fi) em packages/services/musica/transferencias.ts;
 * aqui fica a ligação ao expo-file-system. Os ficheiros ficam na pasta privada da app; exportar copia para a pasta
 * Música do telefone, escolhida pela pessoa (Storage Access Framework do Android).
 */

export type Download = { track: Track; file: string; at: number; bytes?: number };

const KEY = 'audio:transferencias';
const OLD_KEY = 'audio:downloads';
const EXPORT_KEY = 'audio:exportDir';
const DIR = FileSystem.documentDirectory ? `${FileSystem.documentDirectory}musica/` : null;
/** Exportar lê o ficheiro inteiro em memória: acima disto pede-se para ouvir a partir da app. */
const EXPORT_MAX = 80 * 1024 ** 2;

let state: DlState<Track> = emptyState<Track>();
let ready = false;
const tasks = new Map<string, FileSystem.DownloadResumable>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist(now = false) {
  if (saveTimer) clearTimeout(saveTimer);
  const write = () => { saveTimer = null; save(KEY, forStorage(state)); };
  if (now) write(); else saveTimer = setTimeout(write, 800);
}

function dispatch(e: DlEvent<Track>) {
  const next = reduce(state, e);
  if (next === state) return;
  state = next;
  emit();
  if (e.type !== 'progress') persist();
}

let loading: Promise<void> | null = null;
function ensure() {
  if (!loading) {
    loading = (async () => {
      try {
        const saved = await load<DlState<Track> | null>(KEY, null);
        if (saved && saved.items && Array.isArray(saved.order)) {
          state = forStorage({ ...emptyState<Track>(), ...saved, settings: { ...emptyState<Track>().settings, ...saved.settings } });
        } else {
          // Lista antiga (só faixas concluídas): passa para o gestor novo.
          const old = await load<{ track: Track; file: string; at: number; bytes?: number }[]>(OLD_KEY, []);
          let s = emptyState<Track>();
          for (const d of Array.isArray(old) ? old : []) {
            if (!d?.track?.id || !d.file) continue;
            const url = /^https:/.test(d.track.uri) ? d.track.uri : 'https://archive.org/';
            s = reduce(s, { type: 'enqueue', at: d.at || Date.now(), items: [{ id: d.track.id, track: d.track, url }] });
            s = reduce(s, { type: 'complete', id: d.track.id, file: d.file, bytes: d.bytes ?? 0 });
          }
          state = s;
        }
      } catch {}
      ready = true;
      emit();
      pump();
    })();
  }
  return loading;
}

// ---- rede

function net(): NetState {
  try {
    const n = (Ponto as any)?.controlState?.()?.network as string | undefined;
    if (n === 'none' || n === 'offline') return { online: false, wifi: false };
    if (!n || n === 'unknown') return { online: true, wifi: null };
    return { online: true, wifi: n === 'wifi' || n === 'ethernet' };
  } catch { return { online: true, wifi: null }; }
}

// ---- transferir

function start(it: DlItem<Track>) {
  if (!DIR || tasks.has(it.id)) return;
  dispatch({ type: 'start', id: it.id });
  const file = `${DIR}${fileNameFor({ id: it.id, uri: it.url })}`;
  let last = 0;
  const onProgress = (p: FileSystem.DownloadProgressData) => {
    const now = Date.now();
    if (now - last < 400 && p.totalBytesWritten < p.totalBytesExpectedToWrite) return;
    last = now;
    dispatch({ type: 'progress', id: it.id, bytes: p.totalBytesWritten, total: p.totalBytesExpectedToWrite });
  };
  let resumeData: string | undefined;
  try { resumeData = it.resume ? JSON.parse(it.resume).resumeData : undefined; } catch {}
  const task = FileSystem.createDownloadResumable(it.url, file, {}, onProgress, resumeData);
  tasks.set(it.id, task);
  (async () => {
    try {
      await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
      const r = resumeData ? await task.resumeAsync() : await task.downloadAsync();
      if (tasks.get(it.id) !== task) return; // apagada ou em pausa entretanto
      if (!r) return; // em pausa
      if (r.status >= 400) {
        FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
        dispatch({ type: 'fail', id: it.id, error: `A fonte respondeu com erro ${r.status}.`, fatal: r.status < 500 && r.status !== 429 });
        return;
      }
      const info = await FileSystem.getInfoAsync(file).catch(() => null);
      dispatch({ type: 'complete', id: it.id, file, bytes: info && info.exists ? info.size ?? 0 : 0 });
      persist(true);
    } catch (e: any) {
      if (tasks.get(it.id) !== task) return;
      dispatch({ type: 'fail', id: it.id, error: e?.message ? String(e.message) : 'A transferência falhou.' });
    } finally {
      if (tasks.get(it.id) === task) tasks.delete(it.id);
      pump();
    }
  })();
}

/** Começa o que pode começar (paralelo, espaço, Wi-Fi). */
function pump() {
  if (!ready || !DIR) return;
  for (const id of nextToStart(state, net())) {
    const it = state.items[id];
    if (it) start(it);
  }
}

AppState.addEventListener('change', (s) => { if (s === 'active') pump(); });

// ---- API para os ecrãs

const queueItem = (t: Track, origin: 'manual' | 'auto', group?: string) => ({ id: t.id, track: { ...t }, url: downloadUrlOf(t), origin, ...(group ? { group } : {}) });

/** Transfere uma faixa. Recusa faixas cuja licença não deixa guardar. */
export async function download(t: Track): Promise<void> {
  await ensure();
  if (!DIR) throw new Error('Este telefone não deixa guardar ficheiros nesta app.');
  if (!canDownload(t)) throw new Error('Esta faixa não tem licença que permita guardá-la no telefone.');
  dispatch({ type: 'enqueue', at: Date.now(), items: [queueItem(t, 'manual')] });
  pump();
}

/** Transfere um álbum, uma lista ou um podcast inteiro; as faixas sem licença para guardar ficam de fora. */
export async function downloadMany(tracks: Track[], group?: string): Promise<{ added: number; skipped: number }> {
  await ensure();
  if (!DIR) throw new Error('Este telefone não deixa guardar ficheiros nesta app.');
  const ok = tracks.filter((t) => canDownload(t) && (!state.items[t.id] || state.items[t.id].status === 'falhou'));
  if (ok.length) dispatch({ type: 'enqueue', at: Date.now(), items: ok.map((t) => queueItem(t, 'manual', group)) });
  pump();
  return { added: ok.length, skipped: tracks.length - ok.length };
}

export async function pauseDownload(id: string) {
  const task = tasks.get(id);
  if (!task) { dispatch({ type: 'pause', id }); return; }
  tasks.delete(id);
  try {
    const saved = await task.pauseAsync();
    dispatch({ type: 'pause', id, resume: JSON.stringify({ resumeData: saved.resumeData }) });
  } catch {
    dispatch({ type: 'pause', id });
  }
  persist(true);
  pump();
}

export function resumeDownload(id: string) { dispatch({ type: 'resume', id }); pump(); }
export function retryDownload(id: string) { dispatch({ type: 'retry', id }); pump(); }

export async function removeDownload(id: string) {
  await ensure();
  const it = state.items[id];
  if (!it) return;
  const task = tasks.get(id);
  tasks.delete(id);
  if (task) task.pauseAsync().catch(() => {});
  dispatch({ type: 'remove', id });
  persist(true);
  const file = it.file ?? (DIR ? `${DIR}${fileNameFor({ id, uri: it.url })}` : null);
  if (file) FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
  pump();
}

/** Apaga do telefone todas as faixas de um álbum ou lista. */
export async function removeGroup(group: string) {
  await ensure();
  for (const it of list(state).filter((x) => x.group === group)) await removeDownload(it.id);
}

/** Apaga e volta a transferir (ficheiro estragado ou incompleto). */
export async function redownload(id: string) {
  const it = state.items[id];
  if (!it) return;
  const { track, origin, group } = it;
  await removeDownload(id);
  dispatch({ type: 'enqueue', at: Date.now(), items: [queueItem(track, origin, group)] });
  pump();
}

export function setDownloadSettings(s: Partial<DlSettings>) { dispatch({ type: 'settings', settings: s }); persist(true); pump(); }

/** Transferência automática das favoritas (só com a opção ligada; por omissão só em Wi-Fi). */
export async function syncAutoDownloads(liked: Track[]) {
  await ensure();
  const add = autoCandidates(state, liked, (t) => canDownload(t));
  if (!add.length) return;
  dispatch({ type: 'enqueue', at: Date.now(), items: add.map((t) => queueItem(t, 'auto')) });
  pump();
}

// ---- exportar para a pasta Música do telefone

/**
 * Copia a faixa transferida para uma pasta do telefone escolhida pela pessoa (sugere a pasta Music).
 * O Android pede autorização para essa pasta uma vez; a escolha fica guardada.
 */
export async function exportToMusic(id: string): Promise<string> {
  const it = state.items[id];
  if (!it || it.status !== 'concluida' || !it.file) throw new Error('Transfira a faixa primeiro.');
  const SAF = FileSystem.StorageAccessFramework;
  if (!SAF?.requestDirectoryPermissionsAsync) throw new Error('Este telefone não deixa exportar ficheiros a partir da app.');
  if ((it.bytes ?? 0) > EXPORT_MAX) throw new Error('Ficheiro demasiado grande para exportar. Ouça-o a partir da app.');
  let dir = await load<string>(EXPORT_KEY, '');
  const ask = async () => {
    const r = await SAF.requestDirectoryPermissionsAsync(SAF.getUriForDirectoryInRoot('Music'));
    if (!r.granted) throw new Error('Sem autorização para a pasta. Escolha a pasta Música e permita o acesso.');
    dir = r.directoryUri;
    save(EXPORT_KEY, dir);
  };
  if (!dir) await ask();
  const t = it.track;
  const ext = /\.(\w{2,4})$/.exec(it.file)?.[1]?.toLowerCase() ?? 'mp3';
  const mime = ext === 'ogg' ? 'audio/ogg' : ext === 'm4a' ? 'audio/mp4' : ext === 'flac' ? 'audio/flac' : 'audio/mpeg';
  const name = `${t.subtitle.split(',')[0]} - ${t.title}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Faixa';
  let target: string;
  try { target = await SAF.createFileAsync(dir, name, mime); } catch {
    await ask();
    target = await SAF.createFileAsync(dir, name, mime);
  }
  const data = await FileSystem.readAsStringAsync(it.file, { encoding: FileSystem.EncodingType.Base64 });
  await SAF.writeAsStringAsync(target, data, { encoding: FileSystem.EncodingType.Base64 });
  dispatch({ type: 'exported', id, uri: target });
  return target;
}

// ---- leitura

/** A faixa transferida, com o endereço local, para tocar sem rede. */
export function localTrack(t: Track): Track {
  const d = state.items[t.id];
  return d && d.status === 'concluida' && d.file ? { ...t, uri: d.file } : t;
}

/** Troca, numa lista, as faixas transferidas pelo ficheiro local. */
export const withLocal = (lst: Track[]) => lst.map(localTrack);

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => state;

export function useDownloads() {
  useEffect(() => { ensure(); }, []);
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  const items: Download[] = done(s).map((x) => ({ track: x.track, file: x.file!, at: x.at, bytes: x.bytes }));
  const busy: Record<string, number> = {};
  for (const x of list(s)) if (x.status === 'transferir' || x.status === 'fila' || x.status === 'pausada') busy[x.id] = percent(x);
  const n = net();
  return {
    ready, state: s, items, busy, settings: s.settings,
    all: list(s),
    has: (id: string) => s.items[id]?.status === 'concluida',
    item: (id: string) => s.items[id] as DlItem<Track> | undefined,
    progress: (id: string) => busy[id] as number | undefined,
    waiting: (it: DlItem<Track>) => waitingReason(s, it, n),
    totalBytes: usedBytes(s),
  };
}
