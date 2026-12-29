import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { getJson } from '@nothing/core/http';
import { load } from '@nothing/core/storage';
import { Ponto } from '@nothing/native';
import { PontoAdBlock } from '@nothing/native/adblock';
import { getPlace, type Place } from '@nothing/services/geo/location';
import { getWeather, type Weather } from '@nothing/services/geo/weather';
import { getTimer, listAlarms } from '@nothing/services/relogio/clock';
import { nextTrigger, type Alarm, type Timer } from '@nothing/services/relogio/logic';
import { getInsights, type Insight } from '@nothing/services/dados/insights';
import { readEvents } from '@nothing/app-agenda';
import type { InboxItem } from '@nothing/app-chat/backend';
import { getLibrary, type Saved } from '@nothing/app-estudo/store';
import { getRandomVerse } from '@nothing/app-biblia/api';
import { useHubData, type HubData } from '@nothing/app-saude/hub/data';
import { listMedia } from '@nothing/app-ficheiros/media';
import type { MediaItem } from '@nothing/native/ficheiros';
import { useHomeSignals } from '../accoes';
import type { HomeSignals } from '../../agentico/contexto';
import { useFonte } from './base';

/*
 * Dados dos widgets, lidos das apps do NOTHING (nunca de outras apps): fontes partilhadas com um temporizador
 * cada (agenda, tempo, alarmes, mensagens, leituras) e dois "alimentadores" para os dados que só existem como
 * hooks das apps (Saúde Hoje e os sinais do ecrã inicial): montam uma só vez, e só enquanto um widget os pede.
 */

// ---- alimentadores: um hook da app, montado uma vez, partilhado por todos os widgets

type Feed<T> = { value: T | undefined; subs: Set<(v: T) => void>; demand: number; dsubs: Set<(n: number) => void> };
const feed = <T,>(): Feed<T> => ({ value: undefined, subs: new Set(), demand: 0, dsubs: new Set() });
function useFeed<T>(f: Feed<T>, enabled = true): T | undefined {
  const [v, setV] = useState<T | undefined>(f.value);
  useEffect(() => {
    if (!enabled) return;
    f.subs.add(setV);
    f.demand++;
    f.dsubs.forEach((d) => d(f.demand));
    if (f.value !== undefined) setV(f.value);
    return () => { f.subs.delete(setV); f.demand--; f.dsubs.forEach((d) => d(f.demand)); };
  }, [f, enabled]);
  return v;
}
function Pump<T>({ f, use }: { f: Feed<T>; use: () => T }) {
  const v = use();
  useEffect(() => { f.value = v; f.subs.forEach((s) => s(v)); }, [f, v]);
  return null;
}
function FeedHost<T>({ f, use }: { f: Feed<T>; use: () => T }) {
  const [n, setN] = useState(f.demand);
  useEffect(() => { f.dsubs.add(setN); setN(f.demand); return () => { f.dsubs.delete(setN); }; }, [f]);
  return n > 0 ? <Pump f={f} use={use} /> : null;
}

const hubFeed = feed<HubData>();
const signalsFeed = feed<HomeSignals>();
const useHubLight = () => useHubData({ light: true });

/** Montar uma vez no ecrã inicial: alimenta os widgets da Saúde e os que dependem dos sinais do momento. */
export function WidgetFeeders() {
  return <><FeedHost f={hubFeed} use={useHubLight} /><FeedHost f={signalsFeed} use={useHomeSignals} /></>;
}
/** Dados do Saúde Hoje (jejum, água, passos, sono, humor, refeições, treino), partilhados. */
export const useHub = (enabled = true) => useFeed(hubFeed, enabled);
/** Sinais do momento (bateria, jejum, música, mensagens, próximo evento), partilhados. */
export const useSignals = (enabled = true) => useFeed(signalsFeed, enabled);

// ---- fontes partilhadas

const MIN = 60000;

export type EventLite = { title: string; start: number; end: number; allDay: boolean; location: string | null };
export type AgendaState = { status: 'ok' | 'denied' | 'unsupported' | 'error'; events: EventLite[] };
async function readAgenda(): Promise<AgendaState> {
  if (Platform.OS === 'web') return { status: 'unsupported', events: [] };
  const r = await readEvents(3);
  if (r.status === 'denied') return { status: 'denied', events: [] };
  const events = (r.events ?? []).map((e) => ({ title: e.title, start: e.start.getTime(), end: e.end.getTime(), allDay: !!e.allDay, location: e.location || null }))
    .filter((e) => e.end > Date.now()).sort((a, b) => a.start - b.start);
  return { status: r.status === 'error' ? 'error' : r.status === 'unsupported' ? 'unsupported' : 'ok', events };
}
export const useAgenda = () => useFonte('agenda', readAgenda, 5 * MIN);

export type HourPoint = { t: number; temp: number; code: number };
export type Sky = { place: Place; now: Weather; hours: HourPoint[] };
async function readSky(): Promise<Sky> {
  const place = await getPlace();
  const [now, hourly] = await Promise.all([
    getWeather(place.lat, place.lon),
    getJson<any>(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat.toFixed(3)}&longitude=${place.lon.toFixed(3)}&hourly=temperature_2m,weather_code&forecast_days=2&timezone=auto`, { ttlMs: 30 * MIN }).catch(() => null),
  ]);
  const hours: HourPoint[] = [];
  const times: string[] = hourly?.hourly?.time ?? [];
  const cut = Date.now() - 30 * MIN;
  times.forEach((iso, i) => {
    const t = new Date(iso).getTime();
    if (t >= cut && hours.length < 12) hours.push({ t, temp: hourly.hourly.temperature_2m[i], code: hourly.hourly.weather_code[i] });
  });
  return { place, now, hours };
}
/** Tempo actual e próximas horas (Open-Meteo, a fonte que o NOTHING já usa), com o lugar. */
export const useSky = () => useFonte('tempo', readSky, 30 * MIN);
/** Só o lugar, para o céu calculado (sol e lua). */
export const usePlace = () => useFonte('lugar', () => getPlace(), 60 * MIN);

export type AlarmsState = { next: { at: number; label: string } | null; count: number; list: Alarm[] };
async function readAlarms(): Promise<AlarmsState> {
  const list = await listAlarms();
  const now = Date.now();
  const next = list.filter((a) => a.enabled).map((a) => ({ at: nextTrigger(a, now), label: a.label })).filter((x): x is { at: number; label: string } => x.at !== null).sort((a, b) => a.at - b.at)[0] ?? null;
  return { next, count: list.filter((a) => a.enabled).length, list };
}
export const useAlarms = () => useFonte('alarmes', readAlarms, MIN);
export const useTimer = () => useFonte<Timer>('temporizador', () => getTimer(), 15000);
export type StopwatchLite = { running: boolean; startedAt: number; accumulated: number; laps: number[] };
export const useStopwatch = () => useFonte<StopwatchLite | null>('cronometro', () => load<StopwatchLite | null>('relogio:cronometro', null), 15000);
export const useCities = () => useFonte<string[]>('cidades', () => load<string[]>('relogio:cidades', ['lisboa', 'saopaulo', 'maputo', 'londres']), 5 * MIN);

// As Conversas carregam só quando um widget as pede (ligação em tempo real e cifra ficam fora do arranque).
export const useInbox = () => useFonte<InboxItem[]>('conversas', async () => {
  const { cachedInbox } = require('@nothing/app-chat/backend') as typeof import('@nothing/app-chat/backend');
  const r = await cachedInbox();
  return Array.isArray(r) ? r.filter((c) => !c.blocked) : [];
}, MIN);
export const useInsightsList = () => useFonte<Insight[]>('leituras', async () => (await getInsights()).list ?? [], 10 * MIN);
export const useLibrary = () => useFonte<Saved[]>('estudo', () => getLibrary(), 10 * MIN);

export type Verse = { ref: string; text: string };
/** Versículo do dia, com a mesma chave que a Bíblia guarda (lido uma vez por dia). */
export const useVerse = () => useFonte<Verse | null>('biblia', async () => {
  const key = `bible:vod:${new Date().toDateString()}`;
  const stored = await load<Verse | null>(key, null);
  if (stored) return stored;
  return getRandomVerse();
}, 60 * MIN);
export const useBibleLast = () => useFonte<{ bookId: string; chapter: number } | null>('biblia:ultima', () => load('bible:last', null), 10 * MIN);

export type RadioFav = { stationuuid: string; name: string; url_resolved: string; country: string; countrycode?: string; codec: string; bitrate: number; homepage: string; tags: string; favicon?: string };
export const useRadioFavs = () => useFonte<RadioFav[]>('radio', async () => { const v = await load<RadioFav[]>('music:favs', []); return Array.isArray(v) ? v.filter((x) => x?.stationuuid) : []; }, 5 * MIN);

export type AdStats = { running: boolean; today: number; total: number } | null;
export const useAdBlock = () => useFonte<AdStats>('anuncios', async () => {
  if (!PontoAdBlock) return null;
  const st = PontoAdBlock.status();
  const s = PontoAdBlock.stats(0);
  return { running: !!st.running, today: s.today, total: s.total };
}, 60000);

export const useAppStorage = () => useFonte<{ cache: number; data: number } | null>('espaco', async () => (Ponto ? Ponto.storageInfo() : null), 10 * MIN);

export const useRecentFiles = () => useFonte<MediaItem[] | null>('ficheiros', async () => {
  const r = await listMedia('documents', 'data', '', 0, 6);
  return r.error ? null : r.items;
}, 10 * MIN);
export const usePhotos = () => useFonte<MediaItem[] | null>('fotografias', async () => {
  const r = await listMedia('images', 'data', '', 0, 40);
  return r.error ? null : r.items;
}, 30 * MIN);

export const useIntent = () => useFonte<{ text: string; done: boolean } | null>('intencao', async () => {
  const d = new Date();
  const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const v = await load<{ text?: unknown; done?: unknown } | null>(`motivation:intent:${k}`, null);
  return v && typeof v.text === 'string' && v.text.trim() ? { text: v.text.trim(), done: !!v.done } : null;
}, 5 * MIN);
