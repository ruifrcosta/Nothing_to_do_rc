#!/usr/bin/env python3
"""Prepara a letra FDAIE para as imagens do README: subconjuntos WOFF2 (embutidos nos SVG) e larguras dos caracteres.

Lê assets/fonts/Propria-*.ttf (a letra FDAIE, SIL OFL 1.1) e escreve em scripts/readme/fontes:
  fdaie-<papel>.woff2 e larguras.json. Precisa de fontTools e brotli (num venv em /tmp):
  /tmp/fvenv/bin/pip install fonttools brotli && /tmp/fvenv/bin/python scripts/readme/fontes.py
Depois: python3 scripts/readme/gerar.py .github/readme (sem dependências).
"""
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]
PAPEIS = {'d': 'Propria-Display', 'i': 'Propria-Italic', 't': 'Propria-Regular', 'b': 'Propria-Bold', 'm': 'Propria-Mono'}
CHARS = [chr(c) for c in list(range(0x20, 0x7F)) + list(range(0xA0, 0x100))] + ['’', '‘', '“', '”', '…', '€', '→', '×']


def main():
    saida = AQUI / 'fontes'
    saida.mkdir(exist_ok=True)
    larguras = {}
    for k, nome in PAPEIS.items():
        origem = RAIZ / 'assets' / 'fonts' / f'{nome}.ttf'
        f = TTFont(origem)
        cmap, hmtx, upm = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm
        larguras[k] = {ch: round(hmtx[cmap[ord(ch)]][0] / upm, 4) for ch in CHARS if ord(ch) in cmap}
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = ['kern', 'liga', 'ccmp', 'locl', 'mark', 'mkmk']
        opts.name_IDs = ['*']
        opts.hinting = True
        sub = subset.Subsetter(opts)
        sub.populate(text=''.join(CHARS))
        sub.subset(f)
        f.flavor = 'woff2'
        f.save(saida / f'fdaie-{k}.woff2')
        print(f'fdaie-{k}.woff2: {(saida / f"fdaie-{k}.woff2").stat().st_size // 1024} KB')
    (saida / 'larguras.json').write_text(json.dumps(larguras, ensure_ascii=False, sort_keys=True), encoding='utf-8')


if __name__ == '__main__':
    main()
