// Revisão espaçada com o FSRS-5 (Free Spaced Repetition Scheduler, projecto open-spaced-repetition), escrito a partir
// da descrição pública do algoritmo ("The Algorithm", wiki do fsrs4anki). Os pesos por omissão são os publicados
// pelo ts-fsrs (MIT); ver THIRD_PARTY_NOTICES.md.
//
// Ideia: cada cartão tem estabilidade S (dias até a memória descer a 90%) e dificuldade D (1 a 10). Cada revisão
// muda S e D pela nota (1 Errei, 2 Difícil, 3 Bem, 4 Fácil) e pela retenção R no momento da revisão.

export type Nota = 1 | 2 | 3 | 4;
export type Cartao = {
  id: string;
  /** Estabilidade em dias (0 num cartão novo). */
  s: number;
  /** Dificuldade de 1 a 10 (0 num cartão novo). */
  d: number;
  reps: number;
  lapsos: number;
  /** Última revisão e próxima, em milissegundos. */
  ultima: number;
  proxima: number;
};

export const PESOS_FSRS5 = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
] as const;

const DECAY = -0.5;
const FACTOR = 19 / 81;
const DIA = 86_400_000;
export const RETENCAO = 0.9;
export const INTERVALO_MAX = 365;

const limitar = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Probabilidade de lembrar t dias depois, com estabilidade S. */
export const retencao = (t: number, s: number) => (s <= 0 ? 0 : (1 + (FACTOR * t) / s) ** DECAY);

/** Dias até a retenção descer a r (com r = 0,9, o intervalo é a própria estabilidade). */
export const intervalo = (s: number, r = RETENCAO) => (s / FACTOR) * (r ** (1 / DECAY) - 1);

const s0 = (n: Nota, w: readonly number[]) => w[n - 1];
const d0 = (n: Nota, w: readonly number[]) => limitar(w[4] - Math.exp(w[5] * (n - 1)) + 1, 1, 10);

function proximaDificuldade(d: number, n: Nota, w: readonly number[]) {
  const delta = -w[6] * (n - 3);
  const linear = d + (delta * (10 - d)) / 9;
  return limitar(w[7] * d0(4, w) + (1 - w[7]) * linear, 1, 10);
}

function estabilidadeAcerto(d: number, s: number, r: number, n: Nota, w: readonly number[]) {
  const dificil = n === 2 ? w[15] : 1;
  const facil = n === 4 ? w[16] : 1;
  return s * (Math.exp(w[8]) * (11 - d) * s ** -w[9] * (Math.exp(w[10] * (1 - r)) - 1) * dificil * facil + 1);
}

function estabilidadeLapso(d: number, s: number, r: number, w: readonly number[]) {
  const nova = w[11] * d ** -w[12] * ((s + 1) ** w[13] - 1) * Math.exp(w[14] * (1 - r));
  return Math.min(nova, s);
}

/** Revisão no mesmo dia (menos de um dia depois da anterior). */
const estabilidadeCurta = (s: number, n: Nota, w: readonly number[]) => s * Math.exp(w[17] * (n - 3 + w[18]));

export const cartaoNovo = (id: string): Cartao => ({ id, s: 0, d: 0, reps: 0, lapsos: 0, ultima: 0, proxima: 0 });

/** Aplica uma revisão. Errei volta daqui a 10 minutos; o resto vai para o intervalo do FSRS, em dias inteiros. */
export function rever(c: Cartao, n: Nota, agora: number, opts: { retencao?: number; pesos?: readonly number[] } = {}): Cartao {
  const w = opts.pesos ?? PESOS_FSRS5;
  const alvo = opts.retencao ?? RETENCAO;
  let s: number;
  let d: number;
  if (c.reps === 0 || c.s <= 0) {
    s = s0(n, w);
    d = d0(n, w);
  } else {
    const dias = Math.max(0, (agora - c.ultima) / DIA);
    const r = retencao(dias, c.s);
    d = proximaDificuldade(c.d, n, w);
    if (dias < 1) s = estabilidadeCurta(c.s, n, w);
    else s = n === 1 ? estabilidadeLapso(c.d, c.s, r, w) : estabilidadeAcerto(c.d, c.s, r, n, w);
  }
  s = limitar(s, 0.01, 36500);
  const dias = n === 1 ? 0 : limitar(Math.round(intervalo(s, alvo)), 1, INTERVALO_MAX);
  const proxima = n === 1 ? agora + 10 * 60_000 : agora + dias * DIA;
  return { id: c.id, s, d, reps: c.reps + 1, lapsos: c.lapsos + (n === 1 && c.reps > 0 ? 1 : 0), ultima: agora, proxima };
}

/** Cartões para rever agora, os mais atrasados primeiro. */
export const paraRever = (cartoes: readonly Cartao[], agora: number) =>
  cartoes.filter((c) => c.proxima <= agora).sort((a, b) => a.proxima - b.proxima);

/** Nota automática de uma resposta: falhou é Errei; certa e rápida é Fácil; certa e lenta é Difícil. */
export function notaDaResposta(certa: boolean, ms: number, nivel: number): Nota {
  if (!certa) return 1;
  const limite = 4000 + nivel * 2000;
  if (ms < limite * 0.5) return 4;
  if (ms > limite * 1.6) return 2;
  return 3;
}
