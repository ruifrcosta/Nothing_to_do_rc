"""Hierarquias de contracção (versão simples, para grafos de cidade): ordem dos nós pela diferença de arestas com
actualização preguiçosa, atalhos com busca de testemunhas limitada e consulta bidireccional só a subir. Serve
para pré-processar um grafo no servidor; as distâncias têm de ser iguais às do Dijkstra (testes)."""
from __future__ import annotations

import heapq
import math
from dataclasses import dataclass, field

from .rotas import Grafo


@dataclass
class CH:
    ordem: list[int]                                   # nível de cada nó (0 = contraído primeiro)
    sobe: list[list[tuple[int, float, int]]]          # arestas para nós de nível maior: (para, custo, meio ou -1)
    desce: list[list[tuple[int, float, int]]]         # arestas de entrada vindas de nós de nível maior
    atalhos: int = 0
    meio: dict[tuple[int, int], int] = field(default_factory=dict)


def _testemunha(saida: list[dict[int, float]], s: int, alvo: int, evitar: int, limite: float, max_nos: int = 60) -> bool:
    """Há um caminho de s a alvo sem passar por `evitar` com custo <= limite?"""
    dist = {s: 0.0}
    fila = [(0.0, s)]
    vistos = 0
    while fila and vistos < max_nos:
        d, u = heapq.heappop(fila)
        if d > limite:
            return False
        if u == alvo:
            return True
        vistos += 1
        for v, c in saida[u].items():
            if v == evitar:
                continue
            nd = d + c
            if nd < dist.get(v, math.inf) and nd <= limite:
                dist[v] = nd
                heapq.heappush(fila, (nd, v))
    return False


def construir(g: Grafo) -> CH:
    n = len(g.nos)
    saida: list[dict[int, float]] = [dict() for _ in range(n)]
    entrada: list[dict[int, float]] = [dict() for _ in range(n)]
    for a in range(n):
        for b, c, _m in g.saida[a]:
            if a != b and c < saida[a].get(b, math.inf):
                saida[a][b] = c
                entrada[b][a] = c
    contraido = [False] * n
    meio: dict[tuple[int, int], int] = {}

    def atalhos_de(v: int, aplicar: bool) -> int:
        conta = 0
        ins = [(u, cu) for u, cu in entrada[v].items() if not contraido[u]]
        outs = [(w, cw) for w, cw in saida[v].items() if not contraido[w]]
        for u, cu in ins:
            for w, cw in outs:
                if u == w:
                    continue
                total = cu + cw
                if total >= saida[u].get(w, math.inf):
                    continue
                if _testemunha(saida, u, w, v, total):
                    continue
                conta += 1
                if aplicar:
                    saida[u][w] = total
                    entrada[w][u] = total
                    meio[(u, w)] = v
        return conta

    def prioridade(v: int) -> int:
        grau = sum(1 for u in entrada[v] if not contraido[u]) + sum(1 for w in saida[v] if not contraido[w])
        return atalhos_de(v, False) - grau

    fila = [(prioridade(v), v) for v in range(n)]
    heapq.heapify(fila)
    ordem = [0] * n
    nivel = 0
    total_atalhos = 0
    while fila:
        _, v = heapq.heappop(fila)
        if contraido[v]:
            continue
        nova = prioridade(v)
        if fila and nova > fila[0][0]:
            heapq.heappush(fila, (nova, v))
            continue
        total_atalhos += atalhos_de(v, True)
        contraido[v] = True
        ordem[v] = nivel
        nivel += 1
    sobe: list[list] = [[] for _ in range(n)]
    desce: list[list] = [[] for _ in range(n)]
    for a in range(n):
        for b, c in saida[a].items():
            m = meio.get((a, b), -1)
            if ordem[b] > ordem[a]:
                sobe[a].append((b, c, m))
            else:
                desce[b].append((a, c, m))
    return CH(ordem, sobe, desce, total_atalhos, meio)


def consultar(ch: CH, s: int, t: int) -> float | None:
    """Custo do caminho mais curto de s a t (busca bidireccional nos dois grafos que sobem)."""
    if s == t:
        return 0.0
    dist = [{s: 0.0}, {t: 0.0}]
    filas = [[(0.0, s)], [(0.0, t)]]
    feitos: list[set[int]] = [set(), set()]
    mu = math.inf
    while filas[0] or filas[1]:
        for lado in (0, 1):
            if not filas[lado]:
                continue
            d, u = heapq.heappop(filas[lado])
            if u in feitos[lado] or d > mu:
                continue
            feitos[lado].add(u)
            outro = dist[1 - lado]
            if u in outro:
                mu = min(mu, d + outro[u])
            arestas = ch.sobe[u] if lado == 0 else ch.desce[u]
            for v, c, _m in arestas:
                nd = d + c
                if nd < dist[lado].get(v, math.inf):
                    dist[lado][v] = nd
                    heapq.heappush(filas[lado], (nd, v))
        if (not filas[0] or filas[0][0][0] >= mu) and (not filas[1] or filas[1][0][0] >= mu):
            break
    return None if mu == math.inf else mu
