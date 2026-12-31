/*
 * Lógica pura da Música e da Rádio: fila, transições, recomendações locais, pesquisa e transferências.
 * Sem React nem módulos nativos, para se poder testar e reutilizar no leitor único (src/core/player.tsx).
 */

export type BasicTrack = { id: string; title: string; subtitle: string; uri: string; kind: string; artwork?: string; genre?: string };

// ---- fila

/** Move um elemento da fila de `from` para `to`, sem mexer na lista original. */
export function queueMove<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list.slice();
  const target = Math.max(0, Math.min(to, list.length - 1));
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

/** Índice da faixa actual depois de mover outra faixa da fila. */
export function indexAfterMove(current: number, from: number, to: number): number {
  if (from === current) return to;
  if (from < current && to >= current) return current - 1;
  if (from > current && to <= current) return current + 1;
  return current;
}

/** Tira uma faixa da fila (nunca a actual) e devolve a lista e o novo índice da actual. */
export function queueRemove<T>(list: T[], at: number, current: number): { list: T[]; index: number } {
  if (at < 0 || at >= list.length || at === current) return { list, index: current };
  const next = list.slice();
  next.splice(at, 1);
  return { list: next, index: at < current ? current - 1 : current };
}

/** Põe uma faixa logo a seguir à actual; se já estiver na fila, muda-a de sítio. */
export function queueInsertNext<T extends { id: string }>(list: T[], current: number, t: T): { list: T[]; index: number } {
  if (!list.length) return { list: [t], index: 0 };
  const existing = list.findIndex((x) => x.id === t.id);
  if (existing === current) return { list, index: current };
  let base = list;
  let idx = current;
  if (existing >= 0) { const r = queueRemove(list, existing, current); base = r.list; idx = r.index; }
  const next = base.slice();
  next.splice(idx + 1, 0, t);
  return { list: next, index: idx };
}

/** Junta uma faixa ao fim da fila, sem repetir. */
export function queueAppend<T extends { id: string }>(list: T[], t: T): T[] {
  return list.some((x) => x.id === t.id) ? list : [...list, t];
}

// ---- transições e ligação

/** Volume para a transição suave: sobe no início da faixa e desce no fim. Sem transição, 1. */
export function fadeVolume(position: number, duration: number, fade: number): number {
  if (!(fade > 0) || !(duration > fade * 2)) return 1;
  const v = Math.min(1, Math.max(0, position) / fade, Math.max(0, duration - position) / fade);
  return Math.round(Math.max(0.05, v) * 100) / 100;
}

/** Espera antes de voltar a ligar, por tentativa; null quando se esgotam as tentativas. */
export function retryDelay(attempt: number, kind: string): number | null {
  const steps = kind === 'radio' ? [2000, 4000, 8000, 15000, 30000] : [2000, 6000];
  return attempt >= 0 && attempt < steps.length ? steps[attempt] : null;
}

/** Quantas tentativas há para cada tipo de faixa. */
export const maxRetries = (kind: string) => (kind === 'radio' ? 5 : 2);

/** Número de pontos acesos numa barra de pontos. */
export function dotCells(fraction: number, count: number): number {
  if (!isFinite(fraction) || count <= 0) return 0;
  return Math.max(0, Math.min(count, Math.round(Math.max(0, Math.min(1, fraction)) * count)));
}

// ---- histórico e recomendações locais

/** Artista da faixa sem as etiquetas da fonte ("amostra de 30 segundos", "Creative Commons"). */
export function artistOf(t: Pick<BasicTrack, 'subtitle'>): string {
  return (t.subtitle ?? '')
    .split(',')[0]
    .replace(/\s+/g, ' ')
    .trim();
}

const GENERIC_ARTISTS = new Set(['', 'artista', 'artista no audius', 'netlabel', 'rádio', 'domínio público', 'creative commons']);

/** Faixas recentes de um tipo, sem repetidos, a mais recente primeiro. */
export function distinctRecent<T extends BasicTrack>(history: T[], kind: string, n = 10, exclude?: string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const t of history) {
    if (!t || t.kind !== kind || t.id === exclude || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
    if (out.length >= n) break;
  }
  return out;
}

/** Sementes do "Feito para si": artistas e géneros mais ouvidos no telefone (favoritas contam a dobrar). */
export function forYouSeeds(history: BasicTrack[], favs: BasicTrack[] = []): { artists: string[]; genres: string[] } {
  const a = new Map<string, { name: string; n: number }>();
  const g = new Map<string, number>();
  const add = (t: BasicTrack, w: number) => {
    if (!t || t.kind !== 'track') return;
    const name = artistOf(t);
    const key = name.toLowerCase();
    if (!GENERIC_ARTISTS.has(key)) a.set(key, { name, n: (a.get(key)?.n ?? 0) + w });
    if (t.genre) g.set(t.genre, (g.get(t.genre) ?? 0) + w);
  };
  history.forEach((t, i) => add(t, i < 10 ? 2 : 1));
  favs.forEach((t) => add(t, 2));
  const artists = [...a.values()].sort((x, y) => y.n - x.n || x.name.localeCompare(y.name)).slice(0, 3).map((x) => x.name);
  const genres = [...g.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 2).map(([k]) => k);
  return { artists, genres };
}

const normKey = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Junta várias listas alternando as fontes e tira as faixas repetidas (mesmo título e artista). */
export function mergeTracks<T extends BasicTrack>(lists: T[][], limit = 40): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max && out.length < limit; i++) {
    for (const l of lists) {
      const t = l[i];
      if (!t) continue;
      const key = `${normKey(t.title)}|${normKey(artistOf(t))}`;
      if (seen.has(key) || seen.has(t.id)) continue;
      seen.add(key); seen.add(t.id);
      out.push(t);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Guarda um termo nas pesquisas recentes: sem repetidos, o mais novo primeiro, no máximo `max`. */
export function rememberSearch(list: string[], term: string, max = 8): string[] {
  const t = term.trim();
  if (t.length < 2) return list;
  return [t, ...list.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, max);
}

// ---- transferências

/**
 * Só se transferem faixas com licença que o permite (regra em packages/services/musica/licencas.ts).
 * Faixas do catálogo trazem a decisão (download e downloadUrl); as antigas seguem o prefixo da fonte:
 * Internet Archive, ccMixter e LibriVox (licença livre), Jamendo só com a decisão do catálogo.
 */
export function canDownload(t: Pick<BasicTrack, 'id' | 'uri'> & { download?: boolean; downloadUrl?: string }): boolean {
  if (t.download === false) return false;
  if (t.download === true) return /^https:\/\//.test(t.downloadUrl ?? t.uri);
  return /^(ia:|cc:|lv:)/.test(t.id) && /^https:\/\//.test(t.uri);
}

/** Endereço do ficheiro a transferir. */
export const downloadUrlOf = (t: { uri: string; downloadUrl?: string }) => t.downloadUrl ?? t.uri;

/** Nome de ficheiro seguro para a faixa transferida. */
export function fileNameFor(t: Pick<BasicTrack, 'id' | 'uri'>): string {
  const ext = /\.(mp3|ogg|m4a|aac|flac|wav)(\?|$)/i.exec(t.uri)?.[1]?.toLowerCase() ?? 'mp3';
  return `${t.id.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80)}.${ext}`;
}

// ---- rádio

/** Países lusófonos, Angola primeiro. */
export const LUSO_COUNTRIES = ['AO', 'PT', 'BR', 'MZ', 'CV', 'ST', 'GW', 'TL'];

/** Ordena códigos de país: Angola, depois o resto da lusofonia, depois alfabeticamente pelo nome. */
export function orderCountries(codes: string[], name: (c: string) => string = (c) => c): string[] {
  const uniq = [...new Set(codes.map((c) => c.toUpperCase()))];
  const rank = (c: string) => { const i = LUSO_COUNTRIES.indexOf(c); return i < 0 ? 99 : i; };
  return uniq.sort((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b), 'pt'));
}

/** Minutos que faltam para o temporizador, arredondados para cima; 0 sem temporizador. */
export function minutesLeft(at: number | null, now: number): number {
  return at ? Math.max(1, Math.ceil((at - now) / 60000)) : 0;
}
