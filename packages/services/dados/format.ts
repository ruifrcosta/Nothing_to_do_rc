/*
 * Números, unidades e datas em português, para o texto dos dados (vírgula decimal, espaço nos milhares).
 * Funções puras, usadas pelo motor de leituras e pelo ecrã Dados.
 */

export const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const WEEKDAYS_PLURAL = ['aos domingos', 'às segundas-feiras', 'às terças-feiras', 'às quartas-feiras', 'às quintas-feiras', 'às sextas-feiras', 'aos sábados'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const weekdayPlural = (wd: number) => WEEKDAYS_PLURAL[wd] ?? '';

/** Número com vírgula decimal e espaço nos milhares. Casas decimais conforme o tamanho, sem ",0" no fim. */
export function fmtNumber(v: number, decimals?: number): string {
  if (!Number.isFinite(v)) return 'sem valor';
  const a = Math.abs(v);
  const d = decimals ?? (a >= 100 ? 0 : a >= 10 ? 1 : 2);
  let s = v.toFixed(d);
  if (d > 0) s = s.replace(/\.?0+$/, '');
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  const [int, frac] = s.split('.');
  const grouped = int.length > 4 ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : int;
  const out = `${neg ? '-' : ''}${grouped}${frac ? `,${frac}` : ''}`;
  return out === '-0' ? '0' : out;
}

/** Valor com unidade: "7,5 h", "8 500 passos", "3,2 em 5", "45 min". */
export function fmtValue(v: number, unit: string, decimals?: number): string {
  const n = fmtNumber(v, decimals);
  if (!unit) return n;
  if (unit === '1-5') return `${n} em 5`;
  if (unit === '%') return `${n}%`;
  return `${n} ${unit}`;
}

/** Percentagem inteira: "42%". */
export const fmtPct = (p: number) => `${Math.round(p * 100)}%`;

/** "29 de dezembro". */
export function fmtDate(t: number): string {
  const d = new Date(t);
  return `${d.getDate()} de ${MONTHS[d.getMonth()]}`;
}

/** "hoje", "ontem" ou "a 29 de dezembro", em relação a now. */
export function fmtWhen(t: number, now: number): string {
  const a = new Date(t), b = new Date(now);
  const da = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const db = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  const diff = Math.round((db - da) / 86400000);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'ontem';
  return `a ${fmtDate(t)}`;
}

/** Texto com a primeira letra maiúscula. */
export const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Valor para CSV: ponto decimal, aspas quando é preciso. */
export function csvCell(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : '';
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
