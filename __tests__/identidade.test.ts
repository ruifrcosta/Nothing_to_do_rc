import { contrast } from '@nothing/core/temas/cor';
import { FAMILIAS, OPCOES, REQUISITOS, validarTema } from '@nothing/core/temas/modelo';
import { TEMAS, TEMA_ORIGEM, temaPorId } from '@nothing/core/temas/catalogo';
import { FONTE_ETIQUETA, FONTE_PONTOS, FONTES, tokensDe } from '@nothing/core/temas/tokens';
import { exportarCodigo, importarCodigo, resolverEspec } from '@nothing/core/temas/personalizado';
import { medidasCursor } from '@nothing/ui/assinatura';

const fdaie = TEMAS.filter((t) => t.familia === 'fdaie');

describe('Identidade FDAIE', () => {
  it('a família FDAIE é a primeira e o tema FDAIE é o de origem', () => {
    expect(FAMILIAS[0].id).toBe('fdaie');
    expect(TEMA_ORIGEM).toBe('fdaie');
    expect(fdaie.map((t) => t.id)).toEqual(['fdaie', 'lista', 'fdaie-papel', 'fdaie-carvao']);
  });
  it('contraste AA em todos os temas FDAIE, nos dois modos', () => {
    for (const t of fdaie) {
      expect(validarTema(t)).toEqual([]);
      for (const p of [t.claro, t.escuro]) {
        for (const k of ['ink', 'soft', 'muted'] as const) expect(contrast(p[k], p.bg)).toBeGreaterThanOrEqual(REQUISITOS.texto);
        expect(contrast(p.accent, p.bg)).toBeGreaterThanOrEqual(REQUISITOS.destaque);
        expect(contrast(p.accentInk, p.accent)).toBeGreaterThanOrEqual(REQUISITOS.sobreDestaque);
      }
    }
  });
  it('cores da marca FDE/AI: osso e preto, um vermelho igual nos dois modos', () => {
    const t = temaPorId('fdaie')!;
    expect([t.claro.bg, t.claro.ink, t.claro.accent]).toEqual(['#F2EFEA', '#0A0A0A', '#E10600']);
    expect([t.escuro.bg, t.escuro.ink, t.escuro.accent]).toEqual(['#0A0A0A', '#F2EFEA', '#E10600']);
    expect(t.escuro.accent.toUpperCase()).not.toBe('#D71921');
    expect(t.raio).toBe('suave');
  });
  it('letra FDAIE: Display nos títulos e números, texto FDAIE, etiquetas no Mono FDAIE', () => {
    const tk = tokensDe(temaPorId('fdaie')!, 0.5);
    expect(tk.dot).toBe('Propria-Display');
    expect(tk.font).toBe(FONTES.propria.regular);
    expect(tk.fontBold).toBe('Propria-Bold');
    expect(tk.fontMedium).toBe('Propria-Medium');
    expect(tk.label).toBe('Propria-Mono');
    expect(tk.numeral).toBe('Propria-Display');
    expect(tk.signature).toBe('cursor');
    // Outros temas continuam com as etiquetas em JetBrains Mono.
    expect(tokensDe(temaPorId('fdaie-papel')!, 0.5).label).toBe(FONTE_ETIQUETA);
  });
  it('a matriz de pontos liga-se nos títulos e muda os números', () => {
    const t = resolverEspec({ base: 'fdaie', estilo: { titulos: 'pontos' } });
    const tk = tokensDe(t, 0.5);
    expect(tk.dotIsMatrix).toBe(true);
    expect(tk.numeral).toBe(FONTE_PONTOS);
  });
  it('temas antigos mantêm o ponto e as etiquetas de texto', () => {
    const tk = tokensDe(temaPorId('nothing')!, 0.5);
    expect(tk.signature).toBe('ponto');
    expect(tk.label).toBeUndefined();
  });
  it('Cursor: proporções estáveis e mínimos visíveis', () => {
    expect(medidasCursor(76)).toEqual({ w: 7, h: 59, r: 3.5 });
    expect(medidasCursor(4)).toEqual({ w: 2, h: 8, r: 1 });
  });
  it('assinatura e etiquetas são escolhas da pessoa e vão no código de partilha', () => {
    expect(OPCOES.assinatura.map(([v]) => v)).toEqual(['cursor', 'ponto', 'nenhuma']);
    const espec = { base: 'fdaie', estilo: { assinatura: 'nenhuma' as const, etiquetas: 'texto' as const } };
    const t = resolverEspec(espec);
    expect(t.assinatura).toBe('nenhuma');
    const r = importarCodigo(exportarCodigo(espec, t));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(resolverEspec(r.espec).assinatura).toBe('nenhuma'); expect(resolverEspec(r.espec).etiquetas).toBe('texto'); }
  });
  it('códigos antigos de oito escolhas continuam a ser aceites', () => {
    // Código com oito algarismos de estilo (formato anterior), checksum calculado como no código.
    const corpo = 'OCEANO.0.00000000.0.0';
    let h = 0;
    for (let i = 0; i < corpo.length; i++) h = (h * 31 + corpo.charCodeAt(i)) >>> 0;
    const cs = (h % 1296).toString(36).padStart(2, '0').toUpperCase();
    const r = importarCodigo(`NT1-${corpo}-${cs}`);
    expect(r.ok).toBe(true);
  });
});
