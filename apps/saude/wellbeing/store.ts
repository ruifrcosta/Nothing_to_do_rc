import { useCallback, useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { loadRows, getSetting, onAreaChange, persistList, prepareArea, putSetting, writesIdle } from '@nothing/core/db';
import { startAutoSync } from '@nothing/services/sync';
import { checksToRows, newId, rowsToChecks, rowsToWater, stepsToRows, waterToRows } from '@nothing/core/schema';
import { tSaude } from '../i18n';
import { formatNumber } from '@nothing/core/i18n';

// ---------- datas

/** Chave local do dia (AAAA-MM-DD), na hora do telefone. */
export const dayKey = (d: Date = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDay = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const todayKey = () => dayKey();
/** Segunda-feira da semana do dia dado (a semana começa à segunda). */
export const weekStart = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const WEEKDAY_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
export const WEEKDAY_ABBR = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEKDAY_NAME = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export const MONTH_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const MONTH_NAME = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const fmtDay = (k: string) => { const d = parseDay(k); return `${WEEKDAY_ABBR[d.getDay()]}, ${d.getDate()} ${MONTH_ABBR[d.getMonth()]}`; };
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const fmtClock = (min: number) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; };
export const fmtDuration = (min: number) => { const h = Math.floor(min / 60); const m = Math.round(min % 60); return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`; };
export const fmtInt = (n: number) => formatNumber(Math.round(n));
export const uid = () => newId();

// ---------- estado guardado, partilhado entre ecrãs

const cache = new Map<string, unknown>();
const listeners = new Map<string, Set<(v: unknown) => void>>();

// Base local (SQLite): cada chave antiga corresponde a uma tabela (ou às preferências).
// Se a base falhar, o Bem-estar continua com o armazenamento antigo (load/save por chave).
type Adapter = { table: string; toRows?: (v: any) => any[]; fromRows?: (rows: any[]) => unknown } | { setting: string };
const ADAPTERS: Record<string, Adapter> = {
  'wellbeing:habits': { table: 'wellbeing_habits' },
  'wellbeing:checks': { table: 'wellbeing_checkins', toRows: checksToRows, fromRows: rowsToChecks },
  'wellbeing:water': { table: 'wellbeing_water', toRows: waterToRows, fromRows: rowsToWater },
  'wellbeing:sleep': { table: 'wellbeing_sleep' },
  'wellbeing:breath': { table: 'wellbeing_breathing' },
  'wellbeing:journal': { table: 'wellbeing_diary' },
  'wellbeing:settings': { setting: 'wellbeing:settings' },
};
let sqlReady: Promise<boolean> | null = null;
function useSql() {
  if (!sqlReady) {
    sqlReady = prepareArea('wellbeing');
    sqlReady.then((ok) => { if (ok) { onAreaChange('wellbeing', reloadAll); startAutoSync(); } });
  }
  return sqlReady;
}
async function readSql(key: string): Promise<unknown> {
  const a = ADAPTERS[key];
  if ('setting' in a) return getSetting(a.setting);
  const rows = await loadRows<any>(a.table);
  return a.fromRows ? a.fromRows(rows) : rows;
}
async function reloadAll() {
  await writesIdle();
  for (const key of [...cache.keys()]) {
    if (!ADAPTERS[key]) continue;
    try {
      const v = await readSql(key);
      if (v === undefined) continue;
      cache.set(key, v);
      listeners.get(key)?.forEach((f) => f(v));
    } catch {}
  }
}

export async function read<T>(key: string, fallback: T): Promise<T> {
  if (cache.has(key)) return cache.get(key) as T;
  let v: unknown;
  if (ADAPTERS[key] && (await useSql())) {
    try { v = await readSql(key); } catch { v = await load<T>(key, fallback); }
  } else v = await load<T>(key, fallback);
  const ok = v === null || v === undefined || typeof v !== typeof fallback || Array.isArray(fallback) !== Array.isArray(v) ? fallback : (v as T);
  if (!cache.has(key)) cache.set(key, ok);
  return cache.get(key) as T;
}

export function write<T>(key: string, value: T) {
  const prev = cache.get(key);
  cache.set(key, value);
  listeners.get(key)?.forEach((f) => f(value));
  const a = ADAPTERS[key];
  if (!a) { save(key, value); return; }
  useSql().then((ok) => {
    if (!ok) { save(key, value); return; }
    if ('setting' in a) { putSetting(a.setting, value); return; }
    const conv = a.toRows ?? ((x: any) => (Array.isArray(x) ? x : []));
    persistList(a.table, conv(prev ?? (a.toRows ? {} : [])), conv(value));
  });
}

/** Guarda o histórico de passos lido do sensor (um valor por dia), para o ter na base e na cópia. */
let stepsSaved = { key: '', at: 0 };
export function saveStepsHistory(hist: Record<string, number> | null | undefined) {
  const rows = stepsToRows(hist);
  const key = JSON.stringify(rows);
  // O ecrã relê o sensor a cada 10 segundos: grava no máximo uma vez por minuto e só se mudou.
  if (!rows.length || key === stepsSaved.key || Date.now() - stepsSaved.at < 60000) return;
  stepsSaved = { key, at: Date.now() };
  useSql().then(async (ok) => {
    if (!ok) return;
    try {
      const have = await loadRows<{ id: string; steps: number }>('wellbeing_steps');
      persistList('wellbeing_steps', have, [...have.filter((h) => !rows.some((r) => r.id === h.id)), ...rows]);
    } catch {}
  });
}

/** Valor guardado com load/save, igual em todos os ecrãs abertos. */
export function useStored<T>(key: string, fallback: T): [T, (v: T | ((prev: T) => T)) => void, boolean] {
  const [v, setV] = useState<T>(cache.has(key) ? (cache.get(key) as T) : fallback);
  const [ready, setReady] = useState(cache.has(key));
  useEffect(() => {
    let alive = true;
    read(key, fallback).then((x) => { if (alive) { setV(x); setReady(true); } });
    const f = (x: unknown) => setV(x as T);
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(f);
    return () => { alive = false; listeners.get(key)?.delete(f); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((x: T | ((prev: T) => T)) => {
    const prev = (cache.has(key) ? cache.get(key) : fallback) as T;
    const next = typeof x === 'function' ? (x as (p: T) => T)(prev) : x;
    write(key, next);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, set, ready];
}

export const KEYS = {
  habits: 'wellbeing:habits',
  checks: 'wellbeing:checks',
  water: 'wellbeing:water',
  sleep: 'wellbeing:sleep',
  breath: 'wellbeing:breath',
  journal: 'wellbeing:journal',
  settings: 'wellbeing:settings',
};

// ---------- definições

export type Settings = {
  weightKg: number | null;
  /** Meta de água escolhida à mão; null usa a meta calculada pelo peso (ou 2000 ml). */
  waterGoal: number | null;
  stepGoal: number;
  bedtime: number; // minutos desde a meia-noite
  wake: number;
  windDown: number; // minutos antes de deitar; 0 sem lembrete
  windDownEvent: string | null;
  sleepGoal: number; // minutos
  journalLock: boolean;
  breathPattern: string;
  breathMinutes: number;
};

export const DEFAULT_SETTINGS: Settings = {
  weightKg: null, waterGoal: null, stepGoal: 8000, bedtime: 23 * 60, wake: 7 * 60, windDown: 0, windDownEvent: null,
  sleepGoal: 8 * 60, journalLock: false, breathPattern: '478', breathMinutes: 3,
};

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [s, set] = useStored<Settings>(KEYS.settings, DEFAULT_SETTINGS);
  const merged = { ...DEFAULT_SETTINGS, ...s };
  const patch = useCallback((p: Partial<Settings>) => set((prev) => ({ ...DEFAULT_SETTINGS, ...prev, ...p })), [set]);
  return [merged, patch];
}

/** 35 ml por quilo, arredondado a 50 ml, entre 1500 e 4500 ml. Sem peso: 2000 ml. */
export const waterGoalFromWeight = (kg: number | null) => (kg && kg > 20 && kg < 300 ? Math.min(4500, Math.max(1500, Math.round((kg * 35) / 50) * 50)) : 2000);
export const waterGoalOf = (s: Settings) => s.waterGoal ?? waterGoalFromWeight(s.weightKg);

// ---------- hábitos

export type Freq = { type: 'daily' } | { type: 'weekly'; times: number } | { type: 'days'; days: number[] };
export type Habit = {
  id: string;
  name: string;
  kind: 'bool' | 'measure';
  /** Hábitos mensuráveis: quantidade por dia e unidade (ex.: 8 copos). */
  target: number;
  unit: string;
  freq: Freq;
  reminder: { hour: number; minute: number; events: string[] } | null;
  archived: boolean;
  created: string;
  note?: string;
};
/** Valor por hábito e por dia: 1 para feito (sim ou não), quantidade para mensuráveis. */
export type Checks = Record<string, Record<string, number>>;

export const freqLabel = (f: Freq) => {
  if (f.type === 'daily') return 'Todos os dias';
  if (f.type === 'weekly') return f.times === 1 ? '1 vez por semana' : `${f.times} vezes por semana`;
  const days = [...f.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return days.length === 7 ? 'Todos os dias' : days.map((d) => WEEKDAY_ABBR[d]).join(', ');
};

export const isScheduled = (h: Habit, d: Date) => h.freq.type !== 'days' || h.freq.days.includes(d.getDay());
export const valueOn = (checks: Checks, h: Habit, k: string) => checks[h.id]?.[k] ?? 0;
export const doneValue = (h: Habit, v: number) => (h.kind === 'bool' ? v >= 1 : v >= Math.max(1, h.target));
/** Fracção do dia cumprida, de 0 a 1. */
export const fraction = (h: Habit, v: number) => (h.kind === 'bool' ? (v >= 1 ? 1 : 0) : Math.min(1, v / Math.max(1, h.target)));

function countWeek(checks: Checks, h: Habit, start: Date, upTo?: Date) {
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    if (upTo && d > upTo) break;
    if (doneValue(h, valueOn(checks, h, dayKey(d)))) n++;
  }
  return n;
}

/** Sequência actual e melhor sequência. Em hábitos semanais conta semanas cumpridas; nos outros, dias marcados. */
export function streaks(h: Habit, checks: Checks): { current: number; best: number; unit: 'dias' | 'semanas' } {
  const today = parseDay(dayKey());
  const created = parseDay(h.created);
  const from = addDays(today, -730) > created ? addDays(today, -730) : created;
  if (h.freq.type === 'weekly') {
    const times = Math.max(1, h.freq.times);
    const weeks: boolean[] = [];
    for (let w = weekStart(from); w <= today; w = addDays(w, 7)) weeks.push(countWeek(checks, h, w) >= times);
    let best = 0, run = 0;
    for (const ok of weeks) { run = ok ? run + 1 : 0; best = Math.max(best, run); }
    let current = 0;
    let i = weeks.length - 1;
    if (i >= 0 && !weeks[i]) i--; // a semana actual ainda pode ser cumprida
    while (i >= 0 && weeks[i]) { current++; i--; }
    return { current, best, unit: 'semanas' };
  }
  const days: boolean[] = [];
  for (let d = new Date(from); d <= today; d = addDays(d, 1)) if (isScheduled(h, d)) days.push(doneValue(h, valueOn(checks, h, dayKey(d))));
  let best = 0, run = 0;
  for (const ok of days) { run = ok ? run + 1 : 0; best = Math.max(best, run); }
  let current = 0;
  let i = days.length - 1;
  if (i >= 0 && !days[i] && isScheduled(h, today)) i--; // hoje ainda não está feito
  while (i >= 0 && days[i]) { current++; i--; }
  return { current, best, unit: 'dias' };
}

/**
 * Força do hábito, de 0 a 100. Média exponencial dos dias previstos: cada dia previsto aproxima a força
 * do resultado desse dia (1 feito, 0 por fazer, fracção nos mensuráveis), com meia-vida de 14 ocorrências.
 * Nos hábitos semanais o resultado de cada dia é a parte da meta cumprida nos 7 dias anteriores (meia-vida
 * de 28 dias), por isso um dia de descanso não baixa a força. Hoje só conta se já estiver marcado.
 */
export function strengthSeries(h: Habit, checks: Checks, days = 120): { key: string; score: number }[] {
  const today = parseDay(dayKey());
  const created = parseDay(h.created);
  const k = 1 - Math.pow(0.5, 1 / 14);
  // A janela de 7 dias muda devagar, por isso a meia-vida é maior (28 dias).
  const kWeek = 1 - Math.pow(0.5, 1 / 28);
  let s = 0;
  const out: { key: string; score: number }[] = [];
  const start = addDays(today, -Math.max(days, 1) - 180);
  const begin = start > created ? start : created;
  const firstShown = addDays(today, -days + 1);
  for (let d = new Date(begin); d <= today; d = addDays(d, 1)) {
    const key = dayKey(d);
    const isToday = key === dayKey(today);
    if (h.freq.type === 'weekly') {
      let n = 0;
      for (let i = 0; i < 7; i++) if (doneValue(h, valueOn(checks, h, dayKey(addDays(d, -i))))) n++;
      const v = Math.min(1, n / Math.max(1, h.freq.times));
      if (!isToday || doneValue(h, valueOn(checks, h, key))) s += (v - s) * kWeek;
    } else if (isScheduled(h, d)) {
      const v = fraction(h, valueOn(checks, h, key));
      if (!isToday || v > 0) s += (v - s) * k;
    }
    if (d >= firstShown) out.push({ key, score: Math.round(s * 100) });
  }
  return out;
}

export const strength = (h: Habit, checks: Checks) => strengthSeries(h, checks, 1).slice(-1)[0]?.score ?? 0;

/** Semanas (segunda a domingo) com dias feitos e dias previstos. */
export function weekStats(h: Habit, checks: Checks, count = 8) {
  const today = new Date();
  const out: { label: string; done: number; expected: number }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const ws = addDays(weekStart(today), -7 * i);
    let done = 0, expected = 0;
    for (let j = 0; j < 7; j++) {
      const d = addDays(ws, j);
      if (d > today) break;
      if (isScheduled(h, d) && h.freq.type !== 'weekly') expected++;
      if (doneValue(h, valueOn(checks, h, dayKey(d)))) done++;
    }
    if (h.freq.type === 'weekly') expected = h.freq.times;
    out.push({ label: `${ws.getDate()} ${MONTH_ABBR[ws.getMonth()]}`, done, expected: Math.max(expected, 0) });
  }
  return out;
}

export function monthStats(h: Habit, checks: Checks, count = 6) {
  const today = new Date();
  const out: { label: string; done: number; expected: number }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const m = new Date(today.getFullYear(), today.getMonth() - i, 1);
    let done = 0, expected = 0;
    for (let d = new Date(m); d.getMonth() === m.getMonth() && d <= today; d = addDays(d, 1)) {
      if (isScheduled(h, d)) expected++;
      if (doneValue(h, valueOn(checks, h, dayKey(d)))) done++;
    }
    if (h.freq.type === 'weekly') {
      const daysIn = Math.min(new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), m.getMonth() === today.getMonth() ? today.getDate() : 99);
      expected = Math.max(1, Math.round((daysIn / 7) * h.freq.times));
    }
    out.push({ label: MONTH_ABBR[m.getMonth()], done, expected });
  }
  return out;
}

/** Hábito previsto hoje e por cumprir (os semanais contam até a meta da semana estar feita). */
export function dueToday(h: Habit, checks: Checks) {
  const today = new Date();
  if (h.archived) return false;
  if (h.freq.type === 'weekly') return countWeek(checks, h, weekStart(today), today) < h.freq.times || doneValue(h, valueOn(checks, h, dayKey(today)));
  return isScheduled(h, today);
}

const csvCell = (v: string | number) => { const s = String(v); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** CSV com uma linha por hábito e por dia marcado. */
export function habitsCsv(habits: Habit[], checks: Checks) {
  const rows = [['Hábito', 'Tipo', 'Data', 'Valor', 'Unidade'].join(',')];
  for (const h of habits) {
    const days = Object.keys(checks[h.id] ?? {}).sort();
    for (const k of days) {
      const v = checks[h.id][k];
      if (!v) continue;
      rows.push([csvCell(h.name), h.kind === 'bool' ? 'Sim ou não' : 'Mensurável', k, v, csvCell(h.kind === 'bool' ? '' : h.unit)].join(','));
    }
  }
  return rows.join('\n');
}

// ---------- água

/** Registos por dia: lista de quantidades em ml, pela ordem em que foram adicionadas. */
export type WaterLog = Record<string, number[]>;
export const waterOn = (log: WaterLog, k: string) => (log[k] ?? []).reduce((a, b) => a + b, 0);

// ---------- sono

export type Night = { id: string; day: string; bed: number; wake: number; quality: number; note?: string };
/** Duração em minutos, passando a meia-noite quando a hora de acordar é antes da de deitar. */
export const nightMinutes = (bed: number, wake: number) => ((wake - bed + 1440) % 1440) || 1440;
export const QUALITY = ['Muito mau', 'Mau', 'Razoável', 'Bom', 'Muito bom'];

// ---------- respiração

export type BreathSession = { id: string; day: string; at: number; pattern: string; seconds: number };
export type BreathPattern = { id: string; name: string; hint: string; phases: { label: string; seconds: number; to: 'in' | 'out' | 'hold' }[] };
export const PATTERNS: BreathPattern[] = [
  { id: '478', name: '4-7-8', get hint() { return tSaude('wellbeing_store.inspirar_4_suster_7'); }, phases: [
    { get label() { return tSaude('wellbeing_store.inspire'); }, seconds: 4, to: 'in' }, { get label() { return tSaude('wellbeing_store.suster'); }, seconds: 7, to: 'hold' }, { get label() { return tSaude('wellbeing_store.expire'); }, seconds: 8, to: 'out' }] },
  { id: 'caixa', name: 'Caixa 4-4-4-4', get hint() { return tSaude('wellbeing_store.quatro_tempos_iguais_util'); }, phases: [
    { get label() { return tSaude('wellbeing_store.inspire'); }, seconds: 4, to: 'in' }, { get label() { return tSaude('wellbeing_store.suster'); }, seconds: 4, to: 'hold' }, { get label() { return tSaude('wellbeing_store.expire'); }, seconds: 4, to: 'out' }, { get label() { return tSaude('wellbeing_store.suster'); }, seconds: 4, to: 'hold' }] },
  { id: 'coerencia', name: 'Coerência 5-5', get hint() { return tSaude('wellbeing_store.inspirar_5_expirar_5'); }, phases: [
    { get label() { return tSaude('wellbeing_store.inspire'); }, seconds: 5, to: 'in' }, { get label() { return tSaude('wellbeing_store.expire'); }, seconds: 5, to: 'out' }] },
];

// ---------- diário

export type Entry = { id: string; day: string; at: number; mood: number; text: string; tags: string[] };
export const MOODS = ['Muito mal', 'Mal', 'Normal', 'Bem', 'Muito bem'];
