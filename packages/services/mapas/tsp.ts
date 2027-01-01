/*
 * Ordem das paragens de uma viagem com várias paragens: vizinho mais próximo seguido de 2-opt. A partida fica
 * sempre em primeiro; o destino final pode ficar fixo em último. A matriz de custos vem do serviço de tabela do
 * OSRM quando há rede, ou da distância em linha recta (matrizHaversine). Igual a py/mapas/mapas/tsp.py.
 */
import { haversineM, type LatLon } from './geo';

export type Matriz = number[][];

export function matrizHaversine(pts: LatLon[]): Matriz {
  return pts.map((a) => pts.map((b) => haversineM(a, b)));
}

export function custoRota(m: Matriz, rota: number[]): number {
  let s = 0;
  for (let i = 1; i < rota.length; i++) s += m[rota[i - 1]][rota[i]];
  return s;
}

/** Vizinho mais próximo a partir de 0; com `fimFixo`, o último índice fica em último. */
export function vizinhoMaisProximo(m: Matriz, fimFixo = false): number[] {
  const n = m.length;
  if (n <= 2) return [...Array(n).keys()];
  const livres = new Set<number>();
  for (let i = 1; i < (fimFixo ? n - 1 : n); i++) livres.add(i);
  const rota = [0];
  while (livres.size) {
    const u = rota[rota.length - 1];
    let melhor = -1, dm = Infinity;
    for (const v of livres) if (m[u][v] < dm || (m[u][v] === dm && v < melhor)) { dm = m[u][v]; melhor = v; }
    rota.push(melhor);
    livres.delete(melhor);
  }
  if (fimFixo) rota.push(n - 1);
  return rota;
}

/**
 * 2-opt: inverte troços enquanto isso baixar o custo. Matrizes assimétricas (sentidos únicos) contam o custo
 * verdadeiro do troço invertido. Pára ao fim de `maxVoltas` voltas sem melhoria.
 */
export function doisOpt(m: Matriz, rotaInicial: number[], fimFixo = false, maxVoltas = 50): number[] {
  let rota = [...rotaInicial];
  const n = rota.length;
  if (n < 4) return rota;
  let custo = custoRota(m, rota);
  for (let volta = 0; volta < maxVoltas; volta++) {
    let melhorou = false;
    const ultimo = fimFixo ? n - 2 : n - 1;
    for (let i = 1; i < ultimo; i++) {
      for (let k = i + 1; k <= ultimo; k++) {
        const nova = [...rota.slice(0, i), ...rota.slice(i, k + 1).reverse(), ...rota.slice(k + 1)];
        const c = custoRota(m, nova);
        if (c < custo - 1e-9) { rota = nova; custo = c; melhorou = true; }
      }
    }
    if (!melhorou) break;
  }
  return rota;
}

export type Ordem = { ordem: number[]; custo: number; custoOriginal: number; poupanca: number };

/** Melhor ordem das paragens. O índice 0 é a partida; com `fimFixo`, o último é o destino. */
export function optimizarParagens(m: Matriz, fimFixo = true): Ordem {
  const n = m.length;
  const original = [...Array(n).keys()];
  const custoOriginal = custoRota(m, original);
  if (n <= 3) return { ordem: original, custo: custoOriginal, custoOriginal, poupanca: 0 };
  const rota = doisOpt(m, vizinhoMaisProximo(m, fimFixo), fimFixo);
  const custo = custoRota(m, rota);
  const melhor = custo < custoOriginal ? { ordem: rota, custo } : { ordem: original, custo: custoOriginal };
  return { ...melhor, custoOriginal, poupanca: Math.max(0, custoOriginal - melhor.custo) };
}
