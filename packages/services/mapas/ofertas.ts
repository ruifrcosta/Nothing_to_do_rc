/*
 * Lista do Procurar para comprar: junta os lugares do mapa, o horário, a distância, o tempo de viagem e os preços
 * (do servidor, com o k de 3 pessoas, ou os relatados neste telefone) e ordena por preço, distância ou valor.
 * Lógica pura, testada em __tests__/mapas-comprar.test.ts.
 */
import { haversineM, type LatLon } from './geo';
import { estadoAgora, type EstadoHorario } from './horario';
import type { Intencao, Quantidade } from './procurarCompra';
import { agregar, minutosEstimados, ordenar, type Agregado, type Base, type Custos, type ModoOrdem, type RelatoPreco } from './precos';

export type LugarBase = { id: string; lat: number; lon: number; tags?: Record<string, string> };
export type Linha<L extends LugarBase> = {
  lugar: L;
  distM: number;
  minutos: number;
  /** O tempo veio do motor de rotas (true) ou da estimativa pela distância (false). */
  minutosDaRota: boolean;
  horario: EstadoHorario;
  preco: Agregado | null;
  /** O preço vem só deste telefone (sem servidor ou com menos de 3 pessoas no servidor). */
  precoLocal: boolean;
  exemplo: boolean;
  entrega: boolean;
  custo: number | null;
};
export type Resultado<L extends LugarBase> = {
  linhas: Linha<L>[];
  fechados: number;
  acimaDoLimite: number;
  semHorario: number;
  zona: { min: number; max: number; base: Base; lojas: number } | null;
};

const FACTOR: Record<Quantidade['unidade'], [Base, number]> = { kg: ['kg', 1], g: ['kg', 0.001], l: ['l', 1], ml: ['l', 0.001], un: ['un', 1] };

/** Quantidade pedida na base do preço ("500 g" é 0,5 kg); 1 quando não se sabe ou as unidades não batem. */
export function quantidadeBase(q: Quantidade | null, base: Base): number {
  if (!q) return 1;
  const [b, f] = FACTOR[q.unidade];
  return b === base ? q.valor * f : 1;
}

export function montar<L extends LugarBase>(lugares: L[], o: {
  perto: LatLon; intencao: Intencao; relatos: RelatoPreco[]; remotos: Map<string, Agregado>; minutos?: Map<string, number>;
  agora: number; quando: Date; custoKm: number; valorMinuto?: number; ordem: ModoOrdem;
}): Resultado<L> {
  const produto = o.intencao.produto?.id ?? null;
  const meus = produto ? o.relatos.filter((r) => r.produto === produto) : [];
  let fechados = 0, acimaDoLimite = 0, semHorario = 0;
  const linhas: Linha<L>[] = [];
  for (const l of lugares) {
    const horario = estadoAgora(l.tags?.opening_hours, o.quando);
    if (horario.estado === 'desconhecido') semHorario++;
    if (o.intencao.restricoes.abertoAgora && horario.estado === 'fechado') { fechados++; continue; }
    const distM = haversineM(o.perto, l);
    const rota = o.minutos?.get(l.id);
    const remoto = produto ? o.remotos.get(l.id) ?? null : null;
    const daqui = produto && !remoto ? meus.filter((r) => r.lugar === l.id) : [];
    const local = daqui.length ? agregar(daqui, o.agora) : null;
    const preco = remoto ?? local;
    const custos: Custos = { quantidadeBase: preco ? quantidadeBase(o.intencao.quantidade, preco.base) : 1, custoKm: o.custoKm, valorMinuto: o.valorMinuto ?? 0 };
    if (preco && o.intencao.precoMax && preco.mediana * custos.quantidadeBase > o.intencao.precoMax) { acimaDoLimite++; continue; }
    const t = l.tags ?? {};
    linhas.push({
      lugar: l, distM, minutos: rota ?? minutosEstimados(distM), minutosDaRota: rota != null, horario, preco, precoLocal: !remoto && !!local,
      exemplo: !remoto && daqui.length > 0 && daqui.every((r) => r.exemplo), entrega: t.delivery === 'yes' || t['delivery:covid19'] === 'yes',
      custo: preco ? Math.round(preco.mediana * custos.quantidadeBase + 2 * (distM / 1000) * o.custoKm + 2 * (rota ?? minutosEstimados(distM)) * (o.valorMinuto ?? 0)) : null,
    });
  }
  const porId = new Map(linhas.map((x) => [x.lugar.id, x]));
  const q = o.intencao.quantidade;
  const ordem = ordenar(linhas.map((x) => ({ id: x.lugar.id, distM: x.distM, minutos: x.minutos, preco: x.preco })), o.ordem, {
    quantidadeBase: linhas.find((x) => x.preco) ? quantidadeBase(q, linhas.find((x) => x.preco)!.preco!.base) : 1, custoKm: o.custoKm, valorMinuto: o.valorMinuto ?? 0,
  });
  const comPreco = linhas.filter((x) => x.preco && !x.preco.antigo);
  const base = comPreco[0]?.preco?.base;
  const mesmos = comPreco.filter((x) => x.preco!.base === base);
  let ordenadas = ordem.map((x) => porId.get(x.id)!);
  // Com "aberto agora", os que sabemos abertos vêm antes dos que não têm horário no mapa.
  if (o.intencao.restricoes.abertoAgora) ordenadas = [...ordenadas.filter((x) => x.horario.estado === 'aberto'), ...ordenadas.filter((x) => x.horario.estado !== 'aberto')];
  return {
    linhas: ordenadas,
    fechados, acimaDoLimite, semHorario,
    zona: mesmos.length && base ? { min: Math.min(...mesmos.map((x) => x.preco!.min)), max: Math.max(...mesmos.map((x) => x.preco!.max)), base, lojas: mesmos.length } : null,
  };
}
