// Livros da Bíblia: nome em português, identificador USFM usado pela bible-api e número de capítulos.
export const BOOKS: [string, string, number][] = [
  ['Génesis', 'GEN', 50], ['Êxodo', 'EXO', 40], ['Levítico', 'LEV', 27], ['Números', 'NUM', 36], ['Deuteronómio', 'DEU', 34],
  ['Josué', 'JOS', 24], ['Juízes', 'JDG', 21], ['Rute', 'RUT', 4], ['1 Samuel', '1SA', 31], ['2 Samuel', '2SA', 24],
  ['1 Reis', '1KI', 22], ['2 Reis', '2KI', 25], ['1 Crónicas', '1CH', 29], ['2 Crónicas', '2CH', 36], ['Esdras', 'EZR', 10],
  ['Neemias', 'NEH', 13], ['Ester', 'EST', 10], ['Job', 'JOB', 42], ['Salmos', 'PSA', 150], ['Provérbios', 'PRO', 31],
  ['Eclesiastes', 'ECC', 12], ['Cantares', 'SNG', 8], ['Isaías', 'ISA', 66], ['Jeremias', 'JER', 52], ['Lamentações', 'LAM', 5],
  ['Ezequiel', 'EZK', 48], ['Daniel', 'DAN', 12], ['Oseias', 'HOS', 14], ['Joel', 'JOL', 3], ['Amós', 'AMO', 9],
  ['Obadias', 'OBA', 1], ['Jonas', 'JON', 4], ['Miqueias', 'MIC', 7], ['Naum', 'NAM', 3], ['Habacuque', 'HAB', 3],
  ['Sofonias', 'ZEP', 3], ['Ageu', 'HAG', 2], ['Zacarias', 'ZEC', 14], ['Malaquias', 'MAL', 4],
  ['Mateus', 'MAT', 28], ['Marcos', 'MRK', 16], ['Lucas', 'LUK', 24], ['João', 'JHN', 21], ['Actos', 'ACT', 28],
  ['Romanos', 'ROM', 16], ['1 Coríntios', '1CO', 16], ['2 Coríntios', '2CO', 13], ['Gálatas', 'GAL', 6], ['Efésios', 'EPH', 6],
  ['Filipenses', 'PHP', 4], ['Colossenses', 'COL', 4], ['1 Tessalonicenses', '1TH', 5], ['2 Tessalonicenses', '2TH', 3],
  ['1 Timóteo', '1TI', 6], ['2 Timóteo', '2TI', 4], ['Tito', 'TIT', 3], ['Filemom', 'PHM', 1], ['Hebreus', 'HEB', 13],
  ['Tiago', 'JAS', 5], ['1 Pedro', '1PE', 5], ['2 Pedro', '2PE', 3], ['1 João', '1JN', 5], ['2 João', '2JN', 1],
  ['3 João', '3JN', 1], ['Judas', 'JUD', 1], ['Apocalipse', 'REV', 22],
];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Interpreta "João 3:16", "jo 3" ou "salmos 23" e devolve livro, capítulo e versículo. */
export function parseRef(input: string): { book: (typeof BOOKS)[number]; chapter: number; verse?: number } | null {
  const m = norm(input).match(/^([1-3]?\s?[a-z]+)\s+(\d+)(?:[:.,](\d+))?$/);
  if (!m) return null;
  const name = m[1].replace(/^([1-3])([a-z])/, '$1 $2');
  // Abreviaturas usuais em português que o prefixo resolveria mal (jo seria Josué).
  const ABBR: Record<string, string> = { jo: 'JHN', jn: 'JHN', js: 'JOS', jz: 'JDG', mt: 'MAT', mc: 'MRK', lc: 'LUK', at: 'ACT', rm: 'ROM', sl: 'PSA', pv: 'PRO', ap: 'REV', gn: 'GEN', ex: 'EXO', is: 'ISA', jr: 'JER', '1 jo': '1JN', '2 jo': '2JN', '3 jo': '3JN' };
  const book = BOOKS.find(([pt]) => norm(pt) === name)
    ?? (ABBR[name] ? BOOKS.find(([, id]) => id === ABBR[name]) : undefined)
    ?? BOOKS.find(([pt]) => norm(pt).startsWith(name) && name.length >= 2);
  if (!book) return null;
  const chapter = Math.min(Math.max(1, Number(m[2])), book[2]);
  return { book, chapter, verse: m[3] ? Number(m[3]) : undefined };
}
