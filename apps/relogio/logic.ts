import { fold } from '@nothing/core/texto';
// Relógio do NOTHING, lógica pura dos ecrãs: cronómetro com voltas, relógio mundial e atalhos do temporizador.
// As regras dos alarmes e do temporizador estão em @nothing/services/relogio/logic (partilhadas com o FDAIE).

const two = (n: number) => String(n).padStart(2, '0');

// ------------------------------------------------------------------ cronómetro

export type Stopwatch = { running: boolean; startedAt: number; accumulated: number; laps: number[] };
export const IDLE_STOPWATCH: Stopwatch = { running: false, startedAt: 0, accumulated: 0, laps: [] };
export const MAX_LAPS = 99;

export const elapsed = (s: Stopwatch, now: number) => s.accumulated + (s.running ? Math.max(0, now - s.startedAt) : 0);
export const startSw = (s: Stopwatch, now: number): Stopwatch => (s.running ? s : { ...s, running: true, startedAt: now });
export const pauseSw = (s: Stopwatch, now: number): Stopwatch => (s.running ? { ...s, running: false, accumulated: elapsed(s, now), startedAt: 0 } : s);
export const resetSw = (): Stopwatch => ({ ...IDLE_STOPWATCH, laps: [] });
/** Marca uma volta (tempo total no momento); no máximo MAX_LAPS. */
export function lapSw(s: Stopwatch, now: number): Stopwatch {
  if (!s.running || s.laps.length >= MAX_LAPS) return s;
  return { ...s, laps: [...s.laps, elapsed(s, now)] };
}

/** Dados guardados de versões antigas ou estragados. */
export function cleanStopwatch(raw: unknown): Stopwatch {
  const r = raw && typeof raw === 'object' ? (raw as Partial<Stopwatch>) : {};
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  const laps = Array.isArray(r.laps) ? r.laps.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0).slice(0, MAX_LAPS) : [];
  return { running: r.running === true && num(r.startedAt) > 0, startedAt: num(r.startedAt), accumulated: num(r.accumulated), laps };
}

export type Lap = { n: number; split: number; total: number; best: boolean; worst: boolean };

/** Voltas com o tempo de cada uma, a mais rápida e a mais lenta (só com três ou mais voltas). Mais recente primeiro. */
export function lapRows(laps: number[]): Lap[] {
  const splits = laps.map((t, i) => t - (i ? laps[i - 1] : 0));
  const marks = splits.length >= 3;
  const min = Math.min(...splits);
  const max = Math.max(...splits);
  return splits.map((split, i) => ({ n: i + 1, split, total: laps[i], best: marks && split === min, worst: marks && split === max })).reverse();
}

/** 0:04,27 / 12:04,27 / 1:02:04,2 (centésimos até uma hora, décimas depois). */
export function fmtStopwatch(ms: number): string {
  const t = Math.max(0, Math.floor(ms));
  const h = Math.floor(t / 3600000);
  const m = Math.floor((t % 3600000) / 60000);
  const s = Math.floor((t % 60000) / 1000);
  if (h) return `${h}:${two(m)}:${two(s)},${Math.floor((t % 1000) / 100)}`;
  return `${m}:${two(s)},${two(Math.floor((t % 1000) / 10))}`;
}

// ------------------------------------------------------------------ temporizador

/** Atalhos do temporizador, em minutos. */
export const TIMER_PRESETS = [1, 3, 5, 10, 15, 20, 30, 45, 60];

/** Lê o que a pessoa escreveu no temporizador: "90" (minutos), "4:30" (min:seg), "1:15:00" (h:min:seg). */
export function parseTimerInput(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (/^\d{1,4}$/.test(t)) { const m = Number(t); return m > 0 && m < 1440 ? m * 60 : null; }
  const p = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(t);
  if (!p) return null;
  const [a, b, c] = [Number(p[1]), Number(p[2]), p[3] !== undefined ? Number(p[3]) : null];
  if (c === null) return b < 60 && a * 60 + b > 0 ? a * 60 + b : null;
  return b < 60 && c < 60 && a < 24 && a * 3600 + b * 60 + c > 0 ? a * 3600 + b * 60 + c : null;
}

// ------------------------------------------------------------------ relógio mundial

export type City = { id: string; name: string; zone: string; country: string };

/** Cidades com o fuso IANA. Primeiro as dos países de língua portuguesa. */
export const CITIES: City[] = [
  { id: 'luanda', name: 'Luanda', zone: 'Africa/Luanda', country: 'Angola' },
  { id: 'lisboa', name: 'Lisboa', zone: 'Europe/Lisbon', country: 'Portugal' },
  { id: 'funchal', name: 'Funchal', zone: 'Atlantic/Madeira', country: 'Portugal' },
  { id: 'pdelgada', name: 'Ponta Delgada', zone: 'Atlantic/Azores', country: 'Portugal' },
  { id: 'maputo', name: 'Maputo', zone: 'Africa/Maputo', country: 'Moçambique' },
  { id: 'saopaulo', name: 'São Paulo', zone: 'America/Sao_Paulo', country: 'Brasil' },
  { id: 'manaus', name: 'Manaus', zone: 'America/Manaus', country: 'Brasil' },
  { id: 'praia', name: 'Praia', zone: 'Atlantic/Cape_Verde', country: 'Cabo Verde' },
  { id: 'bissau', name: 'Bissau', zone: 'Africa/Bissau', country: 'Guiné-Bissau' },
  { id: 'saotome', name: 'São Tomé', zone: 'Africa/Sao_Tome', country: 'São Tomé e Príncipe' },
  { id: 'dili', name: 'Díli', zone: 'Asia/Dili', country: 'Timor-Leste' },
  { id: 'macau', name: 'Macau', zone: 'Asia/Macau', country: 'China' },
  { id: 'kinshasa', name: 'Kinshasa', zone: 'Africa/Kinshasa', country: 'RD Congo' },
  { id: 'lubumbashi', name: 'Lubumbashi', zone: 'Africa/Lubumbashi', country: 'RD Congo' },
  { id: 'windhoek', name: 'Windhoek', zone: 'Africa/Windhoek', country: 'Namíbia' },
  { id: 'joanesburgo', name: 'Joanesburgo', zone: 'Africa/Johannesburg', country: 'África do Sul' },
  { id: 'lagos', name: 'Lagos', zone: 'Africa/Lagos', country: 'Nigéria' },
  { id: 'nairobi', name: 'Nairobi', zone: 'Africa/Nairobi', country: 'Quénia' },
  { id: 'cairo', name: 'Cairo', zone: 'Africa/Cairo', country: 'Egipto' },
  { id: 'londres', name: 'Londres', zone: 'Europe/London', country: 'Reino Unido' },
  { id: 'paris', name: 'Paris', zone: 'Europe/Paris', country: 'França' },
  { id: 'madrid', name: 'Madrid', zone: 'Europe/Madrid', country: 'Espanha' },
  { id: 'berlim', name: 'Berlim', zone: 'Europe/Berlin', country: 'Alemanha' },
  { id: 'roma', name: 'Roma', zone: 'Europe/Rome', country: 'Itália' },
  { id: 'moscovo', name: 'Moscovo', zone: 'Europe/Moscow', country: 'Rússia' },
  { id: 'dubai', name: 'Dubai', zone: 'Asia/Dubai', country: 'Emirados Árabes Unidos' },
  { id: 'mumbai', name: 'Bombaim', zone: 'Asia/Kolkata', country: 'Índia' },
  { id: 'pequim', name: 'Pequim', zone: 'Asia/Shanghai', country: 'China' },
  { id: 'hongkong', name: 'Hong Kong', zone: 'Asia/Hong_Kong', country: 'China' },
  { id: 'toquio', name: 'Tóquio', zone: 'Asia/Tokyo', country: 'Japão' },
  { id: 'seul', name: 'Seul', zone: 'Asia/Seoul', country: 'Coreia do Sul' },
  { id: 'sydney', name: 'Sydney', zone: 'Australia/Sydney', country: 'Austrália' },
  { id: 'auckland', name: 'Auckland', zone: 'Pacific/Auckland', country: 'Nova Zelândia' },
  { id: 'novaiorque', name: 'Nova Iorque', zone: 'America/New_York', country: 'Estados Unidos' },
  { id: 'toronto', name: 'Toronto', zone: 'America/Toronto', country: 'Canadá' },
  { id: 'chicago', name: 'Chicago', zone: 'America/Chicago', country: 'Estados Unidos' },
  { id: 'losangeles', name: 'Los Angeles', zone: 'America/Los_Angeles', country: 'Estados Unidos' },
  { id: 'mexico', name: 'Cidade do México', zone: 'America/Mexico_City', country: 'México' },
  { id: 'havana', name: 'Havana', zone: 'America/Havana', country: 'Cuba' },
  { id: 'bogota', name: 'Bogotá', zone: 'America/Bogota', country: 'Colômbia' },
  { id: 'lima', name: 'Lima', zone: 'America/Lima', country: 'Peru' },
  { id: 'santiago', name: 'Santiago', zone: 'America/Santiago', country: 'Chile' },
  { id: 'buenosaires', name: 'Buenos Aires', zone: 'America/Argentina/Buenos_Aires', country: 'Argentina' },
  { id: 'honolulu', name: 'Honolulu', zone: 'Pacific/Honolulu', country: 'Estados Unidos' },
];
export const DEFAULT_CITIES = ['lisboa', 'saopaulo', 'maputo', 'londres'];

export const findCities = (q: string) => { const f = fold(q.trim()); return f ? CITIES.filter((c) => fold(`${c.name} ${c.country}`).includes(f)) : CITIES; };

/** Hora de parede no fuso (ano, mês, dia, hora, minuto); null se o motor de JavaScript não conhecer o fuso. */
export function wallClock(ms: number, zone: string): { y: number; mo: number; d: number; h: number; mi: number } | null {
  try {
    const f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const get = (t: string) => Number(f.formatToParts(new Date(ms)).find((p) => p.type === t)?.value);
    const out = { y: get('year'), mo: get('month'), d: get('day'), h: get('hour') % 24, mi: get('minute') };
    return Object.values(out).every((v) => Number.isFinite(v)) ? out : null;
  } catch {
    return null;
  }
}

/** Diferença do fuso para UTC, em minutos (Lisboa no Verão: 60). */
export function zoneOffset(ms: number, zone: string): number | null {
  const w = wallClock(ms, zone);
  if (!w) return null;
  const asUtc = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi);
  return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
}

/** "Mesma hora", "+1 h", "-3 h", "+5 h 30 min" em relação à hora local. */
export function diffLabel(minutes: number): string {
  if (minutes === 0) return 'Mesma hora';
  const sign = minutes > 0 ? '+' : '-';
  const a = Math.abs(minutes);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `${sign}${h ? `${h} h` : ''}${h && m ? ' ' : ''}${m ? `${m} min` : ''}`;
}

/** Linha de uma cidade: hora, se é hoje, amanhã ou ontem, e a diferença. */
export function cityLine(c: City, now: number, localOffset: number): { time: string; day: string; diff: string } | null {
  const w = wallClock(now, c.zone);
  const off = zoneOffset(now, c.zone);
  if (!w || off === null) return null;
  const local = new Date(now);
  const dayDelta = Math.round((Date.UTC(w.y, w.mo - 1, w.d) - Date.UTC(local.getFullYear(), local.getMonth(), local.getDate())) / 86400000);
  const day = dayDelta === 0 ? 'Hoje' : dayDelta > 0 ? 'Amanhã' : 'Ontem';
  return { time: `${two(w.h)}:${two(w.mi)}`, day, diff: diffLabel(off - localOffset) };
}

/** Fuso local do aparelho, em minutos para UTC. */
export const localOffset = (now: number) => -new Date(now).getTimezoneOffset();

// ------------------------------------------------------------------ voltas, temporizadores recentes e sesta
// Ideias do Fossify Clock (ordenar voltas, temporizadores à mão) e dos relógios do telefone; código próprio.

/** Ordem das voltas: mais recente primeiro (como chegam de lapRows), mais antiga primeiro ou da mais rápida à mais lenta. */
export type LapOrder = 'recentes' | 'antigas' | 'rapidas';
export const LAP_ORDER_LABEL: Record<LapOrder, string> = { recentes: 'Mais recentes', antigas: 'Pela ordem', rapidas: 'Mais rápidas' };
export function sortLaps(rows: Lap[], order: LapOrder): Lap[] {
  if (order === 'antigas') return [...rows].sort((a, b) => a.n - b.n);
  if (order === 'rapidas') return [...rows].sort((a, b) => a.split - b.split || a.n - b.n);
  return [...rows].sort((a, b) => b.n - a.n);
}
export const nextLapOrder = (o: LapOrder): LapOrder => (o === 'recentes' ? 'antigas' : o === 'antigas' ? 'rapidas' : 'recentes');

/** Texto das voltas para partilhar, pela ordem em que foram feitas. */
export function lapsText(laps: number[], total: number): string {
  const rows = sortLaps(lapRows(laps), 'antigas');
  const lines = rows.map((r) => `Volta ${r.n}: ${fmtStopwatch(r.split)} (total ${fmtStopwatch(r.total)})${r.best ? ', a mais rápida' : r.worst ? ', a mais lenta' : ''}`);
  return [`Cronómetro: ${fmtStopwatch(total)}`, ...lines].join('\n');
}

/** Temporizador já usado: segundos e nome, para voltar a começar num toque. */
export type RecentTimer = { seconds: number; label: string };
export const MAX_RECENT_TIMERS = 6;

/** Junta um temporizador aos recentes: o mais novo primeiro, sem repetir o mesmo tempo com o mesmo nome. */
export function rememberTimer(list: RecentTimer[], t: RecentTimer): RecentTimer[] {
  const label = t.label.trim().slice(0, 40);
  if (!(t.seconds > 0)) return list;
  const key = (x: RecentTimer) => `${x.seconds}|${x.label.trim().toLowerCase()}`;
  const item = { seconds: Math.round(t.seconds), label };
  return [item, ...list.filter((x) => key(x) !== key(item))].slice(0, MAX_RECENT_TIMERS);
}

/** Limpa o que veio do armazenamento. */
export function cleanRecentTimers(v: unknown): RecentTimer[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => x && typeof x.seconds === 'number' && x.seconds > 0 && typeof x.label === 'string').slice(0, MAX_RECENT_TIMERS) as RecentTimer[];
}

/** 90 dá "1 min 30 s", 600 dá "10 min", 3900 dá "1 h 5 min". */
export function shortDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : '', r ? `${r} s` : ''].filter(Boolean).join(' ') || '0 s';
}

/** Alarme para daqui a n minutos (sesta): hora e minuto locais, arredondados ao minuto seguinte. */
export function napAt(now: number, minutes: number): { hour: number; minute: number } {
  const d = new Date(Math.ceil((now + minutes * 60000) / 60000) * 60000);
  return { hour: d.getHours(), minute: d.getMinutes() };
}
export const NAP_PRESETS = [15, 20, 30, 45, 60, 90];
