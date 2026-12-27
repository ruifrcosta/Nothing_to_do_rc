import React, { useMemo, useState } from 'react';
import { Alert, Share, View, useWindowDimensions } from 'react-native';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, IconButton, Row, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { CheckDot, DotLine, Heatmap, ProgressRows, Stepper } from './charts';
import { createReminder, removeReminder } from './reminders';
import {
  KEYS, MONTH_ABBR, WEEKDAY_ABBR, WEEKDAY_NAME, addDays, dayKey, doneValue, dueToday, fmtClock, fmtDay, fraction, freqLabel, habitsCsv,
  isScheduled, monthStats, parseDay, strength, strengthSeries, streaks, todayKey, uid, useStored, valueOn, weekStart, weekStats,
  type Checks, type Freq, type Habit,
} from './store';

export function useHabits() {
  const [habits, setHabits, ready] = useStored<Habit[]>(KEYS.habits, []);
  const [checks, setChecks] = useStored<Checks>(KEYS.checks, {});
  // Linhas incompletas (cópias antigas ou vindas da nuvem) ficam com valores por omissão em vez de fechar a app.
  const list = Array.isArray(habits) ? habits.filter((h) => h && typeof h.id === 'string').map((h) => ({
    ...h, name: typeof h.name === 'string' ? h.name : 'Hábito', kind: h.kind === 'measure' ? 'measure' as const : 'bool' as const,
    target: Number(h.target) || 1, unit: typeof h.unit === 'string' ? h.unit : '',
    freq: h.freq && (h.freq.type === 'daily' || (h.freq.type === 'weekly' && Number(h.freq.times) > 0) || (h.freq.type === 'days' && Array.isArray(h.freq.days))) ? h.freq : { type: 'daily' as const },
    created: typeof h.created === 'string' ? h.created : todayKey(), archived: !!h.archived,
  })) : [];
  const setValue = (id: string, k: string, v: number) => setChecks((prev) => {
    const row = { ...(prev[id] ?? {}) };
    if (v > 0) row[k] = v; else delete row[k];
    return { ...prev, [id]: row };
  });
  return { habits: list, setHabits, checks, setChecks, setValue, ready };
}

const unitOf = (h: Habit, v: number) => (h.unit ? h.unit : v === 1 ? 'vez' : 'vezes');

/** Marca hoje (ou o dia dado): sim ou não alterna; mensurável soma uma unidade até à meta e depois volta a zero. */
export function checkIn(h: Habit, checks: Checks, setValue: (id: string, k: string, v: number) => void, k = todayKey()) {
  const v = valueOn(checks, h, k);
  if (h.kind === 'bool') { setValue(h.id, k, v >= 1 ? 0 : 1); if (v < 1) tap('success'); return; }
  const next = v >= h.target ? 0 : v + 1;
  setValue(h.id, k, next);
  if (next >= h.target) tap('success'); else tap('select');
}

/** Folha para escrever a quantidade de um hábito mensurável num dia. */
export function AmountSheet({ habit, day, value, onClose, onSave }: { habit: Habit | null; day: string; value: number; onClose: () => void; onSave: (v: number) => void }) {
  const [v, setV] = useState(value);
  React.useEffect(() => setV(value), [value, habit?.id, day]);
  return (
    <Sheet visible={!!habit} onClose={onClose}>
      {habit && (
        <View style={{ gap: 16, alignItems: 'center' }}>
          <Dot size={22} style={{ alignSelf: 'flex-start' }}>{habit.name}</Dot>
          <T muted size={14} style={{ alignSelf: 'flex-start' }}>{day === todayKey() ? 'Hoje' : fmtDay(day)}. Meta: {habit.target} {unitOf(habit, habit.target)}.</T>
          <Stepper value={v} onChange={setV} min={0} max={Math.max(100, habit.target * 5)} label="Quantidade" format={(n) => String(n)} />
          <T muted size={13}>{unitOf(habit, v)}</T>
          <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
            <Button kind="ghost" label="Cancelar" onPress={onClose} style={{ flex: 1 }} />
            <Button label="Guardar" onPress={() => { onSave(v); onClose(); }} style={{ flex: 1 }} />
          </View>
        </View>
      )}
    </Sheet>
  );
}

const TEMPLATES: { name: string; kind: Habit['kind']; target: number; unit: string }[] = [
  { name: 'Beber água', kind: 'measure', target: 8, unit: 'copos' },
  { name: 'Ler', kind: 'measure', target: 10, unit: 'páginas' },
  { name: 'Caminhar 30 minutos', kind: 'bool', target: 1, unit: '' },
  { name: 'Meditar', kind: 'bool', target: 1, unit: '' },
  { name: 'Dormir antes da meia-noite', kind: 'bool', target: 1, unit: '' },
];

export function newHabit(p: Partial<Habit> & { name: string }): Habit {
  return { id: uid(), kind: 'bool', target: 1, unit: '', freq: { type: 'daily' }, reminder: null, archived: false, created: todayKey(), ...p };
}

function subtitleOf(h: Habit, checks: Checks) {
  const st = streaks(h, checks);
  const v = valueOn(checks, h, todayKey());
  const parts = [freqLabel(h.freq)];
  if (h.kind === 'measure') parts.unshift(`${v} de ${h.target} ${unitOf(h, h.target)}`);
  if (st.current > 0) parts.push(`${st.current} ${st.current === 1 ? (st.unit === 'dias' ? 'dia' : 'semana') : st.unit} seguidos`);
  return parts.join('. ');
}

/** Lista de hábitos: marcar a partir da lista, ordenar, arquivados e exportação. */
export function HabitsScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const { habits, setHabits, checks, setValue, ready } = useHabits();
  const [sorting, setSorting] = useState(false);
  const [showArchived, setShowArchived] = useRouteState('arquivados', false);
  const [amount, setAmount] = useState<{ h: Habit; day: string } | null>(null);
  const active = habits.filter((h) => !h.archived);
  const archived = habits.filter((h) => h.archived);
  const today = active.filter((h) => dueToday(h, checks));
  const others = active.filter((h) => !dueToday(h, checks));
  const doneCount = today.filter((h) => doneValue(h, valueOn(checks, h, todayKey()))).length;

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(new Date(), i - 6);
    const due = active.filter((h) => isScheduled(h, d) && h.freq.type !== 'weekly' && parseDay(h.created) <= d);
    const done = due.filter((h) => doneValue(h, valueOn(checks, h, dayKey(d)))).length;
    return { d, f: due.length ? done / due.length : 0, today: i === 6 };
  });

  const move = (id: string, dir: -1 | 1) => {
    const list = [...habits];
    const i = list.findIndex((h) => h.id === id);
    // Troca com o vizinho activo mais próximo, mantendo os arquivados no lugar.
    let j = i + dir;
    while (j >= 0 && j < list.length && list[j].archived) j += dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setHabits(list);
  };

  const addTemplate = (t: (typeof TEMPLATES)[number]) => { setHabits([...habits, newHabit(t)]); tap('success'); };
  const exportCsv = async () => {
    if (!habits.length) return;
    try { await Share.share({ title: 'Hábitos do NOTHING', message: habitsCsv(habits, checks) }); } catch {}
  };

  const row = (h: Habit) => {
    const v = valueOn(checks, h, todayKey());
    const f = fraction(h, v);
    const right = sorting ? (
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <IconButton label={`Subir ${h.name}`} onPress={() => move(h.id, -1)} size={40}><View style={{ width: 9, height: 9, borderLeftWidth: 2, borderTopWidth: 2, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginTop: 4 }} /></IconButton>
        <IconButton label={`Descer ${h.name}`} onPress={() => move(h.id, 1)} size={40}><View style={{ width: 9, height: 9, borderRightWidth: 2, borderBottomWidth: 2, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginBottom: 4 }} /></IconButton>
      </View>
    ) : (
      <CheckDot f={f} text={h.kind === 'measure' && v > 0 && f < 1 ? String(v) : undefined}
        label={h.kind === 'bool' ? `${h.name}: ${f >= 1 ? 'feito hoje, tocar para desmarcar' : 'marcar como feito hoje'}` : `${h.name}: ${v} de ${h.target}, tocar para somar um`}
        onPress={() => checkIn(h, checks, setValue)} onLongPress={h.kind === 'measure' ? () => setAmount({ h, day: todayKey() }) : undefined} />
    );
    return <Row key={h.id} title={h.name} subtitle={subtitleOf(h, checks)} right={right} onPress={sorting ? undefined : () => go('wellbeing', 'habito', { id: h.id })} />;
  };

  return (
    <Screen title="Hábitos" right={<IconButton label="Novo hábito" onPress={() => go('wellbeing', 'editar')}><Plus /></IconButton>}>
      <Card style={{ paddingVertical: 24 }}>
        <T size={13} weight="600" style={{ color: theme.accent }}>Hoje</T>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 6 }}>
          <Dot size={44}>{`${doneCount}/${today.length}`}</Dot>
          <T muted size={14} style={{ marginBottom: 6 }}>{today.length === 0 ? 'nada previsto' : doneCount === today.length ? 'tudo feito' : 'feitos'}</T>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 }} accessible accessibilityLabel={`Últimos sete dias: ${week.map((w) => `${WEEKDAY_NAME[w.d.getDay()]} ${Math.round(w.f * 100)} por cento`).join(', ')}`}>
          {week.map((w, i) => (
            <View key={i} style={{ alignItems: 'center', gap: 6, width: 32 }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: w.f > 0 ? theme.accent : 'transparent', opacity: w.f > 0 ? 0.35 + w.f * 0.65 : 1, borderWidth: w.f > 0 ? 0 : w.today ? 2 : 1, borderColor: w.today ? theme.ink : theme.line }} />
              <T size={12} muted weight={w.today ? '700' : undefined}>{WEEKDAY_ABBR[w.d.getDay()].charAt(0)}</T>
            </View>
          ))}
        </View>
      </Card>

      {ready && active.length === 0 ? (
        <>
          <EmptyState title="Ainda sem hábitos" hint="Crie um hábito seu ou comece por uma sugestão." action={{ label: 'Criar hábito', onPress: () => go('wellbeing', 'editar') }} />
          <SectionTitle>Sugestões</SectionTitle>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {TEMPLATES.map((t) => <Row key={t.name} title={t.name} subtitle={t.kind === 'measure' ? `${t.target} ${t.unit} por dia` : 'Todos os dias'} onPress={() => addTemplate(t)} right={<T size={14} weight="600" style={{ color: theme.accent }}>Juntar</T>} />)}
          </Card>
        </>
      ) : (
        <>
          <SectionTitle action={active.length > 1 ? <Chip label={sorting ? 'Concluir' : 'Ordenar'} active={sorting} onPress={() => setSorting(!sorting)} /> : undefined}>Para hoje</SectionTitle>
          {today.length === 0 ? <T muted size={14}>Nenhum hábito previsto para hoje.</T> : <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{today.map(row)}</Card>}
          {others.length > 0 && (
            <>
              <SectionTitle>Outros dias</SectionTitle>
              <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{others.map(row)}</Card>
            </>
          )}
          {!sorting && <T size={12} muted>Toque no círculo para marcar. Nos hábitos com quantidade, mantenha premido para escrever o valor.</T>}
        </>
      )}

      {archived.length > 0 && (
        <>
          <SectionTitle action={<Chip label={showArchived ? 'Esconder' : 'Mostrar'} active={showArchived} onPress={() => setShowArchived(!showArchived)} />}>{`Arquivados (${archived.length})`}</SectionTitle>
          {showArchived && <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{archived.map((h) => <Row key={h.id} title={h.name} subtitle={freqLabel(h.freq)} onPress={() => go('wellbeing', 'habito', { id: h.id })} />)}</Card>}
        </>
      )}

      {habits.length > 0 && <Button kind="ghost" label="Exportar CSV" onPress={exportCsv} style={{ marginTop: 8 }} />}
      <AmountSheet habit={amount?.h ?? null} day={amount?.day ?? todayKey()} value={amount ? valueOn(checks, amount.h, amount.day) : 0}
        onClose={() => setAmount(null)} onSave={(v) => amount && setValue(amount.h.id, amount.day, v)} />
    </Screen>
  );
}

export function Plus() {
  const { theme } = useTheme();
  return (
    <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 16, height: 2, borderRadius: 1, backgroundColor: theme.ink }} />
      <View style={{ position: 'absolute', width: 2, height: 16, borderRadius: 1, backgroundColor: theme.ink }} />
    </View>
  );
}

/** Detalhe: força, sequências, mapa de dias, estatísticas por semana e por mês. */
export function HabitScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const { width } = useWindowDimensions();
  const { habits, setHabits, checks, setChecks, setValue, ready } = useHabits();
  const [period, setPeriod] = useRouteState<'semana' | 'mes'>('periodo', 'semana');
  const [amount, setAmount] = useState<string | null>(null);
  const h = habits.find((x) => x.id === params.id);

  const cell = 14;
  const weeksCount = Math.max(8, Math.min(26, Math.floor((Math.min(width, 680) - 40) / (cell + 4))));
  const grid = useMemo(() => {
    if (!h) return [];
    const today = new Date();
    const first = addDays(weekStart(today), -7 * (weeksCount - 1));
    return Array.from({ length: weeksCount }, (_, w) => Array.from({ length: 7 }, (_, i) => {
      const d = addDays(first, w * 7 + i);
      const k = dayKey(d);
      const v = valueOn(checks, h, k);
      return { key: k, f: fraction(h, v), scheduled: isScheduled(h, d), future: d > today, today: k === todayKey(),
        label: `${fmtDay(k)}: ${h.kind === 'bool' ? (v >= 1 ? 'feito' : 'por fazer') : `${v} de ${h.target}`}` };
    }));
  }, [h, checks, weeksCount]);

  if (!h) {
    return (
      <Screen title="Hábito">
        {ready && <EmptyState title="Hábito não encontrado" hint="Pode ter sido apagado." action={{ label: 'Voltar aos hábitos', onPress: back }} />}
      </Screen>
    );
  }

  const st = streaks(h, checks);
  const score = strength(h, checks);
  const series = strengthSeries(h, checks, 119).filter((_, i, a) => (a.length - 1 - i) % 7 === 0).map((x) => x.score);
  const v = valueOn(checks, h, todayKey());
  const f = fraction(h, v);
  const unit = st.current === 1 ? (st.unit === 'dias' ? 'dia' : 'semana') : st.unit;
  const firstMonth = grid[0]?.[0] ? parseDay(grid[0][0].key) : new Date();

  const toggleArchive = async () => {
    if (!h.archived && h.reminder) await removeReminder(h.reminder.events);
    setHabits(habits.map((x) => (x.id === h.id ? { ...x, archived: !x.archived, reminder: !x.archived ? null : x.reminder } : x)));
    tap('success');
  };
  const remove = () => Alert.alert('Apagar hábito', `Apagar ${h.name} e todo o histórico? Não é possível desfazer.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => {
      if (h.reminder) await removeReminder(h.reminder.events);
      setHabits(habits.filter((x) => x.id !== h.id));
      setChecks((prev) => { const n = { ...prev }; delete n[h.id]; return n; });
      back();
    } },
  ]);
  const pressDay = (k: string) => {
    if (h.kind === 'measure') setAmount(k);
    else setValue(h.id, k, valueOn(checks, h, k) >= 1 ? 0 : 1);
  };

  return (
    <Screen title={h.name}>
      <Card style={{ paddingVertical: 24 }}>
        <T size={13} weight="600" style={{ color: theme.accent }}>{h.archived ? 'Arquivado' : freqLabel(h.freq)}</T>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 6 }}>
          <Dot size={48}>{`${score}%`}</Dot>
          <T muted size={14} style={{ marginBottom: 8 }}>de força</T>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 16, gap: 12 }}>
          <View style={{ flex: 1 }}><Dot size={24}>{String(st.current)}</Dot><T muted size={13}>{`${unit} seguidos`}</T></View>
          <View style={{ flex: 1 }}><Dot size={24}>{String(st.best)}</Dot><T muted size={13}>melhor sequência</T></View>
          {h.kind === 'measure' && <View style={{ flex: 1 }}><Dot size={24}>{`${v}/${h.target}`}</Dot><T muted size={13}>{`${unitOf(h, h.target)} hoje`}</T></View>}
        </View>
        {!h.archived && (
          <Button kind={f >= 1 ? 'ghost' : 'accent'} label={h.kind === 'bool' ? (f >= 1 ? 'Feito hoje' : 'Marcar hoje') : f >= 1 ? 'Meta de hoje cumprida' : `Somar 1 ${h.unit || 'vez'}`}
            onPress={() => checkIn(h, checks, setValue)} style={{ marginTop: 18 }} />
        )}
        {!!h.note && <T muted size={14} style={{ marginTop: 12 }}>{h.note}</T>}
      </Card>

      <SectionTitle>Histórico</SectionTitle>
      <T size={13} muted>{`Desde ${firstMonth.getDate()} ${MONTH_ABBR[firstMonth.getMonth()]}. Toque num dia para corrigir.`}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ gap: 4, justifyContent: 'space-between' }}>
          {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => <T key={i} size={10} muted style={{ height: cell, lineHeight: cell }}>{i % 2 === 0 ? d : ''}</T>)}
        </View>
        <Heatmap weeks={grid} cell={cell} onPressDay={pressDay} />
      </View>

      <SectionTitle>Força</SectionTitle>
      <DotLine values={series} />
      <T size={12} muted>Últimas 17 semanas. A força sobe com cada dia feito e desce devagar quando falha.</T>

      <SectionTitle action={<View style={{ flexDirection: 'row', gap: 8 }}><Chip label="Semana" active={period === 'semana'} onPress={() => setPeriod('semana')} /><Chip label="Mês" active={period === 'mes'} onPress={() => setPeriod('mes')} /></View>}>Estatísticas</SectionTitle>
      <ProgressRows rows={period === 'semana' ? weekStats(h, checks) : monthStats(h, checks)} />

      <SectionTitle>Hábito</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title="Editar" subtitle={h.reminder ? `Lembrete às ${fmtClock(h.reminder.hour * 60 + h.reminder.minute)}` : 'Sem lembrete'} onPress={() => go('wellbeing', 'editar', { id: h.id })} />
        <Row title={h.archived ? 'Repor' : 'Arquivar'} subtitle={h.archived ? 'Volta à lista de hábitos' : 'Sai da lista e guarda o histórico'} onPress={toggleArchive} />
        <Row title="Exportar CSV" subtitle="Partilhar o histórico deste hábito" onPress={async () => { try { await Share.share({ title: h.name, message: habitsCsv([h], checks) }); } catch {} }} />
        <Row title="Apagar" subtitle="Remove o hábito e o histórico" onPress={remove} />
      </Card>

      <AmountSheet habit={amount ? h : null} day={amount ?? todayKey()} value={amount ? valueOn(checks, h, amount) : 0} onClose={() => setAmount(null)} onSave={(n) => amount && setValue(h.id, amount, n)} />
    </Screen>
  );
}

/** Criar ou editar: tipo, meta, frequência, lembrete e nota. */
export function HabitEditScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const { habits, ready } = useHabits();
  const editing = habits.find((x) => x.id === params.id) ?? null;
  if (params.id && !ready) return <Screen title="Editar hábito"><T muted>A carregar</T></Screen>;
  if (params.id && !editing) return <Screen title="Editar hábito"><EmptyState title="Hábito não encontrado" hint="Pode ter sido apagado." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  return <HabitForm key={editing?.id ?? 'novo'} editing={editing} />;
}

function HabitForm({ editing }: { editing: Habit | null }) {
  const { replace, back } = useNav();
  const { habits, setHabits } = useHabits();
  const [name, setName] = useState(editing?.name ?? '');
  const [kind, setKind] = useState<Habit['kind']>(editing?.kind ?? 'bool');
  const [target, setTarget] = useState(editing?.target ?? 8);
  const [unit, setUnit] = useState(editing?.unit ?? '');
  const [freqType, setFreqType] = useState<Freq['type']>(editing?.freq.type ?? 'daily');
  const [times, setTimes] = useState(editing?.freq.type === 'weekly' ? editing.freq.times : 3);
  const [days, setDays] = useState<number[]>(editing?.freq.type === 'days' ? editing.freq.days : [1, 3, 5]);
  const [remind, setRemind] = useState(!!editing?.reminder);
  const [time, setTime] = useState(editing?.reminder ? editing.reminder.hour * 60 + editing.reminder.minute : 9 * 60);
  const [note, setNote] = useState(editing?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleDay = (d: number) => setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  const saveHabit = async () => {
    const n = name.trim();
    if (!n) { setError('Escreva um nome para o hábito.'); return; }
    if (freqType === 'days' && days.length === 0) { setError('Escolha pelo menos um dia da semana.'); return; }
    setError(null);
    setBusy(true);
    const freq: Freq = freqType === 'daily' ? { type: 'daily' } : freqType === 'weekly' ? { type: 'weekly', times } : { type: 'days', days: [...days].sort() };
    const base = editing ?? newHabit({ name: n });
    let reminder = editing?.reminder ?? null;
    const hour = Math.floor(time / 60), minute = time % 60;
    const freqChanged = JSON.stringify(editing?.freq) !== JSON.stringify(freq);
    const changed = !reminder || reminder.hour !== hour || reminder.minute !== minute || freqChanged || (editing && editing.name !== n);
    if (!remind && reminder) { await removeReminder(reminder.events); reminder = null; }
    if (remind && changed) {
      if (reminder) await removeReminder(reminder.events);
      const r = await createReminder(`Hábito: ${n}`, hour, minute, freq.type === 'days' ? freq.days : undefined);
      if (r.error) { setBusy(false); setError(r.error); return; }
      reminder = { hour, minute, events: r.ids };
    }
    const next: Habit = { ...base, name: n, kind, target: kind === 'measure' ? Math.max(1, target) : 1, unit: kind === 'measure' ? unit.trim() : '', freq, reminder, note: note.trim() || undefined };
    setHabits(editing ? habits.map((x) => (x.id === next.id ? next : x)) : [...habits, next]);
    tap('success');
    setBusy(false);
    if (editing) back(); else replace('wellbeing', 'habito', { id: next.id });
  };

  return (
    <Screen title={editing ? 'Editar hábito' : 'Novo hábito'}>
      <Field label="Nome" value={name} onChangeText={setName} placeholder="Por exemplo: ler antes de dormir" maxLength={60} autoFocus={!editing} />

      <SectionTitle>Tipo</SectionTitle>
      <Chips>
        <Chip label="Sim ou não" active={kind === 'bool'} onPress={() => setKind('bool')} />
        <Chip label="Com quantidade" active={kind === 'measure'} onPress={() => setKind('measure')} />
      </Chips>
      {kind === 'measure' && (
        <View style={{ gap: 12 }}>
          <T muted size={14}>Meta por dia</T>
          <Stepper value={target} onChange={setTarget} min={1} max={1000} label="Meta por dia" />
          <Field label="Unidade" value={unit} onChangeText={setUnit} placeholder="copos, páginas, minutos" maxLength={20} />
        </View>
      )}

      <SectionTitle>Frequência</SectionTitle>
      <Chips>
        <Chip label="Todos os dias" active={freqType === 'daily'} onPress={() => setFreqType('daily')} />
        <Chip label="Vezes por semana" active={freqType === 'weekly'} onPress={() => setFreqType('weekly')} />
        <Chip label="Dias escolhidos" active={freqType === 'days'} onPress={() => setFreqType('days')} />
      </Chips>
      {freqType === 'weekly' && <Stepper value={times} onChange={setTimes} min={1} max={6} label="Vezes por semana" format={(n) => `${n}x`} />}
      {freqType === 'days' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => <Chip key={d} label={WEEKDAY_ABBR[d]} active={days.includes(d)} onPress={() => toggleDay(d)} />)}
        </View>
      )}

      <SectionTitle>Lembrete</SectionTitle>
      <Chips>
        <Chip label="Sem lembrete" active={!remind} onPress={() => setRemind(false)} />
        <Chip label="Com lembrete" active={remind} onPress={() => setRemind(true)} />
      </Chips>
      {remind && (
        <View style={{ gap: 8 }}>
          <Stepper value={time} onChange={setTime} step={15} min={0} max={1425} label="Hora do lembrete" format={fmtClock} />
          <T muted size={13}>O lembrete fica no calendário do telefone, com alerta à hora escolhida{freqType === 'days' ? ' nos dias escolhidos' : ' todos os dias'}.</T>
        </View>
      )}

      <Field label="Nota" value={note} onChangeText={setNote} placeholder="Porque quer este hábito (opcional)" multiline maxLength={200} containerStyle={{ marginTop: 8 }} />
      {!!error && <T size={14} style={{ marginTop: 4 }}>{error}</T>}
      <Button label={busy ? 'A guardar' : 'Guardar'} onPress={saveHabit} disabled={busy} style={{ marginTop: 8 }} />
    </Screen>
  );
}
