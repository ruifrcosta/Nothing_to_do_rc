import { fold } from './texto';

/*
 * Leitura de valores nos pedidos em português, sem modelo: horas, durações, números, períodos e nomes.
 * Serve o encaminhador de intenções (intencao.ts) e qualquer ferramenta que queira ler a frase da pessoa.
 * Todas as funções recebem texto já sem acentos (fold) ou dobram-no, e nunca lançam erro.
 */

const NUM_PALAVRAS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, catorze: 14, quinze: 15, dezasseis: 16, dezassete: 17, dezoito: 18, dezanove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, noventa: 90, cem: 100, meia: 0.5, meio: 0.5,
};

/** Número escrito com algarismos ou por extenso simples ("5", "5,5", "5 mil", "5k", "dez", "dois mil"). */
export function numeroDe(texto: string): number | null {
  const f = fold(texto);
  const m = f.match(/(\d+(?:[.,]\d+)?)\s*(mil\b|k\b|milhoes?\b|milhao\b)?/);
  if (m) {
    let n = Number(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    if (m[2]) n *= /^mil|^k/.test(m[2]) && !/^milh/.test(m[2]) ? 1000 : 1e6;
    return Number.isFinite(n) ? n : null;
  }
  const w = f.match(new RegExp(`\\b(${Object.keys(NUM_PALAVRAS).join('|')})\\b(?:\\s+(mil)\\b)?`));
  if (w) return NUM_PALAVRAS[w[1]] * (w[2] ? 1000 : 1);
  return null;
}

const dois = (n: number) => String(n).padStart(2, '0');

/**
 * Hora do dia no formato HH:MM: "às 7", "7h30", "19:15", "7 e meia", "7 da tarde", "meio-dia", "meia-noite".
 * Sem indicação de tarde, 1 a 6 ficam de manhã (um alarme "às 7" é às 07:00).
 */
export function horaDe(texto: string): string | null {
  const f = fold(texto);
  if (/\bmeio[- ]dia\b/.test(f)) return '12:00';
  if (/\bmeia[- ]noite\b/.test(f)) return '00:00';
  const m = f.match(/(?:\bas|\bdas|\bpara as|\bpelas|\ba|^)\s*(\d{1,2})(?:\s*(?:[:h.])\s*(\d{2})|\s*h\b|\s+e\s+(meia|um quarto|quinze|trinta|(\d{1,2})(?:\s*minutos)?))?(?:\s*(?:horas)?\s*(?:da|de)\s+(manha|tarde|noite|madrugada))?/)
    ?? f.match(/(\d{1,2})\s*(?:[:h])\s*(\d{2})?/);
  if (!m) {
    const w = f.match(/\bas\s+(uma|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\b(?:\s+e\s+(meia))?(?:\s+(?:da|de)\s+(manha|tarde|noite))?/);
    if (!w) return null;
    let h = NUM_PALAVRAS[w[1]];
    if ((w[3] === 'tarde' || w[3] === 'noite') && h < 12) h += 12;
    return `${dois(h)}:${w[2] ? '30' : '00'}`;
  }
  let h = Number(m[1]);
  let min = m[2] ? Number(m[2]) : 0;
  const e = m[3];
  if (e) min = e === 'meia' || e === 'trinta' ? 30 : e === 'um quarto' || e === 'quinze' ? 15 : Number(m[4] ?? 0);
  const parte = m[5];
  if ((parte === 'tarde' || parte === 'noite') && h < 12) h += 12;
  if (parte === 'noite' && h === 24) h = 0;
  if (h > 23 || min > 59) return null;
  return `${dois(h)}:${dois(min)}`;
}

/** Duração em segundos: "10 minutos", "1h30", "meia hora", "uma hora e meia", "90 segundos", "3 min". */
export function duracaoDe(texto: string): number | null {
  const f = fold(texto);
  if (/\bmeia hora\b/.test(f)) return 1800;
  if (/\buma hora e meia\b/.test(f)) return 5400;
  const hm = f.match(/(\d{1,2})\s*h\s*(\d{1,2})\b/);
  if (hm) return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
  let total = 0, found = false;
  const re = /(\d+(?:[.,]\d+)?|uma?|dois|duas|tres|cinco|dez|quinze|vinte|trinta)\s*(horas?|h\b|minutos?|min\b|m\b|segundos?|seg\b|s\b)(\s+e\s+meia)?/g;
  for (let m = re.exec(f); m; m = re.exec(f)) {
    const n = /\d/.test(m[1]) ? Number(m[1].replace(',', '.')) : NUM_PALAVRAS[m[1]] ?? 0;
    const u = m[2][0];
    const mult = u === 'h' ? 3600 : u === 's' ? 1 : 60;
    total += n * mult + (m[3] ? mult / 2 : 0);
    found = true;
  }
  return found && total > 0 ? Math.round(total) : null;
}

/** Duração em texto curto, para ferramentas que aceitam texto ("10 minutos", "1h30", "45 segundos"). */
export function duracaoTexto(seg: number): string {
  if (seg < 60) return `${seg} segundos`;
  if (seg % 3600 === 0) return `${seg / 3600} ${seg === 3600 ? 'hora' : 'horas'}`;
  if (seg >= 3600) return `${Math.floor(seg / 3600)}h${dois(Math.round((seg % 3600) / 60))}`;
  return `${Math.round(seg / 60)} minutos`;
}

export type Periodo = 'hoje' | 'ontem' | 'semana' | 'mes' | '7dias' | '30dias';

/** Período pedido: "hoje", "ontem", "esta semana", "este mês", "últimos 7 dias", "último mês". */
export function periodoDe(texto: string): Periodo | null {
  const f = fold(texto);
  if (/\b(ultimos?|nos) (7|sete) dias\b/.test(f)) return '7dias';
  if (/\b(ultimos?|nos) (30|trinta) dias\b|\bultimo mes\b/.test(f)) return '30dias';
  if (/\bontem\b/.test(f)) return 'ontem';
  if (/\b(esta|nesta|da|na) semana\b|\bsemanal\b/.test(f)) return 'semana';
  if (/\b(este|neste|do|no) mes\b|\bmensal\b/.test(f)) return 'mes';
  if (/\bhoje\b|\bdo dia\b/.test(f)) return 'hoje';
  return null;
}

/** Dia pedido para a agenda: hoje, amanhã ou os próximos dias. */
export function diaDe(texto: string): 'hoje' | 'amanha' | 'semana' | null {
  const f = fold(texto);
  if (/\bamanha\b/.test(f)) return 'amanha';
  if (/\bsemana\b|\bproximos dias\b/.test(f)) return 'semana';
  if (/\bhoje\b/.test(f)) return 'hoje';
  return null;
}

/** Valor de uma lista fechada que aparece no texto (comparação sem acentos), ou null. */
export function enumDe(texto: string, valores: string[]): string | null {
  const f = ` ${fold(texto).replace(/[^a-z0-9]+/g, ' ')} `;
  for (const v of valores) {
    const w = fold(v).replace(/[^a-z0-9]+/g, ' ').trim();
    if (w && f.includes(` ${w} `)) return v;
  }
  return null;
}

/** Corta palavras vazias do início e do fim de um valor de texto ("o ", "a ", "de ", "por favor"). */
export function limpar(s: string): string {
  return String(s ?? '').trim()
    .replace(/^(?:(?:o|a|os|as|um|uma|de|do|da|dos|das|em|no|na|para|por|sobre)\s+)+/i, '')
    .replace(/\s*(?:,?\s*(?:por favor|se faz favor|obrigad[oa]))\s*$/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
}
