"""Exporta os dados compactos que a app usa e os vectores de teste partilhados com o TypeScript.

Uso (a partir de py/mapas):
  python3 -m mapas.exportar grafo   --entrada dados/amostra_overpass.json --modo carro --saida /tmp/grafo.json
  python3 -m mapas.exportar perfil  [--amostras amostras.json --classes classes.json] --saida /tmp/perfil.json
  python3 -m mapas.exportar vectores [--saida ../../packages/services/mapas/vectores.json]
  python3 -m mapas.exportar precos   [--saida ../../packages/services/mapas/precos-vectores.json]

O grafo de uma cidade inteira sai de um extracto do Overpass ou de um PBF (ler_pbf, com o pacote osmium) e pode
ser servido à app como ficheiro estático; o telefone também o constrói sozinho ao descarregar um pacote."""
from __future__ import annotations

import argparse
import json
from datetime import datetime
from pathlib import Path

from . import ch, eta, geo, osm, precos, privacidade, rotas, transito, tsp

AQUI = Path(__file__).resolve().parent.parent
AMOSTRA = AQUI / 'dados' / 'amostra_overpass.json'
VECTORES = AQUI.parent.parent / 'packages' / 'services' / 'mapas' / 'vectores.json'
VECTORES_PRECOS = AQUI.parent.parent / 'packages' / 'services' / 'mapas' / 'precos-vectores.json'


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


AGORA = 1_798_761_600_000  # 01/01/2027 00:00 UTC


def _relato(i: int, produto: str, preco: float, qt: float, un: str, lugar: str, dias: float, autor: str, fonte: str = 'comunidade') -> dict:
    return {'id': f'r{i}', 'produto': produto, 'preco': preco, 'quantidade': qt, 'unidade': un, 'lugar': lugar,
            'lat': -8.9, 'lon': 13.2, 'data': int(AGORA - dias * precos.DIA_MS), 'autor': autor, 'fonte': fonte}


def vectores_precos() -> dict:
    """Casos partilhados com precos.ts: normalização, MAD, agregação por lugar e ordenação."""
    rel = [
        # Talho A: carne, 5 pessoas, um erro de zeros a mais (25 000 por kg) e um pedido em gramas.
        _relato(1, 'carne', 2500, 1, 'kg', 'n1', 2, 'a'),
        _relato(2, 'carne', 2800, 1, 'kg', 'n1', 5, 'b'),
        _relato(3, 'carne', 1350, 500, 'g', 'n1', 9, 'c'),
        _relato(4, 'carne', 25000, 1, 'kg', 'n1', 1, 'd'),
        _relato(5, 'carne', 3200, 1, 'kg', 'n1', 20, 'e'),
        _relato(6, 'carne', 2600, 1, 'kg', 'n1', 3, 'a'),
        # Mercado B: só relatos antigos (45 e 100 dias) e um com mais de 180 dias, que não conta.
        _relato(7, 'carne', 2000, 1, 'kg', 'w2', 45, 'f'),
        _relato(8, 'carne', 2200, 1, 'kg', 'w2', 100, 'g'),
        _relato(9, 'carne', 1000, 1, 'kg', 'w2', 200, 'h'),
        # Supermercado C: preço do comerciante (fica de fora da comunidade) e um preço no futuro (fica de fora).
        _relato(10, 'carne', 2400, 1, 'kg', 'n3', 1, 'loja', 'comerciante'),
        _relato(11, 'carne', 2900, 2, 'kg', 'n3', 4, 'i'),
        _relato(12, 'carne', 3000, 1, 'kg', 'n3', -1, 'j'),
        # Arroz em saco de 25 kg e avulso.
        _relato(13, 'arroz', 22000, 25, 'kg', 'n1', 6, 'a'),
        _relato(14, 'arroz', 950, 1, 'kg', 'n1', 7, 'k'),
        _relato(15, 'arroz', 21500, 25, 'kg', 'n1', 8, 'l'),
    ]
    agregados = precos.por_lugar(rel, 'carne', AGORA)
    dist = {'n1': 2400, 'w2': 800, 'n3': 1500, 'n4': 300}
    ofertas = [{'id': k, 'distM': d, 'minutos': None, 'preco': agregados.get(k)} for k, d in sorted(dist.items())]
    custos = {'quantidadeBase': 2, 'custoKm': 150, 'valorMinuto': 10}
    return {
        'nota': 'Gerado por py/mapas (python3 -m mapas.exportar precos). Não editar à mão.',
        'agora': AGORA,
        'arred': [{'x': x, 'c': c, 'r': precos.arred(x, c)} for x, c in [(2.675, 2), (1.005, 2), (2.5, 0), (-2.5, 0), (1234.5678, 1), (0.125, 2)]],
        'porBase': [{'p': p, 'q': q, 'u': u, 'r': precos.preco_por_base(p, q, u)} for p, q, u in [(22000, 25, 'kg'), (1350, 500, 'g'), (1500, 1.5, 'l'), (300, 330, 'ml'), (4500, 12, 'un'), (0, 1, 'kg'), (100, 0, 'kg')]],
        'mediana': [{'xs': xs, 'm': precos.mediana(xs), 'mad': precos.mad(xs)} for xs in [[1, 2, 3], [4, 1, 3, 2], [2500, 2500, 2600], [10, 10, 10, 90]]],
        'atipicos': [{'xs': xs, **precos.sem_atipicos(xs)} for xs in [[2500, 2800, 2700, 25000, 3200, 2600], [2500, 2500, 2600], [100, 110], [1000, 1000, 1000, 1400]]],
        'relatos': rel,
        'porLugar': agregados,
        'arroz': precos.agregar([r for r in rel if r['produto'] == 'arroz'], AGORA),
        'minRelatores': precos.agregar([r for r in rel if r['lugar'] == 'w2'], AGORA, 3),
        'ofertas': ofertas,
        'custos': custos,
        'custoTotal': {o['id']: precos.custo_total(o, custos) for o in ofertas},
        'ordem': {m: [o['id'] for o in precos.ordenar(ofertas, m, custos)] for m in ('barato', 'perto', 'valor')},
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
    pr = sub.add_parser('precos')
    pr.add_argument('--saida', default=str(VECTORES_PRECOS))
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
    elif x.cmd == 'precos':
        Path(x.saida).write_text(json.dumps(vectores_precos(), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        print(f'precos: {x.saida}')
    else:
        Path(x.saida).write_text(json.dumps(vectores(), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        print(f'vectores: {x.saida}')


if __name__ == '__main__':
    main()
