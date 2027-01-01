import { deveFechar, emProgresso, OPACIDADE_CONTEUDO, SEM_ORIGEM, transformDaOrigem, valido } from '@nothing/ui/origem';

describe('janelas que crescem a partir do que se tocou', () => {
  const ecra = { x: 24, y: 260, width: 364, height: 400 };
  const icone = { x: 40, y: 700, width: 60, height: 60 };

  it('põe o centro do painel no centro do ícone', () => {
    const t = transformDaOrigem(icone, ecra);
    expect(t.translateX).toBeCloseTo(70 - 206);
    expect(t.translateY).toBeCloseTo(730 - 460);
  });

  it('escala uniforme pelo lado que mais encolhe, sem deformar e sem nascer de zero', () => {
    expect(transformDaOrigem(icone, ecra).scale).toBeCloseTo(0.2);
    expect(transformDaOrigem({ x: 0, y: 0, width: 2, height: 2 }, ecra).scale).toBe(0.2);
    expect(transformDaOrigem({ x: 0, y: 0, width: 180, height: 180 }, ecra).scale).toBeCloseTo(0.495, 2);
    expect(transformDaOrigem({ x: 0, y: 0, width: 900, height: 900 }, ecra).scale).toBe(1);
  });

  it('sem medidas válidas fica no sítio', () => {
    expect(transformDaOrigem(null, ecra)).toEqual({ translateX: 0, translateY: 0, scale: 1 });
    expect(transformDaOrigem({ x: 0, y: 0, width: 0, height: 10 }, ecra).scale).toBe(1);
    expect(valido({ x: NaN, y: 0, width: 1, height: 1 })).toBe(false);
    expect(SEM_ORIGEM.scale).toBeGreaterThanOrEqual(0.95);
  });

  it('o progresso vai da origem ao destino', () => {
    const t = transformDaOrigem(icone, ecra);
    expect(emProgresso(t, 0)).toEqual(t);
    expect(emProgresso(t, 1)).toEqual({ translateX: 0, translateY: 0, scale: 1 });
    expect(emProgresso(t, 0.5).scale).toBeCloseTo(0.6);
    expect(emProgresso(t, 2)).toEqual(emProgresso(t, 1));
  });

  it('o conteúdo só aparece depois de o painel passar o tamanho do ícone', () => {
    expect(OPACIDADE_CONTEUDO.outputRange[1]).toBe(0);
    expect(OPACIDADE_CONTEUDO.inputRange[1]).toBeGreaterThan(0.1);
    expect(OPACIDADE_CONTEUDO.outputRange[OPACIDADE_CONTEUDO.outputRange.length - 1]).toBe(1);
  });

  it('fechar a arrastar: gesto rápido chega, gesto para cima nunca fecha', () => {
    expect(deveFechar(20, 0.8, 600)).toBe(true);
    expect(deveFechar(300, -0.5, 600)).toBe(false);
    expect(deveFechar(100, 0, 300)).toBe(true);
    expect(deveFechar(100, 0, 800)).toBe(false);
    expect(deveFechar(170, 0, 2000)).toBe(true);
  });
});
