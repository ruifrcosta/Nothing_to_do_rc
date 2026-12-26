import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { registerModule } from '../../core/registry';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, IconButton, Loading, Row, Screen, SectionTitle, T } from '../../ui/kit';

type Ev = {
  id: string; title: string; start: Date; end: Date; allDay: boolean; location?: string; color?: string;
  notes?: string; calendarId?: string; editable?: boolean; recurring?: boolean;
};
type State = { status: 'loading' | 'denied' | 'ready' | 'unsupported' | 'error'; events: Ev[]; writable: string | null; canAsk?: boolean };
/** Dias a partir de hoje (forma antiga, usada pelo assistente e pelos widgets) ou um intervalo de datas. */
type Range = number | { from: Date; to: Date };

/** A semana começa à segunda, como em Angola e Portugal. */
const DIAS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const DAY = 86400000;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const hhmm = (d: Date) => d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
const dia = (d: Date) => d.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short' });
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/** No Android os eventos de dia inteiro vêm à meia-noite UTC: passa-os para a meia-noite local do mesmo dia. */
function localAllDay(d: Date) {
  return Platform.OS === 'android' ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : d;
}

/** O evento ocupa alguma parte deste dia? Serve para eventos de vários dias. */
function covers(e: Ev, day: Date) {
  const a = startOfDay(day).getTime();
  const b = a + DAY;
  const s = e.start.getTime();
  const en = Math.max(e.end.getTime(), s + 1);
  return s < b && en > a;
}

function quando(e: Ev) {
  const last = new Date(e.end.getTime() - 1);
  const oneDay = dayKey(e.start) === dayKey(e.allDay ? last : e.end) || e.end.getTime() <= e.start.getTime();
  if (e.allDay) return oneDay ? 'Todo o dia' : `Todo o dia, de ${dia(e.start)} a ${dia(last)}`;
  return oneDay ? `${hhmm(e.start)} a ${hhmm(e.end)}` : `${dia(e.start)}, ${hhmm(e.start)} a ${dia(e.end)}, ${hhmm(e.end)}`;
}

export async function readEvents(range: Range = 45): Promise<State> {
  if (Platform.OS === 'web') return { status: 'unsupported', events: [], writable: null };
  const perm = await Calendar.requestCalendarPermissionsAsync();
  if (perm.status !== 'granted') return { status: 'denied', events: [], writable: null, canAsk: perm.canAskAgain !== false };
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const visible = cals.filter((c) => c.isVisible !== false);
  let from: Date;
  let to: Date;
  if (typeof range === 'number') {
    from = startOfDay(new Date());
    to = new Date(from.getTime() + range * DAY);
  } else {
    ({ from, to } = range);
  }
  const raw = visible.length ? await Calendar.getEventsAsync(visible.map((c) => c.id), from, to) : [];
  const byId = Object.fromEntries(cals.map((c) => [c.id, c]));
  const events = raw
    .map((e): Ev => {
      const allDay = !!e.allDay;
      const start = new Date(e.startDate);
      const end = new Date(e.endDate);
      return {
        id: e.id, title: e.title || 'Sem título',
        start: allDay ? localAllDay(start) : start, end: allDay ? localAllDay(end) : end, allDay,
        location: e.location || undefined, notes: e.notes || undefined, calendarId: e.calendarId,
        color: byId[e.calendarId]?.color, editable: !!byId[e.calendarId]?.allowsModifications, recurring: !!e.recurrenceRule,
      };
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const writable = (cals.find((c) => c.allowsModifications && c.isPrimary) ?? cals.find((c) => c.allowsModifications))?.id ?? null;
  return { status: 'ready', events, writable };
}

/** Lê o mês mostrado e as próximas semanas; volta a ler ao regressar à app. */
function useCalendar(month: Date) {
  const [s, setS] = useState<State>({ status: 'loading', events: [], writable: null });
  const [next, setNext] = useState<Ev[]>([]);
  const seq = useRef(0);
  const reload = useCallback(() => {
    const my = ++seq.current;
    const from = monthStart(month);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    readEvents({ from, to })
      .then(async (r) => {
        if (my !== seq.current) return;
        setS(r);
        if (r.status === 'ready') {
          const up = await readEvents(45);
          if (my === seq.current) setNext(up.events);
        }
      })
      .catch(() => { if (my === seq.current) setS({ status: 'error', events: [], writable: null }); });
  }, [month]);
  useEffect(reload, [reload]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') reload(); });
    return () => sub.remove();
  }, [reload]);
  return { ...s, next, reload };
}

function Seta({ dir }: { dir: 'left' | 'right' }) {
  const { theme } = useTheme();
  return <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: theme.ink, transform: [{ rotate: dir === 'left' ? '45deg' : '-135deg' }], marginLeft: dir === 'left' ? 4 : -4 }} />;
}

/** Mês em pontos: um ponto por dia, aceso nos dias com eventos. */
function Mes({ events, month, selected, onPick, onMove }: { events: Ev[]; month: Date; selected: Date; onPick: (d: Date) => void; onMove: (delta: number) => void }) {
  const { theme } = useTheme();
  const first = monthStart(month);
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: daysIn }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1));
  const busy = new Set(days.filter((d) => events.some((e) => covers(e, d))).map(dayKey));
  const today = dayKey(new Date());
  const offset = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = [...Array(offset).fill(null), ...days];
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconButton label="Mês anterior" onPress={() => onMove(-1)} size={40}><Seta dir="left" /></IconButton>
        <Dot size={20} style={{ flex: 1, textAlign: 'center', textTransform: 'uppercase' }} accessibilityRole="header">{first.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })}</Dot>
        <IconButton label="Mês seguinte" onPress={() => onMove(1)} size={40}><Seta dir="right" /></IconButton>
      </View>
      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        {DIAS.map((d, i) => <T key={i} size={12} muted style={{ width: `${100 / 7}%`, textAlign: 'center' }}>{d}</T>)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((d, i) => {
          if (!d) return <View key={`v${i}`} style={{ width: `${100 / 7}%`, height: 44 }} />;
          const k = dayKey(d);
          const sel = k === dayKey(selected);
          return (
            <Pressable key={k} onPress={() => onPick(d)} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }) + (busy.has(k) ? ', com eventos' : '')}
              style={{ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? theme.invert : 'transparent' }}>
                <T size={14} weight={k === today ? '700' : undefined} style={{ color: sel ? theme.onInvert : k === today ? theme.accent : theme.ink }}>{d.getDate()}</T>
              </View>
              <View style={{ width: 4, height: 4, borderRadius: 2, marginTop: 1, backgroundColor: busy.has(k) ? theme.accent : 'transparent' }} />
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const DURACOES: { label: string; min: number | 'all' }[] = [
  { label: '30 min', min: 30 }, { label: '1 h', min: 60 }, { label: '2 h', min: 120 }, { label: 'Dia inteiro', min: 'all' },
];
const HORAS = ['08:00', '09:00', '12:00', '14:00', '17:00', '19:00'];

function Novo({ writable, day, onDone }: { writable: string; day: Date; onDone: (d: Date) => void }) {
  const { theme } = useTheme();
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('09:00');
  const [dur, setDur] = useState<number | 'all'>(60);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    if (!title.trim()) { setErr('Escreva o título do evento.'); return; }
    let start: Date;
    let end: Date;
    const details: Partial<Calendar.Event> = { title: title.trim(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
    if (dur === 'all') {
      // No Android, os eventos de dia inteiro guardam-se à meia-noite UTC.
      if (Platform.OS === 'android') {
        start = new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()));
        end = new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate() + 1));
        details.timeZone = 'UTC';
      } else {
        start = startOfDay(day);
        end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
      }
      details.allDay = true;
    } else {
      const m = /^(\d{1,2})[:h.](\d{2})$/.exec(time.trim());
      if (!m || +m[1] > 23 || +m[2] > 59) { setErr('Escreva a hora no formato 09:30, entre 00:00 e 23:59.'); return; }
      start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), +m[1], +m[2]);
      end = new Date(start.getTime() + dur * 60000);
    }
    setBusy(true);
    try {
      await Calendar.createEventAsync(writable, { ...details, startDate: start, endDate: end });
      onDone(day);
    } catch {
      setErr('O calendário não aceitou o evento. Confirme que o calendário do aparelho permite edição e tente de novo.');
      setBusy(false);
    }
  };
  return (
    <Card>
      <Dot size={20}>Novo evento</Dot>
      <T size={14} muted style={{ marginTop: 4 }}>{`${day.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}. Para mudar o dia, toque noutro dia do mês.`}</T>
      <View style={{ gap: 10, marginTop: 10 }}>
        <Field placeholder="Título" value={title} onChangeText={setTitle} accessibilityLabel="Título do evento" />
        <T size={13} muted weight="600">Duração</T>
        <Chips>{DURACOES.map((d) => <Chip key={d.label} label={d.label} active={dur === d.min} onPress={() => setDur(d.min)} />)}</Chips>
        {dur !== 'all' && (
          <>
            <T size={13} muted weight="600">Hora de início</T>
            <Chips>{HORAS.map((h) => <Chip key={h} label={h} active={time === h} onPress={() => setTime(h)} />)}</Chips>
            <Field placeholder="Outra hora, por exemplo 09:30" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" accessibilityLabel="Hora de início" />
          </>
        )}
        {!!err && <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{err}</T>}
        <Button kind="accent" label={busy ? 'A guardar' : 'Guardar no calendário'} onPress={save} disabled={busy} />
      </View>
    </Card>
  );
}

/** Folha com o detalhe do evento e a opção de o apagar. */
function Detalhe({ ev, onClose, onDeleted }: { ev: Ev | null; onClose: () => void; onDeleted: () => void }) {
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  useEffect(() => { setBusy(false); }, [ev]);
  const apagar = () => {
    if (!ev) return;
    const aviso = ev.recurring && Platform.OS === 'android' ? ' Este evento repete-se: são apagadas todas as repetições.' : '';
    Alert.alert('Apagar evento', `Apagar "${ev.title}" do calendário do aparelho? Não é possível desfazer.${aviso}`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar', style: 'destructive', onPress: async () => {
          setBusy(true);
          try {
            await Calendar.deleteEventAsync(ev.id, ev.recurring && Platform.OS === 'ios' ? { instanceStartDate: ev.start, futureEvents: false } : {});
            onDeleted();
          } catch {
            setBusy(false);
            Alert.alert('Não foi possível apagar', 'O calendário do aparelho recusou a alteração. Tente de novo ou apague-o na app de calendário.');
          }
        },
      },
    ]);
  };
  return (
    <Modal visible={!!ev} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} accessibilityLabel="Fechar" />
      {ev && (
        <View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 36, gap: 12, maxWidth: 560, alignSelf: 'center', width: '100%', maxHeight: '85%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ev.color || theme.accent }} />
            <Dot size={22} style={{ flex: 1 }} numberOfLines={2}>{ev.title}</Dot>
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
            <View>
              <T size={13} muted weight="600">Quando</T>
              <T>{ev.start.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</T>
              <T muted size={14}>{quando(ev)}</T>
            </View>
            {!!ev.location && (
              <View>
                <T size={13} muted weight="600">Local</T>
                <T selectable>{ev.location}</T>
              </View>
            )}
            {!!ev.notes && (
              <View>
                <T size={13} muted weight="600">Notas</T>
                <T selectable size={14}>{ev.notes}</T>
              </View>
            )}
            {!ev.editable && <T size={13} muted>Este calendário só permite leitura.</T>}
          </ScrollView>
          <View style={{ gap: 8, marginTop: 6 }}>
            {ev.editable && <Button kind="accent" label={busy ? 'A apagar' : 'Apagar evento'} onPress={apagar} disabled={busy} />}
            <Button kind="ghost" label="Fechar" onPress={onClose} />
          </View>
        </View>
      )}
    </Modal>
  );
}

function CalendarHome() {
  const [sel, setSel] = useState(() => startOfDay(new Date()));
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const c = useCalendar(month);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Ev | null>(null);
  const ofDay = useMemo(() => c.events.filter((e) => covers(e, sel)), [c.events, sel]);
  const next = useMemo(() => c.next.filter((e) => e.end.getTime() >= Date.now()).slice(0, 8), [c.next]);
  const move = (delta: number) => {
    const m = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(m);
    const now = new Date();
    setSel(m.getFullYear() === now.getFullYear() && m.getMonth() === now.getMonth() ? startOfDay(now) : m);
  };
  const goToday = () => { const now = new Date(); setMonth(monthStart(now)); setSel(startOfDay(now)); };
  const pick = (d: Date) => setSel(startOfDay(d));
  const isThisMonth = month.getTime() === monthStart(new Date()).getTime();

  if (c.status === 'loading' && c.events.length === 0) return <Screen title="Calendário"><Loading label="A ler o calendário" /></Screen>;
  if (c.status === 'unsupported') return <Screen title="Calendário"><T muted>O calendário do aparelho só está disponível na app instalada.</T></Screen>;
  if (c.status === 'error') return <Screen title="Calendário"><ErrorState message="Não consegui ler o calendário do aparelho. Tente de novo." onRetry={c.reload} /></Screen>;
  if (c.status === 'denied') {
    return (
      <Screen title="Calendário">
        <Card>
          <T>O NOTHING precisa de autorização para ler e criar eventos no calendário do aparelho. Os eventos não saem do telefone.</T>
          {!c.canAsk && <T size={14} muted style={{ marginTop: 8 }}>A autorização foi recusada antes. Abra as definições da app, toque em Autorizações e active o Calendário.</T>}
        </Card>
        <Button kind="accent" label={c.canAsk ? 'Autorizar' : 'Abrir definições'} onPress={c.canAsk ? c.reload : () => { Linking.openSettings().catch(() => {}); }} />
      </Screen>
    );
  }
  return (
    <Screen title="Calendário" onRefresh={c.reload} right={c.writable ? (
      <IconButton label={adding ? 'Fechar novo evento' : 'Novo evento'} onPress={() => setAdding((v) => !v)} active={adding}>
        <Dot size={22}>{adding ? '-' : '+'}</Dot>
      </IconButton>
    ) : undefined}>
      {adding && c.writable && <Novo writable={c.writable} day={sel} onDone={() => { setAdding(false); c.reload(); }} />}
      <Mes events={c.events} month={month} selected={sel} onPick={pick} onMove={move} />
      {!isThisMonth && <View style={{ flexDirection: 'row' }}><Chip label="Voltar a hoje" onPress={goToday} /></View>}
      <SectionTitle>{sel.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</SectionTitle>
      {ofDay.length === 0
        ? <EmptyState title="Sem eventos neste dia" hint={c.writable ? 'Toque em + para criar um evento neste dia.' : undefined} />
        : ofDay.map((e) => <Row key={`${e.id}-${e.start.getTime()}`} title={e.title} subtitle={`${quando(e)}${e.location ? `, ${e.location}` : ''}`} onPress={() => setOpen(e)} />)}
      <SectionTitle>Próximos</SectionTitle>
      {next.length === 0
        ? <EmptyState title="Sem eventos nas próximas semanas" />
        : next.map((e) => <Row key={`n${e.id}-${e.start.getTime()}`} title={e.title} subtitle={`${dia(e.start)}, ${e.allDay ? 'todo o dia' : hhmm(e.start)}`} onPress={() => setOpen(e)} />)}
      <Detalhe ev={open} onClose={() => setOpen(null)} onDeleted={() => { setOpen(null); c.reload(); }} />
    </Screen>
  );
}

function CalendarCard() {
  const { go } = useNav();
  const [ev, setEv] = useState<Ev | null | undefined>(undefined);
  useEffect(() => {
    if (Platform.OS === 'web') { setEv(null); return; }
    Calendar.getCalendarPermissionsAsync()
      .then((p) => (p.status === 'granted' ? readEvents(14) : null))
      .then((s) => setEv(s?.events.find((e) => e.end.getTime() >= Date.now()) ?? null))
      .catch(() => setEv(null));
  }, []);
  return (
    <Card onPress={() => go('calendar')} accessibilityLabel="Abrir o calendário">
      <T size={12} muted style={{ letterSpacing: 1 }}>PRÓXIMO EVENTO</T>
      {ev ? (
        <>
          <T size={16} weight="600" numberOfLines={1} style={{ marginTop: 4 }}>{ev.title}</T>
          <T size={14} muted>{`${ev.start.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'short' })}, ${ev.allDay ? 'todo o dia' : hhmm(ev.start)}`}</T>
        </>
      ) : <T size={14} muted style={{ marginTop: 4 }}>{ev === null ? 'Abra o calendário para ver os seus eventos.' : 'A ler'}</T>}
    </Card>
  );
}

registerModule({
  id: 'calendar',
  title: 'Calendário',
  glyph: '31',
  tagline: 'Os eventos do aparelho, num mês em pontos',
  order: 13,
  screens: { index: CalendarHome },
  HomeCard: CalendarCard,
  sources: [{ name: 'Calendário do aparelho', url: 'https://docs.expo.dev/versions/latest/sdk/calendar/', licence: 'Dados locais, não saem do telefone' }],
});
