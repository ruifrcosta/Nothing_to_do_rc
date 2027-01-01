"""Trânsito a partir das amostras anónimas da multidão, com k-anonimato.

- agregar: mediana por troço e hora da semana, só com K_ANONIMATO contribuições distintas ou mais (igual a
  agregar() de multidao.ts e à vista mapas.transito do SQL);
- perfil_medido: perfil de velocidade por classe e hora (formato de eta.ts) a partir dos agregados, a cair no
  perfil por omissão onde não há dados suficientes.
"""
from __future__ import annotations

import statistics

from .eta import CLASSES, perfil_por_omissao
from .privacidade import K_ANONIMATO


def agregar(amostras: list[dict], k: int = K_ANONIMATO) -> list[dict]:
    grupos: dict[tuple[str, int], dict] = {}
    for a in amostras:
        g = grupos.setdefault((a['troco'], int(a['hora'])), {'chaves': set(), 'v': []})
        if a['chave'] not in g['chaves']:
            g['chaves'].add(a['chave'])
            g['v'].append(a['kmh'])
    out = []
    for (troco, hora), g in sorted(grupos.items()):
        if len(g['chaves']) < k:
            continue
        out.append({'troco': troco, 'hora': hora, 'kmhMediana': statistics.median(g['v']), 'contribuicoes': len(g['chaves'])})
    return out


def perfil_medido(agregados: list[dict], classe_de_troco: dict[str, str], regiao: str = 'Luanda', min_trocos: int = 3) -> dict:
    """Factor por classe e hora = mediana(velocidade medida) / velocidade livre da classe, limitado a 0,05 a 1,2."""
    base = perfil_por_omissao(regiao)
    por: dict[tuple[str, int], list[float]] = {}
    for a in agregados:
        c = classe_de_troco.get(a['troco'])
        if c in CLASSES:
            por.setdefault((c, a['hora']), []).append(a['kmhMediana'])
    usado = False
    for c in CLASSES:
        livre = base['classes'][c]['livreKmh']
        for h in range(168):
            v = por.get((c, h), [])
            if len(v) >= min_trocos:
                base['classes'][c]['factores'][h] = round(max(0.05, min(1.2, statistics.median(v) / livre)), 3)
                usado = True
    if usado:
        base['fonte'] = 'multidao'
    return base
