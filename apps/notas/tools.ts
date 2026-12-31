// Ferramentas do FDAIE nas Notas: procurar, ler, criar e juntar texto. Usam o armazenamento das Notas
// (packages/services/productivity/notesStore) directamente, sem passar pelos ecrãs.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { getNotes, newNote, preview, removeNote, upsertNote, type Note } from '@nothing/services/productivity/notesStore';
import { foldKeep, matches, snippet } from './logic';
import { registarFonte } from '@nothing/services/agente/indice';
import { apagarParaLixo, desfazerApagar, lerLixo, restaurarDoLixo } from './lixo';
import { prazoLixo } from './logic';

const APP = 'notes';
const MAX_BODY = 4000;
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });

const titleOf = (n: Note) => n.title.trim() || preview(n.body) || 'Sem título';
const brief = (n: Note, q = '') => ({ id: n.id, titulo: titleOf(n), excerto: snippet(n.body, q, 120), alterada: n.updatedAt, fixada: n.pinned });

async function notesOrNull(): Promise<Note[] | null> {
  try { const s = await getNotes(); return Array.isArray(s.notes) ? s.notes : []; } catch { return null; }
}

/** Nota pelo identificador ou pelo título (sem distinguir acentos nem maiúsculas). */
function findNote(notes: Note[], id?: unknown, titulo?: unknown): Note | null {
  if (typeof id === 'string' && id) { const n = notes.find((x) => x.id === id); if (n) return n; }
  const t = typeof titulo === 'string' ? foldKeep(titulo.trim()) : '';
  if (!t) return null;
  return notes.find((x) => foldKeep(titleOf(x)) === t) ?? notes.find((x) => foldKeep(titleOf(x)).includes(t)) ?? null;
}

const UNAVAILABLE = 'As Notas não abriram neste telefone. Tente de novo.';

registerTool({
  name: 'notas.nota.procurar',
  app: APP,
  description: 'Procura notas por palavras no título e no texto. Sem pesquisa, devolve as mais recentes.',
  params: {
    pesquisa: { type: 'string', description: 'Palavras a procurar.' },
    limite: { type: 'number', description: 'Máximo de notas (1 a 20, por omissão 8).' },
  },
  risk: 'read',
  run: async (a) => {
    const notes = await notesOrNull();
    if (!notes) return fail(UNAVAILABLE);
    const q = typeof a.pesquisa === 'string' ? a.pesquisa.trim() : '';
    const max = Math.max(1, Math.min(20, Math.round(Number(a.limite) || 8)));
    const found = notes.filter((n) => matches(`${n.title}\n${n.body}`, q)).sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.updatedAt - x.updatedAt);
    const list = found.slice(0, max).map((n) => brief(n, q));
    if (!list.length) return ok(q ? `Nenhuma nota com "${q}".` : 'Ainda não há notas.', { notas: [] });
    const head = q ? `${found.length} nota${found.length === 1 ? '' : 's'} com "${q}"` : `${list.length} nota${list.length === 1 ? '' : 's'} recentes`;
    return ok(`${head}: ${list.map((n) => n.titulo).join('; ')}.`, { notas: list });
  },
});

registerTool({
  name: 'notas.nota.ler',
  app: APP,
  description: 'Lê o texto completo de uma nota, pelo identificador ou pelo título.',
  params: {
    id: { type: 'string', description: 'Identificador da nota (de notas.nota.procurar).' },
    titulo: { type: 'string', description: 'Título da nota, se não souber o identificador.' },
  },
  risk: 'read',
  run: async (a) => {
    const notes = await notesOrNull();
    if (!notes) return fail(UNAVAILABLE);
    if (!a.id && !a.titulo) return fail('Indique o identificador ou o título da nota.');
    const n = findNote(notes, a.id, a.titulo);
    if (!n) return fail('Não encontrei essa nota.');
    const body = n.body.length > MAX_BODY ? `${n.body.slice(0, MAX_BODY)}...` : n.body;
    return ok(`${titleOf(n)}:\n${body || '(nota vazia)'}`, { id: n.id, titulo: titleOf(n), texto: body, cortada: n.body.length > MAX_BODY, etiquetas: n.tags });
  },
});

registerTool({
  name: 'notas.nota.criar',
  app: APP,
  description: 'Cria uma nota nova com título e texto.',
  params: {
    titulo: { type: 'string', description: 'Título da nota.' },
    texto: { type: 'string', description: 'Texto da nota.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const notes = await notesOrNull();
    if (!notes) return fail(UNAVAILABLE);
    const title = String(a.titulo ?? '').trim().slice(0, 200);
    const body = String(a.texto ?? '').trim();
    if (!title && !body) return fail('A nota precisa de título ou de texto.');
    const n = newNote({ title, body });
    upsertNote(n);
    return ok(`Nota "${titleOf(n)}" criada.`, { id: n.id, titulo: titleOf(n), open: { module: APP, screen: 'ver', params: { id: n.id } } }, async () => { removeNote(n.id); });
  },
});

registerTool({
  name: 'notas.nota.juntar',
  app: APP,
  description: 'Junta texto ao fim de uma nota que já existe.',
  params: {
    id: { type: 'string', description: 'Identificador da nota.' },
    titulo: { type: 'string', description: 'Título da nota, se não souber o identificador.' },
    texto: { type: 'string', description: 'Texto a juntar.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const notes = await notesOrNull();
    if (!notes) return fail(UNAVAILABLE);
    const add = String(a.texto ?? '').trim();
    if (!add) return fail('Não há texto para juntar.');
    const n = findNote(notes, a.id, a.titulo);
    if (!n) return fail('Não encontrei essa nota.');
    const before = { ...n };
    const next: Note = { ...n, body: n.body.trim() ? `${n.body.replace(/\s+$/, '')}\n${add}` : add, updatedAt: Date.now() };
    upsertNote(next);
    return ok(`Texto juntado à nota "${titleOf(n)}".`, { id: n.id }, async () => { upsertNote(before); });
  },
});

registerTool({
  name: 'notas.nota.remover',
  app: APP,
  description: 'Move uma nota para o Lixo das Notas, onde fica 30 dias e pode ser restaurada.',
  params: {
    id: { type: 'string', description: 'Identificador da nota.' },
    titulo: { type: 'string', description: 'Título da nota, se não souber o identificador.' },
  },
  risk: 'write',
  run: async (a) => {
    const notes = await notesOrNull();
    if (!notes) return fail(UNAVAILABLE);
    const n = findNote(notes, a.id, a.titulo);
    if (!n) return fail('Não encontrei essa nota.');
    const removida = await apagarParaLixo(n.id);
    if (!removida) return fail('Não foi possível apagar a nota.');
    return ok(`Nota "${titleOf(n)}" movida para o Lixo. Fica lá 30 dias.`, { id: n.id }, async () => { desfazerApagar(removida); });
  },
});

registerTool({
  name: 'notas.lixo.listar',
  app: APP,
  description: 'Lista as notas que estão no Lixo, com os dias que faltam para saírem de vez.',
  params: {},
  risk: 'read',
  run: async () => {
    const l = await lerLixo();
    if (!l.length) return ok('O Lixo das Notas está vazio.', { notas: [] });
    const agora = Date.now();
    const notas = l.slice(0, 20).map((e) => ({ id: e.nota.id, titulo: titleOf(e.nota), apagada: e.apagadaEm, prazo: prazoLixo(e.apagadaEm, agora) }));
    return ok(`${l.length} nota${l.length === 1 ? '' : 's'} no Lixo: ${notas.map((n) => n.titulo).join('; ')}.`, { notas, open: { module: APP, screen: 'lixo', params: {} } });
  },
});

registerTool({
  name: 'notas.nota.restaurar',
  app: APP,
  description: 'Restaura uma nota do Lixo, pelo identificador ou pelo título.',
  params: {
    id: { type: 'string', description: 'Identificador da nota (de notas.lixo.listar).' },
    titulo: { type: 'string', description: 'Título da nota, se não souber o identificador.' },
  },
  risk: 'write',
  run: async (a) => {
    const l = await lerLixo();
    const e = findNote(l.map((x) => x.nota), a.id, a.titulo);
    if (!e) return fail('Essa nota não está no Lixo.');
    const n = await restaurarDoLixo(e.id);
    if (!n) return fail('Não foi possível restaurar a nota.');
    return ok(`Nota "${titleOf(n)}" restaurada.`, { id: n.id, open: { module: APP, screen: 'ver', params: { id: n.id } } }, async () => { await apagarParaLixo(n.id); });
  },
});

// Fonte do índice local do FDAIE ("o que escrevi sobre o judo"): título e texto de cada nota.
registarFonte({
  id: 'notas', nome: 'Notas', app: APP,
  ler: async () => ((await notesOrNull()) ?? []).map((n) => ({ id: n.id, titulo: titleOf(n), texto: n.body.slice(0, 2000), t: n.updatedAt, abrir: { module: APP, screen: 'index', params: { id: n.id } } })),
});
