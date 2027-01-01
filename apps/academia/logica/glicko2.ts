// Glicko-2 (Mark Glickman, "Example of the Glicko-2 system", 2013), escrito a partir da descrição pública do
// algoritmo. Usado como no Lichess para os problemas: cada pergunta é um "adversário" com classificação própria,
// acertar é ganhar e falhar é perder. A classificação de cada jogo escolhe o nível das perguntas seguintes.

export type Classificacao = { r: number; rd: number; vol: number };
/** Resultado de um "jogo": classificação do adversário (a pergunta) e pontuação de 0 a 1. */
export type Partida = { r: number; rd: number; s: number };

export const INICIAL: Classificacao = { r: 1500, rd: 350, vol: 0.06 };
export const TAU = 0.5;
const ESCALA = 173.7178;
const EPS = 0.000001;
export const RD_MIN = 45;
export const RD_MAX = 350;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const E = (mu: number, muj: number, phij: number) => 1 / (1 + Math.exp(-g(phij) * (mu - muj)));

/** Probabilidade de acertar uma pergunta com esta classificação. */
export function probabilidade(jogador: Classificacao, pergunta: { r: number; rd: number }): number {
  return E((jogador.r - 1500) / ESCALA, (pergunta.r - 1500) / ESCALA, pergunta.rd / ESCALA);
}

/** Um período de classificação com as partidas dadas (passo 1 a 8 do documento de Glickman). */
export function actualizar(jogador: Classificacao, partidas: readonly Partida[], tau = TAU): Classificacao {
  const mu = (jogador.r - 1500) / ESCALA;
  const phi = jogador.rd / ESCALA;
  const sigma = jogador.vol;
  if (!partidas.length) {
    // Sem partidas, só a incerteza cresce.
    const phiN = Math.sqrt(phi * phi + sigma * sigma);
    return { r: jogador.r, rd: Math.min(RD_MAX, phiN * ESCALA), vol: sigma };
  }
  let vInv = 0;
  let somaD = 0;
  for (const p of partidas) {
    const muj = (p.r - 1500) / ESCALA;
    const phij = p.rd / ESCALA;
    const e = E(mu, muj, phij);
    const gj = g(phij);
    vInv += gj * gj * e * (1 - e);
    somaD += gj * (Math.min(1, Math.max(0, p.s)) - e);
  }
  const v = 1 / vInv;
  const delta = v * somaD;
  // Passo 5: nova volatilidade pelo método de Illinois.
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (tau * tau);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * tau) < 0 && k < 100) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  let n = 0;
  while (Math.abs(B - A) > EPS && n++ < 100) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C;
    fB = fC;
  }
  const sigmaN = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + sigmaN * sigmaN);
  const phiN = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muN = mu + phiN * phiN * somaD;
  return {
    r: muN * ESCALA + 1500,
    rd: Math.max(RD_MIN, Math.min(RD_MAX, phiN * ESCALA)),
    vol: sigmaN,
  };
}

/** Classificação de uma pergunta a partir do nível do pacote (1 a 5). */
export const classificacaoDoNivel = (nivel: number) => ({ r: 1100 + 200 * (Math.min(5, Math.max(1, nivel)) - 1), rd: 80 });

/** Nível das perguntas seguintes: o mais próximo de 70% de acerto para esta classificação (dificuldade desejável). */
export function nivelPara(jogador: Classificacao, alvo = 0.7): number {
  let melhor = 1;
  let dist = Infinity;
  for (let n = 1; n <= 5; n++) {
    const d = Math.abs(probabilidade(jogador, classificacaoDoNivel(n)) - alvo);
    if (d < dist) { dist = d; melhor = n; }
  }
  return melhor;
}

/** Texto curto da classificação, com a incerteza: "1620 ± 90". */
export const textoClassificacao = (c: Classificacao) => `${Math.round(c.r)} ± ${Math.round(c.rd * 2)}`;
