// Ferramentas do FDAIE em Filmes e séries: procurar e abrir a ficha dentro da app.
// Usam a pesquisa do próprio módulo (a mesma da pesquisa global); o resultado traz o ecrã a abrir em data.open.
import { getModule } from '@nothing/core/registry';
import { load } from '@nothing/core/storage';
import { cleanList, progressOf } from '@nothing/services/media/library';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';

const APP = 'streaming';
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
  name: 'streaming.titulo.procurar',
  app: APP,
  description: 'Procura filmes, séries e vídeos de fontes abertas e oficiais.',
  params: {
    pesquisa: { type: 'string', description: 'O que procurar, por exemplo "Big Buck Bunny".', required: true },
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
  name: 'streaming.titulo.abrir',
  app: APP,
  description: 'Abre dentro da app o primeiro resultado para filmes, séries e vídeos de fontes abertas e oficiais.',
  params: {
    pesquisa: { type: 'string', description: 'O que abrir, por exemplo "Big Buck Bunny".', required: true },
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
  name: 'streaming.lista.ver',
  app: APP,
  description: 'O que a pessoa está a ver (Continuar a ver, com a percentagem) e o que guardou em A minha lista.',
  params: {},
  risk: 'read',
  run: async () => {
    const [c, w] = await Promise.all([load<unknown>('streaming:continuar', []), load<unknown>('streaming:aseguir', [])]).catch(() => [[], []] as unknown[][]);
    const cont = cleanList(c).slice(0, 10);
    const watch = cleanList(w).slice(0, 20);
    if (!cont.length && !watch.length) return ok('Não há nada em Continuar a ver nem em A minha lista.', { continuar: [], lista: [] });
    const partes = [
      cont.length ? `A ver: ${cont.map((x) => `${x.title} (${Math.round(progressOf(x) * 100)}%)`).join('; ')}.` : '',
      watch.length ? `Na lista: ${watch.map((x) => x.title).join('; ')}.` : '',
    ].filter(Boolean);
    return ok(partes.join(' '), {
      continuar: cont.map((x) => ({ titulo: x.title, progresso: Math.round(progressOf(x) * 100), open: x.route })),
      lista: watch.map((x) => ({ titulo: x.title, open: x.route })),
    });
  },
});
