#!/usr/bin/env python3
"""Constrói a letra FDAIE a partir de letras SIL OFL 1.1 sem Reserved Font Name.

Bases (OFL 1.1, sem nome reservado na linha de copyright, por isso podem ser modificadas com outro nome):
  Archivo (Omnibus-Type, google/fonts ofl/archivo): Display, Display Itálico, Texto Normal, Médio e Negrito.
  JetBrains Mono (JetBrains, google/fonts ofl/jetbrainsmono): Mono.

Alterações (registadas em FONTLOG-Propria.txt): instâncias fixas das letras variáveis, barra (/) redesenhada como o
traço inclinado da marca FDE/AI, espaçamento apertado no Display, inclinação maior no Display Itálico, nomes
todos trocados para FDAIE, subconjunto latino com português, sem ligaduras contextuais no Mono.

Uso (precisa de fonttools; um venv em /tmp chega):
  python3 -m venv /tmp/fvenv && /tmp/fvenv/bin/pip install fonttools
  /tmp/fvenv/bin/python scripts/letra-fdaie/construir.py [pasta-das-fontes]
  node scripts/letra-propria.mjs

Sem pasta, descarrega as fontes do repositório google/fonts para /tmp/letra-fdaie-fontes.
Escreve assets/fonts/Propria-*.ttf, LICENCA-Propria.txt e FONTLOG-Propria.txt.
"""
import math
import sys
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable
from fontTools.varLib import instancer

RAIZ = Path(__file__).resolve().parents[2]
SAIDA = RAIZ / 'assets' / 'fonts'
BASE_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl'
FONTES = {
    'Archivo.ttf': f'{BASE_URL}/archivo/Archivo%5Bwdth%2Cwght%5D.ttf',
    'Archivo-Italic.ttf': f'{BASE_URL}/archivo/Archivo-Italic%5Bwdth%2Cwght%5D.ttf',
    'JetBrainsMono.ttf': f'{BASE_URL}/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf',
    'OFL-Archivo.txt': f'{BASE_URL}/archivo/OFL.txt',
    'OFL-JetBrainsMono.txt': f'{BASE_URL}/jetbrainsmono/OFL.txt',
}

VERSAO = '1.000'
FAMILIA = 'FDAIE'
FABRICANTE = 'FDE/AI'
URL = 'https://github.com/ruifrcosta/Nothing_to_do_rc'
# 31/12/2026 00:00 UTC em segundos desde 1904 (formato da tabela head).
DATA = 1798675200 + 2082844800

# Estilos: ficheiro, base, eixos, nomes, peso, largura (OS/2), itálico, espaçamento (unidades por letra, em 1000),
# inclinação extra (graus) e se a barra é redesenhada.
ESTILOS = [
    dict(ficheiro='Propria-Display', base='Archivo.ttf', eixos={'wght': 860, 'wdth': 108}, sub='Display Black',
         fam1='FDAIE Display Black', sub2='Regular', peso=900, largura=6, italico=False, aperto=-10, inclina=0, barra=True),
    dict(ficheiro='Propria-Italic', base='Archivo-Italic.ttf', eixos={'wght': 900, 'wdth': 70}, sub='Display Black Condensed Italic',
         fam1='FDAIE Display Black Condensed', sub2='Italic', peso=900, largura=3, italico=True, aperto=-8, inclina=5, barra=True),
    dict(ficheiro='Propria-Regular', base='Archivo.ttf', eixos={'wght': 400, 'wdth': 100}, sub='Text Regular',
         fam1='FDAIE Text', sub2='Regular', peso=400, largura=5, italico=False, aperto=0, inclina=0, barra=True),
    dict(ficheiro='Propria-Medium', base='Archivo.ttf', eixos={'wght': 540, 'wdth': 100}, sub='Text Medium',
         fam1='FDAIE Text Medium', sub2='Regular', peso=500, largura=5, italico=False, aperto=0, inclina=0, barra=True),
    dict(ficheiro='Propria-Bold', base='Archivo.ttf', eixos={'wght': 720, 'wdth': 100}, sub='Text Bold',
         fam1='FDAIE Text', sub2='Bold', peso=700, largura=5, italico=False, aperto=-4, inclina=0, barra=True),
    dict(ficheiro='Propria-Mono', base='JetBrainsMono.ttf', eixos={'wght': 420}, sub='Mono Regular',
         fam1='FDAIE Mono', sub2='Regular', peso=400, largura=5, italico=False, aperto=0, inclina=0, barra=False),
]

# Latim básico, Latim-1, Latim estendido A (cobre o português e as línguas latinas vizinhas), acentos soltos,
# pontuação geral, moedas (euro), setas simples e símbolos de uso corrente.
UNICODES = (
    list(range(0x20, 0x7F)) + list(range(0xA0, 0x180)) + [0x192, 0x1FA, 0x1FB, 0x1FC, 0x1FD, 0x1FE, 0x1FF, 0x218, 0x219, 0x21A, 0x21B]
    + list(range(0x2C6, 0x2DE)) + list(range(0x300, 0x30D)) + [0x323, 0x326, 0x327, 0x328]
    + list(range(0x2010, 0x2028)) + list(range(0x2030, 0x203B)) + [0x2044, 0x20AC, 0x20BF, 0x2116, 0x2122, 0x2126]
    + list(range(0x2190, 0x2196)) + [0x2202, 0x2206, 0x220F, 0x2211, 0x2212, 0x2215, 0x2219, 0x221A, 0x221E, 0x222B, 0x2248, 0x2260, 0x2264, 0x2265]
    + [0x25A0, 0x25A1, 0x25CF, 0x25CB, 0x2713, 0xFB01, 0xFB02]
)


def obter(pasta: Path) -> Path:
    pasta.mkdir(parents=True, exist_ok=True)
    for nome, url in FONTES.items():
        f = pasta / nome
        if not f.exists() or f.stat().st_size == 0:
            print(f'A descarregar {nome}')
            urllib.request.urlretrieve(url, f)
    return pasta


def verificar_licenca(txt: str, nome: str) -> str:
    """Primeira linha do OFL (copyright). Pára se declarar um Reserved Font Name."""
    linha = txt.strip().splitlines()[0]
    if 'reserved font name' in linha.lower():
        sys.exit(f'{nome}: a licença declara um Reserved Font Name ({linha}). Escolha outra base.')
    return linha


def tracar_barra(f: TTFont):
    """Barra (/) como o traço da marca FDE/AI: paralelogramo com cortes horizontais, da linha de base à altura das
    maiúsculas, com a grossura das hastes da letra e inclinação de 22 graus."""
    gs = f.getGlyphSet()
    glyf, hmtx = f['glyf'], f['hmtx']
    cmap = f.getBestCmap()
    nome = cmap.get(ord('/'))
    if not nome:
        return
    cap = getattr(f['OS/2'], 'sCapHeight', 0) or 700
    # Grossura das hastes pela largura do I (sem serifas no Archivo).
    gI = glyf[cmap[ord('I')]]
    gI.recalcBounds(glyf)
    haste = (gI.xMax - gI.xMin) if gI.numberOfContours else 100
    ang = math.radians(22)
    desvio = cap * math.tan(ang)
    largura = haste * 1.3 / math.cos(ang)
    lado = round(haste * 0.35)
    pen = TTGlyphPen(gs)
    pen.moveTo((lado, 0))
    pen.lineTo((round(lado + largura), 0))
    pen.lineTo((round(lado + largura + desvio), cap))
    pen.lineTo((round(lado + desvio), cap))
    pen.closePath()
    glyf[nome] = pen.glyph()
    avanco = round(2 * lado + largura + desvio)
    hmtx[nome] = (avanco, lado)
    # A barra nova não usa o kerning antigo de forma estranha: deixa-se o GPOS como está (só desloca pares).


def apertar(f: TTFont, unidades: int):
    """Espaçamento por omissão mais apertado: tira `unidades` (em 1000) ao avanço de cada letra e desloca o desenho
    metade para a esquerda, para ficar centrado."""
    if not unidades:
        return
    upm = f['head'].unitsPerEm
    d = round(unidades * upm / 1000)
    glyf, hmtx = f['glyf'], f['hmtx']
    meio = d // 2 if d > 0 else -((-d) // 2)
    for nome in f.getGlyphOrder():
        adv, lsb = hmtx[nome]
        if adv == 0:
            continue  # acentos que se combinam: sem avanço, não mudam
        g = glyf[nome]
        if g.numberOfContours > 0:
            g.coordinates.translate((meio, 0))
            g.recalcBounds(glyf)
        elif g.isComposite():
            pass  # herda o deslocamento das peças
        hmtx[nome] = (max(0, adv + d), lsb + meio)


def inclinar(f: TTFont, graus: float):
    """Inclinação extra (cisalhamento) para o Display Itálico: x += y * tan(a) em contornos, peças e âncoras."""
    if not graus:
        return
    t = math.tan(math.radians(graus))
    glyf, hmtx = f['glyf'], f['hmtx']
    for nome in f.getGlyphOrder():
        g = glyf[nome]
        if g.numberOfContours > 0:
            g.coordinates.transform(((1, 0), (t, 1)))
        elif g.isComposite():
            for c in g.components:
                c.x = round(c.x + c.y * t)
    for nome in f.getGlyphOrder():
        g = glyf[nome]
        if g.numberOfContours != 0:
            g.recalcBounds(glyf)
        adv, _ = hmtx[nome]
        hmtx[nome] = (adv, getattr(g, 'xMin', 0) if g.numberOfContours != 0 else 0)
    if 'GPOS' in f:
        def anc(a):
            if a is not None:
                a.XCoordinate = round(a.XCoordinate + a.YCoordinate * t)
        for lk in f['GPOS'].table.LookupList.Lookup:
            for st in lk.SubTable:
                if lk.LookupType == 9:
                    st = st.ExtSubTable
                tipo = st.LookupType if hasattr(st, 'LookupType') else lk.LookupType
                if tipo == 4:
                    for r in st.MarkArray.MarkRecord: anc(r.MarkAnchor)
                    for r in st.BaseArray.BaseRecord:
                        for a in r.BaseAnchor: anc(a)
                elif tipo == 6:
                    for r in st.Mark1Array.MarkRecord: anc(r.MarkAnchor)
                    for r in st.Mark2Array.Mark2Record:
                        for a in r.Mark2Anchor: anc(a)
                elif tipo == 5:
                    for r in st.MarkArray.MarkRecord: anc(r.MarkAnchor)
                    for lig in st.LigatureArray.LigatureAttach:
                        for comp in lig.ComponentRecord:
                            for a in comp.LigatureAnchor: anc(a)
    post = f['post']
    post.italicAngle = round(post.italicAngle - graus, 2)
    ang = math.radians(-post.italicAngle)
    f['hhea'].caretSlopeRise = 1000
    f['hhea'].caretSlopeRun = round(1000 * math.tan(ang))


def nomear(f: TTFont, e: dict, copyright_: str, designer: str):
    nome = newTable('name')
    nome.names = []
    ps = f"{FAMILIA}-{e['sub'].replace(' ', '')}"
    completo = f"{FAMILIA} {e['sub']}"
    registos = {
        0: f'{copyright_} Modificações FDAIE: Copyright 2026 FDE/AI.',
        1: e['fam1'],
        2: e['sub2'],
        3: f'{VERSAO};FDAI;{ps}',
        4: completo,
        5: f'Version {VERSAO}; FDAIE, derivada de {designer}',
        6: ps,
        8: FABRICANTE,
        9: f'{designer}; adaptação FDAIE por FDE/AI',
        10: 'FDAIE: letra do FDAIE OS e da marca FDE/AI. Versão modificada de uma letra SIL OFL 1.1 (ver FONTLOG).',
        11: URL,
        13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org',
        14: 'https://openfontlicense.org',
        16: FAMILIA,
        17: e['sub'],
    }
    for i, v in registos.items():
        nome.setName(v, i, 3, 1, 0x409)
    f['name'] = nome


def ajustar_metadados(f: TTFont, e: dict):
    os2 = f['OS/2']
    os2.usWeightClass = e['peso']
    os2.usWidthClass = e['largura']
    sel = os2.fsSelection & ~(0x01 | 0x20 | 0x40)
    mac = 0
    if e['italico']:
        sel |= 0x01
        mac |= 0x02
    if e['sub2'] == 'Bold':
        sel |= 0x20
        mac |= 0x01
    if not e['italico'] and e['sub2'] != 'Bold':
        sel |= 0x40
    os2.fsSelection = sel | 0x80  # USE_TYPO_METRICS
    os2.achVendID = 'FDAI'
    f['head'].macStyle = mac
    f['head'].fontRevision = float(VERSAO)
    # Datas fixas: a mesma construção dá sempre os mesmos bytes.
    f['head'].created = f['head'].modified = DATA
    f.recalcTimestamp = False
    for t in ('DSIG', 'STAT', 'MVAR', 'HVAR', 'meta'):
        if t in f:
            del f[t]


def construir(pasta: Path):
    pasta = obter(pasta)
    licencas = {
        'Archivo.ttf': verificar_licenca((pasta / 'OFL-Archivo.txt').read_text(encoding='utf-8'), 'Archivo'),
        'Archivo-Italic.ttf': verificar_licenca((pasta / 'OFL-Archivo.txt').read_text(encoding='utf-8'), 'Archivo'),
        'JetBrainsMono.ttf': verificar_licenca((pasta / 'OFL-JetBrainsMono.txt').read_text(encoding='utf-8'), 'JetBrains Mono'),
    }
    designers = {'Archivo.ttf': 'Archivo, Omnibus-Type', 'Archivo-Italic.ttf': 'Archivo, Omnibus-Type', 'JetBrainsMono.ttf': 'JetBrains Mono, JetBrains'}
    SAIDA.mkdir(parents=True, exist_ok=True)
    for e in ESTILOS:
        var = TTFont(pasta / e['base'])
        f = instancer.instantiateVariableFont(var, e['eixos'], updateFontNames=False)
        if e['barra']:
            tracar_barra(f)
        inclinar(f, e['inclina'])
        apertar(f, e['aperto'])
        ajustar_metadados(f, e)
        nomear(f, e, licencas[e['base']], designers[e['base']])
        opts = subset.Options()
        opts.name_IDs = ['*']
        opts.name_languages = ['*']
        opts.hinting = True  # guarda o prep: sem ele o FreeType usa o auto-hinting e o espaçamento falha em letra pequena
        opts.notdef_outline = True
        opts.glyph_names = False
        opts.legacy_kern = False
        feats = ['kern', 'liga', 'ccmp', 'locl', 'mark', 'mkmk', 'case', 'tnum', 'lnum', 'frac', 'sups', 'ordn', 'dnom', 'numr', 'pnum']
        opts.layout_features = feats if e['base'] != 'JetBrainsMono.ttf' else ['kern', 'ccmp', 'locl', 'mark', 'mkmk', 'case', 'zero']
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=UNICODES)
        sub.subset(f)
        destino = SAIDA / f"{e['ficheiro']}.ttf"
        f.save(destino)
        print(f'{destino.relative_to(RAIZ)}: {destino.stat().st_size // 1024} KB, {len(f.getGlyphOrder())} glifos')
    escrever_licenca(pasta, licencas)


def escrever_licenca(pasta: Path, licencas: dict):
    archivo = (pasta / 'OFL-Archivo.txt').read_text(encoding='utf-8').strip()
    jbm = (pasta / 'OFL-JetBrainsMono.txt').read_text(encoding='utf-8').strip()
    cab = (
        'Letra FDAIE (ficheiros Propria-*.ttf nesta pasta)\n'
        'Versão modificada de letras publicadas sob a SIL Open Font License, Version 1.1.\n'
        'FDAIE não é um Reserved Font Name. As letras de origem não declaram nenhum.\n\n'
        'Propria-Display, Propria-Italic, Propria-Regular, Propria-Medium e Propria-Bold derivam de Archivo:\n'
        f'{licencas["Archivo.ttf"]}\n'
        'Propria-Mono deriva de JetBrains Mono:\n'
        f'{licencas["JetBrainsMono.ttf"]}\n'
        'Modificações FDAIE: Copyright 2026 FDE/AI. Lista das alterações em FONTLOG-Propria.txt.\n\n'
    )
    (SAIDA / 'LICENCA-Propria.txt').write_text(
        cab + '=' * 72 + '\nLicença de Archivo\n' + '=' * 72 + '\n' + archivo + '\n\n'
        + '=' * 72 + '\nLicença de JetBrains Mono\n' + '=' * 72 + '\n' + jbm + '\n', encoding='utf-8')
    linhas = ['FONTLOG da letra FDAIE', '', 'Base',
              '  Archivo (Omnibus-Type), variável wght 100 a 900, wdth 62 a 125, google/fonts ofl/archivo.',
              '  JetBrains Mono (JetBrains), variável wght 100 a 800, google/fonts ofl/jetbrainsmono.',
              '  Ambas SIL OFL 1.1, sem Reserved Font Name.', '', 'Estilos']
    for e in ESTILOS:
        eixos = ', '.join(f'{k} {v}' for k, v in e['eixos'].items())
        extra = []
        if e['barra']: extra.append('barra redesenhada')
        if e['aperto']: extra.append(f"espaçamento {e['aperto']}/1000")
        if e['inclina']: extra.append(f"mais {e['inclina']} graus de inclinação")
        linhas.append(f"  {e['ficheiro']}.ttf: FDAIE {e['sub']} ({e['base']}, {eixos}{'; ' + ', '.join(extra) if extra else ''}).")
    linhas += ['', 'Alterações',
               '  1. Instâncias fixas das letras variáveis (fontTools varLib.instancer).',
               '  2. Barra (/) redesenhada: paralelogramo de cortes horizontais, da linha de base à altura das maiúsculas,',
               '     com a grossura das hastes e 22 graus de inclinação, como o traço da marca FDE/AI.',
               '  3. Display: espaçamento por omissão mais apertado. Display Itálico: inclinação maior (cisalhamento dos',
               '     contornos, das peças compostas e das âncoras dos acentos).',
               '  4. Nomes todos trocados para FDAIE (tabela name), fabricante FDE/AI, código FDAI no OS/2.',
               '  5. Subconjunto latino (Latim básico, Latim-1, Latim estendido A, pontuação, euro, setas), com o português.',
               '  6. Mantém o programa prep da origem (sem ele, o auto-hinting do FreeType estraga o espaçamento em tamanhos',
               '     pequenos). No Mono, sem ligaduras contextuais (calt).',
               '', f'Construído com scripts/letra-fdaie/construir.py, versão {VERSAO}, 31/12/2026.']
    (SAIDA / 'FONTLOG-Propria.txt').write_text('\n'.join(linhas) + '\n', encoding='utf-8')


if __name__ == '__main__':
    construir(Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/tmp/letra-fdaie-fontes'))
