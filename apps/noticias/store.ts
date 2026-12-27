import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { APP_AGENT } from '@nothing/core/env';
import { HttpError } from '@nothing/core/http';
import { load, save } from '@nothing/core/storage';
import { SOURCES } from './feeds';
import { bumpAffinity, decodeBytes, mergeItems, normalizeUrl, ogImage, parseFeed, type Affinity, type Item, type Topic } from './rss';

/*
 * Estado das Notícias: feeds guardados no telefone (para ler sem ligação), histórico de leitura
 * (só no telefone, usado para ordenar "Para si"), artigos guardados e fontes silenciadas.
 */

const KEY = {
  cache: 'news:cache:v2',
  read: 'news:read',
  affinity: 'news:affinity',
  saved: 'news:saved',
  muted: 'news:muted',
  seen: 'news:lastSeen',
  og: 'news:og',
};
const MAX_READ = 400;
const MAX_SAVED = 200;
const FRESH_MS = 10 * 60 * 1000;

/** Pedido de texto (RSS ou HTML) com tempo limite, codificação correcta e mensagens em português. */
export async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8', 'Accept-Language': 'pt-PT,pt;q=0.9', ...(Platform.OS === 'web' ? {} : { 'User-Agent': APP_AGENT }) },
    });
    if (!res.ok) throw new HttpError(`A fonte respondeu com erro ${res.status}.`, res.status);
    const type = res.headers?.get?.('content-type') ?? null;
    // Bytes primeiro, para respeitar a codificação (sites em ISO-8859-1 apareciam com sinais estragados).
    try {
      if (typeof res.arrayBuffer === 'function') {
        const buf = await res.clone().arrayBuffer();
        if (buf && buf.byteLength > 0) return decodeBytes(new Uint8Array(buf), type);
      }
    } catch {}
    return await res.text();
  } catch (e: any) {
    if (e instanceof HttpError) throw e;
    if (e?.name === 'AbortError') throw new HttpError('A fonte demorou demasiado a responder.', undefined, 'timeout');
    throw new HttpError('Sem ligação à fonte. Verifique a internet.', undefined, 'network');
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- pequena loja com avisos ---------- */

export type NewsState = {
  items: Item[];
  /** Hora da última actualização com sucesso (ms), ou null. */
  at: number | null;
  loading: boolean;
  /** Erro da última tentativa, quando não veio nada de novo. */
  error: string | null;
  /** Fontes que falharam na última tentativa (nomes). */
  failed: string[];
  /** A lista mostrada vem do telefone (última vez), não da rede. */
  offline: boolean;
  read: string[];
  affinity: Affinity;
  saved: Item[];
  muted: string[];
  /** Hora da visita anterior, para contar as notícias novas. */
  lastSeen: number | null;
  ready: boolean;
};

let state: NewsState = { items: [], at: null, loading: false, error: null, failed: [], offline: false, read: [], affinity: {}, saved: [], muted: [], lastSeen: null, ready: false };
const subs = new Set<(s: NewsState) => void>();
function set(p: Partial<NewsState>) {
  state = { ...state, ...p };
  subs.forEach((f) => f(state));
}
export const getNews = () => state;

type Cache = { at: number; lists: Record<string, Item[]> };
let lists: Record<string, Item[]> = {};

const validItem = (x: any): x is Item => !!x && typeof x.title === 'string' && typeof x.url === 'string' && Array.isArray(x.sections);
const visible = (muted: string[]) => mergeItems(Object.entries(lists).filter(([id]) => !muted.includes(id)).map(([, l]) => l));

let initP: Promise<void> | null = null;
/** Lê do telefone a última versão e as preferências. Só corre uma vez. */
export function initNews(): Promise<void> {
  if (initP) return initP;
  initP = (async () => {
    const [cache, read, affinity, saved, muted, seen] = await Promise.all([
      load<Cache | null>(KEY.cache, null),
      load<string[]>(KEY.read, []),
      load<Affinity>(KEY.affinity, {}),
      load<Item[]>(KEY.saved, []),
      load<string[]>(KEY.muted, []),
      load<number | null>(KEY.seen, null),
    ]);
    const cleanLists: Record<string, Item[]> = {};
    if (cache && cache.lists && typeof cache.lists === 'object') {
      for (const [id, l] of Object.entries(cache.lists)) if (Array.isArray(l)) cleanLists[id] = l.filter(validItem);
    }
    lists = cleanLists;
    const m = Array.isArray(muted) ? muted.filter((x) => typeof x === 'string') : [];
    set({
      items: visible(m),
      at: cache && typeof cache.at === 'number' ? cache.at : null,
      offline: !!cache,
      read: Array.isArray(read) ? read.filter((x) => typeof x === 'string') : [],
      affinity: affinity && typeof affinity === 'object' ? affinity : {},
      saved: Array.isArray(saved) ? saved.filter(validItem) : [],
      muted: m,
      lastSeen: typeof seen === 'number' ? seen : null,
      ready: true,
    });
  })().catch(() => { set({ ready: true }); });
  return initP;
}

let inflight: Promise<void> | null = null;
/** Vai buscar todas as fontes não silenciadas. As que falham ficam com a última versão guardada. */
export function refreshNews(force = false): Promise<void> {
  if (inflight) return inflight;
  if (!force && state.at && Date.now() - state.at < FRESH_MS && state.items.length) return Promise.resolve();
  inflight = (async () => {
    await initNews();
    set({ loading: true, error: null });
    const active = SOURCES.filter((s) => !state.muted.includes(s.id));
    const results = await Promise.allSettled(active.map(async (s) => {
      const xml = await fetchText(s.url);
      const items = parseFeed(xml, s).slice(0, 40);
      if (!items.length) throw new Error('A fonte não devolveu notícias.');
      return [s.id, items] as const;
    }));
    const failed: string[] = [];
    let ok = 0;
    let firstError: string | null = null;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') { lists[r.value[0]] = r.value[1]; ok++; }
      else { failed.push(active[i].name); firstError ??= r.reason?.message ?? 'As fontes não responderam.'; }
    });
    const items = visible(state.muted);
    if (ok > 0) {
      const at = Date.now();
      save(KEY.cache, { at, lists } satisfies Cache);
      set({ items, at, loading: false, failed, offline: false, error: null });
    } else {
      set({ items, loading: false, failed, offline: items.length > 0, error: firstError ?? 'As fontes não responderam.' });
    }
  })().finally(() => { inflight = null; });
  return inflight;
}

/** Guarda a hora desta visita (para contar as novas da próxima vez). */
export function markVisit() {
  const now = Date.now();
  save(KEY.seen, now);
}

/* ---------- leitura, guardados, fontes ---------- */

export function markRead(item: Pick<Item, 'url' | 'sections'>) {
  const k = normalizeUrl(item.url);
  if (state.read.includes(k)) return;
  const read = [...state.read, k].slice(-MAX_READ);
  const affinity = bumpAffinity(state.affinity, (item.sections ?? []) as Topic[]);
  save(KEY.read, read);
  save(KEY.affinity, affinity);
  set({ read, affinity });
}

export const isSaved = (url: string) => state.saved.some((s) => normalizeUrl(s.url) === normalizeUrl(url));
export function toggleSaved(item: Item): boolean {
  const k = normalizeUrl(item.url);
  const exists = state.saved.some((s) => normalizeUrl(s.url) === k);
  const saved = exists ? state.saved.filter((s) => normalizeUrl(s.url) !== k) : [{ ...item }, ...state.saved].slice(0, MAX_SAVED);
  save(KEY.saved, saved);
  set({ saved });
  return !exists;
}

export function setMuted(sourceId: string, mute: boolean) {
  const muted = mute ? [...new Set([...state.muted, sourceId])] : state.muted.filter((x) => x !== sourceId);
  save(KEY.muted, muted);
  set({ muted, items: visible(muted) });
  // Fonte reactivada sem nada guardado: vai buscá-la.
  if (!mute && !lists[sourceId]?.length) refreshNews(true).catch(() => {});
}

export function clearHistory() {
  save(KEY.read, []);
  save(KEY.affinity, {});
  set({ read: [], affinity: {} });
}

/* ---------- imagem de partilha (quando o RSS não traz imagem) ---------- */

let og: Record<string, string | null> | null = null;
const ogWait = new Map<string, Promise<string | undefined>>();
async function ogMap() {
  if (!og) { const m = await load<Record<string, string | null>>(KEY.og, {}); og = m && typeof m === 'object' ? m : {}; }
  return og;
}
export async function pageImage(url: string, html?: string): Promise<string | undefined> {
  const map = await ogMap();
  const k = normalizeUrl(url);
  if (k in map) return map[k] ?? undefined;
  if (html) { const v = ogImage(html, url); remember(k, v); return v; }
  if (ogWait.has(k)) return ogWait.get(k);
  const p = fetchText(url, 10000).then((h) => { const v = ogImage(h, url); remember(k, v); return v; }).catch(() => undefined).finally(() => ogWait.delete(k));
  ogWait.set(k, p);
  return p;
}
function remember(k: string, v: string | undefined) {
  if (!og) return;
  og[k] = v ?? null;
  const keys = Object.keys(og);
  if (keys.length > 300) for (const old of keys.slice(0, keys.length - 300)) delete og[old];
  save(KEY.og, og);
}

/** Imagem da notícia: a do RSS ou, sem ela, a imagem de partilha da página. */
export function useItemImage(item: Pick<Item, 'url' | 'image'> | null | undefined, enabled = true): string | undefined {
  const [img, setImg] = useState<string | undefined>(item?.image);
  useEffect(() => {
    setImg(item?.image);
    if (!item || item.image || !enabled) return;
    let alive = true;
    pageImage(item.url).then((v) => { if (alive && v) setImg(v); });
    return () => { alive = false; };
  }, [item?.url, item?.image, enabled]);
  return img;
}

/** Estado das Notícias, sempre actual. Carrega o guardado e actualiza se tiver mais de 10 minutos. */
export function useNews(autoRefresh = true): NewsState {
  const [s, setS] = useState<NewsState>(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    initNews().then(() => { if (autoRefresh) refreshNews(false).catch(() => {}); });
    return () => { subs.delete(setS); };
  }, [autoRefresh]);
  return s;
}
