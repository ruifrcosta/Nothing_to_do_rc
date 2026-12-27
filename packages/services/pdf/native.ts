// Ponte para as funções nativas de PDF e lista local dos PDF do NOTHING.
// Os PDF abrem no visualizador interno (ecrã "ver" da app PDF); abrir noutra app é opcional.
import { Alert, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { Ponto } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { uid } from '../productivity/shared';

type NativePdfFile = { name: string; uri: string; contentUri?: string; bytes?: number; modified?: number; pages?: number };
type PdfNative = {
  writePdf?: (title: string, text: string, fileName: string) => Promise<NativePdfFile | string>;
  listPdfs?: () => NativePdfFile[];
  deletePdf?: (uri: string) => boolean;
  openPdf?: (uri: string) => boolean;
  sharePdf?: (uri: string) => boolean;
};
const native = (): PdfNative => (Ponto as unknown as PdfNative | null) ?? {};

/** A versão instalada da app tem a função nativa de criar PDF? */
export const pdfAvailable = () => typeof native().writePdf === 'function';
export const PDF_MISSING = 'Criar PDF precisa da versão Android actualizada do NOTHING. Instale a versão mais recente e tente de novo.';

export type PdfSource = 'notas' | 'tarefas' | 'carteira' | 'treino' | 'texto' | 'ficheiro';
export type PdfFile = { id: string; title: string; uri: string; createdAt: number; source: PdfSource; bytes?: number; pages?: number };
const KEY = 'pdf:files';
export const SOURCE_LABEL: Record<PdfSource, string> = { notas: 'Notas', tarefas: 'Tarefas', carteira: 'Carteira', treino: 'Treino', texto: 'Texto', ficheiro: 'Documentos' };

/** Endereço do ficheiro a partir do que a função nativa devolveu (texto ou objecto). */
export function uriOf(v: unknown): string | null {
  if (typeof v === 'string') return v || null;
  if (v && typeof v === 'object' && typeof (v as { uri?: unknown }).uri === 'string') return (v as { uri: string }).uri || null;
  return null;
}
/** Caminho comparável de um endereço file:// (sem esquema nem codificação). */
export function pathOf(uri: string) {
  let p = uri.replace(/^file:\/\//, '');
  try { p = decodeURI(p); } catch {}
  return p.replace(/\/+/g, '/');
}
/** Título legível a partir do nome do ficheiro: sem extensão nem sufixo de data. */
export function titleFromName(name: string) {
  const base = name.replace(/\.pdf$/i, '').replace(/-[0-9a-z]{7,9}$/i, '').replace(/ \(\d+\)$/, '');
  const t = base.replace(/[-_]+/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Documento';
}

/** Registos antigos guardavam o objecto devolvido pela função nativa no lugar do endereço. */
export function cleanRecords(list: unknown): PdfFile[] {
  if (!Array.isArray(list)) return [];
  const out: PdfFile[] = [];
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Partial<PdfFile> & { uri?: unknown };
    const uri = uriOf(o.uri);
    if (!uri) continue;
    out.push({ id: String(o.id ?? uid()), title: String(o.title || 'Documento'), uri, createdAt: Number(o.createdAt) || Date.now(), source: (o.source && o.source in SOURCE_LABEL ? o.source : 'texto') as PdfSource, bytes: o.bytes, pages: o.pages });
  }
  return out;
}

/**
 * Junta os registos guardados com os ficheiros que estão na pasta de Documentos do NOTHING
 * (por exemplo, os criados pelo FDAIE). Retira da lista os que já não existem.
 */
export function mergeWithDisk(saved: PdfFile[], disk: NativePdfFile[] | null): PdfFile[] {
  if (!disk) return saved;
  const byPath = new Map(disk.map((d) => [pathOf(d.uri), d]));
  const kept = saved.filter((f) => byPath.has(pathOf(f.uri))).map((f) => {
    const d = byPath.get(pathOf(f.uri));
    return d ? { ...f, bytes: d.bytes ?? f.bytes } : f;
  });
  const known = new Set(kept.map((f) => pathOf(f.uri)));
  const extra = disk.filter((d) => !known.has(pathOf(d.uri))).map<PdfFile>((d) => ({
    id: `disco:${pathOf(d.uri)}`, title: titleFromName(d.name), uri: d.uri, createdAt: d.modified || Date.now(), source: 'ficheiro', bytes: d.bytes,
  }));
  return [...kept, ...extra].sort((a, b) => b.createdAt - a.createdAt);
}

async function readSaved() { return cleanRecords(await load<unknown>(KEY, [])); }
function readDisk(): NativePdfFile[] | null {
  const fn = native().listPdfs;
  if (typeof fn !== 'function') return null;
  try { const v = fn(); return Array.isArray(v) ? v : null; } catch { return null; }
}
export async function listPdfs(): Promise<PdfFile[]> {
  return mergeWithDisk(await readSaved(), readDisk());
}

const subs = new Set<() => void>();
/** Avisa quando a lista de PDF muda (por exemplo, depois de exportar uma nota). */
export function onPdfsChanged(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }
const changed = () => subs.forEach((f) => f());

async function upsertRecord(f: PdfFile) {
  const all = await readSaved();
  const i = all.findIndex((x) => x.id === f.id || pathOf(x.uri) === pathOf(f.uri));
  if (i >= 0) all[i] = f; else all.unshift(f);
  await save(KEY, all.slice(0, 300));
}

/** Apaga o ficheiro do telefone e retira-o da lista. */
export async function deletePdf(f: PdfFile): Promise<boolean> {
  let ok = false;
  try {
    const fn = native().deletePdf;
    if (typeof fn === 'function') ok = !!fn(f.uri);
    if (!ok) { await FileSystem.deleteAsync(f.uri, { idempotent: true }); ok = true; }
  } catch { ok = false; }
  const all = await readSaved();
  await save(KEY, all.filter((x) => x.id !== f.id && pathOf(x.uri) !== pathOf(f.uri)));
  changed();
  return ok;
}
/** Compatibilidade: versões anteriores só retiravam da lista. */
export async function forgetPdf(id: string) {
  const f = (await listPdfs()).find((x) => x.id === id);
  if (f) await deletePdf(f);
}

const safeName = (s: string) => (s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'documento').slice(0, 48);

/** Muda o nome (na lista e no ficheiro, na mesma pasta). */
export async function renamePdf(f: PdfFile, title: string): Promise<PdfFile> {
  const name = title.trim() || 'Documento';
  let uri = f.uri;
  try {
    if (/^file:\/\//.test(f.uri)) {
      const dir = f.uri.slice(0, f.uri.lastIndexOf('/') + 1);
      let target = `${dir}${safeName(name)}.pdf`;
      for (let n = 2; n < 50 && target !== f.uri && (await FileSystem.getInfoAsync(target)).exists; n++) target = `${dir}${safeName(name)}-${n}.pdf`;
      if (target !== f.uri) { await FileSystem.moveAsync({ from: f.uri, to: target }); uri = target; }
    }
  } catch { uri = f.uri; }
  const next: PdfFile = { ...f, id: f.id.startsWith('disco:') ? uid() : f.id, title: name, uri };
  const all = (await readSaved()).filter((x) => x.id !== f.id && pathOf(x.uri) !== pathOf(f.uri));
  await save(KEY, [next, ...all].slice(0, 300));
  changed();
  return next;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Texto simples para HTML: parágrafos, listas com "-", negrito com **. */
export function textToHtml(title: string, body: string) {
  const lines = body.split('\n');
  const out: string[] = [];
  let inList = false;
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  for (const raw of lines) {
    const l = raw.trimEnd();
    const check = /^\s*(?:- )?\[( |x|X)\] (.*)$/.exec(l);
    const bullet = /^\s*[-*] (.*)$/.exec(l);
    if (check || bullet) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(check ? `<li>${check[1].trim() ? '[x]' : '[ ]'} ${inline(check[2])}</li>` : `<li>${inline(bullet![1])}</li>`);
      continue;
    }
    if (inList) { out.push('</ul>'); inList = false; }
    const h = /^(#{1,3}) (.*)$/.exec(l);
    if (h) out.push(`<h2>${inline(h[2])}</h2>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  if (inList) out.push('</ul>');
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;font-size:12pt;line-height:1.55;color:#111;margin:32px}h1{font-size:22pt;margin:0 0 16px}h2{font-size:15pt;margin:18px 0 6px}ul{padding-left:18px}li{margin:3px 0}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:6px 4px;text-align:left;font-size:10.5pt}.m{color:#666;font-size:10pt}</style></head><body><h1>${esc(title)}</h1>${out.join('\n')}</body></html>`;
}

/** Tabela HTML simples para relatórios (Carteira, Treino). */
export function tableHtml(title: string, intro: string, head: string[], rows: string[][]) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;font-size:11pt;color:#111;margin:32px}h1{font-size:20pt;margin:0 0 6px}.m{color:#666;font-size:10pt;margin-bottom:16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:6px 4px;text-align:left;font-size:10pt}th{color:#555}</style></head><body><h1>${esc(title)}</h1><div class="m">${esc(intro)}</div><table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
}

const strip = (s: string) => s.replace(/<[^>]+>/g, '');
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/**
 * HTML simples (o de textToHtml e tableHtml) em texto para a função nativa, que escreve
 * texto corrido: sem o título (a função nativa escreve-o), títulos com linha em branco antes,
 * listas com "-" e tabelas em linhas com colunas separadas por vírgulas.
 */
export function htmlToPlain(html: string): string {
  if (!/<[a-z!][^>]*>/i.test(html)) return html;
  let s = html.replace(/\r/g, '').replace(/>\s*\n\s*</g, '><');
  s = s.replace(/<head[\s\S]*?<\/head>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '');
  s = s.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, '');
  s = s.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, row: string) => {
    const cells = [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) => strip(m[1]).trim()).filter(Boolean);
    return `\n${cells.join(', ')}`;
  });
  s = s.replace(/<h[2-6][^>]*>([\s\S]*?)<\/h[2-6]>/gi, (_, t: string) => `\n\n${strip(t).trim()}\n`);
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t: string) => `\n- ${strip(t).trim()}`);
  s = s.replace(/<(?:p|div)[^>]*>([\s\S]*?)<\/(?:p|div)>/gi, (_, t: string) => `\n${strip(t).trim()}\n`);
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = decode(strip(s));
  return s.split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Cria o PDF com a função nativa e regista-o na app PDF.
 * Aceita HTML (textToHtml, tableHtml) ou texto. Devolve o ficheiro, ou null (com aviso) se falhou.
 */
export async function createPdf(title: string, html: string, source: PdfSource): Promise<PdfFile | null> {
  const fn = native().writePdf;
  if (typeof fn !== 'function') { Alert.alert('PDF indisponível', PDF_MISSING); return null; }
  try {
    const name = title.trim() || 'Documento';
    const fileName = `${safeName(name)}-${Date.now().toString(36)}.pdf`;
    const res = await fn(name, htmlToPlain(html), fileName);
    const uri = uriOf(res);
    if (!uri) throw new Error('sem ficheiro');
    const extra = typeof res === 'object' && res ? res : null;
    const file: PdfFile = { id: uid(), title: name, uri, createdAt: Date.now(), source, bytes: extra?.bytes, pages: extra?.pages };
    await upsertRecord(file);
    changed();
    return file;
  } catch {
    Alert.alert('Não foi possível criar o PDF', 'O telefone não conseguiu gravar o ficheiro. Verifique o espaço livre e tente de novo.');
    return null;
  }
}

/** Abre o PDF noutra app do telefone (opção secundária). */
export async function openPdfOutside(uri: string) {
  const fn = native().openPdf;
  try {
    if (typeof fn === 'function' && fn(uri)) return true;
  } catch {}
  Alert.alert('Não foi possível abrir noutra app', 'Não foi encontrada outra app para ver PDF. Continue a ver o documento aqui no NOTHING.');
  return false;
}

// Visualizador interno: a app PDF, as Notas e as Tarefas ligam a navegação quando são montadas.
type Viewer = (f: PdfFile) => void;
let viewer: Viewer | null = null;
export function bindPdfViewer(fn: Viewer) { viewer = fn; }

/** Abre o PDF no visualizador do NOTHING. */
export async function openPdf(target: PdfFile | string) {
  const f: PdfFile = typeof target === 'string'
    ? ((await listPdfs()).find((x) => pathOf(x.uri) === pathOf(target)) ?? { id: uid(), title: titleFromName(target.split('/').pop() ?? ''), uri: target, createdAt: Date.now(), source: 'ficheiro' })
    : target;
  if (viewer) { viewer(f); return true; }
  // Sem visualizador ligado o PDF fica em Documentos do NOTHING; não abre noutra app.
  return false;
}

/** Partilha o PDF com a folha de partilha do Android. */
export async function sharePdf(file: PdfFile) {
  const fn = native().sharePdf;
  try {
    if (typeof fn === 'function' && fn(file.uri)) return;
    await Share.share({ title: file.title, message: file.title, url: file.uri });
  } catch {
    Alert.alert('Não foi possível partilhar', 'Tente de novo dentro de instantes.');
  }
}

/** Cria o PDF e pergunta se quer abrir já (no visualizador do NOTHING). */
export async function exportAndOffer(title: string, html: string, source: PdfSource, open?: (f: PdfFile) => void) {
  const f = await createPdf(title, html, source);
  if (!f) return;
  Alert.alert('PDF criado', `${f.title} ficou guardado na app PDF.`, [
    { text: 'Fechar', style: 'cancel' },
    { text: 'Partilhar', onPress: () => { sharePdf(f); } },
    { text: 'Abrir', onPress: () => { if (open) open(f); else openPdf(f); } },
  ]);
}

// ---------- leitura do ficheiro e miniaturas

/** Limite para ler um PDF inteiro em memória (o visualizador recebe o ficheiro em base64). */
export const MAX_VIEW_BYTES = 40 * 1024 * 1024;

export async function readPdfBase64(uri: string): Promise<{ data: string } | { error: string }> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return { error: 'O ficheiro já não está no telefone. Pode ter sido apagado.' };
    if ('size' in info && typeof info.size === 'number' && info.size > MAX_VIEW_BYTES) return { error: 'Este PDF é grande demais para abrir aqui (mais de 40 MB). Use Abrir noutra app.' };
    const data = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    return data ? { data } : { error: 'O ficheiro está vazio.' };
  } catch {
    return { error: 'Não foi possível ler o ficheiro. Tente de novo.' };
  }
}

/** Código curto e estável para nomes de ficheiros de cache. */
export function hashKey(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
const THUMB_DIR = () => (FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}pdf-miniaturas/` : null);
const thumbKey = (f: PdfFile) => hashKey(`${pathOf(f.uri)}|${f.bytes ?? ''}`);

type ThumbMeta = Record<string, { pages: number; at: number }>;
let meta: ThumbMeta | null = null;
async function getMeta() { if (!meta) { const m = await load<ThumbMeta>('pdf:thumbs', {}); meta = m && typeof m === 'object' ? m : {}; } return meta; }

/** Miniatura guardada (endereço da imagem) e número de páginas, se já existirem. */
export async function cachedThumb(f: PdfFile): Promise<{ uri: string; pages: number } | null> {
  const dir = THUMB_DIR();
  if (!dir) return null;
  const k = thumbKey(f);
  const m = (await getMeta())[k];
  if (!m) return null;
  try {
    const path = `${dir}${k}.jpg`;
    return (await FileSystem.getInfoAsync(path)).exists ? { uri: path, pages: m.pages } : null;
  } catch { return null; }
}

/** Guarda a miniatura (data URL em JPEG) feita pelo pdf.js. */
export async function storeThumb(f: PdfFile, dataUrl: string, pages: number): Promise<string | null> {
  const dir = THUMB_DIR();
  const b64 = /^data:image\/[a-z]+;base64,(.+)$/.exec(dataUrl)?.[1];
  if (!dir || !b64) return null;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const k = thumbKey(f);
    const path = `${dir}${k}.jpg`;
    await FileSystem.writeAsStringAsync(path, b64, { encoding: FileSystem.EncodingType.Base64 });
    const m = await getMeta();
    m[k] = { pages, at: Date.now() };
    // Mantém só as 200 mais recentes.
    const keys = Object.keys(m).sort((a, b) => m[b].at - m[a].at);
    for (const old of keys.slice(200)) delete m[old];
    save('pdf:thumbs', m);
    return path;
  } catch { return null; }
}
