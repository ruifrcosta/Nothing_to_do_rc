"""Ordem das paragens: vizinho mais próximo e 2-opt, igual a packages/services/mapas/tsp.ts."""
from __future__ import annotations

from .geo import haversine_m


def matriz_haversine(pts: list[tuple[float, float]]) -> list[list[float]]:
    return [[haversine_m(a, b) for b in pts] for a in pts]


def custo_rota(m: list[list[float]], rota: list[int]) -> float:
    return sum(m[a][b] for a, b in zip(rota, rota[1:]))


def vizinho_mais_proximo(m: list[list[float]], fim_fixo: bool = False) -> list[int]:
    n = len(m)
    if n <= 2:
        return list(range(n))
    livres = set(range(1, n - 1 if fim_fixo else n))
    rota = [0]
    while livres:
        u = rota[-1]
        v = min(livres, key=lambda x: (m[u][x], x))
        rota.append(v)
        livres.remove(v)
    if fim_fixo:
        rota.append(n - 1)
    return rota


def dois_opt(m: list[list[float]], rota: list[int], fim_fixo: bool = False, max_voltas: int = 50) -> list[int]:
    rota = list(rota)
    n = len(rota)
    if n < 4:
        return rota
    custo = custo_rota(m, rota)
    for _ in range(max_voltas):
        melhorou = False
        ultimo = n - 2 if fim_fixo else n - 1
        for i in range(1, ultimo):
            for k in range(i + 1, ultimo + 1):
                nova = rota[:i] + rota[i:k + 1][::-1] + rota[k + 1:]
                c = custo_rota(m, nova)
                if c < custo - 1e-9:
                    rota, custo, melhorou = nova, c, True
        if not melhorou:
            break
    return rota


def optimizar_paragens(m: list[list[float]], fim_fixo: bool = True) -> dict:
    n = len(m)
    original = list(range(n))
    c0 = custo_rota(m, original)
    if n <= 3:
        return {'ordem': original, 'custo': c0, 'custoOriginal': c0, 'poupanca': 0.0}
    rota = dois_opt(m, vizinho_mais_proximo(m, fim_fixo), fim_fixo)
    c = custo_rota(m, rota)
    if c >= c0:
        rota, c = original, c0
    return {'ordem': rota, 'custo': c, 'custoOriginal': c0, 'poupanca': max(0.0, c0 - c)}
