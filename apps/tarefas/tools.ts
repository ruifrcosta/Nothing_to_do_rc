// Ferramentas do FDAIE nas Tarefas: listar, criar, concluir e adiar. Usam o armazenamento das Tarefas (store.ts).
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { addDays, cleanTime, fmtDay, parseISO, todayISO } from '@nothing/services/productivity/shared';
import { fold, parseQuick } from './parse';
import { PRIORITY_LABEL, completeTask, getTasks, newTask, removeTask, saveTask, type Priority, type Task, type TaskList } from './store';
import { byDue, listName, overdue, reschedule } from './views';
import { registarFonte } from '@nothing/services/agente/indice';

const APP = 'tasks';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const UNAVAILABLE = 'As Tarefas não abriram neste telefone. Tente de novo.';
const PRIORITIES: Record<string, Priority> = { nenhuma: 0, baixa: 1, media: 2, alta: 3 };

async function stateOrNull(): Promise<{ tasks: Task[]; lists: TaskList[] } | null> {
  try { const s = await getTasks(); return { tasks: Array.isArray(s.tasks) ? s.tasks : [], lists: Array.isArray(s.lists) ? s.lists : [] }; } catch { return null; }
}

const isoOk = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parseISO(s).getTime());
const when = (t: Task) => (t.due ? `${fmtDay(t.due)}${t.time ? ` às ${t.time}` : ''}` : 'sem data');
const brief = (t: Task, lists: TaskList[]) => ({ id: t.id, titulo: t.title, data: t.due, hora: t.time, prioridade: PRIORITY_LABEL[t.priority], lista: listName(lists, t.listId) ?? null, feita: t.done });

function findTask(tasks: Task[], id?: unknown, titulo?: unknown, open = true): Task | null {
  const pool = open ? tasks.filter((t) => !t.done) : tasks;
  if (typeof id === 'string' && id) { const t = pool.find((x) => x.id === id); if (t) return t; }
  const q = typeof titulo === 'string' ? fold(titulo) : '';
  if (!q) return null;
  return pool.find((t) => fold(t.title) === q) ?? pool.find((t) => fold(t.title).includes(q)) ?? null;
}

registerTool({
  name: 'tarefas.tarefa.listar',
  app: APP,
  description: 'Lista tarefas por fazer: de hoje (com as atrasadas), da semana, atrasadas ou todas.',
  params: {
    vista: { type: 'string', description: 'Que tarefas mostrar.', enum: ['hoje', 'semana', 'atrasadas', 'todas'] },
  },
  risk: 'read',
  run: async (a) => {
    const s = await stateOrNull();
    if (!s) return fail(UNAVAILABLE);
    const today = todayISO();
    const view = (a.vista as string) || 'hoje';
    const open = s.tasks.filter((t) => !t.done);
    const pick = view === 'todas' ? open
      : view === 'atrasadas' ? open.filter((t) => t.due && t.due < today)
      : view === 'semana' ? open.filter((t) => t.due && t.due <= addDays(today, 7))
      : open.filter((t) => t.due && t.due <= today);
    const list = [...pick].sort(byDue).slice(0, 30);
    const label = view === 'todas' ? 'por fazer' : view === 'atrasadas' ? 'atrasadas' : view === 'semana' ? 'até daqui a uma semana' : 'para hoje';
    if (!list.length) return ok(`Não há tarefas ${label}.`, { tarefas: [] });
    return ok(`${pick.length} tarefa${pick.length === 1 ? '' : 's'} ${label}: ${list.map((t) => `${t.title} (${when(t)})`).join('; ')}.`, { tarefas: list.map((t) => brief(t, s.lists)) });
  },
});

registerTool({
  name: 'tarefas.tarefa.criar',
  app: APP,
  description: 'Cria uma tarefa. O título pode trazer a data em português, por exemplo "amanhã às 9 ligar ao banco".',
  params: {
    titulo: { type: 'string', description: 'O que fazer; pode incluir data e hora em texto.', required: true },
    data: { type: 'string', description: 'Data no formato AAAA-MM-DD (opcional).' },
    hora: { type: 'string', description: 'Hora no formato HH:MM (opcional).' },
    prioridade: { type: 'string', description: 'Prioridade.', enum: ['nenhuma', 'baixa', 'media', 'alta'] },
    lista: { type: 'string', description: 'Nome da lista, por exemplo Pessoal ou Trabalho.' },
  },
  risk: 'write',
  run: async (a) => {
    const s = await stateOrNull();
    if (!s) return fail(UNAVAILABLE);
    const raw = String(a.titulo ?? '').trim();
    if (!raw) return fail('A tarefa precisa de um título.');
    if (a.data !== undefined && !isoOk(a.data)) return fail('A data tem de estar no formato AAAA-MM-DD.');
    const time = a.hora !== undefined ? cleanTime(String(a.hora)) : null;
    if (a.hora !== undefined && !time) return fail('A hora tem de estar no formato HH:MM.');
    const p = parseQuick(raw, s.lists);
    const listQ = typeof a.lista === 'string' ? fold(a.lista) : '';
    const listId = listQ ? (s.lists.find((l) => fold(l.name) === listQ)?.id ?? null) : p.listId;
    if (listQ && !listId) return fail(`Não há nenhuma lista chamada ${a.lista}.`);
    const t = newTask({
      title: (p.title || raw).slice(0, 300),
      due: (a.data as string | undefined) ?? p.due,
      time: time ?? p.time,
      priority: a.prioridade !== undefined ? PRIORITIES[a.prioridade as string] ?? 0 : p.priority,
      repeat: p.repeat, tags: p.tags, listId, remind: p.remind,
    });
    const warn = await saveTask(t);
    return ok(`Tarefa "${t.title}" criada, ${when(t)}.${warn ? ` ${warn}` : ''}`, { tarefa: brief(t, s.lists) }, async () => { await removeTask(t.id); });
  },
});

registerTool({
  name: 'tarefas.tarefa.concluir',
  app: APP,
  description: 'Marca uma tarefa como feita. Numa tarefa que se repete, cria a seguinte.',
  params: {
    id: { type: 'string', description: 'Identificador da tarefa.' },
    titulo: { type: 'string', description: 'Título da tarefa, se não souber o identificador.' },
  },
  risk: 'write',
  run: async (a) => {
    const s = await stateOrNull();
    if (!s) return fail(UNAVAILABLE);
    if (!a.id && !a.titulo) return fail('Indique o identificador ou o título da tarefa.');
    const t = findTask(s.tasks, a.id, a.titulo);
    if (!t) return fail('Não encontrei essa tarefa por fazer.');
    const undo = await completeTask(t.id);
    if (!undo) return fail('A tarefa já estava feita.');
    return ok(`Tarefa "${t.title}" concluída.`, { id: t.id }, undo);
  },
});

registerTool({
  name: 'tarefas.tarefa.adiar',
  app: APP,
  description: 'Adia uma tarefa por alguns dias ou para uma data.',
  params: {
    id: { type: 'string', description: 'Identificador da tarefa.' },
    titulo: { type: 'string', description: 'Título da tarefa, se não souber o identificador.' },
    dias: { type: 'number', description: 'Quantos dias adiar (1 a 365, por omissão 1).' },
    data: { type: 'string', description: 'Nova data no formato AAAA-MM-DD, em vez de dias.' },
  },
  risk: 'write',
  run: async (a) => {
    const s = await stateOrNull();
    if (!s) return fail(UNAVAILABLE);
    if (!a.id && !a.titulo) return fail('Indique o identificador ou o título da tarefa.');
    const t = findTask(s.tasks, a.id, a.titulo);
    if (!t) return fail('Não encontrei essa tarefa por fazer.');
    let due: string;
    if (a.data !== undefined) {
      if (!isoOk(a.data)) return fail('A data tem de estar no formato AAAA-MM-DD.');
      due = a.data;
    } else {
      const n = Math.max(1, Math.min(365, Math.round(Number(a.dias) || 1)));
      const base = t.due && t.due > todayISO() ? t.due : todayISO();
      due = addDays(base, n);
    }
    const before = { ...t };
    const warn = await saveTask({ ...t, due });
    return ok(`Tarefa "${t.title}" adiada para ${fmtDay(due)}.${warn ? ` ${warn}` : ''}`, { id: t.id, data: due }, async () => { await saveTask(before); });
  },
});

// Fonte do índice local do FDAIE: título, notas e lista de cada tarefa (feitas e por fazer).
registerTool({
  name: 'tarefas.atrasadas.passar',
  app: APP,
  description: 'Passa todas as tarefas atrasadas para hoje ou para outro dia, mantendo a hora e os lembretes.',
  params: {
    data: { type: 'string', description: 'Dia novo em AAAA-MM-DD. Por omissão, hoje.' },
  },
  risk: 'write',
  run: async (a) => {
    const s = await stateOrNull();
    if (!s) return fail(UNAVAILABLE);
    const today = todayISO();
    const day = a.data === undefined || a.data === '' ? today : a.data;
    if (!isoOk(day)) return fail('A data tem de estar no formato AAAA-MM-DD.');
    if (day < today) return fail('Escolha hoje ou um dia que ainda não passou.');
    const late = overdue(s.tasks, today);
    if (!late.length) return ok('Não há tarefas atrasadas.', { passadas: 0 });
    const r = reschedule(s.tasks, late.map((t) => t.id), day);
    for (const t of r.changed) await saveTask(t);
    return ok(`${r.changed.length} tarefa${r.changed.length === 1 ? '' : 's'} passada${r.changed.length === 1 ? '' : 's'} para ${day === today ? 'hoje' : fmtDay(day)}.`, { passadas: r.changed.length, data: day },
      async () => { for (const t of r.before) await saveTask(t); });
  },
});

registarFonte({
  id: 'tarefas', nome: 'Tarefas', app: APP,
  ler: async () => {
    const s = await stateOrNull();
    if (!s) return [];
    return s.tasks.map((t) => ({
      id: t.id, titulo: t.title, texto: [t.notes, listName(s.lists, t.listId), t.done ? 'feita' : 'por fazer', ...(t.tags ?? [])].filter(Boolean).join('. '),
      t: t.due ? parseISO(t.due).getTime() : t.doneAt ?? t.createdAt, abrir: { module: APP, screen: 'index', params: {} },
    }));
  },
});
