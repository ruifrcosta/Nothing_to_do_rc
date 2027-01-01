import React, { useMemo, useState } from 'react';
import { Share, View, useWindowDimensions } from 'react-native';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, IconButton, Row, Screen, SectionTitle, Segmented, Sheet, SwitchRow, T, tap, alerta } from '@nothing/ui/componentes';
import { CheckDot, DotLine, Heatmap, ProgressRows, Stepper } from './charts';
import { createReminder, removeReminder } from './reminders';
import {
  KEYS, MONTH_ABBR, WEEKDAY_ABBR, WEEKDAY_NAME, addDays, dayKey, doneValue, dueToday, fmtClock, fmtDay, fraction, freqLabel, habitsCsv,
  isScheduled, monthStats, parseDay, strength, strengthSeries, streaks, todayKey, uid, useStored, valueOn, weekStart, weekStats,
  type Checks, type Freq, type Habit,
} from './store';
import { tSaude } from '../i18n';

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
          <T muted size={14} style={{ alignSelf: 'flex-start' }}>{tSaude('wellbeing_habits.meta', { v: day === todayKey() ? tSaude('wellbeing_habits.hoje') : fmtDay(day), target: habit.target, v2: unitOf(habit, habit.target) })}</T>
          <Stepper value={v} onChange={setV} min={0} max={Math.max(100, habit.target * 5)} label={tSaude('wellbeing_habits.quantidade')} format={(n) => String(n)} />
          <T muted size={13}>{unitOf(habit, v)}</T>
          <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
            <Button kind="ghost" label={tSaude('wellbeing_habits.cancelar')} onPress={onClose} style={{ flex: 1 }} />
            <Button label={tSaude('wellbeing_habits.guardar')} onPress={() => { onSave(v); onClose(); }} style={{ flex: 1 }} />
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
    try { await Share.share({ get title() { return tSaude('wellbeing_habits.habitos_fdaie'); }, message: habitsCsv(habits, checks) }); } catch {}
  };

  const row = (h: Habit) => {
    const v = valueOn(checks, h, todayKey());
    const f = fraction(h, v);
    const right = sorting ? (
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <IconButton label={tSaude('wellbeing_habits.subir', { hName: h.name })} onPress={() => move(h.id, -1)} size={40}><View style={{ width: 9, height: 9, borderLeftWidth: 2, borderTopWidth: 2, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginTop: 4 }} /></IconButton>
        <IconButton label={tSaude('wellbeing_habits.descer', { hName: h.name })} onPress={() => move(h.id, 1)} size={40}><View style={{ width: 9, height: 9, borderRightWidth: 2, borderBottomWidth: 2, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginBottom: 4 }} /></IconButton>
      </View>
    ) : (
      <CheckDot f={f} text={h.kind === 'measure' && v > 0 && f < 1 ? String(v) : undefined}
        label={h.kind === 'bool' ? `${h.name}: ${f >= 1 ? 'feito hoje, tocar para desmarcar' : 'marcar como feito hoje'}` : tSaude('wellbeing_habits.tocar_somar', { hName: h.name, v, target: h.target })}
        onPress={() => checkIn(h, checks, setValue)} onLongPress={h.kind === 'measure' ? () => setAmount({ h, day: todayKey() }) : undefined} />
    );
    return <Row key={h.id} title={h.name} subtitle={subtitleOf(h, checks)} right={right} onPress={sorting ? undefined : () => go('wellbeing', 'habito', { id: h.id })} />;
  };

  return (
    <Screen title={tSaude('wellbeing_habits.habitos')} right={<IconButton label={tSaude('wellbeing_habits.novo_habito')} onPress={() => go('wellbeing', 'editar')}><Plus /></IconButton>}>
      <Card style={{ paddingVertical: 24 }}>
        <T size={13} weight="600" style={{ color: theme.accent }}>{tSaude('wellbeing_habits.hoje')}</T>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 8 }}>
          <Dot size={44}>{`${doneCount}/${today.length}`}</Dot>
          <T muted size={14} style={{ marginBottom: 8 }}>{today.length === 0 ? tSaude('wellbeing_habits.nada_previsto') : doneCount === today.length ? tSaude('wellbeing_habits.tudo_feito') : 'feitos'}</T>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 }} accessible accessibilityLabel={tSaude('wellbeing_habits.ultimos_sete_dias', { v: week.map((w) => tSaude('wellbeing_habits.cento', { v: WEEKDAY_NAME[w.d.getDay()], Math: Math.round(w.f * 100) })).join(', ') })}>
          {week.map((w, i) => (
            <View key={i} style={{ alignItems: 'center', gap: 8, width: 32 }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: w.f > 0 ? theme.accent : 'transparent', opacity: w.f > 0 ? 0.35 + w.f * 0.65 : 1, borderWidth: w.f > 0 ? 0 : w.today ? 2 : 1, borderColor: w.today ? theme.ink : theme.line }} />
              <T size={12} muted weight={w.today ? '700' : undefined}>{WEEKDAY_ABBR[w.d.getDay()].charAt(0)}</T>
            </View>
          ))}
        </View>
      </Card>

      {ready && active.length === 0 ? (
        <>
          <EmptyState title={tSaude('wellbeing_habits.ainda_sem_habitos')} hint={tSaude('wellbeing_habits.crie_habito_seu_ou')} action={{ get label() { return tSaude('wellbeing_habits.criar_habito'); }, onPress: () => go('wellbeing', 'editar') }} />
          <SectionTitle>{tSaude('wellbeing_habits.sugestoes')}</SectionTitle>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {TEMPLATES.map((t) => <Row key={t.name} title={t.name} subtitle={t.kind === 'measure' ? tSaude('wellbeing_habits.dia', { target: t.target, unit: t.unit }) : tSaude('wellbeing_habits.todos_dias')} onPress={() => addTemplate(t)} right={<T size={14} weight="600">{tSaude('wellbeing_habits.juntar')}</T>} />)}
          </Card>
        </>
      ) : (
        <>
          <SectionTitle action={active.length > 1 ? <Chip label={sorting ? tSaude('wellbeing_habits.concluir') : tSaude('wellbeing_habits.ordenar')} active={sorting} onPress={() => setSorting(!sorting)} /> : undefined}>{tSaude('wellbeing_habits.hoje_2')}</SectionTitle>
          {today.length === 0 ? <T muted size={14}>{tSaude('wellbeing_habits.nenhum_habito_previsto_hoje')}</T> : <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{today.map(row)}</Card>}
          {others.length > 0 && (
            <>
              <SectionTitle>{tSaude('wellbeing_habits.outros_dias')}</SectionTitle>
              <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{others.map(row)}</Card>
            </>
          )}
          {!sorting && <T size={12} muted>{tSaude('wellbeing_habits.toque_circulo_marcar_nos')}</T>}
        </>
      )}

      {archived.length > 0 && (
        <>
          <SectionTitle action={<Chip label={showArchived ? tSaude('wellbeing_habits.esconder') : tSaude('wellbeing_habits.mostrar')} active={showArchived} onPress={() => setShowArchived(!showArchived)} />}>{tSaude('wellbeing_habits.arquivados', { archivedLength: archived.length })}</SectionTitle>
          {showArchived && <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>{archived.map((h) => <Row key={h.id} title={h.name} subtitle={freqLabel(h.freq)} onPress={() => go('wellbeing', 'habito', { id: h.id })} />)}</Card>}
        </>
      )}

      {habits.length > 0 && <Button kind="ghost" label={tSaude('wellbeing_habits.exportar_csv')} onPress={exportCsv} style={{ marginTop: 8 }} />}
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
      <Screen title={tSaude('wellbeing_habits.habito')}>
        {ready && <EmptyState title={tSaude('wellbeing_habits.habito_nao_encontrado')} hint={tSaude('wellbeing_habits.pode_ter_sido_apagado')} action={{ get label() { return tSaude('wellbeing_habits.voltar_aos_habitos'); }, onPress: back }} />}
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
  const remove = () => alerta(tSaude('wellbeing_habits.apagar_habito'), tSaude('wellbeing_habits.apagar_todo_historico_nao', { hName: h.name }), [
    { text: tSaude('wellbeing_habits.cancelar'), style: 'cancel' },
    { text: tSaude('wellbeing_habits.apagar'), style: 'destructive', onPress: async () => {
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
        <T size={13} weight="600" style={{ color: theme.accent }}>{h.archived ? tSaude('wellbeing_habits.arquivado') : freqLabel(h.freq)}</T>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 8 }}>
          <Dot size={48}>{`${score}%`}</Dot>
          <T muted size={14} style={{ marginBottom: 8 }}>{tSaude('wellbeing_habits.forca')}</T>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 16, gap: 12 }}>
          <View style={{ flex: 1 }}><Dot size={24}>{String(st.current)}</Dot><T muted size={13}>{`${unit} seguidos`}</T></View>
          <View style={{ flex: 1 }}><Dot size={24}>{String(st.best)}</Dot><T muted size={13}>{tSaude('wellbeing_habits.melhor_sequencia')}</T></View>
          {h.kind === 'measure' && <View style={{ flex: 1 }}><Dot size={24}>{`${v}/${h.target}`}</Dot><T muted size={13}>{`${unitOf(h, h.target)} hoje`}</T></View>}
        </View>
        {!h.archived && (
          <Button kind={f >= 1 ? 'ghost' : 'accent'} label={h.kind === 'bool' ? (f >= 1 ? tSaude('wellbeing_habits.feito_hoje') : tSaude('wellbeing_habits.marcar_hoje')) : f >= 1 ? tSaude('wellbeing_habits.meta_hoje_cumprida') : tSaude('wellbeing_habits.somar_1', { v: h.unit || 'vez' })}
            onPress={() => checkIn(h, checks, setValue)} style={{ marginTop: 20 }} />
        )}
        {!!h.note && <T muted size={14} style={{ marginTop: 12 }}>{h.note}</T>}
      </Card>

      <SectionTitle>{tSaude('wellbeing_habits.historico')}</SectionTitle>
      <T size={13} muted>{tSaude('wellbeing_habits.desde_toque_num_dia', { firstMonth: firstMonth.getDate(), v: MONTH_ABBR[firstMonth.getMonth()] })}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ gap: 4, justifyContent: 'space-between' }}>
          {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => <T key={i} size={10} muted style={{ height: cell, lineHeight: cell }}>{i % 2 === 0 ? d : ''}</T>)}
        </View>
        <Heatmap weeks={grid} cell={cell} onPressDay={pressDay} />
      </View>

      <SectionTitle>{tSaude('wellbeing_habits.forca_2')}</SectionTitle>
      <DotLine values={series} />
      <T size={12} muted>{tSaude('wellbeing_habits.ultimas_17_semanas_forca')}</T>

      <SectionTitle>{tSaude('wellbeing_habits.estatisticas')}</SectionTitle>
      <Segmented label={tSaude('wellbeing_habits.periodo_estatisticas')} options={[['semana', tSaude('wellbeing_habits.semana')], ['mes', tSaude('wellbeing_habits.mes')]]} value={period} onChange={(k) => setPeriod(k as typeof period)} />
      <ProgressRows rows={period === 'semana' ? weekStats(h, checks) : monthStats(h, checks)} />

      <SectionTitle>{tSaude('wellbeing_habits.habito')}</SectionTitle>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <Row title={tSaude('wellbeing_habits.editar')} subtitle={h.reminder ? tSaude('wellbeing_habits.lembrete', { v: fmtClock(h.reminder.hour * 60 + h.reminder.minute) }) : tSaude('wellbeing_habits.sem_lembrete')} onPress={() => go('wellbeing', 'editar', { id: h.id })} />
        <Row title={h.archived ? tSaude('wellbeing_habits.repor') : tSaude('wellbeing_habits.arquivar')} subtitle={h.archived ? tSaude('wellbeing_habits.volta_lista_habitos') : tSaude('wellbeing_habits.sai_lista_guarda_historico')} onPress={toggleArchive} />
        <Row title={tSaude('wellbeing_habits.exportar_csv')} subtitle={tSaude('wellbeing_habits.partilhar_historico_deste_habito')} onPress={async () => { try { await Share.share({ title: h.name, message: habitsCsv([h], checks) }); } catch {} }} />
        <Row title={tSaude('wellbeing_habits.apagar')} destructive subtitle={tSaude('wellbeing_habits.remove_habito_historico')} onPress={remove} />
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
  if (params.id && !ready) return <Screen title={tSaude('wellbeing_habits.editar_habito')}><T muted>{tSaude('wellbeing_habits.carregar')}</T></Screen>;
  if (params.id && !editing) return <Screen title={tSaude('wellbeing_habits.editar_habito')}><EmptyState title={tSaude('wellbeing_habits.habito_nao_encontrado')} hint={tSaude('wellbeing_habits.pode_ter_sido_apagado')} action={{ get label() { return tSaude('wellbeing_habits.voltar'); }, onPress: back }} /></Screen>;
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
    if (!n) { setError(tSaude('wellbeing_habits.escreva_nome_habito')); return; }
    if (freqType === 'days' && days.length === 0) { setError(tSaude('wellbeing_habits.escolha_pelo_menos_dia')); return; }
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
    <Screen title={editing ? tSaude('wellbeing_habits.editar_habito') : tSaude('wellbeing_habits.novo_habito')}>
      <Field label={tSaude('wellbeing_habits.nome')} value={name} onChangeText={setName} placeholder={tSaude('wellbeing_habits.exemplo_ler_antes_dormir')} maxLength={60} autoFocus={!editing} />

      <SectionTitle>{tSaude('wellbeing_habits.tipo')}</SectionTitle>
      <Segmented label={tSaude('wellbeing_habits.tipo_habito')} options={[['bool', tSaude('wellbeing_habits.sim_ou_nao')], ['measure', tSaude('wellbeing_habits.quantidade_2')]]} value={kind} onChange={(k) => setKind(k as typeof kind)} />
      {kind === 'measure' && (
        <View style={{ gap: 12 }}>
          <T muted size={14}>{tSaude('wellbeing_habits.meta_dia')}</T>
          <Stepper value={target} onChange={setTarget} min={1} max={1000} label={tSaude('wellbeing_habits.meta_dia')} />
          <Field label={tSaude('wellbeing_habits.unidade')} value={unit} onChangeText={setUnit} placeholder={tSaude('wellbeing_habits.copos_paginas_minutos')} maxLength={20} />
        </View>
      )}

      <SectionTitle>{tSaude('wellbeing_habits.frequencia')}</SectionTitle>
      <Segmented label={tSaude('wellbeing_habits.frequencia')} options={[['daily', tSaude('wellbeing_habits.todos_dias')], ['weekly', tSaude('wellbeing_habits.semana')], ['days', tSaude('wellbeing_habits.dias_certos')]]} value={freqType} onChange={(k) => setFreqType(k as typeof freqType)} />
      {freqType === 'weekly' && <Stepper value={times} onChange={setTimes} min={1} max={6} label={tSaude('wellbeing_habits.vezes_semana')} format={(n) => `${n}x`} />}
      {freqType === 'days' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => <Chip key={d} label={WEEKDAY_ABBR[d]} active={days.includes(d)} onPress={() => toggleDay(d)} />)}
        </View>
      )}

      <SwitchRow title={tSaude('wellbeing_habits.lembrete_2')} subtitle={tSaude('wellbeing_habits.alerta_calendario_telefone_hora')} value={remind} onValueChange={setRemind} />
      {remind && (
        <View style={{ gap: 8 }}>
          <Stepper value={time} onChange={setTime} step={15} min={0} max={1425} label={tSaude('wellbeing_habits.hora_lembrete')} format={fmtClock} />
          <T muted size={13}>{tSaude('wellbeing_habits.lembrete_fica_calendario_telefone', { v: freqType === 'days' ? tSaude('wellbeing_habits.nos_dias_escolhidos') : tSaude('wellbeing_habits.todos_dias_2') })}</T>
        </View>
      )}

      <Field label={tSaude('wellbeing_habits.nota')} value={note} onChangeText={setNote} placeholder={tSaude('wellbeing_habits.porque_quer_este_habito')} multiline maxLength={200} containerStyle={{ marginTop: 8 }} />
      {!!error && <T size={14} style={{ marginTop: 4 }}>{error}</T>}
      <Button label={busy ? tSaude('wellbeing_habits.guardar_2') : tSaude('wellbeing_habits.guardar')} onPress={saveHabit} disabled={busy} style={{ marginTop: 8 }} />
    </Screen>
  );
}
