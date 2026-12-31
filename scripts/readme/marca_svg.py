#!/usr/bin/env python3
"""Peças SVG do README no estilo da marca FDE/AI: grelha técnica, miras, cantos de enquadramento, três barras e a
letra FDAIE embutida (WOFF2 em scripts/readme/fontes, preparados por fontes.py a partir de assets/fonts)."""
import base64
import json
import math
from pathlib import Path

AQUI = Path(__file__).resolve().parent
FONTES = AQUI / 'fontes'
W = 1200

# Cores da marca (docs/os/IDENTIDADE-FDAIE.md). O vermelho é o mesmo nos dois modos.
TH = {
    'escuro': dict(bg='#0A0A0A', card='#141414', line='#2A2A2A', grid='#181818', ink='#F2EFEA', muted='#8F8A83',
                   dim='#3A3A3A', red='#E10600', on_red='#FFFFFF'),
    'claro': dict(bg='#F2EFEA', card='#FAF8F4', line='#D6D1C7', grid='#E4DFD6', ink='#0A0A0A', muted='#5E5A54',
                  dim='#BDB7AC', red='#E10600', on_red='#FFFFFF'),
}
LARGURAS = json.loads((FONTES / 'larguras.json').read_text(encoding='utf-8'))
LETRA = {'d': 'FDAIE-D', 'i': 'FDAIE-I', 't': 'FDAIE-T', 'b': 'FDAIE-B', 'm': 'FDAIE-M'}
RESERVA = {'d': "'Archivo Black','Arial Black',sans-serif", 'i': "'Archivo','Arial Narrow',sans-serif",
           't': "'Archivo','Helvetica Neue',Arial,sans-serif", 'b': "'Archivo','Helvetica Neue',Arial,sans-serif",
           'm': "'JetBrains Mono',ui-monospace,monospace"}
INCLINA = math.tan(math.radians(22))


def esc(s):
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def tw(texto, tamanho, f='t', espaco=0):
    """Largura do texto em píxeis, pelas larguras reais da letra FDAIE."""
    tabela = LARGURAS[f]
    return sum(tabela.get(c, 0.6) for c in texto) * tamanho + espaco * max(len(texto) - 1, 0)


def quebrar(texto, tamanho, largura, f='t', espaco=0):
    linhas, cur = [], ''
    for palavra in texto.split():
        teste = (cur + ' ' + palavra).strip()
        if tw(teste, tamanho, f, espaco) > largura and cur:
            linhas.append(cur)
            cur = palavra
        else:
            cur = teste
    if cur:
        linhas.append(cur)
    return linhas


def svg(w, h, corpo, letras='', rotulo=''):
    css = []
    for k in letras:
        dados = base64.b64encode((FONTES / f'fdaie-{k}.woff2').read_bytes()).decode()
        css.append(f"@font-face{{font-family:'{LETRA[k]}';src:url(data:font/woff2;base64,{dados}) format('woff2');}}")
    for k, fam in LETRA.items():
        css.append(f".{k}{{font-family:'{fam}',{RESERVA[k]}}}")
    css.append('.in{opacity:0;animation:in .7s cubic-bezier(.23,1,.32,1) forwards}'
               '@keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}'
               '.pisca{animation:pisca 2.4s steps(1) infinite}@keyframes pisca{0%,70%{opacity:1}71%,100%{opacity:.2}}'
               '@media (prefers-reduced-motion: reduce){.in,.pisca{animation:none!important;opacity:1!important}}')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" '
            f'role="img" aria-label="{esc(rotulo)}"><title>{esc(rotulo)}</title><style>{"".join(css)}</style>{corpo}</svg>')


def texto(x, y, s, tamanho, cor, f='t', ancora='start', espaco=0, cls='', extra=''):
    ls = f' letter-spacing="{espaco}"' if espaco else ''
    c = f' {cls}' if cls else ''
    return (f'<text x="{x:.1f}" y="{y:.1f}" class="{f}{c}" font-size="{tamanho}" fill="{cor}" '
            f'text-anchor="{ancora}"{ls}{extra}>{esc(s)}</text>')


def etiqueta(x, y, s, t, ancora='start', cor=None, tamanho=14):
    """Etiqueta em FDAIE Mono, maiúsculas, espaçamento largo (0,2 da letra)."""
    return texto(x, y, s.upper(), tamanho, cor or t['muted'], 'm', ancora, espaco=round(tamanho * 0.2, 1))


def cartao(x, y, w, h, t, r=10, fill=None):
    return (f'<rect x="{x + .5}" y="{y + .5}" width="{w - 1}" height="{h - 1}" rx="{r}" '
            f'fill="{fill or t["card"]}" stroke="{t["line"]}"/>')


def grelha(x, y, w, h, passo, cor, ox=0, oy=0):
    """Linhas finas de grelha técnica dentro do rectângulo."""
    partes = []
    gx = x + ox
    while gx <= x + w:
        partes.append(f'<line x1="{gx:.1f}" y1="{y}" x2="{gx:.1f}" y2="{y + h}" stroke="{cor}" stroke-width="1"/>')
        gx += passo
    gy = y + oy
    while gy <= y + h:
        partes.append(f'<line x1="{x}" y1="{gy:.1f}" x2="{x + w}" y2="{gy:.1f}" stroke="{cor}" stroke-width="1"/>')
        gy += passo
    return ''.join(partes)


def mira(x, y, t_, cor, e=1.5):
    return (f'<path d="M{x - t_} {y} h{2 * t_} M{x} {y - t_} v{2 * t_}" stroke="{cor}" stroke-width="{e}" fill="none"/>')


def cantos(x, y, w, h, t_, cor, e=2.5, todos=False):
    """Cantos de enquadramento em L: cima à esquerda e baixo à direita (ou os quatro)."""
    d = [f'M{x} {y + t_} V{y} H{x + t_}', f'M{x + w} {y + h - t_} V{y + h} H{x + w - t_}']
    if todos:
        d += [f'M{x + w - t_} {y} H{x + w} V{y + t_}', f'M{x + t_} {y + h} H{x} V{y + h - t_}']
    return f'<path d="{" ".join(d)}" stroke="{cor}" stroke-width="{e}" fill="none"/>'


def barras(x, y, altura, cor, cls=''):
    """Três barras inclinadas a 22 graus (///) com a base em x, y. Devolve o SVG e a largura."""
    l = altura * 0.26
    passo = l * 1.9
    d = altura * INCLINA
    c = f' class="{cls}"' if cls else ''
    pts = []
    for i in range(3):
        x0 = x + i * passo
        pts.append(f'<polygon{c} points="{x0:.1f},{y:.1f} {x0 + l:.1f},{y:.1f} {x0 + l + d:.1f},{y - altura:.1f} {x0 + d:.1f},{y - altura:.1f}" fill="{cor}"/>')
    return ''.join(pts), 2 * passo + l + d


def matriz(x, y, cols, rows, passo, r, cor):
    return ''.join(f'<circle cx="{x + c * passo:.1f}" cy="{y + rr * passo:.1f}" r="{r}" fill="{cor}"/>' for rr in range(rows) for c in range(cols))


def titulo(t, n, nome):
    """Título de secção: número em mono vermelho, nome em FDAIE Display itálico estreito, linha fina e ///."""
    h = 96
    b = [etiqueta(0, 40, f'{n:02d}', t, cor=t['red'], tamanho=16)]
    b.append(texto(56, 62, nome.upper(), 48, t['ink'], 'i', espaco=-0.5))
    fim = 56 + tw(nome.upper(), 48, 'i', -0.5) + 28
    b.append(f'<line x1="{fim:.1f}" y1="46" x2="{W - 70}" y2="46" stroke="{t["line"]}" stroke-width="1"/>')
    bb, _ = barras(W - 54, 56, 20, t['red'])
    b.append(bb)
    return svg(W, h, ''.join(b), 'im', nome)
