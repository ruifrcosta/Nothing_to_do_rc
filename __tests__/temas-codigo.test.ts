/// <reference types="jest" />
import { contrast } from '@nothing/core/temas/cor';
import { comDestaque, REQUISITOS, validarTema } from '@nothing/core/temas/modelo';
import { TEMAS, TEMA_ORIGEM, temaPorId } from '@nothing/core/temas/catalogo';
import { aleatorio, exportarCodigo, gerarEspec, importarCodigo, resolverEspec, todosTemas, type EspecPersonalizado } from '@nothing/core/temas/personalizado';

describe('temas personalizados', () => {
  test('qualquer cor de destaque é ajustada para cumprir o contraste', () => {
    const base = temaPorId('nothing')!;
    for (const cor of ['#FFFF00', '#000000', '#FFFFFF', '#777777', '#00FF00', '#1A1A1A', '#F0F0F0']) {
      const t = comDestaque(base, cor);
      expect(validarTema(t)).toEqual([]);
      expect(contrast(t.claro.accent, t.claro.bg)).toBeGreaterThanOrEqual(REQUISITOS.destaque);
      expect(contrast(t.escuro.accent, t.escuro.bg)).toBeGreaterThanOrEqual(REQUISITOS.destaque);
    }
  });

  test('resolverEspec aplica o estilo e ignora valores desconhecidos', () => {
    const t = resolverEspec({ base: 'papel', destaque: '#2F6BEA', estilo: { fonte: 'mono', raio: 'recto', densidade: 'patinho' as any } }, 'meu-1', 'Meu');
    expect(t.fonte).toBe('mono');
    expect(t.raio).toBe('recto');
    expect(t.densidade).toBe(temaPorId('papel')!.densidade);
    expect(t.nome).toBe('Meu');
    expect(validarTema(t)).toEqual([]);
  });

  test('base desconhecida volta ao tema de origem', () => {
    expect(resolverEspec({ base: 'nao-existe' }).claro.bg).toBe(temaPorId(TEMA_ORIGEM)!.claro.bg);
  });

  test('todosTemas junta o catálogo e os temas da pessoa', () => {
    expect(todosTemas([{ id: 'meu-a', nome: 'A', espec: { base: 'oceano' }, criado: 1 }])).toHaveLength(TEMAS.length + 1);
  });
});

describe('código de partilha', () => {
  const casos: EspecPersonalizado[] = [
    { base: 'nothing' },
    { base: 'luanda', destaque: '#FF7A59', modo: 'escuro', estilo: { fonte: 'outfit', titulos: 'grotesca', raio: 'amplo', traco: 'fino', densidade: 'espacosa', icones: 'pontos', superficie: 'vidro', movimento: 'reduzido' } },
    { base: 'g', destaque: '#3366CC', modo: 'claro', neutros: { matiz: 210, croma: 0.12, luzClaro: 0.94, luzEscuro: 0.06 }, estilo: { fonte: 'plex' } },
  ];

  test.each(casos.map((c) => [c.base, c] as const))('exportar e importar %s devolve o mesmo tema', (_b, espec) => {
    const t = resolverEspec(espec);
    const code = exportarCodigo(espec, t);
    expect(code).toMatch(/^NT1-[A-Z0-9._]+-[0-9A-Z]{2}$/);
    expect(code.length).toBeLessThan(64);
    const r = importarCodigo(` ${code.toLowerCase()} `);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t2 = resolverEspec(r.espec);
    expect(t2.claro).toEqual(t.claro);
    expect(t2.escuro).toEqual(t.escuro);
    for (const k of ['fonte', 'titulos', 'raio', 'traco', 'densidade', 'icones', 'superficie', 'movimento', 'modo'] as const) expect(t2[k]).toEqual(t[k]);
  });

  test('recusa códigos alterados, de outro formato ou com tema desconhecido', () => {
    const code = exportarCodigo({ base: 'oceano' }, temaPorId('oceano')!);
    const mexido = code.replace('OCEANO', 'OCEANA');
    expect(importarCodigo(mexido).ok).toBe(false);
    expect(importarCodigo('olá').ok).toBe(false);
    expect(importarCodigo('').ok).toBe(false);
    const r = importarCodigo(code.slice(0, -2) + 'ZZ');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/erro|incompleto/);
  });
});

describe('gerador de temas', () => {
  test('o gerador com semente repete o resultado', () => {
    expect(gerarEspec(42)).toEqual(gerarEspec(42));
    const r = aleatorio(7);
    const a = [r(), r(), r()];
    expect(a.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  test('300 temas gerados ao acaso cumprem todos o contraste', () => {
    for (let s = 1; s <= 300; s++) {
      const e = gerarEspec(s * 104729);
      expect(validarTema(resolverEspec(e, 'gerado', 'Gerado'))).toEqual([]);
    }
  });

  test('um tema gerado sobrevive ao código de partilha', () => {
    const e = gerarEspec(2026);
    const t = resolverEspec(e);
    const r = importarCodigo(exportarCodigo(e, t));
    expect(r.ok).toBe(true);
    if (r.ok) expect(validarTema(resolverEspec(r.espec))).toEqual([]);
  });
});
