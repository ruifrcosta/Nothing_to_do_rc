/// <reference types="jest" />
import { DOT_FONT, GLYPH_H, MAX_FRAMES, animateDots, at, decodePack, encodePack, foldForDots, makeDotSticker, makePack, packGrid, renderDots, unpackGrid, validSticker, wrapDots } from '@nothing/app-chat/stickers';

const ascii = (g: ReturnType<typeof renderDots>) => Array.from({ length: g.h }, (_, y) => Array.from({ length: g.w }, (_, x) => (at(g, x, y) ? '#' : '.')).join('')).join('\n');

describe('Autocolantes: letra de pontos', () => {
  test('todas as letras têm 7 linhas de 5 bits', () => {
    for (const [ch, rows] of Object.entries(DOT_FONT)) {
      expect(rows).toHaveLength(GLYPH_H);
      for (const r of rows) expect(r).toBeLessThan(32);
      if (ch !== ' ') expect(rows.some((r) => r > 0)).toBe(true);
    }
  });
  test('acentos e minúsculas passam a maiúsculas sem acento; caracteres desconhecidos saem', () => {
    expect(foldForDots('Acção, óptimo! <3 ~')).toBe('ACCAO, OPTIMO! ♥ ');
  });
  test('desenho de "OI" é o esperado', () => {
    expect(ascii(renderDots(['OI']))).toBe([
      '.###...###.',
      '#...#...#..',
      '#...#...#..',
      '#...#...#..',
      '#...#...#..',
      '#...#...#..',
      '.###...###.',
    ].join('\n'));
  });
  test('quebra de linhas sem cortar palavras', () => {
    expect(wrapDots('bom dia luanda')).toEqual(['BOM', 'DIA', 'LUANDA']);
    expect(wrapDots('extraordinário')).toEqual(['EXTRAO', 'RDINAR', 'IO']);
    expect(wrapDots('a b c d e f g h i j k l m n o p q r s t u v w x y z', 3).length).toBeLessThanOrEqual(5);
  });
  test('grelha em bits: ida e volta', () => {
    const g = renderDots(['NOTHING']);
    const back = unpackGrid(packGrid(g), g.w, g.h)!;
    expect(ascii(back)).toBe(ascii(g));
    expect(unpackGrid(packGrid(g), g.w + 1, g.h)).toBeNull();
  });
  test('animações: tamanhos iguais e número de fotogramas limitado', () => {
    for (const anim of ['fixo', 'acender', 'piscar', 'onda', 'rolar'] as const) {
      const a = animateDots('Bom dia, FDAIE!', anim);
      expect(a.frames.length).toBeGreaterThan(0);
      expect(a.frames.length).toBeLessThanOrEqual(MAX_FRAMES);
      for (const f of a.frames) { expect(f.w).toBe(a.w); expect(f.h).toBe(a.h); }
    }
    expect(animateDots('oi', 'piscar').frames[1].bits.every((b) => b === 0)).toBe(true);
    const acender = animateDots('oi', 'acender');
    expect(acender.frames[acender.frames.length - 1].bits.join('')).toBe(renderDots(wrapDots('oi')).bits.join(''));
  });
});

describe('Autocolantes: pacotes', () => {
  test('pacote: o id depende do conteúdo; alterar faz recusar', () => {
    const p = makePack('Família', 'Rui', [makeDotSticker('Olá', 'onda'), { v: 1, tipo: 'texto', t: 'Bom dia', letra: 'Ndot', cor: 1, fundo: true }], 5);
    const back = decodePack(encodePack(p))!;
    expect(back.id).toBe(p.id);
    expect(back.itens).toHaveLength(2);
    const bad = JSON.parse(encodePack(p)); bad.itens[1].t = 'Boa noite';
    expect(decodePack(JSON.stringify(bad))).toBeNull();
    expect(makePack('Família', 'Outro', p.itens).id).toBe(p.id);
  });
  test('autocolantes inválidos são recusados', () => {
    expect(validSticker({ v: 1, tipo: 'pontos', w: 500, h: 7, fps: 1, f: ['AA=='] })).toBeNull();
    expect(validSticker({ v: 1, tipo: 'imagem', forma: 'estrela', mime: 'image/png', dados: 'AA==' })).toBeNull();
    expect(validSticker({ v: 1, tipo: 'imagem', forma: 'circulo', mime: 'image/gif', dados: 'AA==' })).toBeNull();
    expect(validSticker({ v: 1, tipo: 'imagem', forma: 'circulo', mime: 'image/png', dados: 'AA==' })).toBeTruthy();
    expect(validSticker(makeDotSticker('x', 'fixo'))).toBeTruthy();
  });
});
