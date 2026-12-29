// Conversas: subir e descarregar anexos cifrados.
//
// 1. O ficheiro é cifrado no telefone, aos blocos de 64 KiB (mediaCripto.ts), para um ficheiro temporário.
// 2. A app pede à função chatmedia (db/neon/functions/chatmedia) um endereço de envio assinado, válido 5 minutos.
//    A função confirma o JWT do Neon Auth e que a pessoa é membro da conversa; regista o objecto (só o
//    tamanho, a conversa e quem enviou) e devolve o endereço. A app nunca tem credenciais do armazenamento.
// 3. O ficheiro cifrado sobe directamente para o Neon Object Storage (PUT), com progresso e cancelamento.
// 4. A chave aleatória do anexo segue dentro da mensagem cifrada ponta a ponta. O servidor guarda só bytes cifrados.
// Para descarregar, a app pede um endereço de leitura assinado (1 hora), descarrega para a cache e decifra
// aos blocos para um ficheiro local. Os ficheiros decifrados ficam na cache da app (o Android não os mostra
// a outras apps) e podem ser apagados em Definições, Armazenamento.
import * as FS from 'expo-file-system/legacy';
import { accessToken, ChatError } from '@nothing/services/neon';
import { env } from '@nothing/core/env';
import { load, save } from '@nothing/core/storage';
import { fromBase64, toBase64 } from './crypto';
import { MEDIA_CHUNK, MEDIA_HEADER, cipherChunks, createDecryptor, createEncryptor } from './mediaCripto';
import { serverCaps } from './backend';
import type { Attachment } from './conteudo';
import type { Job } from './anexos';

const BASE = (process.env.EXPO_PUBLIC_NEON_CHATMEDIA_URL || env.neonChatRtUrl.replace('-chatrt.', '-chatmedia.')).replace(/\/+$/, '');
const DIR = () => `${FS.cacheDirectory ?? ''}conversas/`;

async function call<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ChatError('Sem ligação ao serviço de anexos.', 'offline');
  }
  if (res.status === 401) throw new ChatError('A sessão terminou. Entre de novo para continuar.', 'auth');
  if (res.status === 403) throw new ChatError('Não tem acesso a esta conversa.', 'input');
  if (res.status === 413) throw new ChatError('O ficheiro é grande demais.', 'input');
  if (res.status === 429) throw new ChatError('Está a enviar anexos depressa demais. Espere um pouco.', 'input');
  if (!res.ok) throw new ChatError('O serviço de anexos não respondeu como esperado.', 'server', String(res.status));
  return (await res.json()) as T;
}

let available: boolean | null = null;
/** Há migração 009 e a função chatmedia responde? */
export async function mediaAvailable(force = false): Promise<boolean> {
  if (available !== null && !force) return available;
  const caps = await serverCaps(force).catch(() => ({ media: false }));
  if (!caps.media) return (available = false);
  try {
    const r = await fetch(`${BASE}/saude`, { method: 'GET' });
    available = r.ok;
  } catch { available = false; }
  return available;
}

async function ensureDir() {
  const info = await FS.getInfoAsync(DIR());
  if (!info.exists) await FS.makeDirectoryAsync(DIR(), { intermediates: true });
}

/** Cifra um ficheiro do telefone aos blocos para um ficheiro temporário. Devolve a chave e o tamanho cifrado. */
export async function encryptFile(uri: string, size: number, onProgress?: (p: number) => void, cancelled?: () => boolean): Promise<{ out: string; key: string; cipherSize: number }> {
  await ensureDir();
  const out = `${DIR()}up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.bin`;
  const enc = createEncryptor();
  await FS.writeAsStringAsync(out, toBase64(enc.header), { encoding: FS.EncodingType.Base64 });
  let written = MEDIA_HEADER;
  const total = Math.max(1, Math.ceil(size / MEDIA_CHUNK));
  for (let i = 0; i < total; i++) {
    if (cancelled?.()) { await FS.deleteAsync(out, { idempotent: true }); throw new ChatError('Cancelado.', 'input', 'cancelled'); }
    const position = i * MEDIA_CHUNK;
    const length = Math.min(MEDIA_CHUNK, size - position);
    const chunk = length > 0 ? fromBase64(await FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64, position, length })) : new Uint8Array(0);
    if (!chunk) throw new ChatError('Não foi possível ler o ficheiro.', 'input');
    const c = enc.push(chunk, i === total - 1);
    await FS.writeAsStringAsync(out, toBase64(c), { encoding: FS.EncodingType.Base64, append: true });
    written += c.length;
    onProgress?.((i + 1) / total);
  }
  return { out, key: toBase64(enc.key), cipherSize: written };
}

export type UploadHandle = { promise: Promise<{ objeto: string; chave: string }>; cancel: () => void };

/**
 * Cifra e sobe um anexo. O progresso vai de 0 a 1 (cifra até 0,2; envio de 0,2 a 1).
 * conversationId vazio: anexo de um estado (a função só deixa ler a quem está no público do estado).
 */
export function uploadAttachment(input: { uri: string; size: number; conversationId: string; mime: string }, onProgress: (p: number) => void): UploadHandle {
  let cancelled = false;
  let task: FS.UploadTask | null = null;
  const promise = (async () => {
    const enc = await encryptFile(input.uri, input.size, (p) => onProgress(p * 0.2), () => cancelled);
    try {
      const up = await call<{ key: string; url: string; headers?: Record<string, string> }>('/enviar', { conversation_id: input.conversationId || null, size: enc.cipherSize });
      if (cancelled) throw new ChatError('Cancelado.', 'input', 'cancelled');
      task = FS.createUploadTask(up.url, enc.out, { httpMethod: 'PUT', uploadType: FS.FileSystemUploadType.BINARY_CONTENT, headers: { 'Content-Type': 'application/octet-stream', ...(up.headers ?? {}) } },
        (d) => { if (d.totalBytesExpectedToSend > 0) onProgress(0.2 + 0.8 * (d.totalBytesSent / d.totalBytesExpectedToSend)); });
      const res = await task.uploadAsync();
      if (cancelled) throw new ChatError('Cancelado.', 'input', 'cancelled');
      if (!res || res.status < 200 || res.status >= 300) throw new ChatError('O envio do anexo falhou.', 'server', String(res?.status ?? ''));
      await call('/confirmar', { key: up.key });
      onProgress(1);
      return { objeto: up.key, chave: enc.key };
    } finally {
      FS.deleteAsync(enc.out, { idempotent: true }).catch(() => {});
    }
  })();
  return { promise, cancel: () => { cancelled = true; task?.cancelAsync().catch(() => {}); } };
}

/** Sobe bytes já cifrados (miniaturas, autocolantes grandes, estados). */
export async function uploadSmall(cipher: Uint8Array, conversationId: string): Promise<string> {
  await ensureDir();
  const tmp = `${DIR()}up-${Date.now().toString(36)}.bin`;
  await FS.writeAsStringAsync(tmp, toBase64(cipher), { encoding: FS.EncodingType.Base64 });
  try {
    const up = await call<{ key: string; url: string; headers?: Record<string, string> }>('/enviar', { conversation_id: conversationId || null, size: cipher.length });
    const res = await FS.uploadAsync(up.url, tmp, { httpMethod: 'PUT', uploadType: FS.FileSystemUploadType.BINARY_CONTENT, headers: { 'Content-Type': 'application/octet-stream', ...(up.headers ?? {}) } });
    if (res.status < 200 || res.status >= 300) throw new ChatError('O envio falhou.', 'server', String(res.status));
    await call('/confirmar', { key: up.key });
    return up.key;
  } finally {
    FS.deleteAsync(tmp, { idempotent: true }).catch(() => {});
  }
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'application/pdf': 'pdf' };
const localName = (a: Pick<Attachment, 'id' | 'mime' | 'nome'>) => {
  const ext = EXT[a.mime] ?? (a.nome?.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? 'bin');
  return `${DIR()}m-${a.id.replace(/[^A-Za-z0-9]/g, '').slice(-24)}.${ext}`;
};

const downloads = new Map<string, Promise<string>>();

/** Ficheiro local decifrado, se já foi descarregado. */
export async function localCopy(a: Pick<Attachment, 'id' | 'mime' | 'nome'>): Promise<string | null> {
  const p = localName(a);
  const info = await FS.getInfoAsync(p);
  return info.exists ? p : null;
}

/** Descarrega e decifra um anexo para a cache. Devolve o ficheiro local. */
export function downloadAttachment(a: Attachment, conversationId: string, onProgress?: (p: number) => void): Promise<string> {
  const running = downloads.get(a.id);
  if (running) return running;
  const job = (async () => {
    const existing = await localCopy(a);
    if (existing) return existing;
    await ensureDir();
    const key = fromBase64(a.k);
    if (!key || key.length !== 32) throw new ChatError('Anexo com chave inválida.', 'input');
    const { url } = await call<{ url: string }>('/ler', { conversation_id: conversationId || null, key: a.id });
    const tmp = `${DIR()}down-${Date.now().toString(36)}.bin`;
    const dl = FS.createDownloadResumable(url, tmp, {}, (d) => { if (d.totalBytesExpectedToWrite > 0) onProgress?.(0.85 * d.totalBytesWritten / d.totalBytesExpectedToWrite); });
    const r = await dl.downloadAsync();
    if (!r || r.status < 200 || r.status >= 300) { await FS.deleteAsync(tmp, { idempotent: true }); throw new ChatError('Não foi possível descarregar o anexo.', 'server', String(r?.status ?? '')); }
    const out = localName(a);
    try {
      const info = await FS.getInfoAsync(tmp);
      const size = info.exists ? (info as { size?: number }).size ?? 0 : 0;
      const header = fromBase64(await FS.readAsStringAsync(tmp, { encoding: FS.EncodingType.Base64, position: 0, length: MEDIA_HEADER }));
      const dec = header ? createDecryptor(key, header) : null;
      if (!dec) throw new ChatError('O anexo não é um ficheiro cifrado das Conversas.', 'input');
      const parts = cipherChunks(size);
      let first = true;
      for (let i = 0; i < parts.length; i++) {
        const ch = fromBase64(await FS.readAsStringAsync(tmp, { encoding: FS.EncodingType.Base64, position: parts[i].start, length: parts[i].length }));
        const p = ch ? dec.push(ch, parts[i].final) : null;
        if (!p) { await FS.deleteAsync(out, { idempotent: true }); throw new ChatError('O anexo foi alterado ou está incompleto. Não é mostrado.', 'input', 'tampered'); }
        await FS.writeAsStringAsync(out, toBase64(p), { encoding: FS.EncodingType.Base64, append: !first });
        first = false;
        onProgress?.(0.85 + 0.15 * (i + 1) / parts.length);
      }
      if (!dec.done()) { await FS.deleteAsync(out, { idempotent: true }); throw new ChatError('O anexo está incompleto.', 'input', 'tampered'); }
      return out;
    } finally {
      FS.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    }
  })().finally(() => downloads.delete(a.id));
  downloads.set(a.id, job);
  return job;
}

/** Espaço ocupado pelos anexos decifrados na cache. */
export async function cacheUsage(): Promise<{ files: number; bytes: number }> {
  try {
    const names = await FS.readDirectoryAsync(DIR());
    let bytes = 0;
    for (const n of names) { const i = await FS.getInfoAsync(DIR() + n); if (i.exists) bytes += (i as { size?: number }).size ?? 0; }
    return { files: names.length, bytes };
  } catch { return { files: 0, bytes: 0 }; }
}

export async function clearCache() {
  await FS.deleteAsync(DIR(), { idempotent: true }).catch(() => {});
}

/** Ficheiros escolhidos para ver uma vez: apagados da cache logo que fechados. */
export async function forgetLocalCopy(a: Pick<Attachment, 'id' | 'mime' | 'nome'>) {
  await FS.deleteAsync(localName(a), { idempotent: true }).catch(() => {});
}

// ---------------------------------------------------------------------------
// Fila guardada no telefone (sobrevive a fechar a app)
// ---------------------------------------------------------------------------

export const loadJobs = () => load<Job[]>('chat:media:jobs', []);
export const saveJobs = (jobs: Job[]) => save('chat:media:jobs', jobs.filter((j) => j.estado !== 'cancelado').slice(-100));

/** Miniatura feita pelo módulo nativo, se a versão instalada o tiver (ver docs/CONVERSAS.md). */
export async function nativeThumbnail(uri: string): Promise<string | undefined> {
  try {
    const mod = (await import('@nothing/native')).Ponto as unknown as { imageThumbnail?: (uri: string, maxSide: number, quality: number) => Promise<string | null> } | null;
    if (!mod || typeof mod.imageThumbnail !== 'function') return undefined;
    const b64 = await mod.imageThumbnail(uri, 96, 60);
    return b64 && b64.length < 12000 ? b64 : undefined;
  } catch { return undefined; }
}
