/*
 * Dates, times, numbers and money in the chosen language, with Intl (Hermes ships DateTimeFormat and NumberFormat
 * on Android). Every function takes an optional language so tests and the agent's prompt can ask for a given one.
 *
 * Portuguese follows the spelling before the 1990 agreement: month names take a capital letter ("1 de Janeiro"),
 * week days stay in lower case. Intl writes months in lower case, so capitalMonths() fixes them.
 * Money is the kwanza (AOA, symbol Kz): "1 234,50 Kz" in Portuguese, "Kz 1,234.50" in English.
 */
import { getLanguage, getLocaleTag, type Language } from './engine';

const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS_PT = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Month names with a capital letter, whole words only ("março" but not "marçone"). */
export function capitalMonths(text: string): string {
  const words = [...MONTHS_PT, ...MONTHS_SHORT_PT].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(^|[^\\p{L}])(${words.join('|')})(?=[^\\p{L}]|$)`, 'gu');
  return text.replace(re, (_all, pre: string, m: string) => pre + cap(m));
}

const dtfCache = new Map<string, Intl.DateTimeFormat | null>();
function dtf(lang: Language, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat | null {
  const k = `${lang}|${JSON.stringify(opts)}`;
  let f = dtfCache.get(k);
  if (f === undefined) {
    try { f = new Intl.DateTimeFormat(getLocaleTag(lang), opts); } catch { f = null; }
    dtfCache.set(k, f);
  }
  return f;
}

const two = (n: number) => String(n).padStart(2, '0');

/** Without Intl: the same shapes by hand, so the screens never show an empty date. */
function fallbackDate(d: Date, opts: Intl.DateTimeFormatOptions, lang: Language): string {
  const months = lang === 'en' ? MONTHS_EN : MONTHS_PT.map(cap);
  const days = lang === 'en' ? WEEKDAYS_EN : WEEKDAYS_PT;
  const parts: string[] = [];
  if (opts.weekday) parts.push(opts.weekday === 'long' ? days[d.getDay()] : days[d.getDay()].slice(0, 3));
  const dm = [opts.day ? String(d.getDate()) : '', opts.month ? (opts.month === 'long' ? months[d.getMonth()] : opts.month === 'short' ? months[d.getMonth()].slice(0, 3) : two(d.getMonth() + 1)) : '', opts.year ? String(d.getFullYear()) : ''].filter(Boolean);
  if (dm.length) parts.push(lang === 'en' || opts.month === 'numeric' || opts.month === '2-digit' ? dm.join(opts.month === 'long' || opts.month === 'short' ? ' ' : '/') : dm.join(' de '));
  if (opts.hour) parts.push(`${two(d.getHours())}:${two(d.getMinutes())}`);
  return parts.join(', ');
}

export type DateStyle = 'full' | 'long' | 'medium' | 'short';

/** A date with Intl options, in the chosen language. */
export function formatDate(date: Date | number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }, lang: Language = getLanguage()): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  const f = dtf(lang, opts);
  let out: string;
  try { out = f ? f.format(d) : fallbackDate(d, opts, lang); } catch { out = fallbackDate(d, opts, lang); }
  return lang === 'pt' ? capitalMonths(out) : out;
}

/** Hours and minutes, 24-hour clock in both languages ("13:05"). */
export function formatTime(date: Date | number, lang: Language = getLanguage()): string {
  return formatDate(date, { hour: '2-digit', minute: '2-digit', hour12: false }, lang);
}

/** Date and time ("1 de Janeiro, 13:05"; "1 January, 13:05"). */
export function formatDateTime(date: Date | number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }, lang: Language = getLanguage()): string {
  return formatDate(date, opts, lang);
}

/** Week day, day and month with a capital first letter, as the home screen and the widgets show it. */
export function formatLongDay(date: Date | number, lang: Language = getLanguage()): string {
  return cap(formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' }, lang));
}

const nfCache = new Map<string, Intl.NumberFormat | null>();
function nf(lang: Language, opts: Intl.NumberFormatOptions): Intl.NumberFormat | null {
  const k = `${lang}|${JSON.stringify(opts)}`;
  let f = nfCache.get(k);
  if (f === undefined) {
    try { f = new Intl.NumberFormat(getLocaleTag(lang), opts); } catch { f = null; }
    nfCache.set(k, f);
  }
  return f;
}

/** Thousands with a space in Portuguese and a comma in English; decimals with a comma in Portuguese. */
function fallbackNumber(n: number, digits: number, lang: Language): string {
  const [int, dec] = Math.abs(n).toFixed(digits).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'en' ? ',' : '\u00a0');
  return `${n < 0 ? '-' : ''}${grouped}${dec ? (lang === 'en' ? '.' : ',') + dec : ''}`;
}

export function formatNumber(n: number, opts: Intl.NumberFormatOptions = {}, lang: Language = getLanguage()): string {
  if (!Number.isFinite(n)) return '';
  const f = nf(lang, opts);
  try { if (f) return f.format(n); } catch {}
  return fallbackNumber(n, opts.maximumFractionDigits ?? (Number.isInteger(n) ? 0 : 2), lang);
}

/** Percentage from a fraction (0.42 gives "42 %" in Portuguese, "42%" in English). */
export function formatPercent(fraction: number, digits = 0, lang: Language = getLanguage()): string {
  return formatNumber(fraction, { style: 'percent', maximumFractionDigits: digits, minimumFractionDigits: digits }, lang);
}

/**
 * Money. Kwanza by default, with the symbol Kz where Intl knows it (narrowSymbol) and by hand where it does not.
 * digits: decimal places (2 by default; 0 for round prices).
 */
export function formatCurrency(value: number, currency = 'AOA', digits = 2, lang: Language = getLanguage()): string {
  if (!Number.isFinite(value)) return '';
  const opts: Intl.NumberFormatOptions = { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits };
  const f = nf(lang, opts);
  try { if (f) return f.format(value).replace(/\u202f/g, '\u00a0'); } catch {}
  const num = fallbackNumber(value, digits, lang);
  const sym = currency === 'AOA' ? 'Kz' : currency;
  return lang === 'en' ? `${sym}\u00a0${num}` : `${num}\u00a0${sym}`;
}

/** List with "e" or "and" before the last item ("a, b e c"). */
export function formatList(items: string[], lang: Language = getLanguage()): string {
  const xs = items.filter(Boolean);
  if (xs.length <= 1) return xs[0] ?? '';
  const and = lang === 'en' ? 'and' : 'e';
  return `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`;
}

/**
 * How long ago, in short words ("agora", "há 5 min", "há 3 h"; "now", "5 min ago", "3 h ago"), then the date.
 * Written by hand because Hermes has no Intl.RelativeTimeFormat.
 */
export function formatAgo(at: number, now = Date.now(), lang: Language = getLanguage()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return lang === 'en' ? 'now' : 'agora';
  const m = Math.floor(s / 60);
  if (m < 60) return lang === 'en' ? `${m} min ago` : `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return lang === 'en' ? `${h} h ago` : `há ${h} h`;
  return formatDate(at, { day: 'numeric', month: 'short' }, lang);
}
