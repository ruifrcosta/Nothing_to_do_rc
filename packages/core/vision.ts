import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import { load, save } from './storage';
import { THERMAL_SEVERE, formatBytes, memoryNow, readDeviceSpecs, thermalNow, type DeviceSpecs } from './device';
import { onMemoryNeeded, releaseLlm, stopGenerating, threadsFor } from './llm';
import { SOLO } from './solo';
import { getJson } from './http';
import { confirmarFicheiro, prepararDescarga } from './modelosIntegridade';

/*
 * Modelo de visão no próprio telefone (llama.cpp com projector multimodal, através do llama.rn).
 * A fotografia é lida no aparelho e nunca é enviada para nenhum servidor.
 * Segue as regras do gestor de modelos do FDAIE (llm.ts): nada se descarrega sozinho, a pessoa escolhe,
 * só se deixa descarregar o que a memória e o espaço do telefone aguentam, um só modelo de visão
 * carregado de cada vez e um pedido de cada vez.
 * Cada modelo tem dois ficheiros GGUF do Hugging Face (ggml-org): o modelo e o projector de imagem (mmproj).
 * Tamanhos exactos confirmados no Hugging Face.
 */

export type VisionId = 'smolvlm2-500m' | 'qwen2.5-vl-3b';

export type VisionModel = {
  id: VisionId;
  /** Nome curto mostrado na lista. */
  label: string;
  /** Uma linha: para que serve. */
  detail: string;
  repo: string;
  file: string; url: string; bytes: number;
  mmproj: string; mmprojUrl: string; mmprojBytes: number;
  licence: string;
  /** Termos que a pessoa aceita ao descarregar (licenças que não são Apache 2.0 nem MIT). */
  terms: string | null;
  licenceUrl: string;
  /** Qualidade em português. */
  pt: string;
  /** Qualidade relativa do reconhecimento (0 a 5). */
  tier: number;
};

const hf = (repo: string, file: string) => `https://huggingface.co/${repo}/resolve/main/${file}`;
const vmodel = (m: Omit<VisionModel, 'url' | 'mmprojUrl'>): VisionModel => ({ ...m, url: hf(m.repo, m.file), mmprojUrl: hf(m.repo, m.mmproj) });

export const VISION_MODELS: VisionModel[] = [
  vmodel({
    id: 'smolvlm2-500m', label: 'Visão leve', detail: 'SmolVLM2 500M. Rápido e leve: reconhece os alimentos principais do prato.',
    repo: 'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
    file: 'SmolVLM2-500M-Video-Instruct-Q8_0.gguf', bytes: 436808704,
    mmproj: 'mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf', mmprojBytes: 108785184,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/HuggingFaceTB/SmolVLM2-500M-Video-Instruct',
    pt: 'Feito para inglês: os nomes podem vir em inglês e são traduzidos pela tabela.', tier: 1,
  }),
  vmodel({
    id: 'qwen2.5-vl-3b', label: 'Visão precisa', detail: 'Qwen2.5-VL 3B. Reconhece melhor pratos misturados e porções. Pede um telefone com bastante memória.',
    repo: 'ggml-org/Qwen2.5-VL-3B-Instruct-GGUF',
    file: 'Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf', bytes: 1929901056,
    mmproj: 'mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf', mmprojBytes: 844757728,
    licence: 'Qwen Research License', terms: 'Licença de investigação da Alibaba: só permite uso não comercial. Ao descarregar, aceita esses termos.',
    licenceUrl: 'https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct/blob/main/LICENSE',
    pt: 'Bom português.', tier: 4,
  }),
];

const DIR = (FS.documentDirectory ?? '') + 'models/vision/';
const isId = (x: unknown): x is VisionId => typeof x === 'string' && VISION_MODELS.some((m) => m.id === x);
export const visionOf = (id: VisionId) => VISION_MODELS.find((m) => m.id === id) ?? VISION_MODELS[0];
/** Tamanho total a descarregar (modelo e projector). */
export const visionBytes = (m: VisionModel) => m.bytes + m.mmprojBytes;
const modelPath = (id: VisionId) => DIR + visionOf(id).file;
const projPath = (id: VisionId) => DIR + visionOf(id).mmproj;

/* ---------- regras de compatibilidade ---------- */

const GB = 1e9;
/** Memória que o modelo pede: (modelo + projector) x 1,6 + 1,3 GB (a imagem codificada ocupa mais do que o texto). */
export const needVisionRam = (m: VisionModel) => visionBytes(m) * 1.6 + 1.3 * GB;
/** Memória com folga, para o recomendado: tamanho x 2,5 + 2,5 GB. */
const comfyRam = (m: VisionModel) => visionBytes(m) * 2.5 + 2.5 * GB;
/** O Android reserva parte da memória: um telefone de 4 GB declara cerca de 3,7 GB. */
const usable = (total: number) => total * 1.1;
/** Espaço livre para descarregar: tamanho x 1,2 + 300 MB. */
export const needVisionStorage = (m: VisionModel) => visionBytes(m) * 1.2 + 300e6;
/** Sem leitura de memória (versão antiga da app): só modelos que pedem até 3 GB. */
const UNKNOWN_RAM_LIMIT = 3 * GB;

export type VisionVerdict = 'recomendado' | 'compativel' | 'pesado' | 'sem-espaco';
export type VisionAssessment = { verdict: VisionVerdict; reason: string | null; note: string | null };

/** Avalia um modelo de visão para este telefone. installed: os ficheiros já estão no telefone (o espaço não conta). */
export function assessVision(m: VisionModel, d: DeviceSpecs | null, installed = false, recommended: VisionId | null = null, os: string = Platform.OS): VisionAssessment {
  if (os !== 'android') return { verdict: 'pesado', reason: 'Os modelos no telefone só funcionam na app Android.', note: null };
  // As apps autónomas compilam sem o llama.rn (react-native.config.js): o motor só existe no launcher.
  if (SOLO) return { verdict: 'pesado', reason: 'Esta app autónoma não traz o motor dos modelos. A análise de fotografias funciona no NOTHING (launcher).', note: null };
  if (d && d.native && !d.arm64) return { verdict: 'pesado', reason: 'O motor do modelo precisa de um processador de 64 bits.', note: null };
  const need = needVisionRam(m);
  if (!d || d.totalRam == null) {
    if (need > UNKNOWN_RAM_LIMIT) return { verdict: 'pesado', reason: 'Não consegui ler a memória deste telefone. Actualize o NOTHING para usar este modelo.', note: null };
  } else if (usable(d.totalRam) < need) {
    return { verdict: 'pesado', reason: `Pede cerca de ${formatBytes(need)} de memória; este telefone tem ${formatBytes(d.totalRam)}.`, note: null };
  }
  if (!installed && d?.freeStorage != null && d.freeStorage < needVisionStorage(m)) {
    return { verdict: 'sem-espaco', reason: `Faltam ${formatBytes(needVisionStorage(m) - d.freeStorage)} de espaço livre para o descarregar.`, note: null };
  }
  let note: string | null = null;
  if (d?.native && m.bytes > 1.5 * GB && !d.dotprod) note = 'Este processador não tem instruções de produto escalar: a análise vai ser lenta.';
  else if (d?.totalRam != null && usable(d.totalRam) < comfyRam(m)) note = 'Cabe na memória, mas com pouca folga: feche outras apps antes de analisar.';
  else if (!d || d.totalRam == null) note = 'Não consegui ler a memória do telefone; este modelo é leve.';
  return { verdict: recommended === m.id ? 'recomendado' : 'compativel', reason: null, note };
}

/**
 * Modelo de visão recomendado: o leve, excepto quando o telefone tem memória de sobra para o preciso
 * (e um processador com produto escalar, para a análise não demorar minutos).
 */
export function recommendVision(d: DeviceSpecs | null, os: string = Platform.OS): VisionId | null {
  if (os !== 'android') return null;
  const light = VISION_MODELS[0], precise = VISION_MODELS[1];
  if (d && d.totalRam != null && d.dotprod && usable(d.totalRam) >= comfyRam(precise) && assessVision(precise, d, false, null, os).verdict === 'compativel') return precise.id;
  const a = assessVision(light, d, false, null, os);
  return a.verdict === 'compativel' ? light.id : null;
}

/* ---------- estado ---------- */

export type VisionManagerState = {
  installed: VisionId[];
  active: VisionId | null;
  download: { id: VisionId; progress: number; written: number } | null;
  error: string | null;
  /** Modelo carregado em memória neste momento. */
  loaded: VisionId | null;
  /** Já se leu o disco pelo menos uma vez (antes disso, "sem modelo" ainda não é certo). */
  checked: boolean;
};

let mgr: VisionManagerState = { installed: [], active: null, download: null, error: null, loaded: null, checked: false };
const subs = new Set<(s: VisionManagerState) => void>();
function patch(p: Partial<VisionManagerState>) {
  mgr = { ...mgr, ...p };
  subs.forEach((f) => f(mgr));
}

let ctx: any = null;
let ctxId: VisionId | null = null;
let task: FS.DownloadResumable | null = null;
let refreshing: Promise<VisionManagerState> | null = null;

async function sizeOf(path: string): Promise<number> {
  try {
    const info = await FS.getInfoAsync(path);
    return info.exists ? ((info as any).size ?? 0) : 0;
  } catch { return 0; }
}
async function filesOk(id: VisionId): Promise<boolean> {
  const m = visionOf(id);
  return (await sizeOf(modelPath(id))) >= m.bytes * 0.99 && (await sizeOf(projPath(id))) >= m.mmprojBytes * 0.99;
}

/** Lê do disco que modelos de visão estão instalados e qual está em uso. Nunca escolhe um modelo que o telefone não aguenta. */
export async function refreshVision(): Promise<VisionManagerState> {
  if (Platform.OS !== 'android') { if (!mgr.checked) patch({ checked: true }); return mgr; }
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const installed: VisionId[] = [];
    for (const m of VISION_MODELS) if (await filesOk(m.id)) installed.push(m.id);
    const chosen = await load<VisionId | null>('vision:model', null);
    let d: DeviceSpecs | null = null;
    try { d = await readDeviceSpecs(); } catch {}
    const fits = (id: VisionId) => assessVision(visionOf(id), d, true).verdict !== 'pesado';
    let active: VisionId | null = null;
    if (isId(chosen) && installed.includes(chosen) && fits(chosen)) active = chosen;
    else if (!chosen || !isId(chosen) || !installed.includes(chosen)) {
      active = installed.filter(fits).sort((a, b) => visionBytes(visionOf(a)) - visionBytes(visionOf(b)))[0] ?? null;
    }
    if (ctxId && ctxId !== active) await releaseVision();
    patch({ installed, active, checked: true });
    return mgr;
  })();
  try { return await refreshing; } finally { refreshing = null; }
}

export function useVisionManager() {
  const [s, setS] = useState<VisionManagerState>(mgr);
  useEffect(() => { subs.add(setS); setS(mgr); refreshVision().catch(() => {}); return () => { subs.delete(setS); }; }, []);
  return s;
}

/** Lê o estado actual (fora da análise de tipos, que não vê as mudanças feitas pelos avisos de progresso). */
function isDownloading(id: VisionId): boolean { const d = mgr.download as VisionManagerState['download']; return !!d && d.id === id; }

export function clearVisionError() { if (mgr.error) patch({ error: null }); }

/** SHA-256 confirmado de cada ficheiro de visão, guardado depois da confirmação (modelosIntegridade.ts). */
const shaKey = (repo: string, file: string) => `fdaie:visao-sha:${repo}/${file}`;
const getJsonHf = (url: string) => getJson<any>(url, { ttlMs: 0, retries: 1 });

/** O ficheiro foi confirmado por SHA-256? Ficheiros de versões anteriores confirmam-se uma vez, com a internet. */
async function fileVerified(repo: string, file: string, path: string): Promise<boolean> {
  if (await load<string | null>(shaKey(repo, file), null)) return true;
  const plano = await prepararDescarga(repo, file, getJsonHf).catch(() => null);
  if (!plano?.ok || !(await confirmarFicheiro(path, plano.sha256))) return false;
  await save(shaKey(repo, file), plano.sha256);
  return true;
}

/**
 * Descarrega um ficheiro para .part, confirma o tamanho e o SHA-256 (revisão fixa do catálogo ou do Hugging Face).
 * offset e total servem para o progresso conjunto dos dois ficheiros.
 */
async function fetchFile(id: VisionId, repo: string, file: string, dest: string, bytes: number, offset: number, total: number) {
  if ((await sizeOf(dest)) >= bytes * 0.99 && (await fileVerified(repo, file, dest))) return; // já estava completo e confirmado
  const part = dest + '.part';
  const plano = await prepararDescarga(repo, file, getJsonHf);
  if (!plano.ok) throw new Error('sem-resumo');
  task = FS.createDownloadResumable(plano.url, part, {}, (p) => {
    if (!isDownloading(id)) return;
    const written = offset + p.totalBytesWritten;
    patch({ download: { id, progress: Math.min(1, written / total), written } });
  });
  const r = await task.downloadAsync();
  task = null;
  if (!isDownloading(id)) throw new Error('cancelled');
  if (r && (r.status === 401 || r.status === 403)) throw new Error('terms');
  if (!r || r.status >= 400) throw new Error(`HTTP ${r?.status ?? '?'}`);
  if ((await sizeOf(part)) < bytes * 0.99) throw new Error('ficheiro incompleto');
  if (plano.size && (await sizeOf(part)) !== plano.size) throw new Error('ficheiro incompleto');
  if (!(await confirmarFicheiro(part, plano.sha256))) throw new Error('verificacao');
  await FS.deleteAsync(dest, { idempotent: true }).catch(() => {});
  await FS.moveAsync({ from: part, to: dest });
  await save(shaKey(repo, file), plano.sha256);
}

/** Descarrega o modelo de visão escolhido (modelo e projector), com progresso. Recusa modelos que o telefone não aguenta. */
export async function downloadVision(id: VisionId) {
  if (mgr.download) return patch({ error: 'Já está a descarregar um modelo de visão. Espere que acabe ou cancele.' });
  const m = visionOf(id);
  let d: DeviceSpecs | null = null;
  try { d = await readDeviceSpecs(true); } catch {}
  const a = assessVision(m, d, false);
  if (a.verdict === 'pesado' || a.verdict === 'sem-espaco') return patch({ error: `${m.label}: ${a.reason}` });
  const total = visionBytes(m);
  try {
    const free = await FS.getFreeDiskStorageAsync().catch(() => null);
    if (free != null && free < needVisionStorage(m)) return patch({ error: `Faltam ${formatBytes(needVisionStorage(m) - free)} de espaço livre para o modelo ${m.label}.` });
    await FS.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
    patch({ download: { id, progress: 0, written: 0 }, error: null });
    await fetchFile(id, m.repo, m.file, modelPath(id), m.bytes, 0, total);
    await fetchFile(id, m.repo, m.mmproj, projPath(id), m.mmprojBytes, m.bytes, total);
    patch({ download: null, installed: Array.from(new Set([...mgr.installed, id])) });
    await selectVision(id);
  } catch (e: any) {
    task = null;
    if (!isDownloading(id)) return; // cancelado
    await FS.deleteAsync(modelPath(id) + '.part', { idempotent: true }).catch(() => {});
    await FS.deleteAsync(projPath(id) + '.part', { idempotent: true }).catch(() => {});
    const msg = e?.message === 'terms'
      ? `O Hugging Face pediu sessão iniciada para descarregar ${m.label}. Escolha o outro modelo.`
      : e?.message === 'verificacao'
        ? `Um ficheiro de ${m.label} não corresponde ao publicado (SHA-256). Por segurança foi apagado; tente de novo.`
        : e?.message === 'sem-resumo'
          ? `Não consegui confirmar os ficheiros de ${m.label} no Hugging Face antes de descarregar. Verifique a internet e tente de novo.`
          : `Não consegui descarregar ${m.label} (${e?.message ?? 'erro'}). Verifique a internet e tente de novo.`;
    patch({ download: null, error: msg });
  }
}

export async function cancelVisionDownload() {
  const t = task; task = null;
  const id = mgr.download?.id;
  patch({ download: null });
  try { await t?.pauseAsync(); } catch {}
  if (id) {
    await FS.deleteAsync(modelPath(id) + '.part', { idempotent: true }).catch(() => {});
    await FS.deleteAsync(projPath(id) + '.part', { idempotent: true }).catch(() => {});
  }
}

export async function removeVision(id: VisionId) {
  if (ctxId === id) await releaseVision();
  await FS.deleteAsync(modelPath(id), { idempotent: true }).catch(() => {});
  await FS.deleteAsync(projPath(id), { idempotent: true }).catch(() => {});
  const vm = visionOf(id);
  await save(shaKey(vm.repo, vm.file), null);
  await save(shaKey(vm.repo, vm.mmproj), null);
  if (mgr.active === id) await save('vision:model', null);
  patch({ installed: mgr.installed.filter((x) => x !== id), active: mgr.active === id ? null : mgr.active });
  await refreshVision();
}

/** Passa a usar um modelo de visão instalado. Liberta o anterior da memória. Devolve o motivo se recusar. */
export async function selectVision(id: VisionId): Promise<string | null> {
  const m = visionOf(id);
  if (!(await filesOk(id))) { await refreshVision(); return `${m.label} não está no telefone. Descarregue-o primeiro.`; }
  let d: DeviceSpecs | null = null;
  try { d = await readDeviceSpecs(true); } catch {}
  const a = assessVision(m, d, true);
  if (a.verdict === 'pesado') { const msg = `${m.label}: ${a.reason}`; patch({ error: msg }); return msg; }
  if (ctxId && ctxId !== id) await releaseVision();
  await save('vision:model', id);
  patch({ active: id, error: null, installed: Array.from(new Set([...mgr.installed, id])) });
  return null;
}

/** Tira o modelo de visão da memória (ao sair do ecrã que o usa, ou antes de carregar outro). */
/** Liberta o modelo de visão, esperando que a análise em curso termine (libertar a meio fecha a app). */
export async function releaseVision() {
  if (!ctx && !loading) return;
  try { await ctx?.stopCompletion(); } catch {}
  await serial(releaseVisionNow);
}

async function releaseVisionNow() {
  const c = ctx;
  ctx = null; ctxId = null; loading = null;
  if (mgr.loaded) patch({ loaded: null });
  try { await c?.releaseMultimodal?.(); } catch {}
  try { await c?.release(); } catch {}
}

let loading: Promise<any> | null = null;

/** Memória livre agora chega para este modelo? Com mmap pede-se 80% do tamanho mais 400 MB para a imagem. */
function memoryFits(m: VisionModel) {
  const mem = memoryNow();
  return !(mem.lowMemory || (mem.availRam != null && mem.availRam < visionBytes(m) * 0.8 + 400e6));
}

/** Verificação antes de carregar: temperatura, memória total e memória livre. Se faltar memória, tira primeiro o modelo de texto do FDAIE. */
async function preflight(id: VisionId) {
  const m = visionOf(id);
  if (thermalNow() >= THERMAL_SEVERE) throw new Error('too_hot');
  let d: DeviceSpecs | null = null;
  try { d = await readDeviceSpecs(true); } catch {}
  if (assessVision(m, d, true).verdict === 'pesado') throw new Error('too_heavy');
  if (!memoryFits(m)) {
    // Dois modelos em memória não cabem: o de texto volta a carregar sozinho quando o FDAIE precisar dele.
    await stopGenerating();
    await releaseLlm();
    if (!memoryFits(m)) throw new Error('low_memory');
  }
  return d;
}

/** Carrega o modelo de visão uma vez (dois pedidos ao mesmo tempo esperam pelo mesmo carregamento). */
async function context() {
  if (Platform.OS !== 'android') throw new Error('unsupported');
  if (SOLO) throw new Error('solo');
  if (!mgr.checked) await refreshVision();
  const id = mgr.active;
  if (!id) throw new Error('no_model');
  if (ctx && ctxId === id) {
    if (thermalNow() >= THERMAL_SEVERE + 1) throw new Error('too_hot');
    return ctx;
  }
  if (loading) return loading;
  loading = (async () => {
    if (ctx) await releaseVisionNow();
    if (!(await filesOk(id))) { await refreshVision(); throw new Error('no_model'); }
    // O llama.cpp só lê ficheiros com SHA-256 confirmado.
    const vm = visionOf(id);
    if (!(await fileVerified(vm.repo, vm.file, modelPath(id))) || !(await fileVerified(vm.repo, vm.mmproj, projPath(id)))) throw new Error('unverified');
    const d = await preflight(id);
    let initLlama: any;
    try { ({ initLlama } = await import('llama.rn')); } catch { throw new Error('no_engine'); }
    let c: any = null;
    try {
      // O contexto deslizante tem de estar desligado com imagens (as posições dos tokens da imagem não podem mudar).
      c = await initLlama({ model: modelPath(id), n_ctx: 4096, n_batch: 512, n_ubatch: 512, n_threads: threadsFor(d), n_gpu_layers: 0, use_mlock: false, use_mmap: true, ctx_shift: false });
      // Limite de tokens por imagem: a fotografia é reduzida pelo próprio motor, o que poupa memória e tempo.
      const ok = await c.initMultimodal({ path: projPath(id), use_gpu: false, image_max_tokens: 512 });
      if (!ok) throw new Error('mmproj');
      ctx = c; ctxId = id;
      patch({ loaded: id });
      return c;
    } catch {
      try { await c?.release(); } catch {}
      throw new Error('load_failed');
    }
  })();
  try { return await loading; } finally { loading = null; }
}

/** Uma análise de cada vez: o motor não aceita dois pedidos em paralelo. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

/** Mensagem clara para cada falha do modelo de visão. */
export function visionErrorText(e: unknown): string {
  const m = (e as any)?.message;
  const lighter = ctxId === 'qwen2.5-vl-3b' || mgr.active === 'qwen2.5-vl-3b' ? ' Pode experimentar a Visão leve, que pede menos memória.' : '';
  if (m === 'unsupported') return 'A análise de fotografias só funciona na app Android.';
  if (m === 'solo') return 'Esta app autónoma não traz o motor dos modelos. A análise de fotografias funciona no NOTHING (launcher); aqui pode registar os alimentos à mão.';
  if (m === 'no_model') return 'Ainda não há modelo de visão no telefone.';
  if (m === 'no_engine') return 'Esta versão da app não traz o motor do modelo. Actualize o NOTHING e tente de novo.';
  if (m === 'too_hot') return 'O telefone está muito quente. Deixe-o arrefecer uns minutos e tente de novo.';
  if (m === 'too_heavy') return 'Este modelo pede mais memória do que o telefone tem.' + lighter;
  if (m === 'low_memory') return 'Há pouca memória livre agora. Feche outras apps e tente de novo.' + lighter;
  if (m === 'unverified') return 'Ainda não consegui confirmar os ficheiros do modelo de visão (SHA-256). Ligue-se à internet uma vez e tente de novo.';
  if (m === 'load_failed') return 'Não consegui carregar o modelo de visão: o telefone pode ter pouca memória livre. Feche outras apps e tente de novo.' + lighter;
  if (m === 'no_image') return 'Não consegui ler a fotografia. Tire outra e tente de novo.';
  return 'Não consegui analisar a fotografia. Tente de novo ou registe os alimentos à mão.';
}

/** Fins de resposta das famílias de modelos de visão (SmolVLM, Qwen). */
const STOP = ['<end_of_utterance>', '<|im_end|>', '<|endoftext|>', '</s>'];

/** Lê o primeiro objecto JSON do texto, mesmo com texto à volta. */
export function parseJsonLoose<T>(text: string): T | null {
  try { return JSON.parse(text) as T; } catch {}
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)) as T; } catch {} }
  return null;
}

export type VisionPrompt = { system: string; user: string };

/**
 * Analisa uma imagem do telefone e devolve uma resposta com estrutura fixa (JSON Schema).
 * imageUri: caminho file:// da fotografia. onProgress recebe o número de tokens já gerados.
 * Devolve também o texto bruto, para quem precise de o ler de outra forma.
 */
export async function visionStructured<T>(imageUri: string, prompt: VisionPrompt, schema: object, opts: { maxTokens?: number; onProgress?: (tokens: number) => void; onLoading?: (loading: boolean) => void } = {}): Promise<{ data: T | null; raw: string }> {
  if (!imageUri) throw new Error('no_image');
  return serial(async () => {
    const needsLoad = !(ctx && ctxId === mgr.active);
    if (needsLoad) opts.onLoading?.(true);
    let c: any;
    try { c = await context(); } finally { if (needsLoad) opts.onLoading?.(false); }
    const url = imageUri.startsWith('file://') || imageUri.startsWith('data:') ? imageUri : `file://${imageUri}`;
    let n = 0;
    const r = await c.completion({
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: [{ type: 'image_url', image_url: { url } }, { type: 'text', text: prompt.user }] },
      ],
      n_predict: opts.maxTokens ?? 400, temperature: 0.1, top_k: 40, top_p: 0.9, stop: STOP,
      response_format: { type: 'json_schema', json_schema: { strict: true, schema } },
    }, () => { n++; opts.onProgress?.(n); });
    const raw = String(r?.text ?? '');
    return { data: parseJsonLoose<T>(raw), raw };
  });
}

/** Pára a análise em curso. */
export async function stopVision() { try { await ctx?.stopCompletion(); } catch {} }

/** Pára a análise em curso e tira o modelo da memória depois de o motor ficar livre (ao sair do ecrã que o usa). */
export async function releaseVisionWhenIdle() {
  await stopVision();
  await releaseVision();
}


// O modelo de texto pede memória: sai o de visão primeiro (dois modelos juntos esgotam a memória do telefone).
onMemoryNeeded(() => releaseVision());
