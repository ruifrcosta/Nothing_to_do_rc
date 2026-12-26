"""Gera os ícones das apps do NOTHING em matriz de pontos 7x7.
Cada ícone tem duas camadas brancas: <id>.png (pontos) e <id>-o.png (ponto de destaque).
Na app, as camadas são pintadas com as cores do tema (tintColor)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

ICONES = {
    'assistant': ['..xxx..', '.x...x.', 'x.....x', 'x..o..x', 'x.....x', '.x...x.', '..xxx..'],
    'audio':     ['..xxxxx', '..x...x', '..x...x', '..x...x', 'xxx.xxx', 'xxx.xxo', '.......'],
    'music':     ['x.....x', '.x...x.', '..x.x..', '...o...', '...x...', '...x...', '..xxx..'],
    'streaming': ['x......', 'xxx....', 'xxxxx..', 'xxxxxxo', 'xxxxx..', 'xxx....', 'x......'],
    'workout':   ['.......', 'x.....x', 'xx...xx', 'xxxoxxx', 'xx...xx', 'x.....x', '.......'],
    'reading':   ['xx...xx', 'x.x.x.x', 'x..x..x', 'x..o..x', 'x..x..x', 'x.x.x.x', 'xx...xx'],
    'bible':     ['...o...', '...x...', 'xxxxxxx', '...x...', '...x...', '...x...', '...x...'],
    'maps':      ['..xxx..', '.x...x.', '.x.o.x.', '.x...x.', '..x.x..', '..x.x..', '...x...'],
    'news':      ['xxxxxxo', '.......', 'xxx.xxx', 'xxx.xxx', '.......', 'xxxxxxx', 'xxxx...'],
    'motivation':['...x...', '.x.x.x.', '..xxx..', 'xxxoxxx', '..xxx..', '.x.x.x.', '...x...'],
    'chat':      ['xxxxxxx', 'x.....x', 'x.xox.x', 'x.....x', 'xxxxxxx', '.xx....', '.x.....'],
    'ponto':     ['x.x.x.x', '.......', 'x.x.x.x', '.......', 'x.x.o.x', '.......', 'x.x.x.x'],
    'browser':   ['..xxx..', '.x.x.x.', 'x..x..x', 'xxxoxxx', 'x..x..x', '.x.x.x.', '..xxx..'],
    'calendar':  ['.x...x.', 'xxxxxxx', 'x.....x', 'x.x.x.x', 'x.x.o.x', 'x.....x', 'xxxxxxx'],
    'mail':      ['xxxxxxx', 'xx...xx', 'x.x.x.x', 'x..o..x', 'x.....x', 'x.....x', 'xxxxxxx'],
    'catalog':   ['xx.xx.x', 'xx.xx..', '.......', 'xx.xx.x', 'xx.xo..', '.......', 'x.x.x.x'],
    'central':   ['xxxxxxx', '.......', 'xxxxx..', '.......', 'xxx.o..', '.......', 'x......'],
}
S, PX = 4, 96

def camada(rows, want):
    W = PX * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pitch = W / 7
    r = pitch * 0.36
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == want:
                cx, cy = x * pitch + pitch / 2, y * pitch + pitch / 2
                d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, 255))
    return im.resize((PX, PX), Image.LANCZOS)

out = Path(sys.argv[1])
for k, rows in ICONES.items():
    assert len(rows) == 7 and all(len(r) == 7 for r in rows), k
    camada(rows, 'x').save(out / f'{k}.png')
    camada(rows, 'o').save(out / f'{k}-o.png')
print(len(ICONES), 'ícones')
