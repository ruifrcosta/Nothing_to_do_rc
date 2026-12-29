/// <reference types="jest" />
import { contrast, ensureContrast, luminance } from '@nothing/core/temas/cor';
import { FAMILIAS, problemasContraste, REQUISITOS, validarTema, type Tema } from '@nothing/core/temas/modelo';
import { pesquisarTemas, TEMAS, TEMA_ORIGEM, temaPorId } from '@nothing/core/temas/catalogo';
import { LOCK_STYLES } from '../launcher/system';

const rows = TEMAS.map((t) => [t.id, t] as [string, Tema]);

describe('contas de cor', () => {
  test('contraste segundo as WCAG: preto sobre branco dá 21 e cor igual dá 1', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
    expect(luminance('#FFFFFF')).toBeCloseTo(1, 5);
    // Valor de referência: #767676 sobre branco é 4,54:1.
    expect(contrast('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });

  test('ensureContrast escurece sobre fundos claros e aclara sobre fundos escuros', () => {
    const a = ensureContrast('#AAAAAA', ['#FFFFFF'], 4.5);
    expect(contrast(a, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(luminance(a)).toBeLessThan(luminance('#AAAAAA'));
    const b = ensureContrast('#333333', ['#000000'], 4.5);
    expect(contrast(b, '#000000')).toBeGreaterThanOrEqual(4.5);
    expect(luminance(b)).toBeGreaterThan(luminance('#333333'));
  });
});

describe('catálogo de temas', () => {
  test('tem pelo menos 36 temas, com ids e nomes únicos', () => {
    expect(TEMAS.length).toBeGreaterThanOrEqual(36);
    expect(new Set(TEMAS.map((t) => t.id)).size).toBe(TEMAS.length);
    expect(new Set(TEMAS.map((t) => t.nome.toLowerCase())).size).toBe(TEMAS.length);
    expect(temaPorId(TEMA_ORIGEM)).toBeDefined();
  });

  test('todas as famílias pedidas têm temas', () => {
    for (const f of FAMILIAS) expect(TEMAS.filter((t) => t.familia === f.id).length).toBeGreaterThanOrEqual(2);
    for (const nome of ['Oceano', 'Savana', 'Deserto', 'Floresta', 'Luanda', 'Kalandula', 'Namibe', 'Benguela']) {
      expect(TEMAS.some((t) => t.nome === nome)).toBe(true);
    }
  });

  test.each(rows)('%s é válido e cumpre o contraste AA nos dois modos', (_id, t) => {
    expect(validarTema(t)).toEqual([]);
    for (const p of [t.claro, t.escuro]) {
      expect(contrast(p.ink, p.bg)).toBeGreaterThanOrEqual(REQUISITOS.texto);
      expect(contrast(p.muted, p.bg)).toBeGreaterThanOrEqual(REQUISITOS.texto);
      expect(contrast(p.muted, p.card)).toBeGreaterThanOrEqual(REQUISITOS.texto);
      expect(contrast(p.accent, p.bg)).toBeGreaterThanOrEqual(REQUISITOS.destaque);
      expect(contrast(p.accentInk, p.accent)).toBeGreaterThanOrEqual(REQUISITOS.sobreDestaque);
      expect(problemasContraste(p)).toEqual([]);
    }
    expect(luminance(t.claro.bg)).toBeGreaterThan(luminance(t.escuro.bg));
  });

  test.each(rows)('%s tem texto em português sem travessões nem pontos médios', (_id, t) => {
    for (const s of [t.nome, t.nota]) {
      expect(s).not.toMatch(/[\u2013\u2014\u00B7\u00AB\u00BB]/);
      expect(s.trim()).toBe(s);
    }
    expect(t.nota.endsWith('.')).toBe(true);
  });

  test('o bloqueio sugerido de cada tema existe em LOCK_STYLES', () => {
    const ids = LOCK_STYLES.map((l) => l.id);
    for (const t of TEMAS) expect(ids).toContain(t.bloqueio);
  });

  test('a cor de partida do fundo é viva, para o Android não a ignorar', () => {
    const { saturation } = require('../launcher/systemColors');
    for (const t of TEMAS) expect(saturation(t.fundo.semente)).toBeGreaterThanOrEqual(0.3);
  });

  test('pesquisa por nome, descrição e família, sem acentos', () => {
    expect(pesquisarTemas('fosforo').map((t) => t.id)).toEqual(expect.arrayContaining(['fosforo-verde', 'fosforo-ambar']));
    expect(pesquisarTemas('', TEMAS, 'angola').every((t) => t.familia === 'angola')).toBe(true);
    expect(pesquisarTemas('nada assim existe')).toEqual([]);
  });
});
