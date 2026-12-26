"""Gera os fundos dos 10 temas do NOTHING: padrões de pontos originais, sem imagens de terceiros.
Uso: python3 scripts/temas-fundos.py  (escreve em assets/temas/)"""
import math, random
from PIL import Image, ImageDraw

W, H = 1080, 2340
OUT = 'assets/temas/'

def hexc(h):
    h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))

def canvas(bg):
    im = Image.new('RGB', (W, H), hexc(bg)); return im, ImageDraw.Draw(im)

def dot(d, x, y, r, c):
    d.ellipse((x - r, y - r, x + r, y + r), fill=c)

def save(im, name):
    im.quantize(colors=48, method=Image.Quantize.MEDIANCUT).save(OUT + name + '.png', optimize=True)

# 1. Ponto Noite: grelha regular com um ponto vermelho
def noite():
    im, d = canvas('#0B0B0C'); g = 54
    for y in range(g // 2, H, g):
        for x in range(g // 2, W, g): dot(d, x, y, 3, (38, 38, 40))
    dot(d, W * 0.72, H * 0.31, 26, hexc('#E5322D')); save(im, 'ponto-noite')

# 2. Ponto Papel: claro, pontos finos e uma linha de pontos maiores
def papel():
    im, d = canvas('#F3F1EC'); g = 54
    for y in range(g // 2, H, g):
        for x in range(g // 2, W, g): dot(d, x, y, 3, (214, 210, 202))
    for i in range(9): dot(d, 140 + i * 100, H * 0.64, 12, (28, 28, 28) if i != 6 else hexc('#E5322D'))
    save(im, 'ponto-papel')

# 3. Horizonte: sol em pontos a nascer sobre uma linha
def horizonte():
    im, d = canvas('#120A06'); cx, cy, R = W / 2, H * 0.58, 380; g = 30
    for y in range(int(cy - R), int(cy) + 1, g):
        for x in range(int(cx - R), int(cx + R) + 1, g):
            r = math.hypot(x - cx, y - cy)
            if r <= R: dot(d, x, y, 9 * (1 - r / R) + 3, mix(hexc('#EE6A1F'), hexc('#F6C34A'), (cy - y) / R))
    for x in range(30, W, g): dot(d, x, cy + 40, 4, (90, 50, 30))
    for k in range(1, 18):
        for x in range(30, W, g * 2): dot(d, x + (k % 2) * g, cy + 40 + k * 46, max(1, 4 - k * 0.2), (60, 34, 22))
    save(im, 'horizonte')

# 4. Floresta: campo de pontos verdes com densidade variável
def floresta():
    im, d = canvas('#07110B'); rnd = random.Random(4)
    for _ in range(5200):
        x, y = rnd.random() * W, rnd.random() * H
        k = (math.sin(x / 140) + math.cos(y / 210) + 2) / 4
        if rnd.random() < k: dot(d, x, y, 2 + 6 * k * rnd.random(), mix(hexc('#0F3A22'), hexc('#1E9A5A'), k))
    save(im, 'floresta')

# 5. Oceano: ondas de pontos azuis
def oceano():
    im, d = canvas('#050A16'); g = 26
    for row, y0 in enumerate(range(200, H, 90)):
        for x in range(0, W + g, g):
            y = y0 + 34 * math.sin(x / 120 + row * 0.6)
            t = y0 / H
            dot(d, x, y, 4 + 3 * t, mix(hexc('#13306E'), hexc('#2F6BEA'), t))
    save(im, 'oceano')

# 6. Ametista: anéis concêntricos em pontos
def ametista():
    im, d = canvas('#0C0816'); cx, cy = W * 0.5, H * 0.42
    for k in range(1, 26):
        R = k * 46; n = int(2 * math.pi * R / 30)
        for i in range(n):
            a = 2 * math.pi * i / n
            dot(d, cx + R * math.cos(a), cy + R * math.sin(a), max(1.5, 7 - k * 0.22), mix(hexc('#7A4FE0'), hexc('#2A1C4E'), k / 26))
    save(im, 'ametista')

# 7. Areia: dunas suaves em pontos, tema claro
def areia():
    im, d = canvas('#EFE6D6'); g = 22
    for row, y0 in enumerate(range(H // 2, H + 100, 70)):
        for x in range(0, W + g, g):
            y = y0 + 60 * math.sin(x / 260 + row)
            dot(d, x, y, 3 + row * 0.25, mix(hexc('#D9C49C'), hexc('#B08D57'), min(1, row / 16)))
    dot(d, W * 0.25, H * 0.2, 60, hexc('#E8B021')); save(im, 'areia')

# 8. Cidade: silhueta de prédios em pontos, janelas acesas
def cidade():
    im, d = canvas('#06090C'); rnd = random.Random(8); g = 22; x = 0
    while x < W:
        w = rnd.choice([3, 4, 5, 6]) * g; h = rnd.randint(18, 52) * g
        for yy in range(H - h, H, g):
            for xx in range(x, min(W, x + w), g):
                lit = rnd.random() < 0.12
                dot(d, xx + g / 2, yy, 4 if lit else 3, hexc('#1BA3B8') if lit else (30, 38, 44))
        x += w + g
    for _ in range(120): dot(d, rnd.random() * W, rnd.random() * H * 0.35, 2, (70, 80, 90))
    save(im, 'cidade')

# 9. Rosa Matinal: diagonais de pontos, tema claro
def rosa():
    im, d = canvas('#F7EEF1'); g = 40
    for y in range(-W, H, g):
        for i in range(0, W + H, g):
            x = i; yy = y + i
            if 0 <= yy < H and x < W:
                t = yy / H
                dot(d, x, yy, 3 + 5 * abs(math.sin(i / 300)), mix(hexc('#F4C6D4'), hexc('#E0457B'), t))
    save(im, 'rosa')

# 10. Grafite: quase vazio, um só ponto e uma linha
def grafite():
    im, d = canvas('#111214')
    for x in range(120, W - 100, 36): dot(d, x, H * 0.5, 3, (58, 60, 64))
    dot(d, W - 120, H * 0.5, 14, hexc('#9CA3AF')); save(im, 'grafite')

for f in (noite, papel, horizonte, floresta, oceano, ametista, areia, cidade, rosa, grafite): f()
