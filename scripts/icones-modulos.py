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
def D(cx, cy, r=1.4): return ('d', cx, cy, r)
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
            col = INK if mono else ACCENT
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
# Apps novas sem desenho em hairline.tsx: desenhos do mesmo estilo, só para o ícone do telefone.
EXTRA = {
    'health': {'s': [R(4, 4, 16, 16, 4.5), D(17, 7, 1.1)], 'm': [L(12, 8, 12, 16), L(8, 12, 16, 12)]},
    'fasting': {'s': [C(12, 13, 7.5), L(10, 3.5, 14, 3.5)], 'm': [L(12, 13, 12, 8.5), L(12, 13, 15, 15), D(12, 13, 1.2)]},
}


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


if __name__ == '__main__':
    main()
