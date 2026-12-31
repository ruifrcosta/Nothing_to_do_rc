/*
 * Fila sem fim, ao jeito de uma rádio: quando faltam poucas faixas, junta mais do mesmo estilo,
 * sem repetir faixas já ouvidas nesta sessão e sem pôr o mesmo artista duas vezes seguidas.
 * Lógica pura, usada pelo leitor (packages/core/player.tsx) através de setQueueExtender.
 */

export type RadioTrack = { id: string; title: string; subtitle?: string; artist?: string };

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const artistOf = (t: RadioTrack) => norm(t.artist ?? (t.subtitle ?? '').split(',')[0] ?? '');
const keyOf = (t: RadioTrack) => `${norm(t.title)}|${artistOf(t)}`;

/** Pede mais faixas quando faltam `threshold` ou menos depois da actual. */
export function needsMore(index: number, length: number, threshold = 2): boolean {
  return length > 0 && index >= 0 && length - 1 - index <= threshold;
}

/**
 * Escolhe as faixas a juntar à fila: tira as que já estão na fila ou foram ouvidas, e espaça os artistas.
 * Devolve no máximo `limit` faixas novas.
 */
export function radioBatch<T extends RadioTrack>(queue: RadioTrack[], candidates: T[], o: { played?: Iterable<string>; limit?: number } = {}): T[] {
  const limit = o.limit ?? 15;
  const seen = new Set<string>();
  for (const t of queue) { seen.add(t.id); seen.add(keyOf(t)); }
  for (const id of o.played ?? []) seen.add(id);
  const fresh: T[] = [];
  for (const c of candidates) {
    if (!c?.id || seen.has(c.id) || seen.has(keyOf(c))) continue;
    seen.add(c.id); seen.add(keyOf(c));
    fresh.push(c);
  }
  // Espaça artistas: nunca o mesmo artista duas vezes seguidas, se houver alternativa.
  const out: T[] = [];
  let last = queue.length ? artistOf(queue[queue.length - 1]) : '';
  const pool = fresh.slice();
  while (out.length < limit && pool.length) {
    let i = pool.findIndex((t) => !last || artistOf(t) !== last);
    if (i < 0) i = 0;
    const [t] = pool.splice(i, 1);
    out.push(t);
    last = artistOf(t);
  }
  return out;
}
