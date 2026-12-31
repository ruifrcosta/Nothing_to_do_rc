// Família: código QR do convite, gerado no telefone (lógica pura, testada em __tests__/familia-qr.test.ts).
// Modo de bytes, correcção de erros M, versões 1 a 40, máscara escolhida pela penalização da norma ISO/IEC 18004.
// Escrito de raiz segundo a norma (o projecto não tinha gerador de QR); o teste confere com outro codificador.
import { utf8Encode } from './cripto';

const ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCOS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

function modulosDados(v: number): number {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return r;
}
const palavrasDados = (v: number) => Math.floor(modulosDados(v) / 8) - ECC_M[v] * BLOCOS_M[v];

function alinhamento(v: number): number[] {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const passo = Math.floor((v * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
  const out = [6];
  for (let p = v * 4 + 17 - 7; out.length < n; p -= passo) out.splice(1, 0, p);
  return out;
}

function mul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z & 255;
}
function divisor(grau: number): number[] {
  const r = new Array(grau).fill(0);
  r[grau - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < r.length; j++) { r[j] = mul(r[j], raiz); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    raiz = mul(raiz, 2);
  }
  return r;
}
function resto(dados: number[], div: number[]): number[] {
  const r = div.map(() => 0);
  for (const b of dados) {
    const f = b ^ (r.shift() as number);
    r.push(0);
    div.forEach((c, i) => { r[i] ^= mul(c, f); });
  }
  return r;
}

const mascara = (m: number, x: number, y: number): boolean => {
  switch (m) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
};

/** Matriz do código (true = escuro), lida por linhas. mascaraFixa só para testes. */
export function qrMatriz(texto: string, mascaraFixa?: number): boolean[][] {
  const dados = utf8Encode(texto);
  let v = 1;
  for (; v <= 40; v++) if (4 + (v < 10 ? 8 : 16) + dados.length * 8 <= palavrasDados(v) * 8) break;
  if (v > 40) throw new Error('texto longo demais para um código QR');
  const bits: number[] = [];
  const escrever = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  escrever(4, 4);
  escrever(dados.length, v < 10 ? 8 : 16);
  dados.forEach((b) => escrever(b, 8));
  const cap = palavrasDados(v) * 8;
  escrever(0, Math.min(4, cap - bits.length));
  escrever(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) escrever(p, 8);
  const palavras: number[] = [];
  for (let i = 0; i < bits.length; i += 8) palavras.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // Blocos, correcção de erros e intercalação.
  const nb = BLOCOS_M[v], ecc = ECC_M[v];
  const brutas = Math.floor(modulosDados(v) / 8);
  const curtos = nb - (brutas % nb);
  const tamCurto = Math.floor(brutas / nb);
  const div = divisor(ecc);
  const blocos: number[][] = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = palavras.slice(k, k + tamCurto - ecc + (i < curtos ? 0 : 1));
    k += d.length;
    const e = resto(d, div);
    if (i < curtos) d.push(0);
    blocos.push(d.concat(e));
  }
  const final: number[] = [];
  for (let i = 0; i < blocos[0].length; i++) blocos.forEach((b, j) => { if (i !== tamCurto - ecc || j >= curtos) final.push(b[i]); });

  const n = v * 4 + 17;
  const m: boolean[][] = Array.from({ length: n }, () => new Array(n).fill(false));
  const f: boolean[][] = Array.from({ length: n }, () => new Array(n).fill(false));
  const fixo = (x: number, y: number, escuro: boolean) => { m[y][x] = escuro; f[y][x] = true; };
  for (let i = 0; i < n; i++) { fixo(6, i, i % 2 === 0); fixo(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)); const x = cx + dx, y = cy + dy;
      if (x >= 0 && x < n && y >= 0 && y < n) fixo(x, y, d !== 2 && d !== 4);
    }
  }
  const al = alinhamento(v);
  for (let i = 0; i < al.length; i++) for (let j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fixo(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const formato = (mk: number) => {
    const d = (0 << 3) | mk; // nível M = 00
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    const bit = (i: number) => ((b >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) fixo(8, i, bit(i));
    fixo(8, 7, bit(6)); fixo(8, 8, bit(7)); fixo(7, 8, bit(8));
    for (let i = 9; i < 15; i++) fixo(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) fixo(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) fixo(8, n - 15 + i, bit(i));
    fixo(8, n - 8, true);
  };
  formato(0);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const bit = ((b >>> i) & 1) !== 0; const a = n - 11 + (i % 3), c = Math.floor(i / 3); fixo(a, c, bit); fixo(c, a, bit); }
  }
  let i = 0;
  for (let dir = n - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = dir - j; const subir = ((dir + 1) & 2) === 0; const y = subir ? n - 1 - vert : vert;
      if (!f[y][x] && i < final.length * 8) { m[y][x] = ((final[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
    }
  }
  const aplicarMascara = (mk: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!f[y][x] && mascara(mk, x, y)) m[y][x] = !m[y][x]; };
  let melhor = mascaraFixa ?? 0;
  if (mascaraFixa === undefined) {
    let menor = Infinity;
    for (let mk = 0; mk < 8; mk++) {
      aplicarMascara(mk); formato(mk);
      const p = penalizacao(m);
      if (p < menor) { menor = p; melhor = mk; }
      aplicarMascara(mk);
    }
  }
  aplicarMascara(melhor);
  formato(melhor);
  return m;
}

/** Penalização da norma (regras 1 a 4), para escolher a máscara mais fácil de ler. */
function penalizacao(m: boolean[][]): number {
  const n = m.length;
  let p = 0;
  const linhas = (get: (a: number, b: number) => boolean) => {
    for (let a = 0; a < n; a++) {
      let run = 1;
      let s = '';
      for (let b = 0; b < n; b++) {
        s += get(a, b) ? '1' : '0';
        if (b > 0 && get(a, b) === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p += 1; } else run = 1;
      }
      const w = '0000' + s + '0000';
      for (let k = w.indexOf('1011101'); k >= 0; k = w.indexOf('1011101', k + 1)) {
        if (w.slice(k - 4, k) === '0000' || w.slice(k + 7, k + 11) === '0000') p += 40;
      }
    }
  };
  linhas((y, x) => m[y][x]);
  linhas((x, y) => m[y][x]);
  let escuros = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y][x]) escuros++;
    if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
  }
  const total = n * n;
  const k = Math.ceil(Math.abs(escuros * 20 - total * 10) / total) - 1;
  return p + Math.max(0, k) * 10;
}
