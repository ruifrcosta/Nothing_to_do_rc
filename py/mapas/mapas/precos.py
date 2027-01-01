"""Preços dos Mapas (Procurar para comprar), igual a packages/services/mapas/precos.ts e a db/neon/015_precos.sql.

- preco_por_base: preço por kg, litro ou unidade;
- sem_atipicos: rejeita |x - mediana| acima de max(3 x 1,4826 x MAD, 20% da mediana), com 3 ou mais valores;
- agregar: só relatos dos últimos 30 dias, ou todos até 180 dias marcados como antigos; mínimo, máximo, mediana;
- ordenar: por preço, distância ou valor (produto mais ida e volta).

Os vectores de teste partilhados saem daqui: python3 -m mapas.exportar precos.
"""
from __future__ import annotations

import math

DIA_MS = 86_400_000
DIAS_RECENTE = 30
DIAS_MAX = 180
K_PRECOS = 3
MAD_K = 3
MAD_ESCALA = 1.4826
TOLERANCIA_MIN = 0.2
KMH_ESTIMADA = 25
FACTOR = {'kg': 1, 'g': 0.001, 'l': 1, 'ml': 0.001, 'un': 1}
CUSTOS_OMISSAO = {'quantidadeBase': 1, 'custoKm': 100, 'valorMinuto': 0}


def arred(x: float, casas: int = 2) -> float:
    """Meio para longe de zero, igual ao TypeScript (Math.floor)."""
    f = 10 ** casas
    s = -1 if x < 0 else 1
    return s * math.floor(abs(x) * f + 0.5) / f


def base_de(u: str) -> str:
    return 'kg' if u in ('kg', 'g') else 'l' if u in ('l', 'ml') else 'un'


def preco_por_base(preco: float, quantidade: float, unidade: str) -> dict | None:
    if not (preco > 0) or not (quantidade > 0) or unidade not in FACTOR:
        return None
    return {'valor': arred(preco / (quantidade * FACTOR[unidade]), 2), 'base': base_de(unidade)}


def mediana(xs: list[float]) -> float:
    if not xs:
        return math.nan
    s = sorted(xs)
    m = len(s) >> 1
    return s[m] if len(s) % 2 else (s[m - 1] + s[m]) / 2


def mad(xs: list[float]) -> float:
    m = mediana(xs)
    return mediana([abs(x - m) for x in xs])


def limite_atipicos(xs: list[float]) -> dict | None:
    if len(xs) < 3:
        return None
    m = mediana(xs)
    return {'m': m, 'limite': max(MAD_K * MAD_ESCALA * mad(xs), TOLERANCIA_MIN * m)}


def _dentro(x: float, lim: dict | None) -> bool:
    return lim is None or abs(x - lim['m']) <= lim['limite'] + 1e-9


def sem_atipicos(xs: list[float]) -> dict:
    lim = limite_atipicos(xs)
    return {'mantidos': [x for x in xs if _dentro(x, lim)], 'rejeitados': [x for x in xs if not _dentro(x, lim)]}


def agregar(relatos: list[dict], agora: int, min_relatores: int = 1) -> dict | None:
    itens = []
    for r in relatos:
        if r.get('fonte') == 'comerciante':
            continue
        p = preco_por_base(r['preco'], r['quantidade'], r['unidade'])
        if not p or r['data'] > agora + 5 * 60_000 or agora - r['data'] > DIAS_MAX * DIA_MS:
            continue
        itens.append({'v': p['valor'], 'base': p['base'], 'data': r['data'], 'autor': r['autor']})
    if not itens:
        return None
    contagem: dict[str, int] = {}
    for i in itens:
        contagem[i['base']] = contagem.get(i['base'], 0) + 1
    base = sorted(contagem.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
    mesma = [i for i in itens if i['base'] == base]
    recentes = [i for i in mesma if agora - i['data'] <= DIAS_RECENTE * DIA_MS]
    usar = recentes or mesma
    # Pessoas distintas contam-se depois de tirar os atípicos, como na vista precos.por_lugar.
    lim = limite_atipicos([i['v'] for i in usar])
    ficam = [i for i in usar if _dentro(i['v'], lim)]
    relatores = len({i['autor'] for i in ficam})
    if relatores < min_relatores:
        return None
    m = [i['v'] for i in ficam]
    return {
        'base': base, 'n': len(m), 'relatores': relatores,
        'min': arred(min(m), 2), 'max': arred(max(m), 2), 'mediana': arred(mediana(m), 2),
        'recente': max(i['data'] for i in ficam), 'antigo': not recentes, 'rejeitados': len(usar) - len(ficam),
    }


def por_lugar(relatos: list[dict], produto: str, agora: int, min_relatores: int = 1) -> dict[str, dict]:
    grupos: dict[str, list[dict]] = {}
    for r in relatos:
        if r['produto'] == produto:
            grupos.setdefault(r['lugar'], []).append(r)
    out = {}
    for lugar, g in grupos.items():
        a = agregar(g, agora, min_relatores)
        if a:
            out[lugar] = a
    return out


def minutos_estimados(dist_m: float, kmh: float = KMH_ESTIMADA) -> float:
    return arred(dist_m / 1000 / kmh * 60, 1)


def custo_total(o: dict, c: dict = CUSTOS_OMISSAO) -> float | None:
    if not o.get('preco'):
        return None
    km = o['distM'] / 1000
    mins = o.get('minutos')
    if mins is None:
        mins = minutos_estimados(o['distM'])
    return arred(o['preco']['mediana'] * c['quantidadeBase'] + 2 * km * c['custoKm'] + 2 * mins * c['valorMinuto'], 2)


def ordenar(ofertas: list[dict], modo: str, c: dict = CUSTOS_OMISSAO) -> list[dict]:
    def chave(o: dict):
        if modo == 'perto':
            k = [o['distM']]
        elif not o.get('preco'):
            k = [2, 0, o['distM']]
        else:
            v = o['preco']['mediana'] if modo == 'barato' else custo_total(o, c)
            k = [1 if o['preco']['antigo'] else 0, v, o['distM']]
        return (k, o['id'])
    return sorted(ofertas, key=chave)
