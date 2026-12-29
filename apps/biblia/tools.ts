// Ferramentas do FDAIE na Bíblia: ler uma passagem (texto da Almeida de 1911, domínio público) e abri-la na app.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { getChapter } from './api';
import { BOOKS, parseRef } from './books';

const APP = 'bible';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const MAX_TEXT = 4000;
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

registerTool({
  name: 'biblia.passagem.ler',
  app: APP,
  description: 'Lê uma passagem da Bíblia, por exemplo "João 3:16", "Salmos 23" ou "Jo 3".',
  params: {
    referencia: { type: 'string', description: 'Livro, capítulo e, se quiser, versículo.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const ref = parseRef(String(a.referencia ?? ''));
    if (!ref) return fail('Não percebi a referência. Use, por exemplo, "João 3:16" ou "Salmos 23".');
    const [name, id] = ref.book;
    let verses;
    try { verses = await getChapter(id, ref.chapter); } catch { return fail('O texto da Bíblia não respondeu. Verifique a ligação à Internet.'); }
    const pick = ref.verse ? verses.filter((v) => v.verse === ref.verse) : verses;
    if (!pick.length) return fail(`${name} ${ref.chapter} não tem o versículo ${ref.verse}.`);
    const label = `${name} ${ref.chapter}${ref.verse ? `:${ref.verse}` : ''}`;
    let text = '';
    for (const v of pick) { const line = `${v.verse} ${v.text} `; if (text.length + line.length > MAX_TEXT) break; text += line; }
    return ok(`${label}: ${text.trim()}`, {
      referencia: label, texto: text.trim(), traducao: 'Almeida Revista e Corrigida, 1911',
      open: { module: APP, screen: 'chapter', params: { bookId: id, chapter: ref.chapter, verse: ref.verse } },
    });
  },
});

registerTool({
  name: 'biblia.passagem.abrir',
  app: APP,
  description: 'Abre na app Bíblia uma passagem ("João 3") ou um livro ("Génesis").',
  params: {
    referencia: { type: 'string', description: 'Passagem ou nome do livro.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.referencia ?? '').trim();
    if (!q) return fail('Indique a passagem ou o livro.');
    const ref = parseRef(q);
    if (ref) {
      const label = `${ref.book[0]} ${ref.chapter}${ref.verse ? `:${ref.verse}` : ''}`;
      return ok(`A abrir ${label}.`, { referencia: label, open: { module: APP, screen: 'chapter', params: { bookId: ref.book[1], chapter: ref.chapter, verse: ref.verse } } });
    }
    const book = BOOKS.find(([pt]) => fold(pt) === fold(q)) ?? BOOKS.find(([pt]) => fold(pt).startsWith(fold(q)));
    if (!book) return fail(`Não encontrei o livro "${q}".`);
    const [name, id, chapters] = book;
    return ok(`A abrir ${name}.`, { livro: name, open: { module: APP, screen: chapters === 1 ? 'chapter' : 'book', params: { bookId: id, chapter: 1 } } });
  },
});
