import { FOODS, type Food, type Nutrients } from './foods';
import { tSaude } from '../i18n';

/*
 * Lógica pura da app Calorias (sem módulos nativos, testada em __tests__/calorias.test.ts):
 * correspondência tolerante de nomes, contas das porções, totais, leitura da resposta do modelo de visão
 * e das respostas do Open Food Facts, diário por dia e alimentos frequentes.
 * Os valores são sempre estimativas: o modelo propõe, a pessoa confirma ou corrige.
 */

export type { Food, Nutrients } from './foods';

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
const KEYS: (keyof Nutrients)[] = ['kcal', 'protein', 'carbs', 'fat', 'fibre'];

/* ---------- nomes ---------- */

const STOP = new Set(['de', 'do', 'da', 'dos', 'das', 'com', 'sem', 'e', 'o', 'a', 'os', 'as', 'em', 'no', 'na', 'um', 'uma', 'of', 'with', 'and', 'the', 'in', 'an', 'some']);

/** Minúsculas, sem acentos nem pontuação. */
export function normalize(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Singular aproximado de uma palavra portuguesa (ou inglesa). Aplicado aos dois lados, basta ser consistente. */
export function singular(w: string): string {
  if (w.length <= 3) return w;
  if (/(oes|aes)$/.test(w)) return w.slice(0, -3) + 'ao';
  if (/ais$/.test(w)) return w.slice(0, -3) + 'al';
  if (/eis$/.test(w)) return w.slice(0, -3) + 'el';
  if (/ns$/.test(w)) return w.slice(0, -2) + 'm';
  if (/(res|zes)$/.test(w)) return w.slice(0, -2);
  if (/[^s]s$/.test(w)) return w.slice(0, -1);
  return w;
}

/** Palavras com significado, no singular. */
export function tokensOf(s: string): string[] {
  return normalize(s).split(' ').filter((t) => t && !STOP.has(t)).map(singular);
}

export const keyOf = (s: string) => tokensOf(s).join(' ');

/** Distância de edição (inserções, remoções e trocas). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Palavras iguais, ou com um erro de escrita quando têm 5 letras ou mais (funje e funge, moamba e muamba). */
const tokenEq = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && levenshtein(a, b) <= 1);
const allIn = (small: string[], big: string[]) => small.length > 0 && small.every((t) => big.some((u) => tokenEq(t, u)));

/** Semelhança entre o que se procura e um nome da tabela, de 0 a 1. */
export function nameScore(query: string, candidate: string): number {
  const q = tokensOf(query), c = tokensOf(candidate);
  if (!q.length || !c.length) return 0;
  if (q.join(' ') === c.join(' ')) return 1;
  if (q.length === c.length && allIn(c, q) && allIn(q, c)) return 0.97;
  // O nome da tabela está todo dentro do que o modelo disse ("arroz branco cozido com molho" contém "arroz branco").
  if (allIn(c, q)) return 0.75 + 0.2 * (c.length / q.length);
  // O que se procura está todo dentro do nome da tabela ("galinha" em "galinha grelhada").
  if (allIn(q, c)) return 0.6 + 0.3 * (q.length / c.length);
  return 0;
}

const namesOf = (f: Food) => [f.name, ...f.synonyms];

export type Match = { food: Food; score: number };

/** Melhor alimento da tabela para um nome, ou null se nenhum se parecer o suficiente. */
export function matchFood(name: string, foods: Food[] = FOODS, min = 0.6): Match | null {
  let best: Match | null = null;
  let bestLen = 0;
  for (const f of foods) {
    for (const nm of namesOf(f)) {
      const s = nameScore(name, nm);
      const len = tokensOf(nm).length;
      // Empate: fica o nome mais específico (mais palavras).
      if (s > 0 && (!best || s > best.score + 1e-9 || (Math.abs(s - best.score) < 1e-9 && len > bestLen))) { best = { food: f, score: s }; bestLen = len; }
    }
  }
  return best && best.score >= min ? best : null;
}

/** Pesquisa na tabela enquanto se escreve: aceita início de palavras ("arr" encontra arroz). */
export function searchFoods(query: string, foods: Food[] = FOODS, limit = 12): Food[] {
  const q = tokensOf(query);
  if (!q.length) return [];
  const scored: { f: Food; s: number }[] = [];
  for (const f of foods) {
    let s = 0;
    for (const nm of namesOf(f)) {
      s = Math.max(s, nameScore(query, nm));
      const c = tokensOf(nm);
      if (q.every((t) => c.some((u) => u.startsWith(t) || tokenEq(t, u)))) s = Math.max(s, 0.5 + (nm === f.name ? 0.05 : 0));
    }
    if (s > 0) scored.push({ f, s });
  }
  return scored.sort((a, b) => b.s - a.s || a.f.name.localeCompare(b.f.name)).slice(0, limit).map((x) => x.f);
}

/* ---------- contas ---------- */

const num = (x: unknown): number => {
  const v = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : typeof x === 'number' ? x : NaN;
  return Number.isFinite(v) ? v : NaN;
};

/** Nutrientes de uma porção, a partir dos valores por 100 g. */
export function scale(per100: Nutrients, grams: number): Nutrients {
  const g = Number.isFinite(grams) && grams > 0 ? grams : 0;
  const out = { ...ZERO };
  for (const k of KEYS) out[k] = ((per100[k] || 0) * g) / 100;
  return out;
}

export function sumNutrients(list: Nutrients[]): Nutrients {
  const out = { ...ZERO };
  for (const n of list) for (const k of KEYS) out[k] += Number.isFinite(n?.[k]) ? n[k] : 0;
  return out;
}

/** Arredonda para mostrar: energia às unidades, macronutrientes às décimas. */
export function roundNutrients(n: Nutrients): Nutrients {
  return { kcal: Math.round(n.kcal), protein: Math.round(n.protein * 10) / 10, carbs: Math.round(n.carbs * 10) / 10, fat: Math.round(n.fat * 10) / 10, fibre: Math.round(n.fibre * 10) / 10 };
}

/** 1240 kcal; acima de 9999 com espaço a separar os milhares. */
export function fmtKcal(kcal: number): string {
  const v = Math.round(Number.isFinite(kcal) ? kcal : 0);
  const s = Math.abs(v) >= 10000 ? String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : String(v);
  return `${s} kcal`;
}

/** Gramas com vírgula decimal abaixo de 10 g: 4,5 g; 23 g. */
export function fmtG(g: number): string {
  const v = Number.isFinite(g) ? g : 0;
  if (v > 0 && v < 10) return `${(Math.round(v * 10) / 10).toString().replace('.', ',')} g`;
  return `${Math.round(v)} g`;
}

/** Gramas escritos pela pessoa: aceita "150", "150 g", "1,5". Devolve null se não for um número válido. */
export function parseGrams(s: string): number | null {
  const v = num(String(s ?? '').replace(/[^0-9.,]/g, ''));
  if (!Number.isFinite(v) || v <= 0) return null;
  return Math.min(5000, Math.round(v * 10) / 10);
}

/* ---------- itens de uma refeição ---------- */

export type Origin = 'modelo' | 'tabela' | 'off' | 'manual';

export type MealItem = {
  id: string;
  name: string;
  grams: number;
  /** Alimento da tabela, quando há correspondência. */
  foodId: string | null;
  /** Valores por 100 g usados nas contas (da tabela, do Open Food Facts ou escritos à mão). */
  per100: Nutrients | null;
  /** Confiança do modelo (0 a 1), só para itens propostos a partir da fotografia. */
  confidence: number | null;
  origin: Origin;
  /** Nome que o modelo usou, quando foi trocado pelo da tabela. */
  detectedAs?: string;
  barcode?: string;
};

let seq = 0;
export const itemId = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`;

export function itemFromFood(f: Food, grams?: number, origin: Origin = 'tabela'): MealItem {
  return { id: itemId(), name: f.name, grams: grams ?? f.portion, foodId: f.id, per100: f.per100, confidence: null, origin };
}

export const itemNutrients = (it: MealItem): Nutrients => (it.per100 ? scale(it.per100, it.grams) : { ...ZERO });
export const mealTotals = (items: MealItem[]): Nutrients => sumNutrients(items.map(itemNutrients));

/** Itens sem valores (sem correspondência na tabela) não entram nas contas; a interface pede para escolher um alimento. */
export const missingValues = (items: MealItem[]) => items.filter((i) => !i.per100);

/** Motivo para não guardar, ou null se a refeição está pronta. */
export function validateMeal(items: MealItem[]): string | null {
  if (!items.length) return 'Junte pelo menos um alimento.';
  if (items.some((i) => !(i.grams > 0))) return 'Indique os gramas de cada alimento.';
  if (missingValues(items).length) return 'Há alimentos sem valores. Escolha o alimento correspondente na tabela ou retire-o.';
  return null;
}

/** Confiança em palavras, para mostrar com honestidade. */
export function confidenceLabel(c: number | null | undefined): string | null {
  if (c == null || !Number.isFinite(c)) return null;
  const pct = Math.round(c * 100);
  if (c >= 0.75) return `confiança alta, ${pct}%`;
  if (c >= 0.45) return `confiança média, ${pct}%`;
  return `confiança baixa, ${pct}%`;
}

/* ---------- modelo de visão ---------- */

export type Detected = { name: string; grams: number | null; confidence: number | null };

/** Resposta pedida ao modelo: lista de alimentos com nome, gramas e confiança (0 a 100). */
export const FOOD_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['alimentos'],
  properties: {
    alimentos: {
      type: 'array', maxItems: 8,
      items: {
        type: 'object', additionalProperties: false, required: ['nome', 'gramas', 'confianca'],
        properties: {
          nome: { type: 'string' },
          gramas: { type: 'integer', minimum: 1, maximum: 1500 },
          confianca: { type: 'integer', minimum: 0, maximum: 100 },
        },
      },
    },
  },
};

export const FOOD_PROMPT = {
  system: [
    'És um assistente que identifica alimentos em fotografias de refeições.',
    'Responde só com JSON. Para cada alimento visível, dá o nome em português, os gramas estimados e a tua confiança de 0 a 100.',
    'Estima os gramas pelo tamanho no prato (um prato raso tem cerca de 26 cm). Não inventes alimentos que não se vêem.',
    'Pratos comuns em Angola e Portugal: funge de bombó, funge de milho, muamba de galinha, calulu, mufete, kizaca, feijão de óleo de palma, arroz, batata, batata-doce, mandioca, banana-pão, frango, peixe grelhado, carne, ovo, pão, salada, sopa, fruta.',
    'Se não houver comida na fotografia, devolve a lista vazia.',
  ].join(' '),
  user: 'Que alimentos estão nesta fotografia e quantos gramas de cada um?',
};

/** Lê o primeiro objecto ou lista JSON de um texto, mesmo com texto à volta. */
function looseJson(text: string): unknown {
  try { return JSON.parse(text); } catch {}
  for (const [o, c] of [['{', '}'], ['[', ']']] as const) {
    const a = text.indexOf(o), b = text.lastIndexOf(c);
    if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)); } catch {} }
  }
  return null;
}

/**
 * Lê a resposta do modelo de visão, venha como objecto ou texto, em português ou inglês.
 * Gramas fora do razoável ficam limitados; nomes repetidos juntam-se (somam os gramas).
 */
export function parseVisionOutput(input: unknown): Detected[] {
  const data = typeof input === 'string' ? looseJson(input) : input;
  const list: unknown[] = Array.isArray(data) ? data
    : data && typeof data === 'object' ? ((data as any).alimentos ?? (data as any).foods ?? (data as any).items ?? (data as any).itens ?? []) : [];
  if (!Array.isArray(list)) return [];
  const out = new Map<string, Detected>();
  for (const raw of list) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const name = String(typeof raw === 'string' ? raw : (r.nome ?? r.name ?? r.alimento ?? r.food ?? '')).replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name || !keyOf(name)) continue;
    const g = num(r.gramas ?? r.grams ?? r.peso ?? r.weight);
    const grams = Number.isFinite(g) && g > 0 ? Math.min(2000, Math.max(1, Math.round(g))) : null;
    let c = num(r.confianca ?? r.confiança ?? r.confidence);
    if (Number.isFinite(c) && c > 1) c = c / 100;
    const confidence = Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : null;
    const k = keyOf(name);
    const prev = out.get(k);
    if (prev) {
      prev.grams = prev.grams != null || grams != null ? Math.min(2000, (prev.grams ?? 0) + (grams ?? 0)) : null;
      prev.confidence = prev.confidence == null ? confidence : confidence == null ? prev.confidence : Math.max(prev.confidence, confidence);
    } else out.set(k, { name: name.charAt(0).toUpperCase() + name.slice(1), grams, confidence });
    if (out.size >= 10) break;
  }
  return [...out.values()];
}

/** Itens propostos a partir do que o modelo viu: nome da tabela quando há correspondência, porção típica quando faltam os gramas. */
export function itemsFromDetected(list: Detected[], foods: Food[] = FOODS): MealItem[] {
  return list.map((d) => {
    const m = matchFood(d.name, foods);
    const grams = d.grams ?? m?.food.portion ?? 100;
    if (!m) return { id: itemId(), name: d.name, grams, foodId: null, per100: null, confidence: d.confidence, origin: 'modelo' as Origin };
    return {
      id: itemId(), name: m.food.name, grams, foodId: m.food.id, per100: m.food.per100, confidence: d.confidence, origin: 'modelo' as Origin,
      ...(keyOf(d.name) !== keyOf(m.food.name) ? { detectedAs: d.name } : {}),
    };
  });
}

/* ---------- Open Food Facts ---------- */

/** User-Agent genérico pedido pelo Open Food Facts (sem dados pessoais). */
export const OFF_AGENT = 'NOTHING-launcher/1.0';
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,product_name_pt,generic_name,brands,nutriments,serving_quantity,quantity';

export const offProductUrl = (barcode: string) => `${OFF}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`;
export const offSearchUrl = (q: string, pageSize = 20) =>
  `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q.trim())}&search_simple=1&action=process&json=1&page_size=${pageSize}&fields=${OFF_FIELDS}`;

/** Código de barras EAN-8, UPC-A, EAN-13 ou GTIN-14 com o dígito de controlo certo. */
export function validBarcode(s: string): boolean {
  const d = String(s ?? '').replace(/\s+/g, '');
  if (!/^\d{8}$|^\d{12,14}$/.test(d)) return false;
  const digits = d.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((a, v, i) => a + v * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export type OffProduct = { barcode: string; name: string; brand: string | null; per100: Nutrients; servingG: number | null; incomplete: boolean };

function offNutrients(nu: Record<string, unknown> | null | undefined): { per100: Nutrients; incomplete: boolean } | null {
  if (!nu || typeof nu !== 'object') return null;
  let kcal = num(nu['energy-kcal_100g']);
  if (!Number.isFinite(kcal)) { const kj = num(nu['energy-kj_100g'] ?? nu['energy_100g']); if (Number.isFinite(kj)) kcal = kj / 4.184; }
  if (!Number.isFinite(kcal) || kcal < 0 || kcal > 950) return null;
  const pick = (k: string) => { const v = num(nu[k]); return Number.isFinite(v) && v >= 0 && v <= 100 ? v : NaN; };
  const vals = { protein: pick('proteins_100g'), carbs: pick('carbohydrates_100g'), fat: pick('fat_100g'), fibre: pick('fiber_100g') };
  const incomplete = !Number.isFinite(vals.protein) || !Number.isFinite(vals.carbs) || !Number.isFinite(vals.fat);
  const z = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
  return { per100: { kcal: Math.round(kcal), protein: z(vals.protein), carbs: z(vals.carbs), fat: z(vals.fat), fibre: z(vals.fibre) }, incomplete };
}

function offProductOf(p: any, fallbackCode = ''): OffProduct | null {
  if (!p || typeof p !== 'object') return null;
  const nu = offNutrients(p.nutriments);
  if (!nu) return null;
  const name = String(p.product_name_pt || p.product_name || p.generic_name || '').trim();
  if (!name) return null;
  const brand = String(p.brands ?? '').split(',')[0].trim() || null;
  const sq = num(p.serving_quantity);
  return { barcode: String(p.code || fallbackCode), name: name.slice(0, 80), brand, per100: nu.per100, servingG: Number.isFinite(sq) && sq > 0 && sq < 2000 ? sq : null, incomplete: nu.incomplete };
}

/** Produto por código de barras. null quando não existe ou não tem a energia por 100 g. */
export function parseOffProduct(json: unknown, barcode = ''): OffProduct | null {
  const j = json as any;
  if (!j || (j.status !== 1 && j.status !== 'success' && !j.product)) return null;
  return offProductOf(j.product, j.code ?? barcode);
}

/** Resultados de uma pesquisa por nome (só os que têm energia por 100 g). */
export function parseOffSearch(json: unknown): OffProduct[] {
  const list = (json as any)?.products;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: OffProduct[] = [];
  for (const p of list) {
    const r = offProductOf(p);
    if (!r) continue;
    const k = r.barcode || `${r.name}|${r.brand}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

export function itemFromOff(p: OffProduct, grams?: number): MealItem {
  return { id: itemId(), name: p.brand ? `${p.name} (${p.brand})` : p.name, grams: grams ?? p.servingG ?? 100, foodId: null, per100: p.per100, confidence: null, origin: 'off', barcode: p.barcode || undefined };
}

/* ---------- refeições e diário ---------- */

export type MealKind = 'pequeno-almoco' | 'almoco' | 'lanche' | 'jantar' | 'outro';
export const MEAL_KINDS: { id: MealKind; label: string }[] = [
  { id: 'pequeno-almoco', get label() { return tSaude('calorias_logic.pequeno_almoco'); } },
  { id: 'almoco', get label() { return tSaude('calorias_logic.almoco'); } },
  { id: 'lanche', get label() { return tSaude('calorias_logic.lanche'); } },
  { id: 'jantar', get label() { return tSaude('calorias_logic.jantar'); } },
  { id: 'outro', get label() { return tSaude('calorias_logic.outro'); } },
];
export const kindLabel = (k: string) => MEAL_KINDS.find((m) => m.id === k)?.label ?? 'Refeição';

/** Tipo de refeição sugerido pela hora (a pessoa pode mudar). */
export function mealKindAt(hour: number): MealKind {
  if (hour >= 5 && hour < 11) return 'pequeno-almoco';
  if (hour >= 11 && hour < 15) return 'almoco';
  if (hour >= 15 && hour < 18) return 'lanche';
  if (hour >= 18 && hour < 23) return 'jantar';
  return 'outro';
}

export type Meal = {
  id: string;
  at: number;
  /** AAAA-MM-DD na hora do telefone. */
  day: string;
  kind: MealKind;
  items: MealItem[];
  /** Fotografia guardada no telefone (file://), se houver. */
  photo: string | null;
  /** Itens propostos pelo modelo de visão. */
  byModel: boolean;
};

export const dayKeyOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const dayTotals = (meals: Meal[], day: string): Nutrients => sumNutrients(meals.filter((m) => m.day === day).map((m) => mealTotals(m.items)));

/** Energia por dia nos últimos n dias (o último é hoje). */
export function lastDays(meals: Meal[], now: number, days = 7): { day: string; kcal: number; today: boolean }[] {
  const out: { day: string; kcal: number; today: boolean }[] = [];
  const base = new Date(now);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i, 12);
    const k = dayKeyOf(d.getTime());
    out.push({ day: k, kcal: dayTotals(meals, k).kcal, today: i === 0 });
  }
  return out;
}

/** Refeições agrupadas por dia, do mais recente para o mais antigo. */
export function groupByDay(meals: Meal[]): { day: string; meals: Meal[]; totals: Nutrients }[] {
  const m = new Map<string, Meal[]>();
  for (const x of meals) { if (!m.has(x.day)) m.set(x.day, []); m.get(x.day)!.push(x); }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, list]) => { const sorted = list.slice().sort((a, b) => a.at - b.at); return { day, meals: sorted, totals: sumNutrients(sorted.map((x) => mealTotals(x.items))) }; });
}

export type Frequent = { key: string; name: string; grams: number; foodId: string | null; per100: Nutrients; count: number };

/**
 * Alimentos que a pessoa regista mais vezes (últimos 60 dias), para os voltar a juntar com um toque.
 * Os gramas sugeridos são a mediana dos registos; registos recentes contam mais.
 */
export function frequentFoods(meals: Meal[], now: number, n = 6): Frequent[] {
  const since = now - 60 * 86400000;
  const acc = new Map<string, { name: string; grams: number[]; foodId: string | null; per100: Nutrients; score: number; count: number; last: number }>();
  for (const m of meals) {
    if (m.at < since) continue;
    const w = 1 + Math.max(0, 1 - (now - m.at) / (30 * 86400000));
    for (const it of m.items) {
      if (!it.per100 || !(it.grams > 0)) continue;
      const k = it.foodId ?? (it.barcode ? `off:${it.barcode}` : `nome:${keyOf(it.name)}`);
      const a = acc.get(k) ?? { name: it.name, grams: [], foodId: it.foodId, per100: it.per100, score: 0, count: 0, last: 0 };
      a.grams.push(it.grams); a.score += w; a.count++;
      if (m.at >= a.last) { a.last = m.at; a.name = it.name; a.per100 = it.per100; }
      acc.set(k, a);
    }
  }
  const median = (xs: number[]) => { const s = xs.slice().sort((x, y) => x - y); const i = Math.floor(s.length / 2); return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  return [...acc.entries()]
    .filter(([, a]) => a.count >= 2)
    .sort((x, y) => y[1].score - x[1].score || y[1].last - x[1].last)
    .slice(0, n)
    .map(([key, a]) => ({ key, name: a.name, grams: Math.round(median(a.grams)), foodId: a.foodId, per100: a.per100, count: a.count }));
}

export function itemFromFrequent(f: Frequent): MealItem {
  return { id: itemId(), name: f.name, grams: f.grams, foodId: f.foodId, per100: f.per100, confidence: null, origin: f.foodId ? 'tabela' : 'manual' };
}

/* ---------- valor de referência (opcional, definido pela pessoa) ---------- */

export const REFERENCE_MIN = 1000;
export const REFERENCE_MAX = 5000;
export const clampReference = (v: number) => Math.max(REFERENCE_MIN, Math.min(REFERENCE_MAX, Math.round((Number.isFinite(v) ? v : 2000) / 50) * 50));

/** Fracção do valor de referência, só para desenhar; sem cores de aviso nem limites. null sem referência. */
export function referenceFraction(kcal: number, reference: number | null | undefined): number | null {
  if (!reference || reference <= 0) return null;
  return Math.max(0, Math.min(1, kcal / reference));
}

export const NEUTRAL_NOTE = (): string => tSaude('calorias_logic.nota_neutra');
