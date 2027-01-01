import { limitsOf, type Placed, type Size } from '../widgetRegistry';
import { tLauncher } from '../../i18n';

/*
 * Lógica pura da grelha do ecrã inicial: tamanho de cada widget em células, colocação com colisões (os outros
 * afastam-se), encaixe na célula mais próxima, mover e redimensionar com botões (caminho acessível), histórico
 * para desfazer e refazer, e as grelhas propostas. Testada em __tests__/ecra-inicial.test.ts.
 */

export type Rect = { x: number; y: number; w: number; h: number };
export type Box = { item: Placed; x: number; y: number; w: number; h: number };

const LEGACY: Record<Size, [number, number]> = { s: [1, 1], m: [2, 1], l: [2, 2] };
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Colunas e linhas de um widget, dentro dos limites do tipo e das colunas da página. */
export function spanOf(p: Placed, cols: number): [number, number] {
  const { min, max } = limitsOf(p.type);
  const [lw, lh] = LEGACY[p.size] ?? [1, 1];
  const maxW = Math.min(max[0], cols);
  return [clamp(p.w ?? lw, Math.min(min[0], maxW), maxW), clamp(p.h ?? lh, min[1], max[1])];
}
export const sizeOf = (w: number, h: number): Size => (w >= 2 && h >= 2 ? 'l' : w >= 2 ? 'm' : 's');

/**
 * Coloca os widgets na grelha. O que está a ser mexido (fixed) fica onde o dedo o pôs; os outros mantêm a sua
 * célula se couberem, senão passam ao primeiro espaço livre a seguir (empurrados para baixo).
 */
export function resolve(items: Placed[], cols: number, fixed?: Rect & { id: string }): Box[] {
  const occ: boolean[][] = [];
  const fits = (x: number, y: number, w: number, h: number) => {
    if (x < 0 || y < 0 || x + w > cols) return false;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occ[j]?.[i]) return false;
    return true;
  };
  const mark = (x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) { occ[j] = occ[j] ?? []; for (let i = x; i < x + w; i++) occ[j][i] = true; } };
  const out: Box[] = [];
  const f = fixed ? items.find((i) => i.id === fixed.id) : undefined;
  if (f && fixed) {
    const w = Math.min(fixed.w, cols), x = clamp(fixed.x, 0, cols - w), y = Math.max(0, fixed.y);
    mark(x, y, w, fixed.h);
    out.push({ item: f, x, y, w, h: fixed.h });
  }
  const has = (p: Placed) => typeof p.x === 'number' && typeof p.y === 'number';
  const rest = items.filter((i) => i !== f).map((it, idx) => ({ it, idx }));
  rest.sort((a, b) => {
    const ap = has(a.it), bp = has(b.it);
    if (ap !== bp) return ap ? -1 : 1;
    if (ap) return a.it.y! - b.it.y! || a.it.x! - b.it.x! || a.idx - b.idx;
    return a.idx - b.idx;
  });
  for (const { it } of rest) {
    const [w, h] = spanOf(it, cols);
    if (has(it)) {
      const x = clamp(it.x!, 0, cols - w);
      if (fits(x, it.y!, w, h)) { mark(x, it.y!, w, h); out.push({ item: it, x, y: it.y!, w, h }); continue; }
    }
    let done = false;
    for (let y = has(it) ? it.y! : 0; y < 400 && !done; y++) {
      for (let x = 0; x <= cols - w; x++) {
        if (fits(x, y, w, h)) { mark(x, y, w, h); out.push({ item: it, x, y, w, h }); done = true; break; }
      }
    }
  }
  return out;
}

/** Grava as posições resolvidas: o que se vê é o que fica. */
export const normalize = (boxes: Box[]): Placed[] =>
  [...boxes].sort((a, b) => a.y - b.y || a.x - b.x).map((b) => ({ ...b.item, x: b.x, y: b.y, w: b.w, h: b.h, size: sizeOf(b.w, b.h) }));

/** Célula mais próxima de uma posição em píxeis (encaixe ao largar). */
export function snapCell(left: number, top: number, stepX: number, stepY: number, w: number, cols: number): { x: number; y: number } {
  return { x: clamp(Math.round(left / stepX), 0, Math.max(0, cols - w)), y: Math.max(0, Math.round(top / stepY)) };
}

/** Linhas ocupadas pela página. */
export const rowsUsed = (boxes: Box[]) => boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0);

/** Move um widget uma ou mais células (botões de mover, leitor de ecrã). Os outros afastam-se. */
export function moveBy(items: Placed[], id: string, dx: number, dy: number, cols: number): Placed[] {
  const boxes = resolve(items, cols);
  const b = boxes.find((x) => x.item.id === id);
  if (!b) return items;
  const x = clamp(b.x + dx, 0, cols - b.w), y = Math.max(0, b.y + dy);
  if (x === b.x && y === b.y) return normalize(boxes);
  return normalize(resolve(items, cols, { id, x, y, w: b.w, h: b.h }));
}

/** Muda o tamanho com botões, dentro dos limites do tipo. */
export function resizeBy(items: Placed[], id: string, dw: number, dh: number, cols: number): Placed[] {
  const boxes = resolve(items, cols);
  const b = boxes.find((x) => x.item.id === id);
  if (!b) return items;
  const { min, max } = limitsOf(b.item.type);
  const w = clamp(b.w + dw, Math.min(min[0], cols), Math.min(max[0], cols - b.x));
  const h = clamp(b.h + dh, min[1], max[1]);
  return normalize(resolve(items, cols, { id, x: b.x, y: b.y, w, h }));
}

/** Põe um widget num tamanho exacto, mantendo o canto superior esquerdo sempre que cabe. */
export function resizeTo(items: Placed[], id: string, w: number, h: number, cols: number): Placed[] {
  const boxes = resolve(items, cols);
  const b = boxes.find((x) => x.item.id === id);
  if (!b) return items;
  return normalize(resolve(items, cols, { id, x: Math.min(b.x, cols - w), y: b.y, w, h }));
}

/** Primeiro espaço livre para um widget novo. */
export function firstFree(items: Placed[], cols: number, w: number, h: number): { x: number; y: number } {
  const probe: Placed = { id: '__novo__', type: '__novo__', size: 's', w, h };
  const boxes = resolve([...items, probe], cols);
  const b = boxes.find((x) => x.item.id === '__novo__');
  return b ? { x: b.x, y: b.y } : { x: 0, y: rowsUsed(boxes) };
}

/** Descrição falada da posição, para o leitor de ecrã. */
export function describeBox(b: Rect, cols: number): string {
  return `Coluna ${b.x + 1} de ${cols}, linha ${b.y + 1}, ${b.w} por ${b.h} células`;
}

// ---- grelhas propostas

export type GridId = 'auto' | '4x6' | '5x7' | '6x8';
export const GRIDS: { id: GridId; label: string; cols: 0 | 4 | 5 | 6; rows: 0 | 6 | 7 | 8; hint: string }[] = [
  { id: 'auto', get label() { return tLauncher('d_grelha.automatica'); }, cols: 0, rows: 0, get hint() { return tLauncher('d_grelha.celulas_quadradas_conforme_ecra'); } },
  { id: '4x6', get label() { return tLauncher('d_grelha.4_x_6'); }, cols: 4, rows: 6, get hint() { return tLauncher('d_grelha.widgets_grandes_faceis_tocar'); } },
  { id: '5x7', get label() { return tLauncher('d_grelha.5_x_7'); }, cols: 5, rows: 7, get hint() { return tLauncher('d_grelha.equilibrio_entre_espaco_tamanho'); } },
  { id: '6x8', get label() { return tLauncher('d_grelha.6_x_8'); }, cols: 6, rows: 8, get hint() { return tLauncher('d_grelha.mais_informacao_pagina'); } },
];
export function gridOf(cols: number, rows: number): GridId {
  return GRIDS.find((g) => g.cols === cols && g.rows === rows)?.id ?? 'auto';
}

// ---- desfazer e refazer

export type History<T> = { past: T[]; future: T[]; limit: number };
export const emptyHistory = <T>(limit = 30): History<T> => ({ past: [], future: [], limit });
/** Guarda o estado anterior antes de uma mudança. Uma mudança nova apaga o que se podia refazer. */
export function record<T>(h: History<T>, prev: T): History<T> {
  const past = [...h.past, prev];
  return { ...h, past: past.length > h.limit ? past.slice(past.length - h.limit) : past, future: [] };
}
export function undo<T>(h: History<T>, current: T): { h: History<T>; value: T } | null {
  if (!h.past.length) return null;
  const value = h.past[h.past.length - 1];
  return { h: { ...h, past: h.past.slice(0, -1), future: [current, ...h.future] }, value };
}
export function redo<T>(h: History<T>, current: T): { h: History<T>; value: T } | null {
  if (!h.future.length) return null;
  const [value, ...future] = h.future;
  return { h: { ...h, past: [...h.past, current], future }, value };
}
