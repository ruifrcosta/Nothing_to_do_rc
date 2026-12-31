"""Gera os ícones próprios das apps do NOTHING no telefone (activity-alias, plugins/withModuleIcons.js).

Lê as apps registadas em apps/*/index.tsx e os desenhos de traço fino de packages/ui/hairline.tsx (os mesmos
da gaveta), e grava em assets/module-icons:
  <id>.png         camada da frente do ícone adaptativo (traço branco, ponto na cor de destaque), 432 px
  <id>-mono.png    camada monocromática (Android 13 ou superior, ícones temáticos), 432 px
  <id>-legacy.png  ícone quadrado de cantos redondos para Android 7, 192 px
  modules.json     lista de apps (id e nome) que o plugin transforma em ícones

Uso: python3 scripts/icones-modulos.py
"""
import json
import math
import re
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'module-icons'
BG = (17, 17, 17, 255)
INK = (255, 255, 255, 255)
ACCENT = (229, 50, 45, 255)
SIZE = 432          # 108 dp em xxxhdpi
SS = 3              # sobre-amostragem para traços suaves
# Apps sem ícone próprio no telefone: internas ou que não fazem sentido sozinhas.
SKIP = {'catalog'}


def modules():
    out = []
    files = list((ROOT / 'apps').glob('*/index.tsx')) + list((ROOT / 'apps').glob('*/*/index.tsx')) + list((ROOT / 'launcher' / 'apps').glob('*/index.tsx'))
    for f in sorted(files):
        text = f.read_text(encoding='utf-8')
        m = re.search(r'^registerModule\(\{(.*?)^\}\);', text, re.S | re.M)
        if not m:
            continue
        body = m.group(1)
        mid = re.search(r"^\s{2}id:\s*'([a-z0-9]+)'", body, re.M)
        title = re.search(r"^\s{2}title:\s*'([^']+)'", body, re.M)
        hidden = re.search(r'^\s{2}hidden:\s*true', body, re.M)
        if not mid or not title or hidden or mid.group(1) in SKIP:
            continue
        out.append({'id': mid.group(1), 'label': title.group(1)})
    return out


def L(x1, y1, x2, y2, acc=False): return ('l', x1, y1, x2, y2, acc)
def C(cx, cy, r, acc=False): return ('c', cx, cy, r, acc)
def R(x, y, w, h, rad=2): return ('r', x, y, w, h, rad)
def A(cx, cy, r, start, quarters): return ('a', cx, cy, r, start, quarters)
def D(cx, cy, r=1.4, ink=False): return ('d', cx, cy, r, ink)
def P(*pts): return [L(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]) for i in range(0, len(pts) - 3, 2)]


def hairline():
    """Traduz os objectos HAIRLINE e ALIAS de hairline.tsx para Python (só literais e as funções L, C, R, A, D, P)."""
    text = (ROOT / 'packages' / 'ui' / 'hairline.tsx').read_text(encoding='utf-8')
    env = {'L': L, 'C': C, 'R': R, 'A': A, 'D': D, 'P': P, 'true': True, 'false': False}
    sl = re.search(r'const sliders: HairDef = (\{.*?\});', text, re.S)
    body = re.search(r'export const HAIRLINE: Record<string, HairDef> = \{(.*?)^\};', text, re.S | re.M).group(1)
    # Desenhos juntos mais abaixo com Object.assign(HAIRLINE, {...}).
    for extra in re.findall(r'^Object\.assign\(HAIRLINE, \{(.*?)^\}[^\n]*\);', text, re.S | re.M):
        body += '\n' + extra
    defs = {}

    def to_py(src):
        src = re.sub(r'//[^\n]*', '', src)
        src = src.replace('...P(', '*P(').replace('.concat(', '+(')
        src = re.sub(r'\.\.\.sliders,?', '', src)
        return re.sub(r'([{,]\s*)([A-Za-z_]\w*)\s*:', r"\1'\2':", src)

    sliders = eval(to_py(sl.group(1)), env) if sl else {}
    env['sliders'] = sliders
    for line in body.split('\n'):
        line = line.strip()
        mm = re.match(r'^([a-z0-9]+):\s*(.*?),?$', line)
        if not mm:
            continue
        key, val = mm.group(1), mm.group(2)
        try:
            v = eval(to_py(val), env)
        except Exception:
            continue
        if key == 'central':
            v = {**sliders, **v}
        if isinstance(v, dict):
            defs[key] = v
    alias = {}
    am = re.search(r'const ALIAS: Record<string, string> = \{(.*?)\};', text, re.S)
    if am:
        for k, v in re.findall(r"([a-z0-9]+):\s*'([a-z0-9]+)'", am.group(1)):
            alias[k] = v
    return defs, alias


def flatten(items):
    out = []
    for it in items or []:
        if isinstance(it, list):
            out.extend(flatten(it))
        else:
            out.append(it)
    return out


def draw(prims, size, mono):
    W = size * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Zona segura do ícone adaptativo: o desenho de 24 unidades ocupa o centro (cerca de 50% do lado).
    k = W * 0.5 / 24
    o = W * 0.25
    sw = max(2, round(1.6 * k))

    def P2(x, y): return (o + x * k, o + y * k)

    for p in prims:
        t = p[0]
        if t == 'l':
            col = ACCENT if (p[5] and not mono) else INK
            d.line([P2(p[1], p[2]), P2(p[3], p[4])], fill=col, width=sw)
            for (x, y) in ((p[1], p[2]), (p[3], p[4])):
                cx, cy = P2(x, y)
                d.ellipse([cx - sw / 2, cy - sw / 2, cx + sw / 2, cy + sw / 2], fill=col)
        elif t == 'c':
            col = ACCENT if (p[4] and not mono) else INK
            cx, cy = P2(p[1], p[2]); r = p[3] * k
            d.ellipse([cx - r - sw / 2, cy - r - sw / 2, cx + r + sw / 2, cy + r + sw / 2], outline=col, width=sw)
        elif t == 'r':
            x0, y0 = P2(p[1], p[2]); x1, y1 = P2(p[1] + p[3], p[2] + p[4])
            d.rounded_rectangle([x0 - sw / 2, y0 - sw / 2, x1 + sw / 2, y1 + sw / 2], radius=p[5] * k + sw / 2, outline=INK, width=sw)
        elif t == 'a':
            cx, cy = P2(p[1], p[2]); r = p[3] * k + sw / 2
            # Ângulo de bússola (0 no topo, sentido dos ponteiros); o PIL conta a partir das 3 horas.
            start = p[4] - 90
            d.arc([cx - r, cy - r, cx + r, cy + r], start=start, end=start + 90 * p[5], fill=INK, width=sw)
        elif t == 'd':
            col = INK if (mono or (len(p) > 4 and p[4])) else ACCENT
            cx, cy = P2(p[1], p[2]); r = max(p[3] * k, sw * 0.9)
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
    return im.resize((size, size), Image.LANCZOS)


def legacy(fg):
    S = 192
    W = S * SS
    base = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)
    d.rounded_rectangle([0, 0, W - 1, W - 1], radius=W * 0.24, fill=BG)
    # A camada da frente tem 108 dp com 18 dp de margem de cada lado: corta-se o centro de 72 dp.
    crop = fg.crop((SIZE // 6, SIZE // 6, SIZE - SIZE // 6, SIZE - SIZE // 6)).resize((W, W), Image.LANCZOS)
    base.alpha_composite(crop)
    return base.resize((S, S), Image.LANCZOS)


FALLBACK = {'s': [R(4, 4, 16, 16, 5)], 'm': [D(12, 12, 1.6)]}
# Apps novas ainda sem desenho em hairline.tsx (o normal é acrescentá-lo lá: a gaveta e o telefone ficam iguais).
EXTRA = {}


def main():
    defs, alias = hairline()
    mods = modules()
    OUT.mkdir(parents=True, exist_ok=True)
    for m in mods:
        mid = m['id']
        d = defs.get(mid) or defs.get(alias.get(mid, '')) or EXTRA.get(mid) or FALLBACK
        prims = flatten(d.get('s', [])) + flatten(d.get('m', []))
        fg = draw(prims, SIZE, mono=False)
        fg.save(OUT / f'{mid}.png', optimize=True)
        draw(prims, SIZE, mono=True).save(OUT / f'{mid}-mono.png', optimize=True)
        legacy(fg).save(OUT / f'{mid}-legacy.png', optimize=True)
        m['icon'] = 'hairline' if d is not FALLBACK else 'generico'
    (OUT / 'modules.json').write_text(json.dumps([{'id': m['id'], 'label': m['label']} for m in mods], ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(len(mods), 'ícones:', ', '.join(f"{m['id']}({m['icon']})" for m in mods))


def shape_mask(size, shape):
    """Máscara da forma do ícone (as mesmas das Definições, Ícones das apps): circulo, squircle, arredondado, nenhuma."""
    W = size * SS
    m = Image.new('L', (W, W), 0)
    d = ImageDraw.Draw(m)
    if shape == 'circulo':
        d.ellipse([0, 0, W - 1, W - 1], fill=255)
    elif shape == 'squircle':
        # Superelipse de expoente 4 (aproximação da forma de cantos contínuos).
        pts = []
        for i in range(720):
            t = 2 * math.pi * i / 720
            c, s_ = math.cos(t), math.sin(t)
            x = math.copysign(abs(c) ** 0.5, c)
            y = math.copysign(abs(s_) ** 0.5, s_)
            pts.append((W / 2 + x * (W / 2 - 1), W / 2 + y * (W / 2 - 1)))
        d.polygon(pts, fill=255)
    elif shape == 'arredondado':
        d.rounded_rectangle([0, 0, W - 1, W - 1], radius=W * 0.22, fill=255)
    else:
        d.rectangle([0, 0, W - 1, W - 1], fill=255)
    return m.resize((size, size), Image.LANCZOS)


def sheet(out_dir):
    """Folha de contacto: todos os desenhos de traço fino e os ícones das apps em cada forma, para rever à vista."""
    from PIL import ImageFont
    defs, alias = hairline()
    mods = modules()
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        font = ImageFont.truetype(str(ROOT / 'assets' / 'fonts' / 'IBMPlexSans-Regular.ttf'), 13)
        bold = ImageFont.truetype(str(ROOT / 'assets' / 'fonts' / 'SpaceGrotesk-Bold.ttf'), 22)
    except Exception:
        font = bold = ImageFont.load_default()
    cell, icon = 104, 64
    # 1. Desenhos de traço fino (gaveta, apps, interface), escuro e claro.
    ids = sorted(defs.keys())
    cols = 10
    rows = (len(ids) + cols - 1) // cols
    for mode, bg, ink in (('escuro', (14, 14, 15, 255), (243, 242, 238, 255)), ('claro', (243, 242, 238, 255), (14, 14, 15, 255))):
        W, H = cols * cell + 40, rows * cell + 90
        im = Image.new('RGBA', (W, H), bg)
        d = ImageDraw.Draw(im)
        d.text((20, 18), f'Traço fino: {len(ids)} desenhos ({mode})', font=bold, fill=ink)
        for i, k in enumerate(ids):
            x, y = 20 + (i % cols) * cell, 70 + (i // cols) * cell
            prims = flatten(defs[k].get('s', [])) + flatten(defs[k].get('m', []))
            g = draw(prims, icon * 2, mono=False)
            # O desenho vem em branco: pinta-se com a tinta do modo, o ponto fica na cor de destaque.
            r, gg, b, a = g.split()
            tinted = Image.merge('RGBA', (r, gg, b, a))
            if mode == 'claro':
                px = tinted.load()
                for yy in range(tinted.size[1]):
                    for xx in range(tinted.size[0]):
                        p = px[xx, yy]
                        if p[3] and p[0] > 200 and p[1] > 200:
                            px[xx, yy] = (ink[0], ink[1], ink[2], p[3])
            im.alpha_composite(tinted.resize((icon * 2, icon * 2)), (x + (cell - icon * 2) // 2, y - 30))
            d.text((x + cell // 2, y + cell - 22), k, font=font, fill=ink, anchor='mm')
        im.save(out_dir / f'traco-{mode}.png')
    # 2. Ícones das apps no telefone: camada adaptativa nas quatro formas e a monocromática (ícones temáticos).
    shapes = ['circulo', 'squircle', 'arredondado', 'nenhuma']
    W, H = 20 + (len(shapes) + 2) * cell + 140, 70 + len(mods) * cell
    im = Image.new('RGBA', (W, H), (238, 236, 230, 255))
    d = ImageDraw.Draw(im)
    d.text((20, 18), 'Ícones das apps: formas e monocromático', font=bold, fill=(14, 14, 15, 255))
    for j, m in enumerate(mods):
        y = 70 + j * cell
        d.text((20, y + icon // 2), m['label'][:16], font=font, fill=(14, 14, 15, 255), anchor='lm')
        fg = Image.open(OUT / f"{m['id']}.png").convert('RGBA') if (OUT / f"{m['id']}.png").exists() else None
        mono = Image.open(OUT / f"{m['id']}-mono.png").convert('RGBA') if (OUT / f"{m['id']}-mono.png").exists() else None
        if fg is None:
            continue
        for i, sh in enumerate(shapes):
            x = 160 + i * cell
            tile = Image.new('RGBA', (icon, icon), BG if sh != 'nenhuma' else (0, 0, 0, 0))
            # O ícone adaptativo mostra os 72 dp do centro (66,7% da camada de 108 dp).
            crop = fg.crop((SIZE // 6, SIZE // 6, SIZE - SIZE // 6, SIZE - SIZE // 6)).resize((icon, icon), Image.LANCZOS)
            if sh == 'nenhuma':
                px = crop.load()
                for yy in range(icon):
                    for xx in range(icon):
                        p = px[xx, yy]
                        if p[3] and p[0] > 200 and p[1] > 200:
                            px[xx, yy] = (14, 14, 15, p[3])
            tile.alpha_composite(crop)
            mask = shape_mask(icon, sh)
            if sh != 'nenhuma':
                bg = Image.new('RGBA', (icon, icon), (0, 0, 0, 0))
                bg.paste(tile, (0, 0), mask)
                tile = bg
            im.alpha_composite(tile, (x, y))
            if j == 0:
                d.text((x + icon // 2, 56), sh, font=font, fill=(14, 14, 15, 255), anchor='mm')
        if mono is not None:
            x = 160 + len(shapes) * cell
            plate = Image.new('RGBA', (icon, icon), (0, 0, 0, 0))
            pd = ImageDraw.Draw(plate)
            pd.ellipse([0, 0, icon - 1, icon - 1], fill=(214, 228, 255, 255))
            mc = mono.crop((SIZE // 6, SIZE // 6, SIZE - SIZE // 6, SIZE - SIZE // 6)).resize((icon, icon), Image.LANCZOS)
            r, g, b, a = mc.split()
            col = Image.new('RGBA', (icon, icon), (28, 54, 110, 255))
            col.putalpha(a)
            plate.alpha_composite(col)
            im.alpha_composite(plate, (x, y))
            if j == 0:
                d.text((x + icon // 2, 56), 'temático', font=font, fill=(14, 14, 15, 255), anchor='mm')
    im.save(out_dir / 'apps-formas.png')
    print('Folha de contacto em', out_dir)


if __name__ == '__main__':
    import sys
    if '--folha' in sys.argv:
        i = sys.argv.index('--folha')
        sheet(Path(sys.argv[i + 1]) if len(sys.argv) > i + 1 else Path('/tmp/icons-shots'))
    else:
        main()
