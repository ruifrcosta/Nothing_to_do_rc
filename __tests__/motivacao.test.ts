/** Motivação: lógica pura (dias, intenção, frases guardadas, palavra do dia). */
import {
  WORDS, addDay, cleanDays, cleanFavs, cleanHistory, cleanIntent, cleanIntentText, dateKey, greeting, isFav, lastDays, longDate,
  parseWord, pickAnother, quoteSize, rememberSeen, rhythmText, shiftKey, shortDay, streak, toggleFav, wordOfDay, wordPrompt, INTENT_MAX, MAX_FAVS,
} from '@nothing/app-motivacao/logic';

describe('Motivação: datas e ritmo', () => {
  test('chaves de data e deslocação entre meses e anos', () => {
    expect(dateKey(new Date(2026, 11, 27))).toBe('2026-12-27');
    expect(shiftKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(longDate(new Date(2026, 11, 27))).toBe('domingo, 27 de dezembro');
    expect(shortDay('2026-12-27')).toBe('domingo, 27/12');
    expect(shortDay('lixo')).toBe('');
  });
  test('saudação conforme a hora', () => {
    expect(greeting(8)).toBe('Bom dia');
    expect(greeting(15)).toBe('Boa tarde');
    expect(greeting(23)).toBe('Boa noite');
    expect(greeting(3)).toBe('Boa noite');
  });
  test('dias limpos, sem repetidos e limitados', () => {
    expect(cleanDays(['2026-12-27', 'x', '2026-12-27', 3, '2026-12-25'])).toEqual(['2026-12-27', '2026-12-25']);
    expect(cleanDays(null)).toEqual([]);
    const many = Array.from({ length: 300 }, (_, i) => shiftKey('2026-12-27', -i));
    expect(cleanDays(many)).toHaveLength(120);
    expect(addDay(['2026-12-26'], '2026-12-27')).toEqual(['2026-12-27', '2026-12-26']);
  });
  test('dias seguidos contam até hoje ou até ontem', () => {
    expect(streak(['2026-12-27', '2026-12-26', '2026-12-25', '2026-12-23'], '2026-12-27')).toBe(3);
    expect(streak(['2026-12-26', '2026-12-25'], '2026-12-27')).toBe(2);
    expect(streak(['2026-12-20'], '2026-12-27')).toBe(0);
    expect(streak([], '2026-12-27')).toBe(0);
  });
  test('últimos sete dias e texto sem cobrança', () => {
    const cells = lastDays(['2026-12-27', '2026-12-26'], ['2026-12-26'], '2026-12-27');
    expect(cells).toHaveLength(7);
    expect(cells[6]).toMatchObject({ key: '2026-12-27', opened: true, done: false, isToday: true });
    expect(cells[5]).toMatchObject({ key: '2026-12-26', done: true });
    expect(rhythmText(cells, 2)).toBe('2 dias seguidos. 2 dos últimos 7 dias.');
    expect(rhythmText(lastDays(['2026-12-27'], [], '2026-12-27'), 1)).toMatch(/Bom regresso/);
    expect(rhythmText(lastDays(['2026-12-27', '2026-12-24'], [], '2026-12-27'), 1)).toBe('Esteve aqui 2 dos últimos 7 dias.');
  });
});

describe('Motivação: intenção e frases', () => {
  test('intenção limpa e com limite', () => {
    expect(cleanIntentText('  acabar   o relatório  ')).toBe('acabar o relatório');
    expect(cleanIntentText('a'.repeat(400))).toHaveLength(INTENT_MAX);
    expect(cleanIntent({ text: ' ler ', done: 1 })).toEqual({ text: 'ler', done: true });
    expect(cleanIntent({ text: '   ' })).toBeNull();
    expect(cleanIntent('lixo')).toBeNull();
  });
  const a = { text: 'A', author: 'X' };
  const b = { text: 'B', author: 'Y', category: 'Tempo' as const };
  test('guardadas sem repetidos nem registos estragados', () => {
    expect(cleanFavs([a, a, { text: 1 }, null, b])).toEqual([a, b]);
    expect(cleanFavs(Array.from({ length: 500 }, (_, i) => ({ text: `f${i}`, author: 'x' })))).toHaveLength(MAX_FAVS);
    const on = toggleFav([], b);
    expect(isFav(on, b)).toBe(true);
    expect(toggleFav(on, b)).toEqual([]);
  });
  test('histórico regista uma vez por dia', () => {
    const h = rememberSeen([], a, '2026-12-27');
    expect(rememberSeen(h, a, '2026-12-27')).toBe(h);
    expect(rememberSeen(h, a, '2026-12-28')).toHaveLength(2);
    expect(cleanHistory([{ text: 'A', author: 'X', day: 'ontem' }, { text: 'B', author: 'Y', day: '2026-12-27' }])).toEqual([{ text: 'B', author: 'Y', day: '2026-12-27' }]);
  });
  test('outra frase é sempre diferente da actual', () => {
    expect(pickAnother([a, b], a, 0)).toBe(b);
    expect(pickAnother([a, b], a, 0.999)).toBe(b);
    expect(pickAnother([a], a)).toBeNull();
    expect(quoteSize('curta')).toBeGreaterThan(quoteSize('x'.repeat(200)));
  });
});

describe('Motivação: uma palavra para hoje', () => {
  test('palavras escritas sem travessões e índice seguro', () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(30);
    for (const w of WORDS) { expect(w.line).not.toMatch(/[\u2013\u2014\u00b7«»]/); expect(w.word).not.toContain(' '); }
    expect(wordOfDay(-1)).toBe(WORDS[WORDS.length - 1]);
    expect(wordOfDay(WORDS.length)).toBe(WORDS[0]);
  });
  test('pedido ao modelo leva a intenção e os interesses', () => {
    const p = wordPrompt('treinar judo', ['judo', 'família', '']);
    expect(p.user).toContain('treinar judo');
    expect(p.user).toContain('judo, família');
    expect(p.system).toMatch(/Acordo Ortográfico de 1990/);
    expect(wordPrompt('', []).user).toMatch(/ainda não escreveu/);
  });
  test('lê a resposta do modelo e recusa respostas estragadas', () => {
    expect(parseWord('Palavra: **foco**\nFrase: Escolha uma tarefa e termine-a antes do almoço')).toEqual({ word: 'Foco', line: 'Escolha uma tarefa e termine-a antes do almoço.' });
    expect(parseWord('Calma\nRespire fundo antes da reunião.')).toEqual({ word: 'Calma', line: 'Respire fundo antes da reunião.' });
    expect(parseWord('Palavra: Coragem\nFrase: Faça a chamada \u2014 hoje mesmo.')?.line).toBe('Faça a chamada, hoje mesmo.');
    expect(parseWord('')).toBeNull();
    expect(parseWord('só uma linha')).toBeNull();
    expect(parseWord(null)).toBeNull();
  });
});
