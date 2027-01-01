import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useBackIntercept, useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { BigTitle, ScreenBar, Button, Card, Dot, EmptyState, Field, Loading, Screen, SearchField, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { EASE_OUT, isReduced } from '@nothing/ui/motion';
import { exportAndOffer, textToHtml } from '@nothing/services/pdf/native';
import { usePdfViewerLink } from '@nothing/services/pdf/useViewer';
import { Check, DateSheet, Group, Line, SwipeRow, cleanTime, fmtDay, isoOf, todayISO, uid } from '@nothing/services/productivity/shared';
import {
  PRIORITY_LABEL, REMIND_LABEL, REPEAT_LABEL, clearDone, completeTask, getTasks, newTask, removeTask, restoreTask, saveLists, saveTask, toggleDone, toggleSubtask, useTasks,
  type Priority, type Remind, type Repeat, type Task, type TaskList,
} from './store';
import { parseQuick, type QuickToken } from './parse';
import { Glyph, GlyphButton, Meter, Tabs, TimeSheet, useSnack, type GlyphName } from '@nothing/services/productivity/taskUi';
import { AccaoTopo, AccoesTopo } from '@nothing/services/ui-apps/topo';
import { VIEW_KEY, byDue, dayProgress, listName, listProgress, listSections, overdue, priorityText, reschedule, searchTasks, todaySections, upcomingSections, type Section } from './views';
import { load, save } from '@nothing/core/storage';
import './tools';
import './metrics';

type Tab = 'hoje' | 'proximos' | 'listas';
const isTab = (v: unknown): v is Tab => v === 'hoje' || v === 'proximos' || v === 'listas';

/**
 * Uma tarefa na lista. Ao tocar no círculo, o visto aparece e a linha fica riscada um instante
 * antes de sair da lista (com Desfazer no aviso). Arrastar para a direita conclui, para a esquerda apaga.
 */
function TaskRow({ t, lists, showList, last, today, onDone, onDelete }: { t: Task; lists: TaskList[]; showList: boolean; last: boolean; today: string; onDone: (t: Task) => void; onDelete: (t: Task) => void }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const [completing, setCompleting] = useState(false);
  const [open, setOpen] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const on = t.done || completing;
  const complete = () => {
    if (t.done) { toggleDone(t.id); return; }
    if (completing) return;
    setCompleting(true);
    if (!isReduced()) Animated.timing(fade, { toValue: 0.45, duration: 360, delay: 120, easing: EASE_OUT, useNativeDriver: true }).start();
    timer.current = setTimeout(() => { onDone(t); }, isReduced() ? 120 : 520);
  };
  const late = !t.done && !!t.due && t.due < today;
  const listLabel = showList ? listName(lists, t.listId) : undefined;
  const subsDone = t.subtasks.filter((s) => s.done).length;
  const meta: { text: string; accent?: boolean; glyph?: GlyphName }[] = [];
  // Prioridade com bandeira e nome: os três pontos de antes liam-se como um botão de mais opções.
  if (t.priority && !t.done) meta.push({ text: priorityText(t.priority), accent: t.priority === 3, glyph: 'flag' });
  if (t.due) meta.push({ text: `${fmtDay(t.due)}${t.time ? ` às ${t.time}` : ''}`, accent: late, glyph: 'calendar' });
  else if (t.time) meta.push({ text: t.time, glyph: 'clock' });
  if (t.repeat !== 'none') meta.push({ text: REPEAT_LABEL[t.repeat].toLowerCase(), glyph: 'repeat' });
  if (t.remind !== 'none' && t.eventId) meta.push({ text: 'lembrete', glyph: 'bell' });
  if (listLabel) meta.push({ text: listLabel, glyph: 'folder' });
  if (t.tags.length) meta.push({ text: t.tags.map((x) => `#${x}`).join(' ') });

  return (
    <SwipeRow onRight={complete} rightLabel={t.done ? 'Reabrir' : 'Concluir'} onLeft={() => onDelete(t)}>
      <Animated.View style={{ opacity: fade, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
        <Pressable onPress={() => { tap(); go('tasks', 'editar', { id: t.id }); }} accessibilityRole="button" accessibilityLabel={`${t.title}${meta.length ? `, ${meta.map((m) => m.text).join(', ')}` : ''}`}
          accessibilityHint="Abre a tarefa. Arraste para a direita para concluir e para a esquerda para apagar."
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingVertical: 16, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ paddingTop: 1 }}><Check on={on} onPress={complete} label={t.done ? `Reabrir ${t.title}` : `Concluir ${t.title}`} /></View>
          <View style={{ flex: 1, gap: 4 }}>
            <T size={16} weight="500" numberOfLines={3} style={on ? { textDecorationLine: 'line-through', color: theme.muted } : undefined}>{t.title}</T>
            {meta.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 }}>
                {meta.map((m, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {m.glyph && <Glyph name={m.glyph} size={12} color={m.accent ? theme.accent : theme.muted} />}
                    <T size={13} style={{ color: m.accent ? theme.accent : theme.muted }}>{m.text}</T>
                  </View>
                ))}
              </View>
            )}
            {t.subtasks.length > 0 && (
              <Pressable onPress={() => { tap('select'); setOpen((v) => !v); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${subsDone} de ${t.subtasks.length} passos. ${open ? 'Esconder' : 'Mostrar'} os passos`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
                <View style={{ width: 48 }}><Meter value={subsDone / t.subtasks.length} /></View>
                <T size={12} muted>{`${subsDone} de ${t.subtasks.length} passos`}</T>
                <Glyph name={open ? 'up' : 'down'} size={12} color={theme.muted} />
              </Pressable>
            )}
            {open && t.subtasks.map((s) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 }}>
                <View style={{ transform: [{ scale: 0.8 }] }}><Check on={s.done} onPress={() => toggleSubtask(t.id, s.id)} label={s.done ? `Reabrir ${s.title}` : `Concluir ${s.title}`} /></View>
                <T size={14} style={s.done ? { textDecorationLine: 'line-through', color: theme.muted } : undefined}>{s.title}</T>
              </View>
            ))}
          </View>
        </Pressable>
      </Animated.View>
    </SwipeRow>
  );
}

function SectionBlock({ s, lists, showList, today, onDone, onDelete, collapsible, action }: { s: Section; lists: TaskList[]; showList: boolean; today: string; onDone: (t: Task) => void; onDelete: (t: Task) => void; collapsible?: boolean; action?: { label: string; run: () => void } }) {
  const { theme } = useTheme();
  const [shut, setShut] = useState(!!collapsible);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
        <Pressable disabled={!collapsible} onPress={() => { tap('select'); setShut((v) => !v); }} accessibilityRole={collapsible ? 'button' : 'header'} accessibilityLabel={`${s.title}, ${s.items.length}${collapsible ? (shut ? ', mostrar' : ', esconder') : ''}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, flex: 1 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: s.tone === 'accent' ? theme.accent : s.tone === 'muted' ? theme.line : theme.ink }} />
          <T size={13} weight="700" style={{ color: s.tone === 'accent' ? theme.accent : theme.muted, flex: 1 }}>{`${s.title}  ${s.items.length}`}</T>
          {collapsible && <Glyph name={shut ? 'down' : 'up'} size={14} color={theme.muted} />}
        </Pressable>
        {action && (
          <Pressable onPress={() => { tap('select'); action.run(); }} accessibilityRole="button" accessibilityLabel={action.label} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
            <T size={13} weight="600">{action.label}</T>
          </Pressable>
        )}
      </View>
      {!shut && (
        <Group>
          {s.items.map((t, i) => <TaskRow key={t.id} t={t} lists={lists} showList={showList} last={i === s.items.length - 1} today={today} onDone={onDone} onDelete={onDelete} />)}
        </Group>
      )}
    </View>
  );
}

/** Acções comuns: concluir e apagar com Desfazer no aviso. */
function useTaskActions() {
  const snack = useSnack();
  const onDone = async (t: Task) => {
    const undo = await completeTask(t.id);
    if (undo) snack.show(t.repeat !== 'none' ? 'Concluída. A próxima ficou marcada.' : 'Tarefa concluída.', { label: 'Desfazer', run: () => { undo(); } });
  };
  const onDelete = async (t: Task) => {
    const removed = await removeTask(t.id);
    if (removed) snack.show('Tarefa apagada.', { label: 'Desfazer', run: () => { restoreTask(removed); } });
  };
  /** Passa as atrasadas para hoje, com Desfazer. Os lembretes acompanham (saveTask volta a marcá-los). */
  const onReschedule = async (tasks: Task[], day: string) => {
    const r = reschedule(tasks, tasks.map((t) => t.id), day);
    if (!r.changed.length) return;
    for (const t of r.changed) await saveTask(t);
    tap('success');
    snack.show(r.changed.length === 1 ? 'Passou para hoje.' : `${r.changed.length} tarefas passaram para hoje.`, { label: 'Desfazer', run: () => { r.before.forEach((t) => { saveTask(t); }); } });
  };
  return { snack, onDone, onDelete, onReschedule };
}

/**
 * Barra de adicionar no fundo: lê a frase em português (data, hora, repetição, !prioridade,
 * #etiqueta ou #lista) e mostra o que percebeu antes de guardar.
 */
function QuickAdd({ lists, defaults, onAdded }: { lists: TaskList[]; defaults: Partial<Task>; onAdded: (t: Task, warn?: string) => void }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const p = useMemo(() => (text.trim() ? parseQuick(text, lists) : null), [text, lists]);
  const build = () => {
    if (!p) return null;
    return newTask({
      ...defaults,
      title: p.title || text.trim(),
      due: p.due ?? defaults.due ?? null,
      time: p.time,
      repeat: p.repeat,
      priority: p.priority || defaults.priority || 0,
      tags: [...new Set([...(defaults.tags ?? []), ...p.tags])],
      listId: p.listId ?? defaults.listId ?? null,
      remind: p.remind,
    });
  };
  const submit = async () => {
    const t = build();
    if (!t || !t.title.trim()) return;
    setText('');
    tap('success');
    const warn = await saveTask(t);
    onAdded(t, warn);
  };
  const details = () => {
    const t = build();
    setText('');
    go('tasks', 'editar', t ? { draft: t } : { listId: defaults.listId ?? null, due: defaults.due ?? null });
  };
  const chip = (k: QuickToken, i: number) => (
    <View key={`${k.kind}${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 28, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card }}>
      <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: k.kind === 'priority' || k.kind === 'date' ? theme.accent : theme.ink }} />
      <T size={13}>{k.label}</T>
    </View>
  );
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg, gap: 8 }}>
      {focused && p && p.tokens.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: 8 }} accessibilityLabel={`Percebido: ${p.tokens.map((x) => x.label).join(', ')}`}>
          {p.tokens.map(chip)}
        </ScrollView>
      )}
      {focused && !text && <T size={12} muted>Experimente: amanhã às 9 ligar ao banco !alta #trabalho</T>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <TextInput value={text} onChangeText={setText} onSubmitEditing={submit} blurOnSubmit={false} returnKeyType="done" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          placeholder="Nova tarefa" placeholderTextColor={theme.muted} selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Nova tarefa. Pode escrever a data, a hora, !prioridade e #lista"
          style={{ flex: 1, minHeight: 48, fontSize: 16, color: theme.ink, paddingHorizontal: 20, borderRadius: 24, backgroundColor: theme.card, borderWidth: focused ? 1 : StyleSheet.hairlineWidth, borderColor: focused ? theme.accent : theme.line }} />
        {focused && !!text.trim() && <GlyphButton name="more" label="Abrir com mais detalhes" onPress={details} />}
        <Pressable onPress={text.trim() ? submit : details} accessibilityRole="button" accessibilityLabel={text.trim() ? 'Adicionar tarefa' : 'Nova tarefa com detalhes'}
          style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
          <Glyph name={text.trim() ? 'send' : 'plus'} size={22} color={theme.accentInk} />
        </Pressable>
      </View>
    </View>
  );
}

function exportTasks(title: string, sections: Section[], open?: Parameters<typeof exportAndOffer>[3]) {
  const body = sections.map((g) => `# ${g.title}\n${g.items.map((t) => `[${t.done ? 'x' : ' '}] ${t.title}${t.due ? ` (${fmtDay(t.due)}${t.time ? ` às ${t.time}` : ''})` : ''}${t.subtasks.length ? `\n${t.subtasks.map((s) => `- ${s.done ? 'feito: ' : ''}${s.title}`).join('\n')}` : ''}`).join('\n')}`).join('\n\n');
  exportAndOffer(title, textToHtml(title, body), 'tarefas', open);
}

function TasksHome() {
  usePdfViewerLink();
  const { theme } = useTheme();
  const { go } = useNav();
  const { tasks, lists, ready } = useTasks();
  const [tabRaw, setTabRaw] = useRouteState<string>('view', '');
  // Volta à vista onde estava da última vez (Hoje, Próximos ou Listas).
  useEffect(() => { if (!tabRaw) load<string>(VIEW_KEY, 'hoje').then((v) => setTabRaw(isTab(v) ? v : 'hoje')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tab: Tab = isTab(tabRaw) ? tabRaw : 'hoje';
  const setTab = (v: Tab) => { setTabRaw(v); save(VIEW_KEY, v); };
  const [q, setQ] = useRouteState<string>('q', '');
  const [searchOn, setSearchOn] = useState(!!q);
  const [menu, setMenu] = useState(false);
  const { snack, onDone, onDelete, onReschedule } = useTaskActions();
  const today = todayISO();

  const today_ = useMemo(() => todaySections(tasks, today), [tasks, today]);
  const upcoming = useMemo(() => upcomingSections(tasks, today), [tasks, today]);
  const found = useMemo(() => searchTasks(tasks, q), [tasks, q]);
  const prog = dayProgress(tasks, today);
  const openToday = tasks.filter((t) => !t.done && t.due && t.due <= today).length;
  const upcomingCount = upcoming.reduce((n, s) => n + s.items.length, 0);
  useBackIntercept(() => { if (searchOn) { setSearchOn(false); setQ(''); return true; } return false; });

  const added = (t: Task, warn?: string) => {
    // Uma tarefa para outro dia não aparece em Hoje: dizer sempre onde ficou, com Ver, mesmo sem lembrete.
    const where = t.due && t.due !== today ? `Adicionada para ${fmtDay(t.due)}${t.time ? ` às ${t.time}` : ''}.` : '';
    if (where) snack.show(warn ? `${where} ${warn}` : where, { label: 'Ver', run: () => setTab('proximos') });
    else if (warn) snack.show(`Tarefa guardada sem lembrete. ${warn}`);
  };

  const sections = tab === 'hoje' ? today_ : tab === 'proximos' ? upcoming : [];
  const emptyFor: Record<Tab, [string, string]> = {
    hoje: [prog.doneToday ? 'Tudo feito por hoje' : 'Dia livre', prog.doneToday ? `Concluiu ${prog.doneToday} ${prog.doneToday === 1 ? 'tarefa' : 'tarefas'} hoje.` : 'Escreva em baixo, por exemplo: "hoje às 18 ir ao ginásio".'],
    proximos: ['Nada marcado para os próximos dias', 'Escreva "sexta às 10 reunião" ou "todas as segundas regar as plantas".'],
    listas: ['', ''],
  };

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1 }}>
        {/* Mesmo cabeçalho das outras apps: voltar e acções em cima, título grande por baixo. */}
        <ScreenBar right={<AccoesTopo>
          <AccaoTopo icon="search" label={searchOn ? 'Fechar a pesquisa' : 'Procurar tarefas'} active={searchOn} onPress={() => { if (searchOn) setQ(''); setSearchOn((v) => !v); }} />
          <AccaoTopo icon="more" label="Mais opções" onPress={() => setMenu(true)} />
        </AccoesTopo>} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120, gap: 12 }}>
          <BigTitle title="Tarefas" moduleId="tasks" subtitle={searchOn ? undefined : prog.total ? `${prog.doneToday} de ${prog.total} feitas hoje${prog.left ? `, faltam ${prog.left}` : ''}` : 'Nada marcado para hoje'} />
          {!searchOn && prog.doneToday > 0 && <Meter value={prog.ratio} />}
          {searchOn && <SearchField placeholder="Procurar em todas as tarefas" value={q} onChangeText={setQ} onSubmit={setQ} />}
          {searchOn ? (
            q.trim() ? (
              found.length ? (
                <Group>{found.slice(0, 80).map((t, i) => <TaskRow key={t.id} t={t} lists={lists} showList last={i === Math.min(found.length, 80) - 1} today={today} onDone={onDone} onDelete={onDelete} />)}</Group>
              ) : <EmptyState title="Nenhuma tarefa encontrada" hint="Experimente outra palavra." />
            ) : <T size={14} muted>Procura no título, nas notas, nos passos e nas etiquetas.</T>
          ) : (
            <>
              <Tabs<Tab> value={tab} onChange={setTab} tabs={[['hoje', 'Hoje', openToday], ['proximos', 'Próximos', upcomingCount], ['listas', 'Listas']]} />
              {!ready && <Loading />}
              {ready && tab !== 'listas' && !sections.length && <EmptyState title={emptyFor[tab][0]} hint={emptyFor[tab][1]} />}
              {ready && sections.map((s) => (
                <SectionBlock key={s.key} s={s} lists={lists} showList today={today} onDone={onDone} onDelete={onDelete} collapsible={s.key === 'feitas'}
                  action={s.key === 'atrasadas' ? { label: 'Passar para hoje', run: () => onReschedule(overdue(tasks, today), today) } : undefined} />
              ))}
              {ready && tab === 'listas' && <ListsOverview tasks={tasks} lists={lists} />}
            </>
          )}
        </ScrollView>
        <QuickAdd lists={lists} defaults={{ due: tab === 'hoje' && !searchOn ? today : null }} onAdded={added} />
        {snack.node}
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <Dot size={22}>Tarefas</Dot>
        <Button kind="ghost" label="Gerir listas" onPress={() => { setMenu(false); go('tasks', 'listas'); }} />
        <Button kind="ghost" label="Exportar esta vista em PDF" disabled={!sections.length} onPress={() => { setMenu(false); exportTasks(`Tarefas, ${tab === 'hoje' ? 'hoje' : 'próximos dias'}`, sections); }} />
        <Button kind="ghost" label="Limpar todas as concluídas" disabled={!tasks.some((t) => t.done)} onPress={() => {
          setMenu(false);
          alerta('Limpar concluídas?', 'As tarefas concluídas saem de vez. Esta acção não se pode desfazer.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Limpar', style: 'destructive', onPress: () => { clearDone(); } }]);
        }} />
      </Sheet>
    </Screen>
  );
}

function ListsOverview({ tasks, lists }: { tasks: Task[]; lists: TaskList[] }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const none = listProgress(tasks, null);
  const rows: { id: string | null; name: string }[] = [...lists.map((l) => ({ id: l.id, name: l.name })), ...(none.total ? [{ id: null, name: 'Sem lista' }] : [])];
  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      {rows.length > 0 ? (
        <Group>
          {rows.map((r, i) => {
            const p = listProgress(tasks, r.id);
            return (
              <Pressable key={r.id ?? '~'} onPress={() => { tap(); go('tasks', 'lista', { id: r.id }); }} accessibilityRole="button" accessibilityLabel={`${r.name}, ${p.open} por fazer, ${p.done} feitas`}
                style={({ pressed }) => ({ paddingVertical: 16, gap: 8, borderBottomWidth: i === rows.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Glyph name="folder" size={18} color={theme.muted} />
                  <T size={16} weight="600" style={{ flex: 1 }} numberOfLines={1}>{r.name}</T>
                  <T size={13} muted>{p.total ? `${p.open} por fazer` : 'vazia'}</T>
                </View>
                {p.total > 0 && <View style={{ paddingLeft: 32 }}><Meter value={p.ratio} /></View>}
              </Pressable>
            );
          })}
        </Group>
      ) : <EmptyState title="Sem listas" hint="Crie listas para separar casa, trabalho e projectos." />}
      <Button kind="ghost" label="Gerir listas" onPress={() => go('tasks', 'listas')} />
    </View>
  );
}

function ListScreen({ params }: ScreenProps) {
  usePdfViewerLink();
  const { theme } = useTheme();
  const { back } = useNav();
  const { tasks, lists, ready } = useTasks();
  const id: string | null = typeof params.id === 'string' ? params.id : null;
  const list = id ? lists.find((l) => l.id === id) : undefined;
  const { snack, onDone, onDelete, onReschedule } = useTaskActions();
  const today = todayISO();
  const sections = useMemo(() => listSections(tasks, id, today), [tasks, id, today]);
  const p = listProgress(tasks, id);
  if (!ready) return <Screen title="Lista"><Loading /></Screen>;
  if (id && !list) return <Screen title="Lista"><EmptyState title="Lista não encontrada" hint="Pode ter sido apagada." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const name = list?.name ?? 'Sem lista';
  return (
    <Screen title={name} scroll={false} right={<AccaoTopo icon="share" label="Exportar a lista em PDF" disabled={!sections.length} onPress={() => exportTasks(`Tarefas, ${name}`, sections)} />}>
      <View style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120, gap: 12 }}>
          <View style={{ gap: 8, paddingTop: 4 }}>
            <Dot size={34} numberOfLines={2}>{name}</Dot>
            <T size={14} muted>{p.total ? `${p.done} de ${p.total} feitas` : 'Lista vazia'}</T>
            {p.total > 0 && <Meter value={p.ratio} />}
          </View>
          {!sections.length && <EmptyState title="Nada nesta lista" hint={`Escreva em baixo. Noutra vista, use #${name.toLowerCase().replace(/\s+/g, '')} para pôr uma tarefa aqui.`} />}
          {sections.map((s) => <SectionBlock key={s.key} s={s} lists={lists} showList={false} today={today} onDone={onDone} onDelete={onDelete} collapsible={s.key === 'feitas'}
            action={s.key === 'atrasadas' ? { label: 'Passar para hoje', run: () => onReschedule(s.items, today) } : undefined} />)}
        </ScrollView>
        <QuickAdd lists={lists} defaults={{ listId: id }} onAdded={(t, warn) => { if (warn) snack.show(`Tarefa guardada sem lembrete. ${warn}`); }} />
        {snack.node}
      </View>
    </Screen>
  );
}

function EditTask({ params }: ScreenProps) {
  const { back } = useNav();
  const { tasks, ready } = useTasks();
  if (!ready) return <Screen title="Tarefa"><Loading /></Screen>;
  const existing = params.id ? tasks.find((t) => t.id === params.id) : undefined;
  if (params.id && !existing) {
    return <Screen title="Tarefa"><EmptyState title="Tarefa não encontrada" hint="Pode ter sido apagada. Volte à lista." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  }
  const draft = params.draft && typeof params.draft === 'object' ? (params.draft as Task) : null;
  const initial = existing ?? (draft ? { ...newTask(), ...draft, id: draft.id || uid() } : newTask({ listId: params.listId ?? null, due: params.due ?? null }));
  return <TaskForm key={initial.id} initial={initial} isNew={!existing} />;
}

type Pick = 'date' | 'time' | 'repeat' | 'remind' | 'priority' | 'list' | null;

/** Linha de propriedade do editor: símbolo, nome e valor; toque para mudar. */
function PropRow({ glyph, label, value, onPress, accent, last, onClear }: { glyph: GlyphName; label: string; value: string; onPress: () => void; accent?: boolean; last?: boolean; onClear?: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 54, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
      <Glyph name={glyph} size={18} color={accent ? theme.accent : theme.muted} />
      <T size={15} style={{ flex: 1 }}>{label}</T>
      <T size={15} muted={!accent} style={accent ? { color: theme.accent } : undefined} numberOfLines={1}>{value}</T>
      {onClear && (
        <Pressable onPress={() => { tap('select'); onClear(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Retirar ${label.toLowerCase()}`} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Glyph name="close" size={14} color={theme.muted} />
        </Pressable>
      )}
    </Pressable>
  );
}

function OptionSheet<K extends string | number>({ visible, title, options, value, onPick, onClose }: { visible: boolean; title: string; options: [K, string][]; value: K; onPick: (k: K) => void; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Dot size={22}>{title}</Dot>
      <Group>
        {options.map(([k, l], i) => (
          <Line key={String(k)} last={i === options.length - 1} title={l} right={value === k ? <Glyph name="done" size={18} /> : undefined} onPress={() => { onPick(k); onClose(); }} />
        ))}
      </Group>
    </Sheet>
  );
}

function TaskForm({ initial, isNew }: { initial: Task; isNew: boolean }) {
  const { theme } = useTheme();
  const { back } = useNav();
  const { lists } = useTasks();
  const [t, setT] = useState<Task>(initial);
  const [tagsText, setTagsText] = useState(initial.tags.join(', '));
  const [subText, setSubText] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Pick>(null);
  const saved = useRef(false);
  const set = (p: Partial<Task>) => setT((cur) => ({ ...cur, ...p }));
  const today = todayISO();

  const dirty = () => !!t.title.trim() && JSON.stringify({ ...t, tags: parseTags(tagsText) }) !== JSON.stringify(initial);
  useBackIntercept(() => {
    if (pick) { setPick(null); return true; }
    if (saved.current || !dirty()) return false;
    alerta('Guardar alterações?', 'Fez alterações a esta tarefa.', [
      { text: 'Descartar', style: 'destructive', onPress: () => { saved.current = true; back(); } },
      { text: 'Guardar', onPress: () => { commit(); } },
    ]);
    return true;
  });

  async function commit() {
    const title = t.title.trim();
    if (!title) { alerta('Falta o título', 'Escreva o que tem de fazer.'); return; }
    const time = t.time ? cleanTime(t.time) : null;
    if (t.remind !== 'none' && !t.due) { alerta('Falta a data', 'Um lembrete precisa de uma data. Escolha a data ou retire o lembrete.'); return; }
    setBusy(true);
    const next = { ...t, title, time, tags: parseTags(tagsText) };
    let warn: string | undefined;
    if (!initial.done && next.done && next.repeat !== 'none') {
      // Concluída no editor: guarda as alterações e cria a próxima repetição.
      warn = await saveTask({ ...next, done: false, doneAt: undefined });
      await completeTask(next.id);
    } else warn = await saveTask(next);
    setBusy(false);
    saved.current = true;
    if (warn) alerta('Tarefa guardada sem lembrete', warn, [{ text: 'Fechar', onPress: back }]);
    else back();
  }
  const addSub = () => {
    const title = subText.trim();
    if (!title) return;
    set({ subtasks: [...t.subtasks, { id: uid(), title, done: false }] });
    setSubText('');
  };
  const del = () => alerta('Apagar tarefa?', t.title || 'Esta tarefa', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { saved.current = true; await removeTask(t.id); back(); } },
  ]);
  const late = !t.done && !!t.due && t.due < today;
  const done = t.subtasks.filter((s) => s.done).length;

  return (
    <Screen title={isNew ? 'Nova tarefa' : 'Tarefa'} scroll={false} right={!isNew ? <AccaoTopo icon="apagar" label="Apagar tarefa" onPress={del} /> : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingTop: 8 }}>
          {!isNew && <View style={{ paddingTop: 12 }}><Check on={t.done} onPress={() => set({ done: !t.done, doneAt: !t.done ? Date.now() : undefined })} label={t.done ? 'Reabrir' : 'Concluir'} /></View>}
          <TextInput value={t.title} onChangeText={(v) => set({ title: v.replace(/\n/g, ' ') })} placeholder="O que tem de fazer" placeholderTextColor={theme.muted} autoFocus={isNew} multiline
            selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Título"
            style={{ flex: 1, fontSize: 24, lineHeight: 31, fontWeight: '600', color: theme.ink, paddingVertical: 8, textDecorationLine: t.done ? 'line-through' : 'none' }} />
        </View>
        <TextInput value={t.notes} onChangeText={(v) => set({ notes: v })} placeholder="Notas" placeholderTextColor={theme.muted} multiline selectionColor={theme.accent} cursorColor={theme.accent} accessibilityLabel="Notas"
          style={{ fontSize: 16, lineHeight: 24, color: theme.ink, minHeight: 48, textAlignVertical: 'top', paddingVertical: 4 }} />
        <Group>
          <PropRow glyph="calendar" label="Data" value={t.due ? fmtDay(t.due) : 'Sem data'} accent={late} onPress={() => setPick('date')} onClear={t.due ? () => set({ due: null, remind: 'none' }) : undefined} />
          <PropRow glyph="clock" label="Hora" value={t.time ?? 'Sem hora'} onPress={() => setPick('time')} onClear={t.time ? () => set({ time: null }) : undefined} />
          <PropRow glyph="repeat" label="Repetir" value={REPEAT_LABEL[t.repeat]} onPress={() => setPick('repeat')} />
          <PropRow glyph="bell" label="Lembrete" value={REMIND_LABEL[t.remind]} onPress={() => setPick('remind')} />
          <PropRow glyph="flag" label="Prioridade" value={PRIORITY_LABEL[t.priority]} accent={t.priority === 3} onPress={() => setPick('priority')} />
          <PropRow glyph="folder" label="Lista" value={listName(lists, t.listId) ?? 'Sem lista'} onPress={() => setPick('list')} last />
        </Group>
        {t.remind !== 'none' && <T size={12} muted>{`O lembrete fica como evento com alarme no calendário do telefone.${t.time ? '' : ' Sem hora, toca às 09:00.'}`}</T>}
        <Field label="Etiquetas" value={tagsText} onChangeText={setTagsText} placeholder="casa, compras" autoCapitalize="none" helper="Separadas por vírgulas." />
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={13} weight="700" muted style={{ flex: 1 }}>{t.subtasks.length ? `Passos  ${done} de ${t.subtasks.length}` : 'Passos'}</T>
          </View>
          {t.subtasks.length > 0 && <Meter value={done / t.subtasks.length} />}
          {t.subtasks.length > 0 && (
            <Group>
              {t.subtasks.map((s, i) => (
                <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: i === t.subtasks.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                  <Check on={s.done} label={s.done ? `Reabrir ${s.title}` : `Concluir ${s.title}`} onPress={() => set({ subtasks: t.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })} />
                  <TextInput value={s.title} onChangeText={(v) => set({ subtasks: t.subtasks.map((x) => (x.id === s.id ? { ...x, title: v } : x)) })} accessibilityLabel="Passo" selectionColor={theme.accent}
                    style={{ flex: 1, fontSize: 15, color: s.done ? theme.muted : theme.ink, textDecorationLine: s.done ? 'line-through' : 'none', paddingVertical: 8 }} />
                  <GlyphButton name="close" size={14} color={theme.muted} label={`Remover ${s.title}`} onPress={() => set({ subtasks: t.subtasks.filter((x) => x.id !== s.id) })} />
                </View>
              ))}
            </Group>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Field value={subText} onChangeText={setSubText} placeholder="Adicionar passo" onSubmitEditing={addSub} blurOnSubmit={false} returnKeyType="done" accessibilityLabel="Adicionar passo" style={{ flex: 1 }} />
            <GlyphButton name="plus" label="Adicionar passo" disabled={!subText.trim()} onPress={addSub} />
          </View>
        </View>
        {!isNew && <T size={12} muted>{`Criada ${fmtDay(isoOf(new Date(t.createdAt)))}.`}</T>}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.bg }}>
        <Button kind="accent" label={busy ? 'A guardar' : 'Guardar'} disabled={busy || !t.title.trim()} onPress={commit} />
      </View>
      <DateSheet visible={pick === 'date'} value={t.due} onPick={(v) => set({ due: v, remind: v ? t.remind : 'none' })} onClose={() => setPick(null)} allowNone title="Data" />
      <TimeSheet visible={pick === 'time'} value={t.time} onPick={(v) => set({ time: v, due: v && !t.due ? today : t.due })} onClose={() => setPick(null)} title="Hora" />
      <OptionSheet<Repeat> visible={pick === 'repeat'} title="Repetir" value={t.repeat} options={(Object.keys(REPEAT_LABEL) as Repeat[]).map((k) => [k, REPEAT_LABEL[k]])} onPick={(v) => set({ repeat: v, due: v !== 'none' && !t.due ? today : t.due })} onClose={() => setPick(null)} />
      <OptionSheet<Remind> visible={pick === 'remind'} title="Lembrete" value={t.remind} options={(Object.keys(REMIND_LABEL) as Remind[]).map((k) => [k, REMIND_LABEL[k]])} onPick={(v) => set({ remind: v, due: v !== 'none' && !t.due ? today : t.due })} onClose={() => setPick(null)} />
      <OptionSheet<Priority> visible={pick === 'priority'} title="Prioridade" value={t.priority} options={([3, 2, 1, 0] as Priority[]).map((k) => [k, PRIORITY_LABEL[k]])} onPick={(v) => set({ priority: v })} onClose={() => setPick(null)} />
      <OptionSheet<string> visible={pick === 'list'} title="Lista" value={t.listId ?? ''} options={[['', 'Sem lista'], ...lists.map((l) => [l.id, l.name] as [string, string])]} onPick={(v) => set({ listId: v || null })} onClose={() => setPick(null)} />
    </Screen>
  );
}

const parseTags = (s: string) => [...new Set(s.split(/[,;]/).map((x) => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];

function ListsScreen() {
  const { theme } = useTheme();
  const { lists, tasks } = useTasks();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const add = () => {
    const n = name.trim();
    if (!n) return;
    if (lists.some((l) => l.name.toLowerCase() === n.toLowerCase())) { alerta('Essa lista já existe', 'Escolha outro nome.'); return; }
    saveLists([...lists, { id: uid(), name: n }]);
    setName('');
  };
  const remove = (l: TaskList) => alerta(`Apagar a lista ${l.name}?`, 'As tarefas desta lista ficam sem lista. Não são apagadas.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar lista', style: 'destructive', onPress: () => saveLists(lists.filter((x) => x.id !== l.id)) },
  ]);
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= lists.length) return;
    const next = [...lists];
    [next[i], next[j]] = [next[j], next[i]];
    saveLists(next);
  };
  return (
    <Screen title="Listas" scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Field value={name} onChangeText={setName} placeholder="Nova lista, por exemplo Casa" onSubmitEditing={add} returnKeyType="done" accessibilityLabel="Nome da nova lista" style={{ flex: 1 }} />
          <Button label="Criar" disabled={!name.trim()} onPress={add} />
        </View>
        {!lists.length && <EmptyState title="Sem listas" hint="As listas ajudam a separar projectos, casa e trabalho." />}
        {lists.length > 0 && (
          <Group>
            {lists.map((l, i) => editing === l.id ? (
              <View key={l.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: i === lists.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                <Field value={editName} onChangeText={setEditName} autoFocus accessibilityLabel="Novo nome da lista" />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="ghost" label="Cancelar" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                  <Button label="Guardar" disabled={!editName.trim()} onPress={() => { saveLists(lists.map((x) => (x.id === l.id ? { ...x, name: editName.trim() } : x))); setEditing(null); }} style={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <Line key={l.id} last={i === lists.length - 1} title={l.name} subtitle={`${tasks.filter((t) => t.listId === l.id && !t.done).length} por fazer. Toque para mudar o nome.`}
                onPress={() => { setEditing(l.id); setEditName(l.name); }} onLongPress={() => remove(l)}
                right={<View style={{ flexDirection: 'row' }}>
                  <GlyphButton name="up" size={16} label={`Subir ${l.name}`} disabled={i === 0} onPress={() => move(i, -1)} />
                  <GlyphButton name="down" size={16} label={`Descer ${l.name}`} disabled={i === lists.length - 1} onPress={() => move(i, 1)} />
                </View>} />
            ))}
          </Group>
        )}
        {lists.length > 0 && <T size={12} muted>Mantenha uma lista premida para a apagar.</T>}
      </ScrollView>
    </Screen>
  );
}

function TasksCard() {
  const { go } = useNav();
  const { tasks } = useTasks();
  const today = todayISO();
  const open = tasks.filter((t) => !t.done && t.due && t.due <= today).sort(byDue);
  const prog = dayProgress(tasks, today);
  return (
    <Card onPress={() => go('tasks')}>
      <T size={12} muted weight="600">Tarefas</T>
      <Dot size={26} style={{ marginTop: 4 }}>{open.length ? `${open.length} para hoje` : prog.doneToday ? 'Tudo feito' : 'Dia livre'}</Dot>
      {prog.total > 0 && <View style={{ marginTop: 8 }}><Meter value={prog.ratio} /></View>}
      {open.slice(0, 3).map((t) => <T key={t.id} size={14} numberOfLines={1} style={{ marginTop: 8 }}>{t.title}</T>)}
    </Card>
  );
}

registerModule({
  id: 'tasks',
  en: { title: "Tasks", tagline: "Today, the next few days and lists" },
  title: 'Tarefas',
  glyph: 'V',
  tagline: 'Hoje, próximos dias e listas',
  order: 15,
  screens: { index: TasksHome, editar: EditTask, listas: ListsScreen, lista: ListScreen },
  HomeCard: TasksCard,
  search: async (q) => {
    const { tasks } = await getTasks();
    return searchTasks(tasks, q).slice(0, 8)
      .map((t) => ({ id: t.id, moduleId: 'tasks', title: t.title, subtitle: t.done ? 'Tarefa concluída' : t.due ? `Tarefa, ${fmtDay(t.due)}` : 'Tarefa', screen: 'editar', params: { id: t.id } }));
  },
  sources: [],
});
