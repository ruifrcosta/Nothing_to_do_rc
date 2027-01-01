"""Perfis de velocidade por classe de estrada e hora da semana, igual a packages/services/mapas/eta.ts."""
from __future__ import annotations

from datetime import datetime, timedelta

CLASSES = ['autoestrada', 'principal', 'secundaria', 'local', 'servico']
LIVRE = {'autoestrada': 90, 'principal': 60, 'secundaria': 45, 'local': 30, 'servico': 15}
SENSIBILIDADE = {'autoestrada': 1, 'principal': 1, 'secundaria': 0.8, 'local': 0.5, 'servico': 0.2}
UTIL = [1, 1, 1, 1, 1, 0.9, 0.65, 0.5, 0.5, 0.65, 0.8, 0.8, 0.75, 0.75, 0.8, 0.75, 0.6, 0.5, 0.5, 0.6, 0.8, 0.9, 0.95, 1]
SABADO = [1, 1, 1, 1, 1, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.75, 0.75, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.85, 0.9, 0.9, 0.95, 1]
DOMINGO = [1, 1, 1, 1, 1, 1, 1, 0.95, 0.95, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.95, 0.95, 1, 1]


def _arred(x: float) -> float:
    # Igual a Math.round(x * 1000) / 1000 do JavaScript (meio arredonda para cima).
    import math
    return math.floor(x * 1000 + 0.5) / 1000


def perfil_por_omissao(regiao: str = 'Luanda') -> dict:
    """Estimativa escrita à mão (sem medições): horas de ponta das 6 às 9 e das 16 às 19 nos dias úteis."""
    dias = [UTIL] * 5 + [SABADO, DOMINGO]
    classes = {}
    for c in CLASSES:
        s = SENSIBILIDADE[c]
        classes[c] = {'livreKmh': LIVRE[c], 'factores': [_arred(1 - (1 - f) * s) for d in dias for f in d]}
    return {'versao': 1, 'fonte': 'omissao', 'regiao': regiao, 'classes': classes}


def hora_semana(d: datetime) -> int:
    """Segunda às 0 h é 0, domingo às 23 h é 167."""
    return d.weekday() * 24 + d.hour


def eta_por_trocos(trocos: list[tuple[float, str]], partida: datetime, perfil: dict) -> float:
    t = partida
    for metros, classe in trocos:
        k = perfil['classes'].get(classe, perfil['classes']['local'])
        v = k['livreKmh'] * k['factores'][hora_semana(t)] / 3.6
        t = t + timedelta(seconds=metros / max(0.5, v))
    return (t - partida).total_seconds()


def eta_de_duracao(livre_s: float, partida: datetime, perfil: dict, classe: str = 'principal') -> float:
    k = perfil['classes'].get(classe, perfil['classes']['principal'])
    resta, t = max(0.0, livre_s), partida
    for _ in range(24 * 14):
        if resta <= 1e-6:
            break
        fim_hora = t.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
        f = max(0.05, k['factores'][hora_semana(t)])
        gasto = (fim_hora - t).total_seconds() * f
        if gasto >= resta:
            t = t + timedelta(seconds=resta / f)
            resta = 0
        else:
            resta -= gasto
            t = fim_hora
    return (t - partida).total_seconds()
