import { load, save } from '@nothing/core/storage';
import { getSetting, loadRows } from '@nothing/core/db';
import { getModule } from '@nothing/core/registry';
import { stats as learnStats } from '@nothing/core/learn';
import { getFasting } from '../fasting/store';
import { isComplete } from '../fasting/logic';
import { KEYS, DEFAULT_SETTINGS, addDays, dayKey, doneValue, isScheduled, nightMinutes, read, valueOn, waterGoalOf, waterOn, type Checks, type Entry, type Habit, type Night, type Settings, type WaterLog } from '../wellbeing/store';
import { loadTreino } from '@nothing/services/treino/ponte';
import { getHealth } from './connect';
import { ME_AREAS, type MeArea, type MeSnapshot, type Num } from './insights';

/*
 * Junta os dados do próprio utilizador no NOTHING para a Visão 360. Só lê (nunca cria contas ou listas
 * nas outras apps) e só no telefone. As preferências ficam em health:me (fora da sincronização).
 */

export type MePrefs = { areas: MeArea[]; phrase: boolean };
const PREFS = 'health:me';
export const DEFAULT_ME: MePrefs = { areas: [...ME_AREAS], phrase: false };
export async function loadMePrefs(): Promise<MePrefs> {
  const v = await load<Partial<MePrefs> | null>(PREFS, null);
  const areas = Array.isArray(v?.areas) ? v!.areas.filter((a): a is MeArea => ME_AREAS.includes(a as MeArea)) : DEFAULT_ME.areas;
  return { areas, phrase: !!v?.phrase };
}
export const saveMePrefs = (p: MePrefs) => save(PREFS, p);

async function rows<T>(table: string, legacyKey: string): Promise<T[]> {
  try {
    const r = await loadRows<T>(table);
    if (r.length) return r;
  } catch {}
  const l = await load<T[]>(legacyKey, []);
  return Array.isArray(l) ? l : [];
}

type Tx = { type: string; accountId: string; amount: number; date: string };
type Account = { id: string; currency: string };
type Task = { done: boolean; doneAt?: number };

export async function buildSnapshot(areas: MeArea[], now = new Date()): Promise<MeSnapshot> {
  const on = new Set(areas);
  const days = Array.from({ length: 14 }, (_, i) => dayKey(addDays(now, i - 13)));
  const idx = new Map(days.map((d, i) => [d, i]));
  const empty = (): Num[] => days.map(() => null);
  const zeros = () => days.map(() => 0);

  const snap: MeSnapshot = {
    days, steps: empty(), sleepMin: empty(), waterMl: empty(), waterGoal: 2000, restingHr: empty(), weightKg: empty(),
    workouts: zeros(), workoutMin: zeros(), fastingH: zeros(), fastsDone: zeros(), habitsFrac: empty(), mood: empty(), tasksDone: zeros(),
    spending: null, reading: null, music: null, phone: null,
  };

  // Bem-estar e relógio
  let settings: Settings = DEFAULT_SETTINGS;
  try { settings = { ...DEFAULT_SETTINGS, ...(await read<Settings>(KEYS.settings, DEFAULT_SETTINGS)) }; } catch {}
  snap.waterGoal = waterGoalOf(settings);
  const hc = await getHealth().catch(() => null);
  if (on.has('saude') || on.has('sono')) {
    try {
      const log = await read<WaterLog>(KEYS.water, {});
      days.forEach((d, i) => { const v = waterOn(log, d); const w = hc?.days[d]?.waterMl ?? 0; if (v || w) snap.waterMl[i] = Math.max(v, w); });
    } catch {}
    try {
      const st = await loadRows<{ day: string; steps: number }>('wellbeing_steps');
      for (const r of st) { const i = idx.get(r.day); if (i !== undefined) snap.steps[i] = r.steps; }
    } catch {}
    days.forEach((d, i) => {
      const h = hc?.days[d];
      if (!h) return;
      if (typeof h.steps === 'number') snap.steps[i] = Math.max(snap.steps[i] ?? 0, h.steps);
      if (typeof h.restingHr === 'number') snap.restingHr[i] = h.restingHr;
      if (typeof h.weightKg === 'number') snap.weightKg[i] = h.weightKg;
      if (typeof h.sleepMin === 'number' && h.sleepMin > 0) snap.sleepMin[i] = h.sleepMin;
    });
    try {
      const nights = await read<Night[]>(KEYS.sleep, []);
      for (const n of nights) { const i = idx.get(n.day); if (i !== undefined && snap.sleepMin[i] === null) snap.sleepMin[i] = nightMinutes(n.bed, n.wake); }
    } catch {}
  }

  // Treino e peso
  if (on.has('treino') || on.has('saude')) {
    try {
      const w = await loadTreino();
      for (const s of w.sessions) {
        const i = idx.get(dayKey(new Date(s.startedAt)));
        if (i === undefined) continue;
        snap.workouts[i]++;
        snap.workoutMin[i] += Math.max(1, Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60000));
      }
      for (const c of w.circuits) {
        const i = idx.get(dayKey(new Date(c.at)));
        if (i === undefined) continue;
        snap.workouts[i]++;
        snap.workoutMin[i] += c.minutes || 0;
      }
      for (const b of w.body) { const i = idx.get(b.date); if (i !== undefined) snap.weightKg[i] = b.kg; }
    } catch {}
  }

  // Jejum
  if (on.has('jejum')) {
    try {
      const f = await getFasting();
      for (const x of f.history) {
        const i = idx.get(dayKey(new Date(x.end)));
        if (i === undefined) continue;
        snap.fastingH[i] = Math.max(snap.fastingH[i], (x.end - x.start) / 3600000);
        if (isComplete(x)) snap.fastsDone[i]++;
      }
    } catch {}
  }

  // Hábitos e humor (o texto do diário não é lido)
  if (on.has('habitos')) {
    try {
      const habits = (await read<Habit[]>(KEYS.habits, [])).filter((h) => !h.archived && h.freq.type !== 'weekly');
      const checks = await read<Checks>(KEYS.checks, {});
      days.forEach((d, i) => {
        const date = new Date(`${d}T12:00:00`);
        const due = habits.filter((h) => h.created <= d && isScheduled(h, date));
        if (due.length) snap.habitsFrac[i] = due.filter((h) => doneValue(h, valueOn(checks, h, d))).length / due.length;
      });
      const entries = await read<Entry[]>(KEYS.journal, []);
      for (const e of entries) { const i = idx.get(e.day); if (i !== undefined && typeof e.mood === 'number') snap.mood[i] = e.mood; }
    } catch {}
  }

  // Tarefas concluídas
  if (on.has('tarefas')) {
    try {
      const tasks = await rows<Task>('tasks_items', 'tasks:items');
      for (const t of tasks) { if (!t.done || !t.doneAt) continue; const i = idx.get(dayKey(new Date(t.doneAt))); if (i !== undefined) snap.tasksDone[i]++; }
    } catch {}
  }

  // Finanças: só totais de despesa na moeda principal
  if (on.has('financas')) {
    try {
      const [txs, accounts] = await Promise.all([rows<Tx>('wallet_transactions', 'wallet:txs'), rows<Account>('wallet_accounts', 'wallet:accounts')]);
      if (txs.length) {
        const prefs = (await getSetting<{ base: string }>('wallet:prefs').catch(() => undefined)) ?? (await load<{ base: string } | null>('wallet:prefs', null));
        const base = prefs?.base || 'AOA';
        const cur = new Map(accounts.map((a) => [a.id, a.currency]));
        const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const thisM = ym(now);
        const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const prevM = ym(prevDate);
        const dayN = now.getDate();
        let month = 0, prev = 0;
        for (const t of txs) {
          if (t.type !== 'despesa' || (cur.get(t.accountId) ?? base) !== base || typeof t.date !== 'string') continue;
          const amt = Math.abs(Number(t.amount) || 0);
          if (t.date.startsWith(thisM)) month += amt;
          else if (t.date.startsWith(prevM) && Number(t.date.slice(8, 10)) <= dayN) prev += amt;
        }
        snap.spending = { month, prevMonthSameDays: prev, currency: base };
      }
    } catch {}
  }

  // Leitura
  if (on.has('leitura')) {
    try {
      const books = await load<{ title: string }[]>('reading:recent', []);
      const texts = await load<{ title: string }[]>('reading:recentTexts', []);
      const b = Array.isArray(books) ? books : [], t = Array.isArray(texts) ? texts : [];
      snap.reading = { books: b.length, texts: t.length, last: b[0]?.title ?? t[0]?.title ?? null };
    } catch {}
  }

  // Música e uso do telefone (o que o FDAIE aprendeu, se a aprendizagem estiver ligada)
  if (on.has('musica') || on.has('telefone')) {
    try {
      const st = await learnStats();
      if (on.has('musica')) snap.music = { topArtist: st.artists[0]?.name ?? null, plays: st.artists.reduce((a, x) => a + x.n, 0) };
      if (on.has('telefone')) snap.phone = { top: st.top.map((x) => ({ name: getModule(x.id)?.title ?? x.id, n: x.n })).filter((x) => !x.name.includes('.')), events: st.events };
    } catch {}
  }

  return snap;
}
