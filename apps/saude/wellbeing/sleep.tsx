import React, { useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Row, Screen, SectionTitle, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { Bars, LevelDots, LevelPicker, Stepper } from './charts';
import { createReminder, removeReminder } from './reminders';
import { useHealth } from '../health/connect';
import { sourceName } from '../health/sources';
import { KEYS, QUALITY, WEEKDAY_ABBR, addDays, dayKey, fmtClock, fmtDay, fmtDuration, nightMinutes, parseDay, todayKey, uid, useSettings, useStored, type Night } from './store';

export function useNights() {
  const [nights, setNights] = useStored<Night[]>(KEYS.sleep, []);
  const list = (Array.isArray(nights) ? nights : []).filter((n) => n && typeof n.id === 'string').sort((a, b) => (a.day < b.day ? 1 : -1));
  return { nights: list, setNights };
}

/** Média de duração e qualidade dos últimos 7 dias com registo. */
export function weekAverage(nights: Night[]) {
  const from = dayKey(addDays(new Date(), -6));
  const recent = nights.filter((n) => n.day >= from);
  if (!recent.length) return null;
  return {
    minutes: recent.reduce((a, n) => a + nightMinutes(n.bed, n.wake), 0) / recent.length,
    quality: recent.reduce((a, n) => a + n.quality, 0) / recent.length,
    count: recent.length,
  };
}

/** Sono: rotina de deitar e acordar, registo de noites com qualidade, média semanal e lembrete para abrandar. */
export function SleepScreen() {
  const { theme } = useTheme();
  const [settings, patch] = useSettings();
  const { nights, setNights } = useNights();
  const [editing, setEditing] = useState<Night | null>(null);
  const [routineOpen, setRoutineOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hc = useHealth();
  const last = nights.find((n) => n.day === todayKey());
  const avg = weekAverage(nights);
  // Sessão de sono do relógio que acabou hoje e ainda não está no registo.
  const watch = hc.sessions.sleep.find((x) => dayKey(new Date(x.end)) === todayKey());
  const fromWatch = (): Night | null => {
    if (!watch) return null;
    const a = new Date(watch.start), b = new Date(watch.end);
    return { id: uid(), day: todayKey(), bed: a.getHours() * 60 + a.getMinutes(), wake: b.getHours() * 60 + b.getMinutes(), quality: 3, note: `Do relógio (${sourceName(watch.source)})` };
  };
  const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
  const bars = days.map((d, i) => {
    const n = nights.find((x) => x.day === dayKey(d));
    const w = hc.days[dayKey(d)]?.sleepMin ?? 0;
    return { label: WEEKDAY_ABBR[d.getDay()], value: n ? nightMinutes(n.bed, n.wake) / 60 : w / 60, highlight: i === 6 };
  });

  const startLog = () => setEditing(last ?? { id: uid(), day: todayKey(), bed: settings.bedtime, wake: settings.wake, quality: 3 });
  const saveNight = (n: Night) => {
    setNights([n, ...nights.filter((x) => x.id !== n.id && x.day !== n.day)]);
    tap('success');
    setEditing(null);
  };
  const removeNight = (n: Night) => alerta('Apagar registo', `Apagar a noite de ${fmtDay(n.day)}?`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => setNights(nights.filter((x) => x.id !== n.id)) },
  ]);

  const setWindDown = async (minutes: number) => {
    setError(null);
    setBusy(true);
    await removeReminder(settings.windDownEvent ? [settings.windDownEvent] : []);
    if (minutes === 0) { patch({ windDown: 0, windDownEvent: null }); setBusy(false); return; }
    const at = (settings.bedtime - minutes + 1440) % 1440;
    const r = await createReminder('Hora de abrandar: preparar para dormir', Math.floor(at / 60), at % 60);
    setBusy(false);
    if (r.error) { patch({ windDown: 0, windDownEvent: null }); setError(r.error); return; }
    patch({ windDown: minutes, windDownEvent: r.ids[0] ?? null });
    tap('success');
  };
  const saveRoutine = async (bed: number, wake: number) => {
    patch({ bedtime: bed, wake, sleepGoal: nightMinutes(bed, wake) });
    setRoutineOpen(false);
    // O lembrete para abrandar acompanha a nova hora de deitar.
    if (settings.windDown && bed !== settings.bedtime) {
      await removeReminder(settings.windDownEvent ? [settings.windDownEvent] : []);
      const at = (bed - settings.windDown + 1440) % 1440;
      const r = await createReminder('Hora de abrandar: preparar para dormir', Math.floor(at / 60), at % 60);
      if (r.error) { patch({ windDown: 0, windDownEvent: null }); setError(r.error); } else patch({ windDownEvent: r.ids[0] ?? null });
    }
  };

  return (
    <Screen title="Sono">
      <Card style={{ paddingVertical: 24 }}>
        <T size={13} weight="600" style={{ color: theme.accent }}>{last ? 'Esta noite' : 'Rotina'}</T>
        {last ? (
          <>
            <Dot size={40} style={{ marginTop: 8 }}>{fmtDuration(nightMinutes(last.bed, last.wake))}</Dot>
            <T muted size={14}>{`${fmtClock(last.bed)} até ${fmtClock(last.wake)}. ${QUALITY[last.quality - 1] ?? ''}.`}</T>
          </>
        ) : (
          <>
            <Dot size={40} style={{ marginTop: 8 }}>{`${fmtClock(settings.bedtime)} a ${fmtClock(settings.wake)}`}</Dot>
            <T muted size={14}>{`Meta de ${fmtDuration(nightMinutes(settings.bedtime, settings.wake))} por noite.`}</T>
          </>
        )}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
          <Button kind={last ? 'ghost' : 'accent'} label={last ? 'Corrigir registo' : 'Registar a noite'} onPress={startLog} style={{ flex: 1 }} />
          <Button kind="ghost" label="Rotina" onPress={() => setRoutineOpen(true)} style={{ flex: 1 }} />
        </View>
      </Card>

      {!last && watch && (
        <Card style={{ gap: 8 }}>
          <T size={12} muted weight="600">{`Do relógio, ${sourceName(watch.source)}`}</T>
          <T size={16}>{`${fmtDuration((watch.end - watch.start) / 60000)}, das ${fmtClock(new Date(watch.start).getHours() * 60 + new Date(watch.start).getMinutes())} às ${fmtClock(new Date(watch.end).getHours() * 60 + new Date(watch.end).getMinutes())}.`}</T>
          <Button label="Guardar no registo e dar a qualidade" onPress={() => { const n = fromWatch(); if (n) setEditing(n); }} />
        </Card>
      )}

      <SectionTitle>Última semana</SectionTitle>
      <Bars data={bars} goal={nightMinutes(settings.bedtime, settings.wake) / 60} format={(h) => (h ? fmtDuration(h * 60) : 'sem registo')} />
      <T size={13} muted>{avg ? `Média: ${fmtDuration(avg.minutes)} por noite, qualidade ${QUALITY[Math.round(avg.quality) - 1]?.toLowerCase() ?? ''} (${avg.count} ${avg.count === 1 ? 'noite' : 'noites'}).` : Object.keys(hc.days).length ? 'As barras sem registo mostram o sono lido do relógio.' : 'Registe as noites para ver a média semanal.'}</T>

      <SectionTitle>Abrandar antes de deitar</SectionTitle>
      <Chips>
        {[0, 15, 30, 45, 60].map((m) => <Chip key={m} label={m === 0 ? 'Sem lembrete' : `${m} min antes`} active={settings.windDown === m} onPress={() => { if (!busy) setWindDown(m); }} />)}
      </Chips>
      <T size={13} muted>{settings.windDown ? `Alerta às ${fmtClock(settings.bedtime - settings.windDown)}, todos os dias, pelo calendário do telefone.` : 'Um alerta diário para pousar o telefone e preparar o descanso.'}</T>
      {!!error && <T size={14}>{error}</T>}

      <SectionTitle>Noites</SectionTitle>
      {nights.length === 0 ? <EmptyState title="Ainda sem noites registadas" hint="Registe de manhã a hora a que se deitou e acordou." /> : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {nights.slice(0, 30).map((n) => (
            <Row key={n.id} title={fmtDay(n.day)} subtitle={`${fmtClock(n.bed)} até ${fmtClock(n.wake)}${n.note ? `. ${n.note}` : ''}`}
              right={<View style={{ alignItems: 'flex-end', gap: 8 }}><T size={15} weight="600">{fmtDuration(nightMinutes(n.bed, n.wake))}</T><LevelDots level={n.quality} size={6} /></View>}
              onPress={() => setEditing(n)} onLongPress={() => removeNight(n)} />
          ))}
        </Card>
      )}
      {nights.length > 0 && <T size={12} muted>Toque para corrigir. Mantenha premido para apagar.</T>}

      <NightSheet night={editing} onClose={() => setEditing(null)} onSave={saveNight} />
      <RoutineSheet open={routineOpen} bed={settings.bedtime} wake={settings.wake} onClose={() => setRoutineOpen(false)} onSave={saveRoutine} />
    </Screen>
  );
}

function NightSheet({ night, onClose, onSave }: { night: Night | null; onClose: () => void; onSave: (n: Night) => void }) {
  const [n, setN] = useState<Night | null>(night);
  React.useEffect(() => setN(night), [night]);
  return (
    <Sheet visible={!!night} onClose={onClose}>
      {n && (
        <View style={{ gap: 16 }}>
          <Dot size={22}>{n.day === todayKey() ? 'Noite passada' : `Noite até ${fmtDay(n.day)}`}</Dot>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Hoje" active={n.day === todayKey()} onPress={() => setN({ ...n, day: todayKey() })} />
            <Chip label="Ontem" active={n.day === dayKey(addDays(new Date(), -1))} onPress={() => setN({ ...n, day: dayKey(addDays(new Date(), -1)) })} />
          </View>
          <T muted size={14}>Deitou-se</T>
          <Stepper value={n.bed} onChange={(bed) => setN({ ...n, bed })} step={15} min={0} max={1425} format={fmtClock} label="Hora de deitar" />
          <T muted size={14}>Acordou</T>
          <Stepper value={n.wake} onChange={(wake) => setN({ ...n, wake })} step={15} min={0} max={1425} format={fmtClock} label="Hora de acordar" />
          <T size={14}>{`Dormiu cerca de ${fmtDuration(nightMinutes(n.bed, n.wake))}.`}</T>
          <T muted size={14}>Qualidade</T>
          <LevelPicker value={n.quality} onChange={(quality) => setN({ ...n, quality })} names={QUALITY} />
          <Field value={n.note ?? ''} onChangeText={(note) => setN({ ...n, note })} placeholder="Nota (opcional)" maxLength={80} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="ghost" label="Cancelar" onPress={onClose} style={{ flex: 1 }} />
            <Button label="Guardar" onPress={() => onSave({ ...n, note: n.note?.trim() || undefined })} style={{ flex: 1 }} />
          </View>
        </View>
      )}
    </Sheet>
  );
}

function RoutineSheet({ open, bed, wake, onClose, onSave }: { open: boolean; bed: number; wake: number; onClose: () => void; onSave: (bed: number, wake: number) => void }) {
  const [b, setB] = useState(bed);
  const [w, setW] = useState(wake);
  React.useEffect(() => { if (open) { setB(bed); setW(wake); } }, [open, bed, wake]);
  return (
    <Sheet visible={open} onClose={onClose}>
      <View style={{ gap: 16 }}>
        <Dot size={22}>Rotina</Dot>
        <T muted size={14}>Deitar</T>
        <Stepper value={b} onChange={setB} step={15} min={0} max={1425} format={fmtClock} label="Hora de deitar" />
        <T muted size={14}>Acordar</T>
        <Stepper value={w} onChange={setW} step={15} min={0} max={1425} format={fmtClock} label="Hora de acordar" />
        <T size={14}>{`Meta: ${fmtDuration(nightMinutes(b, w))} por noite.`}</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label="Cancelar" onPress={onClose} style={{ flex: 1 }} />
          <Button label="Guardar" onPress={() => onSave(b, w)} style={{ flex: 1 }} />
        </View>
      </View>
    </Sheet>
  );
}

export const lastNight = (nights: Night[]) => nights.find((n) => n.day === todayKey()) ?? nights.find((n) => n.day === dayKey(addDays(parseDay(todayKey()), -1))) ?? null;
