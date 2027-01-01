/*
 * Rotas no telefone, sem rede: grafo compacto de estradas (lista de adjacência em vectores, como o CSR), Dijkstra,
 * A* com a heurística de haversine e A* bidireccional com potenciais médios (Ikeda e Goldberg). O custo das arestas
 * está em segundos. O grafo vem do pacote sem rede (Overpass, offline.ts) ou do exportador em py/mapas, no mesmo
 * formato (GrafoJson), e os dois lados passam os vectores de vectores.json.
 */
import { haversineM, type LatLon } from './geo';

/** Formato guardado e trocado com o Python: nós em graus e arestas dirigidas (de, para, segundos, metros, classe). */
export type GrafoJson = {
  versao: 1;
  /** [lat, lon] por nó. */
  nos: [number, number][];
  /** [de, para, segundos, metros, classe]. Uma via de dois sentidos tem duas arestas. */
  arestas: [number, number, number, number, string][];
  /** Velocidade máxima do grafo em km/h, para a heurística do A* nunca sobrestimar. */
  vmaxKmh: number;
};

export type Grafo = {
  n: number;
  lat: Float64Array;
  lon: Float64Array;
  /** Arestas de saída do nó i: de inicio[i] a inicio[i+1]-1. */
  inicio: Int32Array;
  para: Int32Array;
  custo: Float64Array;
  metros: Float64Array;
  /** O mesmo para as arestas de entrada (busca para trás). */
  inicioR: Int32Array;
  deR: Int32Array;
  custoR: Float64Array;
  vmaxMs: number;
};

function csr(n: number, pares: { a: number; b: number; c: number; m: number }[]) {
  const inicio = new Int32Array(n + 1);
  for (const e of pares) inicio[e.a + 1]++;
  for (let i = 0; i < n; i++) inicio[i + 1] += inicio[i];
  const pos = inicio.slice(0, n);
  const para = new Int32Array(pares.length), custo = new Float64Array(pares.length), metros = new Float64Array(pares.length);
  for (const e of pares) { const k = pos[e.a]++; para[k] = e.b; custo[k] = e.c; metros[k] = e.m; }
  return { inicio, para, custo, metros };
}

export function construirGrafo(j: GrafoJson): Grafo {
  const n = j.nos.length;
  const lat = new Float64Array(n), lon = new Float64Array(n);
  j.nos.forEach(([a, b], i) => { lat[i] = a; lon[i] = b; });
  const fw = j.arestas.filter(([a, b, c]) => a >= 0 && b >= 0 && a < n && b < n && c >= 0).map(([a, b, c, m]) => ({ a, b, c, m }));
  const f = csr(n, fw);
  const r = csr(n, fw.map((e) => ({ a: e.b, b: e.a, c: e.c, m: e.m })));
  return { n, lat, lon, inicio: f.inicio, para: f.para, custo: f.custo, metros: f.metros, inicioR: r.inicio, deR: r.para, custoR: r.custo, vmaxMs: Math.max(1, j.vmaxKmh) / 3.6 };
}

/** Fila de prioridade (monte binário) de pares nó e chave. */
export class Monte {
  private nos: number[] = [];
  private chaves: number[] = [];
  get tamanho() { return this.nos.length; }
  push(no: number, chave: number) {
    const a = this.nos, k = this.chaves;
    a.push(no); k.push(chave);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [a[p], a[i]] = [a[i], a[p]]; [k[p], k[i]] = [k[i], k[p]];
      i = p;
    }
  }
  topo(): number { return this.chaves.length ? this.chaves[0] : Infinity; }
  pop(): [number, number] | null {
    const a = this.nos, k = this.chaves;
    if (!a.length) return null;
    const r: [number, number] = [a[0], k[0]];
    const ua = a.pop()!, uk = k.pop()!;
    if (a.length) {
      a[0] = ua; k[0] = uk;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, d = l + 1;
        let m = i;
        if (l < a.length && k[l] < k[m]) m = l;
        if (d < a.length && k[d] < k[m]) m = d;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; [k[m], k[i]] = [k[i], k[m]];
        i = m;
      }
    }
    return r;
  }
}

export type Caminho = { custo: number; nos: number[]; metros: number; visitados: number };

function refazer(ant: Int32Array, s: number, t: number): number[] {
  const out: number[] = [];
  for (let v = t; v !== -1; v = ant[v]) { out.push(v); if (v === s) break; }
  return out.reverse();
}

function metrosDe(g: Grafo, nos: number[]): number {
  let m = 0;
  for (let i = 1; i < nos.length; i++) {
    const a = nos[i - 1], b = nos[i];
    let melhor = Infinity, mm = 0;
    for (let k = g.inicio[a]; k < g.inicio[a + 1]; k++) if (g.para[k] === b && g.custo[k] < melhor) { melhor = g.custo[k]; mm = g.metros[k]; }
    m += mm;
  }
  return m;
}

const ll = (g: Grafo, i: number): LatLon => ({ lat: g.lat[i], lon: g.lon[i] });

/** Heurística admissível: tempo em linha recta à velocidade máxima do grafo. */
export const heuristica = (g: Grafo, a: number, b: number) => haversineM(ll(g, a), ll(g, b)) / g.vmaxMs;

/** Dijkstra de s a t (ou A* quando `comHeuristica`). null se não houver caminho. */
export function dijkstra(g: Grafo, s: number, t: number, comHeuristica = false): Caminho | null {
  if (s < 0 || t < 0 || s >= g.n || t >= g.n) return null;
  const dist = new Float64Array(g.n).fill(Infinity);
  const ant = new Int32Array(g.n).fill(-1);
  const feito = new Uint8Array(g.n);
  const h = (v: number) => (comHeuristica ? heuristica(g, v, t) : 0);
  const q = new Monte();
  dist[s] = 0;
  q.push(s, h(s));
  let visitados = 0;
  while (q.tamanho) {
    const [u] = q.pop()!;
    if (feito[u]) continue;
    feito[u] = 1;
    visitados++;
    if (u === t) break;
    for (let k = g.inicio[u]; k < g.inicio[u + 1]; k++) {
      const v = g.para[k], nd = dist[u] + g.custo[k];
      if (nd < dist[v]) { dist[v] = nd; ant[v] = u; q.push(v, nd + h(v)); }
    }
  }
  if (!Number.isFinite(dist[t])) return null;
  const nos = refazer(ant, s, t);
  return { custo: dist[t], nos, metros: metrosDe(g, nos), visitados };
}

export const aEstrela = (g: Grafo, s: number, t: number) => dijkstra(g, s, t, true);

/**
 * A* bidireccional com potenciais médios: p(v) = (h(v,t) - h(s,v)) / 2. A busca para a frente ordena por
 * d(s,v) + p(v) e a de trás por d(v,t) - p(v); pára quando a soma dos dois topos chega ao melhor caminho visto.
 */
export function aEstrelaBidireccional(g: Grafo, s: number, t: number): Caminho | null {
  if (s < 0 || t < 0 || s >= g.n || t >= g.n) return null;
  if (s === t) return { custo: 0, nos: [s], metros: 0, visitados: 1 };
  const p = (v: number) => (heuristica(g, v, t) - heuristica(g, s, v)) / 2;
  const df = new Float64Array(g.n).fill(Infinity), dr = new Float64Array(g.n).fill(Infinity);
  const af = new Int32Array(g.n).fill(-1), ar = new Int32Array(g.n).fill(-1);
  const ff = new Uint8Array(g.n), fr = new Uint8Array(g.n);
  const qf = new Monte(), qr = new Monte();
  df[s] = 0; dr[t] = 0;
  qf.push(s, p(s)); qr.push(t, -p(t));
  let mu = Infinity, meio = -1, visitados = 0;
  while (qf.tamanho && qr.tamanho) {
    if (qf.topo() + qr.topo() >= mu) break;
    const frente = qf.topo() <= qr.topo();
    if (frente) {
      const [u] = qf.pop()!;
      if (ff[u]) continue;
      ff[u] = 1; visitados++;
      for (let k = g.inicio[u]; k < g.inicio[u + 1]; k++) {
        const v = g.para[k], nd = df[u] + g.custo[k];
        if (nd < df[v]) { df[v] = nd; af[v] = u; qf.push(v, nd + p(v)); }
        if (dr[v] < Infinity && nd + dr[v] < mu) { mu = nd + dr[v]; meio = v; }
      }
    } else {
      const [u] = qr.pop()!;
      if (fr[u]) continue;
      fr[u] = 1; visitados++;
      for (let k = g.inicioR[u]; k < g.inicioR[u + 1]; k++) {
        const v = g.deR[k], nd = dr[u] + g.custoR[k];
        if (nd < dr[v]) { dr[v] = nd; ar[v] = u; qr.push(v, nd - p(v)); }
        if (df[v] < Infinity && nd + df[v] < mu) { mu = nd + df[v]; meio = v; }
      }
    }
  }
  if (meio < 0 || !Number.isFinite(mu)) return null;
  const ida = refazer(af, s, meio);
  const volta: number[] = [];
  for (let v = ar[meio]; v !== -1; v = ar[v]) { volta.push(v); if (v === t) break; }
  const nos = [...ida, ...volta];
  return { custo: mu, nos, metros: metrosDe(g, nos), visitados };
}

/**
 * Nó mais próximo de um ponto. Índice em grelha de células de ~500 m, feito uma vez por grafo; procura nas
 * células vizinhas em anéis até encontrar.
 */
export function indiceEspacial(g: Grafo, celulaGraus = 0.005) {
  const mapa = new Map<string, number[]>();
  const chave = (la: number, lo: number) => `${Math.floor(la / celulaGraus)}:${Math.floor(lo / celulaGraus)}`;
  for (let i = 0; i < g.n; i++) {
    if (g.inicio[i + 1] === g.inicio[i] && g.inicioR[i + 1] === g.inicioR[i]) continue;
    const k = chave(g.lat[i], g.lon[i]);
    const l = mapa.get(k);
    if (l) l.push(i); else mapa.set(k, [i]);
  }
  return (p: LatLon, maxAneis = 6): number => {
    const ci = Math.floor(p.lat / celulaGraus), cj = Math.floor(p.lon / celulaGraus);
    let melhor = -1, dm = Infinity;
    for (let r = 0; r <= maxAneis; r++) {
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        for (const i of mapa.get(`${ci + di}:${cj + dj}`) ?? []) {
          const d = haversineM(p, ll(g, i));
          if (d < dm) { dm = d; melhor = i; }
        }
      }
      if (melhor >= 0 && r >= 1) break;
    }
    return melhor;
  };
}

/** Linha [lat, lon] de um caminho, para desenhar no mapa. */
export const linhaDoCaminho = (g: Grafo, c: Caminho): [number, number][] => c.nos.map((i) => [g.lat[i], g.lon[i]]);
