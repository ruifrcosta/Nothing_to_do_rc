// Lógica pura das Notas: pesquisa com realce, formatação no cursor, listas que continuam
// ao mudar de linha e distribuição em duas colunas. Sem React, para poder ser testada.

/** Minúsculas e sem acentos, mantendo o comprimento do texto (um carácter por carácter). */
export function foldKeep(s: string) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const base = c.normalize('NFD')[0] ?? c;
    out += base.toLowerCase()[0] ?? base;
  }
  return out;
}

/** A nota tem todas as palavras da pesquisa (sem distinguir acentos nem maiúsculas)? */
export function matches(text: string, q: string) {
  const words = foldKeep(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const t = foldKeep(text);
  return words.every((w) => t.includes(w));
}

/** Parte o texto em pedaços, marcando os que correspondem a alguma palavra da pesquisa. */
export function highlightParts(text: string, q: string): { text: string; hit: boolean }[] {
  const words = [...new Set(foldKeep(q).split(/\s+/).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!words.length || !text) return [{ text, hit: false }];
  const t = foldKeep(text);
  if (t.length !== text.length) return [{ text, hit: false }];
  const mark = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    let i = t.indexOf(w);
    while (i >= 0) { for (let k = i; k < i + w.length; k++) mark[k] = true; i = t.indexOf(w, i + w.length); }
  }
  const out: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out[out.length - 1];
    if (last && last.hit === mark[i]) last.text += text[i];
    else out.push({ text: text[i], hit: mark[i] });
  }
  return out;
}

/** Excerto à volta da primeira ocorrência da pesquisa, para mostrar na lista. */
export function snippet(body: string, q: string, max = 140) {
  const flat = body.replace(/^\s*(#+ |[-*] |\d+\. )?(\[( |x|X)\] )?/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  const w = foldKeep(q).split(/\s+/).filter(Boolean)[0];
  if (!w) return flat.slice(0, max);
  const i = foldKeep(flat).indexOf(w);
  if (i < 0) return flat.slice(0, max);
  const start = Math.max(0, i - 40);
  return `${start > 0 ? '...' : ''}${flat.slice(start, start + max)}`;
}

export type Sel = { start: number; end: number };
export type Edit = { text: string; sel: Sel };
export type Format = 'bold' | 'list' | 'check' | 'title';

const PREFIX: Record<Exclude<Format, 'bold'>, string> = { list: '- ', check: '[ ] ', title: '# ' };
const ANY_PREFIX = /^(\s*)(#{1,3} |- \[[ xX]\] |\[[ xX]\] |[-*] |\d+\. )/;

/**
 * Aplica um formato no cursor. Negrito envolve a selecção (ou insere **texto** seleccionado).
 * Lista, caixa e título trocam o início das linhas seleccionadas; carregar de novo retira.
 */
export function applyFormat(text: string, sel: Sel, kind: Format): Edit {
  const start = Math.max(0, Math.min(sel.start, sel.end, text.length));
  const end = Math.min(text.length, Math.max(sel.start, sel.end));
  if (kind === 'bold') {
    const mid = text.slice(start, end);
    if (mid.startsWith('**') && mid.endsWith('**') && mid.length >= 4) {
      const inner = mid.slice(2, -2);
      return { text: text.slice(0, start) + inner + text.slice(end), sel: { start, end: start + inner.length } };
    }
    if (!mid) {
      const word = 'texto';
      return { text: `${text.slice(0, start)}**${word}**${text.slice(end)}`, sel: { start: start + 2, end: start + 2 + word.length } };
    }
    return { text: `${text.slice(0, start)}**${mid}**${text.slice(end)}`, sel: { start: start + 2, end: end + 2 } };
  }
  const prefix = PREFIX[kind];
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = text.indexOf('\n', end);
  if (lineEnd < 0) lineEnd = text.length;
  const block = text.slice(lineStart, lineEnd).split('\n');
  const allHave = block.every((l) => l.startsWith(prefix) || (kind === 'check' && /^- \[[ xX]\] /.test(l)));
  let delta = 0;
  let firstDelta = 0;
  const next = block.map((l, i) => {
    let out: string;
    if (allHave) out = l.replace(ANY_PREFIX, '$1');
    else out = l.replace(ANY_PREFIX, '$1').replace(/^(\s*)/, `$1${prefix}`);
    if (i === 0) firstDelta = out.length - l.length;
    delta += out.length - l.length;
    return out;
  }).join('\n');
  const newText = text.slice(0, lineStart) + next + text.slice(lineEnd);
  return { text: newText, sel: { start: Math.max(lineStart, start + firstDelta), end: Math.max(lineStart, end + delta) } };
}

/**
 * Continua listas ao carregar em Enter: "- ", "[ ] " e "1. " passam para a linha nova.
 * Numa linha que só tem a marca, Enter retira a marca. Devolve null se não há nada a fazer.
 */
export function continueList(prev: string, next: string): Edit | null {
  if (next.length !== prev.length + 1) return null;
  let i = 0;
  while (i < prev.length && prev[i] === next[i]) i++;
  if (next[i] !== '\n' || next.slice(i + 1) !== prev.slice(i)) return null;
  const lineStart = prev.lastIndexOf('\n', i - 1) + 1;
  const line = prev.slice(lineStart, i);
  const m = /^(\s*)(- \[[ xX]\] |\[[ xX]\] |[-*] |(\d+)\. )(.*)$/.exec(line);
  if (!m) return null;
  if (!m[4].trim()) {
    // Marca sozinha: Enter termina a lista.
    const text = prev.slice(0, lineStart) + prev.slice(i);
    return { text, sel: { start: lineStart, end: lineStart } };
  }
  const mark = m[3] ? `${parseInt(m[3], 10) + 1}. ` : /\[[ xX]\]/.test(m[2]) ? m[2].replace(/\[[xX]\]/, '[ ]') : m[2];
  const ins = `\n${m[1]}${mark}`;
  const text = prev.slice(0, i) + ins + prev.slice(i);
  const pos = i + ins.length;
  return { text, sel: { start: pos, end: pos } };
}

/** Distribui os elementos por duas colunas, sempre na mais curta, para uma grelha sem buracos. */
export function masonry<T>(items: T[], heightOf: (t: T) => number, cols = 2): T[][] {
  const out: T[][] = Array.from({ length: cols }, () => []);
  const h = new Array<number>(cols).fill(0);
  for (const it of items) {
    let k = 0;
    for (let c = 1; c < cols; c++) if (h[c] < h[k] - 0.5) k = c;
    out[k].push(it);
    h[k] += heightOf(it);
  }
  return out;
}

/** Altura aproximada de uma nota na grelha (em linhas), para a distribuição em colunas. */
export function noteWeight(title: string, body: string) {
  const lines = body.split('\n').filter((l) => l.trim()).slice(0, 8);
  const chars = lines.reduce((n, l) => n + Math.min(3, Math.ceil(l.length / 22)), 0);
  return (title ? 2 : 0) + Math.min(8, chars) + 2;
}

/** Número de palavras, para a linha de informação do editor. */
export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** Fotografias de uma nota: só endereços de ficheiro válidos, sem repetidos, no máximo 20. */
export function cleanPhotos(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === 'string' && /^(file|content):\/\//.test(x)))].slice(0, 20);
}
