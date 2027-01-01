import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Screen, SearchField, SectionTitle, Sheet, T, tap, alerta, aviso, Switch, Tabs } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import { ConfigureButton } from '@nothing/services/setup/ui';
import { NothingRelogio } from '@nothing/native/relogio';
import { registerSetupProvider } from '@nothing/services/setup/native';
import {
  addToTimer, cancelTimer, clockNative, clockStatus, getTimer, listAlarms, onClockChange, pauseTimer, removeAlarm,
  resumeTimer, saveAlarm, setAlarmEnabled, skipNextAlarm, startTimer,
} from '@nothing/services/relogio/clock';
import {
  ALL_DAYS, DAY_SHORT, IDLE_TIMER, WEEKDAYS, WEEKEND, alarmSubtitle, byTime, daysLabel, fmtLeft, hhmm, newAlarm, repeats, soonest,
  timeOf, timerLeft, timerPaused, timerRunning, toggleDay, untilText, type Alarm, type Timer,
} from '@nothing/services/relogio/logic';
import {
  CITIES, DEFAULT_CITIES, IDLE_STOPWATCH, LAP_ORDER_LABEL, NAP_PRESETS, TIMER_PRESETS, cityLine, cleanRecentTimers, cleanStopwatch, elapsed, findCities, fmtStopwatch,
  lapRows, lapSw, lapsText, localOffset, napAt, nextLapOrder, parseTimerInput, pauseSw, rememberTimer, resetSw, shortDuration, sortLaps, startSw,
  type LapOrder, type RecentTimer, type Stopwatch,
} from './logic';
import './tools';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';

/*
 * Relógio do NOTHING: alarmes que tocam pelo próprio NOTHING (AlarmManager do Android, ecrã completo por cima do
 * bloqueio, volume a subir aos poucos, vibração, adiar), temporizador com notificação, cronómetro com voltas e
 * relógio mundial. Não abre nenhuma outra app de relógio.
 */

/** Sem o relógio nativo (pré-visualização web ou versão antiga): o que fica para a app instalada. */
const SEM_RELOGIO = Platform.OS === 'android'
  ? 'Os alarmes e o temporizador precisam de uma versão mais recente da app, com o relógio próprio. Actualize a app.'
  : 'Os alarmes e o temporizador tocam na app instalada no Android. Aqui pode usar o cronómetro e o relógio mundial.';

// Passo Alarme em ecrã completo (Android 14 ou seguinte) na configuração inicial e no Estado das autorizações.
if (NothingRelogio) {
  registerSetupProvider('ecra_completo', { read: () => clockStatus()?.fullScreen ?? true, open: () => { NothingRelogio?.openFullScreenSettings(); } });
}

type Tab = 'alarmes' | 'mundial' | 'temporizador' | 'cronometro';
const TABS: { id: Tab; label: string }[] = [
  { id: 'alarmes', label: 'Alarmes' }, { id: 'mundial', label: 'Mundial' }, { id: 'temporizador', label: 'Temporizador' }, { id: 'cronometro', label: 'Cronómetro' },
];

/** Hora actual, actualizada a cada intervalo (menos vezes quando a app está em segundo plano). */
function useNow(ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setNow(Date.now()); });
    return () => { clearInterval(id); sub.remove(); };
  }, [ms]);
  return now;
}

/** Alarmes guardados, relidos ao voltar à app e quando outra parte do NOTHING os muda (FDAIE). */
function useAlarms() {
  const [alarms, setAlarms] = useState<Alarm[] | null>(null);
  const reload = useCallback(() => { listAlarms().then(setAlarms).catch(() => setAlarms([])); }, []);
  useEffect(() => {
    reload();
    const off = onClockChange(reload);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => { off(); sub.remove(); };
  }, [reload]);
  return { alarms, setAlarms, reload };
}

/** Avisos do que falta para os alarmes tocarem bem: versão sem relógio nativo, alarmes exactos, ecrã completo, notificações. */
function ClockWarnings() {
  const [st, setSt] = useState(clockStatus());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setSt(clockStatus()); });
    return () => sub.remove();
  }, []);
  if (!clockNative()) return <Card><T size={14} muted style={{ lineHeight: 21 }}>{SEM_RELOGIO}</T></Card>;
  if (!st) return null;
  const items: { title: string; text: string; action: React.ReactNode }[] = [];
  if (!st.notifications) items.push({ title: 'Notificações desligadas', text: 'Sem notificações, o alarme não consegue aparecer nem mostrar Adiar e Parar.', action: <ConfigureButton id="notificacoes" label="Permitir" /> });
  if (!st.exact) items.push({ title: 'Hora exacta', text: 'O Android ainda não deixa o FDAIE marcar alarmes à hora exacta. Sem isto, podem tocar alguns minutos depois.', action: <Button kind="accent" label="Permitir" onPress={() => { NothingRelogio?.openExactSettings(); }} /> });
  if (!st.fullScreen) items.push({ title: 'Ecrã completo', text: 'Para o alarme aparecer por cima do ecrã de bloqueio, permita notificações em ecrã completo.', action: <Button kind="accent" label="Permitir" onPress={() => { NothingRelogio?.openFullScreenSettings(); }} /> });
  if (!items.length) return null;
  return (
    <View style={{ gap: 12 }}>
      {items.map((x) => (
        <Card key={x.title}>
          <T size={15} weight="600">{x.title}</T>
          <T size={13} muted style={{ marginTop: 4, lineHeight: 20 }}>{x.text}</T>
          <View style={{ flexDirection: 'row', marginTop: 12 }}>{x.action}</View>
        </Card>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ alarmes

function AlarmsTab() {
  const { theme } = useTheme();
  const { go } = useNav();
  const { alarms, setAlarms } = useAlarms();
  const now = useNow(30000);
  const next = alarms ? soonest(alarms, now) : null;
  const [sesta, setSesta] = useState(false);
  const nap = async (min: number) => {
    setSesta(false);
    const { hour, minute } = napAt(Date.now(), min);
    try {
      setAlarms(await saveAlarm(newAlarm({ hour, minute, label: 'Sesta', days: 0 })));
      tap('success');
      aviso(`Alarme às ${hhmm(hour, minute)}, daqui a ${shortDuration(min * 60)}`);
    } catch { alerta('Não foi possível', 'O relógio não respondeu. Tente de novo.'); }
  };
  const toggle = async (a: Alarm, on: boolean) => {
    tap('select');
    setAlarms((l) => (l ? l.map((x) => (x.id === a.id ? { ...x, enabled: on } : x)) : l));
    try { setAlarms(await setAlarmEnabled(a.id, on)); } catch { alerta('Não foi possível', 'O relógio não respondeu. Tente de novo.'); }
  };
  return (
    <View style={{ gap: 16 }}>
      <ClockWarnings />
      {/* Sem alarmes, o estado vazio já diz o que fazer; o cartão "Próximo alarme: Nenhum" repetia-o. */}
      {next && (
        <Card>
          <T size={13} muted>Próximo alarme</T>
          <Dot size={30} style={{ marginTop: 4 }}>{timeOf(next.at)}</Dot>
          <T size={14} muted style={{ marginTop: 2 }}>{`${next.alarm.label || daysLabel(next.alarm.days)}, ${untilText(next.at, now)}`}</T>
        </Card>
      )}
      {alarms && alarms.length === 0 && <EmptyState title="Sem alarmes" hint={clockNative() ? 'Crie um alarme. Toca pelo próprio FDAIE, mesmo com o ecrã bloqueado.' : undefined} action={clockNative() ? { label: 'Novo alarme', onPress: () => go('clock', 'alarme') } : undefined} />}
      {!!alarms?.length && (
        <Group>
          {byTime(alarms).map((a, i, arr) => (
            <Line key={a.id} last={i === arr.length - 1}
              title={hhmm(a.hour, a.minute)}
              subtitle={alarmSubtitle(a, now)}
              onPress={() => go('clock', 'alarme', { id: a.id })}
              onLongPress={async () => {
                if (!repeats(a) || !a.enabled) return;
                tap('warn');
                try { setAlarms(await skipNextAlarm(a.id, !a.skipAt)); } catch {}
              }}
              right={<Switch value={a.enabled} onValueChange={(v) => toggle(a, v)} label={`Alarme das ${hhmm(a.hour, a.minute)}`} />} />
          ))}
        </Group>
      )}
      {!!alarms?.some((a) => repeats(a)) && <T size={12} muted>Mantenha premido um alarme repetido para saltar só a próxima vez.</T>}
      {clockNative() && <Button kind="ghost" label="Sesta: acordar daqui a" onPress={() => setSesta(true)} style={{ alignSelf: 'flex-start' }} />}
      <Sheet visible={sesta} onClose={() => setSesta(false)} title="Sesta" subtitle="Um alarme só para hoje, daqui a">
        <Chips wrap>{NAP_PRESETS.map((m) => <Chip key={m} label={shortDuration(m * 60)} onPress={() => nap(m)} />)}</Chips>
      </Sheet>
    </View>
  );
}

/** Seletor de horas e minutos com botões (passo de 1 hora e 5 minutos, ou 1 minuto com toque longo). */
function TimePicker({ hour, minute, onChange }: { hour: number; minute: number; onChange: (h: number, m: number) => void }) {
  const { theme } = useTheme();
  const btn = (label: string, onPress: () => void, onLong?: () => void) => (
    <Pressable onPress={() => { tap('select'); onPress(); }} onLongPress={onLong ? () => { tap('select'); onLong(); } : undefined} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => ({ width: 52, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? theme.card : 'transparent' })}>
      <T size={20} weight="600">{label.startsWith('Mais') ? '+' : '-'}</T>
    </Pressable>
  );
  const col = (value: string, up: () => void, down: () => void, upLong?: () => void, downLong?: () => void, name = '') => (
    <View style={{ alignItems: 'center', gap: 8 }}>
      {btn(`Mais ${name}`, up, upLong)}
      <Dot size={64} accessibilityLabel={`${name} ${value}`}>{value}</Dot>
      {btn(`Menos ${name}`, down, downLong)}
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20 }}>
      {col(String(hour).padStart(2, '0'), () => onChange((hour + 1) % 24, minute), () => onChange((hour + 23) % 24, minute), undefined, undefined, 'hora')}
      <Dot size={48}>:</Dot>
      {col(String(minute).padStart(2, '0'), () => onChange(hour, (minute + 5) % 60), () => onChange(hour, (minute + 55) % 60), () => onChange(hour, (minute + 1) % 60), () => onChange(hour, (minute + 59) % 60), 'minutos')}
    </View>
  );
}

function AlarmEditor({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back } = useNav();
  const id = typeof params.id === 'string' ? params.id : null;
  const [a, setA] = useState<Alarm | null>(id ? null : newAlarm({ hour: 7, minute: 0 }));
  const [typed, setTyped] = useState('');
  const [sounds, setSounds] = useState<{ title: string; uri: string }[] | null>(null);
  const [soundOpen, setSoundOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = useNow(30000);
  useEffect(() => {
    if (!id) return;
    listAlarms().then((l) => setA(l.find((x) => x.id === id) ?? newAlarm())).catch(() => setA(newAlarm()));
  }, [id]);
  useEffect(() => () => { try { NothingRelogio?.stopPreview(); } catch {} }, []);
  if (!a) return <Screen title="Alarme"><T muted>A carregar</T></Screen>;
  const set = (p: Partial<Alarm>) => setA({ ...a, ...p, enabled: true, snoozedUntil: 0, skipAt: 0 });
  const preview = soonest([{ ...a, enabled: true }], now);
  const soundName = a.sound === 'silencio' ? 'Só vibração' : a.sound ? (sounds?.find((s) => s.uri === a.sound)?.title ?? 'Toque escolhido') : 'Toque de alarme do telefone';
  const openSounds = async () => {
    setSoundOpen(true);
    if (!sounds && NothingRelogio) { try { setSounds(await NothingRelogio.ringtones()); } catch { setSounds([]); } }
  };
  const pickSound = (uri: string) => {
    tap('select');
    set({ sound: uri });
    try { if (uri !== 'silencio') NothingRelogio?.previewSound(uri); else NothingRelogio?.stopPreview(); } catch {}
  };
  const commit = async () => {
    setBusy(true);
    try { await saveAlarm(a); tap('success'); back(); } catch (e) { alerta('Não foi possível guardar', e instanceof Error ? e.message : 'Tente de novo.'); } finally { setBusy(false); }
  };
  const remove = () => alerta('Apagar o alarme?', `Alarme das ${hhmm(a.hour, a.minute)}.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { try { await removeAlarm(a.id); } catch {} back(); } },
  ]);
  const applyTyped = () => {
    const m = /^(\d{1,2})[:h.]?(\d{2})$/.exec(typed.trim());
    if (!m || +m[1] > 23 || +m[2] > 59) { alerta('Hora inválida', 'Escreva a hora como 07:30.'); return; }
    set({ hour: +m[1], minute: +m[2] });
    setTyped('');
  };
  return (
    <Screen title={id ? 'Editar alarme' : 'Novo alarme'} right={id ? <AccaoTopo icon="apagar" label="Apagar o alarme" onPress={remove} /> : undefined}>
      <Card>
        <TimePicker hour={a.hour} minute={a.minute} onChange={(hour, minute) => set({ hour, minute })} />
        <T size={13} muted style={{ textAlign: 'center', marginTop: 12 }}>{preview ? `Toca ${untilText(preview.at, now)}` : ''}</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <Field value={typed} onChangeText={(v) => setTyped(v.replace(/[^0-9:h.]/g, '').slice(0, 5))} placeholder="Escrever a hora, 07:30" keyboardType="numbers-and-punctuation" returnKeyType="done" onSubmitEditing={applyTyped} containerStyle={{ flex: 1 }} accessibilityLabel="Escrever a hora" />
          <Button label="Usar" disabled={!typed} onPress={applyTyped} />
        </View>
      </Card>
      <SectionTitle>Repetir</SectionTitle>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {DAY_SHORT.map((d, i) => {
          const on = !!(a.days & (1 << i));
          return (
            <Pressable key={i} onPress={() => { tap('select'); set({ days: toggleDay(a.days, i) }); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'][i]}
              style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? theme.accent : 'transparent', borderWidth: on ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <T size={15} weight="600" style={{ color: on ? theme.accentInk : theme.ink }}>{d}</T>
            </Pressable>
          );
        })}
      </View>
      <Chips>
        <Chip label="Uma vez" active={a.days === 0} onPress={() => set({ days: 0 })} />
        <Chip label="Dias úteis" active={a.days === WEEKDAYS} onPress={() => set({ days: WEEKDAYS })} />
        <Chip label="Fim de semana" active={a.days === WEEKEND} onPress={() => set({ days: WEEKEND })} />
        <Chip label="Todos os dias" active={a.days === ALL_DAYS} onPress={() => set({ days: ALL_DAYS })} />
      </Chips>
      <Field label="Nome" value={a.label} onChangeText={(label) => setA({ ...a, label: label.slice(0, 60) })} placeholder="Por exemplo, Treino" maxLength={60} />
      <SectionTitle>Som e vibração</SectionTitle>
      <Group>
        <Line title="Toque" subtitle={soundName} onPress={openSounds} />
        <Line title="Vibrar" right={<Switch value={a.vibrate} onValueChange={(v) => setA({ ...a, vibrate: v })} label="Vibrar" />} />
        <Line last title="Volume a subir aos poucos" subtitle="Começa baixo e chega ao máximo em 30 segundos" right={<Switch value={a.gradual} onValueChange={(v) => setA({ ...a, gradual: v })} label="Volume a subir aos poucos" />} />
      </Group>
      <SectionTitle>Adiar</SectionTitle>
      <Chips>
        {[5, 10, 15, 20, 30].map((m) => <Chip key={m} label={`${m} min`} active={a.snoozeMin === m} onPress={() => setA({ ...a, snoozeMin: m })} />)}
      </Chips>
      <Button kind="accent" label={busy ? 'A guardar' : 'Guardar'} disabled={busy} onPress={commit} />
      <Sheet visible={soundOpen} onClose={() => { setSoundOpen(false); try { NothingRelogio?.stopPreview(); } catch {} }}>
        <Dot size={22}>Toque</Dot>
        <View style={{ maxHeight: 420 }}>
          <Line title="Toque de alarme do telefone" right={a.sound === '' ? <T size={13} style={{ color: theme.accent }}>Escolhido</T> : undefined} onPress={() => pickSound('')} />
          <Line title="Só vibração" right={a.sound === 'silencio' ? <T size={13} style={{ color: theme.accent }}>Escolhido</T> : undefined} onPress={() => pickSound('silencio')} />
          {!NothingRelogio && <T size={13} muted>Os toques do telefone aparecem na app instalada.</T>}
          {sounds === null && !!NothingRelogio && <T size={13} muted>A ler os toques do telefone</T>}
          {(sounds ?? []).slice(0, 80).map((s, i, arr) => (
            <Line key={s.uri} last={i === arr.length - 1} title={s.title} right={a.sound === s.uri ? <T size={13} style={{ color: theme.accent }}>Escolhido</T> : undefined} onPress={() => pickSound(s.uri)} />
          ))}
        </View>
        <Button label="Feito" onPress={() => { setSoundOpen(false); try { NothingRelogio?.stopPreview(); } catch {} }} />
      </Sheet>
    </Screen>
  );
}

// ------------------------------------------------------------------ relógio mundial

function WorldTab() {
  const { theme } = useTheme();
  const now = useNow(15000);
  const [ids, setIds] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => { load<string[]>('relogio:cidades', DEFAULT_CITIES).then((v) => setIds(Array.isArray(v) ? v : DEFAULT_CITIES)).catch(() => setIds(DEFAULT_CITIES)); }, []);
  const store = (next: string[]) => { setIds(next); save('relogio:cidades', next); };
  const local = new Date(now);
  const off = localOffset(now);
  const cities = (ids ?? []).map((id) => CITIES.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
  return (
    <View style={{ gap: 16 }}>
      <Card>
        <Dot size={56}>{hhmm(local.getHours(), local.getMinutes())}</Dot>
        <T size={14} muted style={{ marginTop: 4 }}>{local.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</T>
      </Card>
      {cities.length === 0 && <EmptyState title="Sem cidades" hint="Junte cidades para ver a hora noutros sítios." />}
      {!!cities.length && (
        <Group>
          {cities.map((c, i) => {
            const line = cityLine(c, now, off);
            return (
              <Line key={c.id} last={i === cities.length - 1} title={c.name} subtitle={line ? `${line.day}, ${line.diff}` : 'Fuso desconhecido neste telefone'}
                right={<Dot size={24}>{line?.time ?? ''}</Dot>}
                onLongPress={() => alerta('Tirar a cidade?', c.name, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Tirar', style: 'destructive', onPress: () => store((ids ?? []).filter((x) => x !== c.id)) }])} />
            );
          })}
        </Group>
      )}
      <Button kind="ghost" label="Juntar cidade" onPress={() => setAdding(true)} />
      {!!cities.length && <T size={12} muted>Mantenha premida uma cidade para a tirar.</T>}
      <Sheet visible={adding} onClose={() => { setAdding(false); setQ(''); }}>
        <Dot size={22}>Juntar cidade</Dot>
        <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar cidade ou país" />
        <View style={{ maxHeight: 380 }}>
          {findCities(q).filter((c) => !(ids ?? []).includes(c.id)).slice(0, 40).map((c, i, arr) => {
            const line = cityLine(c, now, off);
            return <Line key={c.id} last={i === arr.length - 1} title={c.name} subtitle={c.country} right={<T size={14} style={{ color: theme.muted }}>{line?.time ?? ''}</T>}
              onPress={() => { tap('success'); store([...(ids ?? []), c.id]); setAdding(false); setQ(''); }} />;
          })}
        </View>
      </Sheet>
    </View>
  );
}

// ------------------------------------------------------------------ temporizador

function TimerTab() {
  const { theme } = useTheme();
  const [t, setT] = useState<Timer>(IDLE_TIMER);
  const [typed, setTyped] = useState('');
  const [label, setLabel] = useState('');
  const [recentes, setRecentes] = useState<RecentTimer[]>([]);
  useEffect(() => { load<unknown>('relogio:recentes', []).then((v) => setRecentes(cleanRecentTimers(v))).catch(() => {}); }, []);
  const running = timerRunning(t);
  const now = useNow(running ? 250 : 5000);
  const reload = useCallback(() => { getTimer().then(setT).catch(() => {}); }, []);
  useEffect(() => {
    reload();
    const off = onClockChange(reload);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => { off(); sub.remove(); };
  }, [reload]);
  const left = timerLeft(t, now);
  const idle = !running && !timerPaused(t);
  const go = async (seconds: number, name = label) => {
    tap('success');
    try {
      setT(await startTimer(seconds, name));
      setRecentes((cur) => { const n = rememberTimer(cur, { seconds, label: name }); save('relogio:recentes', n); return n; });
    } catch { alerta('Não foi possível', 'O relógio não respondeu. Tente de novo.'); }
  };
  const startTyped = () => {
    const s = parseTimerInput(typed);
    if (!s) { alerta('Tempo inválido', 'Escreva os minutos (10), minutos e segundos (4:30) ou horas, minutos e segundos (1:15:00).'); return; }
    setTyped('');
    go(s);
  };
  const frac = t.totalMs ? left / t.totalMs : 0;
  return (
    <View style={{ gap: 16 }}>
      {!clockNative() && <Card><T size={14} muted style={{ lineHeight: 21 }}>{SEM_RELOGIO}</T></Card>}
      <Card>
        <Dot size={64} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="polite">{idle ? '0:00' : fmtLeft(left)}</Dot>
        {!idle && (
          <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.line, marginTop: 12, overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(0, Math.min(1, frac)) * 100}%`, height: 4, backgroundColor: theme.accent }} />
          </View>
        )}
        <T size={13} muted style={{ textAlign: 'center', marginTop: 8 }}>{running ? `${t.label ? `${t.label}, t` : 'T'}ermina às ${timeOf(t.endAt)}` : timerPaused(t) ? 'Em pausa' : 'Escolha um tempo'}</T>
        {!idle && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
            {running
              ? <Button label="Pausa" onPress={async () => setT(await pauseTimer())} style={{ flex: 1 }} />
              : <Button kind="accent" label="Retomar" onPress={async () => setT(await resumeTimer())} style={{ flex: 1 }} />}
            <Button kind="ghost" label="Mais 1 min" onPress={async () => setT(await addToTimer(60))} style={{ flex: 1 }} />
            <Button kind="ghost" label="Cancelar" onPress={async () => setT(await cancelTimer())} style={{ flex: 1 }} />
          </View>
        )}
      </Card>
      {recentes.length > 0 && (
        <>
          <SectionTitle>Recentes</SectionTitle>
          <Chips>{recentes.map((r) => <Chip key={`${r.seconds}${r.label}`} label={r.label ? `${r.label}, ${shortDuration(r.seconds)}` : shortDuration(r.seconds)} onPress={() => go(r.seconds, r.label)} />)}</Chips>
        </>
      )}
      <SectionTitle>Começar</SectionTitle>
      <Chips>{TIMER_PRESETS.map((m) => <Chip key={m} label={m < 60 ? `${m} min` : '1 hora'} onPress={() => go(m * 60)} />)}</Chips>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Field value={typed} onChangeText={(v) => setTyped(v.replace(/[^0-9:]/g, '').slice(0, 8))} placeholder="Minutos, ou 4:30" keyboardType="numbers-and-punctuation" returnKeyType="go" onSubmitEditing={startTyped} containerStyle={{ flex: 1 }} accessibilityLabel="Tempo do temporizador" />
        <Button kind="accent" label="Começar" disabled={!typed} onPress={startTyped} />
      </View>
      <Field label="Nome (opcional)" value={label} onChangeText={(v) => setLabel(v.slice(0, 60))} placeholder="Por exemplo, Massa" maxLength={60} />
      <T size={12} muted>O temporizador continua com a app fechada e aparece nas notificações. Ao terminar, toca como um alarme.</T>
    </View>
  );
}

// ------------------------------------------------------------------ cronómetro

function StopwatchTab() {
  const { theme } = useTheme();
  const [s, setS] = useState<Stopwatch>(IDLE_STOPWATCH);
  const now = useNow(s.running ? 47 : 5000);
  useEffect(() => { load<unknown>('relogio:cronometro', IDLE_STOPWATCH).then((v) => setS(cleanStopwatch(v))).catch(() => {}); }, []);
  const store = (next: Stopwatch) => { setS(next); save('relogio:cronometro', next); };
  const [order, setOrder] = useState<LapOrder>('recentes');
  const rows = useMemo(() => sortLaps(lapRows(s.laps), order), [s.laps, order]);
  const total = elapsed(s, now);
  const current = total - (s.laps.length ? s.laps[s.laps.length - 1] : 0);
  return (
    <View style={{ gap: 16 }}>
      <Card>
        <Dot size={60} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{fmtStopwatch(total)}</Dot>
        {s.laps.length > 0 && <T size={14} muted style={{ textAlign: 'center', marginTop: 4, fontVariant: ['tabular-nums'] }}>{`Volta ${s.laps.length + 1}: ${fmtStopwatch(current)}`}</T>}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
          {s.running
            ? <Button label="Volta" onPress={() => { tap('select'); store(lapSw(s, Date.now())); }} style={{ flex: 1 }} />
            : <Button kind="ghost" label="Repor" disabled={total === 0} onPress={() => { tap('warn'); store(resetSw()); }} style={{ flex: 1 }} />}
          {s.running
            ? <Button label="Pausa" onPress={() => { tap('select'); store(pauseSw(s, Date.now())); }} style={{ flex: 1 }} />
            : <Button kind="accent" label={total ? 'Continuar' : 'Começar'} onPress={() => { tap('success'); store(startSw(s, Date.now())); }} style={{ flex: 1 }} />}
        </View>
      </Card>
      {rows.length > 0 && (
        <SectionTitle action={
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Pressable onPress={() => { tap('select'); setOrder(nextLapOrder(order)); }} accessibilityRole="button" accessibilityLabel={`Ordem das voltas: ${LAP_ORDER_LABEL[order]}. Mudar`} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T size={13} weight="600">{LAP_ORDER_LABEL[order]}</T>
            </Pressable>
            <Pressable onPress={() => { Share.share({ message: lapsText(s.laps, total) }).catch(() => {}); }} accessibilityRole="button" accessibilityLabel="Partilhar as voltas" hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T size={13} weight="600">Partilhar</T>
            </Pressable>
          </View>
        }>{`${rows.length} ${rows.length === 1 ? 'volta' : 'voltas'}`}</SectionTitle>
      )}
      {rows.length > 0 && (
        <Group>
          {rows.map((r, i) => (
            <Line key={r.n} last={i === rows.length - 1} title={`Volta ${r.n}`} subtitle={r.best ? 'Mais rápida' : r.worst ? 'Mais lenta' : undefined}
              right={<View style={{ alignItems: 'flex-end' }}>
                <T size={16} weight="600" style={{ fontVariant: ['tabular-nums'], color: r.best ? theme.accent : theme.ink }}>{fmtStopwatch(r.split)}</T>
                <T size={12} muted style={{ fontVariant: ['tabular-nums'] }}>{fmtStopwatch(r.total)}</T>
              </View>} />
          ))}
        </Group>
      )}
    </View>
  );
}

// ------------------------------------------------------------------ ecrã principal

function ClockHome({ params }: ScreenProps) {
  const { go } = useNav();
  const initial = TABS.some((x) => x.id === params.tab) ? (params.tab as Tab) : 'alarmes';
  const [tab, setTab] = useState<Tab>(initial);
  useEffect(() => { if (TABS.some((x) => x.id === params.tab)) setTab(params.tab as Tab); }, [params.tab]);
  return (
    <Screen title="Relógio" right={tab === 'alarmes' && clockNative() ? <AccaoTopo icon="plus" label="Novo alarme" onPress={() => go('clock', 'alarme')} /> : undefined}>
      <Tabs scroll tabs={TABS.map((x) => [x.id, x.label] as [Tab, string])} value={tab} onChange={setTab} />
      {tab === 'alarmes' && <AlarmsTab />}
      {tab === 'mundial' && <WorldTab />}
      {tab === 'temporizador' && <TimerTab />}
      {tab === 'cronometro' && <StopwatchTab />}
    </Screen>
  );
}

function ClockCard() {
  const { go } = useNav();
  const { alarms } = useAlarms();
  const now = useNow(60000);
  const next = alarms ? soonest(alarms, now) : null;
  return (
    <Card onPress={() => go('clock')} accessibilityLabel="Relógio">
      <T size={13} muted>Próximo alarme</T>
      <Dot size={26} style={{ marginTop: 2 }}>{next ? timeOf(next.at) : 'Nenhum'}</Dot>
      {next && <T size={13} muted>{untilText(next.at, now)}</T>}
    </Card>
  );
}

registerModule({
  id: 'clock',
  en: { title: "Clock", tagline: "Alarms, timer, stopwatch and world clock" },
  title: 'Relógio',
  glyph: 'R',
  tagline: 'Alarmes, temporizador, cronómetro e relógio mundial',
  order: 20,
  screens: { index: ClockHome, alarme: AlarmEditor },
  HomeCard: ClockCard,
  search: async (q) => {
    const f = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const list = await listAlarms().catch(() => [] as Alarm[]);
    const now = Date.now();
    return list.filter((a) => `${a.label} ${hhmm(a.hour, a.minute)} alarme`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(f)).slice(0, 6)
      .map((a) => ({ id: a.id, moduleId: 'clock', title: `Alarme ${hhmm(a.hour, a.minute)}`, subtitle: alarmSubtitle(a, now), screen: 'alarme', params: { id: a.id } }));
  },
  sources: [
    { name: 'Relógio do Android (AlarmManager, RingtoneManager)', url: 'https://developer.android.com/reference/android/app/AlarmManager', licence: 'Apache-2.0' },
    { name: 'Base de dados de fusos horários IANA', url: 'https://www.iana.org/time-zones', licence: 'Domínio público' },
  ],
});
