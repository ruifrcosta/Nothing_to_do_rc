// Carteira: códigos de barras dos cartões de cliente (EAN-13 e Code 128) e regras dos cartões. Lógica pura, testada.
// As tabelas são as das normas públicas (GS1 para EAN-13, ISO/IEC 15417 para Code 128). Ideias de produto do Catima
// (cartões com código, mais usados primeiro, número sempre legível); nenhum código do Catima foi usado.
import { fold } from '@nothing/core/texto';

export type Formato = 'qr' | 'code128' | 'ean13' | 'texto';
export const FORMATO_NOME: Record<Formato, string> = { qr: 'Código QR', code128: 'Código de barras', ean13: 'EAN-13', texto: 'Só o número' };

// ---------- EAN-13 ----------

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = L.map((p) => p.replace(/./g, (c) => (c === '0' ? '1' : '0')));
const PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** Dígito de controlo de um EAN-13 a partir dos 12 primeiros dígitos. */
export function digitoEan(doze: string): number {
  let soma = 0;
  for (let i = 0; i < 12; i++) soma += Number(doze[i]) * (i % 2 ? 3 : 1);
  return (10 - (soma % 10)) % 10;
}

/** É um EAN-13 válido (13 dígitos com o controlo certo)? */
export const eanValido = (s: string) => /^\d{13}$/.test(s) && digitoEan(s.slice(0, 12)) === Number(s[12]);

/** Módulos do EAN-13 ('1' barra, '0' espaço), 95 de largura. Aceita 12 dígitos (junta o controlo) ou 13 válidos. */
export function barrasEan13(numero: string): string | null {
  const s = numero.replace(/\s/g, '');
  const n = /^\d{12}$/.test(s) ? s + digitoEan(s) : s;
  if (!eanValido(n)) return null;
  const par = PARIDADE[Number(n[0])];
  let out = '101';
  for (let i = 1; i <= 6; i++) out += (par[i - 1] === 'L' ? L : G)[Number(n[i])];
  out += '01010';
  for (let i = 7; i <= 12; i++) out += R[Number(n[i])];
  return out + '101';
}

// ---------- Code 128 (conjunto B, texto ASCII imprimível) ----------

/** Larguras barra, espaço, barra, espaço, barra, espaço de cada valor 0 a 106 (106 é a paragem, com mais uma barra). */
export const CODE128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104;
const STOP = 106;

/** Valores do Code 128B com o controlo, ou null se houver caracteres fora do ASCII imprimível. */
export function valoresCode128(texto: string): number[] | null {
  if (!texto || texto.length > 48) return null;
  const vals: number[] = [];
  for (const ch of texto) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) return null;
    vals.push(c - 32);
  }
  const controlo = vals.reduce((s, v, i) => s + v * (i + 1), START_B) % 103;
  return [START_B, ...vals, controlo, STOP];
}

/** Módulos do Code 128 ('1' barra, '0' espaço). */
export function barrasCode128(texto: string): string | null {
  const vals = valoresCode128(texto);
  if (!vals) return null;
  let out = '';
  for (const v of vals) {
    const larg = CODE128[v];
    for (let i = 0; i < larg.length; i++) out += (i % 2 ? '0' : '1').repeat(Number(larg[i]));
  }
  return out;
}

/** Barras para desenhar, conforme o formato (null para QR, só número ou números que o formato não aceita). */
export function barras(numero: string, formato: Formato): string | null {
  if (formato === 'ean13') return barrasEan13(numero);
  if (formato === 'code128') return barrasCode128(numero.trim());
  return null;
}

/** Junta os módulos seguidos da mesma cor: [início, largura] de cada barra, para desenhar com poucas vistas. */
export function blocos(mod: string): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < mod.length; i++) {
    if (mod[i] !== '1') continue;
    let w = 1;
    while (i + w < mod.length && mod[i + w] === '1') w++;
    out.push([i, w]);
    i += w - 1;
  }
  return out;
}

/** Formato sugerido para um número novo: EAN-13 se for válido, código de barras se for ASCII curto, QR para o resto. */
export function sugerirFormato(numero: string): Formato {
  const s = numero.replace(/\s/g, '');
  if (eanValido(s)) return 'ean13';
  if (s && s.length <= 32 && /^[\x20-\x7e]+$/.test(numero.trim())) return 'code128';
  return 'qr';
}

/** Problema com o número para o formato escolhido, ou null se estiver bom. */
export function problemaNumero(numero: string, formato: Formato): string | null {
  const s = numero.trim();
  if (!s) return 'Escreva o número do cartão.';
  if (formato === 'ean13') {
    const d = s.replace(/\s/g, '');
    if (!/^\d{12,13}$/.test(d)) return 'O EAN-13 tem 13 algarismos.';
    if (d.length === 13 && !eanValido(d)) return 'O último algarismo não confere. Confirme o número no cartão.';
  }
  if (formato === 'code128' && !valoresCode128(s)) return 'O código de barras só aceita letras sem acentos, algarismos e sinais simples, até 48.';
  if (formato === 'qr' && s.length > 300) return 'O texto é demasiado longo para o código QR.';
  return null;
}

// ---------- Cartões ----------

export type Cartao = { id: string; nome: string; numero: string; formato: Formato; nota: string; criado: number; usado: number; usos: number };

/** Limpa o que veio do armazenamento. */
export function cartoesValidos(v: unknown): Cartao[] {
  if (!Array.isArray(v)) return [];
  const fmt = (f: unknown): Formato => (f === 'qr' || f === 'code128' || f === 'ean13' || f === 'texto' ? f : 'qr');
  return v.filter((x) => x && typeof x.id === 'string' && typeof x.nome === 'string' && typeof x.numero === 'string')
    .map((x) => ({ id: x.id, nome: x.nome, numero: x.numero, formato: fmt(x.formato), nota: typeof x.nota === 'string' ? x.nota : '', criado: Number(x.criado) || 0, usado: Number(x.usado) || 0, usos: Number(x.usos) || 0 }));
}

/** Os mais usados primeiro (e, entre iguais, o usado há menos tempo); depois os outros por nome. */
export function ordenarCartoes(lista: Cartao[]): Cartao[] {
  return [...lista].sort((a, b) => b.usos - a.usos || b.usado - a.usado || fold(a.nome).localeCompare(fold(b.nome), 'pt'));
}

/** Pesquisa sem acentos no nome, no número e na nota. */
export function procurarCartoes(lista: Cartao[], q: string): Cartao[] {
  const palavras = fold(q).split(/\s+/).filter(Boolean);
  if (!palavras.length) return lista;
  return lista.filter((c) => { const t = fold(`${c.nome} ${c.numero} ${c.nota}`); return palavras.every((p) => t.includes(p)); });
}

/** Marca o cartão como mostrado agora (conta para os mais usados). */
export const marcarUso = (c: Cartao, agora: number): Cartao => ({ ...c, usado: agora, usos: c.usos + 1 });

/** Número para ler em voz alta ou à pessoa da caixa: grupos de quatro. */
export const numeroLegivel = (s: string) => (/^\d{8,}$/.test(s.replace(/\s/g, '')) ? s.replace(/\s/g, '').replace(/(\d{4})(?=\d)/g, '$1 ') : s);
