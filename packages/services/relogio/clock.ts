// Relógio do NOTHING: funções partilhadas pela app Relógio (apps/relogio), pelas ferramentas do FDAIE
// e pelo executor da API do FDAIE. Fala com o Android por NothingRelogio (RelogioModule.kt): os alarmes
// ficam no AlarmManager e tocam pelo serviço do próprio NOTHING, sem outra app de relógio.
// Sem o módulo nativo (pré-visualização web, versão antiga), guarda no telefone e avisa que não toca.
import { NothingRelogio, type ClockStatus, type NativeAlarm, type NativeTimer } from '@nothing/native/relogio';
import { load, save } from '@nothing/core/storage';
import {
  IDLE_TIMER, MAX_ALARMS, addTimerState, durationText, duplicateOf, hhmm, newAlarm, pauseTimerState, resumeTimerState, sanitize,
  soonest, startTimerState, timeOf, untilText, type Alarm, type Timer,
} from './logic';

const KEY = 'relogio:alarmes';
const KEY_TIMER = 'relogio:temporizador';
const listeners = new Set<() => void>();

/** O relógio nativo está nesta versão instalada? Sem ele os alarmes ficam guardados mas não tocam. */
export const clockNative = () => !!NothingRelogio;
export const NO_NATIVE = 'Os alarmes do NOTHING só tocam na app instalada no Android, numa versão com o relógio próprio. Actualize o NOTHING.';

const safe = <T,>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };
const toAlarm = (n: NativeAlarm): Alarm => sanitize(n);
function emit() { listeners.forEach((l) => { try { l(); } catch {} }); }
export function onClockChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export async function listAlarms(): Promise<Alarm[]> {
  if (NothingRelogio) return safe(() => NothingRelogio!.list().map(toAlarm), []);
  const raw = await load<unknown>(KEY, []);
  return Array.isArray(raw) ? raw.map((x) => sanitize(x as Partial<Alarm>)) : [];
}

async function writeLocal(list: Alarm[]) { await save(KEY, list.slice(0, MAX_ALARMS)); }

/** Grava (cria ou substitui) um alarme. Devolve a lista nova. */
export async function saveAlarm(a: Alarm): Promise<Alarm[]> {
  const clean = sanitize(a);
  let out: Alarm[];
  if (NothingRelogio) out = NothingRelogio.save(JSON.stringify(clean)).map(toAlarm);
  else {
    const list = await listAlarms();
    const i = list.findIndex((x) => x.id === clean.id);
    if (i < 0 && list.length >= MAX_ALARMS) throw new Error(`Limite de ${MAX_ALARMS} alarmes.`);
    out = i >= 0 ? list.map((x) => (x.id === clean.id ? clean : x)) : [...list, clean];
    await writeLocal(out);
  }
  emit();
  return out;
}

export async function removeAlarm(id: string): Promise<Alarm[]> {
  let out: Alarm[];
  if (NothingRelogio) out = NothingRelogio.remove(id).map(toAlarm);
  else { out = (await listAlarms()).filter((x) => x.id !== id); await writeLocal(out); }
  emit();
  return out;
}

export async function setAlarmEnabled(id: string, on: boolean): Promise<Alarm[]> {
  let out: Alarm[];
  if (NothingRelogio) out = NothingRelogio.setEnabled(id, on).map(toAlarm);
  else { out = (await listAlarms()).map((x) => (x.id === id ? { ...x, enabled: on, snoozedUntil: 0, skipAt: 0 } : x)); await writeLocal(out); }
  emit();
  return out;
}

export async function skipNextAlarm(id: string, skip: boolean): Promise<Alarm[]> {
  if (!NothingRelogio) return listAlarms();
  const out = NothingRelogio.skipNext(id, skip).map(toAlarm);
  emit();
  return out;
}

export const clockStatus = (): ClockStatus | null => (NothingRelogio ? safe(() => NothingRelogio!.status(), null) : null);

export type CreateResult = { ok: boolean; text: string; alarm?: Alarm; undo?: () => Promise<void> };

/**
 * Cria um alarme (usado pelo FDAIE e pela app). Não repete um alarme ligado igual: devolve esse.
 * Avisa quando o Android não deixa marcar à hora exacta.
 */
export async function createAlarm(p: { hour: number; minute: number; days?: number; label?: string }, now = Date.now()): Promise<CreateResult> {
  const a = newAlarm({ hour: p.hour, minute: p.minute, days: p.days ?? 0, label: p.label ?? '' }, now);
  const list = await listAlarms().catch(() => [] as Alarm[]);
  const dup = duplicateOf(list, a);
  if (dup) return { ok: true, text: `Já tem um alarme às ${hhmm(dup.hour, dup.minute)}.`, alarm: dup };
  try { await saveAlarm(a); } catch (e) { return { ok: false, text: e instanceof Error ? e.message : 'Não consegui criar o alarme.' }; }
  const st = clockStatus();
  const s = soonest([a], now);
  let text = `Alarme marcado para as ${hhmm(a.hour, a.minute)}${s ? `, toca ${untilText(s.at, now)}` : ''}.`;
  if (!NothingRelogio) text = `${text} ${NO_NATIVE}`;
  else if (st && !st.exact) text = `${text} O Android ainda não deixa marcar à hora exacta: abra o Relógio e permita alarmes e lembretes.`;
  return { ok: true, text, alarm: a, undo: async () => { await removeAlarm(a.id); } };
}

/** Texto do próximo alarme, para o FDAIE e para o ecrã inicial. */
export async function nextAlarmText(now = Date.now()): Promise<string> {
  const s = soonest(await listAlarms(), now);
  if (!s) return 'Não tem alarmes ligados.';
  return `Próximo alarme às ${timeOf(s.at)}${s.alarm.label ? ` (${s.alarm.label})` : ''}, ${untilText(s.at, now)}.`;
}

// ------------------------------------------------------------------ temporizador

const fromNative = (t: NativeTimer): Timer => ({ totalMs: t.totalMs, endAt: t.endAt, pausedLeft: t.pausedLeft, label: t.label });

export async function getTimer(): Promise<Timer> {
  if (NothingRelogio) return safe(() => fromNative(NothingRelogio!.timer()), IDLE_TIMER);
  const t = await load<Timer>(KEY_TIMER, IDLE_TIMER);
  return t && typeof t === 'object' ? { ...IDLE_TIMER, ...t } : IDLE_TIMER;
}

async function localTimer(next: Timer) { await save(KEY_TIMER, next); emit(); return next; }

export async function startTimer(seconds: number, label = '', now = Date.now()): Promise<Timer> {
  if (NothingRelogio) { const t = fromNative(NothingRelogio.startTimer(Math.round(seconds), label)); emit(); return t; }
  return localTimer(startTimerState(seconds, label, now));
}
export async function pauseTimer(now = Date.now()): Promise<Timer> {
  if (NothingRelogio) { const t = fromNative(NothingRelogio.pauseTimer()); emit(); return t; }
  return localTimer(pauseTimerState(await getTimer(), now));
}
export async function resumeTimer(now = Date.now()): Promise<Timer> {
  if (NothingRelogio) { const t = fromNative(NothingRelogio.resumeTimer()); emit(); return t; }
  return localTimer(resumeTimerState(await getTimer(), now));
}
export async function addToTimer(seconds: number, now = Date.now()): Promise<Timer> {
  if (NothingRelogio) { const t = fromNative(NothingRelogio.addTimer(seconds)); emit(); return t; }
  return localTimer(addTimerState(await getTimer(), seconds * 1000, now));
}
export async function cancelTimer(): Promise<Timer> {
  if (NothingRelogio) { const t = fromNative(NothingRelogio.cancelTimer()); emit(); return t; }
  return localTimer(IDLE_TIMER);
}

/** Inicia o temporizador e devolve o texto para o FDAIE, com desfazer. */
export async function startTimerWithText(seconds: number, label = ''): Promise<CreateResult> {
  if (!(seconds > 0)) return { ok: false, text: 'Diga quanto tempo, por exemplo 10 minutos.' };
  const before = await getTimer();
  const t = await startTimer(seconds, label);
  const text = `Temporizador de ${durationText(t.totalMs / 1000)} iniciado${label ? ` (${label})` : ''}.${NothingRelogio ? '' : ` ${NO_NATIVE}`}`;
  return {
    ok: true, text, undo: async () => {
      if (before.endAt > Date.now() || before.pausedLeft > 0) {
        const left = before.endAt ? Math.max(1, Math.round((before.endAt - Date.now()) / 1000)) : Math.round(before.pausedLeft / 1000);
        await startTimer(left, before.label);
        if (!before.endAt) await pauseTimer();
      } else await cancelTimer();
    },
  };
}
