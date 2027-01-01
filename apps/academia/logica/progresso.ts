// Progressão da Academia: experiência, níveis, dias seguidos sem pressão, mestria por competência, classificação
// Glicko-2 por jogo, cartões de revisão e conquistas. Puro: recebe o estado e devolve o estado novo.
import { actualizar, INICIAL, nivelPara, type Classificacao } from './glicko2';
import { cartaoNovo, notaDaResposta, rever, type Cartao } from './fsrs';
import type { Resultado, Ronda } from './ronda';
import { COMPETENCIAS, type Competencia, type Jogo, type Pergunta } from './tipos';

export type Mestria = { ema: number; n: number };
export type CartaoPergunta = Cartao & { pergunta: Pergunta };
export type Registo = { t: number; jogo: Jogo; pontos: number; nota: number; nivel: number; oficial: boolean };
export type Estado = {
  versao: 1;
  xp: number;
  dias: string[];
  classificacoes: Partial<Record<Jogo, Classificacao>>;
  mestria: Partial<Record<Competencia, Mestria>>;
  historico: Registo[];
  cartoes: CartaoPergunta[];
  conquistas: Record<string, number>;
  feynman: { tema: string; t: number; nota: number }[];
  revisoes: number;
  respostas: number;
};

export const ESTADO_INICIAL: Estado = { versao: 1, xp: 0, dias: [], classificacoes: {}, mestria: {}, historico: [], cartoes: [], conquistas: {}, feynman: [], revisoes: 0, respostas: 0 };

/** Lê um estado guardado, completando o que faltar (versões antigas ou dados estragados). */
export function normalizarEstado(v: unknown): Estado {
  const x = (v && typeof v === 'object' ? v : {}) as Partial<Estado>;
  const arr = <T,>(a: unknown): T[] => (Array.isArray(a) ? (a as T[]) : []);
  const obj = <T,>(a: unknown): T => ((a && typeof a === 'object' && !Array.isArray(a) ? a : {}) as T);
  return {
    versao: 1,
    xp: Number.isFinite(x.xp) ? Math.max(0, Number(x.xp)) : 0,
    dias: arr<string>(x.dias).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    classificacoes: obj(x.classificacoes),
    mestria: obj(x.mestria),
    historico: arr<Registo>(x.historico),
    cartoes: arr<CartaoPergunta>(x.cartoes).filter((c) => c && c.pergunta && typeof c.id === 'string'),
    conquistas: obj(x.conquistas),
    feynman: arr(x.feynman),
    revisoes: Number(x.revisoes) || 0,
    respostas: Number(x.respostas) || 0,
  };
}

// ---------- Níveis ----------

/** Experiência total para chegar ao nível L (o nível 1 começa em 0). */
export const xpDoNivel = (L: number) => 50 * (L - 1) * L;
export function nivelDoXp(xp: number): { nivel: number; inicio: number; proximo: number; fraccao: number } {
  let L = 1;
  while (xpDoNivel(L + 1) <= xp) L++;
  const inicio = xpDoNivel(L);
  const proximo = xpDoNivel(L + 1);
  return { nivel: L, inicio, proximo, fraccao: (xp - inicio) / (proximo - inicio) };
}

// ---------- Dias seguidos ----------

export const diaDe = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const diaAnterior = (dia: string) => {
  const [a, m, d] = dia.split('-').map(Number);
  return diaDe(new Date(a, m - 1, d - 1, 12).getTime());
};

/**
 * Dias seguidos sem pressão: não jogar hoje ainda não parte a série, e cada 7 dias jogados dão um dia de descanso
 * que tapa uma falha. Devolve também se hoje já conta.
 */
export function diasSeguidos(dias: readonly string[], agora: number): { dias: number; hoje: boolean; descansos: number } {
  const set = new Set(dias);
  const hoje = diaDe(agora);
  let d = set.has(hoje) ? hoje : diaAnterior(hoje);
  let conta = 0;
  let descansos = 1;
  let falhasSeguidas = 0;
  for (let i = 0; i < 800; i++) {
    if (set.has(d)) {
      conta++;
      falhasSeguidas = 0;
      if (conta % 7 === 0) descansos++;
    } else {
      if (descansos === 0 || falhasSeguidas > 0 || conta === 0) break;
      descansos--;
      falhasSeguidas++;
    }
    d = diaAnterior(d);
  }
  return { dias: conta, hoje: set.has(hoje), descansos };
}

// ---------- Mestria ----------

const ALFA = 0.15;
export function juntarMestria(m: Mestria | undefined, valor: number): Mestria {
  const v = Math.min(1, Math.max(0, valor));
  if (!m || m.n === 0) return { ema: v, n: 1 };
  return { ema: m.ema + ALFA * (v - m.ema), n: m.n + 1 };
}
export function nomeMestria(m?: Mestria): string {
  if (!m || m.n < 5) return 'Por avaliar';
  if (m.ema < 0.4) return 'Iniciante';
  if (m.ema < 0.6) return 'Aprendiz';
  if (m.ema < 0.8) return 'Praticante';
  return m.n >= 30 ? 'Especialista' : 'Avançado';
}

export const classificacaoDe = (e: Estado, j: Jogo): Classificacao => e.classificacoes[j] ?? INICIAL;
/** Nível recomendado para o próximo jogo (dificuldade desejável: cerca de 70% de acerto). */
export const nivelRecomendado = (e: Estado, j: Jogo) => nivelPara(classificacaoDe(e, j));

// ---------- Conquistas ----------

export const CONQUISTAS: { id: string; nome: string; como: string }[] = [
  { id: 'primeira', nome: 'Primeiro passo', como: 'Terminar a primeira ronda.' },
  { id: 'semana', nome: 'Sete dias', como: 'Treinar sete dias seguidos.' },
  { id: 'cem', nome: 'Cem respostas', como: 'Responder a 100 perguntas.' },
  { id: 'perfeita', nome: 'Ronda perfeita', como: 'Acertar todas as perguntas de uma ronda.' },
  { id: 'arquitecto', nome: 'Arquitecto', como: 'Tirar 90 ou mais num cenário de arquitectura.' },
  { id: 'portao', nome: 'Portão humano', como: 'Desenhar agentes com segurança completa.' },
  { id: 'feynman', nome: 'Explicador', como: 'Explicar cinco temas.' },
  { id: 'revisor', nome: 'Memória longa', como: 'Fazer 50 revisões.' },
  { id: 'especialista', nome: 'Especialista', como: 'Chegar a Especialista numa competência.' },
  { id: 'nback3', nome: 'Três atrás', como: 'Passar de 80 na memória dupla com n igual a 3.' },
];

function verConquistas(e: Estado, agora: number, extra: { perfeita?: boolean; arq?: number; seg?: number; nback?: { n: number; nota: number } } = {}): string[] {
  const novas: string[] = [];
  const marca = (id: string, cond: boolean) => { if (cond && !e.conquistas[id]) { e.conquistas[id] = agora; novas.push(id); } };
  marca('primeira', e.historico.length > 0);
  marca('semana', diasSeguidos(e.dias, agora).dias >= 7);
  marca('cem', e.respostas >= 100);
  marca('perfeita', !!extra.perfeita);
  marca('arquitecto', (extra.arq ?? 0) >= 90);
  marca('portao', extra.seg === 100);
  marca('feynman', new Set(e.feynman.map((f) => f.tema)).size >= 5);
  marca('revisor', e.revisoes >= 50);
  marca('especialista', COMPETENCIAS.some((c) => nomeMestria(e.mestria[c.id]) === 'Especialista'));
  marca('nback3', !!extra.nback && extra.nback.n >= 3 && extra.nback.nota >= 80);
  return novas;
}

const MAX_CARTOES = 400;
const MAX_HISTORICO = 300;

function marcarDia(e: Estado, agora: number) {
  const d = diaDe(agora);
  if (!e.dias.includes(d)) e.dias = [...e.dias, d].slice(-400);
}

export type Ganho = { estado: Estado; xp: number; subiu: boolean; novas: string[] };

/** Junta uma ronda terminada ao estado: experiência, classificação, mestria, cartões e conquistas. */
export function registarRonda(e0: Estado, r: Ronda, res: Resultado, agora: number, oficial: boolean, duracoes: number[] = []): Ganho {
  const e: Estado = normalizarEstado(JSON.parse(JSON.stringify(e0)));
  const antes = nivelDoXp(e.xp).nivel;
  e.xp += res.pontos;
  e.classificacoes[res.jogo] = actualizar(classificacaoDe(e, res.jogo), res.partidas);
  marcarDia(e, agora);
  e.historico = [...e.historico, { t: agora, jogo: res.jogo, pontos: res.pontos, nota: res.nota, nivel: r.nivel, oficial }].slice(-MAX_HISTORICO);

  if ('perguntas' in r) {
    r.perguntas.forEach((p, i) => {
      const ok = !!res.acertos?.[i];
      e.respostas++;
      e.mestria[p.competencia] = juntarMestria(e.mestria[p.competencia], ok ? 1 : 0);
      const idx = e.cartoes.findIndex((c) => c.id === p.id);
      if (!ok && idx < 0) e.cartoes.push({ ...rever(cartaoNovo(p.id), 1, agora), pergunta: p });
      else if (idx >= 0) e.cartoes[idx] = { ...rever(e.cartoes[idx], notaDaResposta(ok, duracoes[i] ?? 8000, p.nivel), agora), pergunta: e.cartoes[idx].pergunta };
    });
    if (e.cartoes.length > MAX_CARTOES) e.cartoes = [...e.cartoes].sort((a, b) => b.ultima - a.ultima).slice(0, MAX_CARTOES);
  } else if (r.jogo === 'arq') {
    e.respostas++;
    e.mestria[r.cenario.competencia] = juntarMestria(e.mestria[r.cenario.competencia], res.nota / 100);
    e.mestria.arquitectura = juntarMestria(e.mestria.arquitectura, res.nota / 100);
  } else if (r.jogo === 'agentes') {
    e.respostas++;
    e.mestria.agentes = juntarMestria(e.mestria.agentes, res.nota / 100);
    e.mestria.seguranca = juntarMestria(e.mestria.seguranca, (res.agentes?.partes.seguranca ?? 0) / 100);
  } else if (r.jogo === 'nback') {
    e.mestria.raciocinio = juntarMestria(e.mestria.raciocinio, res.nota / 100);
  }
  const novas = verConquistas(e, agora, {
    perfeita: 'perguntas' in r && res.certas === res.total && res.total > 0,
    arq: res.arq?.total, seg: res.agentes?.partes.seguranca,
    nback: r.jogo === 'nback' ? { n: r.n, nota: res.nota } : undefined,
  });
  return { estado: e, xp: res.pontos, subiu: nivelDoXp(e.xp).nivel > antes, novas };
}

/** Uma revisão de um cartão (jogo Revisão). */
export function registarRevisao(e0: Estado, id: string, certa: boolean, ms: number, agora: number): Ganho {
  const e = normalizarEstado(JSON.parse(JSON.stringify(e0)));
  const idx = e.cartoes.findIndex((c) => c.id === id);
  if (idx < 0) return { estado: e, xp: 0, subiu: false, novas: [] };
  const c = e.cartoes[idx];
  const antes = nivelDoXp(e.xp).nivel;
  e.cartoes[idx] = { ...rever(c, notaDaResposta(certa, ms, c.pergunta.nivel), agora), pergunta: c.pergunta };
  e.revisoes++;
  e.respostas++;
  const ganho = certa ? 5 + 2 * c.pergunta.nivel : 1;
  e.xp += ganho;
  e.mestria[c.pergunta.competencia] = juntarMestria(e.mestria[c.pergunta.competencia], certa ? 1 : 0);
  marcarDia(e, agora);
  const novas = verConquistas(e, agora);
  return { estado: e, xp: ganho, subiu: nivelDoXp(e.xp).nivel > antes, novas };
}

/** Uma explicação do jogo Feynman (nota de 0 a 100). */
export function registarFeynman(e0: Estado, tema: string, nota: number, competencia: Competencia, agora: number): Ganho {
  const e = normalizarEstado(JSON.parse(JSON.stringify(e0)));
  const antes = nivelDoXp(e.xp).nivel;
  const ganho = Math.round(20 + nota * 0.8);
  e.xp += ganho;
  e.feynman = [...e.feynman, { tema, t: agora, nota }].slice(-200);
  e.mestria[competencia] = juntarMestria(e.mestria[competencia], nota / 100);
  e.mestria.negocio = juntarMestria(e.mestria.negocio, nota / 100);
  marcarDia(e, agora);
  e.historico = [...e.historico, { t: agora, jogo: 'feynman' as Jogo, pontos: ganho, nota, nivel: 0, oficial: false }].slice(-MAX_HISTORICO);
  const novas = verConquistas(e, agora);
  return { estado: e, xp: ganho, subiu: nivelDoXp(e.xp).nivel > antes, novas };
}
