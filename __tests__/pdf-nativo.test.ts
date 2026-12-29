/// <reference types="jest" />
/**
 * PDF nativo do NOTHING (PdfNativoModule.kt e @nothing/services/pdf/nativeViewer): contas do leitor que usa o
 * PdfRenderer do Android. Os números batem com pdfnativo/PdfMath.kt (scripts/kotlin/check-nativos.sh).
 */
import {
  bucketWidth, clampZoom, currentPage, detailRegion, fitSize, keepAnchor, layoutPages, nativeError, needsDetail, pageAt, renderWidth, searchPages,
  visibleRange, windowPages, MAX_PIXELS,
} from '@nothing/services/pdf/nativo';

const A4: [number, number] = [595, 842];

describe('pdf nativo: tamanhos (iguais a PdfMath.kt)', () => {
  it('larguras arredondadas a 128', () => {
    expect(bucketWidth(1080)).toBe(1152);
    expect(bucketWidth(1)).toBe(128);
    expect(bucketWidth(1152)).toBe(1152);
    expect(bucketWidth(99999)).toBe(8192);
  });

  it('página A4 e limite de memória', () => {
    expect(fitSize(595, 842, 1152)).toEqual([1152, 1630]);
    const [w, h] = fitSize(595, 842, 6000);
    expect(w * h).toBeLessThanOrEqual(MAX_PIXELS);
    expect(w).toBeLessThan(6000);
    expect(Math.abs(h / w - 842 / 595)).toBeLessThan(0.01);
    expect(fitSize(0, 10, 100)).toEqual([1, 1]);
  });

  it('largura pedida ao Android pela densidade do ecrã (até 3x)', () => {
    expect(renderWidth(360, 3)).toBe(1152);
    expect(renderWidth(360, 4)).toBe(1152);
    expect(renderWidth(360, 1)).toBe(384);
  });

  it('o detalhe só é preciso quando a página desenhada fica aquém do ecrã', () => {
    expect(needsDetail(595, 842, 336, 3)).toBe(false);
    expect(needsDetail(595, 842, 336 * 4, 3)).toBe(true);
  });
});

describe('pdf nativo: disposição e páginas visíveis', () => {
  const sizes: [number, number][] = [A4, A4, [842, 595], A4];
  const { boxes, total } = layoutPages(sizes, 360, 1);

  it('páginas umas por baixo das outras, com espaço entre elas', () => {
    expect(boxes[0]).toEqual({ top: 12, width: 336, height: (336 * 842) / 595 });
    expect(boxes[1].top).toBeCloseTo(12 + boxes[0].height + 12);
    expect(boxes[2].height).toBeCloseTo((336 * 595) / 842);
    expect(total).toBeCloseTo(boxes[3].top + boxes[3].height + 12);
    expect(layoutPages(sizes, 360, 2).boxes[0].width).toBe(672);
  });

  it('página na posição, visíveis e actual', () => {
    expect(pageAt(boxes, 0)).toBe(0);
    expect(pageAt(boxes, boxes[2].top + 1)).toBe(2);
    expect(pageAt(boxes, 1e9)).toBe(3);
    expect(visibleRange(boxes, 0, 640)).toEqual([0, 1]);
    expect(currentPage(boxes, boxes[1].top, 640)).toBe(2);
    expect(visibleRange([], 0, 100)).toEqual([0, -1]);
  });

  it('janela de páginas desenhadas', () => {
    expect(windowPages(5, 6, 100)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(windowPages(1, 1, 3)).toEqual([1, 2, 3]);
    expect(windowPages(1, 1, 0)).toEqual([]);
  });

  it('ampliação limitada e o mesmo ponto à vista depois de ampliar', () => {
    expect(clampZoom(9)).toBe(4);
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(1.234)).toBe(1.23);
    expect(keepAnchor(1000, 600, 1, 2)).toBe(2300);
    expect(keepAnchor(0, 600, 2, 1)).toBe(0);
  });

  it('zona do detalhe dentro da página e no máximo 2048 píxeis', () => {
    const box = { top: 12, width: 1344, height: 1900 };
    const r = detailRegion(box, 595, 100, 640, 300, 360, 3)!;
    expect(r.scale).toBeCloseTo((1344 * 3) / 595);
    expect(r.w).toBeLessThanOrEqual(2048);
    expect(r.h).toBeLessThanOrEqual(2048);
    expect(r.top).toBe(88);
    expect(r.left).toBe(288);
    expect(detailRegion(box, 595, 5000, 640, 0, 360, 3)).toBeNull();
  });
});

describe('pdf nativo: pesquisa e erros', () => {
  it('procura sem acentos nem maiúsculas, com excerto e página', () => {
    const pages = ['Introdução ao contrato', '', 'O CONTRATO de arrendamento. Outro contrato.'];
    const hits = searchPages(pages, 'contrato');
    expect(hits.map((h) => h.page)).toEqual([1, 3, 3]);
    expect(hits[1].excerpt).toMatch(/CONTRATO de arrendamento/);
    expect(searchPages(pages, 'introducao')[0].page).toBe(1);
    expect(searchPages(pages, 'a')).toEqual([]);
    expect(searchPages(['aaaa'], 'aa', 1)).toHaveLength(1);
  });

  it('mensagens dos erros do módulo nativo', () => {
    expect(nativeError('password')).toMatchObject({ password: true, compativel: false });
    expect(nativeError('password-wrong').message).toMatch(/não está certa/);
    expect(nativeError('password-unsupported')).toMatchObject({ compativel: true, password: false });
    expect(nativeError('memoria').title).toBe('Sem memória');
    expect(nativeError(undefined).compativel).toBe(true);
    const all = ['password', 'password-wrong', 'password-unsupported', 'memoria', 'open'].map((c) => Object.values(nativeError(c)).join(' ')).join('\n');
    expect(all).not.toMatch(/[\u2013\u2014\u00b7\u00ab\u00bb]/);
  });
});
