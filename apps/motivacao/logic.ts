/*
 * Lógica pura da app Motivação (sem React nem módulos nativos), testada em __tests__/motivacao.test.ts.
 * Datas em AAAA-MM-DD, sempre na hora local do telefone.
 */
import type { Quote } from './quotes';

const pad = (n: number) => String(n).padStart(2, '0');
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDateKey = (s: unknown): s is string => typeof s === 'string' && KEY_RE.test(s);

export function parseKey(k: string): Date {
  const [y, m, d] = k.split('-').map((x) => parseInt(x, 10));
  return new Date(y || 1970, (m || 1) - 1, d || 1);
}
export function shiftKey(k: string, days: number): string {
  const d = parseKey(k);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

export const WEEKDAY_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
export const WEEKDAY_NAME = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export const MONTH_NAME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "sábado, 27 de dezembro" */
export const longDate = (d: Date) => `${WEEKDAY_NAME[d.getDay()]}, ${d.getDate()} de ${MONTH_NAME[d.getMonth()]}`;
/** "sábado, 27/12" (para o histórico); texto vazio se a chave não for uma data. */
export const shortDay = (k: string) => {
  if (!isDateKey(k)) return '';
  const d = parseKey(k);
  return `${WEEKDAY_NAME[d.getDay()]}, ${d.getDate()}/${pad(d.getMonth() + 1)}`;
};

export function greeting(hour: number) {
  if (hour >= 5 && hour < 13) return 'Bom dia';
  if (hour >= 13 && hour < 20) return 'Boa tarde';
  return 'Boa noite';
}

/* ---------- dias em que a app foi aberta (sem pressão: só se mostra, nunca se cobra) ---------- */

export const MAX_DAYS_KEPT = 120;

/** Lista limpa de dias (sem repetidos, mais recente primeiro, no máximo MAX_DAYS_KEPT). */
export function cleanDays(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter(isDateKey))].sort().reverse().slice(0, MAX_DAYS_KEPT);
}
export const addDay = (days: string[], k: string) => cleanDays([k, ...days]);

/** Dias seguidos até hoje (ou até ontem, se hoje ainda não conta). */
export function streak(days: string[], today: string): number {
  const set = new Set(days);
  let k = set.has(today) ? today : shiftKey(today, -1);
  let n = 0;
  while (set.has(k) && n < MAX_DAYS_KEPT) { n++; k = shiftKey(k, -1); }
  return n;
}

export type DayCell = { key: string; weekday: number; opened: boolean; done: boolean; isToday: boolean };
/** Os últimos n dias, do mais antigo para hoje. */
export function lastDays(opened: string[], done: string[], today: string, n = 7): DayCell[] {
  const o = new Set(opened);
  const d = new Set(done);
  const out: DayCell[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const key = shiftKey(today, -i);
    out.push({ key, weekday: parseKey(key).getDay(), opened: o.has(key), done: d.has(key), isToday: i === 0 });
  }
  return out;
}

/** Frase curta e sem cobrança sobre a regularidade. */
export function rhythmText(cells: DayCell[], run: number): string {
  const seen = cells.filter((c) => c.opened).length;
  if (run >= 2) return `${run} dias seguidos. ${seen} dos últimos ${cells.length} dias.`;
  if (seen <= 1) return 'Bom regresso. Um minuto por dia chega.';
  return `Esteve aqui ${seen} dos últimos ${cells.length} dias.`;
}

/* ---------- intenção do dia ---------- */

export const INTENT_MAX = 140;
export type Intent = { text: string; done: boolean };

export const cleanIntentText = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, INTENT_MAX);
export function cleanIntent(v: unknown): Intent | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<Intent>;
  const text = typeof o.text === 'string' ? cleanIntentText(o.text) : '';
  return text ? { text, done: !!o.done } : null;
}

/* ---------- frases guardadas e histórico ---------- */

export const MAX_FAVS = 200;
export const MAX_HISTORY = 120;
export const validQuote = (q: unknown): q is Quote =>
  !!q && typeof (q as Quote).text === 'string' && !!(q as Quote).text.trim() && typeof (q as Quote).author === 'string';

export function cleanFavs(v: unknown): Quote[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: Quote[] = [];
  for (const q of v) {
    if (!validQuote(q) || seen.has(q.text)) continue;
    seen.add(q.text);
    out.push({ text: q.text, author: q.author, ...(q.category ? { category: q.category } : {}) });
    if (out.length >= MAX_FAVS) break;
  }
  return out;
}
export const isFav = (favs: Quote[], q: Quote) => favs.some((f) => f.text === q.text);
export const toggleFav = (favs: Quote[], q: Quote): Quote[] =>
  isFav(favs, q) ? favs.filter((f) => f.text !== q.text) : cleanFavs([{ text: q.text, author: q.author, category: q.category }, ...favs]);

export type Seen = { text: string; author: string; day: string };
export function cleanHistory(v: unknown): Seen[] {
  if (!Array.isArray(v)) return [];
  return v.filter((s): s is Seen => validQuote(s) && isDateKey((s as Seen).day))
    .map((s) => ({ text: s.text, author: s.author, day: s.day })).slice(0, MAX_HISTORY);
}
/** Regista a frase vista hoje (uma vez por dia). Devolve a mesma lista se já lá estava. */
export function rememberSeen(list: Seen[], q: Quote, day: string): Seen[] {
  if (list.some((s) => s.text === q.text && s.day === day)) return list;
  return [{ text: q.text, author: q.author, day }, ...list].slice(0, MAX_HISTORY);
}

/** Escolhe outra frase da lista, diferente da actual. rnd entre 0 e 1 (para testes). */
export function pickAnother(pool: Quote[], current: Quote, rnd = Math.random()): Quote | null {
  const options = pool.filter((q) => q.text !== current.text);
  if (!options.length) return null;
  return options[Math.min(options.length - 1, Math.floor(rnd * options.length))];
}

/** Tamanho da letra da frase grande, conforme o comprimento. */
export const quoteSize = (text: string) => (text.length > 140 ? 24 : text.length > 90 ? 27 : text.length > 50 ? 31 : 35);

/* ---------- uma palavra para hoje ---------- */

export type Word = { word: string; line: string };

/** Palavras escritas para o NOTHING, usadas sem modelo local ou quando o modelo não responde. */
export const WORDS: Word[] = [
  { word: 'Começo', line: 'O primeiro passo de hoje conta mais do que o plano perfeito.' },
  { word: 'Calma', line: 'Respire antes de responder. A pressa raramente decide bem.' },
  { word: 'Foco', line: 'Escolha uma coisa importante e dê-lhe a melhor hora do dia.' },
  { word: 'Gratidão', line: 'Repare em três coisas boas que já tem à sua volta.' },
  { word: 'Constância', line: 'Pouco, todos os dias, faz mais do que muito, de vez em quando.' },
  { word: 'Coragem', line: 'Faça a conversa que tem adiado, com respeito e clareza.' },
  { word: 'Presença', line: 'Quando estiver com alguém, esteja mesmo. O telefone espera.' },
  { word: 'Simplicidade', line: 'Retire uma tarefa da lista em vez de acrescentar outra.' },
  { word: 'Paciência', line: 'O que vale a pena cresce devagar. Dê tempo ao tempo.' },
  { word: 'Cuidado', line: 'Beba água, coma com calma e durma a horas. O resto agradece.' },
  { word: 'Aprender', line: 'Hoje, aprenda uma coisa pequena e nova. Só uma.' },
  { word: 'Ordem', line: 'Cinco minutos a arrumar o espaço arrumam também a cabeça.' },
  { word: 'Bondade', line: 'Uma palavra simpática custa pouco e pode mudar o dia de alguém.' },
  { word: 'Equilíbrio', line: 'Trabalho, família e descanso: dê a cada um a sua vez.' },
  { word: 'Persistência', line: 'Se hoje não correu bem, amanhã começa de novo.' },
  { word: 'Clareza', line: 'Escreva o que quer fazer. O que está escrito fica mais perto.' },
  { word: 'Movimento', line: 'Dez minutos a andar mudam o humor e as ideias.' },
  { word: 'Escuta', line: 'Ouça até ao fim antes de pensar na resposta.' },
  { word: 'Disciplina', line: 'Faça primeiro o que custa. O resto do dia fica mais leve.' },
  { word: 'Humildade', line: 'Pedir ajuda também é uma forma de avançar.' },
  { word: 'Esperança', line: 'O dia ainda não acabou. Ainda há tempo para algo bom.' },
  { word: 'Limite', line: 'Dizer não a uma coisa é dizer sim a outra mais importante.' },
  { word: 'Leveza', line: 'Nem tudo precisa de ficar perfeito. Feito também é bom.' },
  { word: 'Família', line: 'Uma mensagem a alguém de casa vale mais do que parece.' },
  { word: 'Respiração', line: 'Quatro segundos a inspirar, seis a expirar. Repita três vezes.' },
  { word: 'Progresso', line: 'Compare-se com quem era ontem, não com os outros.' },
  { word: 'Silêncio', line: 'Dê a si próprio dez minutos sem ecrãs nem ruído.' },
  { word: 'Generosidade', line: 'Partilhe o que sabe com quem está a começar.' },
  { word: 'Recomeço', line: 'Cair faz parte. Levantar é a parte que depende de si.' },
  { word: 'Alegria', line: 'Faça hoje uma coisa só porque gosta dela.' },
];

/** Palavra escrita para o dia (índice do dia, como a frase do dia). */
export const wordOfDay = (index: number): Word => WORDS[((index % WORDS.length) + WORDS.length) % WORDS.length];

/** Mensagens para o modelo local pedir uma palavra a partir da intenção e dos interesses aprendidos. */
export function wordPrompt(intent: string, interests: string[]): { system: string; user: string } {
  const likes = interests.filter(Boolean).slice(0, 5);
  return {
    system: 'Responde em português europeu, com a ortografia anterior ao Acordo Ortográfico de 1990 (acção, direcção, óptimo). '
      + 'Escreves uma palavra de incentivo para o dia de uma pessoa. Tom sereno e concreto, sem exageros, sem metáforas, sem emojis, sem travessões. '
      + 'Responde exactamente em duas linhas:\nPalavra: <uma só palavra>\nFrase: <uma frase curta, no máximo 20 palavras, com uma acção simples para hoje>',
    user: [
      intent ? `Intenção da pessoa para hoje: ${intent}` : 'A pessoa ainda não escreveu uma intenção para hoje.',
      likes.length ? `Temas de que tem gostado: ${likes.join(', ')}.` : '',
    ].filter(Boolean).join('\n'),
  };
}

const tidy = (s: string) => s.replace(/[*_#`"“”«»]/g, '').replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\s+/g, ' ').trim();

/** Lê a resposta do modelo; devolve null se não tiver o formato pedido. */
export function parseWord(raw: string | null | undefined): Word | null {
  if (!raw) return null;
  const text = raw.replace(/\r/g, '');
  const w = /palavra\s*:\s*(.+)/i.exec(text)?.[1];
  const l = /frase\s*:\s*(.+)/i.exec(text)?.[1];
  let word = w ? tidy(w).split(/[\s,.;:!?]+/)[0] ?? '' : '';
  let line = l ? tidy(l) : '';
  if (!word || !line) {
    const lines = text.split('\n').map(tidy).filter(Boolean);
    if (lines.length < 2) return null;
    word = word || lines[0].split(/[\s,.;:!?]+/)[0] || '';
    line = line || lines.slice(1).join(' ');
  }
  if (!word || word.length > 24 || line.length < 8) return null;
  const words = line.split(' ');
  if (words.length > 28) line = `${words.slice(0, 28).join(' ').replace(/[,;:]$/, '')}.`;
  return { word: word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(), line: /[.!?]$/.test(line) ? line : `${line}.` };
}
