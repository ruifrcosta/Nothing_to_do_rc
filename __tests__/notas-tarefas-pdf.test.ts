/// <reference types="jest" />
import { parseQuick } from '../src/modules/tasks/parse';
import { applyFormat, continueList, foldKeep, highlightParts, masonry, matches, noteWeight, snippet, wordCount } from '../src/modules/notes/logic';
import { cleanRecords, hashKey, htmlToPlain, mergeWithDisk, pathOf, tableHtml, textToHtml, titleFromName, uriOf } from '../src/modules/pdf/native';
import { chunks, cmdJs, parseMsg, viewerHtml, PDFJS_VERSION } from '../src/modules/pdf/viewer';

// Sábado, 26/12/2026, 10:00 (hora local).
const NOW = new Date(2026, 11, 26, 10, 0);
const LISTS = [{ id: 'trab', name: 'Trabalho' }, { id: 'casa', name: 'Casa' }];
const P = (s: string) => parseQuick(s, LISTS, NOW);

describe('Tarefas: barra rápida em português', () => {
  test('amanhã às 9 ligar ao banco', () => {
    const r = P('amanhã às 9 ligar ao banco');
    expect(r.title).toBe('Ligar ao banco');
    expect(r.due).toBe('2026-12-27');
    expect(r.time).toBe('09:00');
    expect(r.remind).toBe('0');
  });
  test('todas as segundas', () => {
    const r = P('todas as segundas regar as plantas');
    expect(r.repeat).toBe('weekly');
    expect(r.due).toBe('2026-12-28');
    expect(r.title).toBe('Regar as plantas');
    expect(r.tokens.some((t) => t.label === 'todas as segundas')).toBe(true);
  });
  test('prioridade, etiqueta e lista', () => {
    const r = P('enviar relatório !alta #trabalho #urgente');
    expect(r.priority).toBe(3);
    expect(r.listId).toBe('trab');
    expect(r.tags).toEqual(['urgente']);
    expect(r.title).toBe('Enviar relatório');
    expect(P('ler !média').priority).toBe(2);
    expect(P('ler !baixa').priority).toBe(1);
    expect(P('ler !!!').priority).toBe(3);
  });
  test('horas com parte do dia e formatos curtos', () => {
    expect(P('jantar às 8 da noite').time).toBe('20:00');
    expect(P('reunião 14h30').time).toBe('14:30');
    expect(P('reunião às 15:45').time).toBe('15:45');
    expect(P('almoço ao meio-dia').time).toBe('12:00');
    expect(P('correr de manhã').time).toBe('09:00');
  });
  test('hora sem data: hoje se ainda não passou, senão amanhã', () => {
    expect(P('ginásio às 18').due).toBe('2026-12-26');
    expect(P('café às 8').due).toBe('2026-12-27');
  });
  test('datas', () => {
    expect(P('pagar renda depois de amanhã').due).toBe('2026-12-28');
    expect(P('pagar renda hoje').due).toBe('2026-12-26');
    expect(P('consulta sexta').due).toBe('2027-01-01');
    expect(P('consulta na próxima terça').due).toBe('2026-12-29');
    expect(P('aniversário 15 de janeiro').due).toBe('2027-01-15');
    expect(P('pagar luz dia 30').due).toBe('2026-12-30');
    expect(P('pagar água dia 5').due).toBe('2027-01-05');
    expect(P('entregar 3/2').due).toBe('2027-02-03');
    expect(P('rever daqui a 3 dias').due).toBe('2026-12-29');
    expect(P('rever em duas semanas').due).toBe('2027-01-09');
  });
  test('repetições sem dia: começam hoje', () => {
    expect(P('beber água todos os dias').repeat).toBe('daily');
    expect(P('beber água todos os dias').due).toBe('2026-12-26');
    expect(P('relatório dias úteis').repeat).toBe('weekdays');
    expect(P('relatório dias úteis').due).toBe('2026-12-28');
    expect(P('pagar renda todos os meses').repeat).toBe('monthly');
  });
  test('não confunde números do título com horas', () => {
    const r = P('comprar 2 pães');
    expect(r.time).toBeNull();
    expect(r.due).toBeNull();
    expect(r.title).toBe('Comprar 2 pães');
    expect(P('ler as 3 cartas').time).toBeNull();
  });
});

describe('Notas: pesquisa e formatação', () => {
  test('pesquisa sem acentos e com várias palavras', () => {
    expect(foldKeep('Ação')).toBe('acao');
    expect(matches('Reunião de equipa', 'reuniao equipa')).toBe(true);
    expect(matches('Reunião de equipa', 'reuniao casa')).toBe(false);
    expect(matches('qualquer', '')).toBe(true);
  });
  test('realce mantém o texto original', () => {
    const parts = highlightParts('Comprar pão e café', 'pao cafe');
    expect(parts.map((p) => p.text).join('')).toBe('Comprar pão e café');
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(['pão', 'café']);
  });
  test('excerto à volta da palavra', () => {
    const body = `${'a '.repeat(60)}palavra final`;
    expect(snippet(body, 'palavra').includes('palavra')).toBe(true);
    expect(snippet('- [ ] item', '')).toBe('item');
  });
  test('negrito envolve e retira', () => {
    const a = applyFormat('olá mundo', { start: 4, end: 9 }, 'bold');
    expect(a.text).toBe('olá **mundo**');
    const b = applyFormat(a.text, { start: 4, end: 13 }, 'bold');
    expect(b.text).toBe('olá mundo');
    const c = applyFormat('x', { start: 1, end: 1 }, 'bold');
    expect(c.text).toBe('x**texto**');
    expect(c.sel).toEqual({ start: 3, end: 8 });
  });
  test('lista, caixa e título nas linhas seleccionadas', () => {
    expect(applyFormat('um\ndois', { start: 0, end: 6 }, 'list').text).toBe('- um\n- dois');
    expect(applyFormat('- um\n- dois', { start: 0, end: 10 }, 'list').text).toBe('um\ndois');
    expect(applyFormat('- leite', { start: 3, end: 3 }, 'check').text).toBe('[ ] leite');
    expect(applyFormat('Plano', { start: 2, end: 2 }, 'title').text).toBe('# Plano');
  });
  test('Enter continua a lista e termina numa linha vazia', () => {
    expect(continueList('- leite', '- leite\n')?.text).toBe('- leite\n- ');
    expect(continueList('[x] ovos', '[x] ovos\n')?.text).toBe('[x] ovos\n[ ] ');
    expect(continueList('1. a', '1. a\n')?.text).toBe('1. a\n2. ');
    expect(continueList('- ', '- \n')?.text).toBe('');
    expect(continueList('texto', 'texto\n')).toBeNull();
    expect(continueList('abc', 'abcd')).toBeNull();
  });
  test('duas colunas equilibradas', () => {
    const cols = masonry([5, 1, 1, 1, 1, 1], (n) => n);
    expect(cols[0]).toEqual([5]);
    expect(cols[1]).toEqual([1, 1, 1, 1, 1]);
    expect(noteWeight('', '')).toBeGreaterThan(0);
    expect(wordCount(' duas  palavras ')).toBe(2);
  });
});

describe('PDF: ficheiros e visualizador', () => {
  test('endereço vindo da função nativa (objecto ou texto)', () => {
    expect(uriOf('file:///a.pdf')).toBe('file:///a.pdf');
    expect(uriOf({ uri: 'file:///b.pdf', name: 'b.pdf' })).toBe('file:///b.pdf');
    expect(uriOf(null)).toBeNull();
    const rec = cleanRecords([{ id: '1', title: 'X', uri: { uri: 'file:///c.pdf' }, createdAt: 1, source: 'notas' }, { id: '2' }]);
    expect(rec).toHaveLength(1);
    expect(rec[0].uri).toBe('file:///c.pdf');
  });
  test('junta a lista guardada com a pasta', () => {
    const saved = [{ id: 'a', title: 'A', uri: 'file:///d/a.pdf', createdAt: 2, source: 'notas' as const }, { id: 'z', title: 'Z', uri: 'file:///d/apagado.pdf', createdAt: 3, source: 'texto' as const }];
    const out = mergeWithDisk(saved, [{ name: 'a.pdf', uri: 'file:///d/a.pdf', bytes: 10 }, { name: 'resumo-mjx2k3a1.pdf', uri: 'file:///d/resumo-mjx2k3a1.pdf', modified: 5 }]);
    expect(out.map((f) => f.title)).toEqual(['Resumo', 'A']);
    expect(out[1].bytes).toBe(10);
    expect(mergeWithDisk(saved, null)).toBe(saved);
    expect(pathOf('file:///d/a%20b.pdf')).toBe('/d/a b.pdf');
    expect(titleFromName('lista-de-compras (2).pdf')).toBe('Lista de compras');
  });
  test('HTML em texto para a função nativa', () => {
    const t = htmlToPlain(textToHtml('Nota', '# Secção\n- [x] feito\n- leite\n**forte** & <b>'));
    expect(t).not.toMatch(/<p>|<li>|&amp;/);
    expect(t).toContain('- [x] feito\n- leite');
    expect(t).not.toContain('Nota');
    expect(t).toContain('Secção');
    expect(t).toContain('- [x] feito');
    expect(t).toContain('forte & <b>');
    const tab = htmlToPlain(tableHtml('Carteira', 'Dezembro', ['Data', 'Valor'], [['1/12', '1 000 Kz']]));
    expect(tab).toContain('Dezembro');
    expect(tab).toContain('Data, Valor');
    expect(tab).toContain('1/12, 1 000 Kz');
    expect(htmlToPlain('só texto')).toBe('só texto');
  });
  test('pedaços de base64 e mensagens', () => {
    const b64 = 'QUJD'.repeat(1000);
    const parts = chunks(b64, 1001);
    expect(parts.every((p) => p.length % 4 === 0)).toBe(true);
    expect(parts.join('')).toBe(b64);
    expect(chunks('')).toEqual(['']);
    expect(cmdJs({ c: 'go', n: 3 })).toContain('"n":3');
    expect(parseMsg('{"type":"page","n":2,"total":5}')).toEqual({ type: 'page', n: 2, total: 5 });
    expect(parseMsg('lixo')).toBeNull();
    expect(hashKey('a')).toBe(hashKey('a'));
    expect(hashKey('a')).not.toBe(hashKey('b'));
  });
  test('página do visualizador com versão fixa do pdf.js e cores do tema', () => {
    const html = viewerHtml('ver', { bg: '#000000', ink: '#ffffff', muted: '#888', line: '#222', accent: '#E5322D' });
    expect(html).toContain(`pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.js`);
    expect(html).toContain('#E5322D');
    expect(viewerHtml('ver', { bg: 'red;}</style><script>', ink: '#fff', muted: '#888', line: '#222', accent: '#f00' })).not.toContain('</style><script>');
  });
});

describe('Tarefas: vistas', () => {
  beforeAll(() => { jest.useFakeTimers({ now: new Date(2026, 11, 26, 10, 0) }); });
  afterAll(() => { jest.useRealTimers(); });
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { newTask } = require('../src/modules/tasks/store');
  const { todaySections, upcomingSections, listSections, listProgress, dayProgress, searchTasks } = require('../src/modules/tasks/views');
  const today = '2026-12-26';
  const doneAt = new Date(2026, 11, 26, 9).getTime();
  const tasks = [
    newTask({ id: 'a', title: 'Atrasada', due: '2026-12-20', listId: 'trab' }),
    newTask({ id: 'b', title: 'Hoje', due: today, priority: 3 }),
    newTask({ id: 'c', title: 'Amanhã', due: '2026-12-27', listId: 'trab' }),
    newTask({ id: 'd', title: 'Mais tarde', due: '2027-02-01' }),
    newTask({ id: 'e', title: 'Sem data ação' }),
    newTask({ id: 'f', title: 'Feita', due: today, done: true, doneAt, listId: 'trab' }),
  ];
  test('Hoje separa atrasadas, hoje e feitas hoje', () => {
    expect(todaySections(tasks, today).map((s: any) => [s.key, s.items.map((t: any) => t.id)])).toEqual([['atrasadas', ['a']], ['hoje', ['b']], ['feitas', ['f']]]);
  });
  test('Próximos por dia, mais tarde e sem data', () => {
    expect(upcomingSections(tasks, today).map((s: any) => s.title)).toEqual(['amanhã', 'Mais tarde', 'Sem data']);
  });
  test('progresso da lista e do dia', () => {
    expect(listProgress(tasks, 'trab')).toEqual({ done: 1, open: 2, total: 3, ratio: 1 / 3 });
    expect(listSections(tasks, 'trab', today).map((s: any) => s.key)).toEqual(['atrasadas', 'porfazer', 'feitas']);
    expect(dayProgress(tasks, today)).toEqual({ doneToday: 1, left: 2, total: 3, ratio: 1 / 3 });
  });
  test('pesquisa sem acentos', () => {
    expect(searchTasks(tasks, 'acao').map((t: any) => t.id)).toEqual(['e']);
    expect(searchTasks(tasks, '')).toEqual([]);
  });
});
