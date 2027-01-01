import type { Espec } from './espec';
import { validarEspec, type Validacao } from './validar';
import type { Catalogo } from './catalogo';

/*
 * Partilhar um widget como código curto. O código leva só a especificação (disposição, peças, ligações e acções),
 * nunca valores nem o pedido escrito pela pessoa. Quem o recebe valida-o contra o próprio telefone: o que não existe
 * lá fica de fora, como em qualquer outra especificação.
 *
 * Formato: FDAIE1.<base64url do JSON com chaves abreviadas>.<verificação de 4 caracteres>
 */

const PREFIXO = 'FDAIE1';
export const MAX_CODIGO = 2400;

/** Chaves abreviadas (as chaves dentro de args nunca mudam, são parâmetros das ferramentas). */
const CURTAS: Record<string, string> = {
  titulo: 'T', tamanho: 'Z', raiz: 'R', filhos: 'F', colunas: 'C', fonte: 'S', nome: 'N', args: 'A', campo: 'P',
  rotulo: 'L', unidade: 'U', casas: 'D', meta: 'M', metaCampo: 'Q', dias: 'Y', max: 'X', texto: 'E', tam: 'G',
  accao: 'O', ferramenta: 'B', ligar: 'I', desligar: 'J', minutos: 'K', agg: 'H',
};
const LONGAS: Record<string, string> = Object.fromEntries(Object.entries(CURTAS).map(([a, b]) => [b, a]));

function trocarChaves(v: unknown, mapa: Record<string, string>, dentroDeArgs = false): unknown {
  if (Array.isArray(v)) return v.map((x) => trocarChaves(x, mapa));
  if (!v || typeof v !== 'object') return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const nk = dentroDeArgs ? k : mapa[k] ?? k;
    const ehArgs = (mapa === CURTAS ? k : nk) === 'args';
    out[nk] = ehArgs ? trocarChaves(x, mapa, true) : dentroDeArgs ? x : trocarChaves(x, mapa);
  }
  return out;
}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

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
    const x = b[i++];
    let c: number;
    if (x < 0x80) c = x;
    else if (x >> 5 === 6) c = ((x & 31) << 6) | (b[i++] & 63);
    else if (x >> 4 === 14) c = ((x & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else c = ((x & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    s += String.fromCodePoint(c);
  }
  return s;
}

export function base64url(s: string): string {
  const b = utf8(s);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += ABC[(n >> 18) & 63] + ABC[(n >> 12) & 63];
    if (i + 1 < b.length) out += ABC[(n >> 6) & 63];
    if (i + 2 < b.length) out += ABC[n & 63];
  }
  return out;
}

export function deBase64url(s: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const b: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const q = [s[i], s[i + 1], s[i + 2], s[i + 3]].map((c) => (c === undefined ? -1 : ABC.indexOf(c)));
    const n = (q[0] << 18) | (q[1] << 12) | (Math.max(0, q[2]) << 6) | Math.max(0, q[3]);
    b.push((n >> 16) & 255);
    if (q[2] >= 0) b.push((n >> 8) & 255);
    if (q[3] >= 0) b.push(n & 255);
  }
  try { return deUtf8(b); } catch { return null; }
}

/** Verificação FNV-1a de 32 bits, em 4 caracteres: apanha erros ao copiar ou escrever o código. */
export function verificacao(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36).padStart(7, '0').slice(-4);
}

/** Código curto de uma especificação (sem dados nem pedido). */
export function codigoDe(e: Espec): string {
  const corpo = base64url(JSON.stringify(trocarChaves({ titulo: e.titulo, tamanho: e.tamanho, raiz: e.raiz }, CURTAS)));
  return `${PREFIXO}.${corpo}.${verificacao(corpo)}`;
}

export type LeituraCodigo = Validacao | { ok: false; erros: string[] };

/** Lê um código colado (aceita espaços e quebras de linha à volta) e valida-o neste telefone. */
export function lerCodigo(codigo: string, cat: Catalogo): LeituraCodigo {
  const c = String(codigo ?? '').replace(/\s+/g, '');
  if (c.length > MAX_CODIGO) return { ok: false, erros: ['O código é demasiado longo.'] };
  const m = /^FDAIE1\.([A-Za-z0-9_-]+)\.([0-9a-z]{4})$/.exec(c);
  if (!m) return { ok: false, erros: ['Isto não é um código de widget do FDAIE.'] };
  if (verificacao(m[1]) !== m[2]) return { ok: false, erros: ['O código está incompleto ou foi alterado. Copie-o de novo.'] };
  const json = deBase64url(m[1]);
  if (!json) return { ok: false, erros: ['O código está incompleto. Copie-o de novo.'] };
  let bruto: unknown;
  try { bruto = JSON.parse(json); } catch { return { ok: false, erros: ['O código está incompleto. Copie-o de novo.'] }; }
  const r = validarEspec({ v: 1, ...(trocarChaves(bruto, LONGAS) as object) }, cat);
  // Argumentos escolhidos por quem enviou: fica marcado como importado (apagar e enviar pedem confirmação).
  return r.ok ? { ...r, espec: { ...r.espec, origem: 'partilha' } } : r;
}
