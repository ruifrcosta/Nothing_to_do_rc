import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import { load, save } from './storage';

/*
 * Modelo de linguagem do FDAIE, a correr no próprio telefone (llama.cpp através do llama.rn).
 * Não há servidor nem chave: a conversa não sai do aparelho.
 * O ficheiro do modelo descarrega-se uma vez, a pedido da pessoa, e fica guardado na app.
 * Modelos Qwen2.5 Instruct em GGUF, licença Apache 2.0.
 */

export type ModelId = 'qwen-0.5b' | 'qwen-1.5b';
export const MODELS: { id: ModelId; label: string; detail: string; file: string; url: string; bytes: number; ramGb: number }[] = [
  {
    id: 'qwen-0.5b', label: 'Leve', detail: 'Qwen2.5 0.5B, 470 MB. Rápido em qualquer telefone.',
    file: 'qwen2.5-0.5b-instruct-q4_k_m.gguf', bytes: 491400032, ramGb: 2,
    url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
  },
  {
    id: 'qwen-1.5b', label: 'Completo', detail: 'Qwen2.5 1.5B, 1,1 GB. Respostas melhores, pede 4 GB de RAM.',
    file: 'qwen2.5-1.5b-instruct-q4_k_m.gguf', bytes: 1117320736, ramGb: 4,
    url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
  },
];

const DIR = (FS.documentDirectory ?? '') + 'models/';
const pathOf = (id: ModelId) => DIR + MODELS.find((m) => m.id === id)!.file;

export type LlmState =
  | { status: 'none' }
  | { status: 'downloading'; id: ModelId; progress: number }
  | { status: 'ready'; id: ModelId }
  | { status: 'error'; message: string };

let state: LlmState = { status: 'none' };
const subs = new Set<(s: LlmState) => void>();
function set(s: LlmState) { state = s; subs.forEach((f) => f(s)); }

let ctx: any = null;
let ctxId: ModelId | null = null;
let task: FS.DownloadResumable | null = null;

/** Lê do disco que modelo está instalado. Corre ao abrir o FDAIE. */
export async function refreshLlm() {
  if (Platform.OS !== 'android' || state.status === 'downloading') return state;
  const chosen = await load<ModelId | null>('fdaie:model', null);
  for (const id of [chosen, ...MODELS.map((m) => m.id)].filter(Boolean) as ModelId[]) {
    const info = await FS.getInfoAsync(pathOf(id));
    if (info.exists && (info as any).size >= MODELS.find((m) => m.id === id)!.bytes * 0.99) { set({ status: 'ready', id }); return state; }
  }
  set({ status: 'none' });
  return state;
}

export function useLlm() {
  const [s, setS] = useState<LlmState>(state);
  useEffect(() => { subs.add(setS); refreshLlm(); return () => { subs.delete(setS); }; }, []);
  return s;
}

/** Descarrega o modelo escolhido, com progresso, e confirma o tamanho antes de o dar como pronto. */
export async function downloadModel(id: ModelId) {
  const m = MODELS.find((x) => x.id === id)!;
  try {
    const free = await FS.getFreeDiskStorageAsync();
    if (free < m.bytes * 1.2) return set({ status: 'error', message: `Faltam ${Math.ceil((m.bytes * 1.2 - free) / 1e6)} MB de espaço livre para o modelo ${m.label}.` });
    await FS.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
    const part = pathOf(id) + '.part';
    set({ status: 'downloading', id, progress: 0 });
    task = FS.createDownloadResumable(m.url, part, {}, (p) => {
      const total = p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : m.bytes;
      set({ status: 'downloading', id, progress: Math.min(1, p.totalBytesWritten / total) });
    });
    const r = await task.downloadAsync();
    task = null;
    if (!r || r.status >= 400) throw new Error(`HTTP ${r?.status ?? '?'}`);
    const info = await FS.getInfoAsync(part);
    if (!info.exists || (info as any).size < m.bytes * 0.99) throw new Error('ficheiro incompleto');
    await FS.moveAsync({ from: part, to: pathOf(id) });
    await save('fdaie:model', id);
    set({ status: 'ready', id });
  } catch (e: any) {
    task = null;
    if (state.status === 'none') return; // cancelado
    set({ status: 'error', message: `Não consegui descarregar o modelo (${e?.message ?? 'erro'}). Verifique a internet e tente de novo.` });
  }
}

export async function cancelDownload() {
  const t = task; task = null;
  set({ status: 'none' });
  try { await t?.pauseAsync(); } catch {}
  for (const m of MODELS) await FS.deleteAsync(pathOf(m.id) + '.part', { idempotent: true }).catch(() => {});
}

export async function removeModel(id: ModelId) {
  if (ctxId === id) await releaseLlm();
  await FS.deleteAsync(pathOf(id), { idempotent: true });
  await refreshLlm();
}

export async function releaseLlm() {
  try { await ctx?.release(); } catch {}
  ctx = null; ctxId = null;
}

async function context() {
  if (state.status !== 'ready') throw new Error('no_model');
  if (ctx && ctxId === state.id) return ctx;
  await releaseLlm();
  const { initLlama } = await import('llama.rn');
  // Contexto curto e lotes grandes: menos memória e a leitura do pedido (a parte mais lenta num telefone) mais rápida.
  ctx = await initLlama({ model: pathOf(state.id), n_ctx: 1536, n_batch: 512, n_ubatch: 512, n_threads: 4, n_gpu_layers: 0, use_mlock: false, use_mmap: true });
  ctxId = state.id;
  return ctx;
}

/** Carrega o modelo em memória antes de ser preciso (ao abrir o FDAIE), para a primeira resposta não esperar. */
export async function warmUp() {
  try { if (state.status === 'ready') await context(); } catch {}
}

export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string };
const STOP = ['<|im_end|>', '<|endoftext|>', '</s>'];

/** Conversa livre: devolve o texto e vai mostrando a resposta enquanto é gerada. */
export async function chat(messages: ChatMsg[], onText?: (s: string) => void): Promise<string> {
  const c = await context();
  let acc = '';
  const r = await c.completion(
    { messages, n_predict: 220, temperature: 0.6, top_p: 0.9, stop: STOP },
    (d: { token: string }) => { acc += d.token; onText?.(acc); },
  );
  return (r?.text ?? acc).trim();
}

/** Resposta com estrutura fixa (JSON), para o modelo escolher uma acção do NOTHING sem inventar formatos. */
export async function structured<T>(messages: ChatMsg[], schema: object): Promise<T | null> {
  const c = await context();
  const r = await c.completion({
    messages, n_predict: 96, temperature: 0.1, stop: STOP,
    response_format: { type: 'json_schema', json_schema: { strict: true, schema } },
  });
  try { return JSON.parse(r.text) as T; } catch { return null; }
}

export async function stopGenerating() { try { await ctx?.stopCompletion(); } catch {} }
