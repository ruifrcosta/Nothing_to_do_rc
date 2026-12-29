// Conversas: autocolantes feitos no telefone (lógica pura, testável).
//
// Três tipos, todos criados no telefone e guardados localmente:
// * pontos: texto desenhado numa matriz de pontos 5x7 (a letra do NOTHING), parado ou animado
//   (acender, piscar, onda, rolar). Exclusivo do NOTHING: cada fotograma é uma grelha de bits.
// * texto: frase curta com uma das letras do NOTHING e uma cor do tema.
// * imagem: fotografia recortada numa forma (círculo, quadrado arredondado, quadrado). Não há remoção de
//   fundo: o telefone não tem um método local para isso, e enviar a imagem para um servidor não é aceitável.
// Os pacotes partilham-se dentro das conversas, cifrados como qualquer mensagem (conteúdo "pacote").
import nacl from 'tweetnacl';
import { fromBase64, toBase64, utf8Encode } from './crypto';

// ---------------------------------------------------------------------------
// Letra de pontos 5x7 (cada linha é um número de 5 bits; o bit 4 é a coluna da esquerda)
// ---------------------------------------------------------------------------

const H = (s: string) => s.split(',').map((x) => parseInt(x, 16));
export const DOT_FONT: Record<string, number[]> = {
  A: H('0E,11,11,1F,11,11,11'), B: H('1E,11,11,1E,11,11,1E'), C: H('0E,11,10,10,10,11,0E'), D: H('1C,12,11,11,11,12,1C'),
  E: H('1F,10,10,1E,10,10,1F'), F: H('1F,10,10,1E,10,10,10'), G: H('0E,11,10,17,11,11,0F'), H: H('11,11,11,1F,11,11,11'),
  I: H('0E,04,04,04,04,04,0E'), J: H('07,02,02,02,02,12,0C'), K: H('11,12,14,18,14,12,11'), L: H('10,10,10,10,10,10,1F'),
  M: H('11,1B,15,15,11,11,11'), N: H('11,11,19,15,13,11,11'), O: H('0E,11,11,11,11,11,0E'), P: H('1E,11,11,1E,10,10,10'),
  Q: H('0E,11,11,11,15,12,0D'), R: H('1E,11,11,1E,14,12,11'), S: H('0F,10,10,0E,01,01,1E'), T: H('1F,04,04,04,04,04,04'),
  U: H('11,11,11,11,11,11,0E'), V: H('11,11,11,11,11,0A,04'), W: H('11,11,11,15,15,15,0A'), X: H('11,11,0A,04,0A,11,11'),
  Y: H('11,11,11,0A,04,04,04'), Z: H('1F,01,02,04,08,10,1F'),
  '0': H('0E,11,13,15,19,11,0E'), '1': H('04,0C,04,04,04,04,0E'), '2': H('0E,11,01,02,04,08,1F'), '3': H('1F,02,04,02,01,11,0E'),
  '4': H('02,06,0A,12,1F,02,02'), '5': H('1F,10,1E,01,01,11,0E'), '6': H('06,08,10,1E,11,11,0E'), '7': H('1F,01,02,04,08,08,08'),
  '8': H('0E,11,11,0E,11,11,0E'), '9': H('0E,11,11,0F,01,02,0C'),
  ' ': H('00,00,00,00,00,00,00'), '!': H('04,04,04,04,04,00,04'), '?': H('0E,11,01,02,04,00,04'), '.': H('00,00,00,00,00,0C,0C'),
  ',': H('00,00,00,00,0C,04,08'), ':': H('00,0C,0C,00,0C,0C,00'), '-': H('00,00,00,1F,00,00,00'), '+': H('00,04,04,1F,04,04,00'),
  "'": H('0C,04,08,00,00,00,00'), '"': H('0A,0A,00,00,00,00,00'), '(': H('02,04,08,08,08,04,02'), ')': H('08,04,02,02,02,04,08'),
  '/': H('00,01,02,04,08,10,00'), '=': H('00,00,1F,00,1F,00,00'), '*': H('00,04,15,0E,15,04,00'), '#': H('0A,0A,1F,0A,1F,0A,0A'),
  '@': H('0E,11,01,0D,15,15,0E'), '&': H('0C,12,14,08,15,12,0D'), '♥': H('00,0A,1F,1F,0E,04,00'),
};
export const GLYPH_W = 5;
export const GLYPH_H = 7;

/** Passa o texto para os caracteres que a letra de pontos tem (maiúsculas, sem acentos). */
export function foldForDots(text: string): string {
  return text.replace(/❤️?|<3/g, '♥').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .split('').filter((ch) => DOT_FONT[ch] !== undefined || ch === '\n').join('');
}

export type Grid = { w: number; h: number; bits: Uint8Array };

const emptyGrid = (w: number, h: number): Grid => ({ w, h, bits: new Uint8Array(w * h) });
const set = (g: Grid, x: number, y: number) => { if (x >= 0 && y >= 0 && x < g.w && y < g.h) g.bits[y * g.w + x] = 1; };
export const at = (g: Grid, x: number, y: number) => (x >= 0 && y >= 0 && x < g.w && y < g.h ? g.bits[y * g.w + x] : 0);

/** Parte o texto em linhas de até maxChars caracteres, sem cortar palavras quando possível. */
export function wrapDots(text: string, maxChars = 6): string[] {
  const lines: string[] = [];
  for (const para of foldForDots(text).split('\n')) {
    let cur = '';
    for (const word of para.split(' ').filter(Boolean)) {
      if (word.length > maxChars) {
        if (cur) { lines.push(cur); cur = ''; }
        for (let i = 0; i < word.length; i += maxChars) lines.push(word.slice(i, i + maxChars));
        continue;
      }
      const next = cur ? `${cur} ${word}` : word;
      if (next.length > maxChars) { lines.push(cur); cur = word; } else cur = next;
    }
    if (cur) lines.push(cur);
  }
  return lines.slice(0, 5);
}

/** Desenha linhas de texto numa grelha (1 coluna entre letras, 2 linhas entre linhas). */
export function renderDots(lines: string[]): Grid {
  const w = Math.max(1, ...lines.map((l) => l.length * (GLYPH_W + 1) - 1));
  const h = Math.max(1, lines.length * (GLYPH_H + 2) - 2);
  const g = emptyGrid(w, h);
  lines.forEach((line, li) => {
    const offX = Math.floor((w - (line.length * (GLYPH_W + 1) - 1)) / 2);
    [...line].forEach((ch, ci) => {
      const rows = DOT_FONT[ch] ?? DOT_FONT[' '];
      for (let y = 0; y < GLYPH_H; y++) for (let x = 0; x < GLYPH_W; x++) if (rows[y] & (1 << (GLYPH_W - 1 - x))) set(g, offX + ci * (GLYPH_W + 1) + x, li * (GLYPH_H + 2) + y);
    });
  });
  return g;
}

export type DotAnimation = 'fixo' | 'acender' | 'piscar' | 'onda' | 'rolar';
export const DOT_ANIMATIONS: { id: DotAnimation; nome: string }[] = [
  { id: 'fixo', nome: 'Parado' }, { id: 'acender', nome: 'Acender' }, { id: 'piscar', nome: 'Piscar' }, { id: 'onda', nome: 'Onda' }, { id: 'rolar', nome: 'Rolar' },
];
export const MAX_FRAMES = 48;
export const MAX_GRID = 96;

/** Fotogramas de um autocolante de pontos. Todos têm o mesmo tamanho. */
export function animateDots(text: string, anim: DotAnimation): { w: number; h: number; frames: Grid[]; fps: number } {
  if (anim === 'rolar') {
    const line = foldForDots(text).replace(/\n/g, ' ').slice(0, 40) || ' ';
    const full = renderDots([line]);
    const win = Math.min(29, full.w);
    const frames: Grid[] = [];
    const total = full.w + win;
    const stepN = Math.max(1, Math.ceil(total / MAX_FRAMES));
    for (let s = 0; s < total; s += stepN) {
      const g = emptyGrid(win, full.h);
      for (let y = 0; y < full.h; y++) for (let x = 0; x < win; x++) if (at(full, x + s - win, y)) set(g, x, y);
      frames.push(g);
    }
    return { w: win, h: full.h, frames: frames.slice(0, MAX_FRAMES), fps: 12 };
  }
  const base = renderDots(wrapDots(text));
  if (anim === 'fixo') return { w: base.w, h: base.h, frames: [base], fps: 1 };
  if (anim === 'piscar') return { w: base.w, h: base.h, frames: [base, emptyGrid(base.w, base.h)], fps: 2 };
  if (anim === 'acender') {
    const frames: Grid[] = [];
    const n = Math.min(MAX_FRAMES - 4, base.w);
    for (let f = 1; f <= n; f++) {
      const g = emptyGrid(base.w, base.h);
      const upto = Math.ceil((f / n) * base.w);
      for (let y = 0; y < base.h; y++) for (let x = 0; x < upto; x++) if (at(base, x, y)) set(g, x, y);
      frames.push(g);
    }
    for (let i = 0; i < 4; i++) frames.push(base);
    return { w: base.w, h: base.h, frames, fps: 16 };
  }
  // onda: cada coluna sobe e desce um ponto, desfasada.
  const frames: Grid[] = [];
  const h = base.h + 2;
  for (let f = 0; f < 12; f++) {
    const g = emptyGrid(base.w, h);
    for (let x = 0; x < base.w; x++) {
      const dy = Math.round(Math.sin((x / 4 + f / 2) * Math.PI / 3)) + 1;
      for (let y = 0; y < base.h; y++) if (at(base, x, y)) set(g, x, y + dy);
    }
    frames.push(g);
  }
  return { w: base.w, h, frames, fps: 10 };
}

/** Grelha em bits (8 pontos por byte) para Base64. */
export function packGrid(g: Grid): string {
  const out = new Uint8Array(Math.ceil((g.w * g.h) / 8));
  for (let i = 0; i < g.w * g.h; i++) if (g.bits[i]) out[i >> 3] |= 1 << (7 - (i & 7));
  return toBase64(out);
}

export function unpackGrid(s: string, w: number, h: number): Grid | null {
  const b = fromBase64(s);
  if (!b || b.length !== Math.ceil((w * h) / 8)) return null;
  const g = emptyGrid(w, h);
  for (let i = 0; i < w * h; i++) g.bits[i] = (b[i >> 3] >> (7 - (i & 7))) & 1;
  return g;
}

// ---------------------------------------------------------------------------
// Autocolantes e pacotes
// ---------------------------------------------------------------------------

export type Shape = 'circulo' | 'arredondado' | 'quadrado';
export const SHAPES: { id: Shape; nome: string }[] = [{ id: 'circulo', nome: 'Círculo' }, { id: 'arredondado', nome: 'Arredondado' }, { id: 'quadrado', nome: 'Quadrado' }];

export type Sticker =
  | { v: 1; tipo: 'pontos'; w: number; h: number; fps: number; f: string[]; texto: string; cor: number }
  | { v: 1; tipo: 'texto'; t: string; letra: string; cor: number; fundo: boolean }
  | { v: 1; tipo: 'imagem'; forma: Shape; mime: string; dados: string; w: number; h: number };

export const STICKER_IMAGE_MAX = 48_000; // Base64
export const PACK_MAX = 30;

export function makeDotSticker(text: string, anim: DotAnimation, cor = 0): Sticker {
  const a = animateDots(text, anim);
  return { v: 1, tipo: 'pontos', w: a.w, h: a.h, fps: a.fps, f: a.frames.map(packGrid), texto: text.slice(0, 40), cor };
}

export function validSticker(v: unknown): Sticker | null {
  const o = v as any;
  if (!o || o.v !== 1) return null;
  if (o.tipo === 'pontos') {
    if (!Number.isInteger(o.w) || !Number.isInteger(o.h) || o.w < 1 || o.h < 1 || o.w > MAX_GRID || o.h > MAX_GRID) return null;
    if (!Array.isArray(o.f) || !o.f.length || o.f.length > MAX_FRAMES || !o.f.every((x: unknown) => typeof x === 'string' && unpackGrid(x, o.w, o.h))) return null;
    return { v: 1, tipo: 'pontos', w: o.w, h: o.h, fps: Math.max(1, Math.min(24, Number(o.fps) || 1)), f: o.f, texto: typeof o.texto === 'string' ? o.texto.slice(0, 40) : '', cor: Number.isInteger(o.cor) ? o.cor : 0 };
  }
  if (o.tipo === 'texto') {
    if (typeof o.t !== 'string' || !o.t.trim() || o.t.length > 60 || typeof o.letra !== 'string') return null;
    return { v: 1, tipo: 'texto', t: o.t, letra: o.letra.slice(0, 40), cor: Number.isInteger(o.cor) ? o.cor : 0, fundo: o.fundo === true };
  }
  if (o.tipo === 'imagem') {
    if (!SHAPES.some((s) => s.id === o.forma) || typeof o.dados !== 'string' || o.dados.length > STICKER_IMAGE_MAX || !fromBase64(o.dados)) return null;
    if (o.mime !== 'image/jpeg' && o.mime !== 'image/png' && o.mime !== 'image/webp') return null;
    return { v: 1, tipo: 'imagem', forma: o.forma, mime: o.mime, dados: o.dados, w: Number(o.w) || 512, h: Number(o.h) || 512 };
  }
  return null;
}

export type StickerPack = { v: 1; id: string; nome: string; autor: string; criado: number; itens: Sticker[] };

/** Identificador do pacote: resumo do conteúdo (o mesmo pacote tem sempre o mesmo id). */
export function packId(nome: string, itens: Sticker[]): string {
  return toBase64(nacl.hash(utf8Encode(JSON.stringify({ nome, itens }))).slice(0, 12)).replace(/\+/g, '-').replace(/\//g, '_');
}

export function makePack(nome: string, autor: string, itens: Sticker[], now = Date.now()): StickerPack {
  const n = nome.trim().slice(0, 60) || 'Os meus autocolantes';
  const list = itens.slice(0, PACK_MAX);
  return { v: 1, id: packId(n, list), nome: n, autor: autor.slice(0, 40), criado: now, itens: list };
}

export function encodePack(p: StickerPack): string { return JSON.stringify(p); }

/** Lê um pacote recebido; recusa se o id não corresponder ao conteúdo. */
export function decodePack(s: string): StickerPack | null {
  let o: any;
  try { o = JSON.parse(s); } catch { return null; }
  if (!o || o.v !== 1 || typeof o.nome !== 'string' || !Array.isArray(o.itens) || o.itens.length > PACK_MAX) return null;
  const itens = o.itens.map(validSticker);
  if (itens.some((x: Sticker | null) => !x)) return null;
  if (packId(o.nome, itens) !== o.id) return null;
  return { v: 1, id: o.id, nome: o.nome, autor: typeof o.autor === 'string' ? o.autor.slice(0, 40) : '', criado: Number(o.criado) || 0, itens };
}
