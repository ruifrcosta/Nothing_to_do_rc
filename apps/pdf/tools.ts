// Ferramentas do FDAIE no PDF: listar os documentos do telefone e criar um PDF a partir de texto.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { PDF_MISSING, SOURCE_LABEL, createPdf, deletePdf, listPdfs, pdfAvailable, textToHtml, type PdfFile } from '@nothing/services/pdf/native';
import { listLocal } from './files';
import { fmtBytes } from './logic';

const APP = 'pdf';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const openOf = (f: { uri: string; title: string; id: string }) => ({ module: APP, screen: 'ver', params: { uri: f.uri, title: f.title, id: f.id } });

registerTool({
  name: 'pdf.documento.listar',
  app: APP,
  description: 'Lista os PDF guardados no telefone, os mais recentes primeiro, com pesquisa opcional pelo nome.',
  params: {
    pesquisa: { type: 'string', description: 'Parte do nome do documento.' },
  },
  risk: 'read',
  run: async (a) => {
    const [files, local] = await Promise.all([listPdfs().catch(() => [] as PdfFile[]), listLocal().catch(() => [])]);
    const all = [
      ...files.map((f) => ({ id: f.id, title: f.title, uri: f.uri, createdAt: f.createdAt, bytes: f.bytes, origem: SOURCE_LABEL[f.source] ?? 'Documentos' })),
      ...local.map((l) => ({ id: l.id, title: l.title, uri: l.uri, createdAt: l.createdAt, bytes: l.bytes, origem: 'Internet' })),
    ].sort((x, y) => y.createdAt - x.createdAt);
    const q = typeof a.pesquisa === 'string' ? a.pesquisa.trim().toLowerCase() : '';
    const pick = (q ? all.filter((f) => f.title.toLowerCase().includes(q)) : all).slice(0, 20);
    if (!pick.length) return ok(q ? `Nenhum PDF com "${a.pesquisa}".` : 'Ainda não há PDF no telefone.', { documentos: [] });
    return ok(`${pick.length} PDF: ${pick.map((f) => f.title).join('; ')}.`, {
      documentos: pick.map((f) => ({ id: f.id, titulo: f.title, origem: f.origem, tamanho: fmtBytes(f.bytes) || null, criado: f.createdAt, open: openOf(f) })),
    });
  },
});

registerTool({
  name: 'pdf.documento.criar',
  app: APP,
  description: 'Cria um PDF no telefone a partir de um título e de texto (listas com "-" e negrito com **).',
  params: {
    titulo: { type: 'string', description: 'Título do documento.', required: true },
    texto: { type: 'string', description: 'Conteúdo do documento.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    if (!pdfAvailable()) return fail(PDF_MISSING);
    const title = String(a.titulo ?? '').trim().slice(0, 120) || 'Documento';
    const body = String(a.texto ?? '').trim();
    if (!body) return fail('O documento precisa de texto.');
    let f: PdfFile | null;
    try { f = await createPdf(title, textToHtml(title, body), 'texto'); } catch { f = null; }
    if (!f) return fail('Não foi possível criar o PDF neste telefone.');
    const file = f;
    return ok(`PDF "${file.title}" criado.`, { id: file.id, titulo: file.title, open: openOf(file) }, async () => { await deletePdf(file); });
  },
});

registerTool({
  name: 'pdf.documento.abrir',
  app: APP,
  description: 'Abre no visualizador o PDF do telefone cujo nome corresponde à pesquisa (o mais recente, se houver vários).',
  params: {
    pesquisa: { type: 'string', description: 'Parte do nome do documento.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim().toLowerCase();
    if (!q) return fail('Indique o nome do documento.');
    const [files, local] = await Promise.all([listPdfs().catch(() => [] as PdfFile[]), listLocal().catch(() => [])]);
    const all = [...files, ...local].map((f) => ({ id: f.id, title: f.title, uri: f.uri, createdAt: f.createdAt })).sort((x, y) => y.createdAt - x.createdAt);
    const f = all.find((x) => x.title.toLowerCase().includes(q));
    if (!f) return fail(`Nenhum PDF com "${a.pesquisa}".`);
    return ok(`A abrir ${f.title}.`, { titulo: f.title, open: openOf(f) });
  },
});
