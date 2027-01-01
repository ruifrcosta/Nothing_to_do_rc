"""Testes dos algoritmos dos Mapas. Correr em py/mapas: python3 -m unittest discover -s testes (ou pytest)."""
import itertools
import json
import math
import random
import unittest
from datetime import datetime
from pathlib import Path

from mapas import ch, eta, exportar, geo, mapmatch, osm, privacidade, rotas, transito, tsp

AMOSTRA = Path(__file__).resolve().parent.parent / 'dados' / 'amostra_overpass.json'


def grafo_aleatorio(n: int, semente: int) -> rotas.Grafo:
    r = random.Random(semente)
    nos = [[-8.8 - r.random() * 0.1, 13.2 + r.random() * 0.1] for _ in range(n)]
    arestas = []
    for a in range(n):
        for b in r.sample(range(n), 3):
            if a != b:
                m = geo.haversine_m(nos[a], nos[b])
                arestas.append([a, b, round(m / (r.choice([30, 45, 60, 90]) / 3.6), 2), round(m, 1), 'local'])
    return rotas.Grafo.de_json({'versao': 1, 'nos': nos, 'arestas': arestas, 'vmaxKmh': 90})


class Geo(unittest.TestCase):
    def test_haversine_conhecido(self):
        # Luanda a Benguela: cerca de 400 km em linha recta.
        self.assertAlmostEqual(geo.haversine_m((-8.8383, 13.2344), (-12.5763, 13.4055)) / 1000, 415.9, delta=2)

    def test_polilinha_ida_e_volta(self):
        pts = [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)]
        self.assertEqual(geo.codificar_polilinha(pts), '_p~iF~ps|U_ulLnnqC_mqNvxq`@')
        self.assertEqual(geo.descodificar_polilinha('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), pts)


class Grafos(unittest.TestCase):
    def setUp(self):
        self.g = rotas.Grafo.de_json(osm.ler_overpass(AMOSTRA, 'carro'))

    def test_construcao(self):
        j = osm.ler_overpass(AMOSTRA, 'carro')
        self.assertEqual(len(j['nos']), 16)
        # Sentido único: a Avenida 2 só tem arestas a descer (do nó da linha i para a i+1).
        self.assertGreater(j['vmaxKmh'], 60)
        pe = osm.ler_overpass(AMOSTRA, 'pe')
        self.assertGreater(len(pe['arestas']), len(j['arestas']))

    def test_sentido_unico(self):
        self.assertEqual(osm.sentido({'oneway': 'yes'}, 'carro'), 1)
        self.assertEqual(osm.sentido({'oneway': '-1'}, 'carro'), -1)
        self.assertEqual(osm.sentido({'junction': 'roundabout'}, 'carro'), 1)
        self.assertEqual(osm.sentido({'oneway': 'yes'}, 'pe'), 0)

    def test_tres_algoritmos_concordam(self):
        for g in [self.g, grafo_aleatorio(120, 1), grafo_aleatorio(200, 7)]:
            n = len(g.nos)
            for s, t in itertools.islice(itertools.product(range(0, n, 7), range(3, n, 11)), 60):
                d = rotas.dijkstra(g, s, t)
                a = rotas.a_estrela(g, s, t)
                b = rotas.a_estrela_bidireccional(g, s, t)
                if d is None:
                    self.assertIsNone(a)
                    self.assertIsNone(b)
                    continue
                self.assertAlmostEqual(d.custo, a.custo, places=6)
                self.assertAlmostEqual(d.custo, b.custo, places=6)
                self.assertEqual(b.nos[0], s)
                self.assertEqual(b.nos[-1], t)

    def test_a_estrela_visita_menos(self):
        g = grafo_aleatorio(300, 3)
        tot_d = tot_a = 0
        for s, t in [(0, 299), (10, 250), (42, 7)]:
            d, a = rotas.dijkstra(g, s, t), rotas.a_estrela(g, s, t)
            if d:
                tot_d += d.visitados
                tot_a += a.visitados
        self.assertLessEqual(tot_a, tot_d)

    def test_contraccao_igual_ao_dijkstra(self):
        for g in [self.g, grafo_aleatorio(150, 5)]:
            c = ch.construir(g)
            n = len(g.nos)
            for s in range(0, n, 9):
                for t in range(1, n, 13):
                    d = rotas.dijkstra(g, s, t)
                    q = ch.consultar(c, s, t)
                    if d is None:
                        self.assertIsNone(q)
                    else:
                        self.assertAlmostEqual(d.custo, q, places=6)


class Paragens(unittest.TestCase):
    def test_tsp_nao_piora_e_fixa_pontas(self):
        r = random.Random(11)
        for _ in range(20):
            pts = [(-8.8 - r.random() * 0.2, 13.2 + r.random() * 0.2) for _ in range(8)]
            m = tsp.matriz_haversine(pts)
            o = tsp.optimizar_paragens(m, True)
            self.assertLessEqual(o['custo'], o['custoOriginal'] + 1e-6)
            self.assertEqual(o['ordem'][0], 0)
            self.assertEqual(o['ordem'][-1], 7)
            self.assertEqual(sorted(o['ordem']), list(range(8)))

    def test_2opt_desfaz_cruzamento(self):
        quadrado = [(0, 0), (0, 0.01), (0.01, 0), (0.01, 0.01)]
        m = tsp.matriz_haversine(quadrado)
        rota = tsp.dois_opt(m, [0, 3, 1, 2], False)
        self.assertLess(tsp.custo_rota(m, rota), tsp.custo_rota(m, [0, 3, 1, 2]))


class Tempo(unittest.TestCase):
    def test_hora_de_ponta_demora_mais(self):
        p = eta.perfil_por_omissao()
        trocos = [(5000, 'principal')]
        ponta = eta.eta_por_trocos(trocos, datetime(2027, 1, 4, 7, 30), p)
        noite = eta.eta_por_trocos(trocos, datetime(2027, 1, 4, 2, 0), p)
        self.assertAlmostEqual(noite, 300, delta=0.5)
        self.assertGreater(ponta, noite * 1.8)

    def test_duracao_atravessa_horas(self):
        p = eta.perfil_por_omissao()
        self.assertAlmostEqual(eta.eta_de_duracao(3600, datetime(2027, 1, 4, 2, 0), p), 3600, delta=1)
        self.assertGreater(eta.eta_de_duracao(3600, datetime(2027, 1, 4, 7, 0), p), 3600 * 1.5)

    def test_perfil_tem_168_horas(self):
        p = eta.perfil_por_omissao()
        for c in eta.CLASSES:
            self.assertEqual(len(p['classes'][c]['factores']), 168)
        self.assertEqual(p['fonte'], 'omissao')


class Privacidade(unittest.TestCase):
    def test_fnv1a_conhecido(self):
        self.assertEqual(privacidade.fnv1a(''), '811c9dc5')
        self.assertEqual(privacidade.fnv1a('a'), 'e40c292c')

    def test_k_anonimato(self):
        am = [{'troco': 't1', 'hora': 8, 'kmh': 20 + i, 'chave': f'c{i}'} for i in range(4)]
        self.assertEqual(transito.agregar(am), [])
        am.append({'troco': 't1', 'hora': 8, 'kmh': 40, 'chave': 'c9'})
        ag = transito.agregar(am)
        self.assertEqual(ag[0]['contribuicoes'], 5)
        self.assertEqual(ag[0]['kmhMediana'], 22)

    def test_perfil_medido(self):
        ag = [{'troco': f't{i}', 'hora': 8, 'kmhMediana': 18, 'contribuicoes': 5} for i in range(3)]
        p = transito.perfil_medido(ag, {f't{i}': 'principal' for i in range(3)})
        self.assertEqual(p['fonte'], 'multidao')
        self.assertEqual(p['classes']['principal']['factores'][8], 0.3)


class Correspondencia(unittest.TestCase):
    def test_traco_fica_nas_estradas(self):
        g = rotas.Grafo.de_json(osm.ler_overpass(AMOSTRA, 'carro'))
        traco = [(-8.8121, 13.2301), (-8.8121, 13.2321), (-8.8139, 13.2339), (-8.8161, 13.2341)]
        r = mapmatch.corresponder(g, traco)
        self.assertTrue(all(c is not None for c in r))
        self.assertTrue(all(c.dist_m < 20 for c in r))

    def test_ponto_longe_fica_sem_estrada(self):
        g = rotas.Grafo.de_json(osm.ler_overpass(AMOSTRA, 'carro'))
        r = mapmatch.corresponder(g, [(-8.9, 13.5)])
        self.assertEqual(r, [None])


class Vectores(unittest.TestCase):
    def test_ficheiro_partilhado_actualizado(self):
        guardado = json.loads(exportar.VECTORES.read_text(encoding='utf-8'))
        self.assertEqual(guardado, json.loads(json.dumps(exportar.vectores(), ensure_ascii=False)),
                         'vectores.json desactualizado: correr python3 -m mapas.exportar vectores')


if __name__ == '__main__':
    unittest.main()
