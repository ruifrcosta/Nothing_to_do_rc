#!/usr/bin/env python3
"""Gera as imagens SVG do README do NOTHING, no estilo Ponto.

Uso: python3 scripts/readme/gerar.py .github/readme
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ponto_svg import (TH, W, card, chip, dotgrid, label, matrix, mwidth, svg, text, titulo, tw, wrap)  # noqa: E402


def hero(t, k):
    h = 460
    b = [card(0, 0, W, h, t, 40), dotgrid(18, 18, W - 36, h - 36, 22, t['grid'])]
    b.append(f'<circle class="pulse" cx="66" cy="76" r="6" fill="{t["red"]}"/>')
    b.append(label(84, 81, 'Primeiro projecto open source de Rui Costa', t, color=t['red']))
    b.append(label(W - 64, 81, 'Ecrã inicial', t, 'end', t['ink']))
    m, nw = matrix('NOTHING', 64, 150, 20, 7.4, t['ink'], cls='in')
    b.append(m)
    b.append(f'<circle class="pulse" cx="{64 + nw + 40}" cy="{150 + 6 * 20}" r="11" fill="{t["red"]}"/>')
    for i, ln in enumerate(wrap('Um ecrã inicial para Android, Huawei e tablets: as suas apps e as do NOTHING, com música, streaming, '
                                'podcasts, rádio, treino, leitura, Bíblia, mapas, notícias e o assistente FDAIE.', 25, 820)):
        b.append(text(66, 352 + i * 36, ln, 25, t['muted']))
    return svg(W, h, ''.join(b), 'gm', 'NOTHING. Primeiro projecto open source de Rui Costa. Um ecrã inicial para Android, Huawei e tablets, '
               'com as suas apps e as do NOTHING.')


def botao(t, k):
    h = 120
    fg = '#FFFFFF'
    sub = 'ANDROID 7 OU SUPERIOR, VERSÃO MAIS RECENTE'
    w = int(128 + max(mwidth('DESCARREGAR APK', 5.4), tw(sub, 14, 'm', 1.4)) + 64)
    b = [f'<rect x="0" y="0" width="{w}" height="{h}" rx="{h / 2}" fill="{t["red"]}"/>',
         f'<g transform="translate(58,{h / 2 - 22})"><path d="M22 2 v30 M8 20 l14 14 l14 -14 M4 42 h36" fill="none" '
         f'stroke="{fg}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>']
    m, _ = matrix('DESCARREGAR APK', 128, 34, 5.4, 2.1, fg)
    b.append(m)
    b.append(text(128, 94, sub, 14, '#FFFFFF', 'm', spacing=1.4,
                  extra=' opacity="0.85"'))
    return svg(w, h, ''.join(b), 'm', 'Descarregar o APK do NOTHING')


def numeros(t, k):
    items = [('16', 'apps do NOTHING'), ('5', 'estilos de ecrã'), ('3', 'tipos de aparelho'), ('MIT', 'licença')]
    gap = 20
    cw = (W - 3 * gap) / 4
    h = 170
    b = []
    for i, (n, lab) in enumerate(items):
        x = i * (cw + gap)
        b.append(card(x, 0, cw, h, t, 26))
        m, _ = matrix(n, x + 30, 40, 8, 3, t['red'] if i == 0 else t['ink'])
        b.append(m)
        b.append(label(x + 30, 136, lab, t))
    return svg(W, h, ''.join(b), 'm', '16 apps do NOTHING, 5 estilos de ecrã inicial, telefones Android, Huawei e tablets, licença MIT')


PASSOS = [('Descarregar', 'No telefone, toque em Descarregar APK.'),
          ('Permitir', 'Autorize instalar apps desconhecidas quando o Android pedir.'),
          ('Instalar', 'Se o Play Protect avisar, toque em Instalar mesmo assim.'),
          ('Ecrã inicial', 'Escolha o NOTHING como ecrã inicial quando a app pedir.')]


def passos(t, k):
    gap, pad = 20, 30
    cw = (W - 3 * gap) / 4
    h = 300
    b = []
    for i, (tit, body) in enumerate(PASSOS):
        x = i * (cw + gap)
        b.append(card(x, 0, cw, h, t, 26))
        m, _ = matrix(f'0{i + 1}', x + pad, 36, 7, 2.6, t['red'] if i == 0 else t['ink'])
        b.append(m)
        if i < 3:
            b.append(f'<path d="M{x + cw - 46} 60 h18 m-7 -7 l7 7 l-7 7" fill="none" stroke="{t["dim"]}" stroke-width="2" '
                     'stroke-linecap="round" stroke-linejoin="round"/>')
        b.append(text(x + pad, 140, tit, 25, t['ink']))
        for j, ln in enumerate(wrap(body, 19, cw - 2 * pad)):
            b.append(text(x + pad, 184 + j * 28, ln, 19, t['muted']))
    alt = 'Instalar em quatro passos. ' + ' '.join(f'{i + 1}. {a}: {b_}' for i, (a, b_) in enumerate(PASSOS))
    return svg(W, h, ''.join(b), 'gm', alt)


MODULOS = [('FDAIE', 'Assistente local que age no telefone', False),
           ('Música', 'Música, podcasts, audiolivros e histórias', False),
           ('Rádio', 'Rádios de Angola, Portugal e Brasil', False),
           ('Streaming', 'Filmes de domínio público, séries e TV', False),
           ('Treino', 'Planos, sessão guiada e progresso', True),
           ('Leitura', 'Livros de domínio público com marcador', True),
           ('Bíblia', 'Almeida 1911 e planos de leitura', False),
           ('Mapas', 'Tempo e lugares perto de si', False),
           ('Notícias', 'Angola, mundo, tecnologia e espaço', False),
           ('Motivação', 'Frase e desafio do dia', True),
           ('Conversas', 'Mensagens cifradas ponta a ponta', False),
           ('Tema Ponto', 'Fundos, ícones e widgets', True),
           ('Navegador', 'Web com pesquisa privada', False),
           ('Calendário', 'Eventos do aparelho num mês em pontos', True),
           ('Correio', 'Mensagens novas das apps de email', True),
           ('Central', 'Notificações e controlo do telefone', True)]


def modulos(t, k):
    gap, pad = 16, 26
    cols = 4
    cw = (W - (cols - 1) * gap) / cols
    ch = 190
    rows = math.ceil(len(MODULOS) / cols)
    h = rows * ch + (rows - 1) * gap
    b = []
    for i, (nome, desc, off) in enumerate(MODULOS):
        x = (i % cols) * (cw + gap)
        y = (i // cols) * (ch + gap)
        b.append(card(x, y, cw, ch, t, 24))
        m, _ = matrix(nome[0], x + pad, y + 28, 5, 1.9, t['red'] if nome == 'Tema Ponto' else t['ink'])
        b.append(m)
        b.append(label(x + cw - pad, y + 46, f'{i + 1:02d}', t, 'end'))
        b.append(text(x + pad, y + 108, nome, 22, t['ink']))
        for j, ln in enumerate(wrap(desc, 16, cw - 2 * pad)[:2]):
            b.append(text(x + pad, y + 138 + j * 22, ln, 16, t['muted']))
        if off:
            b.append(f'<circle cx="{x + cw - pad - 4}" cy="{y + 103}" r="4" fill="{t["red"]}"/>')
    alt = 'Módulos: ' + '; '.join(f'{n}: {d}' for n, d, _ in MODULOS) + '. O ponto vermelho indica que funciona sem internet.'
    return svg(W, h, ''.join(b), 'gm', alt)


def widgets(t, k):
    """Representação dos cinco widgets nativos do tema Ponto."""
    gap = 20
    h = 420
    b = []
    # relógio
    x, w1 = 0, 380
    b.append(card(x, 0, w1, 260, t, 130))
    s = '14 39'
    mw = mwidth(s, 11)
    m, _ = matrix(s, x + w1 / 2 - mw / 2, 82, 11, 4.2, t['ink'])
    b.append(m)
    b.append(f'<circle class="pulse" cx="{x + w1 / 2}" cy="{82 + 2 * 11}" r="4" fill="{t["red"]}"/>')
    b.append(f'<circle class="pulse" cx="{x + w1 / 2}" cy="{82 + 4 * 11}" r="4" fill="{t["red"]}"/>')
    b.append(label(x + w1 / 2, 206, 'Sáb, 26 Dez', t, 'middle'))
    # leitor
    x2 = w1 + gap
    w2 = W - x2
    b.append(card(x2, 0, w2, 260, t, 36))
    b.append(f'<rect x="{x2 + 32}" y="32" width="196" height="196" rx="24" fill="{t["soft"]}"/>')
    b.append(dotgrid(x2 + 40, 40, 180, 180, 15, t['dim'], 2))
    b.append(f'<circle cx="{x2 + 130}" cy="130" r="26" fill="{t["red"]}"/>')
    b.append(label(x2 + 262, 66, 'A tocar', t))
    b.append(text(x2 + 262, 112, 'Rádio em directo', 30, t['ink']))
    b.append(text(x2 + 262, 146, 'Leitor do NOTHING', 20, t['muted']))
    bar_w = w2 - 262 - 40
    b.append(f'<line x1="{x2 + 262}" y1="184" x2="{x2 + 262 + bar_w}" y2="184" stroke="{t["off"]}" stroke-width="6" stroke-linecap="round"/>')
    b.append(f'<line x1="{x2 + 262}" y1="184" x2="{x2 + 262 + bar_w * .42}" y2="184" stroke="{t["red"]}" stroke-width="6" stroke-linecap="round"/>')
    cx0 = x2 + 262
    ink = t['ink']
    b.append(f'<path d="M{cx0} 214 v22 M{cx0 + 20} 214 l-14 11 l14 11 z" fill="{ink}" stroke="{ink}" stroke-width="2" stroke-linejoin="round"/>')
    b.append(f'<circle cx="{cx0 + 80}" cy="225" r="22" fill="{ink}"/>')
    b.append(f'<path d="M{cx0 + 73} 215 v20 M{cx0 + 87} 215 v20" stroke="{t["card"]}" stroke-width="4" stroke-linecap="round"/>')
    b.append(f'<path d="M{cx0 + 160} 214 v22 M{cx0 + 140} 214 l14 11 l-14 11 z" fill="{ink}" stroke="{ink}" stroke-width="2" stroke-linejoin="round"/>')
    # semana
    y3 = 280
    w3 = 560
    b.append(card(0, y3, w3, 140, t, 30))
    dias = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']
    nivel = [3, 5, 2, 6, 4, 6, 1]
    for i, (d, n) in enumerate(zip(dias, nivel)):
        cx = 50 + i * 70
        for j in range(6):
            on = j < n
            col = (t['red'] if i == 5 else t['ink']) if on else t['off']
            b.append(f'<circle cx="{cx}" cy="{y3 + 104 - j * 13}" r="4.4" fill="{col}"/>')
        b.append(text(cx, y3 + 30, d, 14, t['muted'], 'm', 'middle'))
    # bateria
    x4 = w3 + gap
    w4 = 300
    b.append(card(x4, y3, w4, 140, t, 70))
    s = '86'
    m, _ = matrix(s, x4 + 40, y3 + 40, 8.5, 3.2, t['ink'])
    b.append(m)
    b.append(label(x4 + 160, y3 + 64, 'Bateria', t))
    b.append(label(x4 + 160, y3 + 92, 'A carregar', t, color=t['red']))
    # pesquisa
    x5 = x4 + w4 + gap
    w5 = W - x5
    b.append(card(x5, y3, w5, 140, t, 70))
    b.append(f'<circle cx="{x5 + 64}" cy="{y3 + 66}" r="15" fill="none" stroke="{ink}" stroke-width="3"/>')
    b.append(f'<path d="M{x5 + 75} {y3 + 77} l12 12" stroke="{ink}" stroke-width="3" stroke-linecap="round"/>')
    b.append(label(x5 + 104, y3 + 77, 'Pesquisar', t))
    alt = 'Os cinco widgets nativos do tema Ponto: relógio, leitor de música, semana, bateria e pesquisa.'
    return svg(W, h, ''.join(b), 'gm', alt)


PRINCIPIOS = [('Nunca simula instalações', 'Quando falta uma app, o NOTHING avisa e abre a loja oficial, a página oficial ou uma alternativa interna.'),
              ('Só fontes públicas e legais', 'APIs públicas documentadas, conteúdo de domínio público e serviços oficiais. Nada protegido sem licença.'),
              ('Sem segredos no código', 'Chaves ficam no servidor ou no ficheiro de ambiente. O repositório não guarda credenciais.'),
              ('Funciona sem internet quando pode', 'Cache, última versão guardada e conteúdo próprio quando uma fonte falha.')]


def principios(t, k):
    gap, pad = 20, 34
    cw = (W - gap) / 2
    ch = 220
    h = 2 * ch + gap
    b = []
    for i, (tit, body) in enumerate(PRINCIPIOS):
        x = (i % 2) * (cw + gap)
        y = (i // 2) * (ch + gap)
        b.append(card(x, y, cw, ch, t, 26))
        b.append(f'<circle cx="{x + pad + 5}" cy="{y + 50}" r="6" fill="{t["red"]}"/>')
        b.append(text(x + pad + 24, y + 58, tit, 24, t['ink']))
        for j, ln in enumerate(wrap(body, 19, cw - 2 * pad)):
            b.append(text(x + pad, y + 112 + j * 28, ln, 19, t['muted']))
    alt = 'Princípios. ' + ' '.join(f'{a}: {b_}' for a, b_ in PRINCIPIOS)
    return svg(W, h, ''.join(b), 'g', alt)


SECCOES = [('instalar', 'INSTALAR'), ('modulos', 'APPS DO NOTHING'), ('ecra', 'ECRÃ INICIAL'), ('tema', 'TEMA PONTO'), ('principios', 'PRINCÍPIOS'),
           ('documentacao', 'DOCUMENTAÇÃO')]


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    for k, t in TH.items():
        for name, fn in [('hero', hero), ('botao', botao), ('numeros', numeros), ('passos', passos),
                         ('modulos', modulos), ('widgets', widgets), ('principios', principios)]:
            (out / f'{name}-{k}.svg').write_text(fn(t, k), encoding='utf-8')
        for i, (slug, s) in enumerate(SECCOES, 1):
            (out / f'titulo-{slug}-{k}.svg').write_text(titulo(t, i, s), encoding='utf-8')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
