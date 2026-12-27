// Ficheiros da app PDF: leitura aos pedaços para o visualizador e PDF descarregados da Internet.
// Os PDF da Internet ficam numa pasta própria do NOTHING e numa lista própria desta app.
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { load, save } from '@nothing/core/storage';
import { uid } from '@nothing/services/productivity/shared';
import { MAX_VIEW_BYTES, cleanLocal, looksLikePdf, readPlan, titleFromUrl, type LocalPdf } from './logic';
import { chunks } from './viewer';

/** Tamanho do ficheiro em bytes, ou null se não existir. Lança erro se não for possível ler. */
export async function fileSize(uri: string): Promise<number | null> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) return null;
  return 'size' in info && typeof info.size === 'number' ? info.size : 0;
}

export type Feed =
  | { kind: 'parts'; total: number; read: (i: number) => Promise<string> }
  | { kind: 'whole'; parts: string[] }
  | { kind: 'error'; message: string };

const FAR_TOO_BIG = (mb: number) => `Este PDF tem mais de ${mb} MB e é grande demais para abrir com segurança neste telefone.`;

/**
 * Prepara a leitura do ficheiro aos pedaços (cada pedaço só é lido quando a página confirma o anterior).
 * Se o telefone não permitir ler por posições, lê o ficheiro inteiro, só até 25 MB.
 */
export async function prepareFeed(uri: string, maxBytes = MAX_VIEW_BYTES): Promise<Feed> {
  if (!uri) return { kind: 'error', message: 'Falta o endereço do documento. Volte à lista e abra-o de novo.' };
  let size: number | null;
  try { size = await fileSize(uri); } catch { return { kind: 'error', message: 'Não foi possível ler o ficheiro. Tente de novo.' }; }
  if (size === null) return { kind: 'error', message: 'O ficheiro já não está no telefone. Pode ter sido apagado ou movido.' };
  if (size === 0) return { kind: 'error', message: 'O ficheiro está vazio.' };
  if (size > maxBytes) return { kind: 'error', message: FAR_TOO_BIG(Math.round(maxBytes / 1024 / 1024)) };
  const plan = readPlan(size);
  try {
    const first = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position: plan[0].position, length: plan[0].length });
    if (!first) throw new Error('vazio');
    return {
      kind: 'parts',
      total: plan.length,
      read: (i) => (i === 0 ? Promise.resolve(first) : FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position: plan[i].position, length: plan[i].length })),
    };
  } catch {
    if (size > 25 * 1024 * 1024) return { kind: 'error', message: FAR_TOO_BIG(25) };
    try {
      const all = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      return all ? { kind: 'whole', parts: chunks(all) } : { kind: 'error', message: 'O ficheiro está vazio.' };
    } catch {
      return { kind: 'error', message: 'Não foi possível ler o ficheiro. Tente de novo.' };
    }
  }
}

/* ---------- PDF da Internet ---------- */

const KEY = 'pdf:internet';
const DIR = () => (FileSystem.documentDirectory ? `${FileSystem.documentDirectory}pdf-internet/` : null);

export async function listLocal(): Promise<LocalPdf[]> {
  const all = cleanLocal(await load<unknown>(KEY, []));
  const out: LocalPdf[] = [];
  for (const f of all) {
    try { if ((await FileSystem.getInfoAsync(f.uri)).exists) out.push(f); } catch { out.push(f); }
  }
  if (out.length !== all.length) save(KEY, out);
  return out;
}

export async function removeLocal(f: LocalPdf) {
  try { await FileSystem.deleteAsync(f.uri, { idempotent: true }); } catch {}
  const all = cleanLocal(await load<unknown>(KEY, []));
  await save(KEY, all.filter((x) => x.id !== f.id));
}

export async function renameLocal(f: LocalPdf, title: string): Promise<LocalPdf> {
  const next = { ...f, title: title.trim() || 'Documento' };
  const all = cleanLocal(await load<unknown>(KEY, []));
  await save(KEY, all.map((x) => (x.id === f.id ? next : x)));
  return next;
}

export type Download = { promise: Promise<LocalPdf>; cancel: () => void };

/** Descarrega um PDF (só https) para o telefone, com progresso de 0 a 1, e regista-o na lista. */
export function downloadPdf(url: string, onProgress: (p: number | null) => void): Download {
  const dir = DIR();
  let cancelled = false;
  let task: FileSystem.DownloadResumable | null = null;
  const id = uid();
  const target = dir ? `${dir}${id}.pdf` : '';
  const fail = async (message: string): Promise<never> => {
    if (target) await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
    throw new Error(message);
  };
  const promise = (async () => {
    if (!dir) throw new Error('Este aparelho não tem uma pasta onde guardar o ficheiro.');
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    let tooBig = false;
    task = FileSystem.createDownloadResumable(url, target, {}, (d) => {
      const total = d.totalBytesExpectedToWrite;
      if ((total > MAX_VIEW_BYTES || d.totalBytesWritten > MAX_VIEW_BYTES) && !tooBig) { tooBig = true; task?.cancelAsync().catch(() => {}); return; }
      onProgress(total > 0 ? Math.min(1, d.totalBytesWritten / total) : null);
    });
    let res: FileSystem.FileSystemDownloadResult | undefined;
    try { res = await task.downloadAsync(); } catch { res = undefined; }
    if (tooBig) return fail(`O ficheiro tem mais de ${Math.round(MAX_VIEW_BYTES / 1024 / 1024)} MB e é grande demais para abrir aqui.`);
    if (cancelled) return fail('Cancelado.');
    if (!res) return fail('Não foi possível descarregar. Verifique a ligação à Internet e o endereço.');
    if (res.status < 200 || res.status >= 300) return fail(`O servidor respondeu com o erro ${res.status}. Confirme o endereço.`);
    const size = await fileSize(target).catch(() => 0);
    if (!size) return fail('O ficheiro descarregado está vazio.');
    const head = await FileSystem.readAsStringAsync(target, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 6 }).catch(() => '');
    const type = String(res.headers?.['content-type'] ?? res.headers?.['Content-Type'] ?? '');
    if (!looksLikePdf(type, head)) return fail('Este endereço não devolve um PDF. Pode ser uma página web com o documento lá dentro.');
    const file: LocalPdf = { id, title: titleFromUrl(url), uri: target, url, createdAt: Date.now(), bytes: size ?? undefined };
    const all = cleanLocal(await load<unknown>(KEY, []));
    await save(KEY, [file, ...all.filter((x) => x.url !== url)].slice(0, 200));
    for (const old of all.filter((x) => x.url === url)) FileSystem.deleteAsync(old.uri, { idempotent: true }).catch(() => {});
    return file;
  })();
  return { promise, cancel: () => { cancelled = true; task?.cancelAsync().catch(() => {}); } };
}

/**
 * Escolhe um PDF guardado no telefone (Transferências, Drive, cartão) e copia-o para o NOTHING,
 * para abrir aqui. Devolve null se a pessoa cancelar.
 */
export async function importFromPhone(): Promise<LocalPdf | null> {
  const dir = DIR();
  if (!dir) throw new Error('Este aparelho não tem uma pasta onde guardar o ficheiro.');
  const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  if (typeof a.size === 'number' && a.size > MAX_VIEW_BYTES) {
    throw new Error(`Este PDF tem mais de ${Math.round(MAX_VIEW_BYTES / 1024 / 1024)} MB e é grande demais para abrir com segurança neste telefone.`);
  }
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const id = uid();
  const target = `${dir}${id}.pdf`;
  await FileSystem.copyAsync({ from: a.uri, to: target });
  FileSystem.deleteAsync(a.uri, { idempotent: true }).catch(() => {});
  const head = await FileSystem.readAsStringAsync(target, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 6 }).catch(() => '');
  if (!looksLikePdf(a.mimeType ?? '', head)) {
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
    throw new Error('O ficheiro escolhido não é um PDF.');
  }
  const size = await fileSize(target).catch(() => null);
  const title = (a.name || 'Documento').replace(/\.pdf$/i, '').trim() || 'Documento';
  const file: LocalPdf = { id, title, uri: target, url: '', createdAt: Date.now(), bytes: size ?? a.size ?? undefined };
  const all = cleanLocal(await load<unknown>(KEY, []));
  await save(KEY, [file, ...all].slice(0, 200));
  return file;
}
