"""Identificadores de troço sem identidade, igual a packages/services/mapas/multidao.ts."""
from __future__ import annotations

import math

SAL = 'fdaie-mapas-v1'
K_ANONIMATO = 5


def fnv1a(s: str) -> str:
    """FNV-1a de 32 bits sobre as unidades UTF-16 do texto (como charCodeAt no JavaScript)."""
    h = 0x811C9DC5
    dados = s.encode('utf-16-le')
    for i in range(0, len(dados), 2):
        h ^= dados[i] | (dados[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f'{h:08x}'


def sector(graus: float) -> int:
    # Math.round do JavaScript: meio arredonda para cima.
    return int(math.floor((((graus % 360) + 360) % 360) / 45 + 0.5)) % 8


def id_troco(lat: float, lon: float, rumo_graus: float) -> str:
    i = math.floor(lat / 0.00025)
    j = math.floor(lon / 0.00025)
    return fnv1a(f'{SAL}|{i}|{j}|{sector(rumo_graus)}')
