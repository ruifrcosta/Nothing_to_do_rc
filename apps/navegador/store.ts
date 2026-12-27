import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import type { EngineId } from '@nothing/services/web/engine';

/*
 * Dados do navegador guardados no telefone: histórico, favoritos, separadores abertos e preferências.
 * Os separadores privados nunca entram no histórico nem são guardados.
 */

export type Visit = { url: string; title: string; time?: number };
export type Prefs = { engine: EngineId; zoom: number };
export type SavedTabs = { tabs: { id: string; url: string; title: string; desktop: boolean }[]; active: string | null };

const DEFAULT_PREFS: Prefs = { engine: 'duckduckgo', zoom: 100 };
export const ZOOMS = [80, 90, 100, 110, 125, 150, 175, 200];

/** Favoritos de arranque, genéricos. A pessoa junta e remove os seus. */
const FAVORITOS_INICIAIS: Visit[] = [
  { title: 'Wikipédia', url: 'https://pt.wikipedia.org' },
  { title: 'Notícias', url: 'https://news.google.com/?hl=pt-PT&gl=AO&ceid=AO:pt-150' },
  { title: 'Tempo', url: 'https://www.windy.com' },
  { title: 'Mapas', url: 'https://www.openstreetmap.org' },
];

function createStore<T>(key: string, initial: T, clean: (v: unknown) => T) {
  let value = initial;
  const listeners = new Set<(v: T) => void>();
  const ready = load<unknown>(key, initial).then((v) => { value = clean(v); listeners.forEach((l) => l(value)); });
  return {
    ready,
    get: () => value,
    set(next: T) { value = next; save(key, next); listeners.forEach((l) => l(value)); },
    use(): T {
      const [v, setV] = useState<T>(value);
      useEffect(() => {
        listeners.add(setV);
        ready.then(() => setV(value));
        return () => { listeners.delete(setV); };
      }, []);
      return v;
    },
  };
}

const visits = (v: unknown): Visit[] => (Array.isArray(v) ? v.filter((x) => x && typeof x.url === 'string').map((x) => ({ url: String(x.url), title: String(x.title ?? x.url), time: Number(x.time) || undefined })) : []);

export const history = createStore<Visit[]>('browser:history', [], visits);
export const favourites = createStore<Visit[]>('browser:favs', FAVORITOS_INICIAIS, (v) => (Array.isArray(v) ? visits(v) : FAVORITOS_INICIAIS));
export const prefs = createStore<Prefs>('browser:prefs', DEFAULT_PREFS, (v) => {
  const p = { ...DEFAULT_PREFS, ...((v as Partial<Prefs>) ?? {}) };
  return { engine: p.engine, zoom: ZOOMS.includes(Number(p.zoom)) ? Number(p.zoom) : 100 };
});

/** Junta uma visita ao histórico (a mais recente primeiro, sem repetidos, até 400). */
export function addVisit(url: string, title: string) {
  const list = history.get();
  if (list[0]?.url === url && list[0]?.title === title) return;
  history.set([{ url, title: title || url, time: Date.now() }, ...list.filter((x) => x.url !== url)].slice(0, 400));
}

export function toggleFavourite(url: string, title: string): boolean {
  const list = favourites.get();
  if (list.some((f) => f.url === url)) { favourites.set(list.filter((f) => f.url !== url)); return false; }
  favourites.set([...list, { url, title: (title || url).slice(0, 60) }]);
  return true;
}

export const loadTabs = () => load<SavedTabs | null>('browser:tabs', null);
export const saveTabs = (t: SavedTabs) => save('browser:tabs', t);

/** Grupo de dias para o histórico: Hoje, Ontem ou a data. */
export function dayLabel(ms?: number) {
  if (!ms) return 'Antes';
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Hoje';
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  return `${d.getDate()} de ${meses[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? '' : ` de ${d.getFullYear()}`}`;
}
