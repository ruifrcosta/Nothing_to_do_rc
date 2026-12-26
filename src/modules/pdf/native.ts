// Ponte para as funções nativas de PDF e lista local dos PDF criados no NOTHING.
import { Alert, Linking, Share } from 'react-native';
import { Ponto } from '../../../modules/ponto';
import { load, save } from '../../core/storage';
import { uid } from '../tasks/shared';

type PdfNative = {
  writePdf?: (title: string, content: string, fileName: string) => Promise<string>;
  openFile?: (uri: string, mime: string) => boolean;
  shareFile?: (uri: string, mime: string) => boolean;
};
const native = (): PdfNative => (Ponto as unknown as PdfNative | null) ?? {};

/** A versão instalada da app tem a função nativa de criar PDF? */
export const pdfAvailable = () => typeof native().writePdf === 'function';
export const PDF_MISSING = 'Criar PDF precisa da versão Android actualizada do NOTHING. Instale a versão mais recente e tente de novo.';

export type PdfSource = 'notas' | 'tarefas' | 'carteira' | 'treino' | 'texto';
export type PdfFile = { id: string; title: string; uri: string; createdAt: number; source: PdfSource };
const KEY = 'pdf:files';
export const SOURCE_LABEL: Record<PdfSource, string> = { notas: 'Notas', tarefas: 'Tarefas', carteira: 'Carteira', treino: 'Treino', texto: 'Texto' };

export const listPdfs = () => load<PdfFile[]>(KEY, []);
const subs = new Set<() => void>();
/** Avisa quando a lista de PDF muda (por exemplo, depois de exportar uma nota). */
export function onPdfsChanged(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }
const changed = () => subs.forEach((f) => f());
export async function forgetPdf(id: string) {
  const all = await listPdfs();
  await save(KEY, all.filter((f) => f.id !== id));
  changed();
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
      out.push(check ? `<li>${check[1].trim() ? '&#9745;' : '&#9744;'} ${inline(check[2])}</li>` : `<li>${inline(bullet![1])}</li>`);
      continue;
    }
    if (inList) { out.push('</ul>'); inList = false; }
    if (/^# /.test(l)) out.push(`<h2>${inline(l.slice(2))}</h2>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  if (inList) out.push('</ul>');
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;font-size:12pt;line-height:1.55;color:#111;margin:32px}h1{font-size:22pt;margin:0 0 16px}h2{font-size:15pt;margin:18px 0 6px}ul{padding-left:18px}li{margin:3px 0}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:6px 4px;text-align:left;font-size:10.5pt}.m{color:#666;font-size:10pt}</style></head><body><h1>${esc(title)}</h1>${out.join('\n')}</body></html>`;
}

/** Tabela HTML simples para relatórios (Carteira, Treino). */
export function tableHtml(title: string, intro: string, head: string[], rows: string[][]) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;font-size:11pt;color:#111;margin:32px}h1{font-size:20pt;margin:0 0 6px}.m{color:#666;font-size:10pt;margin-bottom:16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:6px 4px;text-align:left;font-size:10pt}th{color:#555}</style></head><body><h1>${esc(title)}</h1><div class="m">${esc(intro)}</div><table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
}

const safeName = (s: string) => (s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'documento').slice(0, 48);

/**
 * Cria o PDF com a função nativa e regista-o na app PDF.
 * Devolve o ficheiro criado, ou null (com aviso ao utilizador) se não foi possível.
 */
export async function createPdf(title: string, html: string, source: PdfSource): Promise<PdfFile | null> {
  const fn = native().writePdf;
  if (typeof fn !== 'function') { Alert.alert('PDF indisponível', PDF_MISSING); return null; }
  try {
    const fileName = `${safeName(title)}-${Date.now().toString(36)}.pdf`;
    const uri = await fn(title || 'Documento', html, fileName);
    if (!uri) throw new Error('sem ficheiro');
    const file: PdfFile = { id: uid(), title: title || 'Documento', uri, createdAt: Date.now(), source };
    const all = await listPdfs();
    await save(KEY, [file, ...all].slice(0, 300));
    changed();
    return file;
  } catch {
    Alert.alert('Não foi possível criar o PDF', 'O telefone não conseguiu gravar o ficheiro. Verifique o espaço livre e tente de novo.');
    return null;
  }
}

/** Abre o PDF no visualizador do sistema. */
export async function openPdf(uri: string) {
  const n = native();
  try {
    if (typeof n.openFile === 'function' && n.openFile(uri, 'application/pdf')) return true;
    await Linking.openURL(uri);
    return true;
  } catch {
    Alert.alert('Não foi possível abrir o PDF', 'Não foi encontrada uma app para ver PDF. Instale um visualizador de PDF e tente de novo.');
    return false;
  }
}

/** Partilha o PDF; sem função nativa, partilha o endereço do ficheiro. */
export async function sharePdf(file: PdfFile) {
  const n = native();
  try {
    if (typeof n.shareFile === 'function' && n.shareFile(file.uri, 'application/pdf')) return;
    await Share.share({ title: file.title, message: file.uri, url: file.uri });
  } catch {
    Alert.alert('Não foi possível partilhar', 'Tente de novo dentro de instantes.');
  }
}

/** Cria o PDF e pergunta se quer abrir já. */
export async function exportAndOffer(title: string, html: string, source: PdfSource) {
  const f = await createPdf(title, html, source);
  if (!f) return;
  Alert.alert('PDF criado', `${f.title} ficou guardado na app PDF.`, [
    { text: 'Fechar', style: 'cancel' },
    { text: 'Partilhar', onPress: () => { sharePdf(f); } },
    { text: 'Abrir', onPress: () => { openPdf(f.uri); } },
  ]);
}
