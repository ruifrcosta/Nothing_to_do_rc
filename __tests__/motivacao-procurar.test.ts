import { ALL_QUOTES, searchQuotes } from '../apps/motivacao/quotes';

describe('Motivação: procurar frases', () => {
  it('sem palavras devolve a lista', () => {
    expect(searchQuotes('  ')).toBe(ALL_QUOTES);
  });
  it('procura sem acentos no texto, autor e tema', () => {
    const r = searchQuotes('bojador');
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((q) => /Bojador/i.test(q.text))).toBe(true);
    expect(searchQuotes('PESSOA').every((q) => /pessoa/i.test(`${q.text} ${q.author}`))).toBe(true);
    const tema = searchQuotes('persistencia');
    expect(tema.length).toBeGreaterThan(0);
  });
  it('todas as palavras têm de aparecer', () => {
    expect(searchQuotes('bojador zzzz')).toEqual([]);
  });
});
