// Conversas: pesquisa no que está decifrado neste telefone (lógica pura, testável).
//
// O servidor não pode pesquisar mensagens cifradas. A pesquisa corre sobre a cópia local decifrada (guardada
// cifrada no armazenamento do telefone, ver armazem.ts) e nunca sai do aparelho.
// Regras: ignora acentos e maiúsculas; cada palavra escrita tem de aparecer como início de uma palavra do
// texto; frases entre aspas têm de aparecer inteiras. Ordena por relevância e, depois, pela data.

export type Doc = { id: string; conversationId: string; from: string; at: number; text: string; kind?: 'texto' | 'foto' | 'video' | 'voz' | 'ficheiro' | 'ligacao' };
export type Hit = { doc: Doc; score: number; ranges: [number, number][] };
export type Filter = { conversationId?: string; from?: string; kind?: Doc['kind']; since?: number };

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT');

/** Separa a pesquisa em frases (entre aspas) e palavras. */
export function parseQuery(q: string): { phrases: string[]; words: string[] } {
  const phrases: string[] = [];
  const rest = q.replace(/"([^"]+)"/g, (_, p: string) => { if (p.trim()) phrases.push(fold(p.trim())); return ' '; });
  const words = fold(rest).split(/[^\p{L}\p{N}@#]+/u).filter((w) => w.length > 0);
  return { phrases, words };
}

const LINK = /https?:\/\/\S+/i;

export function search(docs: Doc[], q: string, filter: Filter = {}, limit = 100, now = Date.now()): Hit[] {
  const { phrases, words } = parseQuery(q);
  const onlyFilter = !phrases.length && !words.length;
  const hits: Hit[] = [];
  for (const d of docs) {
    if (filter.conversationId && d.conversationId !== filter.conversationId) continue;
    if (filter.from && d.from !== filter.from) continue;
    if (filter.since && d.at < filter.since) continue;
    if (filter.kind) {
      const kind = d.kind ?? (LINK.test(d.text) ? 'ligacao' : 'texto');
      if (filter.kind === 'ligacao' ? !LINK.test(d.text) : kind !== filter.kind) continue;
    }
    if (onlyFilter) {
      if (!Object.keys(filter).length) continue;
      hits.push({ doc: d, score: 0, ranges: [] });
      continue;
    }
    const f = fold(d.text);
    const ranges: [number, number][] = [];
    let ok = true;
    let score = 0;
    for (const p of phrases) {
      const i = f.indexOf(p);
      if (i < 0) { ok = false; break; }
      ranges.push([i, i + p.length]);
      score += 3;
    }
    if (!ok) continue;
    for (const w of words) {
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');
      const m = re.exec(f);
      if (!m) { ok = false; break; }
      const start = m.index + m[1].length;
      ranges.push([start, start + w.length]);
      // Palavra inteira vale mais do que início de palavra.
      const after = f[start + w.length];
      score += after === undefined || !/[\p{L}\p{N}]/u.test(after) ? 2 : 1;
    }
    if (!ok) continue;
    // Mais recente vale um pouco mais (meio ponto por cada semana a menos, até 2 pontos).
    const weeks = Math.max(0, (now - d.at) / (7 * 86400_000));
    score += Math.max(0, 2 - weeks * 0.5);
    hits.push({ doc: d, score, ranges: ranges.sort((a, b) => a[0] - b[0]) });
  }
  return hits.sort((a, b) => b.score - a.score || b.doc.at - a.doc.at).slice(0, limit);
}

/** Pedaço de texto à volta da primeira ocorrência, para a lista de resultados. */
export function snippet(text: string, ranges: [number, number][], width = 80): { text: string; marks: [number, number][] } {
  if (!ranges.length || text.length <= width) return { text, marks: ranges.filter(([a]) => a < text.length) };
  const start = Math.max(0, Math.min(ranges[0][0] - 20, text.length - width));
  const end = Math.min(text.length, start + width);
  const pre = start > 0 ? '...' : '';
  const shift = start - pre.length;
  return {
    text: pre + text.slice(start, end) + (end < text.length ? '...' : ''),
    marks: ranges.filter(([a, b]) => a >= start && b <= end).map(([a, b]) => [a - shift, b - shift] as [number, number]),
  };
}
