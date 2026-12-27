/** PDF: leitura aos pedaços, texto para o modelo local, notas, endereços e página do visualizador. */
import {
  READ_BYTES, cleanLocal, cleanNotes, cleanPdfUrl, cleanText, documentText, joinPassage, looksLikePdf, notesOnPage, passageOptions, quickSummary,
  readPlan, relevantPassages, removeNote, sampleParts, splitChunks, titleFromUrl, upsertNote, fmtBytes,
} from '@nothing/app-pdf/logic';
import { cmdJs, parseMsg, viewerHtml } from '@nothing/app-pdf/viewer';

describe('PDF: leitura aos pedaços', () => {
  test('pedaços múltiplos de 3 cobrem o ficheiro sem falhas', () => {
    expect(READ_BYTES % 3).toBe(0);
    const plan = readPlan(1_000_001);
    expect(plan[0]).toEqual({ position: 0, length: READ_BYTES });
    expect(plan.slice(0, -1).every((p) => p.length % 3 === 0)).toBe(true);
    expect(plan.reduce((n, p) => n + p.length, 0)).toBe(1_000_001);
    expect(plan[plan.length - 1].position + plan[plan.length - 1].length).toBe(1_000_001);
    expect(readPlan(0)).toEqual([]);
    expect(readPlan(10, 4).map((p) => p.length)).toEqual([3, 3, 3, 1]);
  });
  test('base64 de pedaços de 3 bytes junta-se sem erros', () => {
    const bytes = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
    const joined = readPlan(bytes.length, 30).map((p) => bytes.subarray(p.position, p.position + p.length).toString('base64'));
    expect(Buffer.concat(joined.map((b) => Buffer.from(b, 'base64'))).equals(bytes)).toBe(true);
  });
  test('tamanhos legíveis', () => {
    expect(fmtBytes(2048)).toBe('2 KB');
    expect(fmtBytes(3.5 * 1024 * 1024)).toBe('3,5 MB');
    expect(fmtBytes(undefined)).toBe('');
  });
});

describe('PDF: texto para o FDAIE', () => {
  const para = (n: number) => `Parágrafo ${n} sobre contratos de energia solar em Luanda. O prazo de entrega é de trinta dias úteis.`;
  const long = Array.from({ length: 200 }, (_, i) => para(i)).join('\n\n');
  test('limpa hífenes de fim de linha e espaços', () => {
    expect(cleanText('ener-\ngia   solar \n\n\n\nfim')).toBe('energia solar\n\nfim');
    expect(documentText(['a', '', undefined, 'b'], true)).toBe('[Página 1]\na\n\n[Página 4]\nb');
  });
  test('pedaços respeitam o tamanho e não perdem texto', () => {
    const parts = splitChunks(long, 2000);
    expect(parts.every((p) => p.length <= 2000)).toBe(true);
    expect(parts.join(' ').replace(/\s+/g, ' ').length).toBeGreaterThan(long.replace(/\s+/g, ' ').length - parts.length * 2);
    expect(splitChunks('curto')).toEqual(['curto']);
    expect(splitChunks('   ')).toEqual([]);
    expect(splitChunks('x'.repeat(5000), 1000)).toHaveLength(5);
  });
  test('amostra mantém o primeiro e o último pedaço', () => {
    const s = sampleParts(Array.from({ length: 30 }, (_, i) => i), 8);
    expect(s).toHaveLength(8);
    expect(s[0]).toBe(0);
    expect(s[7]).toBe(29);
    expect(sampleParts([1, 2], 8)).toEqual([1, 2]);
  });
  test('resumo sem modelo e passagens relevantes', () => {
    expect(quickSummary(long, 4).length).toBeLessThanOrEqual(4);
    const text = `${'Introdução geral ao relatório anual da empresa. '.repeat(40)}\n\nA garantia do equipamento é de cinco anos a contar da instalação.\n\n${'Conclusões e notas finais do relatório. '.repeat(40)}`;
    const found = relevantPassages(text, 'Qual é a garantia do equipamento?', 2000, 400);
    expect(found.join(' ')).toContain('garantia do equipamento é de cinco anos');
    expect(relevantPassages(text, 'xyzzy inexistente')).toEqual([]);
    expect(relevantPassages('', 'garantia')).toEqual([]);
  });
  test('frases da página para escolher e juntar', () => {
    const opts = passageOptions('Primeira frase com algum conteúdo útil. Segunda frase também com conteúdo útil. Terceira frase final com conteúdo.');
    expect(opts).toHaveLength(3);
    expect(joinPassage(opts, new Set([2, 0]))).toBe(`${opts[0]} ${opts[2]}`);
    expect(passageOptions('')).toEqual([]);
  });
});

describe('PDF: notas por página', () => {
  test('limpa, ordena por página e substitui pelo id', () => {
    const list = cleanNotes([{ id: 'b', page: 3, text: ' três ', at: 2 }, { id: 'a', page: 1, text: 'um', at: 1 }, { id: 'x', page: 0, text: 'má' }, null, { page: 2 }]);
    expect(list.map((n) => n.id)).toEqual(['a', 'b']);
    expect(list[1].text).toBe('três');
    const up = upsertNote(list, { id: 'a', page: 5, text: 'movida', at: 3 });
    expect(up.map((n) => [n.id, n.page])).toEqual([['b', 3], ['a', 5]]);
    expect(notesOnPage(up, 5)).toHaveLength(1);
    expect(removeNote(up, 'a').map((n) => n.id)).toEqual(['b']);
    expect(cleanNotes('lixo')).toEqual([]);
  });
});

describe('PDF: abrir de um endereço', () => {
  test('só https, com anfitrião válido', () => {
    expect(cleanPdfUrl('https://exemplo.ao/doc.pdf')).toBe('https://exemplo.ao/doc.pdf');
    expect(cleanPdfUrl('exemplo.ao/doc.pdf')).toBe('https://exemplo.ao/doc.pdf');
    expect(cleanPdfUrl('http://exemplo.ao/doc.pdf')).toBeNull();
    expect(cleanPdfUrl('javascript:alert(1)')).toBeNull();
    expect(cleanPdfUrl('file:///sdcard/a.pdf')).toBeNull();
    expect(cleanPdfUrl('https://utilizador:senha@exemplo.ao/a.pdf')).toBeNull();
    expect(cleanPdfUrl('https://localhost/a.pdf')).toBeNull();
    expect(cleanPdfUrl('')).toBeNull();
  });
  test('título a partir do endereço', () => {
    expect(titleFromUrl('https://exemplo.ao/docs/relatorio-anual_2025.pdf?x=1')).toBe('Relatorio anual 2025');
    expect(titleFromUrl('https://exemplo.ao/')).toBe('Documento da Internet');
    expect(titleFromUrl('https://exemplo.ao/a%20b.pdf')).toBe('A b');
  });
  test('reconhece um PDF pelos primeiros bytes', () => {
    expect(looksLikePdf('text/html', Buffer.from('%PDF-1').toString('base64'))).toBe(true);
    expect(looksLikePdf('application/pdf', Buffer.from('<html').toString('base64'))).toBe(false);
    expect(looksLikePdf('application/pdf', '')).toBe(true);
  });
  test('lista local limpa', () => {
    expect(cleanLocal([{ id: '1', title: 'A', uri: 'file:///a.pdf', url: 'https://a', createdAt: 1 }, { id: 2 }, null])).toHaveLength(1);
    expect(cleanLocal({})).toEqual([]);
  });
});

describe('PDF: página do visualizador', () => {
  const colors = { bg: '#000000', ink: '#ffffff', muted: '#888', line: '#222', accent: '#E5322D' };
  test('envio aos pedaços, texto e protecção de memória', () => {
    const html = viewerHtml('ver', colors);
    expect(html).toContain("cmd.c==='part'");
    expect(html).toContain("type:'got'");
    expect(html).toContain("cmd.c==='text'");
    expect(html).toContain('max=10000000');
    expect(viewerHtml('ver', colors, { lowMemory: true })).toContain('max=4000000');
    expect(viewerHtml('ver', colors, { reduced: true })).toContain('transition:none');
    expect(html).not.toMatch(/window\.open|location\.href\s*=/);
  });
  test('scripts da página sem erros de sintaxe', () => {
    for (const mode of ['ver', 'miniatura'] as const) {
      const scripts = [...viewerHtml(mode, colors, { lowMemory: true }).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      expect(scripts).toHaveLength(2);
      // eslint-disable-next-line no-new-func
      for (const s of scripts) expect(() => new Function(s)).not.toThrow();
    }
  });
  test('comandos e mensagens novos', () => {
    expect(cmdJs({ c: 'end', password: 'a"b' })).toContain('"password":"a\\"b"');
    expect(parseMsg('{"type":"got","i":3}')).toEqual({ type: 'got', i: 3 });
    expect(parseMsg('{"type":"textDone","pages":9,"read":9,"truncated":false}')).toMatchObject({ type: 'textDone', pages: 9 });
  });
});
