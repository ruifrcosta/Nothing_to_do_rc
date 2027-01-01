// Rondas e pontuação, partilhadas pelo telefone e pela função academia da Neon (db/neon/functions/academia).
// A mesma semente, o mesmo nível e a mesma versão dos pacotes dão a mesma ronda nos dois lados; o servidor
// recalcula a pontuação a partir das respostas e nunca aceita pontos enviados pelo telefone.
import DIAG from '../conteudo/diagnostico.json';
import AGENTES from '../conteudo/agentes.json';
import ARQ from '../conteudo/arquitectura.json';
import { COMPAT, rondaCompat } from './compat';
import { avaliarArq, cenarioPara, limparMontagem, type AvaliacaoArq, type CenarioArq, type Montagem } from './arquitectura';
import { avaliarAgentes, cenarioAgPara, limparDesenho, type AvaliacaoAg, type CenarioAg, type Desenho } from './agentes';
import { pontuarNBack, rondaRaciocinio, sequenciaNBack, type PassoNBack, type RespostaNBack, type ResultadoNBack } from './raciocinio';
import { classificacaoDoNivel, type Partida } from './glicko2';
import { criarRng, type Rng } from './rng';
import { certaPergunta, type Competencia, type Jogo, type Pergunta, type RespostaPergunta } from './tipos';

/** Versão dos pacotes: o servidor só aceita rondas jogadas com a mesma. */
export const VERSAO_CONTEUDO = [COMPAT.versao, DIAG.versao, ARQ.versao, AGENTES.versao, 'r1'].join('+');

export type JogoRanking = 'compat' | 'arq' | 'agentes' | 'diag' | 'raciocinio' | 'nback';
export const JOGOS_COM_RONDA: JogoRanking[] = ['compat', 'arq', 'agentes', 'diag', 'raciocinio', 'nback'];
export const PERGUNTAS_POR_RONDA = 8;
export const PASSOS_NBACK = 20;

export type Ronda =
  | { jogo: 'compat' | 'diag' | 'raciocinio'; semente: string; nivel: number; versao: string; perguntas: Pergunta[] }
  | { jogo: 'arq'; semente: string; nivel: number; versao: string; cenario: CenarioArq }
  | { jogo: 'agentes'; semente: string; nivel: number; versao: string; cenario: CenarioAg }
  | { jogo: 'nback'; semente: string; nivel: number; versao: string; n: number; passos: PassoNBack[] };

export type Respostas = RespostaPergunta[] | Montagem | Desenho | RespostaNBack[];

export type Resultado = {
  jogo: JogoRanking;
  pontos: number;
  certas: number;
  total: number;
  /** Nota de 0 a 100. */
  nota: number;
  porCompetencia: Partial<Record<Competencia, number>>;
  /** Partidas para a classificação Glicko-2 do jogo. */
  partidas: Partida[];
  /** Por pergunta: acertou ou não (só nos jogos de perguntas). */
  acertos?: boolean[];
  arq?: AvaliacaoArq;
  agentes?: AvaliacaoAg;
  nback?: ResultadoNBack;
};

/** Tempo mínimo plausível de uma ronda, em segundos: o servidor recusa resultados mais rápidos. */
export function duracaoMinima(r: Ronda): number {
  if (r.jogo === 'nback') return r.passos.length * 2;
  if (r.jogo === 'arq' || r.jogo === 'agentes') return 20;
  return r.perguntas.length * 2;
}

function baralharOpcoes(rng: Rng, p: Pergunta): Pergunta {
  if (p.tipo !== 'escolha') return p;
  const ordem = rng.baralhar(p.opcoes.map((_, i) => i));
  return { ...p, opcoes: ordem.map((i) => p.opcoes[i]), certa: ordem.indexOf(p.certa as number) };
}

export function rondaDiag(rng: Rng, nivel: number, n = PERGUNTAS_POR_RONDA): Pergunta[] {
  const itens = DIAG.itens.map((x) => ({ ...x, id: `diag:${x.id}`, jogo: 'diag' as const, tipo: 'escolha' as const, competencia: x.competencia as Competencia, fontes: [] }));
  const perto = itens.filter((x) => Math.abs(x.nivel - nivel) <= 1);
  const lista = perto.length >= n ? perto : itens;
  return rng.baralhar(lista).slice(0, n).map((p) => baralharOpcoes(rng, p));
}

export const nivelValido = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 1)));

export function criarRonda(jogo: JogoRanking, semente: string, nivel0: number): Ronda {
  const nivel = nivelValido(nivel0);
  const rng = criarRng(`${VERSAO_CONTEUDO}|${jogo}|${nivel}|${semente}`);
  const comum = { semente, nivel, versao: VERSAO_CONTEUDO };
  switch (jogo) {
    case 'compat': return { jogo, ...comum, perguntas: rondaCompat(rng, nivel, PERGUNTAS_POR_RONDA) };
    case 'diag': return { jogo, ...comum, perguntas: rondaDiag(rng, nivel) };
    case 'raciocinio': return { jogo, ...comum, perguntas: rondaRaciocinio(rng, nivel, PERGUNTAS_POR_RONDA) };
    case 'arq': return { jogo, ...comum, cenario: cenarioPara(rng, nivel) };
    case 'agentes': return { jogo, ...comum, cenario: cenarioAgPara(rng, nivel) };
    case 'nback': return { jogo, ...comum, n: nivel, passos: sequenciaNBack(rng, nivel, PASSOS_NBACK) };
  }
}

const valorPergunta = (nivel: number) => 20 + 10 * nivel;

/** Pontua uma ronda a partir das respostas. Respostas mal formadas contam como erradas, nunca rebentam. */
export function pontuar(r: Ronda, respostas: unknown): Resultado {
  if (r.jogo === 'arq') {
    const a = avaliarArq(r.cenario, limparMontagem(respostas));
    const pontos = Math.round(a.total * (2 + 0.5 * r.cenario.nivel));
    return { jogo: 'arq', pontos, certas: a.total >= 70 ? 1 : 0, total: 1, nota: a.total, porCompetencia: { [r.cenario.competencia]: pontos, ...(r.cenario.competencia !== 'arquitectura' ? { arquitectura: Math.round(pontos / 2) } : {}) }, partidas: [{ ...classificacaoDoNivel(r.cenario.nivel), s: a.total / 100 }], arq: a };
  }
  if (r.jogo === 'agentes') {
    const a = avaliarAgentes(r.cenario, limparDesenho(respostas));
    const pontos = Math.round(a.total * (2 + 0.5 * r.cenario.nivel));
    return { jogo: 'agentes', pontos, certas: a.total >= 70 ? 1 : 0, total: 1, nota: a.total, porCompetencia: { agentes: pontos, seguranca: Math.round((a.partes.seguranca / 100) * pontos * 0.5) }, partidas: [{ ...classificacaoDoNivel(r.cenario.nivel), s: a.total / 100 }], agentes: a };
  }
  if (r.jogo === 'nback') {
    const lista = Array.isArray(respostas) ? respostas.map((x) => (Array.isArray(x) ? [x[0] === true, x[1] === true] as RespostaNBack : [false, false] as RespostaNBack)) : [];
    const res = pontuarNBack(r.passos, r.n, lista);
    const pontos = Math.round(res.nota * 0.6 * r.n);
    return { jogo: 'nback', pontos, certas: res.certas, total: res.total, nota: res.nota, porCompetencia: { raciocinio: pontos }, partidas: [{ ...classificacaoDoNivel(r.n), s: res.nota / 100 }], nback: res };
  }
  const lista = Array.isArray(respostas) ? respostas : [];
  const acertos = r.perguntas.map((p, i) => certaPergunta(p, normalizar(lista[i])));
  const porCompetencia: Partial<Record<Competencia, number>> = {};
  let pontos = 0;
  r.perguntas.forEach((p, i) => {
    if (!acertos[i]) return;
    const v = valorPergunta(p.nivel);
    pontos += v;
    porCompetencia[p.competencia] = (porCompetencia[p.competencia] ?? 0) + v;
  });
  const certas = acertos.filter(Boolean).length;
  return {
    jogo: r.jogo, pontos, certas, total: r.perguntas.length, nota: Math.round((certas / Math.max(1, r.perguntas.length)) * 100), porCompetencia,
    partidas: r.perguntas.map((p, i) => ({ ...classificacaoDoNivel(p.nivel), s: acertos[i] ? 1 : 0 })), acertos,
  };
}

function normalizar(v: unknown): RespostaPergunta {
  if (typeof v === 'number' && Number.isInteger(v)) return v;
  if (Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isInteger(x))) return v as number[];
  return null;
}

/** Jogo com ronda? (Feynman e Revisão não vão ao ranking.) */
export const temRonda = (j: Jogo | string): j is JogoRanking => (JOGOS_COM_RONDA as string[]).includes(j);
