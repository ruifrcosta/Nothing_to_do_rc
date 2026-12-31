// Ferramentas do FDAIE no Anime: procurar anime e manga e abrir a ficha dentro da app.
// Usam a pesquisa do próprio módulo (a mesma da pesquisa global); o resultado traz o ecrã a abrir em data.open.
import { getModule } from '@nothing/core/registry';
import { load } from '@nothing/core/storage';
import { listLabel, type Entry } from './lists';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';

const APP = 'anime';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });

type Found = { titulo: string; detalhe: string | null; open: { module: string; screen: string; params: Record<string, unknown> } };

/** Resultados da pesquisa do módulo, ou null se a pesquisa não existir ou falhar. */
async function find(q: string): Promise<Found[] | null> {
  const search = getModule(APP)?.search;
  if (!search) return null;
  try {
    const r = await search(q);
    return (Array.isArray(r) ? r : []).map((x) => ({ titulo: x.title, detalhe: x.subtitle ?? null, open: { module: x.moduleId, screen: x.screen, params: x.params ?? {} } }));
  } catch { return null; }
}

registerTool({
  name: 'anime.titulo.procurar',
  app: APP,
  description: 'Procura anime e manga.',
  params: {
    pesquisa: { type: 'string', description: 'O que procurar, por exemplo "One Piece".', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o que procurar.');
    const r = await find(q);
    if (!r) return fail('A pesquisa não respondeu. Verifique a ligação à Internet e tente de novo.');
    if (!r.length) return ok(`Nada encontrado para "${q}".`, { resultados: [] });
    return ok(`${r.length} resultado${r.length === 1 ? '' : 's'}: ${r.map((x) => (x.detalhe ? `${x.titulo} (${x.detalhe})` : x.titulo)).join('; ')}.`, { resultados: r });
  },
});

registerTool({
  name: 'anime.titulo.abrir',
  app: APP,
  description: 'Abre dentro da app o primeiro resultado para anime e manga.',
  params: {
    pesquisa: { type: 'string', description: 'O que abrir, por exemplo "One Piece".', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o que abrir.');
    const r = await find(q);
    if (!r) return fail('A pesquisa não respondeu. Verifique a ligação à Internet e tente de novo.');
    if (!r.length) return fail(`Nada encontrado para "${q}".`);
    return ok(`A abrir ${r[0].titulo}.`, { titulo: r[0].titulo, open: r[0].open });
  },
});

registerTool({
  name: 'anime.listas.ver',
  app: APP,
  description: 'As listas de anime e manga da pessoa (a ver ou a ler, planeado, vistos), com o progresso e o próximo episódio.',
  params: {
    lista: { type: 'string', description: 'aver, planeado ou vistos. Sem lista, devolve as que estão a ver ou a ler.' },
  },
  risk: 'read',
  run: async (a) => {
    const quer = String(a.lista ?? 'aver').trim().toLowerCase();
    const lista = quer === 'planeado' || quer === 'vistos' ? quer : 'aver';
    const todas = Object.values((await load<Record<string, Entry>>('anime:lists', {}).catch(() => ({}))) ?? {}).filter((e): e is Entry => !!e && typeof e === 'object' && !!e.title);
    const sel = todas.filter((e) => e.list === lista).sort((x, y) => y.updatedAt - x.updatedAt).slice(0, 20);
    if (!sel.length) return ok(`A lista ${listLabel(lista, 'anime')} está vazia.`, { itens: [] });
    const fmt = (e: Entry) => {
      const prog = e.total ? `${e.progress} de ${e.total}` : e.progress ? `${e.progress}` : '';
      const prox = e.next && e.next.at > Date.now() ? `, episódio ${e.next.episode} a ${new Date(e.next.at).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}` : '';
      return `${e.title}${prog ? ` (${prog})` : ''}${prox}`;
    };
    return ok(`${sel.length} em ${listLabel(lista, 'anime')}: ${sel.map(fmt).join('; ')}.`, {
      itens: sel.map((e) => ({ titulo: e.title, tipo: e.kind, progresso: e.progress, total: e.total ?? null, proximo: e.next ?? null })),
    });
  },
});
