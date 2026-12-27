/*
 * Inteligência do NOTHING: funções puras (sem modelo, sem React Native), testadas em __tests__/ia.test.ts.
 * Servem de reserva quando o modelo local ainda não foi descarregado, e para pontuar interesse.
 */

const STOP = new Set(('a o os as um uma uns umas de do da dos das em no na nos nas por para com sem que se ao aos à às e ou mas ' +
  'é são foi ser ter tem há como mais menos muito pouco já não sim seu sua seus suas este esta isto esse essa isso ele ela eles elas ' +
  'the a an of to in on for with and or but is are was were be been has have had it its this that these those by from at as not').split(' '));

export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Palavras com significado (sem acentos, sem palavras vazias, 3 letras ou mais). */
export function terms(text: string): string[] {
  return fold(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
}

/** Divide em frases, sem cortar abreviaturas comuns nem números decimais. */
export function sentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  return clean
    .replace(/\b(Sr|Sra|Dr|Dra|Prof|etc|vs|e\.g|i\.e|Fig|al)\./gi, '$1\u0000')
    .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9"(])/)
    .map((s) => s.replace(/\u0000/g, '.').trim())
    .filter((s) => s.length > 20);
}

/**
 * Resumo por extracção: escolhe as frases com mais palavras frequentes do texto (e o título, se houver),
 * mantendo a ordem original. Usado quando o modelo local não está disponível.
 */
export function extractiveSummary(text: string, n = 3, title = ''): string[] {
  const list = sentences(text);
  if (list.length <= n) return list;
  const freq = new Map<string, number>();
  for (const w of terms(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const head = new Set(terms(title));
  const scored = list.map((s, i) => {
    const ws = terms(s);
    if (!ws.length) return { i, s, v: 0 };
    let v = 0;
    for (const w of ws) v += (freq.get(w) ?? 0) + (head.has(w) ? 3 : 0);
    // Frases do início pesam um pouco mais (costumam ter o essencial); frases muito longas pesam menos.
    return { i, s, v: (v / Math.sqrt(ws.length)) * (i === 0 ? 1.3 : i < 3 ? 1.1 : 1) };
  });
  return scored.sort((a, b) => b.v - a.v).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.s);
}

/* ---------- aprendizagem contínua: interesses com esquecimento ---------- */

export type Signal = { at: number; topic: string; weight: number };
export const HALF_LIFE_DAYS = 21;

/** Peso de um sinal com o tempo: metade a cada HALF_LIFE_DAYS dias. */
export const decayed = (s: Signal, now: number) => s.weight * Math.pow(0.5, Math.max(0, now - s.at) / (HALF_LIFE_DAYS * 86_400_000));

/** Interesses actuais (tema para peso), com esquecimento; ignora pesos desprezáveis. */
export function interestMap(signals: Signal[], now = Date.now()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of signals) out[s.topic] = (out[s.topic] ?? 0) + decayed(s, now);
  for (const k of Object.keys(out)) if (Math.abs(out[k]) < 0.05) delete out[k];
  return out;
}

/** Quanto um texto corresponde aos interesses (0 a 1). Temas negativos (saltados) reduzem. */
export function interestScore(text: string, interests: Record<string, number>): number {
  const ws = new Set(terms(text));
  let pos = 0, neg = 0, max = 0;
  for (const [t, v] of Object.entries(interests)) {
    max = Math.max(max, Math.abs(v));
    const hit = terms(t).every((w) => ws.has(w));
    if (!hit) continue;
    if (v > 0) pos += v; else neg += -v;
  }
  if (max <= 0) return 0;
  return Math.max(0, Math.min(1, (pos - neg) / (max * 2)));
}

/** Temas a aprender a partir de um texto lido: as palavras mais significativas (até n). */
export function topicsOf(text: string, n = 4): string[] {
  const freq = new Map<string, number>();
  for (const w of terms(text)) if (!/^\d+$/.test(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map(([w]) => w);
}
