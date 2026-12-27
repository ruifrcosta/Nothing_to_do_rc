// Dados das Tarefas: guardados no telefone (SQLite; cópia na nuvem opcional, desligada por omissão). Lembretes como eventos de calendário com alarme.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { load, save } from '@nothing/core/storage';
import { getLocal, loadBound, onAreaChange, persistBound, prepareArea, putLocal, writesIdle, type Binding } from '@nothing/core/db';
import { startAutoSync } from '@nothing/services/sync';
import { addDays, addMonths, parseISO, todayISO, uid } from '@nothing/services/productivity/shared';

export type Priority = 0 | 1 | 2 | 3;
export type Repeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';
export type Remind = 'none' | '0' | '10' | '60' | '1440';
export type Sub = { id: string; title: string; done: boolean };
export type Task = {
  id: string; title: string; notes: string; listId: string | null;
  due: string | null; time: string | null; priority: Priority;
  subtasks: Sub[]; tags: string[]; repeat: Repeat; remind: Remind; eventId?: string | null;
  done: boolean; doneAt?: number; createdAt: number;
};
export type TaskList = { id: string; name: string };

export const PRIORITY_LABEL: Record<Priority, string> = { 0: 'Nenhuma', 1: 'Baixa', 2: 'Média', 3: 'Alta' };
export const REPEAT_LABEL: Record<Repeat, string> = { none: 'Não repete', daily: 'Todos os dias', weekdays: 'Dias úteis', weekly: 'Todas as semanas', monthly: 'Todos os meses', yearly: 'Todos os anos' };
export const REMIND_LABEL: Record<Remind, string> = { none: 'Sem lembrete', '0': 'À hora', '10': '10 min antes', '60': '1 hora antes', '1440': '1 dia antes' };

type State = { tasks: Task[]; lists: TaskList[]; ready: boolean };
let state: State = { tasks: [], lists: [], ready: false };
const subs = new Set<(s: State) => void>();
let loading: Promise<void> | null = null;

// Base local (SQLite). Se a base falhar, as Tarefas continuam com o armazenamento antigo.
let useSql = false;
const BIND: Binding<State> = { tasks: { table: 'tasks_items' }, lists: { table: 'tasks_lists' } };
const DEFAULT_LISTS: TaskList[] = [{ id: 'pessoal', name: 'Pessoal' }, { id: 'trabalho', name: 'Trabalho' }];

function emit(next: Partial<State>, persist = true) {
  const prev = state;
  state = { ...state, ...next };
  subs.forEach((f) => f(state));
  if (!persist) return;
  if (useSql) persistBound(BIND, prev, next);
  else { save('tasks:items', state.tasks); save('tasks:lists', state.lists); }
}

async function readSql() {
  const v = await loadBound(BIND);
  return { tasks: v.tasks ?? [], lists: v.lists ?? [], seeded: !!(await getLocal('tasks:seeded')) };
}

export function ensureLoaded() {
  if (!loading) {
    loading = (async () => {
      useSql = await prepareArea('tasks');
      if (useSql) startAutoSync();
      if (useSql) {
        try {
          const v = await readSql();
          state = { tasks: v.tasks, lists: v.lists, ready: true };
          if (!v.seeded && !v.lists.length) { putLocal('tasks:seeded', { at: Date.now() }); emit({ lists: DEFAULT_LISTS }); }
          else subs.forEach((f) => f(state));
          onAreaChange('tasks', reloadTasks);
          return;
        } catch { useSql = false; }
      }
      const [tasks, lists] = await Promise.all([load<Task[]>('tasks:items', []), load<TaskList[] | null>('tasks:lists', null)]);
      emit({ tasks: Array.isArray(tasks) ? tasks : [], lists: lists ?? DEFAULT_LISTS, ready: true }, lists == null);
    })();
  }
  return loading;
}
async function reloadTasks() {
  await writesIdle();
  try { const v = await readSql(); emit({ tasks: v.tasks, lists: v.lists }, false); } catch {}
}
export const getTasks = async () => { await ensureLoaded(); return state; };

export function useTasks() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); ensureLoaded(); setS(state); return () => { subs.delete(setS); }; }, []);
  return s;
}

export function newTask(p: Partial<Task> = {}): Task {
  return { id: uid(), title: '', notes: '', listId: null, due: null, time: null, priority: 0, subtasks: [], tags: [], repeat: 'none', remind: 'none', done: false, createdAt: Date.now(), ...p };
}

/** Próxima data de uma tarefa que se repete, sempre a partir de hoje ou depois. */
export function nextDue(due: string | null, repeat: Repeat): string {
  let d = due ?? todayISO();
  const step = (x: string) => {
    switch (repeat) {
      case 'daily': return addDays(x, 1);
      case 'weekdays': { let y = addDays(x, 1); while ([0, 6].includes(parseISO(y).getDay())) y = addDays(y, 1); return y; }
      case 'weekly': return addDays(x, 7);
      case 'monthly': return addMonths(x, 1);
      case 'yearly': return addMonths(x, 12);
      default: return x;
    }
  };
  const today = todayISO();
  do { d = step(d); } while (d < today);
  return d;
}

// Lembretes no calendário do telefone.
export type ReminderResult = { eventId: string | null; error?: string };
async function writableCalendar(): Promise<{ id: string | null; error?: string }> {
  if (Platform.OS === 'web') return { id: null, error: 'Os lembretes só funcionam na app instalada.' };
  try {
    const perm = await Calendar.requestCalendarPermissionsAsync();
    if (perm.status !== 'granted') return { id: null, error: 'Sem acesso ao calendário. Dê a permissão nas definições do Android para receber lembretes.' };
    const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const c = cals.find((x) => x.allowsModifications && x.isPrimary) ?? cals.find((x) => x.allowsModifications);
    return c ? { id: c.id } : { id: null, error: 'Não há nenhum calendário onde se possa escrever. Adicione uma conta com calendário ao telefone.' };
  } catch {
    return { id: null, error: 'O calendário do telefone não respondeu. Tente de novo.' };
  }
}

export async function cancelReminder(eventId?: string | null) {
  if (!eventId || Platform.OS === 'web') return;
  try { await Calendar.deleteEventAsync(eventId); } catch {}
}

export async function scheduleReminder(t: Task): Promise<ReminderResult> {
  if (t.remind === 'none' || !t.due || t.done) return { eventId: null };
  const cal = await writableCalendar();
  if (!cal.id) return { eventId: null, error: cal.error };
  const start = parseISO(t.due);
  const [h, m] = (t.time ?? '09:00').split(':').map((x) => parseInt(x, 10));
  start.setHours(h || 0, m || 0, 0, 0);
  try {
    const eventId = await Calendar.createEventAsync(cal.id, {
      title: t.title, startDate: start, endDate: new Date(start.getTime() + 15 * 60000),
      alarms: [{ relativeOffset: -parseInt(t.remind, 10) }], notes: t.notes ? `${t.notes}\n\nLembrete da app Tarefas do NOTHING.` : 'Lembrete da app Tarefas do NOTHING.',
    });
    return { eventId };
  } catch {
    return { eventId: null, error: 'Não foi possível criar o lembrete no calendário. A tarefa ficou guardada sem lembrete.' };
  }
}

/** Guarda a tarefa e acerta o lembrete no calendário. Devolve um aviso se o lembrete falhou. */
export async function saveTask(t: Task): Promise<string | undefined> {
  await ensureLoaded();
  const prev = state.tasks.find((x) => x.id === t.id);
  let next = { ...t };
  const reminderChanged = !prev || prev.due !== t.due || prev.time !== t.time || prev.remind !== t.remind || prev.title !== t.title || prev.done !== t.done;
  let warn: string | undefined;
  if (reminderChanged) {
    await cancelReminder(prev?.eventId);
    const r = await scheduleReminder(next);
    next.eventId = r.eventId;
    warn = r.error;
  }
  emit({ tasks: prev ? state.tasks.map((x) => (x.id === t.id ? next : x)) : [next, ...state.tasks] });
  return warn;
}

export async function removeTask(id: string) {
  const t = state.tasks.find((x) => x.id === id);
  emit({ tasks: state.tasks.filter((x) => x.id !== id) });
  await cancelReminder(t?.eventId);
  return t;
}
/** Repõe uma tarefa apagada (botão Desfazer). */
export async function restoreTask(t: Task) {
  emit({ tasks: [t, ...state.tasks.filter((x) => x.id !== t.id)] });
  if (t.eventId) { const r = await scheduleReminder(t); emit({ tasks: state.tasks.map((x) => (x.id === t.id ? { ...x, eventId: r.eventId } : x)) }); }
}

/** Conclui ou reabre. Numa tarefa que se repete, conclui esta e cria a seguinte. */
export async function toggleDone(id: string) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  if (t.done) { await saveTask({ ...t, done: false, doneAt: undefined }); return; }
  await saveTask({ ...t, done: true, doneAt: Date.now() });
  if (t.repeat !== 'none') {
    await saveTask(newTask({ ...t, id: uid(), done: false, doneAt: undefined, eventId: null, createdAt: Date.now(), due: nextDue(t.due, t.repeat), subtasks: t.subtasks.map((s) => ({ ...s, done: false })) }));
  }
}

export function saveLists(lists: TaskList[]) {
  const ids = new Set(lists.map((l) => l.id));
  emit({ lists, tasks: state.tasks.map((t) => (t.listId && !ids.has(t.listId) ? { ...t, listId: null } : t)) });
}

export async function clearDone() {
  emit({ tasks: state.tasks.filter((t) => !t.done) });
}

/**
 * Conclui a tarefa (e cria a seguinte, se repete) e devolve a função que desfaz tudo,
 * para o botão Desfazer do aviso. Devolve null se a tarefa não existe ou já estava feita.
 */
export async function completeTask(id: string): Promise<(() => Promise<void>) | null> {
  await ensureLoaded();
  const t = state.tasks.find((x) => x.id === id);
  if (!t || t.done) return null;
  await saveTask({ ...t, done: true, doneAt: Date.now() });
  let createdId: string | null = null;
  if (t.repeat !== 'none') {
    const n = newTask({ ...t, id: uid(), done: false, doneAt: undefined, eventId: null, createdAt: Date.now(), due: nextDue(t.due, t.repeat), subtasks: t.subtasks.map((s) => ({ ...s, done: false })) });
    await saveTask(n);
    createdId = n.id;
  }
  return async () => {
    if (createdId) await removeTask(createdId);
    const cur = state.tasks.find((x) => x.id === id);
    if (cur) await saveTask({ ...cur, done: false, doneAt: undefined });
  };
}

/** Marca ou desmarca um passo sem abrir a tarefa. */
export async function toggleSubtask(taskId: string, subId: string) {
  await ensureLoaded();
  const t = state.tasks.find((x) => x.id === taskId);
  if (!t) return;
  emit({ tasks: state.tasks.map((x) => (x.id === taskId ? { ...x, subtasks: x.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) } : x)) });
}
