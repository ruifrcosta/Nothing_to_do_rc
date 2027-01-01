#!/usr/bin/env python3
"""Gera as imagens SVG do README do FDAIE OS, no estilo da marca FDE/AI (preto, osso e vermelho, letra FDAIE).

Uso: python3 scripts/readme/gerar.py .github/readme
A letra vem de scripts/readme/fontes (WOFF2 e larguras), preparada por scripts/readme/fontes.py.
As apps e as versões são lidas de apps/*/package.json, para o README não ficar atrás do código.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from marca_svg import (TH, W, barras, cantos, cartao, etiqueta, grelha, matriz, mira, quebrar, svg, texto,  # noqa: E402
                       titulo, tw)
from diagramas import agente, arquitectura, camadas, roteiro  # noqa: E402

RAIZ = Path(__file__).resolve().parents[2]


def ler_apps():
    """Nome, versão e descrição de cada app em apps/<pasta>/package.json."""
    out = {}
    for p in sorted((RAIZ / 'apps').glob('*/package.json')):
        d = json.loads(p.read_text(encoding='utf-8'))
        out[p.parent.name] = {'nome': d.get('nothing', {}).get('nome') or p.parent.name, 'versao': d.get('version', ''),
                              'descricao': d.get('description', '')}
    return out


APPS = ler_apps()
# Grupos do README. Cada pasta de apps/ tem de aparecer uma vez (main confirma).
GRUPOS = [
    ('Dia a dia', ['agenda', 'tarefas', 'notas', 'relogio', 'correio', 'carteira']),
    ('Ouvir e ver', ['musica', 'radio', 'streaming', 'anime', 'som']),
    ('Ler e aprender', ['leitura', 'biblia', 'estudo', 'academia', 'noticias', 'pdf', 'motivacao']),
    ('Saúde e família', ['saude', 'treino', 'familia']),
    ('Ligar e explorar', ['chat', 'navegador', 'mapas', 'ficheiros']),
    ('Loja e dados', ['store', 'catalogo']),
]
N_TEMAS = 46
N_FUNDOS = 10
# Testes automáticos (npm test -- --ci): 2067 a 01/01/2027. A imagem mostra o patamar, para não envelhecer a cada teste.
N_TESTES = '2000+'


def hero(t, k):
    h = 520
    b = [f'<rect width="{W}" height="{h}" rx="14" fill="{t["bg"]}"/>', grelha(0, 0, W, h, 60, t['grid'], 30, 40)]
    # Círculo vermelho com anel tracejado e mira, como o fundo Grelha.
    cx, cy, r = 1012, 262, 96
    b.append(f'<circle cx="{cx}" cy="{cy}" r="{r * 1.55:.0f}" fill="none" stroke="{t["dim"]}" stroke-width="1.5" stroke-dasharray="8 8"/>')
    b.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{t["red"]}"/>')
    b.append(mira(cx, cy + r * 1.55, 16, t['red'], 2.5))
    b.append(mira(1120, 70, 12, t['muted']))
    b.append(mira(640, 470, 12, t['muted']))
    b.append(matriz(1040, 420, 6, 4, 14, 2.2, t['dim']))
    b.append(cantos(28, 28, W - 56, h - 56, 34, t['red'], 3))
    b.append(etiqueta(72, 92, 'Forward Deployed AI Engineering', t, cor=t['ink']))
    b.append(texto(68, 226, 'FDAIE OS', 112, t['ink'], 'd', espaco=-2, cls='in'))
    bb, _ = barras(72 + tw('FDAIE OS', 112, 'd', -2) + 22, 226, 58, t['red'], 'pisca')
    b.append(bb)
    for i, ln in enumerate(quebrar(f'Ecrã inicial para Android e {len(APPS)} apps, com o agente FDAIE a correr no telefone. '
                                   'Sem contas obrigatórias, sem publicidade, código aberto.', 26, 660)):
        b.append(texto(72, 300 + i * 38, ln, 26, t['muted']))
    bb, lw = barras(72, 444, 14, t['red'])
    b.append(bb)
    b.append(etiqueta(72 + lw + 14, 443, 'Think. Engineer. Execute.', t, cor=t['ink']))
    return svg(W, h, ''.join(b), 'dtm', f'FDAIE OS. Ecrã inicial para Android e {len(APPS)} apps, com o agente FDAIE no telefone. '
               'Think. Engineer. Execute.')


def botao(t, k):
    h = 112
    sub = 'ANDROID 8 OU SUPERIOR, VERSÃO MAIS RECENTE'
    w = int(120 + max(tw('DESCARREGAR APK', 34, 'd', -0.5), tw(sub, 13, 'm', 2.6)) + 56)
    b = [f'<rect x="0" y="0" width="{w}" height="{h}" rx="10" fill="{t["red"]}"/>',
         f'<g transform="translate(46,{h / 2 - 22})"><path d="M22 2 v30 M8 20 l14 14 l14 -14 M4 42 h36" fill="none" '
         f'stroke="{t["on_red"]}" stroke-width="4" stroke-linecap="square"/></g>',
         texto(120, 58, 'DESCARREGAR APK', 34, t['on_red'], 'd', espaco=-0.5),
         texto(120, 86, sub, 13, t['on_red'], 'm', espaco=2.6, extra=' opacity="0.9"')]
    return svg(w, h, ''.join(b), 'dm', 'Descarregar o APK do FDAIE OS')


def numeros(t, k):
    itens = [(str(len(APPS)), 'apps, cada uma com versão própria'), (N_TESTES, 'testes automáticos'),
             (str(N_TEMAS), 'temas completos'), ('MIT', 'licença do código')]
    gap = 16
    cw = (W - 3 * gap) / 4
    h = 176
    b = []
    for i, (n, lab) in enumerate(itens):
        x = i * (cw + gap)
        b.append(cartao(x, 0, cw, h, t))
        b.append(texto(x + 28, 96, n, 64, t['red'] if i == 0 else t['ink'], 'd', espaco=-1.5))
        for j, ln in enumerate(quebrar(lab.upper(), 13, cw - 56, 'm', 2.6)):
            b.append(etiqueta(x + 28, 134 + j * 20, ln, t, tamanho=13))
        if i == 0:
            b.append(cantos(x + 10, 10, cw - 20, h - 20, 14, t['red'], 2))
    return svg(W, h, ''.join(b), 'dm', f'{len(APPS)} apps, mais de 2000 testes automáticos, {N_TEMAS} temas, licença MIT')


PASSOS = [('Descarregar', 'No telefone, toque em Descarregar APK ou use o Obtainium.'),
          ('Permitir', 'Autorize instalar apps desconhecidas quando o Android pedir.'),
          ('Instalar', 'Se o Play Protect avisar, toque em Instalar mesmo assim.'),
          ('Ecrã inicial', 'Escolha o FDAIE OS como ecrã inicial quando a app pedir.')]


def passos(t, k):
    gap, pad = 16, 28
    cw = (W - 3 * gap) / 4
    h = 280
    b = []
    for i, (tit, corpo) in enumerate(PASSOS):
        x = i * (cw + gap)
        b.append(cartao(x, 0, cw, h, t))
        b.append(texto(x + pad, 82, f'0{i + 1}', 52, t['red'] if i == 0 else t['ink'], 'd', espaco=-1))
        if i < 3:
            b.append(f'<path d="M{x + cw - 50} 64 h20 m-8 -8 l8 8 l-8 8" fill="none" stroke="{t["muted"]}" stroke-width="2"/>')
        b.append(texto(x + pad, 136, tit, 24, t['ink'], 'b'))
        for j, ln in enumerate(quebrar(corpo, 18, cw - 2 * pad)):
            b.append(texto(x + pad, 176 + j * 27, ln, 18, t['muted']))
    alt = 'Instalar em quatro passos. ' + ' '.join(f'{i + 1}. {a}: {c}' for i, (a, c) in enumerate(PASSOS))
    return svg(W, h, ''.join(b), 'dtbm', alt)


def apps(t, k):
    gap, pad = 16, 26
    cols = 3
    cw = (W - (cols - 1) * gap) / cols
    altura = [92 + len(ids) * 34 + 20 for _, ids in GRUPOS]
    linhas = [max(altura[i:i + cols]) for i in range(0, len(GRUPOS), cols)]
    h = sum(linhas) + gap * (len(linhas) - 1)
    b = []
    y = 0
    for li, lh in enumerate(linhas):
        for ci in range(cols):
            gi = li * cols + ci
            if gi >= len(GRUPOS):
                break
            nome, ids = GRUPOS[gi]
            x = ci * (cw + gap)
            b.append(cartao(x, y, cw, lh, t))
            bb, lw = barras(x + pad, y + 46, 14, t['red'])
            b.append(bb)
            b.append(etiqueta(x + pad + lw + 12, y + 45, nome, t, cor=t['ink']))
            b.append(etiqueta(x + cw - pad, y + 45, f'{len(ids):02d}', t, 'end'))
            b.append(f'<line x1="{x + pad}" y1="{y + 66}" x2="{x + cw - pad}" y2="{y + 66}" stroke="{t["line"]}" stroke-width="1"/>')
            for j, a in enumerate(ids):
                yy = y + 100 + j * 34
                b.append(texto(x + pad, yy, APPS[a]['nome'], 20, t['ink'], 'b'))
                b.append(texto(x + cw - pad, yy - 1, f'v{APPS[a]["versao"]}', 13, t['muted'], 'm', 'end', espaco=1))
        y += lh + gap
    alt = 'As apps do FDAIE OS. ' + ' '.join(f'{n}: ' + ', '.join(APPS[a]['nome'] for a in ids) + '.' for n, ids in GRUPOS)
    return svg(W, h, ''.join(b), 'bm', alt)


DESTAQUES = [('Personalizar', 'Tema, cores, letra, fundo, ícones, widgets, disposição, teclado e centro num só ecrã, com pré-visualização e Desfazer.'),
             ('Letra FDAIE', 'Tipografia própria derivada de letras livres: Display pesado, texto, itálico estreito e mono.'),
             ('Centro próprio', 'Notificações e controlos desenhados pelo FDAIE OS, com o tema e a letra escolhidos.'),
             ('Apps como apps reais', 'Cada app abre na sua tarefa do Android, com cartão nos Recentes e ícone próprio.'),
             ('Agente local', 'O FDAIE percebe pedidos em português e age nas apps, com modelo no telefone ou sem modelo.'),
             ('Família com consentimento', 'Localização, lugares e tempo de ecrã só com a aceitação de cada membro, cifrado ponta a ponta.'),
             ('Teclado', 'Teclado próprio em Kotlin, com as cores do tema e sem internet.'),
             ('Fundos animados', 'Grelha, faixa, desenho técnico e as três barras, e cenas vivas que reagem ao toque.')]


def destaques(t, k):
    gap, pad = 16, 26
    cols = 4
    cw = (W - (cols - 1) * gap) / cols
    ch = 236
    linhas = (len(DESTAQUES) + cols - 1) // cols
    h = linhas * ch + (linhas - 1) * gap
    b = []
    for i, (tit, corpo) in enumerate(DESTAQUES):
        x = (i % cols) * (cw + gap)
        y = (i // cols) * (ch + gap)
        b.append(cartao(x, y, cw, ch, t))
        b.append(etiqueta(x + pad, y + 40, f'{i + 1:02d}', t, cor=t['red']))
        b.append(mira(x + cw - pad - 8, y + 35, 8, t['muted']))
        tl = quebrar(tit, 22, cw - 2 * pad, 'b')
        for j, ln in enumerate(tl):
            b.append(texto(x + pad, y + 80 + j * 28, ln, 22, t['ink'], 'b'))
        y0 = y + 80 + len(tl) * 28 + 6
        for j, ln in enumerate(quebrar(corpo, 16, cw - 2 * pad)[:5]):
            b.append(texto(x + pad, y0 + j * 23, ln, 16, t['muted']))
    alt = 'Destaques. ' + ' '.join(f'{a}: {c}' for a, c in DESTAQUES)
    return svg(W, h, ''.join(b), 'tbm', alt)


PRINCIPIOS = [('Privacidade', 'Os dados ficam no telefone por omissão. Sem contas obrigatórias, sem publicidade, sem rastreio.'),
              ('Agente no telefone', 'O FDAIE corre no aparelho. A conversa, a memória e as tarefas não saem do telefone.'),
              ('Código aberto', 'Licença MIT. Letras SIL OFL. Cada dependência com licença verificada.'),
              ('Fontes legais', 'APIs públicas, domínio público e serviços oficiais. Nunca simula instalações de outras apps.')]


def principios(t, k):
    gap, pad = 16, 32
    cw = (W - gap) / 2
    ch = 196
    h = 2 * ch + gap
    b = []
    for i, (tit, corpo) in enumerate(PRINCIPIOS):
        x = (i % 2) * (cw + gap)
        y = (i // 2) * (ch + gap)
        b.append(cartao(x, y, cw, ch, t))
        bb, lw = barras(x + pad, y + 58, 18, t['red'])
        b.append(bb)
        b.append(texto(x + pad + lw + 16, y + 58, tit, 26, t['ink'], 'b'))
        for j, ln in enumerate(quebrar(corpo, 19, cw - 2 * pad)):
            b.append(texto(x + pad, y + 106 + j * 28, ln, 19, t['muted']))
    alt = 'Princípios. ' + ' '.join(f'{a}: {c}' for a, c in PRINCIPIOS)
    return svg(W, h, ''.join(b), 'tb', alt)


def logo(t, k):
    s = 192
    b = [f'<rect x="0.5" y="0.5" width="{s - 1}" height="{s - 1}" rx="36" fill="{t["bg"]}" stroke="{t["line"]}"/>',
         cantos(22, 22, s - 44, s - 44, 22, t['red'], 4),
         texto(s / 2, 112, 'FDAIE', 44, t['ink'], 'd', 'middle', espaco=-1)]
    bb, lw = barras(0, 0, 18, t['red'])
    b.append(f'<g transform="translate({s / 2 - lw / 2:.1f},146)">{bb}</g>')
    return svg(s, s, ''.join(b), 'd', 'Logótipo do FDAIE OS: a palavra FDAIE e as três barras vermelhas')


SECCOES = [('conceito', 'Conceito'), ('distingue', 'O que o distingue'), ('estado', 'Estado actual'), ('apps', 'Apps'),
           ('arquitectura', 'Arquitectura'), ('dependencias', 'Dependências'), ('backend', 'Backend'),
           ('distribuicao', 'Distribuição'), ('problemas', 'Problemas conhecidos'), ('roteiro', 'Roteiro'),
           ('desenvolvimento', 'Desenvolvimento')]

# Roteiro por horizonte (docs/ROTEIRO.md tem o detalhe de cada linha).
HORIZONTES = [
    ('Próximas semanas', ['Chave de assinatura própria e APK de lançamento', 'Aplicar as migrações 006 a 013 e publicar '
                          'as funções em falta', 'Correr os planos de teste no Samsung e no Huawei',
                          'Decidir o nome público: FDAIE ou NOTHING', 'Registo na verificação de programadores Android']),
    ('Próximos meses', ['Primeiras lojas: APKPure, Uptodown, AppGallery, F-Droid próprio', 'Play Store com '
                        'NOTHING_CANAL=play e teste fechado', 'Sincronização cifrada ponta a ponta',
                        'Letra FDAIE no teclado nativo', 'Apps no iPhone: fase 1 com EAS Build']),
    ('Longo prazo', ['FDAIE OS: ROM LineageOS no Pixel 8a', 'IA do FDAIE como serviço do sistema',
                     'Tablet com ecrã inicial em dois painéis', 'Computador: FDAIE Estação',
                     'Hardware próprio com fabricante contratado']),
]


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    todos = {p.parent.name for p in (RAIZ / 'apps').glob('*/package.json')}
    agrupados = [a for _, ids in GRUPOS for a in ids]
    if sorted(agrupados) != sorted(todos):
        sys.exit(f'GRUPOS não bate certo com apps/: faltam {sorted(todos - set(agrupados))}, a mais {sorted(set(agrupados) - todos)}')
    for k, t in TH.items():
        for nome, fn in [('hero', hero), ('botao', botao), ('numeros', numeros), ('passos', passos), ('apps', apps),
                         ('destaques', destaques), ('principios', principios), ('logo', logo)]:
            (out / f'{nome}-{k}.svg').write_text(fn(t, k), encoding='utf-8')
        for nome, fn in [('arquitectura', lambda tt: arquitectura(tt, APPS)), ('camadas', camadas), ('agente', agente),
                         ('roteiro', lambda tt: roteiro(tt, HORIZONTES))]:
            (out / f'{nome}-{k}.svg').write_text(fn(t), encoding='utf-8')
        for i, (slug, s) in enumerate(SECCOES, 1):
            (out / f'titulo-{slug}-{k}.svg').write_text(titulo(t, i, s), encoding='utf-8')
    # Títulos de secções que já não existem saem, para a pasta ter só o que o README usa.
    validos = {f'titulo-{slug}-{k}.svg' for slug, _ in SECCOES for k in TH}
    for velho in out.glob('titulo-*.svg'):
        if velho.name not in validos:
            velho.unlink()
    print(f'{len(list(out.glob("*.svg")))} imagens em {out}')


if __name__ == '__main__':
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else RAIZ / '.github' / 'readme')
