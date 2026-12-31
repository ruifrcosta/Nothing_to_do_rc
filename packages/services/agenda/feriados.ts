// Feriados nacionais de Angola (Lei n.º 10/18, alterada pela Lei n.º 11/18), com os móveis calculados pela Páscoa.
// Lógica pura, sem rede: serve o Calendário, o assistente e, se o launcher quiser, o widget do próximo feriado.

export type Feriado = { data: string; nome: string; movel?: boolean };

const FIXOS: [number, number, string][] = [
  [1, 1, 'Dia do Ano Novo'],
  [2, 4, 'Dia do Início da Luta Armada de Libertação Nacional'],
  [3, 8, 'Dia Internacional da Mulher'],
  [3, 23, 'Dia da Libertação da África Austral'],
  [4, 4, 'Dia da Paz e da Reconciliação Nacional'],
  [5, 1, 'Dia Internacional do Trabalhador'],
  [9, 17, 'Dia do Fundador da Nação e do Herói Nacional'],
  [11, 2, 'Dia dos Finados'],
  [11, 11, 'Dia da Independência Nacional'],
  [12, 25, 'Dia de Natal e da Família'],
];

const dois = (n: number) => String(n).padStart(2, '0');
const iso = (a: number, m: number, d: number) => `${a}-${dois(m)}-${dois(d)}`;

/** Domingo de Páscoa no calendário gregoriano (algoritmo de Meeus, Jones e Butcher). */
export function pascoa(ano: number): { m: number; d: number } {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return { m: mes, d: dia };
}

function deslocar(ano: number, m: number, d: number, dias: number) {
  const t = new Date(Date.UTC(ano, m - 1, d + dias));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Todos os feriados nacionais de um ano, por ordem de data. */
export function feriadosDoAno(ano: number): Feriado[] {
  const p = pascoa(ano);
  const moveis: Feriado[] = [
    { data: deslocar(ano, p.m, p.d, -47), nome: 'Dia do Carnaval', movel: true },
    { data: deslocar(ano, p.m, p.d, -2), nome: 'Sexta-feira Santa', movel: true },
  ];
  return [...FIXOS.map(([m, d, nome]) => ({ data: iso(ano, m, d), nome })), ...moveis].sort((a, b) => a.data.localeCompare(b.data));
}

/** Feriados entre duas datas AAAA-MM-DD (inclusive). */
export function feriadosEntre(de: string, ate: string): Feriado[] {
  const a0 = Number(de.slice(0, 4));
  const a1 = Number(ate.slice(0, 4));
  const out: Feriado[] = [];
  for (let a = a0; a <= a1; a++) out.push(...feriadosDoAno(a));
  return out.filter((f) => f.data >= de && f.data <= ate);
}

/** Feriado nesse dia, ou null. */
export function feriadoEm(data: string): Feriado | null {
  return feriadosDoAno(Number(data.slice(0, 4))).find((f) => f.data === data) ?? null;
}

/** Próximo feriado a partir de um dia (inclusive) e quantos dias faltam. */
export function proximoFeriado(hoje: string): Feriado & { dias: number } {
  const ano = Number(hoje.slice(0, 4));
  const f = [...feriadosDoAno(ano), ...feriadosDoAno(ano + 1)].find((x) => x.data >= hoje)!;
  const ms = Date.UTC(Number(f.data.slice(0, 4)), Number(f.data.slice(5, 7)) - 1, Number(f.data.slice(8, 10))) - Date.UTC(ano, Number(hoje.slice(5, 7)) - 1, Number(hoje.slice(8, 10)));
  return { ...f, dias: Math.round(ms / 86400000) };
}

/** Data local AAAA-MM-DD de um Date (sem passar por UTC). */
export const isoLocal = (d: Date) => iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
