"""Correspondência de um traço GPS com as estradas (HMM e Viterbi, simplificado de Newson e Krumm, 2009).

Estados: projecções de cada leitura nas arestas a menos de `raio_m`. Emissão: normal na distância à estrada
(sigma_m). Transição: exponencial na diferença entre a distância pela estrada e a distância em linha recta
(beta_m). Serve para limpar as amostras da multidão antes de as agregar (no servidor ou em lote)."""
from __future__ import annotations

import heapq
import math
from dataclasses import dataclass

from .geo import haversine_m, projectar
from .rotas import Grafo


@dataclass
class Candidato:
    a: int
    b: int
    t: float
    dist_m: float
    comprimento_m: float


def _candidatos(g: Grafo, p: tuple[float, float], raio_m: float) -> list[Candidato]:
    out = []
    for a, arestas in enumerate(g.saida):
        for b, _c, m in arestas:
            # Filtro rápido pela caixa antes de projectar.
            la = (g.nos[a][0], g.nos[b][0])
            lo = (g.nos[a][1], g.nos[b][1])
            marg = raio_m / 111_000
            if not (min(la) - marg <= p[0] <= max(la) + marg and min(lo) - marg <= p[1] <= max(lo) + marg * 1.02):
                continue
            d, t = projectar(p, g.nos[a], g.nos[b])
            if d <= raio_m:
                out.append(Candidato(a, b, t, d, m))
    return out


def _metros_entre(g: Grafo, s: int, t: int, limite: float, cache: dict) -> float:
    if s == t:
        return 0.0
    if (s, t) in cache:
        return cache[(s, t)]
    dist = {s: 0.0}
    fila = [(0.0, s)]
    res = math.inf
    while fila:
        d, u = heapq.heappop(fila)
        if d > limite:
            break
        if u == t:
            res = d
            break
        if d > dist.get(u, math.inf):
            continue
        for v, _c, m in g.saida[u]:
            nd = d + m
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                heapq.heappush(fila, (nd, v))
    cache[(s, t)] = res
    return res


def _por_estrada(g: Grafo, x: Candidato, y: Candidato, limite: float, cache: dict) -> float:
    if x.a == y.a and x.b == y.b and y.t >= x.t:
        return (y.t - x.t) * x.comprimento_m
    meio = _metros_entre(g, x.b, y.a, limite, cache)
    return (1 - x.t) * x.comprimento_m + meio + y.t * y.comprimento_m


def corresponder(g: Grafo, traco: list[tuple[float, float]], raio_m: float = 50, sigma_m: float = 10, beta_m: float = 5) -> list[Candidato | None]:
    """Melhor candidato por leitura (None onde não há estrada perto). Quebras do traço recomeçam a cadeia."""
    cands = [_candidatos(g, p, raio_m) for p in traco]
    resultado: list[Candidato | None] = [None] * len(traco)
    cache: dict = {}
    i = 0
    while i < len(traco):
        if not cands[i]:
            i += 1
            continue
        # Cadeia de Viterbi a partir de i, até uma leitura sem candidatos ou sem transição possível.
        inicio = i
        pont = [[-(c.dist_m / sigma_m) ** 2 / 2 for c in cands[i]]]
        atras: list[list[int]] = [[-1] * len(cands[i])]
        j = i + 1
        while j < len(traco) and cands[j]:
            recta = haversine_m(traco[j - 1], traco[j])
            linha, volta = [], []
            for y in cands[j]:
                emissao = -(y.dist_m / sigma_m) ** 2 / 2
                melhor, arg = -math.inf, -1
                for k, x in enumerate(cands[j - 1]):
                    if pont[-1][k] == -math.inf:
                        continue
                    estrada = _por_estrada(g, x, y, recta * 4 + 200, cache)
                    if estrada == math.inf:
                        continue
                    v = pont[-1][k] - abs(estrada - recta) / beta_m
                    if v > melhor:
                        melhor, arg = v, k
                linha.append(melhor + emissao if arg >= 0 else -math.inf)
                volta.append(arg)
            if all(v == -math.inf for v in linha):
                break
            pont.append(linha)
            atras.append(volta)
            j += 1
        k = max(range(len(pont[-1])), key=lambda x: pont[-1][x])
        for passo in range(len(pont) - 1, -1, -1):
            resultado[inicio + passo] = cands[inicio + passo][k]
            k = atras[passo][k]
        i = inicio + len(pont)
    return resultado
