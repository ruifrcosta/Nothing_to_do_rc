import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import { load, save } from './storage';
import { THERMAL_SEVERE, formatBytes, memoryNow, readDeviceSpecs, thermalNow, type DeviceSpecs } from './device';
import { getJson } from './http';
import { confirmarFicheiro, prepararDescarga } from './modelosIntegridade';

/*
 * Modelo de linguagem do FDAIE, a correr no próprio telefone (llama.cpp através do llama.rn).
 * Não há servidor nem chave: a conversa não sai do aparelho.
 * Gestor de modelos: nada se descarrega sozinho. A pessoa escolhe no ecrã Modelos, que só deixa
 * descarregar e usar os modelos que a memória, o processador e o espaço do telefone aguentam.
 * Um só modelo carregado de cada vez; mudar de modelo liberta o anterior.
 * Ficheiros GGUF Q4_K_M do Hugging Face, com o tamanho exacto confirmado em 26/12/2026 (Qwen3.5 a 31/12/2026).
 * Integridade: cada ficheiro só fica no telefone com o SHA-256 confirmado (modelosIntegridade.ts). O endereço url
 * abaixo é só a referência; a descarga usa a revisão fixa (commit) do catálogo ou a que o Hugging Face indicar.
 */

export type ModelId =
  | 'qwen-0.5b' | 'qwen-1.5b' | 'qwen-3b'
  | 'smollm2-360m' | 'smollm2-1.7b'
  | 'llama-3.2-1b' | 'llama-3.2-3b'
  | 'gemma-3-1b' | 'phi-4-mini'
  | 'qwen3.5-0.8b' | 'qwen3.5-2b' | 'qwen3.5-4b';

export type Strength = 'rápido' | 'equilibrado' | 'raciocínio';

export type ModelInfo = {
  id: ModelId;
  /** Nome curto mostrado na lista. */
  label: string;
  /** Uma linha: para que serve. */
  detail: string;
  repo: string; file: string; url: string;
  /** Tamanho exacto do ficheiro, em bytes. */
  bytes: number;
  licence: string;
  /** Termos que a pessoa aceita ao descarregar (licenças que não são Apache 2.0 nem MIT). */
  terms: string | null;
  licenceUrl: string;
  /** Qualidade em português. */
  pt: string;
  /** Contexto máximo do modelo, em tokens. */
  ctx: number;
  strengths: Strength[];
  /** Qualidade relativa das respostas (0 a 5), para escolher o recomendado. */
  tier: number;
};

const hf = (repo: string, file: string) => `https://huggingface.co/${repo}/resolve/main/${file}`;
const model = (m: Omit<ModelInfo, 'url'>): ModelInfo => ({ ...m, url: hf(m.repo, m.file) });

export const MODELS: ModelInfo[] = [
  model({
    id: 'smollm2-360m', label: 'SmolLM2 360M', detail: 'O mais leve. Respostas curtas em telefones com pouca memória.',
    repo: 'bartowski/SmolLM2-360M-Instruct-GGUF', file: 'SmolLM2-360M-Instruct-Q4_K_M.gguf', bytes: 270590880,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct',
    pt: 'Feito para inglês: o português é fraco.', ctx: 8192, strengths: ['rápido'], tier: 0,
  }),
  model({
    id: 'qwen-0.5b', label: 'Qwen2.5 0.5B', detail: 'Leve e rápido em qualquer telefone.',
    repo: 'Qwen/Qwen2.5-0.5B-Instruct-GGUF', file: 'qwen2.5-0.5b-instruct-q4_k_m.gguf', bytes: 491400032,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct',
    pt: 'Português razoável para o tamanho.', ctx: 32768, strengths: ['rápido'], tier: 1,
  }),
  model({
    id: 'gemma-3-1b', label: 'Gemma 3 1B', detail: 'Pequeno e rápido, da Google.',
    repo: 'bartowski/google_gemma-3-1b-it-GGUF', file: 'google_gemma-3-1b-it-Q4_K_M.gguf', bytes: 806058496,
    licence: 'Gemma Terms of Use', terms: 'Ao descarregar, aceita os termos de uso do Gemma, da Google.', licenceUrl: 'https://ai.google.dev/gemma/terms',
    pt: 'Português aceitável; é mais forte em inglês.', ctx: 32768, strengths: ['rápido'], tier: 2,
  }),
  model({
    id: 'llama-3.2-1b', label: 'Llama 3.2 1B', detail: 'Pequeno e rápido, da Meta.',
    repo: 'bartowski/Llama-3.2-1B-Instruct-GGUF', file: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf', bytes: 807694464,
    licence: 'Llama 3.2 Community License', terms: 'Ao descarregar, aceita os termos da Meta (Llama 3.2 Community License e política de utilização aceitável).', licenceUrl: 'https://www.llama.com/llama3_2/license/',
    pt: 'Português com suporte oficial.', ctx: 131072, strengths: ['rápido'], tier: 2,
  }),
  model({
    id: 'smollm2-1.7b', label: 'SmolLM2 1.7B', detail: 'Equilibrado, bom em inglês.',
    repo: 'HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF', file: 'smollm2-1.7b-instruct-q4_k_m.gguf', bytes: 1055609536,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct',
    pt: 'Feito para inglês: o português é fraco.', ctx: 8192, strengths: ['equilibrado'], tier: 2,
  }),
  model({
    id: 'qwen-1.5b', label: 'Qwen2.5 1.5B', detail: 'Equilibrado: respostas boas sem pesar no telefone.',
    repo: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF', file: 'qwen2.5-1.5b-instruct-q4_k_m.gguf', bytes: 1117320736,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct',
    pt: 'Bom português (29 línguas, incluindo português).', ctx: 32768, strengths: ['equilibrado'], tier: 3,
  }),
  model({
    id: 'llama-3.2-3b', label: 'Llama 3.2 3B', detail: 'Respostas mais cuidadas, da Meta. Pede um telefone com bastante memória.',
    repo: 'bartowski/Llama-3.2-3B-Instruct-GGUF', file: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf', bytes: 2019377696,
    licence: 'Llama 3.2 Community License', terms: 'Ao descarregar, aceita os termos da Meta (Llama 3.2 Community License e política de utilização aceitável).', licenceUrl: 'https://www.llama.com/llama3_2/license/',
    pt: 'Português com suporte oficial.', ctx: 131072, strengths: ['equilibrado', 'raciocínio'], tier: 4,
  }),
  model({
    id: 'qwen-3b', label: 'Qwen2.5 3B', detail: 'Respostas mais cuidadas. Pede um telefone com bastante memória.',
    repo: 'Qwen/Qwen2.5-3B-Instruct-GGUF', file: 'qwen2.5-3b-instruct-q4_k_m.gguf', bytes: 2104932768,
    licence: 'Qwen Research License', terms: 'Licença de investigação da Alibaba: só permite uso não comercial. Ao descarregar, aceita esses termos.', licenceUrl: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/blob/main/LICENSE',
    pt: 'Bom português (29 línguas, incluindo português).', ctx: 32768, strengths: ['raciocínio'], tier: 5,
  }),
  // Qwen3.5 (Março de 2026), Apache 2.0: a geração mais recente de modelos pequenos da Qwen, com melhor
  // português e melhor seguimento de instruções e de JSON do que o Qwen2.5 do mesmo tamanho. Arquitectura
  // qwen35, suportada pelo llama.rn 0.13. O raciocínio interno fica desligado (enable_thinking: false).
  model({
    id: 'qwen3.5-0.8b', label: 'Qwen3.5 0.8B', detail: 'O mais recente da Qwen em tamanho mínimo. Rápido em qualquer telefone.',
    repo: 'unsloth/Qwen3.5-0.8B-GGUF', file: 'Qwen3.5-0.8B-Q4_K_M.gguf', bytes: 532517120,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/Qwen/Qwen3.5-0.8B',
    pt: 'Bom português para o tamanho (mais de 200 línguas).', ctx: 32768, strengths: ['rápido'], tier: 2,
  }),
  model({
    id: 'qwen3.5-2b', label: 'Qwen3.5 2B', detail: 'Recomendado para o FDAIE: o melhor equilíbrio entre qualidade e rapidez em 2026.',
    repo: 'unsloth/Qwen3.5-2B-GGUF', file: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1280835840,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/Qwen/Qwen3.5-2B',
    pt: 'Bom português (mais de 200 línguas, incluindo português).', ctx: 32768, strengths: ['equilibrado'], tier: 5,
  }),
  model({
    id: 'qwen3.5-4b', label: 'Qwen3.5 4B', detail: 'Respostas mais cuidadas e raciocínio melhor. Pede um telefone com 8 GB ou mais.',
    repo: 'unsloth/Qwen3.5-4B-GGUF', file: 'Qwen3.5-4B-Q4_K_M.gguf', bytes: 2740937888,
    licence: 'Apache 2.0', terms: null, licenceUrl: 'https://huggingface.co/Qwen/Qwen3.5-4B',
    pt: 'Bom português (mais de 200 línguas, incluindo português).', ctx: 32768, strengths: ['equilibrado', 'raciocínio'], tier: 6,
  }),
  model({
    id: 'phi-4-mini', label: 'Phi-4 mini', detail: 'O melhor a raciocinar, da Microsoft. Mais lento e pesado.',
    repo: 'bartowski/microsoft_Phi-4-mini-instruct-GGUF', file: 'microsoft_Phi-4-mini-instruct-Q4_K_M.gguf', bytes: 2491874688,
    licence: 'MIT', terms: null, licenceUrl: 'https://huggingface.co/microsoft/Phi-4-mini-instruct',
    pt: 'Português com suporte oficial.', ctx: 131072, strengths: ['raciocínio'], tier: 5,
  }),
];

const DIR = (FS.documentDirectory ?? '') + 'models/';
const isId = (x: unknown): x is ModelId => typeof x === 'string' && MODELS.some((m) => m.id === x);
export const modelOf = (id: ModelId) => MODELS.find((m) => m.id === id) ?? MODELS[1];
const pathOf = (id: ModelId) => DIR + modelOf(id).file;

/* ---------- regras de compatibilidade ---------- */

const GB = 1e9;
/** Memória total que o modelo pede: tamanho x 1,6 + 1 GB (modelo, contexto, app e sistema). */
export const needRam = (m: ModelInfo) => m.bytes * 1.6 + GB;
/** Memória total com folga, para o recomendado: tamanho x 2,5 + 2 GB. */
const comfyRam = (m: ModelInfo) => m.bytes * 2.5 + 2 * GB;
/** O Android reserva parte da memória: um telefone de 4 GB declara cerca de 3,7 GB. */
const usable = (total: number) => total * 1.1;
/** Espaço livre para descarregar: tamanho x 1,2 + 300 MB. */
export const needStorage = (m: ModelInfo) => m.bytes * 1.2 + 300e6;
/** Sem leitura de memória (versão antiga da app): só modelos que pedem até 3 GB. */
const UNKNOWN_RAM_LIMIT = 3 * GB;

export type Verdict = 'recomendado' | 'compativel' | 'pesado' | 'sem-espaco';
export type Assessment = { verdict: Verdict; reason: string | null; note: string | null };

/** Avalia um modelo para este telefone. installed: o ficheiro já está no telefone (o espaço não conta). */
export function assess(m: ModelInfo, d: DeviceSpecs | null, installed = false, recommended: ModelId | null = null): Assessment {
  if (Platform.OS !== 'android') return { verdict: 'pesado', reason: 'Os modelos no telefone só funcionam na app Android.', note: null };
  if (d && d.native && !d.arm64) return { verdict: 'pesado', reason: 'O motor do modelo precisa de um processador de 64 bits.', note: null };
  const need = needRam(m);
  if (!d || d.totalRam == null) {
    if (need > UNKNOWN_RAM_LIMIT) return { verdict: 'pesado', reason: 'Não consegui ler a memória deste telefone. Actualize o NOTHING para usar este modelo.', note: null };
  } else if (usable(d.totalRam) < need) {
    return { verdict: 'pesado', reason: `Pede cerca de ${formatBytes(need)} de memória; este telefone tem ${formatBytes(d.totalRam)}.`, note: null };
  }
  if (!installed && d?.freeStorage != null && d.freeStorage < needStorage(m)) {
    return { verdict: 'sem-espaco', reason: `Faltam ${formatBytes(needStorage(m) - d.freeStorage)} de espaço livre para o descarregar.`, note: null };
  }
  let note: string | null = null;
  if (d?.native && m.bytes > 1.5 * GB && !d.dotprod) note = 'Este processador não tem instruções de produto escalar: as respostas vão ser lentas.';
  else if (d?.totalRam != null && usable(d.totalRam) < comfyRam(m)) note = 'Cabe na memória, mas com pouca folga: feche outras apps antes de o usar.';
  else if (!d || d.totalRam == null) note = 'Não consegui ler a memória do telefone; este modelo é leve.';
  return { verdict: recommended === m.id ? 'recomendado' : 'compativel', reason: null, note };
}

/** Modelo recomendado para este telefone: o de melhor qualidade que cabe com folga. */
export function recommend(d: DeviceSpecs | null, installed: ModelId[] = []): ModelId | null {
  if (Platform.OS !== 'android') return null;
  if (!d || d.totalRam == null) return 'qwen-0.5b';
  const ok = MODELS.filter((m) => assess(m, d, installed.includes(m.id)).verdict === 'compativel');
  if (!ok.length) return null;
  const comfy = ok.filter((m) => usable(d.totalRam!) >= comfyRam(m) && (m.bytes <= 1.5 * GB || d.dotprod));
  const pool = comfy.length ? comfy : ok.slice().sort((a, b) => a.bytes - b.bytes).slice(0, 1);
  // Mais qualidade primeiro; depois licença sem termos extra; depois bom português; depois o mais leve.
  const score = (m: ModelInfo) => m.tier * 100 + (m.terms ? 0 : 20) + (m.pt.startsWith('Bom') || m.pt.includes('oficial') ? 10 : 0) - m.bytes / 1e9;
  return pool.slice().sort((a, b) => score(b) - score(a))[0]?.id ?? null;
}

/**
 * Modelo mais rápido que serve o agente neste telefone: o FDAIE escolhe ferramentas e responde em JSON curto,
 * o que um modelo de 1,5B faz bem. Com 6 GB ou mais e instruções de produto escalar, Qwen2.5 1.5B; abaixo,
 * Qwen2.5 0.5B. Serve para sugerir a troca quando o escolhido é pesado para o agente.
 */
export function fastModel(d: DeviceSpecs | null): ModelId | null {
  if (Platform.OS !== 'android') return null;
  if (!d || d.totalRam == null) return 'qwen-0.5b';
  const big = modelOf('qwen-1.5b');
  if (usable(d.totalRam) >= comfyRam(big) && (d.dotprod || !d.native)) return 'qwen-1.5b';
  return assess(modelOf('qwen-0.5b'), d, true).verdict === 'pesado' ? null : 'qwen-0.5b';
}

/** O modelo é pesado para o agente (mais de 1,5 GB): as respostas demoram vários segundos por passo. */
export const slowForAgent = (id: ModelId) => modelOf(id).bytes > 1.5 * GB;

/** Fios de cálculo: um por núcleo grande, entre 2 e 6. */
export function threadsFor(d: DeviceSpecs | null): number {
  if (!d || !d.native) return 4;
  if (d.bigCores > 0) return Math.max(2, Math.min(6, d.bigCores));
  if (d.cores >= 8) return 4;
  return Math.max(2, Math.min(4, d.cores - 1));
}

/** Contexto: 3072 chega para as acções, os exemplos e a conversa recente; 4096 em telefones com 7 GB ou mais. */
export function ctxFor(m: ModelInfo, d: DeviceSpecs | null): number {
  const n = d?.totalRam != null && d.totalRam >= 7 * GB ? 4096 : 3072;
  return Math.min(n, m.ctx);
}

/* ---------- estado ---------- */

export type LlmState =
  | { status: 'none' }
  | { status: 'downloading'; id: ModelId; progress: number }
  | { status: 'ready'; id: ModelId }
  | { status: 'error'; message: string };

export type ManagerState = {
  installed: ModelId[];
  active: ModelId | null;
  download: { id: ModelId; progress: number; written: number } | null;
  error: string | null;
  /** Modelo carregado em memória neste momento. */
  loaded: ModelId | null;
};

let mgr: ManagerState = { installed: [], active: null, download: null, error: null, loaded: null };
const mgrSubs = new Set<(s: ManagerState) => void>();
const subs = new Set<(s: LlmState) => void>();

function derive(s: ManagerState): LlmState {
  if (s.active) return { status: 'ready', id: s.active };
  if (s.download) return { status: 'downloading', id: s.download.id, progress: s.download.progress };
  if (s.error) return { status: 'error', message: s.error };
  return { status: 'none' };
}
let state: LlmState = derive(mgr);
function patch(p: Partial<ManagerState>) {
  mgr = { ...mgr, ...p };
  state = derive(mgr);
  mgrSubs.forEach((f) => f(mgr));
  subs.forEach((f) => f(state));
}

let ctx: any = null;
let ctxId: ModelId | null = null;
let task: FS.DownloadResumable | null = null;
let refreshing: Promise<LlmState> | null = null;

/** SHA-256 confirmado de um modelo instalado (guardado depois de o confirmar). */
const shaKey = (id: ModelId) => `fdaie:modelo-sha:${id}`;
const getJsonHf = (url: string) => getJson<any>(url, { ttlMs: 0, retries: 1 });

/**
 * O ficheiro instalado foi confirmado por SHA-256? Ficheiros de versões anteriores (sem confirmação) são confirmados
 * uma vez, com a internet; sem ela, o modelo não carrega até ser possível confirmar.
 */
async function verificado(id: ModelId): Promise<boolean> {
  const m = modelOf(id);
  // Confirmado na descarga (ou numa confirmação anterior): o ficheiro está na pasta privada da app.
  if (await load<string | null>(shaKey(id), null)) return true;
  const plano = await prepararDescarga(m.repo, m.file, getJsonHf).catch(() => null);
  if (!plano?.ok) return false;
  const esperado = plano.sha256;
  const ok = await confirmarFicheiro(pathOf(id), esperado);
  if (ok) await save(shaKey(id), esperado);
  return ok;
}

async function fileOk(id: ModelId): Promise<boolean> {
  try {
    const info = await FS.getInfoAsync(pathOf(id));
    return info.exists && ((info as any).size ?? 0) >= modelOf(id).bytes * 0.99;
  } catch { return false; }
}

/** Lê do disco que modelos estão instalados e qual está em uso. Nunca escolhe um modelo que o telefone não aguenta. */
export async function refreshLlm(): Promise<LlmState> {
  if (Platform.OS !== 'android') return state;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const installed: ModelId[] = [];
    for (const m of MODELS) if (await fileOk(m.id)) installed.push(m.id);
    const chosen = await load<ModelId | null>('fdaie:model', null);
    let d: DeviceSpecs | null = null;
    try { d = await readDeviceSpecs(); } catch {}
    const fits = (id: ModelId) => assess(modelOf(id), d, true).verdict !== 'pesado';
    let active: ModelId | null = null;
    if (isId(chosen) && installed.includes(chosen) && fits(chosen)) active = chosen;
    else if (!chosen || !isId(chosen) || !installed.includes(chosen)) {
      // Sem escolha guardada (ou o ficheiro foi apagado): usa o instalado mais leve que cabe.
      active = installed.filter(fits).sort((a, b) => modelOf(a).bytes - modelOf(b).bytes)[0] ?? null;
    }
    if (ctxId && ctxId !== active) await releaseLlm();
    patch({ installed, active });
    return state;
  })();
  try { return await refreshing; } finally { refreshing = null; }
}

export function useLlm() {
  const [s, setS] = useState<LlmState>(state);
  useEffect(() => { subs.add(setS); setS(state); refreshLlm().catch(() => {}); return () => { subs.delete(setS); }; }, []);
  return s;
}

export function useModelManager() {
  const [s, setS] = useState<ManagerState>(mgr);
  useEffect(() => { mgrSubs.add(setS); setS(mgr); refreshLlm().catch(() => {}); return () => { mgrSubs.delete(setS); }; }, []);
  return s;
}

/** Lê o estado actual (fora da análise de tipos, que não vê as mudanças feitas pelos avisos de progresso). */
function isDownloading(id: ModelId): boolean { const d = mgr.download as ManagerState['download']; return !!d && d.id === id; }

export function clearModelError() { if (mgr.error) patch({ error: null }); }

/** Descarrega o modelo escolhido, com progresso, e confirma o tamanho antes de o dar como pronto. Recusa modelos que o telefone não aguenta. */
export async function downloadModel(id: ModelId) {
  if (mgr.download) return patch({ error: 'Já está a descarregar um modelo. Espere que acabe ou cancele.' });
  const m = modelOf(id);
  let d: DeviceSpecs | null = null;
  try { d = await readDeviceSpecs(true); } catch {}
  const a = assess(m, d, false);
  if (a.verdict === 'pesado' || a.verdict === 'sem-espaco') return patch({ error: `${m.label}: ${a.reason}` });
  try {
    const free = await FS.getFreeDiskStorageAsync().catch(() => null);
    if (free != null && free < needStorage(m)) return patch({ error: `Faltam ${formatBytes(needStorage(m) - free)} de espaço livre para o modelo ${m.label}.` });
    await FS.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
    const part = pathOf(id) + '.part';
    patch({ download: { id, progress: 0, written: 0 }, error: null });
    // Antes de descarregar: revisão fixa e SHA-256 esperado (catálogo ou Hugging Face). Sem eles, não descarrega.
    const plano = await prepararDescarga(m.repo, m.file, getJsonHf);
    if (!plano.ok) throw new Error(`sem-resumo: ${plano.motivo}`);
    task = FS.createDownloadResumable(plano.url, part, {}, (p) => {
      if (!isDownloading(id)) return;
      const total = p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : m.bytes;
      patch({ download: { id, progress: Math.min(1, p.totalBytesWritten / total), written: p.totalBytesWritten } });
    });
    const r = await task.downloadAsync();
    task = null;
    if (!isDownloading(id)) return; // cancelado
    if (r && (r.status === 401 || r.status === 403)) throw new Error('terms');
    if (!r || r.status >= 400) throw new Error(`HTTP ${r?.status ?? '?'}`);
    const info = await FS.getInfoAsync(part);
    if (!info.exists || ((info as any).size ?? 0) < m.bytes * 0.99) throw new Error('ficheiro incompleto');
    if (plano.size && ((info as any).size ?? 0) !== plano.size) throw new Error('ficheiro incompleto');
    patch({ download: { id, progress: 1, written: (info as any).size ?? m.bytes } });
    if (!(await confirmarFicheiro(part, plano.sha256))) throw new Error('verificacao');
    await FS.deleteAsync(pathOf(id), { idempotent: true }).catch(() => {});
    await FS.moveAsync({ from: part, to: pathOf(id) });
    await save(shaKey(id), plano.sha256);
    patch({ download: null, installed: Array.from(new Set([...mgr.installed, id])) });
    // O modelo acabado de descarregar passa a ser o usado; o anterior sai da memória.
    await selectModel(id);
  } catch (e: any) {
    task = null;
    if (!isDownloading(id)) return; // cancelado
    await FS.deleteAsync(pathOf(id) + '.part', { idempotent: true }).catch(() => {});
    const msg = e?.message === 'terms'
      ? `O Hugging Face pediu sessão iniciada para descarregar ${m.label}. Escolha outro modelo.`
      : e?.message === 'verificacao'
        ? `O ficheiro de ${m.label} não corresponde ao publicado (SHA-256). Por segurança foi apagado; tente de novo.`
        : String(e?.message ?? '').startsWith('sem-resumo')
          ? `Não consegui confirmar o ficheiro de ${m.label} no Hugging Face antes de descarregar. Verifique a internet e tente de novo.`
          : `Não consegui descarregar ${m.label} (${e?.message ?? 'erro'}). Verifique a internet e tente de novo.`;
    patch({ download: null, error: msg });
  }
}

export async function cancelDownload() {
  const t = task; task = null;
  const id = mgr.download?.id;
  patch({ download: null });
  try { await t?.pauseAsync(); } catch {}
  if (id) await FS.deleteAsync(pathOf(id) + '.part', { idempotent: true }).catch(() => {});
}

export async function removeModel(id: ModelId) {
  if (ctxId === id) await releaseLlm();
  await FS.deleteAsync(pathOf(id), { idempotent: true }).catch(() => {});
  await save(shaKey(id), null);
  if (mgr.active === id) await save('fdaie:model', null);
  patch({ installed: mgr.installed.filter((x) => x !== id), active: mgr.active === id ? null : mgr.active });
  await refreshLlm();
}

/** Passa a usar um modelo instalado. Liberta o modelo anterior da memória. Devolve o motivo se recusar. */
export async function selectModel(id: ModelId): Promise<string | null> {
  const m = modelOf(id);
  if (!(await fileOk(id))) { await refreshLlm(); return `${m.label} não está no telefone. Descarregue-o primeiro.`; }
  let d: DeviceSpecs | null = null;
  try { d = await readDeviceSpecs(true); } catch {}
  const a = assess(m, d, true);
  if (a.verdict === 'pesado') { const msg = `${m.label}: ${a.reason}`; patch({ error: msg }); return msg; }
  if (ctxId && ctxId !== id) await releaseLlm();
  await save('fdaie:model', id);
  patch({ active: id, error: null, installed: Array.from(new Set([...mgr.installed, id])) });
  return null;
}

/** Liberta já, sem esperar: só para usar dentro de uma tarefa da fila (nenhuma geração a correr). */
async function releaseNow() {
  clearIdle();
  const c = ctx;
  ctx = null; ctxId = null; loading = null;
  if (mgr.loaded) patch({ loaded: null });
  try { await c?.release(); } catch {}
}

/**
 * Liberta o modelo da memória. Pára a geração em curso e espera que ela termine antes de libertar:
 * libertar o motor a meio de uma geração fecha a app com um erro nativo (SIGSEGV).
 */
export async function releaseLlm() {
  if (!ctx && !loading) return;
  try { await ctx?.stopCompletion(); } catch {}
  await serial(releaseNow);
}

let loading: Promise<any> | null = null;

/** Modelo instalado mais leve do que este que o telefone aguenta, para sugerir quando um falha. */
function lighterThan(id: ModelId | null): ModelInfo | null {
  const cur = id ? modelOf(id).bytes : Infinity;
  const inst = MODELS.filter((m) => mgr.installed.includes(m.id) && m.bytes < cur).sort((a, b) => b.bytes - a.bytes);
  if (inst[0]) return inst[0];
  const all = MODELS.filter((m) => m.bytes < cur && m.id !== 'smollm2-360m').sort((a, b) => a.bytes - b.bytes);
  return all[0] ?? null;
}
let lastRefused: ModelId | null = null;

const memoryHooks = new Set<() => Promise<void>>();
/** Regista quem deve libertar memória antes de o modelo de texto carregar (por exemplo, o modelo de visão). */
export function onMemoryNeeded(fn: () => Promise<void>) { memoryHooks.add(fn); return () => { memoryHooks.delete(fn); }; }

/**
 * Verificação antes de carregar: temperatura, memória total e memória livre agora.
 * Recusa com too_hot, too_heavy ou low_memory em vez de deixar o Android fechar a app.
 */
async function preflight(id: ModelId) {
  const m = modelOf(id);
  const t = thermalNow();
  if (t >= THERMAL_SEVERE) { lastRefused = id; throw new Error('too_hot'); }
  let d: DeviceSpecs | null = null;
  try { d = await readDeviceSpecs(true); } catch {}
  if (assess(m, d, true).verdict === 'pesado') { lastRefused = id; throw new Error('too_heavy'); }
  // Outros modelos (visão) saem antes da medição de memória livre.
  for (const fn of memoryHooks) { try { await fn(); } catch {} }
  const mem = memoryNow();
  // Com mmap, o ficheiro não tem de caber todo de uma vez; pede-se 80% do tamanho mais 250 MB livres.
  if (mem.lowMemory || (mem.availRam != null && mem.availRam < m.bytes * 0.8 + 250e6)) { lastRefused = id; throw new Error('low_memory'); }
  return d;
}

/**
 * Carrega o modelo uma vez (dois pedidos ao mesmo tempo esperam pelo mesmo carregamento).
 * Ficheiro em falta: volta ao estado "sem modelo" em vez de fechar a app.
 * Falha ao carregar (pouca memória, ficheiro estragado): erro "load_failed", tratado no FDAIE.
 */
async function context() {
  if (state.status !== 'ready') throw new Error('no_model');
  const id = state.id;
  if (ctx && ctxId === id) {
    if (thermalNow() >= THERMAL_SEVERE + 1) { lastRefused = id; throw new Error('too_hot'); }
    return ctx;
  }
  if (loading) return loading;
  loading = (async () => {
    // Um só modelo em memória: o anterior sai antes de o novo entrar (já dentro da fila).
    if (ctx) await releaseNow();
    const info = await FS.getInfoAsync(pathOf(id)).catch(() => ({ exists: false } as const));
    if (!info.exists) { await refreshLlm(); throw new Error('no_model'); }
    // O llama.cpp só lê ficheiros com SHA-256 confirmado.
    if (!(await verificado(id))) throw new Error('unverified');
    const d = await preflight(id);
    let initLlama: any;
    try { ({ initLlama } = await import('llama.rn')); } catch { throw new Error('no_engine'); }
    try {
      const m = modelOf(id);
      // Lotes grandes tornam a leitura do pedido, a parte mais lenta num telefone, mais rápida.
      const c = await initLlama({ model: pathOf(id), n_ctx: ctxFor(m, d), n_batch: 512, n_ubatch: 512, n_threads: threadsFor(d), n_gpu_layers: 0, use_mlock: false, use_mmap: true });
      ctx = c; ctxId = id;
      patch({ loaded: id });
      return c;
    } catch {
      lastRefused = id;
      throw new Error('load_failed');
    }
  })();
  try { return await loading; } finally { loading = null; }
}

/** Uma geração de cada vez: o motor do modelo não aceita dois pedidos em paralelo. */
let queue: Promise<unknown> = Promise.resolve();
let busy = 0;
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const wrapped = async () => { busy++; clearIdle(); try { return await fn(); } finally { busy--; scheduleIdle(); } };
  const run = queue.then(wrapped, wrapped);
  queue = run.catch(() => {});
  return run;
}

/* ---------- tempo em memória ----------
 * O modelo fica carregado entre pedidos para a resposta seguinte não esperar pela leitura do ficheiro.
 * Sai da memória depois de IDLE_MS sem uso (IDLE_CHARGING_MS a carregar), quando o Android avisa que falta
 * memória, e sempre que outro modelo precisa do lugar (onMemoryNeeded).
 */
export const IDLE_MS = 4 * 60_000;
export const IDLE_CHARGING_MS = 20 * 60_000;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
function clearIdle() { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; } }
function scheduleIdle() {
  clearIdle();
  if (!ctx || busy > 0) return;
  readDeviceSpecs().then((d) => d.charging).catch(() => false).then((charging) => {
    if (!ctx || busy > 0) return;
    clearIdle();
    idleTimer = setTimeout(() => { idleTimer = null; if (busy === 0) releaseLlm().catch(() => {}); }, charging ? IDLE_CHARGING_MS : IDLE_MS);
  });
}
/** Tempo sem uso até libertar o modelo, conforme o telefone está ou não a carregar (lógica pura, testada). */
export const idleDelay = (charging: boolean) => (charging ? IDLE_CHARGING_MS : IDLE_MS);

/** O Android avisou que falta memória: liberta o modelo se não estiver a gerar. */
export async function onMemoryPressure() {
  if (busy === 0 && ctx) await releaseLlm();
}
try { AppState.addEventListener?.('memoryWarning', () => { onMemoryPressure().catch(() => {}); }); } catch {}

/** Mensagem clara para cada falha do modelo, com sugestão de um modelo mais leve quando faz sentido. */
export function llmErrorText(e: unknown): string {
  const m = (e as any)?.message;
  const lighter = lighterThan(lastRefused);
  const tip = lighter
    ? (mgr.installed.includes(lighter.id) ? ` Pode mudar para ${lighter.label} em Modelos.` : ` Experimente um modelo mais leve, como ${lighter.label}, em Modelos.`)
    : '';
  if (m === 'no_model') return 'Ainda não há modelo no telefone. Escolha um em Modelos.';
  if (m === 'no_engine') return 'Esta versão da app não traz o motor do modelo. Actualize o NOTHING e tente de novo.';
  if (m === 'too_hot') return 'O telefone está muito quente. Deixe-o arrefecer uns minutos, longe do carregador, e tente de novo.' + tip;
  if (m === 'too_heavy') return 'Este modelo pede mais memória do que o telefone tem.' + (tip || ' Escolha outro em Modelos.');
  if (m === 'low_memory') return 'Há pouca memória livre agora. Feche outras apps e tente de novo.' + tip;
  if (m === 'unverified') return 'Ainda não consegui confirmar o ficheiro do modelo (SHA-256). Ligue-se à internet uma vez e tente de novo, ou descarregue o modelo outra vez em Modelos.';
  if (m === 'load_failed') return 'Não consegui carregar o modelo: o telefone pode ter pouca memória livre. Feche outras apps e tente de novo.' + tip;
  return 'Não consegui responder com o modelo do telefone. Feche outras apps e tente de novo.';
}

/** Carrega o modelo em memória antes de ser preciso (ao abrir o FDAIE), para a primeira resposta não esperar. */
export async function warmUp() {
  try { if (state.status === 'ready') await serial(() => context()); } catch {}
}

let prefilled = '';
/**
 * Carrega o modelo e lê já o início fixo de um pedido (n_predict 0: lê sem gerar). O llama.rn reaproveita
 * essa leitura no pedido seguinte que comece igual, e a primeira resposta do agente não espera por ela.
 * Só lê uma vez por texto; não faz nada sem modelo pronto.
 */
export async function prefill(messages: ChatMsg[]) {
  if (state.status !== 'ready') return;
  const key = `${state.id}|${messages.map((m) => m.content).join('\u0000')}`;
  if (key === prefilled && ctx) return;
  try {
    await serial(async () => {
      const c = await context();
      await c.completion({ messages, n_predict: 0, stop: STOP, enable_thinking: false });
    });
    prefilled = key;
  } catch {}
}

export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string };
/** Fins de resposta de cada família (ChatML, Llama 3, Gemma, Phi). */
const STOP = ['<|im_end|>', '<|endoftext|>', '</s>', '<|eot_id|>', '<|end_of_text|>', '<end_of_turn>', '<|end|>'];

/** Conversa livre: devolve o texto e vai mostrando a resposta enquanto é gerada. */
export async function chat(messages: ChatMsg[], onText?: (s: string) => void, opts: { maxTokens?: number; temperature?: number } = {}): Promise<string> {
  return serial(async () => {
    const c = await context();
    let acc = '';
    const r = await c.completion(
      // Sem raciocínio interno (Qwen3 e Qwen3.5 pensam por omissão): a resposta começa logo e o início do pedido
      // fica igual ao do prefill (mesma cache).
      { messages, n_predict: opts.maxTokens ?? 260, temperature: opts.temperature ?? 0.5, top_p: 0.9, top_k: 40, penalty_repeat: 1.1, stop: STOP, enable_thinking: false },
      (d: { token: string }) => { acc += d.token; onText?.(acc); },
    );
    return String(r?.text ?? acc).trim();
  });
}

/** Lê o primeiro objecto JSON do texto, mesmo com texto à volta. */
function parseJson<T>(text: string): T | null {
  try { return JSON.parse(text) as T; } catch {}
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)) as T; } catch {} }
  return null;
}

/**
 * Resposta com estrutura fixa (JSON), para o modelo escolher uma acção do NOTHING sem inventar formatos.
 * A gramática do esquema impede respostas fora do formato. onText recebe o texto parcial (para mostrar o porquê
 * enquanto o modelo escreve).
 */
export async function structured<T>(messages: ChatMsg[], schema: object, maxTokens = 128, onText?: (s: string) => void): Promise<T | null> {
  return serial(async () => {
    const c = await context();
    let acc = '';
    const r = await c.completion({
      messages, n_predict: maxTokens, temperature: 0.1, stop: STOP, enable_thinking: false,
      response_format: { type: 'json_schema', json_schema: { strict: true, schema } },
    }, onText ? (d: { token: string }) => { acc += d.token; onText(acc); } : undefined);
    return parseJson<T>(String(r?.text ?? acc));
  });
}

export async function stopGenerating() { try { await ctx?.stopCompletion(); } catch {} }
