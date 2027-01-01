"""Testes dos preços (Procurar para comprar). Os mesmos vectores correm no jest (__tests__/mapas-comprar.test.ts)."""
import json
import unittest
from pathlib import Path

from mapas import exportar, precos

VECTORES = Path(__file__).resolve().parents[3] / 'packages' / 'services' / 'mapas' / 'precos-vectores.json'
AGORA = exportar.AGORA


class Precos(unittest.TestCase):
    def test_vectores_actualizados(self):
        # O ficheiro partilhado com o TypeScript tem de ser o que este código gera.
        gravado = json.loads(VECTORES.read_text(encoding='utf-8'))
        self.assertEqual(gravado, json.loads(json.dumps(exportar.vectores_precos(), ensure_ascii=False)))

    def test_normalizacao(self):
        self.assertEqual(precos.preco_por_base(22000, 25, 'kg'), {'valor': 880.0, 'base': 'kg'})
        self.assertEqual(precos.preco_por_base(1350, 500, 'g'), {'valor': 2700.0, 'base': 'kg'})
        self.assertEqual(precos.preco_por_base(300, 330, 'ml')['base'], 'l')
        self.assertIsNone(precos.preco_por_base(0, 1, 'kg'))
        self.assertIsNone(precos.preco_por_base(10, 1, 'saco'))

    def test_mad_rejeita_zeros_a_mais(self):
        s = precos.sem_atipicos([2500, 2800, 2700, 25000, 3200, 2600])
        self.assertEqual(s['rejeitados'], [25000])
        # Poucos valores: nada se rejeita.
        self.assertEqual(precos.sem_atipicos([100, 100000])['rejeitados'], [])
        # MAD zero: a tolerância mínima de 20% deixa passar um valor perto.
        self.assertEqual(precos.sem_atipicos([2500, 2500, 2600])['rejeitados'], [])

    def test_recentes_e_antigos(self):
        r = lambda dias, v, autor: {'produto': 'pao', 'preco': v, 'quantidade': 1, 'unidade': 'un', 'lugar': 'n1', 'data': AGORA - dias * precos.DIA_MS, 'autor': autor, 'fonte': 'comunidade'}
        a = precos.agregar([r(2, 100, 'a'), r(50, 60, 'b')], AGORA)
        self.assertEqual((a['min'], a['max'], a['antigo']), (100, 100, False))
        b = precos.agregar([r(40, 90, 'a'), r(50, 60, 'b')], AGORA)
        self.assertTrue(b['antigo'])
        self.assertIsNone(precos.agregar([r(200, 90, 'a')], AGORA))
        self.assertIsNone(precos.agregar([r(1, 90, 'a'), r(2, 95, 'a')], AGORA, 2))

    def test_ordem_por_valor(self):
        v = exportar.vectores_precos()
        self.assertEqual(v['ordem']['perto'][0], 'n4')
        self.assertEqual(v['ordem']['barato'][-1], 'n4')  # sem preço fica no fim
        self.assertEqual(v['ordem']['barato'].index('w2'), 2)  # antigo depois dos recentes


if __name__ == '__main__':
    unittest.main()
