// Ferramentas do FDAIE nos Ficheiros do NOTHING: ver os ficheiros recentes de cada tipo e procurar pelo nome.
// Só leem (nada se apaga nem se envia pelo FDAIE). Usam o MediaStore do Android por NothingFicheiros.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import type { MediaItem, MediaKind } from '@nothing/native/ficheiros';
import { fmtSize, itemLine, maiores, somaTamanho } from './logic';
import { NO_NATIVE, filesNative, hasMediaAccess, listMedia } from './media';
import { registarFonte } from '@nothing/services/agente/indice';

const APP = 'files';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string, data?: unknown): ToolResult => ({ ok: false, text, ...(data !== undefined ? { data } : {}) });
const OPEN = { open: { module: APP, screen: 'index', params: {} } };

const KIND: Record<string, MediaKind> = { fotografias: 'images', videos: 'videos', audio: 'audio', documentos: 'documents', transferencias: 'downloads' };
const LABEL: Record<string, string> = { fotografias: 'fotografias', videos: 'vídeos', audio: 'ficheiros de áudio', documentos: 'documentos', transferencias: 'transferências' };
const brief = (it: MediaItem) => ({ nome: it.name, tipo: it.mime, tamanho: it.size, alterado: it.modified, uri: it.uri });

async function ready(kind: MediaKind): Promise<ToolResult | null> {
  if (!filesNative()) return fail(NO_NATIVE);
  if (kind !== 'documents' && kind !== 'downloads' && !(await hasMediaAccess())) return fail('Os Ficheiros ainda não têm autorização para ver as fotografias, os vídeos e o áudio. Abra os Ficheiros e toque em Permitir.', OPEN);
  return null;
}

registerTool({
  name: 'ficheiros.recentes.listar',
  app: APP,
  description: 'Ficheiros mais recentes do telefone de um tipo: fotografias, vídeos, áudio, documentos ou transferências.',
  params: {
    tipo: { type: 'string', description: 'Tipo de ficheiro (por omissão fotografias).', enum: ['fotografias', 'videos', 'audio', 'documentos', 'transferencias'] },
    limite: { type: 'number', description: 'Quantos (1 a 30, por omissão 10).' },
  },
  risk: 'read',
  examples: ['últimas fotografias', 'que transferências tenho', 'documentos recentes'],
  match: (text) => {
    const f = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[?!.]+$/, '').trim();
    const m = /^(?:ultim[ao]s|recentes|ver as ultimas|ver os ultimos|que) ?(fotografias|fotos|videos|audios?|documentos|transferencias|downloads)(?: recentes| tenho)?$/.exec(f)
      ?? /^(fotografias|fotos|videos|documentos|transferencias|downloads) recentes$/.exec(f);
    if (!m) return null;
    const k = m[1].startsWith('foto') ? 'fotografias' : m[1].startsWith('audio') ? 'audio' : m[1] === 'downloads' ? 'transferencias' : m[1];
    return { tipo: k };
  },
  run: async (a) => {
    const tipo = typeof a.tipo === 'string' && KIND[a.tipo] ? a.tipo : 'fotografias';
    const kind = KIND[tipo];
    const stop = await ready(kind);
    if (stop) return stop;
    const n = Math.max(1, Math.min(30, Math.round(Number(a.limite) || 10)));
    const r = await listMedia(kind, 'data', '', 0, n);
    if (r.error) return fail(r.error);
    if (!r.items.length) return ok(`Não encontrei ${LABEL[tipo]}.`, { ficheiros: [] });
    const now = Date.now();
    const lines = r.items.slice(0, 8).map((it) => `${it.name} (${itemLine(it, now)})`);
    return ok(`${r.items.length} ${LABEL[tipo]} mais recentes: ${lines.join('; ')}.`, { ficheiros: r.items.map(brief) });
  },
});

registerTool({
  name: 'ficheiros.ficheiro.procurar',
  app: APP,
  description: 'Procura ficheiros do telefone pelo nome, em fotografias, vídeos, áudio, documentos e transferências.',
  params: {
    pesquisa: { type: 'string', description: 'Parte do nome do ficheiro.', required: true },
  },
  risk: 'read',
  examples: ['procura o ficheiro contrato', 'onde está o pdf da factura'],
  match: (text) => {
    const m = /^(?:procura(?:r)?|encontra(?:r)?|onde esta) (?:o |a )?(?:ficheiro|documento|pdf|fotografia|foto|video)(?: chamado| com o nome| da| do| de)? (.{2,60})$/.exec(text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[?!.]+$/, '').trim());
    return m ? { pesquisa: m[1] } : null;
  },
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim().slice(0, 80);
    if (q.length < 2) return fail('Escreva pelo menos duas letras do nome.');
    if (!filesNative()) return fail(NO_NATIVE);
    const media = await hasMediaAccess();
    const kinds: MediaKind[] = media ? ['documents', 'downloads', 'images', 'videos', 'audio'] : ['documents', 'downloads'];
    const found: MediaItem[] = [];
    for (const k of kinds) {
      const r = await listMedia(k, 'data', q, 0, 10);
      for (const it of r.items) if (!found.some((x) => x.uri === it.uri)) found.push(it);
      if (found.length >= 20) break;
    }
    if (!found.length) return ok(`Não encontrei ficheiros com "${q}" no nome.${media ? '' : ' Sem autorização, só procurei nos documentos e nas transferências.'}`, { ficheiros: [] });
    return ok(`${found.length} ficheiro${found.length === 1 ? '' : 's'}: ${found.slice(0, 8).map((it) => `${it.name} (${fmtSize(it.size)})`).join('; ')}.`, { ficheiros: found.map(brief) });
  },
});

// Fonte do índice local do FDAIE ("onde guardei o contrato"): nomes dos documentos e transferências recentes.
registarFonte({
  id: 'ficheiros', nome: 'Ficheiros', app: APP,
  ler: async () => {
    if (!filesNative()) return [];
    const out: { id: string; titulo: string; texto: string; t: number; abrir: { module: string; screen: string; params: Record<string, unknown> } }[] = [];
    for (const k of ['documents', 'downloads'] as MediaKind[]) {
      const r = await listMedia(k, 'data', '', 0, 200);
      for (const it of r.items) out.push({ id: it.uri, titulo: it.name, texto: it.album ?? (k === 'documents' ? 'Documentos' : 'Transferências'), t: it.modified || it.taken, abrir: { module: APP, screen: 'index', params: {} } });
    }
    return out;
  },
});

registerTool({
  name: 'ficheiros.espaco.maiores',
  app: APP,
  description: 'Os ficheiros maiores do telefone (vídeos, fotografias, áudio, documentos e transferências), para libertar espaço. Só lê.',
  params: {
    limite: { type: 'number', description: 'Quantos (1 a 20, por omissão 10).' },
  },
  risk: 'read',
  run: async (a) => {
    const no = await ready('videos');
    if (no) return no;
    const n = Math.max(1, Math.min(20, Math.round(Number(a.limite) || 10)));
    const kinds: MediaKind[] = ['videos', 'images', 'audio', 'documents', 'downloads'];
    const r = await Promise.all(kinds.map((k) => listMedia(k, 'tamanho', '', 0, 20)));
    const top = maiores(r.map((x) => x.items), n);
    if (!top.length) return ok('Não encontrei ficheiros para medir.', { ficheiros: [] });
    return ok(`Os ${top.length} maiores somam ${fmtSize(somaTamanho(top))}: ${top.slice(0, 5).map((it) => `${it.name} (${fmtSize(it.size)})`).join('; ')}.`, {
      total: somaTamanho(top), ficheiros: top.map(brief), open: { module: APP, screen: 'espaco', params: {} },
    });
  },
});
