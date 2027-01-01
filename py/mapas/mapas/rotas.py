"""Caminhos mais curtos: Dijkstra, A* com haversine e A* bidireccional com potenciais médios.
Igual a packages/services/mapas/grafo.ts (os testes dos dois lados usam vectores.json)."""
from __future__ import annotations

import heapq
import math
from dataclasses import dataclass

from .geo import haversine_m


@dataclass
class Grafo:
    nos: list[tuple[float, float]]
    saida: list[list[tuple[int, float, float]]]   # (para, segundos, metros)
    entrada: list[list[tuple[int, float]]]        # (de, segundos)
    vmax_ms: float

    @classmethod
    def de_json(cls, j: dict) -> 'Grafo':
        n = len(j['nos'])
        saida: list[list] = [[] for _ in range(n)]
        entrada: list[list] = [[] for _ in range(n)]
        for a, b, c, m, _classe in j['arestas']:
            saida[a].append((b, c, m))
            entrada[b].append((a, c))
        return cls([tuple(x) for x in j['nos']], saida, entrada, max(1.0, j['vmaxKmh']) / 3.6)

    def h(self, a: int, b: int) -> float:
        return haversine_m(self.nos[a], self.nos[b]) / self.vmax_ms


@dataclass
class Caminho:
    custo: float
    nos: list[int]
    visitados: int


def _refazer(ant: dict[int, int], s: int, t: int) -> list[int]:
    out = [t]
    while out[-1] != s:
        out.append(ant[out[-1]])
    return out[::-1]


def dijkstra(g: Grafo, s: int, t: int, heuristica: bool = False) -> Caminho | None:
    dist = {s: 0.0}
    ant: dict[int, int] = {}
    feito: set[int] = set()
    fila = [(g.h(s, t) if heuristica else 0.0, s)]
    while fila:
        _, u = heapq.heappop(fila)
        if u in feito:
            continue
        feito.add(u)
        if u == t:
            return Caminho(dist[t], _refazer(ant, s, t), len(feito))
        for v, c, _m in g.saida[u]:
            nd = dist[u] + c
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                ant[v] = u
                heapq.heappush(fila, (nd + (g.h(v, t) if heuristica else 0.0), v))
    return None


def a_estrela(g: Grafo, s: int, t: int) -> Caminho | None:
    return dijkstra(g, s, t, heuristica=True)


def a_estrela_bidireccional(g: Grafo, s: int, t: int) -> Caminho | None:
    """Potencial p(v) = (h(v,t) - h(s,v)) / 2; frente ordena por d + p, trás por d - p; pára com topo_f + topo_r >= mu."""
    if s == t:
        return Caminho(0.0, [s], 1)

    def p(v: int) -> float:
        return (g.h(v, t) - g.h(s, v)) / 2

    df, dr = {s: 0.0}, {t: 0.0}
    af: dict[int, int] = {}
    ar: dict[int, int] = {}
    ff: set[int] = set()
    fr: set[int] = set()
    qf, qr = [(p(s), s)], [(-p(t), t)]
    mu, meio, visitados = math.inf, -1, 0
    while qf and qr:
        if qf[0][0] + qr[0][0] >= mu:
            break
        if qf[0][0] <= qr[0][0]:
            _, u = heapq.heappop(qf)
            if u in ff:
                continue
            ff.add(u)
            visitados += 1
            for v, c, _m in g.saida[u]:
                nd = df[u] + c
                if nd < df.get(v, math.inf):
                    df[v] = nd
                    af[v] = u
                    heapq.heappush(qf, (nd + p(v), v))
                if v in dr and nd + dr[v] < mu:
                    mu, meio = nd + dr[v], v
        else:
            _, u = heapq.heappop(qr)
            if u in fr:
                continue
            fr.add(u)
            visitados += 1
            for v, c in g.entrada[u]:
                nd = dr[u] + c
                if nd < dr.get(v, math.inf):
                    dr[v] = nd
                    ar[v] = u
                    heapq.heappush(qr, (nd - p(v), v))
                if v in df and nd + df[v] < mu:
                    mu, meio = nd + df[v], v
    if meio < 0:
        return None
    ida = _refazer(af, s, meio)
    volta = []
    v = meio
    while v != t:
        v = ar[v]
        volta.append(v)
    return Caminho(mu, ida + volta, visitados)
