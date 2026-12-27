import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { load, save } from '@nothing/core/storage';
import type { Kind, Media } from './api';

/*
 * Listas pessoais (A ver, Vistos, Planeado), progresso por episódio ou capítulo e
 * lembretes de estreia. Tudo guardado no telefone; os lembretes são eventos no calendário do Android.
 */

export type ListId = 'aver' | 'vistos' | 'planeado';
export const LIST_IDS: ListId[] = ['aver', 'planeado', 'vistos'];
export const listLabel = (l: ListId, kind: Kind) =>
  l === 'planeado' ? 'Planeado' : kind === 'anime' ? (l === 'aver' ? 'A ver' : 'Vistos') : (l === 'aver' ? 'A ler' : 'Lidos');

export type Entry = {
  id: string; kind: Kind; title: string; cover?: string; list: ListId; progress: number; total?: number;
  updatedAt: number; next?: { episode: number; at: number }; reminder?: { eventId: string; episode: number; at: number };
};

const KEY = 'anime:lists';
let entries: Record<string, Entry> = {};
let ready = false;
let loading: Promise<void> | null = null;
const subs = new Set<(e: Record<string, Entry>) => void>();

function ensure() {
  if (ready) return Promise.resolve();
  loading ??= load<Record<string, Entry>>(KEY, {}).then((e) => { entries = e && typeof e === 'object' ? e : {}; ready = true; subs.forEach((f) => f(entries)); });
  return loading;
}
function emit(next: Record<string, Entry>) {
  entries = next;
  save(KEY, entries);
  subs.forEach((f) => f(entries));
}

export function useEntries() {
  const [e, setE] = useState(entries);
  const [ok, setOk] = useState(ready);
  useEffect(() => {
    const f = (x: Record<string, Entry>) => { setE(x); setOk(true); };
    subs.add(f);
    ensure().then(() => { setE(entries); setOk(true); });
    return () => { subs.delete(f); };
  }, []);
  return { entries: e, ready: ok };
}

const totalOf = (m: Media) => (m.kind === 'anime' ? m.episodes : m.chapters);

export function setList(m: Media, list: ListId) {
  const cur = entries[m.id];
  const total = totalOf(m) ?? cur?.total;
  const progress = list === 'vistos' && total ? total : cur?.progress ?? 0;
  emit({ ...entries, [m.id]: { ...cur, id: m.id, kind: m.kind, title: m.title, cover: m.cover, list, progress, total, next: m.next, updatedAt: Date.now() } });
}

export async function removeEntry(id: string) {
  const cur = entries[id];
  if (cur?.reminder) await deleteEvent(cur.reminder.eventId);
  const next = { ...entries };
  delete next[id];
  emit(next);
}

/** Marca até ao episódio (ou capítulo) n. Ao chegar ao fim, passa para Vistos. */
export function setProgress(m: Media, n: number) {
  const cur = entries[m.id];
  const total = totalOf(m) ?? cur?.total;
  const value = Math.max(0, total ? Math.min(total, n) : n);
  const list: ListId = total && value >= total ? 'vistos' : cur?.list === 'vistos' && total && value < total ? 'aver' : cur?.list ?? 'aver';
  emit({ ...entries, [m.id]: { ...cur, id: m.id, kind: m.kind, title: m.title, cover: m.cover, list, progress: value, total, next: m.next, updatedAt: Date.now() } });
}

/** Actualiza dados que mudam (capa, total, próximo episódio) quando a ficha é aberta. */
export function refreshEntry(m: Media) {
  const cur = entries[m.id];
  if (!cur) return;
  const total = totalOf(m) ?? cur.total;
  if (cur.cover === m.cover && cur.total === total && cur.next?.at === m.next?.at && cur.title === m.title) return;
  emit({ ...entries, [m.id]: { ...cur, title: m.title, cover: m.cover, total, next: m.next } });
}

// ---- lembretes no calendário

async function deleteEvent(id: string) {
  if (Platform.OS === 'web') return;
  try { await Calendar.deleteEventAsync(id); } catch {}
}

async function writableCalendar(): Promise<{ id: string | null; error?: string }> {
  if (Platform.OS === 'web') return { id: null, error: 'Os lembretes só funcionam na app instalada no telefone.' };
  try {
    const perm = await Calendar.requestCalendarPermissionsAsync();
    if (perm.status !== 'granted') return { id: null, error: 'Sem acesso ao calendário. Dê a permissão nas definições do Android para receber lembretes de estreia.' };
    const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const c = cals.find((x) => x.allowsModifications && x.isPrimary) ?? cals.find((x) => x.allowsModifications);
    return c ? { id: c.id } : { id: null, error: 'Não há nenhum calendário onde se possa escrever. Adicione uma conta com calendário ao telefone.' };
  } catch {
    return { id: null, error: 'O calendário do telefone não respondeu. Tente de novo.' };
  }
}

/** Cria um evento à hora de estreia do próximo episódio, com alarme no momento. Guarda a série em A ver se ainda não estiver numa lista. */
export async function addReminder(m: Media): Promise<string | null> {
  if (!m.next || m.next.at < Date.now()) return 'Esta série não tem nenhum episódio anunciado.';
  const cal = await writableCalendar();
  if (!cal.id) return cal.error ?? 'Não foi possível criar o lembrete.';
  try {
    const start = new Date(m.next.at);
    const eventId = await Calendar.createEventAsync(cal.id, {
      title: `Episódio ${m.next.episode} de ${m.title}`, startDate: start, endDate: new Date(m.next.at + (m.duration ?? 24) * 60000),
      alarms: [{ relativeOffset: 0 }], notes: 'Lembrete de estreia da app Anime e manga do NOTHING. Veja o episódio no serviço oficial.',
    });
    if (!entries[m.id]) setList(m, 'aver');
    const cur = entries[m.id];
    if (cur?.reminder) await deleteEvent(cur.reminder.eventId);
    emit({ ...entries, [m.id]: { ...entries[m.id], reminder: { eventId, episode: m.next.episode, at: m.next.at } } });
    return null;
  } catch {
    return 'Não foi possível criar o evento no calendário. Tente de novo.';
  }
}

export async function cancelReminder(id: string) {
  const cur = entries[id];
  if (!cur?.reminder) return;
  await deleteEvent(cur.reminder.eventId);
  const next = { ...cur };
  delete next.reminder;
  emit({ ...entries, [id]: next });
}

// ---- episódios vistos nos canais oficiais do YouTube

const YT_KEY = 'anime:vistosYt';
let watched: Record<string, number> = {};
let watchedReady = false;
let watchedLoading: Promise<void> | null = null;
const watchedSubs = new Set<(w: Record<string, number>) => void>();

function ensureWatched() {
  if (watchedReady) return Promise.resolve();
  watchedLoading ??= load<Record<string, number>>(YT_KEY, {}).then((w) => {
    watched = w && typeof w === 'object' ? w : {};
    watchedReady = true;
    watchedSubs.forEach((f) => f(watched));
  }).catch(() => { watchedReady = true; });
  return watchedLoading;
}

/** Marca ou desmarca um vídeo como visto. Guarda no máximo os 2000 mais recentes. */
export async function setWatchedVideo(videoId: string, on: boolean) {
  await ensureWatched();
  const next = { ...watched };
  if (on) next[videoId] = Date.now(); else delete next[videoId];
  const keys = Object.keys(next);
  if (keys.length > 2000) keys.sort((a, b) => next[a] - next[b]).slice(0, keys.length - 2000).forEach((k) => delete next[k]);
  watched = next;
  save(YT_KEY, watched);
  watchedSubs.forEach((f) => f(watched));
}

export function useWatchedVideos() {
  const [w, setW] = useState(watched);
  useEffect(() => {
    const f = (x: Record<string, number>) => setW(x);
    watchedSubs.add(f);
    ensureWatched().then(() => setW(watched));
    return () => { watchedSubs.delete(f); };
  }, []);
  return w;
}
