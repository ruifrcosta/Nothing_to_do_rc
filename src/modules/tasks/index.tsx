import React, { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { registerModule, type ScreenProps } from '../../core/registry';
import { useBackIntercept, useNav, useRouteState } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Screen, SearchField, SectionTitle, T, tap } from '../../ui/kit';
import { useUndo } from '../workout/undo';
import { exportAndOffer, textToHtml } from '../pdf/native';
import { Check, DateField, Group, Labeled, Line, Stat, SwipeRow, cleanTime, fmtDay, isoOf, todayISO, uid } from './shared';
import {
  PRIORITY_LABEL, REMIND_LABEL, REPEAT_LABEL, clearDone, getTasks, newTask, removeTask, restoreTask, saveLists, saveTask, toggleDone, useTasks,
  type Priority, type Remind, type Repeat, type Task, type TaskList,
} from './store';

type View_ = 'hoje' | 'proximos' | 'todas' | 'feitas';
const VIEWS: [View_, string][] = [['hoje', 'Hoje'], ['proximos', 'Próximos'], ['todas', 'Todas'], ['feitas', 'Concluídas']];

const byDue = (a: Task, b: Task) =>
  (a.due ?? '9999').localeCompare(b.due ?? '9999') || (a.time ?? '99').localeCompare(b.time ?? '99') || b.priority - a.priority || a.createdAt - b.createdAt;

function subtitleOf(t: Task, lists: TaskList[], showList: boolean) {
  const parts: string[] = [];
  if (t.due) parts.push(`${fmtDay(t.due)}${t.time ? ` às ${t.time}` : ''}`);
  if (showList && t.listId) { const l = lists.find((x) => x.id === t.listId); if (l) parts.push(l.name); }
  if (t.subtasks.length) parts.push(`${t.subtasks.filter((s) => s.done).length} de ${t.subtasks.length} passos`);
  if (t.repeat !== 'none') parts.push(REPEAT_LABEL[t.repeat].toLowerCase());
  if (t.remind !== 'none' && t.eventId) parts.push('com lembrete');
  if (t.tags.length) parts.push(t.tags.map((x) => `#${x}`).join(' '));
  return parts.join(', ');
}

/** Pontos de prioridade: um a três, o mais alto na cor de destaque. */
function PriorityDots({ p }: { p: Priority }) {
  const { theme } = useTheme();
  if (!p) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={`Prioridade ${PRIORITY_LABEL[p].toLowerCase()}`}>
      {Array.from({ length: p }, (_, i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p === 3 ? theme.accent : theme.ink }} />)}
    </View>
  );
}

function TaskLines({ items, lists, showList, onDelete }: { items: Task[]; lists: TaskList[]; showList: boolean; onDelete: (t: Task) => void }) {
  const { go } = useNav();
  const { theme } = useTheme();
  const today = todayISO();
  return (
    <Group>
      {items.map((t, i) => (
        <SwipeRow key={t.id} onRight={() => toggleDone(t.id)} rightLabel={t.done ? 'Reabrir' : 'Concluir'} onLeft={() => onDelete(t)}>
          <Line last={i === items.length - 1} strike={t.done} title={t.title} subtitle={subtitleOf(t, lists, showList)}
            left={<Check on={t.done} onPress={() => toggleDone(t.id)} label={t.done ? `Reabrir ${t.title}` : `Concluir ${t.title}`} />}
            right={<View style={{ alignItems: 'flex-end', gap: 6 }}>
              <PriorityDots p={t.priority} />
              {!t.done && t.due && t.due < today && <T size={11} weight="700" style={{ color: theme.accent }}>atrasada</T>}
            </View>}
            onPress={() => go('tasks', 'editar', { id: t.id })} />
        </SwipeRow>
      ))}
    </Group>
  );
}

function TasksHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const { tasks, lists, ready } = useTasks();
  const [view, setView] = useRouteState<View_>('view', 'hoje');
  const [listId, setListId] = useRouteState<string>('list', '');
  const [tag, setTag] = useRouteState<string>('tag', '');
  const [q, setQ] = useRouteState<string>('q', '');
  const [quick, setQuick] = useState('');
  const undo = useUndo();
  const today = todayISO();

  const tags = useMemo(() => [...new Set(tasks.flatMap((t) => t.tags))].sort(), [tasks]);
  const base = useMemo(() => tasks.filter((t) =>
    (!listId || t.listId === listId) && (!tag || t.tags.includes(tag)) &&
    (!q || `${t.title} ${t.notes} ${t.tags.join(' ')} ${t.subtasks.map((s) => s.title).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [tasks, listId, tag, q]);
  const open = base.filter((t) => !t.done);
  const overdue = open.filter((t) => t.due && t.due < today).sort(byDue);
  const dueToday = open.filter((t) => t.due === today).sort(byDue);
  const upcoming = open.filter((t) => t.due && t.due > today).sort(byDue);
  const noDate = open.filter((t) => !t.due).sort(byDue);
  const done = base.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const allOpen = tasks.filter((t) => !t.done);
  const heroToday = allOpen.filter((t) => t.due === today).length;
  const heroLate = allOpen.filter((t) => t.due && t.due < today).length;
  const doneToday = tasks.filter((t) => t.done && t.doneAt && new Date(t.doneAt).toDateString() === new Date().toDateString()).length;

  const del = async (t: Task) => {
    const removed = await removeTask(t.id);
    if (removed) undo.show('Tarefa apagada.', () => { restoreTask(removed); });
  };
  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    setQuick('');
    tap('success');
    await saveTask(newTask({ title, listId: listId || null, due: view === 'hoje' ? today : null, tags: tag ? [tag] : [] }));
  };

  const groups: { title: string; items: Task[] }[] =
    view === 'hoje' ? [{ title: 'Atrasadas', items: overdue }, { title: 'Hoje', items: dueToday }]
      : view === 'proximos' ? Object.entries(upcoming.reduce<Record<string, Task[]>>((m, t) => { (m[t.due!] ??= []).push(t); return m; }, {})).map(([d, items]) => ({ title: fmtDay(d), items }))
        : view === 'todas' ? [{ title: 'Com data', items: [...overdue, ...dueToday, ...upcoming] }, { title: 'Sem data', items: noDate }]
          : [{ title: 'Concluídas', items: done }];
  const shown = groups.filter((g) => g.items.length);

  const exportPdf = () => {
    const name = VIEWS.find((v) => v[0] === view)?.[1] ?? 'Tarefas';
    const body = shown.map((g) => `# ${g.title}\n${g.items.map((t) => `[${t.done ? 'x' : ' '}] ${t.title}${t.due ? ` (${fmtDay(t.due)}${t.time ? ` às ${t.time}` : ''})` : ''}${t.subtasks.length ? '\n' + t.subtasks.map((s) => `- ${s.done ? 'feito: ' : ''}${s.title}`).join('\n') : ''}`).join('\n')}`).join('\n\n');
    exportAndOffer(`Tarefas, ${name}`, textToHtml(`Tarefas, ${name}`, body), 'tarefas');
  };

  const emptyText: Record<View_, [string, string]> = {
    hoje: ['Nada para hoje', 'Escreva uma tarefa acima ou veja os próximos dias.'],
    proximos: ['Sem tarefas marcadas', 'Dê uma data a uma tarefa para a ver aqui.'],
    todas: ['Ainda sem tarefas', 'Escreva a primeira tarefa no campo acima.'],
    feitas: ['Nada concluído', 'Arraste uma tarefa para a direita ou toque no círculo para a concluir.'],
  };

  return (
    <Screen title="Tarefas">
      <Card tone="invert">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Stat invert value={String(heroToday)} label="para hoje" />
          <Stat invert accent={heroLate > 0} value={String(heroLate)} label="atrasadas" />
          <Stat invert value={String(doneToday)} label="feitas hoje" />
        </View>
        <Button kind="accent" label="Nova tarefa" onPress={() => go('tasks', 'editar', { listId: listId || null, due: view === 'hoje' ? today : null })} style={{ marginTop: 16 }} />
      </Card>
      <Field value={quick} onChangeText={setQuick} placeholder={view === 'hoje' ? 'Adicionar tarefa para hoje' : 'Adicionar tarefa'} returnKeyType="done" onSubmitEditing={addQuick} blurOnSubmit={false} accessibilityLabel="Adicionar tarefa rápida" />
      <Chips>{VIEWS.map(([k, l]) => <Chip key={k} label={l} active={view === k} onPress={() => setView(k)} />)}</Chips>
      <Chips>
        <Chip label="Todas as listas" active={!listId} onPress={() => setListId('')} />
        {lists.map((l) => <Chip key={l.id} label={l.name} active={listId === l.id} onPress={() => setListId(listId === l.id ? '' : l.id)} />)}
        <Chip label="Gerir listas" onPress={() => go('tasks', 'listas')} />
      </Chips>
      {tags.length > 0 && (
        <Chips>{tags.map((x) => <Chip key={x} label={`#${x}`} active={tag === x} onPress={() => setTag(tag === x ? '' : x)} />)}</Chips>
      )}
      {tasks.length > 4 && <SearchField placeholder="Procurar tarefas" value={q} onChangeText={setQ} onSubmit={setQ} />}
      {undo.bar}
      {ready && !shown.length && (q || tag
        ? <EmptyState title="Nenhuma tarefa encontrada" hint="Experimente outra palavra ou retire o filtro." action={{ label: 'Limpar filtros', onPress: () => { setQ(''); setTag(''); setListId(''); } }} />
        : <EmptyState title={emptyText[view][0]} hint={emptyText[view][1]} />)}
      {shown.map((g) => (
        <View key={g.title} style={{ gap: 10 }}>
          <SectionTitle>{`${g.title} (${g.items.length})`}</SectionTitle>
          <TaskLines items={g.items} lists={lists} showList={!listId} onDelete={del} />
        </View>
      ))}
      {!!shown.length && <T size={12} muted>Arraste para a direita para concluir e para a esquerda para apagar.</T>}
      {view === 'feitas' && done.length > 0 && (
        <Button kind="ghost" label="Limpar concluídas" onPress={() => Alert.alert('Limpar concluídas?', 'As tarefas concluídas saem da lista de vez.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Limpar', style: 'destructive', onPress: () => { clearDone(); } }])} />
      )}
      {!!shown.length && <Button kind="ghost" label="Exportar em PDF" onPress={exportPdf} />}
    </Screen>
  );
}

function EditTask({ params }: ScreenProps) {
  const { back } = useNav();
  const { tasks, ready } = useTasks();
  if (!ready) return <Screen title="Tarefa"><Loading /></Screen>;
  const existing = params.id ? tasks.find((t) => t.id === params.id) : undefined;
  if (params.id && !existing) {
    return (
      <Screen title="Tarefa">
        <EmptyState title="Tarefa não encontrada" hint="Pode ter sido apagada. Volte à lista." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }
  return <TaskForm initial={existing ?? newTask({ listId: params.listId ?? null, due: params.due ?? null })} isNew={!existing} />;
}

function TaskForm({ initial, isNew }: { initial: Task; isNew: boolean }) {
  const { back } = useNav();
  const { lists } = useTasks();
  const [t, setT] = useState<Task>(initial);
  const [timeText, setTimeText] = useState(initial.time ?? '');
  const [tagsText, setTagsText] = useState(initial.tags.join(', '));
  const [subText, setSubText] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = useRef(false);

  const dirty = () => !!t.title.trim() && JSON.stringify({ ...t, time: cleanTime(timeText), tags: parseTags(tagsText) }) !== JSON.stringify(initial);
  useBackIntercept(() => {
    if (saved.current || !dirty()) return false;
    Alert.alert('Guardar alterações?', 'Fez alterações a esta tarefa.', [
      { text: 'Descartar', style: 'destructive', onPress: () => { saved.current = true; back(); } },
      { text: 'Guardar', onPress: () => { commit(); } },
    ]);
    return true;
  });

  const set = (p: Partial<Task>) => setT({ ...t, ...p });
  async function commit() {
    const title = t.title.trim();
    if (!title) { Alert.alert('Falta o título', 'Escreva o que tem de fazer.'); return; }
    const time = timeText.trim() ? cleanTime(timeText) : null;
    if (timeText.trim() && !time) { Alert.alert('Hora inválida', 'Escreva a hora no formato 14:30.'); return; }
    if (t.remind !== 'none' && !t.due) { Alert.alert('Falta a data', 'Um lembrete precisa de uma data. Escolha a data ou retire o lembrete.'); return; }
    setBusy(true);
    const warn = await saveTask({ ...t, title, time, tags: parseTags(tagsText) });
    setBusy(false);
    saved.current = true;
    if (warn) Alert.alert('Tarefa guardada sem lembrete', warn, [{ text: 'OK', onPress: back }]);
    else back();
  }
  const addSub = () => {
    const title = subText.trim();
    if (!title) return;
    set({ subtasks: [...t.subtasks, { id: uid(), title, done: false }] });
    setSubText('');
  };
  const del = () => Alert.alert('Apagar tarefa?', t.title || 'Esta tarefa', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { saved.current = true; await removeTask(t.id); back(); } },
  ]);
  return (
    <Screen title={isNew ? 'Nova tarefa' : 'Tarefa'}>
      <Field value={t.title} onChangeText={(v) => set({ title: v })} placeholder="O que tem de fazer" autoFocus={isNew} style={{ fontSize: 19, minHeight: 56 }} accessibilityLabel="Título" />
      <Field value={t.notes} onChangeText={(v) => set({ notes: v })} placeholder="Notas" multiline textAlignVertical="top" style={{ minHeight: 90, paddingTop: 14 }} accessibilityLabel="Notas" />
      <Labeled label="Lista">
        <Chips>
          <Chip label="Sem lista" active={!t.listId} onPress={() => set({ listId: null })} />
          {lists.map((l) => <Chip key={l.id} label={l.name} active={t.listId === l.id} onPress={() => set({ listId: l.id })} />)}
        </Chips>
      </Labeled>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1.4 }}><Labeled label="Data"><DateField label="Data" value={t.due} onChange={(v) => set({ due: v })} allowNone /></Labeled></View>
        <View style={{ flex: 1 }}><Labeled label="Hora"><Field value={timeText} onChangeText={setTimeText} placeholder="Sem hora" keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel="Hora, formato 14:30" /></Labeled></View>
      </View>
      <Chips>{['08:00', '09:00', '13:00', '18:00', '21:00'].map((h) => <Chip key={h} label={h} active={timeText === h} onPress={() => setTimeText(h)} />)}{!!timeText && <Chip label="Sem hora" onPress={() => setTimeText('')} />}</Chips>
      <Labeled label="Prioridade">
        <Chips>{([0, 1, 2, 3] as Priority[]).map((p) => <Chip key={p} label={PRIORITY_LABEL[p]} active={t.priority === p} onPress={() => set({ priority: p })} />)}</Chips>
      </Labeled>
      <Labeled label="Repetir">
        <Chips>{(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => <Chip key={r} label={REPEAT_LABEL[r]} active={t.repeat === r} onPress={() => set({ repeat: r })} />)}</Chips>
      </Labeled>
      <Labeled label="Lembrete">
        <Chips>{(Object.keys(REMIND_LABEL) as Remind[]).map((r) => <Chip key={r} label={REMIND_LABEL[r]} active={t.remind === r} onPress={() => set({ remind: r })} />)}</Chips>
      </Labeled>
      {t.remind !== 'none' && <T size={12} muted>O lembrete fica como evento com alarme no calendário do telefone. Sem hora, toca às 09:00.</T>}
      <Labeled label="Etiquetas">
        <Field value={tagsText} onChangeText={setTagsText} placeholder="casa, compras" autoCapitalize="none" accessibilityLabel="Etiquetas separadas por vírgulas" />
      </Labeled>
      <SectionTitle>Passos</SectionTitle>
      {t.subtasks.length > 0 && (
        <Group>
          {t.subtasks.map((s, i) => (
            <Line key={s.id} last={i === t.subtasks.length - 1} strike={s.done} title={s.title}
              left={<Check on={s.done} label={s.done ? `Reabrir ${s.title}` : `Concluir ${s.title}`} onPress={() => set({ subtasks: t.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })} />}
              right={<Pressable onPress={() => { tap('warn'); set({ subtasks: t.subtasks.filter((x) => x.id !== s.id) }); }} accessibilityRole="button" accessibilityLabel={`Remover ${s.title}`} hitSlop={10} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <T size={13} muted>Remover</T>
              </Pressable>} />
          ))}
        </Group>
      )}
      <Field value={subText} onChangeText={setSubText} placeholder="Adicionar passo" onSubmitEditing={addSub} blurOnSubmit={false} returnKeyType="done" accessibilityLabel="Adicionar passo" />
      <Button kind="accent" label={busy ? 'A guardar' : 'Guardar'} disabled={busy} onPress={commit} style={{ marginTop: 8 }} />
      {!isNew && <Button kind="ghost" label={t.done ? 'Reabrir tarefa' : 'Marcar como concluída'} onPress={async () => { saved.current = true; await toggleDone(t.id); back(); }} />}
      {!isNew && <Button kind="ghost" label="Apagar" onPress={del} />}
      {!isNew && <T size={12} muted>{`Criada ${fmtDay(isoOf(new Date(t.createdAt)))}.`}</T>}
    </Screen>
  );
}

const parseTags = (s: string) => [...new Set(s.split(/[,;]/).map((x) => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];

function ListsScreen() {
  const { lists, tasks } = useTasks();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const add = () => {
    const n = name.trim();
    if (!n) return;
    saveLists([...lists, { id: uid(), name: n }]);
    setName('');
  };
  const remove = (l: TaskList) => Alert.alert(`Apagar a lista ${l.name}?`, 'As tarefas desta lista ficam sem lista. Não são apagadas.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar lista', style: 'destructive', onPress: () => saveLists(lists.filter((x) => x.id !== l.id)) },
  ]);
  return (
    <Screen title="Listas">
      <Field value={name} onChangeText={setName} placeholder="Nova lista, por exemplo Casa" onSubmitEditing={add} returnKeyType="done" accessibilityLabel="Nome da nova lista" />
      <Button label="Criar lista" disabled={!name.trim()} onPress={add} />
      {!lists.length && <EmptyState title="Sem listas" hint="As listas ajudam a separar projectos, casa e trabalho." />}
      {lists.length > 0 && (
        <Group>
          {lists.map((l, i) => editing === l.id ? (
            <View key={l.id} style={{ paddingVertical: 10, gap: 8 }}>
              <Field value={editName} onChangeText={setEditName} autoFocus accessibilityLabel="Novo nome da lista" />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button kind="ghost" label="Cancelar" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                <Button label="Guardar" disabled={!editName.trim()} onPress={() => { saveLists(lists.map((x) => (x.id === l.id ? { ...x, name: editName.trim() } : x))); setEditing(null); }} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <Line key={l.id} last={i === lists.length - 1} title={l.name} subtitle={`${tasks.filter((t) => t.listId === l.id && !t.done).length} por fazer`}
              onPress={() => { setEditing(l.id); setEditName(l.name); }} onLongPress={() => remove(l)} />
          ))}
        </Group>
      )}
      {lists.length > 0 && <T size={12} muted>Toque para mudar o nome. Mantenha premido para apagar.</T>}
    </Screen>
  );
}

function TasksCard() {
  const { go } = useNav();
  const { tasks } = useTasks();
  const today = todayISO();
  const open = tasks.filter((t) => !t.done && t.due && t.due <= today).sort(byDue);
  return (
    <Card onPress={() => go('tasks')}>
      <T size={12} muted weight="600">Tarefas</T>
      <Dot size={26} style={{ marginTop: 4 }}>{open.length ? `${open.length} para hoje` : 'Dia livre'}</Dot>
      {open.slice(0, 3).map((t) => <T key={t.id} size={14} numberOfLines={1} style={{ marginTop: 4 }}>{t.title}</T>)}
    </Card>
  );
}

registerModule({
  id: 'tasks',
  title: 'Tarefas',
  glyph: 'V',
  tagline: 'Listas, datas e lembretes',
  order: 15,
  screens: { index: TasksHome, editar: EditTask, listas: ListsScreen },
  HomeCard: TasksCard,
  search: async (q) => {
    const n = q.toLowerCase();
    const { tasks } = await getTasks();
    return tasks
      .filter((t) => `${t.title} ${t.notes} ${t.tags.join(' ')}`.toLowerCase().includes(n))
      .sort((a, b) => Number(a.done) - Number(b.done))
      .slice(0, 8)
      .map((t) => ({ id: t.id, moduleId: 'tasks', title: t.title, subtitle: t.done ? 'Tarefa concluída' : t.due ? `Tarefa, ${fmtDay(t.due)}` : 'Tarefa', screen: 'editar', params: { id: t.id } }));
  },
  sources: [],
});
