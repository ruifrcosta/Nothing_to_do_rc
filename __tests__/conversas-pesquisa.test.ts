/// <reference types="jest" />
import { fold, parseQuery, search, snippet, type Doc } from '@nothing/app-chat/pesquisa';
import { listView, nextClock, parseOp, reduceWidgets, timerView, type Op } from '@nothing/app-chat/partilhados';
import { chunks, cleanSummary, summarise, transcript } from '@nothing/app-chat/resumo';

const NOW = 1_800_000_000_000;
const docs: Doc[] = [
  { id: '1', conversationId: 'c1', from: 'ana', at: NOW - 1000, text: 'Amanhã jantamos na Ilha de Luanda?' },
  { id: '2', conversationId: 'c1', from: 'beto', at: NOW - 30 * 86400_000, text: 'A acção começa às 18h na ilha' },
  { id: '3', conversationId: 'c2', from: 'ana', at: NOW - 2000, text: 'Vê isto https://exemplo.ao/foto' },
  { id: '4', conversationId: 'c2', from: 'carla', at: NOW, text: 'Foto da praia', kind: 'foto' },
];

describe('Pesquisa local', () => {
  test('ignora acentos e maiúsculas, palavras como início de palavra', () => {
    expect(fold('Acção ÓPTIMA')).toBe('accao optima');
    expect(search(docs, 'accao', {}, 10, NOW).map((h) => h.doc.id)).toEqual(['2']);
    expect(search(docs, 'ILHA', {}, 10, NOW).map((h) => h.doc.id)).toEqual(['1', '2']);
    expect(search(docs, 'lha', {}, 10, NOW)).toHaveLength(0);
  });
  test('frases entre aspas e todas as palavras', () => {
    expect(parseQuery('"ilha de luanda" jantar')).toEqual({ phrases: ['ilha de luanda'], words: ['jantar'] });
    expect(search(docs, '"ilha de luanda" jantamos', {}, 10, NOW).map((h) => h.doc.id)).toEqual(['1']);
    expect(search(docs, '"ilha de benguela"', {}, 10, NOW)).toHaveLength(0);
  });
  test('filtros: conversa, pessoa, ligações e fotografias', () => {
    expect(search(docs, 'ilha', { from: 'beto' }, 10, NOW).map((h) => h.doc.id)).toEqual(['2']);
    expect(search(docs, '', { kind: 'ligacao' }, 10, NOW).map((h) => h.doc.id)).toEqual(['3']);
    expect(search(docs, '', { kind: 'foto' }, 10, NOW).map((h) => h.doc.id)).toEqual(['4']);
    expect(search(docs, '', {}, 10, NOW)).toEqual([]);
    expect(search(docs, 'foto', { conversationId: 'c2' }, 10, NOW).map((h) => h.doc.id).sort()).toEqual(['3', '4']);
  });
  test('excerto com marcas', () => {
    const t = 'x'.repeat(100) + 'palavra' + 'y'.repeat(100);
    const s = snippet(t, [[100, 107]], 60);
    expect(s.text.startsWith('...')).toBe(true);
    const [a, b] = s.marks[0];
    expect(s.text.slice(a, b)).toBe('palavra');
  });
});

describe('Widgets partilhados', () => {
  const ops = (): Op[] => [
    { wid: 'w', tipo: 'lista', op: 'criar', titulo: 'Compras', clk: { c: 0, by: 'ana' } },
    { wid: 'w', tipo: 'lista', op: 'item', item: 'i1', texto: 'Pão', clk: { c: 1, by: 'ana' } },
    { wid: 'w', tipo: 'lista', op: 'item', item: 'i2', texto: 'Leite', clk: { c: 1, by: 'beto' } },
    { wid: 'w', tipo: 'lista', op: 'item', item: 'i1', feito: true, clk: { c: 2, by: 'beto' } },
    { wid: 'w', tipo: 'lista', op: 'item', item: 'i1', feito: false, clk: { c: 2, by: 'ana' } },
    { wid: 'w', tipo: 'lista', op: 'item', item: 'i2', apagado: true, clk: { c: 3, by: 'ana' } },
    { wid: 'w', tipo: 'lista', op: 'item', item: 'i3', texto: 'Ovos', clk: { c: 4, by: 'ana' } },
  ];
  test('todas as ordens de chegada dão o mesmo estado', () => {
    const base = JSON.stringify(reduceWidgets(ops()));
    for (let k = 0; k < 30; k++) {
      const shuffled = ops().sort(() => Math.random() - 0.5);
      expect(JSON.stringify(reduceWidgets(shuffled))).toBe(base);
    }
    const v = listView(reduceWidgets(ops()).w as any);
    // Empate no relógio (c=2): ganha "beto" (maior identificador): Pão fica feito.
    expect(v).toMatchObject({ titulo: 'Compras', feitos: 1 });
    expect(v.itens.map((i) => i.texto)).toEqual(['Ovos', 'Pão']);
  });
  test('temporizador partilhado', () => {
    const t: Op[] = [
      { wid: 't', tipo: 'temporizador', op: 'criar', titulo: 'Jejum', horas: 16, clk: { c: 0, by: 'ana' } },
      { wid: 't', tipo: 'temporizador', op: 'iniciar', em: NOW, clk: { c: 1, by: 'beto' } },
      { wid: 't', tipo: 'temporizador', op: 'meta', horas: 200, clk: { c: 2, by: 'ana' } },
    ];
    const v = timerView(reduceWidgets(t).t as any, NOW + 36 * 3600_000);
    expect(v).toMatchObject({ horas: 72, concluido: false });
    expect(v.progresso).toBeCloseTo(0.5);
    const stopped = timerView(reduceWidgets([...t, { wid: 't', tipo: 'temporizador', op: 'parar', em: NOW + 1, clk: { c: 3, by: 'beto' } }]).t as any, NOW + 5);
    expect(stopped.inicio).toBeNull();
    expect(nextClock(t, 'carla')).toEqual({ c: 3, by: 'carla' });
  });
  test('operações inválidas', () => {
    expect(parseOp({ wid: 'w', tipo: 'lista', op: 'item', item: 'x', clk: { c: -1, by: 'a' } })).toBeNull();
    expect(parseOp({ wid: 'w', tipo: 'outro', op: 'criar', clk: { c: 1, by: 'a' } })).toBeNull();
    expect(parseOp({ wid: 'w', tipo: 'temporizador', op: 'meta', horas: 0, clk: { c: 1, by: 'a' } })).toMatchObject({ horas: 1 });
  });
});

describe('Resumo do FDAIE (modelo simulado)', () => {
  const lines = Array.from({ length: 40 }, (_, i) => ({ from: i % 2 ? 'ana' : 'beto', at: NOW + i * 60_000, text: `mensagem número ${i} `.repeat(20) }));
  test('transcrição e pedaços', () => {
    const t = transcript(lines, (id) => id.toUpperCase());
    expect(t[1]).toMatch(/^\[\d\d:\d\d\] ANA: mensagem/);
    const c = chunks(t, 6000);
    expect(c.length).toBeGreaterThan(1);
    expect(c.every((x) => x.length <= 6000)).toBe(true);
  });
  test('resumo em pedaços e junção; limpa travessões e marcadores', async () => {
    const calls: string[] = [];
    const fake = async (msgs: { content: string }[]) => { calls.push(msgs[1].content); return '* Decidiram jantar \u2014 sexta\n2. Falta confirmar a hora\n\n'; };
    const out = await summarise(lines, (x) => x, fake, 'Família');
    expect(calls.length).toBeGreaterThan(2);
    expect(calls[calls.length - 1]).toMatch(/^Junte/);
    expect(out).toBe('- Decidiram jantar , sexta\n- Falta confirmar a hora');
    expect(cleanSummary('')).toBe('');
    expect(await summarise([], (x) => x, fake)).toBe('');
  });
});
