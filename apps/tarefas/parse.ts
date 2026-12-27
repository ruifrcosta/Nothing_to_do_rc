// Leitura de frases em português para a barra rápida das Tarefas.
// "amanhã às 9 ligar ao banco", "todas as segundas regar as plantas !alta #casa".
// Lógica pura (sem React nem módulos nativos) para poder ser testada.
import { addDays, addMonths, isoOf, parseISO } from '@nothing/services/productivity/shared';
import type { Priority, Remind, Repeat, TaskList } from './store';

export type QuickToken = { kind: 'date' | 'time' | 'repeat' | 'priority' | 'tag' | 'list'; label: string };
export type QuickParse = {
  title: string;
  due: string | null;
  time: string | null;
  repeat: Repeat;
  priority: Priority;
  tags: string[];
  listId: string | null;
  remind: Remind;
  tokens: QuickToken[];
};

const END = '(?=\\s|[,.;!?]|$)';
const pad = (n: number) => String(n).padStart(2, '0');
/** Minúsculas e sem acentos, para comparar nomes. */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const WEEKDAY: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const WD = '(segunda|ter[cç]a|quarta|quinta|sexta|s[áa]bado|domingo)';
const WD_PLURAL = '(segundas|ter[cç]as|quartas|quintas|sextas|s[áa]bados|domingos)';
const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTH_RE = '(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)';
const NUM_WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15 };
const DIA_LABEL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const REPEAT_TEXT: Record<Repeat, string> = { none: '', daily: 'todos os dias', weekdays: 'dias úteis', weekly: 'todas as semanas', monthly: 'todos os meses', yearly: 'todos os anos' };

const wdIndex = (w: string) => WEEKDAY[fold(w).replace(/s$/, '').replace(/-feiras?$/, '')] ?? -1;
/** Próximo dia da semana a partir de hoje (incluído ou não). */
function nextWeekday(today: string, wd: number, includeToday: boolean) {
  const cur = parseISO(today).getDay();
  let diff = (wd - cur + 7) % 7;
  if (diff === 0 && !includeToday) diff = 7;
  return addDays(today, diff);
}
function validDate(y: number, m: number, d: number) {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? isoOf(dt) : null;
}
/** Dia e mês sem ano: este ano, ou o próximo se já passou. */
function dayMonth(today: string, d: number, m: number, y?: number) {
  const ty = parseISO(today).getFullYear();
  if (y) return validDate(y < 100 ? 2000 + y : y, m, d);
  const iso = validDate(ty, m, d);
  if (iso && iso < today) return validDate(ty + 1, m, d);
  return iso;
}
const num = (s: string) => (/^\d+$/.test(s) ? parseInt(s, 10) : NUM_WORDS[fold(s)] ?? NaN);

/**
 * Lê data, hora, repetição, prioridade (!alta, !média, !baixa, !1 a !3), etiquetas (#casa)
 * e lista (#trabalho, quando há uma lista com esse nome) e devolve o resto como título.
 */
export function parseQuick(input: string, lists: TaskList[] = [], now: Date = new Date()): QuickParse {
  const today = isoOf(now);
  let s = ` ${input.replace(/\s+/g, ' ').trim()} `;
  const tokens: QuickToken[] = [];
  let due: string | null = null;
  let time: string | null = null;
  let repeat: Repeat = 'none';
  let priority: Priority = 0;
  const tags: string[] = [];
  let listId: string | null = null;

  /** Procura a expressão (com espaço antes) e, se encontrar, tira-a do texto. */
  const take = (src: string): RegExpExecArray | null => {
    const re = new RegExp(`\\s${src}${END}`, 'i');
    const m = re.exec(s);
    if (!m) return null;
    s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
    return m;
  };

  // Repetição.
  if (take('(?:todos\\s+os\\s+)?dias\\s+[úu]teis')) repeat = 'weekdays';
  else if (take('(?:todos\\s+os\\s+dias|diariamente|cada\\s+dia)')) repeat = 'daily';
  else if (take('(?:todas\\s+as\\s+semanas|semanalmente|cada\\s+semana)')) repeat = 'weekly';
  else if (take('(?:todos\\s+os\\s+meses|mensalmente|cada\\s+m[êe]s)')) repeat = 'monthly';
  else if (take('(?:todos\\s+os\\s+anos|anualmente|cada\\s+ano)')) repeat = 'yearly';
  else {
    const m = take(`(?:tod[oa]s\\s+[oa]s|[àa]s|aos|cada)\\s+${WD_PLURAL}(?:-feiras)?`) ?? take(`cada\\s+${WD}(?:-feira)?`);
    const wd = m ? wdIndex(m[1]) : -1;
    if (wd >= 0) {
      repeat = 'weekly';
      due = nextWeekday(today, wd, true);
      tokens.push({ kind: 'repeat', label: wd === 0 || wd === 6 ? `todos os ${DIA_LABEL[wd]}s` : `todas as ${DIA_LABEL[wd]}s` });
    }
  }
  if (repeat !== 'none' && !tokens.length) tokens.push({ kind: 'repeat', label: REPEAT_TEXT[repeat] });

  // Hora: grupo 1 horas, grupo 2 minutos, grupo 3 parte do dia.
  const PART = '(?:\\s+da\\s+(manh[ãa]|tarde|noite|madrugada))?';
  const tm = take(`(?:ao\\s+|[àa]\\s+)?(meio-dia|meia-noite)`);
  if (tm) time = fold(tm[1]) === 'meio-dia' ? '12:00' : '00:00';
  else {
    const m = take(`às\\s+(\\d{1,2})(?:[:h.](\\d{2}))?h?(?:\\s+horas?)?${PART}`)
      ?? take(`(?:as\\s+)?(\\d{1,2})(?:[:h](\\d{2})|h|\\s+horas?)${PART}`);
    if (m) {
      let h = parseInt(m[1], 10);
      const mi = m[2] ? parseInt(m[2], 10) : 0;
      const part = m[3] ? fold(m[3]) : '';
      if ((part === 'tarde' || part === 'noite') && h < 12) h += 12;
      if (part === 'madrugada' && h === 12) h = 0;
      if (h < 24 && mi < 60) time = `${pad(h)}:${pad(mi)}`;
    }
  }
  if (!time) {
    const p = take('(?:de\\s+|[àa]\\s+|pela\\s+)(manh[ãa]|tarde|noite)');
    if (p) { const part = fold(p[1]); time = part === 'manha' ? '09:00' : part === 'tarde' ? '15:00' : '20:00'; }
  }
  if (time) tokens.push({ kind: 'time', label: time });

  // Data.
  if (!due) {
    let m: RegExpExecArray | null;
    if (take('depois\\s+de\\s+amanh[ãa]')) due = addDays(today, 2);
    else if (take('(?:para\\s+)?amanh[ãa]')) due = addDays(today, 1);
    else if (take('(?:para\\s+)?hoje')) due = today;
    else if (take('(?:(?:na\\s+)?pr[óo]xima\\s+semana|semana\\s+que\\s+vem|para\\s+a\\s+semana)')) due = nextWeekday(today, 1, false);
    else if (take('(?:neste\\s+|este\\s+|no\\s+)?fim\\s+de\\s+semana')) due = nextWeekday(today, 6, true);
    else if ((m = take('(?:daqui\\s+a|em|dentro\\s+de)\\s+(\\d{1,3}|uma?|dois|duas|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|quinze)\\s+(dias?|semanas?|m[êe]s(?:es)?)'))) {
      const n = num(m[1]);
      const unit = fold(m[2]);
      if (Number.isFinite(n)) due = unit.startsWith('dia') ? addDays(today, n) : unit.startsWith('semana') ? addDays(today, n * 7) : addMonths(today, n);
    } else if ((m = take(`(?:(?:na|no|nesta|neste|esta|este)\\s+)?(pr[óo]xim[oa]\\s+)?${WD}(?:-feira)?`))) {
      const wd = wdIndex(m[2]);
      if (wd >= 0) due = nextWeekday(today, wd, false);
    } else if ((m = take(`(?:no\\s+|para\\s+o\\s+|a\\s+)?(?:dia\\s+)?(\\d{1,2})\\s+de\\s+${MONTH_RE}(?:\\s+de\\s+(\\d{4}))?`))) {
      due = dayMonth(today, parseInt(m[1], 10), MONTHS.indexOf(fold(m[2])) + 1, m[3] ? parseInt(m[3], 10) : undefined);
    } else if ((m = take('(?:no\\s+|para\\s+o\\s+|a\\s+)?(?:dia\\s+)?(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?'))) {
      due = dayMonth(today, parseInt(m[1], 10), parseInt(m[2], 10), m[3] ? parseInt(m[3], 10) : undefined);
    } else if ((m = take('(?:no\\s+|para\\s+o\\s+|a\\s+)?dia\\s+(\\d{1,2})'))) {
      const d = parseInt(m[1], 10);
      const base = parseISO(today);
      let iso = validDate(base.getFullYear(), base.getMonth() + 1, d);
      if (!iso || iso < today) { const nx = parseISO(addMonths(isoOf(new Date(base.getFullYear(), base.getMonth(), 1)), 1)); iso = validDate(nx.getFullYear(), nx.getMonth() + 1, d); }
      due = iso;
    }
  }

  // Repetição sem data: começa hoje (ou no próximo dia útil).
  if (repeat !== 'none' && !due) {
    due = repeat === 'weekdays' && [0, 6].includes(parseISO(today).getDay()) ? nextWeekday(today, 1, false) : today;
  }
  // Hora sem data: hoje se ainda não passou, senão amanhã.
  if (time && !due) {
    const [h, mi] = time.split(':').map(Number);
    const passed = h * 60 + mi <= now.getHours() * 60 + now.getMinutes();
    due = passed ? addDays(today, 1) : today;
  }
  if (due) tokens.push({ kind: 'date', label: dueLabel(due, today) });

  // Prioridade.
  const pr = take('!(alta|m[ée]dia|baixa|[123])') ?? take('(!{1,3})');
  if (pr) {
    const v = fold(pr[1]);
    priority = (v === 'alta' || v === '3' || v === '!!!' ? 3 : v === 'media' || v === '2' || v === '!!' ? 2 : 1) as Priority;
    tokens.push({ kind: 'priority', label: `prioridade ${priority === 3 ? 'alta' : priority === 2 ? 'média' : 'baixa'}` });
  }

  // Etiquetas e lista.
  let tg: RegExpExecArray | null;
  while ((tg = take('#([^\\s#,.;!?]+)'))) {
    const name = tg[1];
    const list: TaskList | undefined = !listId ? lists.find((l) => fold(l.name) === fold(name)) : undefined;
    if (list) { listId = list.id; tokens.push({ kind: 'list', label: list.name }); }
    else {
      const t = fold(name).replace(/[^a-z0-9_-]/g, '') || name.toLowerCase();
      if (!tags.includes(t)) { tags.push(t); tokens.push({ kind: 'tag', label: `#${t}` }); }
    }
  }

  let title = s.replace(/\s+/g, ' ').trim().replace(/^(?:para|de|às|as|a|e)\s+/i, '').replace(/\s+(?:para|de|às|as|a|e)$/i, '');
  if (title) title = title.charAt(0).toUpperCase() + title.slice(1);
  return { title, due, time, repeat, priority, tags, listId, remind: time ? '0' : 'none', tokens };
}

/** Data curta para a pré-visualização: hoje, amanhã, ou "sex, 2 jan". */
function dueLabel(iso: string, today: string) {
  if (iso === today) return 'hoje';
  if (iso === addDays(today, 1)) return 'amanhã';
  const d = parseISO(iso);
  const mes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][d.getMonth()];
  const dia = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()];
  return `${dia}, ${d.getDate()} ${mes}${d.getFullYear() !== parseISO(today).getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}

