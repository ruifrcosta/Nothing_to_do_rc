// Conversas: fila de anexos e escolha do caminho (lógica pura, testável).
//
// Cada anexo passa por: espera -> a cifrar -> a enviar -> enviado (ou falhou / cancelado).
// Sem rede, fica em espera e volta a tentar quando a rede volta (fila guardada no telefone).
// Falhas passageiras voltam a ser tentadas com espera crescente; ao fim de MAX_TRIES fica "falhou" e a
// pessoa decide se tenta de novo.
import type { AttachmentKind } from './conteudo';

export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_VOICE_SECONDS = 15 * 60;
export const MAX_TRIES = 5;

export type JobState = 'espera' | 'a-cifrar' | 'a-enviar' | 'enviado' | 'falhou' | 'cancelado';
export type Job = {
  id: string;
  conversationId: string;
  kind: AttachmentKind;
  /** Ficheiro original no telefone. */
  uri: string;
  mime: string;
  nome?: string;
  tam: number;
  w?: number; h?: number; dur?: number; onda?: number[];
  legenda?: string;
  verUmaVez?: boolean;
  qualidade: 'optimizada' | 'original';
  estado: JobState;
  /** 0 a 1. */
  progresso: number;
  tentativas: number;
  proximaEm?: number;
  erro?: string;
  /** Depois de subir: chave do objecto e chave do anexo (Base64). */
  objeto?: string;
  chave?: string;
  criado: number;
};

export function kindFromMime(mime: string, name = ''): AttachmentKind {
  const m = mime.toLowerCase();
  if (m.startsWith('image/') && !m.includes('svg')) return 'foto';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'ficheiro';
  if (/\.(jpe?g|png|webp|heic)$/i.test(name)) return 'foto';
  if (/\.(mp4|mov|3gp|webm|mkv)$/i.test(name)) return 'video';
  return 'ficheiro';
}

export function validateJob(j: Pick<Job, 'tam' | 'kind' | 'dur'>): string | null {
  if (!Number.isFinite(j.tam) || j.tam <= 0) return 'O ficheiro está vazio ou não foi possível lê-lo.';
  if (j.tam > MAX_FILE_BYTES) return 'O ficheiro tem mais de 100 MB. Escolha um mais pequeno.';
  if (j.kind === 'voz' && (j.dur ?? 0) > MAX_VOICE_SECONDS) return 'A nota de voz tem mais de 15 minutos.';
  return null;
}

/** Espera antes da tentativa seguinte: 2 s, 4 s, 8 s, 16 s, 32 s. */
export const retryDelay = (tries: number) => Math.min(60_000, 2000 * 2 ** Math.max(0, tries - 1));

export type JobEvent =
  | { t: 'cifrar' } | { t: 'enviar' } | { t: 'progresso'; p: number }
  | { t: 'enviado'; objeto: string; chave: string }
  | { t: 'falha'; erro: string; offline: boolean; now: number }
  | { t: 'cancelar' } | { t: 'repetir' };

export function step(j: Job, e: JobEvent): Job {
  if (j.estado === 'cancelado' || (j.estado === 'enviado' && e.t !== 'repetir')) return j;
  switch (e.t) {
    case 'cifrar': return j.estado === 'espera' ? { ...j, estado: 'a-cifrar', progresso: 0, erro: undefined } : j;
    case 'enviar': return j.estado === 'a-cifrar' ? { ...j, estado: 'a-enviar' } : j;
    case 'progresso': return j.estado === 'a-enviar' ? { ...j, progresso: Math.max(j.progresso, Math.min(1, e.p)) } : j;
    case 'enviado': return { ...j, estado: 'enviado', progresso: 1, objeto: e.objeto, chave: e.chave, erro: undefined };
    case 'falha': {
      // Sem rede não conta como tentativa: fica à espera da rede.
      if (e.offline) return { ...j, estado: 'espera', progresso: 0, erro: e.erro, proximaEm: undefined };
      const tentativas = j.tentativas + 1;
      if (tentativas >= MAX_TRIES) return { ...j, estado: 'falhou', tentativas, erro: e.erro };
      return { ...j, estado: 'espera', tentativas, progresso: 0, erro: e.erro, proximaEm: e.now + retryDelay(tentativas) };
    }
    case 'cancelar': return { ...j, estado: 'cancelado' };
    case 'repetir': return j.estado === 'falhou' ? { ...j, estado: 'espera', tentativas: 0, erro: undefined, proximaEm: undefined } : j;
  }
}

/** Próximos trabalhos a correr (um de cada vez por conversa, até 2 no total). */
export function runnable(jobs: Job[], online: boolean, now: number, running: Set<string>): Job[] {
  if (!online) return [];
  const busyConv = new Set(jobs.filter((j) => running.has(j.id)).map((j) => j.conversationId));
  const out: Job[] = [];
  for (const j of [...jobs].sort((a, b) => a.criado - b.criado)) {
    if (running.size + out.length >= 2) break;
    if (j.estado !== 'espera' || running.has(j.id) || busyConv.has(j.conversationId)) continue;
    if (j.proximaEm && j.proximaEm > now) continue;
    out.push(j);
    busyConv.add(j.conversationId);
  }
  return out;
}

/** Reduz uma série de níveis de som (0 a 1) a n barras de 0 a 15, para a forma de onda da nota de voz. */
export function waveform(levels: number[], n = 48): number[] {
  if (!levels.length) return Array(n).fill(0);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * levels.length) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / n));
    let m = 0;
    for (let k = a; k < b && k < levels.length; k++) m = Math.max(m, levels[k]);
    out.push(Math.max(0, Math.min(15, Math.round(m * 15))));
  }
  return out;
}

/** Nível de 0 a 1 a partir dos decibéis que o gravador dá (-60 dB = silêncio). */
export const levelFromDb = (db: number | undefined | null) => (typeof db === 'number' && Number.isFinite(db) ? Math.max(0, Math.min(1, (db + 60) / 60)) : 0);

/** Gestos da gravação de voz: deslizar para a esquerda cancela, para cima tranca. */
export type RecordGesture = 'gravar' | 'cancelar' | 'trancar';
export const CANCEL_DX = -90;
export const LOCK_DY = -70;
export function recordGesture(dx: number, dy: number): RecordGesture {
  if (dx <= CANCEL_DX && Math.abs(dx) > Math.abs(dy)) return 'cancelar';
  if (dy <= LOCK_DY && Math.abs(dy) >= Math.abs(dx)) return 'trancar';
  return 'gravar';
}

export const duration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------------------------------------------------------------------------
// Conversa Perto: passar sozinha para Perto de mim quando a internet cai
// ---------------------------------------------------------------------------

export const OFFLINE_GRACE_MS = 8000;
export type LinkState = { online: boolean; since: number; via: 'internet' | 'perto' };

/** Decide o caminho de uma conversa a dois: internet ou Perto de mim (só se a outra pessoa estiver perto). */
export function nextLink(s: LinkState, online: boolean, peerNearby: boolean, now: number): LinkState {
  if (online !== s.online) s = { ...s, online, since: now };
  if (online) return s.via === 'internet' ? s : { ...s, via: 'internet' };
  if (s.via === 'internet' && peerNearby && now - s.since >= OFFLINE_GRACE_MS) return { ...s, via: 'perto' };
  if (s.via === 'perto' && !peerNearby) return { ...s, via: 'internet' };
  return s;
}
