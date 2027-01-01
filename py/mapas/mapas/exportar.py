"""Exporta os dados compactos que a app usa e os vectores de teste partilhados com o TypeScript.

Uso (a partir de py/mapas):
  python3 -m mapas.exportar grafo   --entrada dados/amostra_overpass.json --modo carro --saida /tmp/grafo.json
  python3 -m mapas.exportar perfil  [--amostras amostras.json --classes classes.json] --saida /tmp/perfil.json
  python3 -m mapas.exportar vectores [--saida ../../packages/services/mapas/vectores.json]

O grafo de uma cidade inteira sai de um extracto do Overpass ou de um PBF (ler_pbf, com o pacote osmium) e pode
ser servido à app como ficheiro estático; o telefone também o constrói sozinho ao descarregar um pacote."""
from __future__ import annotations

import argparse
import json
from datetime import datetime
from pathlib import Path

from . import ch, eta, geo, osm, privacidade, rotas, transito, tsp

AQUI = Path(__file__).resolve().parent.parent
AMOSTRA = AQUI / 'dados' / 'amostra_overpass.json'
VECTORES = AQUI.parent.parent / 'packages' / 'services' / 'mapas' / 'vectores.json'


def _r(x: float, casas: int = 3) -> float:
    return round(x, casas)


def vectores() -> dict:
    g_carro = osm.ler_overpass(AMOSTRA, 'carro')
    g_pe = osm.ler_overpass(AMOSTRA, 'pe')
    gc = rotas.Grafo.de_json(g_carro)
    gp = rotas.Grafo.de_json(g_pe)
    c = ch.construir(gc)
    pares = [(0, 15), (15, 0), (3, 12), (12, 3), (5, 10), (1, 14), (7, 8)]
    caminhos = []
    for s, t in pares:
        d = rotas.dijkstra(gc, s, t)
        caminhos.append({'s': s, 't': t, 'custo': None if d is None else _r(d.custo), 'ch': None if d is None else _r(ch.consultar(c, s, t))})
    caminhos_pe = []
    for s, t in pares:
        d = rotas.dijkstra(gp, s, t)
        caminhos_pe.append({'s': s, 't': t, 'custo': None if d is None else _r(d.custo)})

    paragens = [(-8.8383, 13.2344), (-8.9, 13.3), (-8.84, 13.24), (-8.88, 13.28), (-8.85, 13.25), (-8.95, 13.2)]
    m = tsp.matriz_haversine(paragens)
    o = tsp.optimizar_paragens(m, True)
    o_livre = tsp.optimizar_paragens(m, False)

    linha = [(-8.8383, 13.2344), (-8.83838, 13.23455), (-8.839, 13.2351), (-8.841, 13.236)]
    perfil = eta.perfil_por_omissao()
    partida = datetime(2027, 1, 4, 7, 30)  # segunda-feira, hora local
    domingo = datetime(2027, 1, 10, 7, 30)

    traco = [(-8.8121, 13.2301), (-8.8121, 13.2321), (-8.8139, 13.2339), (-8.8161, 13.2341)]
    amostras = [{'troco': 'aaaa0001', 'hora': 8, 'kmh': v, 'chave': f'k{i}'} for i, v in enumerate([20, 25, 30, 35, 40])]
    amostras += [{'troco': 'aaaa0002', 'hora': 8, 'kmh': 50, 'chave': f'k{i}'} for i in range(4)]
    amostras += [{'troco': 'aaaa0001', 'hora': 8, 'kmh': 90, 'chave': 'k0'}]  # repetida: não conta
    return {
        'nota': 'Gerado por py/mapas (python3 -m mapas.exportar vectores). Não editar à mão.',
        'grafoCarro': g_carro,
        'grafoPe': {'nos': len(g_pe['nos']), 'arestas': len(g_pe['arestas'])},
        'caminhos': caminhos,
        'caminhosPe': caminhos_pe,
        'chAtalhos': c.atalhos,
        'tsp': {'pontos': paragens, 'fimFixo': {'ordem': o['ordem'], 'custo': _r(o['custo'], 1)}, 'livre': {'ordem': o_livre['ordem'], 'custo': _r(o_livre['custo'], 1)}},
        'haversine': [{'a': list(a), 'b': list(b), 'm': _r(geo.haversine_m(a, b), 2)} for a, b in [(paragens[0], paragens[1]), (paragens[2], paragens[5])]],
        'polilinha': {'pontos': linha, 'p5': geo.codificar_polilinha(linha, 5), 'p6': geo.codificar_polilinha(linha, 6)},
        'maxspeed': [{'v': v, 'kmh': osm.ler_maxspeed(v)} for v in ['50', '30 mph', '80;60', 'PT:urban', 'AO:urban', 'none', 'walk', '', '250', '12 knots']],
        'fnv1a': [{'s': s, 'h': privacidade.fnv1a(s)} for s in ['', 'a', 'fdaie', 'Luanda, Angola', 'ação']],
        'idTroco': [{'lat': -8.8383, 'lon': 13.2344, 'rumo': r, 'id': privacidade.id_troco(-8.8383, 13.2344, r)} for r in [0, 44, 46, 180, 359]],
        'agregar': transito.agregar(amostras),
        'amostras': amostras,
        'perfil': {'principal8': perfil['classes']['principal']['factores'][8], 'local8': perfil['classes']['local']['factores'][8], 'domingo': perfil['classes']['principal']['factores'][6 * 24 + 10]},
        'eta': {
            'trocos': [[1500, 'principal'], [800, 'local'], [3000, 'autoestrada']],
            'segunda730': _r(eta.eta_por_trocos([(1500, 'principal'), (800, 'local'), (3000, 'autoestrada')], partida, perfil), 2),
            'domingo730': _r(eta.eta_por_trocos([(1500, 'principal'), (800, 'local'), (3000, 'autoestrada')], domingo, perfil), 2),
            'duracao1800Segunda': _r(eta.eta_de_duracao(1800, partida, perfil), 2),
        },
        'traco': traco,
    }


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog='mapas.exportar')
    sub = ap.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('grafo')
    a.add_argument('--entrada', default=str(AMOSTRA))
    a.add_argument('--modo', choices=['carro', 'pe'], default='carro')
    a.add_argument('--saida', required=True)
    b = sub.add_parser('perfil')
    b.add_argument('--amostras')
    b.add_argument('--classes')
    b.add_argument('--regiao', default='Luanda')
    b.add_argument('--saida', required=True)
    v = sub.add_parser('vectores')
    v.add_argument('--saida', default=str(VECTORES))
    x = ap.parse_args(argv)
    if x.cmd == 'grafo':
        entrada = Path(x.entrada)
        g = osm.ler_pbf(entrada, x.modo) if entrada.suffix == '.pbf' else osm.ler_overpass(entrada, x.modo)
        Path(x.saida).write_text(json.dumps(g, separators=(',', ':')), encoding='utf-8')
        print(f"grafo: {len(g['nos'])} nós, {len(g['arestas'])} arestas")
    elif x.cmd == 'perfil':
        if x.amostras and x.classes:
            ag = transito.agregar(json.loads(Path(x.amostras).read_text(encoding='utf-8')))
            p = transito.perfil_medido(ag, json.loads(Path(x.classes).read_text(encoding='utf-8')), x.regiao)
        else:
            p = eta.perfil_por_omissao(x.regiao)
        Path(x.saida).write_text(json.dumps(p, separators=(',', ':')), encoding='utf-8')
        print(f"perfil: fonte {p['fonte']}")
    else:
        Path(x.saida).write_text(json.dumps(vectores(), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        print(f'vectores: {x.saida}')


if __name__ == '__main__':
    main()
