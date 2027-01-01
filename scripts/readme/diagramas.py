#!/usr/bin/env python3
"""Diagramas do README no estilo da marca FDE/AI: arquitectura, camadas, agente FDAIE e roteiro.

Usados por scripts/readme/gerar.py. Sem dependências: só as peças de marca_svg.py.
"""
from marca_svg import W, barras, cantos, cartao, etiqueta, mira, quebrar, svg, texto, tw

# Módulos Expo do código nativo (modules/ponto/expo-module.config.json), com o nome que se vê no README.
MODULOS_KOTLIN = ['Ponto: apps, ícones, widgets', 'Extra', 'Sistema e autorizações', 'Centro próprio', 'Teclado',
                  'Fundos e fundo animado', 'Relógio e alarmes', 'Ficheiros', 'PDF nativo', 'Câmara', 'Correio IMAP',
                  'Bloqueio de anúncios', 'Família', 'Gaveta', 'Apps como tarefas', 'Watch', 'Perto de mim']


def seta(x1, y1, x2, y2, cor, e=1.5, tracejado=False):
    """Linha com ponta de seta em x2, y2 (só horizontais, verticais ou inclinadas suaves)."""
    import math
    ang = math.atan2(y2 - y1, x2 - x1)
    a, b = ang + math.radians(150), ang - math.radians(150)
    p1 = (x2 + 9 * math.cos(a), y2 + 9 * math.sin(a))
    p2 = (x2 + 9 * math.cos(b), y2 + 9 * math.sin(b))
    dash = ' stroke-dasharray="5 5"' if tracejado else ''
    return (f'<path d="M{x1:.1f} {y1:.1f} L{x2:.1f} {y2:.1f}" stroke="{cor}" stroke-width="{e}" fill="none"{dash}/>'
            f'<path d="M{p1[0]:.1f} {p1[1]:.1f} L{x2:.1f} {y2:.1f} L{p2[0]:.1f} {p2[1]:.1f}" stroke="{cor}" '
            f'stroke-width="{e}" fill="none"/>')


def fichas(x, y, largura, nomes, t, tamanho=14, f='b', alto=30, gap=8, destaque=()):
    """Etiquetas em fila, a quebrar linha quando não cabem. Devolve o SVG e a altura ocupada."""
    partes, cx, cy = [], x, y
    for n in nomes:
        w = tw(n, tamanho, f) + 22
        if cx + w > x + largura and cx > x:
            cx, cy = x, cy + alto + gap
        cor = t['red'] if n in destaque else t['line']
        partes.append(f'<rect x="{cx + .5:.1f}" y="{cy + .5:.1f}" width="{w - 1:.1f}" height="{alto - 1}" rx="6" '
                      f'fill="{t["bg"]}" stroke="{cor}"/>')
        partes.append(texto(cx + 11, cy + alto / 2 + tamanho * 0.36, n, tamanho, t['ink'], f))
        cx += w + gap
    return ''.join(partes), cy + alto - y


def caixa(x, y, w, h, t, rotulo, titulo, corpo='', destaque=False, tam=15):
    """Cartão com etiqueta em mono, título e texto de apoio."""
    b = [cartao(x, y, w, h, t)]
    if destaque:
        b.append(cantos(x + 6, y + 6, w - 12, h - 12, 12, t['red'], 2))
    b.append(etiqueta(x + 20, y + 30, rotulo, t, cor=t['red'] if destaque else None, tamanho=12))
    b.append(texto(x + 20, y + 58, titulo, 20, t['ink'], 'b'))
    for j, ln in enumerate(quebrar(corpo, tam, w - 52)[:4]):
        b.append(texto(x + 20, y + 84 + j * 21, ln, tam, t['muted']))
    return ''.join(b)


def arquitectura(t, apps):
    """Pilha de camadas à esquerda (launcher até Android) e serviços de fora à direita."""
    gap, lx, lw = 12, 0, 790
    rx, rw = 830, W - 830
    nomes = [a['nome'] for a in apps.values()]
    chips_apps, h_apps = fichas(lx + 20, 0, lw - 40, nomes, t, 14)
    chips_kt, h_kt = fichas(lx + 20, 0, lw - 40, MODULOS_KOTLIN, t, 13, alto=28)
    linhas = [
        ('launcher/', 'Launcher: ecrã inicial do Android', 'Início com 15 disposições, gaveta por categorias, Personalizar, '
         'centro próprio, Recentes, FDAIE e Dados.', 112, None),
        ('apps/<nome>', f'{len(apps)} apps, cada uma com versão e APK próprios', '', 74 + h_apps, chips_apps),
        ('packages/services', 'Serviços partilhados', 'Agente, contas e sincronização, media, família, centro, dados, '
         'gerador de widgets, configuração inicial.', 112, None),
        ('packages/ui', 'Sistema de desenho', 'Componentes, motivos da marca, ícones de traço fino, movimento.', 92, None),
        ('packages/core', 'Núcleo', 'Navegação, dados locais (SQLite), temas e letra, rede com cache, registo de módulos, '
         'modelo local.', 112, None),
        ('packages/native', 'Ponte nativa', 'Funções tipadas sobre o módulo Kotlin, usadas pelo núcleo, pelos serviços e pelas apps.', 92,
         None),
        ('modules/ponto', f'Código nativo em Kotlin: {len(MODULOS_KOTLIN)} módulos Expo', '', 74 + h_kt, chips_kt),
    ]
    topo = 0
    b, ys = [], []
    y = topo
    for rot, tit, corpo, h, extra in linhas:
        ys.append((y, h))
        b.append(caixa(lx, y, lw, h, t, rot, tit, corpo, destaque=(rot == 'launcher/')))
        if extra:
            b.append(f'<g transform="translate(0,{y + 72})">{extra}</g>')
        y += h + gap
    # Base: Android.
    b.append(f'<rect x="{lx}" y="{y}" width="{lw}" height="56" rx="10" fill="{t["ink"]}"/>')
    b.append(etiqueta(lx + 20, y + 34, 'Android 8 ou superior, armeabi-v7a e arm64-v8a', t, cor=t['bg'], tamanho=13))
    h_total = y + 56
    # Serviços de fora, alinhados com a camada que os usa.
    fora = [
        (0, 'os/', 'FDAIE OS', 'Overlays RRO e produto para uma ROM LineageOS. Em preparação.'),
        (1, 'rede', 'Fontes públicas', 'Audius, Jamendo, Internet Archive, OpenStreetMap, Open-Meteo, Wikipedia e outras, '
         'por packages/core/http.ts.'),
        (2, 'db/neon', 'Neon, projecto FDAIE', 'Neon Auth, Data API com RLS, Realtime e Neon Functions. Postgres 18.'),
        (4, 'a pedido', 'Hugging Face', 'Modelos GGUF do FDAIE, descarregados uma vez, com a licença à vista.'),
        (6, 'watch/', 'NOTHING Watch', 'App Wear OS em Kotlin e Compose: jejum, água, passos, música.'),
    ]
    for i, rot, tit, corpo in fora:
        yy, hh = ys[i]
        hh = max(hh, 112)
        b.append(caixa(rx, yy, rw, min(hh, 132), t, rot, tit, corpo, tam=14))
        cy = yy + 44
        b.append(seta(lw + 4, cy, rx - 6, cy, t['muted'], 1.5, tracejado=True))
    alt = ('Arquitectura do FDAIE OS. À esquerda, as camadas de cima para baixo: launcher, apps, packages/services, '
           'packages/ui, packages/core, packages/native, o módulo Kotlin modules/ponto e o Android. À direita, o que fica '
           'fora do telefone: FDAIE OS em preparação, fontes públicas, Neon, Hugging Face e o relógio Wear OS.')
    return svg(W, h_total, ''.join(b), 'bm', alt)


CAMADAS = [('native', 'nada do projecto'), ('core', 'native'), ('ui', 'core, native'), ('services', 'core, ui, native'),
           ('apps/<nome>', 'services, ui, core, native'), ('launcher', 'tudo')]


def camadas(t):
    gap = 30
    cw = (W - gap * (len(CAMADAS) - 1)) / len(CAMADAS)
    h = 250
    b = []
    for i, (nome, pode) in enumerate(CAMADAS):
        x = i * (cw + gap)
        b.append(cartao(x, 0, cw, 170, t))
        if i == len(CAMADAS) - 1:
            b.append(cantos(x + 6, 6, cw - 12, 158, 12, t['red'], 2))
        b.append(etiqueta(x + 18, 32, f'{i + 1:02d}', t, cor=t['red'], tamanho=12))
        b.append(texto(x + 18, 72, nome, 21 if len(nome) < 10 else 18, t['ink'], 'b'))
        b.append(etiqueta(x + 18, 108, 'importa', t, tamanho=11))
        for j, ln in enumerate(quebrar(pode, 15, cw - 36)):
            b.append(texto(x + 18, 132 + j * 20, ln, 15, t['muted']))
        if i:
            b.append(seta(x - 4, 85, x - gap + 6, 85, t['red'], 2))
    bb, lw = barras(0, 222, 14, t['red'])
    b.append(bb)
    b.append(texto(lw + 14, 221, 'Cada camada só importa as que estão à esquerda. Uma app nunca importa outra: o que duas '
                   'apps partilham passa para services.', 16, t['muted']))
    alt = ('Regras de dependência: ' + '; '.join(f'{n} importa {p}' for n, p in CAMADAS) +
           '. Uma app nunca importa outra. Verificado por __tests__/arquitectura.test.ts.')
    return svg(W, h, ''.join(b), 'tbm', alt)


def agente(t):
    gap = 24
    ws = [150, 178, 262, 178, 178, 134]
    xs = []
    x = 0
    for w in ws:
        xs.append(x)
        x += w + gap
    meio_h, meio_g = 118, 14
    alto = 3 * meio_h + 2 * meio_g
    cy = alto / 2
    b = []

    def bloco(i, y, h, rot, tit, corpo, destaque=False):
        b.append(cartao(xs[i], y, ws[i], h, t))
        if destaque:
            b.append(cantos(xs[i] + 6, y + 6, ws[i] - 12, h - 12, 10, t['red'], 2))
        b.append(etiqueta(xs[i] + 16, y + 26, rot, t, cor=t['red'] if destaque else None, tamanho=11))
        tl = quebrar(tit, 17, ws[i] - 32, 'b')
        for j, ln in enumerate(tl):
            b.append(texto(xs[i] + 16, y + 50 + j * 21, ln, 17, t['ink'], 'b'))
        y0 = y + 50 + len(tl) * 21 + 2
        for j, ln in enumerate(quebrar(corpo, 13, ws[i] - 32)[:max(0, int((y + h - y0 - 6) // 18))]):
            b.append(texto(xs[i] + 16, y0 + j * 18, ln, 13, t['muted']))

    hb = 214
    yb = cy - hb / 2
    bloco(0, yb, hb, 'entrada', 'Pedido', 'Texto ou voz, no chat, na barra do início ou na pesquisa.')
    bloco(1, yb, hb, 'turno.ts', 'Decidir o turno', 'Pergunta pendente, recusas, perfil, contas, seguimentos e '
          'correcções.')
    meio = [('intencao.ts', 'Caminho rápido', 'Intenções em português, horas, números e nomes. Sem modelo.'),
            ('indice.ts', 'Índice local', 'BM25 sobre notas, tarefas, agenda, despesas, treinos e métricas.'),
            ('llm.ts', 'Modelo no telefone', 'llama.rn com JSON restrito às ferramentas oferecidas.')]
    for k, (rot, tit, corpo) in enumerate(meio):
        y = k * (meio_h + meio_g)
        bloco(2, y, meio_h, rot, tit, corpo, destaque=(k == 0))
        b.append(seta(xs[1] + ws[1] + 4, cy, xs[2] - 6, y + meio_h / 2, t['muted']))
        b.append(seta(xs[2] + ws[2] + 4, y + meio_h / 2, xs[3] - 6, cy, t['muted']))
    bloco(3, yb, hb, 'segurança', 'Regras de segurança', 'Risco de cada passo, confirmação do que sai do telefone, '
          'conteúdo de fora marcado.')
    bloco(4, yb, hb, 'apps/*/tools.ts', 'Ferramentas das apps', 'Leitura, escrita e externas, com Desfazer e '
          'métricas das apps.')
    bloco(5, yb, hb, 'saída', 'Resposta', 'Passos à vista, registo e Desfazer.', destaque=True)
    for i in (0, 3, 4):
        b.append(seta(xs[i] + ws[i] + 4, cy, xs[i + 1] - 6, cy, t['red'], 2))
    alt = ('Agente FDAIE: o pedido passa pela decisão do turno, depois pelo caminho rápido sem modelo, pelo índice local '
           'ou pelo modelo no telefone, pelas regras de segurança e pelas ferramentas das apps, e termina na resposta '
           'com registo e Desfazer. Tudo corre no telefone.')
    return svg(W, alto, ''.join(b), 'tbm', alt)


def roteiro(t, horizontes):
    gap, pad = 16, 26
    cols = len(horizontes)
    cw = (W - (cols - 1) * gap) / cols
    alturas = []
    for _, itens in horizontes:
        n = sum(len(quebrar(i, 16, cw - 2 * pad - 30)) for i in itens)
        alturas.append(92 + n * 22 + len(itens) * 12 + 14)
    h = max(alturas)
    b = []
    for c, (nome, itens) in enumerate(horizontes):
        x = c * (cw + gap)
        b.append(cartao(x, 0, cw, h, t))
        if c == 0:
            b.append(cantos(x + 8, 8, cw - 16, h - 16, 14, t['red'], 2))
        bb, lw = barras(x + pad, 46, 14, t['red'])
        b.append(bb)
        b.append(etiqueta(x + pad + lw + 12, 45, nome, t, cor=t['ink']))
        b.append(f'<line x1="{x + pad}" y1="64" x2="{x + cw - pad}" y2="64" stroke="{t["line"]}" stroke-width="1"/>')
        y = 96
        for k, it in enumerate(itens):
            b.append(etiqueta(x + pad, y, f'{k + 1:02d}', t, cor=t['red'] if c == 0 else None, tamanho=12))
            for j, ln in enumerate(quebrar(it, 16, cw - 2 * pad - 30)):
                b.append(texto(x + pad + 30, y + j * 22, ln, 16, t['ink']))
            y += len(quebrar(it, 16, cw - 2 * pad - 30)) * 22 + 12
        b.append(mira(x + cw - pad - 6, 40, 7, t['muted']))
    alt = 'Roteiro. ' + ' '.join(f'{n}: ' + '; '.join(i) + '.' for n, i in horizontes)
    return svg(W, h, ''.join(b), 'tm', alt)
