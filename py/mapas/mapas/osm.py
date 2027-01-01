"""Grafo de estradas a partir de um extracto do OpenStreetMap (JSON do Overpass ou PBF com o pacote osmium).

O formato de saída (GrafoJson) é o mesmo que a app lê em packages/services/mapas/grafo.ts e que
packages/services/mapas/grafoOsm.ts constrói no telefone: as duas construções dão o mesmo grafo para a mesma
entrada (vectores.json)."""
from __future__ import annotations

import json
import re
from pathlib import Path

from .geo import haversine_m

VIAS_CARRO = {
    'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
    'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service', 'track',
}
VIAS_PE = (VIAS_CARRO - {'motorway', 'motorway_link'}) | {'footway', 'path', 'pedestrian', 'steps', 'cycleway'}

LIVRE_KMH = {'autoestrada': 90, 'principal': 60, 'secundaria': 45, 'local': 30, 'servico': 15}
VELOCIDADE_PE_KMH = 5

ZONAS = {
    'PT:urban': 50, 'PT:rural': 90, 'PT:trunk': 100, 'PT:motorway': 120, 'BR:urban': 60, 'BR:rural': 80,
    'ZA:urban': 60, 'ZA:rural': 100, 'ZA:motorway': 120, 'NA:urban': 60, 'NA:rural': 100,
}


def classe_de_highway(h: str | None) -> str:
    v = re.sub(r'_link$', '', h or '')
    if v in ('motorway', 'trunk'):
        return 'autoestrada'
    if v == 'primary':
        return 'principal'
    if v in ('secondary', 'tertiary'):
        return 'secundaria'
    if v in ('service', 'track', 'path'):
        return 'servico'
    return 'local'


def ler_maxspeed(v: str | None) -> int | None:
    """Igual a lerMaxspeed de velocidade.ts: números, mph, nós e zonas com valor conhecido."""
    s = (v or '').strip()
    if not s:
        return None
    primeiro = s.split(';')[0].strip()
    m = re.fullmatch(r'(\d+(?:\.\d+)?)\s*(mph|km/h|kmh|knots)?', primeiro, re.I)
    if m:
        n = float(m.group(1))
        u = (m.group(2) or '').lower()
        if u == 'mph':
            n *= 1.609344
        elif u == 'knots':
            n *= 1.852
        n = int(n + 0.5)
        return n if 0 < n <= 200 else None
    return ZONAS.get(primeiro)


def sentido(tags: dict, modo: str) -> int:
    """1 só para a frente, -1 só para trás, 0 nos dois sentidos."""
    if modo == 'pe':
        return 0
    o = tags.get('oneway', '')
    if o in ('yes', '1', 'true'):
        return 1
    if o == '-1':
        return -1
    if o == 'no':
        return 0
    if tags.get('highway') in ('motorway', 'motorway_link') or tags.get('junction') in ('roundabout', 'circular'):
        return 1
    return 0


def grafo_de_elementos(elementos: list[dict], modo: str = 'carro') -> dict:
    """GrafoJson a partir de elementos do Overpass (out body com nós, ou out geom não suportado)."""
    vias = VIAS_CARRO if modo == 'carro' else VIAS_PE
    coords = {e['id']: (e['lat'], e['lon']) for e in elementos if e.get('type') == 'node' and 'lat' in e}
    indice: dict[int, int] = {}
    nos: list[list[float]] = []
    arestas: list[list] = []
    vmax = VELOCIDADE_PE_KMH

    def no(osm_id: int) -> int:
        if osm_id not in indice:
            indice[osm_id] = len(nos)
            la, lo = coords[osm_id]
            nos.append([la, lo])
        return indice[osm_id]

    for w in elementos:
        if w.get('type') != 'way':
            continue
        t = w.get('tags') or {}
        h = t.get('highway')
        if h not in vias or t.get('access') in ('no', 'private') or (modo == 'carro' and t.get('motor_vehicle') == 'no'):
            continue
        ids = [n for n in w.get('nodes', []) if n in coords]
        if len(ids) < 2:
            continue
        classe = classe_de_highway(h)
        kmh = VELOCIDADE_PE_KMH if modo == 'pe' else (ler_maxspeed(t.get('maxspeed')) or LIVRE_KMH[classe])
        vmax = max(vmax, kmh)
        s = sentido(t, modo)
        for a, b in zip(ids, ids[1:]):
            ia, ib = no(a), no(b)
            m = haversine_m(coords[a], coords[b])
            seg = round(m / (kmh / 3.6), 2)
            m = round(m, 1)
            if s >= 0:
                arestas.append([ia, ib, seg, m, classe])
            if s <= 0:
                arestas.append([ib, ia, seg, m, classe])
    return {'versao': 1, 'nos': nos, 'arestas': arestas, 'vmaxKmh': vmax}


def ler_overpass(caminho: str | Path, modo: str = 'carro') -> dict:
    return grafo_de_elementos(json.loads(Path(caminho).read_text(encoding='utf-8'))['elements'], modo)


def ler_pbf(caminho: str | Path, modo: str = 'carro') -> dict:  # pragma: no cover (precisa do osmium)
    """Extracto PBF (por exemplo da Geofabrik) com o pacote osmium, convertido para os mesmos elementos."""
    import osmium  # type: ignore

    elementos: list[dict] = []

    class Leitor(osmium.SimpleHandler):
        def node(self, n):
            elementos.append({'type': 'node', 'id': n.id, 'lat': n.location.lat, 'lon': n.location.lon})

        def way(self, w):
            if 'highway' in w.tags:
                elementos.append({'type': 'way', 'id': w.id, 'nodes': [x.ref for x in w.nodes], 'tags': dict(w.tags)})

    Leitor().apply_file(str(caminho))
    return grafo_de_elementos(elementos, modo)
