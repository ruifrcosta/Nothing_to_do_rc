// Conversas: widgets partilhados dentro das conversas (lógica pura, testável).
//
// Uma lista partilhada (compras, tarefas) ou um temporizador partilhado (por exemplo um jejum feito a dois)
// vivem DENTRO da conversa cifrada: cada alteração é uma operação pequena enviada como mensagem cifrada
// (conteúdo "widget" em conteudo.ts). O servidor não sabe que existe um widget.
// Cada telefone junta as operações e chega ao mesmo estado, seja qual for a ordem de chegada:
// cada campo guarda o último valor pelo relógio de Lamport (contador, pessoa): registo "último escreve ganha".

export type Clock = { c: number; by: string };
export const newer = (a: Clock, b: Clock | undefined) => !b || a.c > b.c || (a.c === b.c && a.by > b.by);

export type WidgetKind = 'lista' | 'temporizador';

export type Op =
  | { wid: string; tipo: 'lista'; op: 'criar'; titulo: string; clk: Clock }
  | { wid: string; tipo: 'lista'; op: 'item'; item: string; texto?: string; feito?: boolean; apagado?: boolean; clk: Clock }
  | { wid: string; tipo: 'temporizador'; op: 'criar'; titulo: string; horas: number; clk: Clock }
  | { wid: string; tipo: 'temporizador'; op: 'iniciar' | 'parar'; em: number; clk: Clock }
  | { wid: string; tipo: 'temporizador'; op: 'meta'; horas: number; clk: Clock };

type Reg<T> = { v: T; clk: Clock };
export type ListItem = { id: string; texto: Reg<string>; feito: Reg<boolean>; apagado: Reg<boolean> };
export type ListState = { wid: string; tipo: 'lista'; titulo: Reg<string>; itens: Record<string, ListItem> };
export type TimerState = { wid: string; tipo: 'temporizador'; titulo: Reg<string>; horas: Reg<number>; inicio: Reg<number | null> };
export type WidgetState = ListState | TimerState;

const okClock = (v: any): v is Clock => v && Number.isInteger(v.c) && v.c >= 0 && typeof v.by === 'string' && v.by.length <= 64;
const okId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 40;

export function parseOp(v: unknown): Op | null {
  const o = v as any;
  if (!o || !okId(o.wid) || !okClock(o.clk)) return null;
  if (o.tipo === 'lista') {
    if (o.op === 'criar' && typeof o.titulo === 'string' && o.titulo.length <= 60) return { wid: o.wid, tipo: 'lista', op: 'criar', titulo: o.titulo, clk: o.clk };
    if (o.op === 'item' && okId(o.item)) {
      const op: Op = { wid: o.wid, tipo: 'lista', op: 'item', item: o.item, clk: o.clk };
      if (typeof o.texto === 'string' && o.texto.length <= 200) op.texto = o.texto;
      if (typeof o.feito === 'boolean') op.feito = o.feito;
      if (typeof o.apagado === 'boolean') op.apagado = o.apagado;
      return op;
    }
  }
  if (o.tipo === 'temporizador') {
    if (o.op === 'criar' && typeof o.titulo === 'string' && o.titulo.length <= 60 && Number.isFinite(o.horas)) return { wid: o.wid, tipo: 'temporizador', op: 'criar', titulo: o.titulo, horas: clampHours(o.horas), clk: o.clk };
    if ((o.op === 'iniciar' || o.op === 'parar') && Number.isFinite(o.em)) return { wid: o.wid, tipo: 'temporizador', op: o.op, em: o.em, clk: o.clk };
    if (o.op === 'meta' && Number.isFinite(o.horas)) return { wid: o.wid, tipo: 'temporizador', op: 'meta', horas: clampHours(o.horas), clk: o.clk };
  }
  return null;
}

const clampHours = (h: number) => Math.max(1, Math.min(72, Math.round(h)));
const zero: Clock = { c: -1, by: '' };

/** Junta todas as operações (em qualquer ordem) e devolve o estado de cada widget. */
export function reduceWidgets(ops: Op[]): Record<string, WidgetState> {
  const out: Record<string, WidgetState> = {};
  const sorted = [...ops].sort((a, b) => a.clk.c - b.clk.c || (a.clk.by < b.clk.by ? -1 : a.clk.by > b.clk.by ? 1 : 0));
  for (const op of sorted) {
    let w = out[op.wid];
    if (!w) {
      w = op.tipo === 'lista'
        ? { wid: op.wid, tipo: 'lista', titulo: { v: 'Lista', clk: zero }, itens: {} }
        : { wid: op.wid, tipo: 'temporizador', titulo: { v: 'Temporizador', clk: zero }, horas: { v: 16, clk: zero }, inicio: { v: null, clk: zero } };
      out[op.wid] = w;
    }
    if (w.tipo !== op.tipo) continue; // o mesmo id não muda de tipo
    if (op.tipo === 'lista' && w.tipo === 'lista') {
      if (op.op === 'criar') { if (newer(op.clk, w.titulo.clk)) w.titulo = { v: op.titulo, clk: op.clk }; continue; }
      const it = w.itens[op.item] ?? (w.itens[op.item] = { id: op.item, texto: { v: '', clk: zero }, feito: { v: false, clk: zero }, apagado: { v: false, clk: zero } });
      if (op.texto !== undefined && newer(op.clk, it.texto.clk)) it.texto = { v: op.texto, clk: op.clk };
      if (op.feito !== undefined && newer(op.clk, it.feito.clk)) it.feito = { v: op.feito, clk: op.clk };
      if (op.apagado !== undefined && newer(op.clk, it.apagado.clk)) it.apagado = { v: op.apagado, clk: op.clk };
    } else if (op.tipo === 'temporizador' && w.tipo === 'temporizador') {
      if (op.op === 'criar') {
        if (newer(op.clk, w.titulo.clk)) w.titulo = { v: op.titulo, clk: op.clk };
        if (newer(op.clk, w.horas.clk)) w.horas = { v: clampHours(op.horas), clk: op.clk };
      } else if (op.op === 'meta') { if (newer(op.clk, w.horas.clk)) w.horas = { v: clampHours(op.horas), clk: op.clk }; }
      else if (newer(op.clk, w.inicio.clk)) w.inicio = { v: op.op === 'iniciar' ? op.em : null, clk: op.clk };
    }
  }
  return out;
}

/** Próximo valor do relógio: maior do que tudo o que já se viu. */
export function nextClock(ops: Op[], me: string): Clock {
  return { c: ops.reduce((m, o) => Math.max(m, o.clk.c), -1) + 1, by: me };
}

export type ListView = { wid: string; titulo: string; itens: { id: string; texto: string; feito: boolean }[]; feitos: number };
export function listView(w: ListState): ListView {
  const itens = Object.values(w.itens).filter((i) => !i.apagado.v && i.texto.v.trim()).map((i) => ({ id: i.id, texto: i.texto.v, feito: i.feito.v, c: i.texto.clk.c }))
    .sort((a, b) => Number(a.feito) - Number(b.feito) || a.c - b.c).map(({ id, texto, feito }) => ({ id, texto, feito }));
  return { wid: w.wid, titulo: w.titulo.v, itens, feitos: itens.filter((i) => i.feito).length };
}

export type TimerView = { wid: string; titulo: string; horas: number; inicio: number | null; decorrido: number; restante: number; progresso: number; concluido: boolean };
export function timerView(w: TimerState, now = Date.now()): TimerView {
  const inicio = w.inicio.v;
  const total = w.horas.v * 3600_000;
  const dec = inicio ? Math.max(0, now - inicio) : 0;
  return { wid: w.wid, titulo: w.titulo.v, horas: w.horas.v, inicio, decorrido: dec, restante: Math.max(0, total - dec), progresso: inicio ? Math.min(1, dec / total) : 0, concluido: !!inicio && dec >= total };
}

export const newWidgetId = (rand: () => number = Math.random) => `w${Date.now().toString(36)}${Math.floor(rand() * 1e8).toString(36)}`;
