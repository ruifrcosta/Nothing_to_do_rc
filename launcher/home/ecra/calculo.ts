/*
 * Calculadora rápida do widget: soma, subtracção, multiplicação, divisão e percentagem, com prioridade das
 * operações e vírgula decimal. Sem eval. Lógica pura, testada.
 */

export type CalcKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | ',' | '+' | '−' | '×' | '÷' | '%' | '=' | 'C' | '⌫';
const OPS = ['+', '−', '×', '÷'];

/** Calcula uma expressão como "12,5 + 3 × 2". Devolve null se estiver incompleta ou dividir por zero. */
export function evaluate(expr: string): number | null {
  const toks = expr.replace(/\s+/g, '').match(/(\d+(?:,\d*)?%?|[+−×÷])/g);
  if (!toks || toks.join('') !== expr.replace(/\s+/g, '')) return null;
  const nums: number[] = [];
  const ops: string[] = [];
  let expectNum = true;
  let negFirst = false;
  for (const t of toks) {
    if (t === '−' && expectNum && !nums.length && !negFirst) { negFirst = true; continue; }
    if (OPS.includes(t)) { if (expectNum) return null; ops.push(t); expectNum = true; continue; }
    if (!expectNum) return null;
    const pct = t.endsWith('%');
    let v = Number(t.replace('%', '').replace(',', '.'));
    if (!Number.isFinite(v)) return null;
    if (pct) v = v / 100;
    if (negFirst && !nums.length) v = -v;
    nums.push(v);
    expectNum = false;
  }
  if (expectNum) return null;
  // Primeiro × e ÷, depois + e −.
  const n2: number[] = [nums[0]];
  const o2: string[] = [];
  for (let i = 0; i < ops.length; i++) {
    const b = nums[i + 1];
    if (ops[i] === '×') n2[n2.length - 1] *= b;
    else if (ops[i] === '÷') { if (b === 0) return null; n2[n2.length - 1] /= b; }
    else { o2.push(ops[i]); n2.push(b); }
  }
  let r = n2[0];
  o2.forEach((o, i) => { r = o === '+' ? r + n2[i + 1] : r - n2[i + 1]; });
  return Math.round(r * 1e10) / 1e10;
}

/** Número em português: vírgula decimal, espaço nos milhares, no máximo 10 algarismos significativos. */
export function fmtCalc(v: number): string {
  if (!Number.isFinite(v)) return 'Erro';
  if (Math.abs(v) >= 1e12) return v.toExponential(4).replace('.', ',');
  const [i, d] = String(Math.round(v * 1e8) / 1e8).split('.');
  const neg = i.startsWith('-');
  const int = (neg ? i.slice(1) : i).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '−' : ''}${int}${d ? `,${d}` : ''}`;
}

/** Junta uma tecla à expressão, com as regras de uma calculadora de bolso. */
export function press(expr: string, key: CalcKey): string {
  if (key === 'C') return '';
  if (key === '⌫') return expr.slice(0, -1);
  if (key === '=') { const r = evaluate(expr); return r === null ? expr : fmtCalc(r).replace(/ /g, ''); }
  const last = expr.slice(-1);
  if (OPS.includes(key)) {
    if (!expr) return key === '−' ? '−' : '';
    return OPS.includes(last) ? expr.slice(0, -1) + key : expr + key;
  }
  if (key === ',') {
    const cur = expr.split(/[+−×÷]/).pop() ?? '';
    if (cur.includes(',')) return expr;
    return expr + (cur === '' ? '0,' : ',');
  }
  if (key === '%') return /\d$/.test(expr) ? expr + '%' : expr;
  if (last === '%') return expr;
  return expr.length >= 32 ? expr : expr + key;
}
