import { useEffect, useState } from 'react';
import { defineMigrations, safeAll, safeRun } from '@nothing/core/db';
import { load, save } from '@nothing/core/storage';
import { newId } from '@nothing/core/schema';
import { addTopic, asPaper, newCard, normTopic, reviewStreak, schedule, type Card, type Grade, type Paper } from './logic';

/*
 * Dados do Estudo, só no telefone (SQLite, ficheiro nothing.db): artigos guardados com notas,
 * cartões de repetição espaçada, registo das revisões e temas de estudo. Nada é enviado para fora.
 */

defineMigrations('estudo', [
  `create table if not exists estudo_papers (
     key text primary key,
     data text not null,
     note text not null default '',
     saved_at integer not null
   );`,
  `create table if not exists estudo_cards (
     id text primary key,
     front text not null,
     back text not null,
     paper_key text,
     ef real not null,
     interval integer not null,
     reps integer not null,
     lapses integer not null,
     due text not null,
     created_at integer not null
   );
   create index if not exists estudo_cards_due on estudo_cards (due);`,
  `create table if not exists estudo_reviews (
     id integer primary key autoincrement,
     at integer not null,
     card_id text not null,
     grade integer not null
   );`,
  `create table if not exists estudo_topics (
     topic text primary key,
     added_at integer not null
   );`,
]);

type Area = 'papers' | 'cards' | 'topics';
const subs: Record<Area, Set<() => void>> = { papers: new Set(), cards: new Set(), topics: new Set() };
const notify = (a: Area) => subs[a].forEach((f) => { try { f(); } catch {} });

function useLive<T>(area: Area, read: () => Promise<T>, initial: T): { data: T; ready: boolean } {
  const [state, setState] = useState<{ data: T; ready: boolean }>({ data: initial, ready: false });
  useEffect(() => {
    let live = true;
    const run = () => { read().then((d) => { if (live) setState({ data: d, ready: true }); }).catch(() => { if (live) setState((s) => ({ ...s, ready: true })); }); };
    run();
    subs[area].add(run);
    return () => { live = false; subs[area].delete(run); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area]);
  return state;
}

/** Data de hoje, AAAA-MM-DD, na hora local do telefone. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ---------- biblioteca ---------- */

export type Saved = { paper: Paper; note: string; savedAt: number };

export async function getLibrary(): Promise<Saved[]> {
  const rows = await safeAll<{ key: string; data: string; note: string; saved_at: number }>('select key, data, note, saved_at from estudo_papers order by saved_at desc');
  const out: Saved[] = [];
  for (const r of rows) {
    let raw: unknown = null;
    try { raw = JSON.parse(r.data); } catch {}
    const paper = asPaper(raw);
    if (paper) out.push({ paper: { ...paper, key: r.key }, note: r.note ?? '', savedAt: r.saved_at });
  }
  return out;
}
export const useLibrary = () => useLive('papers', getLibrary, [] as Saved[]);

export async function savePaper(p: Paper): Promise<boolean> {
  const ok = await safeRun(
    'insert into estudo_papers (key, data, note, saved_at) values (?, ?, ?, ?) on conflict(key) do update set data = excluded.data',
    [p.key, JSON.stringify(p), '', Date.now()],
  );
  notify('papers');
  return ok;
}
export async function removePaper(key: string) {
  await safeRun('delete from estudo_papers where key = ?', [key]);
  notify('papers');
}
export async function setNote(key: string, note: string) {
  await safeRun('update estudo_papers set note = ? where key = ?', [note.slice(0, 20000), key]);
  notify('papers');
}

/* ---------- cartões ---------- */

type CardRow = { id: string; front: string; back: string; paper_key: string | null; ef: number; interval: number; reps: number; lapses: number; due: string; created_at: number };
const toCard = (r: CardRow): Card => ({
  id: r.id, front: r.front, back: r.back, paperKey: r.paper_key ?? undefined, ef: Number(r.ef) || 2.5, interval: Number(r.interval) || 0,
  reps: Number(r.reps) || 0, lapses: Number(r.lapses) || 0, due: r.due, createdAt: Number(r.created_at) || 0,
});

export async function getCards(): Promise<Card[]> {
  const rows = await safeAll<CardRow>('select * from estudo_cards order by created_at desc');
  return rows.map(toCard);
}
export const useCards = () => useLive('cards', getCards, [] as Card[]);

async function writeCard(c: Card) {
  return safeRun(
    `insert into estudo_cards (id, front, back, paper_key, ef, interval, reps, lapses, due, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict(id) do update set front = excluded.front, back = excluded.back, ef = excluded.ef, interval = excluded.interval,
       reps = excluded.reps, lapses = excluded.lapses, due = excluded.due`,
    [c.id, c.front, c.back, c.paperKey ?? null, c.ef, c.interval, c.reps, c.lapses, c.due, c.createdAt],
  );
}

/** Cria cartões (ignora frentes vazias). Devolve quantos ficaram guardados. */
export async function addCards(list: { front: string; back: string }[], paperKey?: string): Promise<number> {
  let n = 0;
  const t = today();
  for (const x of list) {
    if (!x.front.trim() || !x.back.trim()) continue;
    if (await writeCard(newCard(newId(), x.front.slice(0, 2000), x.back.slice(0, 4000), t, paperKey))) n++;
  }
  notify('cards');
  return n;
}
export async function updateCard(c: Card, front: string, back: string) {
  await writeCard({ ...c, front: front.trim().slice(0, 2000), back: back.trim().slice(0, 4000) });
  notify('cards');
}
export async function deleteCard(id: string) {
  await safeRun('delete from estudo_cards where id = ?', [id]);
  notify('cards');
}

/** Regista a resposta e marca a próxima revisão. */
export async function reviewCard(c: Card, grade: Grade): Promise<Card> {
  const next = schedule(c, grade, today());
  await writeCard(next);
  await safeRun('insert into estudo_reviews (at, card_id, grade) values (?, ?, ?)', [Date.now(), c.id, grade]);
  await safeRun('delete from estudo_reviews where at < ?', [Date.now() - 365 * 86_400_000]);
  notify('cards');
  return next;
}

/** Revisões feitas hoje. */
export async function reviewedToday(): Promise<number> {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const r = await safeAll<{ n: number }>('select count(*) as n from estudo_reviews where at >= ?', [d.getTime()]);
  return Number(r[0]?.n ?? 0);
}
export const useReviewedToday = () => useLive('cards', reviewedToday, 0);

/** Dias seguidos com revisões (a partir do registo de revisões do último ano). */
export async function reviewStreakDays(): Promise<number> {
  const rows = await safeAll<{ at: number }>('select at from estudo_reviews where at >= ? order by at desc', [Date.now() - 400 * 86_400_000]);
  return reviewStreak(rows.map((r) => Number(r.at)));
}
export const useReviewStreak = () => useLive('cards', reviewStreakDays, 0);

/* ---------- temas ---------- */

export async function getTopics(): Promise<string[]> {
  const rows = await safeAll<{ topic: string }>('select topic from estudo_topics order by added_at');
  return rows.map((r) => r.topic);
}
export const useTopics = () => useLive('topics', getTopics, [] as string[]);

export async function addStudyTopic(t: string): Promise<boolean> {
  const list = await getTopics();
  const next = addTopic(list, t);
  if (next === list) return false;
  await safeRun('insert or ignore into estudo_topics (topic, added_at) values (?, ?)', [normTopic(t), Date.now()]);
  notify('topics');
  return true;
}
export async function removeStudyTopic(t: string) {
  await safeRun('delete from estudo_topics where topic = ?', [t]);
  notify('topics');
}

/* ---------- cache do "Para si" ---------- */

type Feed = { at: number; key: string; papers: Paper[] };
const FEED_KEY = 'estudo:feed';
export const FEED_TTL = 6 * 3600_000;

export async function cachedFeed(key: string, maxAge = FEED_TTL): Promise<Paper[] | null> {
  const f = await load<Feed | null>(FEED_KEY, null);
  if (!f || f.key !== key || !Array.isArray(f.papers) || Date.now() - f.at > maxAge) return null;
  return f.papers.map(asPaper).filter((p): p is Paper => !!p);
}
export const storeFeed = (key: string, papers: Paper[]) => save<Feed>(FEED_KEY, { at: Date.now(), key, papers: papers.slice(0, 40) });
