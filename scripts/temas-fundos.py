"""Gera os fundos dos temas do NOTHING: padrões de pontos originais, sem imagens de terceiros.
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


def line(d, pts, c, w):
    d.line(pts, fill=c, width=w, joint='curve')

# 11. Luanda ao pôr do sol: céu em pontos do violeta ao coral, meio sol na linha do mar e reflexos
def luanda():
    im, d = canvas('#140B1A'); g = 30; hz = H * 0.6
    for y in range(g // 2, int(hz), g):
        t = y / hz
        for x in range(g // 2, W, g): dot(d, x, y, 2 + 2.5 * t, mix(hexc('#2A1638'), hexc('#F2664B'), t ** 1.6))
    cx, R = W * 0.5, 300
    for k in range(1, 12):
        r = R * k / 11; n = max(6, int(math.pi * r / 26))
        for i in range(n + 1):
            a = math.pi * i / n
            dot(d, cx + r * math.cos(a), hz - r * math.sin(a), 6 - k * 0.25, mix(hexc('#FFB36B'), hexc('#F2664B'), k / 11))
    for k in range(26):
        y = hz + 24 + k * 34; span = 300 * (1 - k / 30)
        for x in range(int(cx - span), int(cx + span), 26):
            if random.Random(k * 1000 + x).random() < 0.7: dot(d, x, y, max(1.5, 4 - k * 0.1), mix(hexc('#F2664B'), hexc('#3A1C3A'), k / 26))
    save(im, 'luanda')

# 12. Kalandula: quedas de água em colunas de pontos e névoa em baixo
def kalandula():
    im, d = canvas('#061312'); rnd = random.Random(12)
    for i in range(34):
        x = 90 + i * 27 + rnd.uniform(-4, 4); top = H * 0.18 + rnd.uniform(0, 120); bot = H * 0.72 + rnd.uniform(-60, 60)
        y = top
        while y < bot:
            t = (y - top) / (bot - top)
            dot(d, x, y, 2 + 2 * rnd.random(), mix(hexc('#14A89A'), hexc('#CFF5EE'), t * 0.8)); y += 14 + 10 * rnd.random()
    for _ in range(2600):
        x, y = rnd.random() * W, H * 0.66 + rnd.random() * H * 0.34
        dot(d, x, y, 1.5 + 3 * rnd.random(), mix(hexc('#0E3B36'), hexc('#7FD9CB'), rnd.random() * 0.6))
    for x in range(0, W, 24): dot(d, x, H * 0.18 - 10, 3, hexc('#1E4F47'))
    save(im, 'kalandula')

# 13. Deserto do Namibe: cristas de dunas em traço fino sobre areia em pontos, tema claro
def namibe():
    im, d = canvas('#F1E4D3'); rnd = random.Random(13)
    for _ in range(3800): dot(d, rnd.random() * W, rnd.random() * H, 1.4, (222, 204, 180))
    for k in range(9):
        y0 = H * 0.42 + k * 150; pts = []
        for x in range(-20, W + 40, 20): pts.append((x, y0 + 90 * math.sin(x / 300 + k * 1.3) + 40 * math.sin(x / 97 + k)))
        line(d, pts, mix(hexc('#C1623F'), hexc('#E2BFA0'), k / 9), 3)
    dot(d, W * 0.74, H * 0.18, 70, hexc('#C1623F')); save(im, 'namibe')

# 14. Baía: arco da baía em pontos, luzes da marginal e barcos no meio
def baia():
    im, d = canvas('#05101F'); rnd = random.Random(14); cx, cy = W * 0.5, H * 0.98
    for k in range(22):
        R = 560 + k * 30; n = int(math.pi * R / 22)
        for i in range(n):
            a = math.pi + math.pi * i / n
            x, y = cx + R * math.cos(a), cy + R * math.sin(a) * 0.75
            if 0 <= x < W and 0 <= y < H: dot(d, x, y, 3.6 - k * 0.1, mix(hexc('#2C5A94'), hexc('#0C1E3A'), k / 22))
    R = 540
    for i in range(90):
        a = math.pi + math.pi * i / 90
        dot(d, cx + R * math.cos(a), cy + R * math.sin(a) * 0.75, 4, hexc('#F4D58D') if i % 4 else hexc('#2F6BEA'))
    for _ in range(9): dot(d, rnd.uniform(260, W - 260), rnd.uniform(H * 0.82, H * 0.93), 6, hexc('#2F6BEA'))
    for _ in range(140): dot(d, rnd.random() * W, rnd.random() * H * 0.45, 1.8, (70, 90, 125))
    save(im, 'baia')

# 15. Nevoeiro: faixas horizontais de pontos cinzentos que se apagam, tema claro
def nevoeiro():
    im, d = canvas('#E9EAEA'); rnd = random.Random(15)
    for row in range(60):
        y = 120 + row * 36; t = 0.5 + 0.5 * math.sin(row / 5)
        for x in range(10, W, 18):
            if rnd.random() < 0.3 + 0.6 * t: dot(d, x + rnd.uniform(-3, 3), y + rnd.uniform(-3, 3), 2.6, mix((214, 216, 217), (122, 127, 133), t))
    dot(d, W * 0.2, H * 0.3, 10, hexc('#6B7280')); save(im, 'nevoeiro')

# 16. Tinta: um traço de pincel feito de pontos índigo sobre papel
def tinta():
    im, d = canvas('#F5F3EE'); rnd = random.Random(16)
    for y in range(40, H, 60):
        for x in range(40, W, 60): dot(d, x, y, 1.6, (224, 221, 214))
    for i in range(1400):
        t = i / 1400; x = 120 + t * (W - 240); y = H * 0.5 + 260 * math.sin(t * 5.2) * (1 - t * 0.4)
        r = 4 + 16 * math.sin(math.pi * t) * (0.7 + 0.3 * rnd.random())
        for _ in range(2): dot(d, x + rnd.gauss(0, r), y + rnd.gauss(0, r * 0.6), 2 + 2 * rnd.random(), mix(hexc('#4C55C9'), hexc('#1C1F4A'), rnd.random()))
    save(im, 'tinta')

# 17. Néon suave: grelha em perspectiva de linhas finas e um sol de pontos
def neon():
    im, d = canvas('#0A0812'); hz = H * 0.56; cx = W / 2
    for k in range(1, 22):
        y = hz + (H - hz) * (k / 22) ** 2
        line(d, [(0, y), (W, y)], mix(hexc('#3B1D5C'), hexc('#8DBF2E'), k / 22), 2)
    for i in range(-12, 13):
        line(d, [(cx + i * 30, hz), (cx + i * 260, H)], hexc('#3B1D5C'), 2)
    for k in range(1, 14):
        r = k * 22; n = max(8, int(2 * math.pi * r / 24))
        for j in range(n):
            a = 2 * math.pi * j / n; y = hz - 240 + r * math.sin(a)
            if y < hz - 20: dot(d, cx + r * math.cos(a), y, 3.5, mix(hexc('#C8F06A'), hexc('#8DBF2E'), k / 14))
    save(im, 'neon')

# 18. Papel japonês: fibras finas e ondas seigaiha em arcos, tema claro
def papel_japones():
    im, d = canvas('#F4EEE3'); rnd = random.Random(18)
    for _ in range(420):
        x, y = rnd.random() * W, rnd.random() * H; a = rnd.random() * math.pi; L = 20 + 60 * rnd.random()
        line(d, [(x, y), (x + L * math.cos(a), y + L * math.sin(a))], (226, 216, 200), 1)
    r = 90
    for row in range(9):
        y = H * 0.62 + row * r * 0.5
        for col in range(-1, int(W / r) + 2):
            x = col * r + (r / 2 if row % 2 else 0)
            for k in range(4):
                rr = r * 0.95 - k * 22
                if rr > 4: d.arc((x - rr, y - rr, x + rr, y + rr), 180, 360, fill=mix(hexc('#B9A98E'), hexc('#E2D6C2'), k / 4), width=3)
    d.ellipse((W * 0.7 - 150, H * 0.24 - 150, W * 0.7 + 150, H * 0.24 + 150), outline=(176, 160, 136), width=3)
    dot(d, W * 0.7 + 106, H * 0.24 - 106, 14, hexc('#E5322D')); save(im, 'papel-japones')

# 19. Mármore: veios finos em cinzento e um veio dourado, tema claro
def marmore():
    im, d = canvas('#F3F2EF'); rnd = random.Random(19)
    for v in range(14):
        x, y = rnd.random() * W, -20; a = math.pi / 2 + rnd.uniform(-0.6, 0.6); pts = [(x, y)]
        while y < H + 20:
            a += rnd.uniform(-0.25, 0.25); x += 14 * math.cos(a); y += 14 * abs(math.sin(a)) + 4; pts.append((x, y))
        gold = v == 5
        line(d, pts, hexc('#B08D57') if gold else mix((205, 204, 200), (170, 170, 166), rnd.random()), 3 if gold else rnd.choice([1, 2]))
    save(im, 'marmore')

# 20. Aurora: cortinas verticais de pontos do verde ao violeta
def aurora():
    im, d = canvas('#050A12'); rnd = random.Random(20)
    for x in range(10, W, 16):
        top = H * 0.16 + 160 * math.sin(x / 170) + 80 * math.sin(x / 61); bot = top + 520 + 200 * math.sin(x / 230)
        y = top
        while y < bot:
            t = (y - top) / (bot - top)
            if rnd.random() < 0.8: dot(d, x, y, 2.6 * (1 - t) + 1, mix(hexc('#3CC8A0'), hexc('#5B3AA8'), t))
            y += 14
    for _ in range(160): dot(d, rnd.random() * W, rnd.random() * H, 1.4, (90, 100, 120))
    save(im, 'aurora')

# 21. Tundavala: duas falésias em linhas finas e o vale em pontos
def tundavala():
    im, d = canvas('#100C0A'); rnd = random.Random(21)
    for side in (0, 1):
        for k in range(46):
            y = H * 0.25 + k * 34; edge = W * (0.36 + 0.06 * math.sin(k / 4)) + rnd.uniform(-10, 10)
            x0, x1 = (0, edge) if side == 0 else (W - edge * 0.82, W)
            line(d, [(x0, y), (x1, y)], mix(hexc('#9A6A4C'), hexc('#3A281E'), k / 46), 2)
    for _ in range(900): dot(d, W * 0.5 + rnd.gauss(0, 60), H * 0.25 + rnd.random() * H * 0.7, 2.2, (120, 92, 72))
    dot(d, W * 0.5, H * 0.2, 16, hexc('#C1623F')); save(im, 'tundavala')

# 22. Kwanza: um rio largo a serpentear, em pontos verdes e azuis
def kwanza():
    im, d = canvas('#06100C'); rnd = random.Random(22)
    for _ in range(3000): dot(d, rnd.random() * W, rnd.random() * H, 1.6, (22, 44, 32))
    for i in range(2200):
        t = i / 2200; y = -40 + t * (H + 80); x = W / 2 + 300 * math.sin(t * 7) * (0.6 + 0.4 * math.sin(t * 3))
        w = 40 + 50 * math.sin(t * 9) ** 2
        dot(d, x + rnd.uniform(-w, w), y, 2 + 2 * rnd.random(), mix(hexc('#1E9A5A'), hexc('#2F6BEA'), rnd.random()))
    save(im, 'kwanza')

import sys
ALL = (noite, papel, horizonte, floresta, oceano, ametista, areia, cidade, rosa, grafite,
       luanda, kalandula, namibe, baia, nevoeiro, tinta, neon, papel_japones, marmore, aurora, tundavala, kwanza)
only = set(sys.argv[1:])
for f in ALL:
    if not only or f.__name__ in only: f()
