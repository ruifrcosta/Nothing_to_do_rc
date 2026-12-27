/*
 * Lógica pura da app PDF (sem React nem módulos nativos), testada em __tests__/pdf.test.ts:
 * leitura do ficheiro aos pedaços, texto para o modelo local (pedaços, passagens relevantes),
 * notas por página e validação de endereços para abrir um PDF da Internet.
 */
import { extractiveSummary, sentences, terms } from '@nothing/services/aiText';

/* ---------- leitura aos pedaços ---------- */

/**
 * Bytes lidos de cada vez. Múltiplo de 3, para que cada pedaço em base64 seja completo (sem "=" a meio)
 * e a página o possa converter logo em bytes, sem juntar o ficheiro inteiro num só texto.
 */
export const READ_BYTES = 3 * 128 * 1024;
/** Limite para abrir no visualizador interno. */
export const MAX_VIEW_BYTES = 60 * 1024 * 1024;
/** Limite para gerar a miniatura (ficheiros maiores ficam com o símbolo). */
export const MAX_THUMB_BYTES = 20 * 1024 * 1024;

/** Posições de leitura de um ficheiro com size bytes. */
export function readPlan(size: number, step = READ_BYTES): { position: number; length: number }[] {
  const s = Math.max(1, step - (step % 3) || 3);
  const out: { position: number; length: number }[] = [];
  for (let p = 0; p < size; p += s) out.push({ position: p, length: Math.min(s, size - p) });
  return out;
}

export const fmtBytes = (b?: number) => (!b ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

/* ---------- texto do documento para o modelo local ---------- */

/** Máximo de páginas e de caracteres extraídos (documentos maiores ficam pelo início). */
export const TEXT_MAX_PAGES = 400;
export const TEXT_MAX_CHARS = 240_000;
/** Tamanho de cada pedaço enviado ao modelo (o serviço de IA corta em 6000). */
export const AI_CHUNK = 5200;
/** Pedaços resumidos, no máximo, num documento longo (o resto é amostrado de forma uniforme). */
export const AI_MAX_PARTS = 8;

/** Junta o texto das páginas, sem espaços repetidos nem hífenes de fim de linha. */
export function cleanText(s: string): string {
  return s.replace(/\r/g, '').replace(/(\w)-\n(\w)/g, '$1$2').replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Texto do documento a partir das páginas (vazias incluídas), com o número de página antes de cada uma. */
export function documentText(pages: (string | undefined)[], withPageMarks = false): string {
  return pages.map((p, i) => {
    const t = cleanText(p ?? '');
    return t ? (withPageMarks ? `[Página ${i + 1}]\n${t}` : t) : '';
  }).filter(Boolean).join('\n\n');
}

/** Parte um texto em pedaços até size caracteres, de preferência entre parágrafos ou frases. */
export function splitChunks(text: string, size = AI_CHUNK): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > size) {
    const window = rest.slice(0, size);
    let cut = window.lastIndexOf('\n\n');
    if (cut < size * 0.5) cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('.\n'));
    if (cut < size * 0.5) cut = window.lastIndexOf(' ');
    if (cut < size * 0.3) cut = size;
    else cut += 1;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Escolhe no máximo max pedaços, sempre com o primeiro e o último, e os outros espalhados. */
export function sampleParts<T>(parts: T[], max = AI_MAX_PARTS): T[] {
  if (parts.length <= max) return parts;
  if (max <= 1) return parts.slice(0, 1);
  const idx = new Set<number>();
  for (let i = 0; i < max; i++) idx.add(Math.round((i * (parts.length - 1)) / (max - 1)));
  return [...idx].sort((a, b) => a - b).map((i) => parts[i]);
}

/** Resumo sem modelo: as frases mais importantes do documento inteiro (amostrado se for longo). */
export function quickSummary(text: string, n = 6, title = ''): string[] {
  const sample = sampleParts(splitChunks(text, 8000), 6).join('\n\n');
  return extractiveSummary(sample, n, title);
}

/**
 * Passagens mais relacionadas com a pergunta (por palavras em comum), até maxChars, pela ordem do documento.
 * Serve de contexto ao modelo e, sem modelo, mostra-se à pessoa como as partes que podem responder.
 */
export function relevantPassages(text: string, question: string, maxChars = 5600, size = 1400): string[] {
  const parts = splitChunks(text, size);
  const q = [...new Set(terms(question))];
  if (!parts.length) return [];
  if (!q.length) return [parts[0].slice(0, maxChars)];
  const scored = parts.map((p, i) => {
    const ws = terms(p);
    const set = new Set(ws);
    let v = 0;
    for (const w of q) if (set.has(w)) v += 1 + ws.filter((x) => x === w).length * 0.15;
    return { i, p, v };
  }).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const out: { i: number; p: string }[] = [];
  let used = 0;
  for (const s of scored) {
    if (used + s.p.length > maxChars && out.length) break;
    out.push(s);
    used += s.p.length;
  }
  return out.sort((a, b) => a.i - b.i).map((x) => x.p);
}

/** Frases de uma página para a pessoa escolher a passagem a explicar (no máximo max). */
export function passageOptions(pageText: string, max = 60): string[] {
  const clean = cleanText(pageText);
  let list = sentences(clean);
  if (list.length < 2) list = clean.split('\n').map((l) => l.trim()).filter((l) => l.length > 20);
  return list.slice(0, max);
}

/** Junta as frases escolhidas pela ordem em que aparecem na página. */
export const joinPassage = (options: string[], picked: Set<number>) => options.filter((_, i) => picked.has(i)).join(' ');

/* ---------- notas por página ---------- */

export type PageNote = { id: string; page: number; text: string; at: number };
export const NOTE_MAX = 1000;
export const NOTES_MAX = 300;

export function cleanNotes(v: unknown): PageNote[] {
  if (!Array.isArray(v)) return [];
  const out: PageNote[] = [];
  for (const n of v) {
    if (!n || typeof n !== 'object') continue;
    const o = n as Partial<PageNote>;
    const page = Number(o.page);
    const text = typeof o.text === 'string' ? o.text.trim().slice(0, NOTE_MAX) : '';
    if (!Number.isInteger(page) || page < 1 || typeof o.id !== 'string') continue;
    out.push({ id: o.id, page, text, at: Number(o.at) || 0 });
  }
  return sortNotes(out).slice(0, NOTES_MAX);
}
export const sortNotes = (list: PageNote[]) => [...list].sort((a, b) => a.page - b.page || a.at - b.at);
export function upsertNote(list: PageNote[], note: PageNote): PageNote[] {
  const rest = list.filter((n) => n.id !== note.id);
  return sortNotes([...rest, { ...note, text: note.text.trim().slice(0, NOTE_MAX) }]).slice(0, NOTES_MAX);
}
export const removeNote = (list: PageNote[], id: string) => list.filter((n) => n.id !== id);
export const notesOnPage = (list: PageNote[], page: number) => list.filter((n) => n.page === page);

/* ---------- abrir da Internet ---------- */

/** Endereço aceite para descarregar: só https, com anfitrião, sem credenciais. Devolve o endereço limpo ou null. */
export function cleanPdfUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  const m = /^https:\/\/([^/?#\s@]+)([/?#][^\s]*)?$/i.exec(s);
  if (!m) return null;
  const host = m[1].toLowerCase();
  if (!/^[a-z0-9.-]+(:\d+)?$/.test(host) || !host.includes('.') || host.startsWith('.') || host.endsWith('.')) return null;
  return s;
}

/** Título a partir do endereço (último segmento, sem extensão). */
export function titleFromUrl(url: string): string {
  const path = url.split(/[?#]/)[0];
  let last = path.split('/').filter(Boolean).pop() ?? '';
  try { last = decodeURIComponent(last); } catch {}
  if (last.includes('.') && !/\.pdf$/i.test(last) && path.split('/').filter(Boolean).length <= 2) last = '';
  const base = last.replace(/\.pdf$/i, '').replace(/[-_+]+/g, ' ').trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1).slice(0, 80) : 'Documento da Internet';
}

/** A resposta parece um PDF? (tipo indicado e os primeiros bytes, "%PDF" em base64 é "JVBER"). */
export function looksLikePdf(contentType: string, headB64: string): boolean {
  if (headB64.startsWith('JVBER')) return true;
  return !headB64 && /application\/(pdf|x-pdf|octet-stream)/i.test(contentType);
}

export type LocalPdf = { id: string; title: string; uri: string; url: string; createdAt: number; bytes?: number };
export function cleanLocal(v: unknown): LocalPdf[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is LocalPdf => !!x && typeof x === 'object' && typeof x.id === 'string' && typeof x.uri === 'string' && typeof x.title === 'string')
    .map((x) => ({ id: x.id, title: x.title || 'Documento', uri: x.uri, url: typeof x.url === 'string' ? x.url : '', createdAt: Number(x.createdAt) || 0, bytes: typeof x.bytes === 'number' ? x.bytes : undefined }))
    .slice(0, 200);
}
