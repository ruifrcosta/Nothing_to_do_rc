import { getJson } from '@nothing/core/http';

// bible-api.com: sem chave, 15 pedidos por 30 s por IP, CORS activo.
// Tradução arc1911: Almeida Revista e Corrigida, edição de Lisboa, 1911, domínio público.
// A antiga tradução 'almeida' foi retirada da bible-api.com em Novembro de 2026; não a usar.
export const TRANSLATION = 'arc1911';
const BASE = 'https://bible-api.com/data';

export type Verse = { book: string; chapter: number; verse: number; text: string };

const clean = (t: string) => t.replace(/\s+/g, ' ').trim();

export const chapterUrl = (bookId: string, chapter: number) => `${BASE}/${TRANSLATION}/${bookId}/${chapter}`;

export async function getChapter(bookId: string, chapter: number): Promise<Verse[]> {
  const res = await getJson<{ verses?: any[] }>(chapterUrl(bookId, chapter), { ttlMs: 7 * 86400000 });
  if (!res.verses?.length) throw new Error('Capítulo não encontrado nesta tradução.');
  return res.verses.map((v) => ({ book: v.book ?? v.book_name ?? bookId, chapter: Number(v.chapter), verse: Number(v.verse), text: clean(String(v.text ?? '')) }));
}

export async function getRandomVerse(): Promise<{ ref: string; text: string }> {
  const res = await getJson<any>(`${BASE}/${TRANSLATION}/random/NT`, { ttlMs: 6 * 3600000 });
  const v = res.random_verse ?? res.verses?.[0] ?? res;
  if (!v?.text) throw new Error('Resposta sem versículo.');
  return { ref: `${v.book ?? v.book_name} ${v.chapter}:${v.verse}`, text: clean(v.text) };
}
