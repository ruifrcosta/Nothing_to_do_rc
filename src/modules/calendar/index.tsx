import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { registerModule } from '../../core/registry';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Button, Card, Chip, Chips, Dot, Field, Loading, Row, Screen, SectionTitle, T } from '../../ui/kit';

type Ev = { id: string; title: string; start: Date; end: Date; allDay: boolean; location?: string; color?: string };
type State = { status: 'loading' | 'denied' | 'ready' | 'unsupported'; events: Ev[]; writable: string | null };

const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const hhmm = (d: Date) => d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

export async function readEvents(days = 45): Promise<State> {
  if (Platform.OS === 'web') return { status: 'unsupported', events: [], writable: null };
  const perm = await Calendar.requestCalendarPermissionsAsync();
  if (perm.status !== 'granted') return { status: 'denied', events: [], writable: null };
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const visible = cals.filter((c) => c.isVisible !== false);
  const from = new Date(); from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + days * 86400000);
  const raw = visible.length ? await Calendar.getEventsAsync(visible.map((c) => c.id), from, to) : [];
  const color = Object.fromEntries(cals.map((c) => [c.id, c.color]));
  const events = raw
    .map((e) => ({ id: e.id, title: e.title || 'Sem título', start: new Date(e.startDate), end: new Date(e.endDate), allDay: !!e.allDay, location: e.location || undefined, color: color[e.calendarId] }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const writable = (cals.find((c) => c.allowsModifications && c.isPrimary) ?? cals.find((c) => c.allowsModifications))?.id ?? null;
  return { status: 'ready', events, writable };
}

function useCalendar() {
  const [s, setS] = useState<State>({ status: 'loading', events: [], writable: null });
  const reload = useCallback(() => { readEvents().then(setS).catch(() => setS({ status: 'unsupported', events: [], writable: null })); }, []);
  useEffect(reload, [reload]);
  return { ...s, reload };
}

/** Mês em pontos: um ponto por dia, aceso nos dias com eventos. */
function Mes({ events, selected, onPick }: { events: Ev[]; selected: Date; onPick: (d: Date) => void }) {
  const { theme } = useTheme();
  const first = new Date(selected.getFullYear(), selected.getMonth(), 1);
  const daysIn = new Date(selected.getFullYear(), selected.getMonth() + 1, 0).getDate();
  const busy = new Set(events.map((e) => dayKey(e.start)));
  const today = dayKey(new Date());
  const cells: (Date | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysIn }, (_, i) => new Date(selected.getFullYear(), selected.getMonth(), i + 1))];
  return (
    <Card>
      <Dot size={22} style={{ textTransform: 'uppercase' }}>{selected.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })}</Dot>
      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        {DIAS.map((d, i) => <T key={i} size={12} muted style={{ width: `${100 / 7}%`, textAlign: 'center' }}>{d}</T>)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={{ width: `${100 / 7}%`, height: 44 }} />;
          const k = dayKey(d);
          const sel = k === dayKey(selected);
          return (
            <Pressable key={i} onPress={() => onPick(d)} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }) + (busy.has(k) ? ', com eventos' : '')}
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

function Novo({ writable, onDone }: { writable: string; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState('09:00');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    if (!title.trim() || !m) { setErr('Escreva um título e uma hora no formato 09:30.'); return; }
    setBusy(true);
    const start = new Date(); start.setDate(start.getDate() + day); start.setHours(+m[1], +m[2], 0, 0);
    try {
      await Calendar.createEventAsync(writable, { title: title.trim(), startDate: start, endDate: new Date(start.getTime() + 3600000), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      onDone();
    } catch {
      setErr('O calendário não aceitou o evento.');
      setBusy(false);
    }
  };
  return (
    <Card>
      <Dot size={20}>Novo evento</Dot>
      <View style={{ gap: 10, marginTop: 10 }}>
        <Field placeholder="Título" value={title} onChangeText={setTitle} accessibilityLabel="Título do evento" />
        <Chips>
          {['Hoje', 'Amanhã', 'Daqui a 2 dias', 'Daqui a 1 semana'].map((l, i) => {
            const v = [0, 1, 2, 7][i];
            return <Chip key={l} label={l} active={day === v} onPress={() => setDay(v)} />;
          })}
        </Chips>
        <Field placeholder="Hora, por exemplo 09:30" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" accessibilityLabel="Hora" />
        {!!err && <T size={13} style={{ color: '#E5322D' }}>{err}</T>}
        <Button kind="accent" label={busy ? 'A guardar' : 'Guardar no calendário'} onPress={save} disabled={busy} />
      </View>
    </Card>
  );
}

function CalendarHome() {
  const c = useCalendar();
  const [sel, setSel] = useState(new Date());
  const [adding, setAdding] = useState(false);
  const ofDay = useMemo(() => c.events.filter((e) => dayKey(e.start) === dayKey(sel)), [c.events, sel]);
  const next = useMemo(() => c.events.filter((e) => e.end.getTime() >= Date.now()).slice(0, 8), [c.events]);
  if (c.status === 'loading') return <Screen title="Calendário"><Loading label="A ler o calendário" /></Screen>;
  if (c.status === 'unsupported') return <Screen title="Calendário"><T muted>O calendário do aparelho só está disponível na app instalada.</T></Screen>;
  if (c.status === 'denied') {
    return (
      <Screen title="Calendário">
        <Card><T>O NOTHING precisa de autorização para ler e criar eventos no calendário do aparelho. Os eventos não saem do telefone.</T></Card>
        <Button kind="accent" label="Autorizar" onPress={c.reload} />
      </Screen>
    );
  }
  return (
    <Screen title="Calendário" right={c.writable ? <Pressable onPress={() => setAdding((v) => !v)} accessibilityRole="button" accessibilityLabel="Novo evento" hitSlop={10}><Dot size={26}>{adding ? '-' : '+'}</Dot></Pressable> : undefined}>
      {adding && c.writable && <Novo writable={c.writable} onDone={() => { setAdding(false); c.reload(); }} />}
      <Mes events={c.events} selected={sel} onPick={setSel} />
      <SectionTitle>{sel.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</SectionTitle>
      {ofDay.length === 0 && <T muted>Sem eventos neste dia.</T>}
      {ofDay.map((e) => <Row key={e.id} title={e.title} subtitle={`${e.allDay ? 'Todo o dia' : `${hhmm(e.start)} a ${hhmm(e.end)}`}${e.location ? `, ${e.location}` : ''}`} />)}
      <SectionTitle>Próximos</SectionTitle>
      {next.length === 0 && <T muted>Sem eventos nas próximas semanas.</T>}
      {next.map((e) => <Row key={`n${e.id}`} title={e.title} subtitle={`${e.start.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short' })}, ${e.allDay ? 'todo o dia' : hhmm(e.start)}`} />)}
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
