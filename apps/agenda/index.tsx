import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, IconButton, Loading, Row, Screen, SectionTitle, Segmented, Sheet, T, alerta } from '@nothing/ui/componentes';
import { load, save } from '@nothing/core/storage';
import { feriadoEm, feriadosEntre, isoLocal, type Feriado } from '@nothing/services/agenda/feriados';
import { agenda, alternarCalendario, filtrarCalendarios, tituloDia } from './logic';
import './tools';

/*
 * Calendário do NOTHING: lê e escreve no calendário do próprio aparelho (expo-calendar).
 * Só pede autorização quando a pessoa abre esta app ou toca em Autorizar; os widgets, o ecrã
 * bloqueado e o assistente apenas consultam, para nunca abrir o pedido fora de hora.
 * Sem nenhum calendário com escrita (telefone sem conta), cria um calendário local "NOTHING".
 */

type Ev = {
  id: string; title: string; start: Date; end: Date; allDay: boolean; location?: string; color?: string;
  notes?: string; calendarId?: string; editable?: boolean; recurring?: boolean;
};
type Cal = { id: string; title: string; color?: string };
type State = {
  status: 'loading' | 'denied' | 'ready' | 'unsupported' | 'error';
  events: Ev[]; writable: string | null; calendars?: Cal[]; canAsk?: boolean; error?: string;
};
/** Dias a partir de hoje (forma antiga, usada pelo assistente e pelos widgets) ou um intervalo de datas. */
type Range = number | { from: Date; to: Date };

/** A semana começa à segunda, como em Angola e Portugal. */
const DIAS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const DAY = 86400000;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const two = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const dia = (d: Date) => d.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short' });
const longo = (d: Date) => d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Fuso do aparelho; se o motor de JavaScript não o souber, usa o de Luanda. */
function zona() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Luanda'; } catch { return 'Africa/Luanda'; }
}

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

function toDate(v: string | Date | undefined | null): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Lê os eventos do aparelho. Por omissão só consulta a autorização; com ask: true pede-a
 * (usado apenas pelo ecrã do Calendário). Nunca lança: devolve o estado com o erro.
 */
export async function readEvents(range: Range = 45, opts: { ask?: boolean } = {}): Promise<State> {
  if (Platform.OS === 'web') return { status: 'unsupported', events: [], writable: null };
  try {
    const perm = opts.ask ? await Calendar.requestCalendarPermissionsAsync() : await Calendar.getCalendarPermissionsAsync();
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
      .map((e): Ev | null => {
        const allDay = !!e.allDay;
        const start = toDate(e.startDate as any);
        const end = toDate(e.endDate as any) ?? start;
        if (!start || !end) return null;
        return {
          id: String(e.id), title: e.title || 'Sem título',
          start: allDay ? localAllDay(start) : start, end: allDay ? localAllDay(end) : end, allDay,
          location: e.location || undefined, notes: e.notes || undefined, calendarId: e.calendarId,
          color: byId[e.calendarId]?.color, editable: !!byId[e.calendarId]?.allowsModifications, recurring: !!e.recurrenceRule,
        };
      })
      .filter((e): e is Ev => !!e)
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    const canWrite = cals.filter((c) => c.allowsModifications && c.isVisible !== false);
    const writable = (canWrite.find((c) => c.isPrimary) ?? canWrite.find((c) => c.source?.isLocalAccount === false) ?? canWrite[0])?.id ?? null;
    return { status: 'ready', events, writable, calendars: canWrite.map((c) => ({ id: c.id, title: c.title || 'Calendário', color: c.color })) };
  } catch (e: any) {
    return { status: 'error', events: [], writable: null, error: e?.message };
  }
}

/** Cria (ou reencontra) um calendário local do NOTHING, para telefones sem conta com calendário. */
async function ensureLocalCalendar(color: string): Promise<string> {
  if (Platform.OS === 'ios') {
    const def = await Calendar.getDefaultCalendarAsync();
    return def.id;
  }
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const mine = cals.find((c) => c.name === 'nothing' && c.allowsModifications);
  if (mine) return mine.id;
  return Calendar.createCalendarAsync({
    title: 'NOTHING', name: 'nothing', color,
    entityType: Calendar.EntityTypes.EVENT, source: { isLocalAccount: true, name: 'NOTHING', type: 'LOCAL' } as any,
    ownerAccount: 'NOTHING', accessLevel: Calendar.CalendarAccessLevel.OWNER, isVisible: true, isSynced: true, timeZone: zona(),
  });
}

/** Lê o mês mostrado e as próximas semanas; volta a ler ao regressar à app, sem voltar a pedir autorização. */
function useCalendar(month: Date) {
  const [s, setS] = useState<State>({ status: 'loading', events: [], writable: null });
  const [next, setNext] = useState<Ev[]>([]);
  const seq = useRef(0);
  const asked = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const reload = useCallback((ask = false) => {
    const my = ++seq.current;
    const from = monthStart(month);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    const shouldAsk = ask || !asked.current;
    asked.current = true;
    readEvents({ from, to }, { ask: shouldAsk })
      .then(async (r) => {
        if (!alive.current || my !== seq.current) return;
        setS(r);
        if (r.status === 'ready') {
          const up = await readEvents(45);
          if (alive.current && my === seq.current) setNext(up.events);
        }
      })
      .catch(() => { if (alive.current && my === seq.current) setS({ status: 'error', events: [], writable: null }); });
  }, [month]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') reload(false); });
    return () => sub.remove();
  }, [reload]);
  return { ...s, next, reload };
}

function Seta({ dir }: { dir: 'left' | 'right' }) {
  const { theme } = useTheme();
  return <View style={{ width: 10, height: 10, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: theme.ink, transform: [{ rotate: dir === 'left' ? '45deg' : '-135deg' }], marginLeft: dir === 'left' ? 4 : -4 }} />;
}

/** Mês em pontos: um ponto por dia, aceso nos dias com eventos. */
const Mes = React.memo(function Mes({ events, month, selected, onPick, onMove }: { events: Ev[]; month: Date; selected: Date; onPick: (d: Date) => void; onMove: (delta: number) => void }) {
  const { theme } = useTheme();
  const first = monthStart(month);
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = useMemo(() => Array.from({ length: daysIn }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1)), [daysIn, first.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = useMemo(() => new Set(days.filter((d) => events.some((e) => covers(e, d))).map(dayKey)), [days, events]);
  const fer = useMemo(() => new Map(feriadosEntre(isoLocal(days[0]), isoLocal(days[days.length - 1])).map((f) => [f.data, f])), [days]);
  const today = dayKey(new Date());
  const offset = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = [...Array(offset).fill(null), ...days];
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconButton label="Mês anterior" onPress={() => onMove(-1)} size={40}><Seta dir="left" /></IconButton>
        <Dot size={20} style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{cap(first.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }))}</Dot>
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
          const f = fer.get(isoLocal(d));
          return (
            <Pressable key={k} onPress={() => onPick(d)} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }) + (f ? `, feriado: ${f.nome}` : '') + (busy.has(k) ? ', com eventos' : '')}
              style={{ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? theme.invert : 'transparent', borderWidth: f && !sel ? 1 : 0, borderColor: theme.accent }}>
                <T size={14} weight={k === today ? '700' : undefined} style={{ color: sel ? theme.onInvert : k === today || f ? theme.accent : theme.ink }}>{d.getDate()}</T>
              </View>
              <View style={{ width: 4, height: 4, borderRadius: 2, marginTop: 1, backgroundColor: busy.has(k) ? theme.accent : 'transparent' }} />
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
});

const DURACOES = [{ label: '30 min', min: 30 }, { label: '1 h', min: 60 }, { label: '1 h 30', min: 90 }, { label: '2 h', min: 120 }, { label: '3 h', min: 180 }];
const HORAS = ['08:00', '09:00', '12:00', '14:00', '17:00', '19:00'];
const AVISOS: { label: string; min: number | null }[] = [
  { label: 'Sem aviso', min: null }, { label: '10 min antes', min: 10 }, { label: '30 min antes', min: 30 }, { label: '1 h antes', min: 60 }, { label: '1 dia antes', min: 1440 },
];

function parseHora(s: string): [number, number] | null {
  const m = /^(\d{1,2})(?:[:h.](\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const h = +m[1], mi = m[2] ? +m[2] : 0;
  return h > 23 || mi > 59 ? null : [h, mi];
}

/** Formulário de evento numa folha: criar ou editar. */
function Editor({ open, ev, day, calendars, writable, onClose, onSaved }: {
  open: boolean; ev: Ev | null; day: Date; calendars: Cal[]; writable: string | null; onClose: () => void; onSaved: (d: Date) => void;
}) {
  const { theme } = useTheme();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(day);
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [aviso, setAviso] = useState<number | null>(30);
  const [cal, setCal] = useState<string | null>(writable);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const recurringAndroid = !!ev?.recurring && Platform.OS === 'android';

  // Preenche ao abrir: com o evento a editar ou com o dia escolhido.
  useEffect(() => {
    if (!open) return;
    setErr(''); setBusy(false);
    if (ev) {
      setTitle(ev.title === 'Sem título' ? '' : ev.title);
      setDate(startOfDay(ev.start));
      setAllDay(ev.allDay);
      setStart(hhmm(ev.start));
      setEnd(hhmm(ev.end));
      setLocation(ev.location ?? '');
      setNotes(ev.notes ?? '');
      setCal(ev.calendarId ?? writable);
      setAviso(null);
      Calendar.getEventAsync(ev.id, ev.recurring && Platform.OS === 'ios' ? { instanceStartDate: ev.start } : undefined)
        .then((full) => { if (alive.current) { const a = full?.alarms?.[0]?.relativeOffset; setAviso(typeof a === 'number' ? Math.abs(a) : null); } })
        .catch(() => {});
    } else {
      setTitle(''); setDate(startOfDay(day)); setAllDay(false); setStart('09:00'); setEnd('10:00'); setLocation(''); setNotes(''); setAviso(30);
      setCal(writable);
    }
  }, [open, ev, day, writable]);

  const setDur = (min: number) => {
    const s = parseHora(start);
    if (!s) return;
    setEnd(hhmm(new Date(2000, 0, 1, s[0], s[1] + min)));
  };
  const pickStart = (h: string) => {
    const s = parseHora(start), e = parseHora(end), n = parseHora(h);
    if (!n) return;
    const dur = s && e ? Math.max(15, (e[0] * 60 + e[1]) - (s[0] * 60 + s[1])) : 60;
    setStart(h);
    setEnd(hhmm(new Date(2000, 0, 1, n[0], n[1] + dur)));
  };

  const guardar = async () => {
    setErr('');
    if (!title.trim()) { setErr('Escreva o título do evento.'); return; }
    let startDate: Date;
    let endDate: Date;
    const details: Partial<Calendar.Event> = {
      title: title.trim(), location: location.trim() || undefined, notes: notes.trim() || undefined, timeZone: zona(), allDay,
      alarms: aviso != null ? [{ relativeOffset: -aviso, method: Calendar.AlarmMethod.ALERT }] : [],
    };
    if (allDay) {
      // No Android, os eventos de dia inteiro guardam-se à meia-noite UTC.
      if (Platform.OS === 'android') {
        startDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
        endDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + 1));
        details.timeZone = 'UTC';
      } else {
        startDate = startOfDay(date);
        endDate = addDays(date, 1);
      }
    } else {
      const s = parseHora(start);
      const e = parseHora(end);
      if (!s) { setErr('Escreva a hora de início no formato 09:30.'); return; }
      if (!e) { setErr('Escreva a hora de fim no formato 10:30.'); return; }
      startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate(), s[0], s[1]);
      endDate = new Date(date.getFullYear(), date.getMonth(), date.getDate(), e[0], e[1]);
      // Fim antes do início: termina no dia seguinte (por exemplo, 22:00 a 01:00).
      if (endDate.getTime() <= startDate.getTime()) endDate = new Date(endDate.getTime() + DAY);
    }
    setBusy(true);
    try {
      if (ev) {
        // Nos eventos que se repetem, o Android altera a série inteira: aí só mudam título, local, notas e aviso.
        const patch = recurringAndroid ? { title: details.title, location: details.location, notes: details.notes, alarms: details.alarms } : { ...details, startDate, endDate };
        await Calendar.updateEventAsync(ev.id, patch, ev.recurring && Platform.OS === 'ios' ? { instanceStartDate: ev.start, futureEvents: false } : undefined);
      } else {
        const target = cal ?? writable ?? (await ensureLocalCalendar(theme.accent));
        await Calendar.createEventAsync(target, { ...details, startDate, endDate });
      }
      if (!alive.current) return;
      setBusy(false);
      onSaved(date);
    } catch {
      if (!alive.current) return;
      setBusy(false);
      setErr('O calendário do aparelho não aceitou o evento. Confirme que o calendário permite edição e tente de novo.');
    }
  };

  return (
    <Sheet visible={open} onClose={onClose} style={{ maxHeight: '92%' }}>
      <Dot size={22}>{ev ? 'Editar evento' : 'Novo evento'}</Dot>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
        <Field placeholder="Título" value={title} onChangeText={setTitle} accessibilityLabel="Título do evento" />
        {!recurringAndroid && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <IconButton label="Dia anterior" onPress={() => setDate((d) => addDays(d, -1))} size={40}><Seta dir="left" /></IconButton>
              <T weight="600" style={{ flex: 1, textAlign: 'center' }}>{cap(longo(date))}</T>
              <IconButton label="Dia seguinte" onPress={() => setDate((d) => addDays(d, 1))} size={40}><Seta dir="right" /></IconButton>
            </View>
            <Chips>
              <Chip label="Com hora" active={!allDay} onPress={() => setAllDay(false)} />
              <Chip label="Dia inteiro" active={allDay} onPress={() => setAllDay(true)} />
            </Chips>
            {!allDay && (
              <>
                <Chips>{HORAS.map((h) => <Chip key={h} label={h} active={start === h} onPress={() => pickStart(h)} />)}</Chips>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T size={13} muted weight="600">Início</T>
                    <Field value={start} onChangeText={setStart} placeholder="09:30" keyboardType="numbers-and-punctuation" accessibilityLabel="Hora de início" />
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T size={13} muted weight="600">Fim</T>
                    <Field value={end} onChangeText={setEnd} placeholder="10:30" keyboardType="numbers-and-punctuation" accessibilityLabel="Hora de fim" />
                  </View>
                </View>
                <Chips>{DURACOES.map((d) => <Chip key={d.label} label={d.label} onPress={() => setDur(d.min)} />)}</Chips>
              </>
            )}
          </>
        )}
        {recurringAndroid && <T size={13} muted>Este evento repete-se. Aqui pode mudar o título, o local, as notas e o aviso; o dia e a hora mudam-se na app de calendário.</T>}
        <Field placeholder="Local (opcional)" value={location} onChangeText={setLocation} accessibilityLabel="Local do evento" />
        <Field placeholder="Notas (opcional)" value={notes} onChangeText={setNotes} multiline accessibilityLabel="Notas do evento" style={{ minHeight: 80, paddingTop: 16, textAlignVertical: 'top' }} />
        <T size={13} muted weight="600">Aviso</T>
        <Chips>{AVISOS.map((a) => <Chip key={a.label} label={a.label} active={aviso === a.min} onPress={() => setAviso(a.min)} />)}</Chips>
        {!ev && calendars.length > 1 && (
          <>
            <T size={13} muted weight="600">Calendário</T>
            <Chips>{calendars.map((c) => <Chip key={c.id} label={c.title} active={cal === c.id} onPress={() => setCal(c.id)} />)}</Chips>
          </>
        )}
        {!ev && calendars.length === 0 && <T size={13} muted>Este telefone não tem um calendário com escrita. Ao guardar, o FDAIE cria um calendário local no aparelho.</T>}
        {!!err && <T size={13} style={{ color: theme.accent }} accessibilityLiveRegion="polite">{err}</T>}
      </ScrollView>
      <Button kind="accent" label={busy ? 'A guardar' : 'Guardar'} onPress={guardar} disabled={busy} />
      <Button kind="ghost" label="Cancelar" onPress={onClose} />
    </Sheet>
  );
}

/** Folha com o detalhe do evento: editar e apagar. */
function Detalhe({ ev, onClose, onEdit, onDeleted }: { ev: Ev | null; onClose: () => void; onEdit: (e: Ev) => void; onDeleted: () => void }) {
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  useEffect(() => { setBusy(false); }, [ev]);
  const apagar = () => {
    if (!ev) return;
    const aviso = ev.recurring ? ' Este evento repete-se: só esta ocorrência é apagada.' : '';
    alerta('Apagar evento', `Apagar "${ev.title}" do calendário do aparelho? Não é possível desfazer.${aviso}`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar', style: 'destructive', onPress: async () => {
          setBusy(true);
          try {
            await Calendar.deleteEventAsync(ev.id, ev.recurring ? { instanceStartDate: ev.start, futureEvents: false } : {});
            onDeleted();
          } catch {
            setBusy(false);
            alerta('Não foi possível apagar', 'O calendário do aparelho recusou a alteração. Tente de novo ou apague o evento na app de calendário.');
          }
        },
      },
    ]);
  };
  return (
    <Sheet visible={!!ev} onClose={onClose} style={{ gap: 12, maxHeight: '85%' }}>
      {ev && (<>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ev.color || theme.accent }} />
          <Dot size={22} style={{ flex: 1 }} numberOfLines={2}>{ev.title}</Dot>
        </View>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
          <View>
            <T size={13} muted weight="600">Quando</T>
            <T>{cap(ev.start.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</T>
            <T muted size={14}>{quando(ev)}{ev.recurring ? ', repete-se' : ''}</T>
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
        <View style={{ gap: 8, marginTop: 8 }}>
          {ev.editable && <Button kind="solid" label="Editar" onPress={() => onEdit(ev)} disabled={busy} />}
          {ev.editable && <Button kind="accent" label={busy ? 'A apagar' : ev.recurring ? 'Apagar esta ocorrência' : 'Apagar evento'} onPress={apagar} disabled={busy} />}
          <Button kind="ghost" label="Fechar" onPress={onClose} />
        </View>
      </>)}
    </Sheet>
  );
}

/** Linha de um feriado nacional, igual às dos eventos. */
function FeriadoRow({ f }: { f: Feriado }) {
  const { theme } = useTheme();
  return <Row title={f.nome} subtitle={f.movel ? 'Feriado nacional, data móvel' : 'Feriado nacional'} left={<View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: theme.accent }} />} />;
}

type Vista = 'mes' | 'lista';

function CalendarHome() {
  const { theme } = useTheme();
  const [sel, setSel] = useState(() => startOfDay(new Date()));
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const [vista, setVista] = useState<Vista>('mes');
  const [escondidos, setEscondidos] = useState<string[]>([]);
  const c = useCalendar(month);
  const [editing, setEditing] = useState<{ ev: Ev | null } | null>(null);
  const [open, setOpen] = useState<Ev | null>(null);
  useEffect(() => {
    load<Vista>('agenda:vista', 'mes').then((v) => setVista(v === 'lista' ? 'lista' : 'mes'));
    load<string[]>('agenda:escondidos', []).then((v) => setEscondidos(Array.isArray(v) ? v : []));
  }, []);
  const mudarVista = (v: Vista) => { setVista(v); save('agenda:vista', v); };
  const alternar = (id: string) => setEscondidos((cur) => { const n = alternarCalendario(cur, id); save('agenda:escondidos', n); return n; });
  const events = useMemo(() => filtrarCalendarios(c.events, escondidos), [c.events, escondidos]);
  const proximos = useMemo(() => filtrarCalendarios(c.next, escondidos), [c.next, escondidos]);
  const ofDay = useMemo(() => events.filter((e) => covers(e, sel)), [events, sel]);
  const feriadoDia = useMemo(() => feriadoEm(isoLocal(sel)), [sel]);
  const lista = useMemo(() => agenda(proximos, new Date(), 45), [proximos]);
  const move = useCallback((delta: number) => {
    setMonth((cur) => new Date(cur.getFullYear(), cur.getMonth() + delta, 1));
  }, []);
  // Ao mudar de mês, o dia escolhido passa a ser hoje (se for este mês) ou o dia 1.
  useEffect(() => {
    const now = new Date();
    setSel((s) => (s.getMonth() === month.getMonth() && s.getFullYear() === month.getFullYear() ? s
      : month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth() ? startOfDay(now) : month));
  }, [month]);
  const goToday = () => { const now = new Date(); setMonth(monthStart(now)); setSel(startOfDay(now)); };
  const pick = useCallback((d: Date) => setSel(startOfDay(d)), []);
  const isThisMonth = month.getTime() === monthStart(new Date()).getTime();
  const calendars = c.calendars ?? [];
  const saved = (d: Date) => {
    setEditing(null);
    setSel(startOfDay(d));
    if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) setMonth(monthStart(d));
    else c.reload();
  };

  if (c.status === 'loading' && c.events.length === 0) return <Screen title="Calendário"><Loading label="A ler o calendário" /></Screen>;
  if (c.status === 'error') return <Screen title="Calendário"><ErrorState message="Não consegui ler o calendário do aparelho. Confirme a autorização e tente de novo." onRetry={() => c.reload(false)} /></Screen>;
  if (c.status === 'denied') {
    return (
      <Screen title="Calendário">
        <Card>
          <T>O FDAIE precisa de autorização para ler e criar eventos no calendário do aparelho. Os eventos não saem do telefone.</T>
          {!c.canAsk && <T size={14} muted style={{ marginTop: 8 }}>A autorização foi recusada antes. Abra as definições da app, toque em Autorizações e active o Calendário.</T>}
        </Card>
        <Button kind="accent" label={c.canAsk ? 'Autorizar' : 'Abrir definições'} onPress={c.canAsk ? () => c.reload(true) : () => { Linking.openSettings().catch(() => {}); }} />
      </Screen>
    );
  }
  // Sem calendário do aparelho (pré-visualização web): o mês e os feriados continuam úteis; os eventos ficam para a app instalada.
  const semAparelho = c.status === 'unsupported';
  const dot = (e: Ev) => <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: e.color || theme.accent }} />;
  const evRow = (e: Ev, sub: string, key: string) => <Row key={key} title={e.title} subtitle={sub} onPress={() => setOpen(e)} left={dot(e)} />;
  return (
    <Screen title="Calendário" onRefresh={semAparelho ? undefined : () => c.reload(false)} right={semAparelho ? undefined : (
      <IconButton label="Novo evento" onPress={() => setEditing({ ev: null })}>
        <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ position: 'absolute', width: 14, height: 1.5, borderRadius: 1, backgroundColor: theme.ink }} />
          <View style={{ position: 'absolute', width: 1.5, height: 14, borderRadius: 1, backgroundColor: theme.ink }} />
        </View>
      </IconButton>
    )}>
      {semAparelho && <Card><T size={14} muted>Mostra o mês e os feriados de Angola. Os eventos do aparelho aparecem na app instalada no telefone.</T></Card>}
      <Segmented label="Vista do calendário" options={[['mes', 'Mês'], ['lista', 'Lista']]} value={vista} onChange={(v) => mudarVista(v as Vista)} />
      {calendars.length > 1 && (
        <Chips>
          {calendars.map((cal) => <Chip key={cal.id} label={cal.title} active={!escondidos.includes(cal.id)} onPress={() => alternar(cal.id)} />)}
        </Chips>
      )}
      {vista === 'lista' ? (
        lista.length === 0
          ? <EmptyState title="Nada nos próximos 45 dias" hint={semAparelho ? undefined : 'Toque no mais para criar um evento.'} />
          : lista.map((g) => (
              <View key={g.chave} style={{ gap: 4 }}>
                <SectionTitle>{tituloDia(g.dia, new Date())}</SectionTitle>
                <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
                  {g.feriado && <FeriadoRow f={g.feriado} />}
                  {g.eventos.map((e) => evRow(e, `${quando(e)}${e.location ? `, ${e.location}` : ''}`, `${g.chave}-${e.id}-${e.start.getTime()}`))}
                </View>
              </View>
            ))
      ) : (
        <>
          <Mes events={events} month={month} selected={sel} onPick={pick} onMove={move} />
          {!isThisMonth && <View style={{ flexDirection: 'row' }}><Chip label="Voltar a hoje" onPress={goToday} /></View>}
          <SectionTitle action={semAparelho ? undefined : <Pressable onPress={() => setEditing({ ev: null })} accessibilityRole="button" hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}><T size={13} weight="600">Novo neste dia</T></Pressable>}>
            {cap(longo(sel))}
          </SectionTitle>
          {ofDay.length === 0 && !feriadoDia
            ? <EmptyState title="Sem eventos neste dia" hint={semAparelho ? undefined : 'Toque em Novo neste dia para criar um evento.'} />
            : <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
                {feriadoDia && <FeriadoRow f={feriadoDia} />}
                {ofDay.map((e) => evRow(e, `${quando(e)}${e.location ? `, ${e.location}` : ''}`, `${e.id}-${e.start.getTime()}`))}
              </View>}
          {!semAparelho && (
            <>
              <SectionTitle>Próximos</SectionTitle>
              {proximos.filter((e) => e.end.getTime() >= Date.now()).length === 0
                ? <EmptyState title="Sem eventos nas próximas semanas" />
                : <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>{proximos.filter((e) => e.end.getTime() >= Date.now()).slice(0, 8).map((e) => (
                    evRow(e, `${cap(dia(e.start))}, ${e.allDay ? 'todo o dia' : hhmm(e.start)}`, `n${e.id}-${e.start.getTime()}`)
                  ))}</View>}
            </>
          )}
        </>
      )}
      <Detalhe ev={open} onClose={() => setOpen(null)} onEdit={(e) => { setOpen(null); setEditing({ ev: e }); }} onDeleted={() => { setOpen(null); c.reload(); }} />
      <Editor open={!!editing} ev={editing?.ev ?? null} day={sel} calendars={calendars} writable={c.writable} onClose={() => setEditing(null)} onSaved={saved} />
    </Screen>
  );
}

function CalendarCard() {
  const { go } = useNav();
  const [ev, setEv] = useState<Ev | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    readEvents(14)
      .then((s) => { if (on) setEv(s.events.find((e) => e.end.getTime() >= Date.now()) ?? null); })
      .catch(() => { if (on) setEv(null); });
    return () => { on = false; };
  }, []);
  return (
    <Card onPress={() => go('calendar')} accessibilityLabel="Abrir o calendário">
      <T size={12} muted weight="600">Próximo evento</T>
      {ev ? (
        <>
          <T size={16} weight="600" numberOfLines={1} style={{ marginTop: 4 }}>{ev.title}</T>
          <T size={14} muted>{`${cap(ev.start.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'short' }))}, ${ev.allDay ? 'todo o dia' : hhmm(ev.start)}`}</T>
        </>
      ) : <T size={14} muted style={{ marginTop: 4 }}>{ev === null ? 'Abra o calendário para ver os seus eventos.' : 'A ler'}</T>}
    </Card>
  );
}

registerModule({
  id: 'calendar',
  en: { title: "Calendar", tagline: "Your device's events and public holidays, in a dotted month" },
  title: 'Calendário',
  glyph: '31',
  tagline: 'Os eventos do aparelho e os feriados, num mês em pontos',
  order: 13,
  screens: { index: CalendarHome },
  HomeCard: CalendarCard,
  sources: [{ name: 'Calendário do aparelho', url: 'https://docs.expo.dev/versions/latest/sdk/calendar/', licence: 'Dados locais, não saem do telefone' }],
});
