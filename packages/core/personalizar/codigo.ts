import { importarCodigo, type EspecPersonalizado } from '../temas/personalizado';
import { normalizarRascunho, type Rascunho } from './rascunho';

/*
 * Código de partilha de um estilo completo do Personalizar: FD1-<dados>-<soma>. Leva o tema (e a especificação
 * de um tema próprio, que quem recebe não tem), a cor, o modo, os ajustes, a letra, a disposição, os widgets
 * (só tipo e tamanho), os ícones, o fundo sem a imagem, o bloqueio e o teclado. Nunca leva fotografias, notas nem
 * outros dados das opções dos widgets. Também lê os códigos de tema NT1 do editor antigo.
 */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function utf8(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else { out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
  }
  return out;
}

function deUtf8(b: number[]): string {
  let s = '';
  for (let i = 0; i < b.length;) {
    const x = b[i];
    let c: number, n: number;
    if (x < 0x80) { c = x; n = 1; } else if (x >> 5 === 6) { c = x & 31; n = 2; } else if (x >> 4 === 14) { c = x & 15; n = 3; } else { c = x & 7; n = 4; }
    for (let k = 1; k < n; k++) c = (c << 6) | (b[i + k] & 63);
    s += String.fromCodePoint(c);
    i += n;
  }
  return s;
}

export function base64url(s: string): string {
  const b = utf8(s);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '') + (i + 2 < b.length ? B64[n & 63] : '');
  }
  return out;
}

export function deBase64url(s: string): string | null {
  const b: number[] = [];
  let acc = 0, bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) return null;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; b.push((acc >> bits) & 255); }
  }
  try { return deUtf8(b); } catch { return null; }
}

function soma(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return (h % 1296).toString(36).padStart(2, '0').toUpperCase();
}

/** Opções de widget que podem viajar no código: só listas de tipos (pilhas). */
const optsSeguras = (o: Record<string, unknown> | undefined) => (Array.isArray(o?.stack) && o!.stack.every((x) => typeof x === 'string') ? { stack: o!.stack } : undefined);

export function exportarEstilo(r: Rascunho, especTema?: EspecPersonalizado | null): string {
  const dados = {
    v: 1,
    tema: r.tema, destaque: r.destaque, modo: r.modo, ajustes: r.ajustes, letra: r.letra, inicio: r.inicio,
    paginas: r.paginas.map((p) => p.map((w, i) => {
      const o = optsSeguras(w.opts);
      return { id: `w${i}`, type: w.type, size: w.size, ...(w.w ? { w: w.w } : {}), ...(w.h ? { h: w.h } : {}), ...(o ? { opts: o } : {}) };
    })),
    icones: r.icones,
    fundo: { ...r.fundo, imagem: { uri: null, escurecer: r.fundo.imagem.escurecer, desfocar: r.fundo.imagem.desfocar }, tipo: r.fundo.tipo === 'imagem' ? 'tema' : r.fundo.tipo },
    bloqueio: r.bloqueio, teclado: r.teclado,
    ...(especTema ? { especTema } : {}),
  };
  const corpo = base64url(JSON.stringify(dados));
  return `FD1-${corpo}-${soma(corpo)}`;
}

export type ResultadoCodigo =
  | { ok: true; tipo: 'estilo' | 'tema'; rascunho: Rascunho; especTema: EspecPersonalizado | null }
  | { ok: false; motivo: string };

/**
 * Lê um código FD1 (estilo completo) ou NT1 (só o tema) por cima do rascunho actual. Com `especTema`, quem chama
 * guarda primeiro o tema próprio e muda `rascunho.tema` para o id que ficou.
 */
export function importarEstilo(texto: string, actual: Rascunho): ResultadoCodigo {
  const c = (texto ?? '').trim().replace(/\s+/g, '');
  if (/^NT1-/i.test(c)) {
    const r = importarCodigo(c);
    if (!r.ok) return r;
    const e = r.espec;
    if (e.base === 'g') return { ok: true, tipo: 'tema', rascunho: { ...actual, destaque: null, ajustes: {} }, especTema: e };
    return { ok: true, tipo: 'tema', rascunho: normalizarRascunho({ ...actual, tema: e.base, destaque: e.destaque ?? null, ajustes: e.estilo ?? {}, modo: e.modo === 'claro' ? 'light' : e.modo === 'escuro' ? 'dark' : 'system' }, actual), especTema: null };
  }
  const m = /^FD1-([A-Za-z0-9_-]+)-([0-9A-Za-z]{2})$/.exec(c);
  if (!m) return { ok: false, motivo: 'Este texto não é um código de estilo do FDAIE.' };
  if (soma(m[1]) !== m[2].toUpperCase()) return { ok: false, motivo: 'O código está incompleto ou tem um erro.' };
  const json = deBase64url(m[1]);
  let dados: any;
  try { dados = json ? JSON.parse(json) : null; } catch { dados = null; }
  if (!dados || dados.v !== 1) return { ok: false, motivo: 'O código tem um formato desconhecido.' };
  // A imagem de fundo de quem envia nunca vem no código: fica a de quem recebe.
  const rascunho = normalizarRascunho({ ...dados, fundo: { ...dados.fundo, imagem: actual.fundo.imagem } }, actual);
  const especTema = dados.especTema && typeof dados.especTema === 'object' && typeof dados.especTema.base === 'string' ? (dados.especTema as EspecPersonalizado) : null;
  return { ok: true, tipo: 'estilo', rascunho, especTema };
}
