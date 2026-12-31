// Agrupamentos das vistas Hoje, Próximos e Listas. Lógica pura, testada.
import { addDays, fmtDay } from '@nothing/services/productivity/shared';
import { fold } from '@nothing/core/texto';
import type { Task, TaskList } from './store';

export type Section = { key: string; title: string; items: Task[]; tone?: 'accent' | 'muted' };

export const byDue = (a: Task, b: Task) =>
  (a.due ?? '9999').localeCompare(b.due ?? '9999') || (a.time ?? '99').localeCompare(b.time ?? '99') || b.priority - a.priority || a.createdAt - b.createdAt;

const sameDay = (ts: number | undefined, iso: string) => {
  if (!ts) return false;
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` === iso;
};

/** Hoje: atrasadas, de hoje e as concluídas hoje. */
export function todaySections(tasks: Task[], today: string): Section[] {
  const open = tasks.filter((t) => !t.done);
  return [
    { key: 'atrasadas', title: 'Atrasadas', items: open.filter((t) => t.due && t.due < today).sort(byDue), tone: 'accent' as const },
    { key: 'hoje', title: 'Hoje', items: open.filter((t) => t.due === today).sort(byDue) },
    { key: 'feitas', title: 'Feitas hoje', items: tasks.filter((t) => t.done && sameDay(t.doneAt, today)).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)), tone: 'muted' as const },
  ].filter((s) => s.items.length);
}

/** Próximos: um grupo por dia nos próximos sete dias, depois "Mais tarde" e "Sem data". */
export function upcomingSections(tasks: Task[], today: string): Section[] {
  const open = tasks.filter((t) => !t.done);
  const limit = addDays(today, 7);
  const out: Section[] = [];
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i);
    const items = open.filter((t) => t.due === d).sort(byDue);
    if (items.length) out.push({ key: d, title: fmtDay(d), items });
  }
  const later = open.filter((t) => t.due && t.due > limit).sort(byDue);
  if (later.length) out.push({ key: 'depois', title: 'Mais tarde', items: later });
  const none = open.filter((t) => !t.due).sort(byDue);
  if (none.length) out.push({ key: 'semdata', title: 'Sem data', items: none, tone: 'muted' });
  return out;
}

/** Tarefas de uma lista: por fazer (atrasadas primeiro) e concluídas. */
export function listSections(tasks: Task[], listId: string | null, today: string): Section[] {
  const mine = tasks.filter((t) => (listId === null ? !t.listId : t.listId === listId));
  const open = mine.filter((t) => !t.done);
  return [
    { key: 'atrasadas', title: 'Atrasadas', items: open.filter((t) => t.due && t.due < today).sort(byDue), tone: 'accent' as const },
    { key: 'porfazer', title: 'Por fazer', items: open.filter((t) => !t.due || t.due >= today).sort(byDue) },
    { key: 'feitas', title: 'Concluídas', items: mine.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)), tone: 'muted' as const },
  ].filter((s) => s.items.length);
}

/** Progresso de uma lista: feitas, total e fracção. */
export function listProgress(tasks: Task[], listId: string | null) {
  const mine = tasks.filter((t) => (listId === null ? !t.listId : t.listId === listId));
  const done = mine.filter((t) => t.done).length;
  return { done, open: mine.length - done, total: mine.length, ratio: mine.length ? done / mine.length : 0 };
}

/** Progresso do dia: feitas hoje contra tudo o que era para hoje (incluindo atrasadas). */
export function dayProgress(tasks: Task[], today: string) {
  const doneToday = tasks.filter((t) => t.done && sameDay(t.doneAt, today)).length;
  const left = tasks.filter((t) => !t.done && t.due && t.due <= today).length;
  const total = doneToday + left;
  return { doneToday, left, total, ratio: total ? doneToday / total : 0 };
}

/** Pesquisa simples sem acentos no título, notas, etiquetas e passos. */
export function searchTasks(tasks: Task[], q: string) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return tasks.filter((t) => {
    const hay = fold(`${t.title} ${t.notes} ${t.tags.join(' ')} ${t.subtasks.map((s) => s.title).join(' ')}`);
    return words.every((w) => hay.includes(w));
  }).sort((a, b) => Number(a.done) - Number(b.done) || byDue(a, b));
}

export const listName = (lists: TaskList[], id: string | null) => (id ? lists.find((l) => l.id === id)?.name : undefined);

/** Tarefas por fazer com prazo antes de hoje. */
export const overdue = (tasks: Task[], today: string) => tasks.filter((t) => !t.done && !!t.due && t.due < today);

/**
 * Passa tarefas para outro dia, mantendo a hora. Devolve as tarefas mudadas e as anteriores (para Desfazer).
 * Tarefas concluídas ou já nesse dia ficam como estão.
 */
export function reschedule(tasks: Task[], ids: string[], day: string): { changed: Task[]; before: Task[] } {
  const want = new Set(ids);
  const before = tasks.filter((t) => want.has(t.id) && !t.done && t.due !== day);
  return { changed: before.map((t) => ({ ...t, due: day })), before };
}

/** Rótulo curto da prioridade para a linha da tarefa ("" quando não tem). */
export const priorityText = (p: number) => (p === 3 ? 'alta' : p === 2 ? 'média' : p === 1 ? 'baixa' : '');

export const VIEW_KEY = 'tasks:vista';
