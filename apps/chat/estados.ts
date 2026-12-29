// Conversas: estados de 24 horas (lógica pura, testável).
//
// Um estado é uma fotografia, um vídeo ou um texto que desaparece passadas 24 horas. O conteúdo vai cifrado
// ponta a ponta para o público escolhido (envelope e2e1 com uma chave por destinatário, crypto.ts):
// * Contactos: pessoas com quem tem uma conversa a dois;
// * Próximos: uma lista curta escolhida pela pessoa;
// * Escolher: só as pessoas marcadas.
// Em qualquer caso podem excluir-se pessoas. O servidor fica a saber quem publicou, para quem (precisa para
// entregar), quando e o tamanho; não vê o conteúdo. A lista de quem viu é opcional dos dois lados.
// Responder a um estado abre a conversa privada com quem publicou (conteúdo "estado" em conteudo.ts).

export const STATUS_TTL_MS = 24 * 3600_000;
export const STATUS_TEXT_MAX = 700;
export const STATUS_MAX_ACTIVE = 30;

export type Audience = 'contactos' | 'proximos' | 'escolher';
export const AUDIENCE_LABEL: Record<Audience, string> = { contactos: 'Os meus contactos', proximos: 'Próximos', escolher: 'Só algumas pessoas' };

export type StatusBody =
  | { tipo: 'texto'; t: string; fundo: number; letra: 'pontos' | 'normal' }
  | { tipo: 'foto' | 'video'; anexo: { id: string; k: string; tam: number; mime: string; w?: number; h?: number; dur?: number; mini?: string }; legenda?: string };

export type StatusPost = {
  id: string;
  author: string;
  at: number;
  body: StatusBody;
  /** Quem publicou aceita mostrar-lhe que viu? */
  views: boolean;
};

export type AudiencePrefs = { audience: Audience; close: string[]; chosen: string[]; excluded: string[] };
export const DEFAULT_AUDIENCE: AudiencePrefs = { audience: 'contactos', close: [], chosen: [], excluded: [] };

/** Destinatários finais de um estado (sem repetidos, sem o próprio autor). */
export function resolveAudience(prefs: AudiencePrefs, contacts: string[], me: string): string[] {
  const base = prefs.audience === 'contactos' ? contacts : prefs.audience === 'proximos' ? prefs.close : prefs.chosen;
  const ex = new Set([...prefs.excluded, me]);
  return [...new Set(base)].filter((u) => !!u && !ex.has(u));
}

export function cleanAudience(v: unknown): AudiencePrefs {
  const o = (v ?? {}) as Partial<AudiencePrefs>;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && s.length > 0).slice(0, 500) : []);
  return {
    audience: o.audience === 'proximos' || o.audience === 'escolher' ? o.audience : 'contactos',
    close: list(o.close), chosen: list(o.chosen), excluded: list(o.excluded),
  };
}

export const isAlive = (p: { at: number }, now = Date.now()) => now - p.at < STATUS_TTL_MS && p.at <= now + 5 * 60_000;
export const expiresIn = (p: { at: number }, now = Date.now()) => Math.max(0, p.at + STATUS_TTL_MS - now);

export function validStatusBody(v: unknown): StatusBody | null {
  const o = v as any;
  if (!o || typeof o !== 'object') return null;
  if (o.tipo === 'texto') {
    if (typeof o.t !== 'string' || !o.t.trim() || o.t.length > STATUS_TEXT_MAX) return null;
    return { tipo: 'texto', t: o.t, fundo: Number.isInteger(o.fundo) ? Math.max(0, Math.min(11, o.fundo)) : 0, letra: o.letra === 'pontos' ? 'pontos' : 'normal' };
  }
  if ((o.tipo === 'foto' || o.tipo === 'video') && o.anexo && typeof o.anexo.id === 'string' && typeof o.anexo.k === 'string' && Number.isFinite(o.anexo.tam) && typeof o.anexo.mime === 'string') {
    const a = o.anexo;
    return { tipo: o.tipo, anexo: { id: a.id, k: a.k, tam: a.tam, mime: a.mime, ...(Number.isFinite(a.w) ? { w: a.w } : {}), ...(Number.isFinite(a.h) ? { h: a.h } : {}), ...(Number.isFinite(a.dur) ? { dur: a.dur } : {}), ...(typeof a.mini === 'string' && a.mini.length < 12000 ? { mini: a.mini } : {}) }, ...(typeof o.legenda === 'string' && o.legenda.length <= 300 ? { legenda: o.legenda } : {}) };
  }
  return null;
}

export type StatusRing = { author: string; posts: StatusPost[]; unseen: number; latest: number; muted: boolean };

/**
 * Agrupa por autor para a fila do topo: primeiro quem tem estados por ver (mais recente primeiro), depois os
 * já vistos, e no fim os silenciados. Os expirados saem.
 */
export function rings(posts: StatusPost[], seen: Set<string>, muted: Set<string>, me: string, now = Date.now()): { mine: StatusRing | null; others: StatusRing[] } {
  const by = new Map<string, StatusPost[]>();
  for (const p of posts) if (isAlive(p, now)) (by.get(p.author) ?? by.set(p.author, []).get(p.author)!).push(p);
  const all: StatusRing[] = [...by.entries()].map(([author, list]) => {
    const sorted = list.sort((a, b) => a.at - b.at);
    return { author, posts: sorted, unseen: sorted.filter((p) => !seen.has(p.id)).length, latest: sorted[sorted.length - 1].at, muted: muted.has(author) };
  });
  const mine = all.find((r) => r.author === me) ?? null;
  const others = all.filter((r) => r.author !== me).sort((a, b) => {
    if (a.muted !== b.muted) return a.muted ? 1 : -1;
    if ((a.unseen > 0) !== (b.unseen > 0)) return a.unseen > 0 ? -1 : 1;
    return b.latest - a.latest;
  });
  return { mine, others };
}

/** Primeiro estado por ver de um autor (ou o primeiro, se já viu todos). */
export function startIndex(ring: StatusRing, seen: Set<string>): number {
  const i = ring.posts.findIndex((p) => !seen.has(p.id));
  return i < 0 ? 0 : i;
}

/** Duração de cada estado no ecrã. */
export function statusDuration(p: StatusPost): number {
  if (p.body.tipo === 'video') return Math.min(30, Math.max(3, p.body.anexo.dur ?? 15)) * 1000;
  if (p.body.tipo === 'texto') return Math.min(10_000, 4000 + p.body.t.length * 40);
  return 5000;
}

/** Fundos dos estados de texto, tirados das cores do tema (índices para a paleta NOTHING). */
export const STATUS_BACKGROUNDS = 12;
