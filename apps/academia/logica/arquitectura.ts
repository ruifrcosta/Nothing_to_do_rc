// Jogo Arquitectura: a pessoa monta um sistema com blocos para um cenário real e as regras dão a nota, com a
// explicação de cada ponto. Regras deterministas, iguais no telefone e no servidor.
import PACOTE from '../conteudo/arquitectura.json';
import type { Rng } from './rng';
import type { Competencia } from './tipos';

export type Bloco = { id: string; nome: string; resumo: string; camada: string; custo: number; da: string[]; gerido?: boolean; critico?: boolean; precisa?: string };
export type Requisito = { da: string; peso: number; porque: string };
export type CenarioArq = {
  id: string; nivel: number; competencia: Competencia; titulo: string; descricao: string;
  disponibilidade: 'alta' | 'media' | 'baixa'; leituras: 'muitas' | 'medias' | 'poucas'; orcamento: number; sensivel?: boolean;
  requisitos: Requisito[]; referencia: string[];
};
/** Blocos escolhidos e quantas instâncias de cada (1 a 3). */
export type Montagem = Record<string, number>;
export type Nota = { tipo: 'bom' | 'falta' | 'risco'; texto: string };
export type AvaliacaoArq = {
  total: number;
  partes: { cobertura: number; resiliencia: number; custo: number; latencia: number };
  custo: number;
  notas: Nota[];
};

export const BLOCOS = PACOTE.blocos as Bloco[];
export const CENARIOS = PACOTE.cenarios as CenarioArq[];
export const CAMADAS: { id: string; nome: string }[] = [
  { id: 'entrada', nome: 'Entrada' }, { id: 'aplicacao', nome: 'Aplicação' }, { id: 'assincrono', nome: 'Assíncrono' },
  { id: 'dados', nome: 'Dados' }, { id: 'plataforma', nome: 'Plataforma' },
];
export const MAX_INSTANCIAS = 3;
const porId = new Map(BLOCOS.map((b) => [b.id, b]));
export const bloco = (id: string) => porId.get(id);

/** "api:2" passa a { api: 2 }. */
export function montagemDe(lista: readonly string[]): Montagem {
  const m: Montagem = {};
  for (const x of lista) {
    const [id, n] = x.split(':');
    m[id] = Math.min(MAX_INSTANCIAS, Math.max(1, Number(n) || 1));
  }
  return m;
}

/** Só blocos conhecidos e quantidades válidas: o que vem do telefone passa por aqui no servidor. */
export function limparMontagem(m: unknown): Montagem {
  const out: Montagem = {};
  if (!m || typeof m !== 'object') return out;
  for (const [id, n] of Object.entries(m as Record<string, unknown>)) {
    if (!porId.has(id)) continue;
    const v = Math.floor(Number(n));
    if (v >= 1) out[id] = Math.min(MAX_INSTANCIAS, v);
  }
  return out;
}

export const custoDe = (m: Montagem) => Object.entries(m).reduce((s, [id, n]) => s + (porId.get(id)?.custo ?? 0) * n, 0);

/** O que a montagem dá de facto: a réplica sem Postgres e a fila sem quem a consuma não contam. */
function capacidades(m: Montagem): Set<string> {
  const caps = new Set<string>();
  const tem = (id: string) => (m[id] ?? 0) > 0;
  for (const id of Object.keys(m)) {
    const b = porId.get(id);
    if (!b) continue;
    if (b.precisa && !tem(b.precisa)) continue;
    if (id === 'fila' && !tem('worker') && !tem('funcoes')) continue;
    b.da.forEach((c) => caps.add(c));
  }
  return caps;
}

const limitar = (x: number) => Math.max(0, Math.min(100, Math.round(x)));

export function avaliarArq(c: CenarioArq, m0: Montagem): AvaliacaoArq {
  const m = limparMontagem(m0);
  const tem = (id: string) => (m[id] ?? 0) > 0;
  const caps = capacidades(m);
  const notas: Nota[] = [];

  // 1. Cobertura dos requisitos.
  const pesoTotal = c.requisitos.reduce((s, r) => s + r.peso, 0);
  let coberto = 0;
  for (const r of c.requisitos) {
    if (caps.has(r.da)) coberto += r.peso;
    else notas.push({ tipo: 'falta', texto: `Ninguém trata de ${r.porque}.` });
  }
  const cobertura = limitar((coberto / pesoTotal) * 100);
  if (tem('replica') && !tem('postgres')) notas.push({ tipo: 'risco', texto: 'A réplica de leitura precisa de um Postgres principal.' });
  if (tem('fila') && !tem('worker') && !tem('funcoes')) notas.push({ tipo: 'risco', texto: 'A fila não tem trabalhador nem funções a consumi-la: o trabalho fica parado.' });

  // 2. Resiliência: pontos únicos de falha no caminho crítico.
  let resiliencia = 100;
  const corte = c.disponibilidade === 'alta' ? 25 : c.disponibilidade === 'media' ? 12 : 0;
  if (corte) {
    for (const id of ['api', 'worker'] as const) {
      if (tem(id) && m[id] < 2) { resiliencia -= corte; notas.push({ tipo: 'risco', texto: `${porId.get(id)!.nome} com uma só instância: se cair, o serviço pára.` }); }
    }
    if (tem('postgres') && !tem('replica')) { resiliencia -= corte; notas.push({ tipo: 'risco', texto: 'Postgres sem réplica: a base de dados é um ponto único de falha.' }); }
    if (c.disponibilidade === 'alta' && !caps.has('observar')) { resiliencia -= 10; notas.push({ tipo: 'risco', texto: 'Sem registos e métricas, uma falha em produção fica às escuras.' }); }
  }
  if ((m.api ?? 0) >= 2 && !tem('balanceador')) { resiliencia -= 15; notas.push({ tipo: 'risco', texto: 'Várias instâncias da API sem balanceador não repartem os pedidos.' }); }
  if (c.sensivel && !tem('copias')) { resiliencia -= 25; notas.push({ tipo: 'risco', texto: 'Dados que não se podem perder precisam de cópias de segurança com recuperação.' }); }
  if (!corte && ((m.api ?? 0) > 1 || tem('replica'))) notas.push({ tipo: 'bom', texto: 'Redundância a mais para a disponibilidade pedida: pode poupar.' });
  resiliencia = limitar(resiliencia);

  // 3. Custo face ao orçamento.
  const total$ = custoDe(m);
  const excesso = total$ - c.orcamento;
  const custo = excesso <= 0 ? 100 : limitar(100 - excesso * 20);
  if (excesso > 0) notas.push({ tipo: 'risco', texto: `Custa ${total$} unidades para um orçamento de ${c.orcamento}.` });

  // 4. Latência: leituras repetidas e ficheiros pesados.
  let latencia = 100;
  const pedeEstatico = c.requisitos.some((r) => r.da === 'estatico' || (r.da === 'ficheiros' && c.leituras === 'muitas'));
  if (c.leituras === 'muitas' && !caps.has('leitura-rapida')) { latencia -= 40; notas.push({ tipo: 'risco', texto: 'Muitas leituras repetidas sem cache: cada pedido vai à base de dados.' }); }
  if (c.leituras === 'medias' && !caps.has('leitura-rapida') && !caps.has('leitura-escala')) { latencia -= 15; notas.push({ tipo: 'risco', texto: 'Sem cache nem réplica, as leituras competem com as escritas.' }); }
  if (pedeEstatico && c.leituras !== 'poucas' && !tem('cdn')) { latencia -= 30; notas.push({ tipo: 'risco', texto: 'Fotografias e páginas sem CDN viajam do servidor até cada leitor.' }); }
  if (caps.has('picos') && c.requisitos.some((r) => r.da === 'picos')) notas.push({ tipo: 'bom', texto: 'A fila absorve os picos sem deixar cair pedidos.' });
  latencia = limitar(latencia);

  if (cobertura === 100) notas.unshift({ tipo: 'bom', texto: 'Todos os requisitos têm quem os trate.' });
  // Resiliência, custo e latência só valem na proporção do que a montagem resolve: uma montagem vazia não tem mérito.
  const f = cobertura / 100;
  const total = limitar(0.45 * cobertura + f * (0.25 * resiliencia + 0.15 * custo + 0.15 * latencia));
  return { total, partes: { cobertura, resiliencia, custo, latencia }, custo: total$, notas };
}

/** Cenário de uma ronda: o mais próximo do nível pedido, escolhido pela semente entre os empatados. */
export function cenarioPara(rng: Rng, nivel: number): CenarioArq {
  const dist = Math.min(...CENARIOS.map((c) => Math.abs(c.nivel - nivel)));
  return rng.escolher(CENARIOS.filter((c) => Math.abs(c.nivel - nivel) === dist));
}
