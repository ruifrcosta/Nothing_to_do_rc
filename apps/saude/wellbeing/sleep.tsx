import React, { useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Row, Screen, SectionTitle, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { Bars, LevelDots, LevelPicker, Stepper } from './charts';
import { createReminder, removeReminder } from './reminders';
import { useHealth } from '../health/connect';
import { sourceName } from '../health/sources';
import { KEYS, QUALITY, WEEKDAY_ABBR, addDays, dayKey, fmtClock, fmtDay, fmtDuration, nightMinutes, parseDay, todayKey, uid, useSettings, useStored, type Night } from './store';
import { tSaude } from '../i18n';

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
  const removeNight = (n: Night) => alerta(tSaude('wellbeing_sleep.apagar_registo'), tSaude('wellbeing_sleep.apagar_noite', { v: fmtDay(n.day) }), [
    { text: tSaude('wellbeing_sleep.cancelar'), style: 'cancel' },
    { text: tSaude('wellbeing_sleep.apagar'), style: 'destructive', onPress: () => setNights(nights.filter((x) => x.id !== n.id)) },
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
    <Screen title={tSaude('wellbeing_sleep.sono')}>
      <Card style={{ paddingVertical: 24 }}>
        <T size={13} weight="600" style={{ color: theme.accent }}>{last ? tSaude('wellbeing_sleep.esta_noite') : tSaude('wellbeing_sleep.rotina')}</T>
        {last ? (
          <>
            <Dot size={40} style={{ marginTop: 8 }}>{fmtDuration(nightMinutes(last.bed, last.wake))}</Dot>
            <T muted size={14}>{tSaude('wellbeing_sleep.ate', { v: fmtClock(last.bed), v2: fmtClock(last.wake), v3: QUALITY[last.quality - 1] ?? '' })}</T>
          </>
        ) : (
          <>
            <Dot size={40} style={{ marginTop: 8 }}>{`${fmtClock(settings.bedtime)} a ${fmtClock(settings.wake)}`}</Dot>
            <T muted size={14}>{tSaude('wellbeing_sleep.meta_noite', { v: fmtDuration(nightMinutes(settings.bedtime, settings.wake)) })}</T>
          </>
        )}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
          <Button kind={last ? 'ghost' : 'accent'} label={last ? tSaude('wellbeing_sleep.corrigir_registo') : tSaude('wellbeing_sleep.registar_noite')} onPress={startLog} style={{ flex: 1 }} />
          <Button kind="ghost" label={tSaude('wellbeing_sleep.rotina')} onPress={() => setRoutineOpen(true)} style={{ flex: 1 }} />
        </View>
      </Card>

      {!last && watch && (
        <Card style={{ gap: 8 }}>
          <T size={12} muted weight="600">{tSaude('wellbeing_sleep.relogio', { v: sourceName(watch.source) })}</T>
          <T size={16}>{tSaude('wellbeing_sleep.das_as', { v: fmtDuration((watch.end - watch.start) / 60000), v2: fmtClock(new Date(watch.start).getHours() * 60 + new Date(watch.start).getMinutes()), v3: fmtClock(new Date(watch.end).getHours() * 60 + new Date(watch.end).getMinutes()) })}</T>
          <Button label={tSaude('wellbeing_sleep.guardar_registo_dar_qualidade')} onPress={() => { const n = fromWatch(); if (n) setEditing(n); }} />
        </Card>
      )}

      <SectionTitle>{tSaude('wellbeing_sleep.ultima_semana')}</SectionTitle>
      <Bars data={bars} goal={nightMinutes(settings.bedtime, settings.wake) / 60} format={(h) => (h ? fmtDuration(h * 60) : 'sem registo')} />
      <T size={13} muted>{avg ? tSaude('wellbeing_sleep.media_noite_qualidade', { v: fmtDuration(avg.minutes), v2: QUALITY[Math.round(avg.quality) - 1]?.toLowerCase() ?? '', avgCount: avg.count, v3: avg.count === 1 ? 'noite' : 'noites' }) : Object.keys(hc.days).length ? tSaude('wellbeing_sleep.barras_sem_registo_mostram') : tSaude('wellbeing_sleep.registe_noites_ver_media')}</T>

      <SectionTitle>{tSaude('wellbeing_sleep.abrandar_antes_deitar')}</SectionTitle>
      <Chips>
        {[0, 15, 30, 45, 60].map((m) => <Chip key={m} label={m === 0 ? tSaude('wellbeing_sleep.sem_lembrete') : tSaude('wellbeing_sleep.min_antes', { m })} active={settings.windDown === m} onPress={() => { if (!busy) setWindDown(m); }} />)}
      </Chips>
      <T size={13} muted>{settings.windDown ? tSaude('wellbeing_sleep.alerta_todos_dias_pelo', { v: fmtClock(settings.bedtime - settings.windDown) }) : tSaude('wellbeing_sleep.alerta_diario_pousar_telefone')}</T>
      {!!error && <T size={14}>{error}</T>}

      <SectionTitle>{tSaude('wellbeing_sleep.noites')}</SectionTitle>
      {nights.length === 0 ? <EmptyState title={tSaude('wellbeing_sleep.ainda_sem_noites_registadas')} hint={tSaude('wellbeing_sleep.registe_manha_hora_deitou')} /> : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {nights.slice(0, 30).map((n) => (
            <Row key={n.id} title={fmtDay(n.day)} subtitle={tSaude('wellbeing_sleep.ate_2', { v: fmtClock(n.bed), v2: fmtClock(n.wake), v3: n.note ? `. ${n.note}` : '' })}
              right={<View style={{ alignItems: 'flex-end', gap: 8 }}><T size={15} weight="600">{fmtDuration(nightMinutes(n.bed, n.wake))}</T><LevelDots level={n.quality} size={6} /></View>}
              onPress={() => setEditing(n)} onLongPress={() => removeNight(n)} />
          ))}
        </Card>
      )}
      {nights.length > 0 && <T size={12} muted>{tSaude('wellbeing_sleep.toque_corrigir_mantenha_premido')}</T>}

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
          <Dot size={22}>{n.day === todayKey() ? tSaude('wellbeing_sleep.noite_passada') : tSaude('wellbeing_sleep.noite_ate', { v: fmtDay(n.day) })}</Dot>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label={tSaude('wellbeing_sleep.hoje')} active={n.day === todayKey()} onPress={() => setN({ ...n, day: todayKey() })} />
            <Chip label={tSaude('wellbeing_sleep.ontem')} active={n.day === dayKey(addDays(new Date(), -1))} onPress={() => setN({ ...n, day: dayKey(addDays(new Date(), -1)) })} />
          </View>
          <T muted size={14}>{tSaude('wellbeing_sleep.deitou')}</T>
          <Stepper value={n.bed} onChange={(bed) => setN({ ...n, bed })} step={15} min={0} max={1425} format={fmtClock} label={tSaude('wellbeing_sleep.hora_deitar')} />
          <T muted size={14}>{tSaude('wellbeing_sleep.acordou')}</T>
          <Stepper value={n.wake} onChange={(wake) => setN({ ...n, wake })} step={15} min={0} max={1425} format={fmtClock} label={tSaude('wellbeing_sleep.hora_acordar')} />
          <T size={14}>{tSaude('wellbeing_sleep.dormiu_cerca', { v: fmtDuration(nightMinutes(n.bed, n.wake)) })}</T>
          <T muted size={14}>{tSaude('wellbeing_sleep.qualidade')}</T>
          <LevelPicker value={n.quality} onChange={(quality) => setN({ ...n, quality })} names={QUALITY} />
          <Field value={n.note ?? ''} onChangeText={(note) => setN({ ...n, note })} placeholder={tSaude('wellbeing_sleep.nota_opcional')} maxLength={80} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="ghost" label={tSaude('wellbeing_sleep.cancelar')} onPress={onClose} style={{ flex: 1 }} />
            <Button label={tSaude('wellbeing_sleep.guardar')} onPress={() => onSave({ ...n, note: n.note?.trim() || undefined })} style={{ flex: 1 }} />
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
        <Dot size={22}>{tSaude('wellbeing_sleep.rotina')}</Dot>
        <T muted size={14}>{tSaude('wellbeing_sleep.deitar')}</T>
        <Stepper value={b} onChange={setB} step={15} min={0} max={1425} format={fmtClock} label={tSaude('wellbeing_sleep.hora_deitar')} />
        <T muted size={14}>{tSaude('wellbeing_sleep.acordar')}</T>
        <Stepper value={w} onChange={setW} step={15} min={0} max={1425} format={fmtClock} label={tSaude('wellbeing_sleep.hora_acordar')} />
        <T size={14}>{tSaude('wellbeing_sleep.meta_noite_2', { v: fmtDuration(nightMinutes(b, w)) })}</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label={tSaude('wellbeing_sleep.cancelar')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={tSaude('wellbeing_sleep.guardar')} onPress={() => onSave(b, w)} style={{ flex: 1 }} />
        </View>
      </View>
    </Sheet>
  );
}

export const lastNight = (nights: Night[]) => nights.find((n) => n.day === todayKey()) ?? nights.find((n) => n.day === dayKey(addDays(parseDay(todayKey()), -1))) ?? null;
