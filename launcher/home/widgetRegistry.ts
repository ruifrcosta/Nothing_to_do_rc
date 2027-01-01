import type React from 'react';
import type { Theme } from '@nothing/core/theme';
import type { InkPref } from '@nothing/core/launcher';
import { tLauncher } from '../i18n';

/*
 * Registo de widgets do ecrã inicial. Cada tipo de widget regista-se aqui com o nome, a família, os tamanhos em
 * células e o componente que o desenha. O motor da grelha (widgets.tsx), a folha de adicionar, as pilhas
 * inteligentes e as disposições lêem só daqui, por isso outros módulos (por exemplo o gerador de widgets)
 * acrescentam tipos novos sem mexer em widgets.tsx.
 *
 * Este ficheiro é lógica pura: não importa React Native, para poder ser testado e lido por módulos sem ecrã.
 */

export type Size = 's' | 'm' | 'l';
/** Tamanho em colunas x linhas. */
export type SizeId = '1x1' | '2x1' | '1x2' | '2x2' | '3x2' | '4x1' | '4x2' | '4x3' | '4x4';
export const SIZE_IDS: SizeId[] = ['1x1', '2x1', '1x2', '2x2', '3x2', '4x1', '4x2', '4x3', '4x4'];

export type WidgetBg = 'cartao' | 'transparente' | 'invertido';

/**
 * Opções de um widget colocado. bg, ink e transparency sobrepõem-se às escolhas gerais. As restantes chaves
 * pertencem a cada tipo (definições próprias); stack e pin são das pilhas inteligentes.
 */
export type WidgetOpts = {
  bg?: WidgetBg; seconds?: boolean; showDate?: boolean; ink?: InkPref; transparency?: number | null;
  /** Pilha inteligente: tipos dos widgets da pilha, pela ordem escolhida. */
  stack?: string[];
  /** Pilha inteligente: tipo fixado pela pessoa (deixa de rodar sozinha). */
  pin?: string | null;
  [key: string]: unknown;
};

/** Widget colocado numa página. size fica por compatibilidade; w, h, x e y mandam quando existem. */
export type Placed = { id: string; type: string; size: Size; w?: number; h?: number; x?: number; y?: number; opts?: WidgetOpts };

/** O que cada componente de widget recebe. */
export type WProps = { size: Size; w: number; h: number; cell: number; width: number; height: number; theme: Theme; opts: WidgetOpts; preview?: boolean };

/** Famílias, pela ordem em que aparecem na folha de adicionar. */
export const FAMILIES = [
  { id: 'fdaie', label: 'FDAIE' },
  { id: 'saude', get label() { return tLauncher('d_widgetregistry.saude'); } },
  { id: 'agenda', get label() { return tLauncher('d_widgetregistry.agenda_tarefas'); } },
  { id: 'relogio', get label() { return tLauncher('d_widgetregistry.relogios'); } },
  { id: 'tempo', get label() { return tLauncher('d_widgetregistry.tempo_ceu'); } },
  { id: 'media', get label() { return tLauncher('d_widgetregistry.musica_radio'); } },
  { id: 'leitura', get label() { return tLauncher('d_widgetregistry.noticias_leitura'); } },
  { id: 'conversas', get label() { return tLauncher('d_widgetregistry.conversas'); } },
  { id: 'carteira', get label() { return tLauncher('d_widgetregistry.carteira'); } },
  { id: 'ficheiros', get label() { return tLauncher('d_widgetregistry.ficheiros'); } },
  { id: 'sistema', get label() { return tLauncher('d_widgetregistry.telefone'); } },
  { id: 'ferramentas', get label() { return tLauncher('d_widgetregistry.ferramentas'); } },
] as const;
export type Family = (typeof FAMILIES)[number]['id'];

/** Sinais do momento para escolher o widget de uma pilha. Cada um pode faltar. */
export type RelevanceCtx = {
  now: number;
  fastActive: boolean;
  musicPlaying: boolean;
  /** Minutos até ao próximo evento (negativo se já começou), ou null. */
  eventMinutes: number | null;
  unread: number;
  battery: number | null;
  charging: boolean;
  tasksToday: number;
  timerRunning: boolean;
};

/** Definição própria de um widget, mostrada nas Definições do widget e gravada em opts[key]. */
export type WidgetSetting =
  | { key: string; label: string; kind: 'escolha'; options: { value: string; label: string }[]; hint?: string }
  | { key: string; label: string; kind: 'texto'; placeholder?: string; max?: number; hint?: string }
  | { key: string; label: string; kind: 'data'; hint?: string }
  | { key: string; label: string; kind: 'interruptor'; hint?: string };

export type WidgetDef = {
  /** Identificador estável, gravado nas páginas. Nunca muda depois de publicado. */
  type: string;
  label: string;
  family: Family;
  /** Tamanhos propostos, do mais pequeno ao maior. */
  sizes: SizeId[];
  defaultSize: SizeId;
  render: React.ComponentType<WProps>;
  /** Frase curta para a folha de adicionar. */
  description?: string;
  /** Palavras extra para a pesquisa da folha de adicionar. */
  keywords?: string[];
  settings?: WidgetSetting[];
  /** Módulos de onde vêm as acções FDAIE do widget. */
  apps?: string[];
  /** Lê rede, calendário ou outros dados lentos: monta depois do primeiro desenho. */
  heavy?: boolean;
  /** Redondo quando quadrado. */
  round?: boolean;
  bg?: WidgetBg;
  /** Opções antigas dos widgets de origem. */
  options?: ('seconds' | 'date')[];
  /** Limites ao redimensionar com as pegas; por omissão vêm dos tamanhos propostos. */
  min?: [number, number];
  max?: [number, number];
  /** Os widgets de origem propõem também os tamanhos intermédios dentro dos limites. */
  legacyPresets?: boolean;
  /** Quanto interessa agora, de 0 a 1, para as pilhas inteligentes. */
  relevance?: (ctx: RelevanceCtx) => number;
  /** Escondido da folha de adicionar (por exemplo, a própria pilha). */
  hidden?: boolean;
};

const defs = new Map<string, WidgetDef>();
const listeners = new Set<() => void>();
let version = 0;

export function parseSize(s: SizeId | string): [number, number] {
  const m = /^(\d)x(\d)$/.exec(s);
  return m ? [Number(m[1]), Number(m[2])] : [1, 1];
}
export const sizeIdOf = (w: number, h: number) => `${w}x${h}` as SizeId;

/** Regista ou substitui um tipo de widget. Devolve uma função que o retira. */
export function registerWidget(d: WidgetDef): () => void {
  if (!d || typeof d.type !== 'string' || !/^[a-z0-9][a-z0-9:._-]*$/i.test(d.type)) throw new Error(`Tipo de widget inválido: ${String(d?.type)}`);
  const sizes = (d.sizes?.length ? d.sizes : [d.defaultSize ?? '2x2']).filter((s) => /^\dx\d$/.test(s));
  // Copy with the property descriptors, so label and description getters keep following the language (docs/I18N.md).
  const def = Object.defineProperties({}, Object.getOwnPropertyDescriptors(d)) as WidgetDef;
  def.sizes = sizes;
  def.defaultSize = sizes.includes(d.defaultSize) ? d.defaultSize : sizes[0];
  defs.set(d.type, def);
  version++;
  listeners.forEach((f) => f());
  return () => { if (defs.get(d.type) === def) { defs.delete(d.type); version++; listeners.forEach((f) => f()); } };
}
export const getWidgetDef = (type: string): WidgetDef | undefined => defs.get(type);
export const hasWidget = (type: string) => defs.has(type);
export const listWidgetDefs = (): WidgetDef[] => [...defs.values()];
export const registryVersion = () => version;
export function onRegistryChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** Limites [minW, minH] e [maxW, maxH] em células. Um tipo desconhecido aceita de 1 x 1 a 4 x 4. */
export function limitsOf(type: string): { min: [number, number]; max: [number, number] } {
  const d = defs.get(type);
  if (!d) return { min: [1, 1], max: [4, 4] };
  const dims = d.sizes.map(parseSize);
  const min: [number, number] = d.min ?? [Math.min(...dims.map((x) => x[0])), Math.min(...dims.map((x) => x[1]))];
  const max: [number, number] = d.max ?? [Math.max(...dims.map((x) => x[0])), Math.max(...dims.map((x) => x[1]))];
  return { min, max };
}

/** Tamanho a usar ao juntar um widget: o de omissão, ou o maior que cabe nas colunas. */
export function defaultSpan(type: string, cols = 4): [number, number] {
  const d = defs.get(type);
  if (!d) return [2, 2];
  const [w, h] = parseSize(d.defaultSize);
  if (w <= cols) return [w, h];
  const fit = d.sizes.map(parseSize).filter(([x]) => x <= cols).sort((a, b) => b[0] * b[1] - a[0] * a[1])[0];
  return fit ?? [Math.min(w, cols), h];
}

const LEGACY_PRESETS: [number, number][] = [[1, 1], [2, 1], [2, 2], [3, 2], [4, 1], [4, 2], [4, 3], [4, 4], [3, 3], [1, 2], [2, 3]];

/** Tamanhos propostos em "Redimensionar" e nas Definições do widget, dentro das colunas da página. */
export function presetsFor(type: string, cols: number): [number, number][] {
  const d = defs.get(type);
  const { min, max } = limitsOf(type);
  const inside = ([w, h]: [number, number]) => w >= min[0] && h >= min[1] && w <= Math.min(max[0], cols) && h <= max[1];
  const list = !d || d.legacyPresets ? LEGACY_PRESETS.filter(inside) : d.sizes.map(parseSize).filter(([w]) => w <= cols);
  const seen = new Set<string>();
  return list.filter(([w, h]) => { const k = `${w}x${h}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a[0] * a[1] - b[0] * b[1] || a[0] - b[0]);
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Pesquisa e filtro por família da folha de adicionar. */
export function searchWidgets(q: string, family: Family | null = null, list: WidgetDef[] = listWidgetDefs()): WidgetDef[] {
  const f = fold(q.trim());
  const famOrder = new Map<string, number>(FAMILIES.map((x, i) => [x.id, i]));
  return list
    .filter((d) => !d.hidden && (!family || d.family === family))
    .filter((d) => !f || fold(`${d.label} ${d.description ?? ''} ${(d.keywords ?? []).join(' ')} ${FAMILIES.find((x) => x.id === d.family)?.label ?? ''}`).includes(f))
    .sort((a, b) => (famOrder.get(a.family) ?? 99) - (famOrder.get(b.family) ?? 99) || a.label.localeCompare(b.label, 'pt'));
}

// ---- migração das páginas gravadas

/** Nomes antigos que mudaram (nenhum até agora; fica o lugar para não perder ecrãs gravados). */
export const TYPE_ALIASES: Record<string, string> = {};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Um widget gravado em qualquer versão anterior, ou null se não se pode ler. Mantém sempre id e tipo. */
export function migratePlaced(raw: unknown): Placed | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id || typeof raw.type !== 'string' || !raw.type) return null;
  const type = TYPE_ALIASES[raw.type] ?? raw.type;
  const size: Size = raw.size === 's' || raw.size === 'm' || raw.size === 'l' ? raw.size : 's';
  const out: Placed = { id: raw.id, type, size };
  for (const k of ['w', 'h', 'x', 'y'] as const) {
    const v = raw[k];
    if (isNum(v)) out[k] = Math.max(k === 'w' || k === 'h' ? 1 : 0, Math.round(v));
  }
  if (isObj(raw.opts)) {
    const opts = { ...raw.opts } as WidgetOpts;
    if (opts.stack !== undefined && !(Array.isArray(opts.stack) && opts.stack.every((x) => typeof x === 'string'))) delete opts.stack;
    out.opts = opts;
  }
  return out;
}

/**
 * Páginas gravadas em qualquer versão: aceita a lista de páginas ou a página única antiga. Os tipos que este
 * telefone ainda não conhece (por exemplo de um módulo que regista mais tarde) ficam guardados e aparecem como
 * espaço reservado, para nunca se perderem. Ids repetidos ficam só na primeira ocorrência.
 */
export function migratePages(raw: unknown): Placed[][] | null {
  if (!Array.isArray(raw)) return null;
  const pages = raw.length && raw.every((p) => !Array.isArray(p)) ? [raw] : raw;
  const seen = new Set<string>();
  const out = pages.map((p) => (Array.isArray(p) ? p : []).map(migratePlaced).filter((x): x is Placed => {
    if (!x || seen.has(x.id)) return false;
    seen.add(x.id);
    return true;
  }));
  return out.length ? out : null;
}

/** Forma válida de páginas (para importar configurações e ambientes). */
export const validPagesShape = (v: unknown): v is Placed[][] => Array.isArray(v) && v.length > 0 && v.every((p) => Array.isArray(p) && p.every((x) => isObj(x) && typeof x.id === 'string' && typeof x.type === 'string'));
