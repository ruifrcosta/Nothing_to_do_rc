// Relógio do NOTHING: regras puras dos alarmes (as mesmas de relogio/AlarmMath.kt), para a app Relógio,
// para o FDAIE e para os testes. Sem React nem módulos nativos.

/** Dias de repetição numa máscara de 7 bits: bit 0 segunda-feira, bit 6 domingo. 0: toca uma vez. */
export const ALL_DAYS = 0x7f;
export const WEEKDAYS = 0x1f;
export const WEEKEND = 0x60;
export const DAY_SHORT = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
export const DAY_NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
export const MAX_ALARMS = 60;

export type Alarm = {
  id: string;
  hour: number;
  minute: number;
  days: number;
  label: string;
  enabled: boolean;
  /** content://... do toque; vazio usa o toque de alarme do telefone; 'silencio' só vibra. */
  sound: string;
  vibrate: boolean;
  gradual: boolean;
  snoozeMin: number;
  snoozedUntil: number;
  skipAt: number;
  createdAt: number;
};

export const two = (n: number) => String(n).padStart(2, '0');
export const hhmm = (h: number, m: number) => `${two(h)}:${two(m)}`;
export const timeOf = (ms: number) => { const d = new Date(ms); return hhmm(d.getHours(), d.getMinutes()); };

/** Bit do dia da semana de uma data local (segunda 0, domingo 6). */
export const bitOf = (d: Date) => 1 << ((d.getDay() + 6) % 7);
export const repeats = (a: Pick<Alarm, 'days'>) => (a.days & ALL_DAYS) !== 0;

let seq = 0;
export function newId(now = Date.now()) {
  seq = (seq + 1) % 1000;
  return `al${now.toString(36)}${seq.toString(36)}`;
}

export function newAlarm(p: Partial<Alarm> = {}, now = Date.now()): Alarm {
  return sanitize({
    id: newId(now), hour: 7, minute: 0, days: 0, label: '', enabled: true, sound: '', vibrate: true, gradual: true,
    snoozeMin: 10, snoozedUntil: 0, skipAt: 0, createdAt: now, ...p,
  });
}

const int = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Valores dentro dos limites (dados de versões antigas ou estragados). */
export function sanitize(a: Partial<Alarm> & { id?: string }): Alarm {
  return {
    id: typeof a.id === 'string' && a.id ? a.id.slice(0, 64) : newId(),
    hour: clamp(int(a.hour, 7), 0, 23),
    minute: clamp(int(a.minute, 0), 0, 59),
    days: int(a.days, 0) & ALL_DAYS,
    label: typeof a.label === 'string' ? a.label.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60) : '',
    enabled: a.enabled !== false,
    sound: typeof a.sound === 'string' ? a.sound.slice(0, 500) : '',
    vibrate: a.vibrate !== false,
    gradual: a.gradual !== false,
    snoozeMin: clamp(int(a.snoozeMin, 10), 1, 30),
    snoozedUntil: Math.max(0, int(a.snoozedUntil, 0)),
    skipAt: Math.max(0, int(a.skipAt, 0)),
    createdAt: Math.max(0, int(a.createdAt, 0)),
  };
}

/**
 * Próxima vez que o alarme toca depois de now (exclusivo), na hora local do aparelho; null se desligado.
 * A hora que não existe (adiantar o relógio) passa para depois do salto, como no Android.
 */
export function nextTrigger(a: Alarm, now: number): number | null {
  if (!a.enabled) return null;
  if (a.snoozedUntil > now) return a.snoozedUntil;
  const base = new Date(now);
  const mask = a.days & ALL_DAYS;
  for (let i = 0; i <= 8; i++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    if (mask && !(mask & bitOf(day))) continue;
    const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), a.hour, a.minute).getTime();
    if (t <= now) continue;
    if (a.skipAt && t === a.skipAt) continue;
    return t;
  }
  return null;
}

/** O alarme ligado que toca primeiro. */
export function soonest(list: Alarm[], now: number): { alarm: Alarm; at: number } | null {
  let best: { alarm: Alarm; at: number } | null = null;
  for (const a of list) {
    const at = nextTrigger(a, now);
    if (at !== null && (!best || at < best.at)) best = { alarm: a, at };
  }
  return best;
}

/** "Todos os dias", "Dias úteis", "Fim de semana", "Uma vez" ou "seg, qua, sex". */
export function daysLabel(days: number): string {
  const m = days & ALL_DAYS;
  if (m === 0) return 'Uma vez';
  if (m === ALL_DAYS) return 'Todos os dias';
  if (m === WEEKDAYS) return 'Dias úteis';
  if (m === WEEKEND) return 'Fim de semana';
  return DAY_NAMES.filter((_, i) => m & (1 << i)).map((n) => n.slice(0, 3)).join(', ');
}

export const toggleDay = (days: number, i: number) => (days ^ (1 << i)) & ALL_DAYS;

/** "Toca daqui a 7 h 5 min", "daqui a 3 min", "daqui a menos de um minuto". */
export function untilText(at: number, now: number): string {
  const min = Math.ceil((at - now) / 60000);
  if (min <= 1) return 'daqui a menos de um minuto';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  const parts: string[] = [];
  if (d) parts.push(`${d} ${d === 1 ? 'dia' : 'dias'}`);
  if (h) parts.push(`${h} h`);
  if (m && !d) parts.push(`${m} min`);
  return `daqui a ${parts.join(' e ')}`;
}

/** Texto de cada alarme na lista: dias e, se ligado, quando toca. */
export function alarmSubtitle(a: Alarm, now: number): string {
  const at = nextTrigger(a, now);
  const base = a.label ? `${a.label}, ${daysLabel(a.days).toLowerCase()}` : daysLabel(a.days);
  if (at === null) return base;
  if (a.snoozedUntil > now) return `${base}. Adiado até às ${timeOf(a.snoozedUntil)}`;
  if (a.skipAt) return `${base}. Salta a próxima, toca ${untilText(at, now)}`;
  return `${base}. Toca ${untilText(at, now)}`;
}

/** Lista ordenada por hora do dia (como nos relógios), com os ligados e desligados juntos. */
export const byTime = (list: Alarm[]) => [...list].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute) || a.createdAt - b.createdAt);

/** Já há um alarme ligado à mesma hora e nos mesmos dias? (o FDAIE não cria um repetido) */
export function duplicateOf(list: Alarm[], a: Pick<Alarm, 'hour' | 'minute' | 'days'>): Alarm | null {
  return list.find((x) => x.enabled && x.hour === a.hour && x.minute === a.minute && (x.days & ALL_DAYS) === (a.days & ALL_DAYS)) ?? null;
}

/**
 * Lê uma hora escrita: "7", "7:30", "07h30", "19.05", "7 e meia", "7 da tarde", "meio-dia", "meia-noite".
 * Devolve minutos desde a meia-noite ou null.
 */
export function parseTime(text: string): number | null {
  const t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (/^meio[- ]dia$/.test(t)) return 12 * 60;
  if (/^meia[- ]noite$/.test(t)) return 0;
  const m = /^(\d{1,2})(?:\s*(?:[:h.]\s*(\d{2})|\s+e\s+(meia|um quarto|quarto|\d{1,2})))?\s*h?(?:\s+(?:da|de)\s+(manha|tarde|noite|madrugada))?$/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  let min = m[2] ? Number(m[2]) : 0;
  if (m[3]) min = m[3] === 'meia' ? 30 : m[3].includes('quarto') ? 15 : Number(m[3]);
  if (h > 23 || min > 59) return null;
  const part = m[4];
  if ((part === 'tarde' || part === 'noite') && h < 12) h += 12;
  if (part === 'noite' && h === 24) h = 0;
  if ((part === 'manha' || part === 'madrugada') && h === 12) h = 0;
  return h * 60 + min;
}

/** Lê dias escritos: "todos os dias", "dias uteis", "fim de semana", "segunda e quarta". */
export function parseDays(text: string): number {
  const t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/todos os dias|diariamente|sempre/.test(t)) return ALL_DAYS;
  if (/dias uteis|semana de trabalho|segunda a sexta/.test(t)) return WEEKDAYS;
  if (/fim de semana|fins de semana/.test(t)) return WEEKEND;
  const keys = ['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo'];
  let m = 0;
  keys.forEach((k, i) => { if (new RegExp(`\\b${k}`).test(t)) m |= 1 << i; });
  return m;
}

// ------------------------------------------------------------------ temporizador

export type Timer = { totalMs: number; endAt: number; pausedLeft: number; label: string };
export const IDLE_TIMER: Timer = { totalMs: 0, endAt: 0, pausedLeft: 0, label: '' };
export const TIMER_MAX_MS = 24 * 3600_000 - 1000;

export const timerRunning = (t: Timer) => t.endAt > 0;
export const timerPaused = (t: Timer) => t.endAt === 0 && t.pausedLeft > 0;
export const timerLeft = (t: Timer, now: number) => (timerRunning(t) ? Math.max(0, t.endAt - now) : timerPaused(t) ? t.pausedLeft : 0);

export function startTimerState(seconds: number, label: string, now: number): Timer {
  const ms = clamp(Math.round(seconds) * 1000, 1000, TIMER_MAX_MS);
  return { totalMs: ms, endAt: now + ms, pausedLeft: 0, label: label.trim().slice(0, 60) };
}
export const pauseTimerState = (t: Timer, now: number): Timer => (timerRunning(t) ? { ...t, endAt: 0, pausedLeft: Math.max(1, timerLeft(t, now)) } : t);
export const resumeTimerState = (t: Timer, now: number): Timer => (timerPaused(t) ? { ...t, endAt: now + t.pausedLeft, pausedLeft: 0 } : t);
export function addTimerState(t: Timer, ms: number, now: number): Timer {
  if (timerRunning(t)) return { ...t, endAt: Math.min(t.endAt + ms, now + TIMER_MAX_MS), totalMs: t.totalMs + ms };
  if (timerPaused(t)) return { ...t, pausedLeft: Math.min(t.pausedLeft + ms, TIMER_MAX_MS), totalMs: t.totalMs + ms };
  return t;
}

/** 1:05:09, 4:07 ou 0:09 (arredonda para cima: nunca mostra 0:00 antes do fim). */
export function fmtLeft(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h ? `${h}:${two(m)}:${two(ss)}` : `${m}:${two(ss)}`;
}

/** "10 minutos", "1 hora e 30 minutos", "45 segundos". */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} ${h === 1 ? 'hora' : 'horas'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'minuto' : 'minutos'}`);
  if (ss || !parts.length) parts.push(`${ss} ${ss === 1 ? 'segundo' : 'segundos'}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}` : parts[0];
}

/** Lê uma duração: "10 min", "1h30", "90 s", "1 hora e meia", "2 horas e 15 minutos". Devolve segundos ou null. */
export function parseDuration(text: string): number | null {
  const t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const hm = /^(\d{1,2})\s*h\s*(\d{1,2})$/.exec(t);
  if (hm) return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
  let total = 0;
  let found = false;
  const re = /(\d{1,4}(?:[.,]\d+)?)\s*(horas?|h|minutos?|min|m|segundos?|seg|s)\b/g;
  for (const m of t.matchAll(re)) {
    const n = Number(m[1].replace(',', '.'));
    const u = m[2];
    total += u.startsWith('h') ? n * 3600 : u.startsWith('s') ? n : n * 60;
    found = true;
  }
  if (/\be meia\b/.test(t) && found) total += /hora/.test(t) ? 1800 : 30;
  if (!found) return null;
  const s = Math.round(total);
  return s > 0 && s * 1000 <= TIMER_MAX_MS ? s : null;
}
