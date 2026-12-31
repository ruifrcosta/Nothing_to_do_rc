// Ferramentas do FDAIE na Leitura: procurar livros e textos e abri-los no leitor da app.
// Usam a pesquisa do próprio módulo (a mesma da pesquisa global); o resultado traz o ecrã a abrir em data.open.
import { getModule } from '@nothing/core/registry';
import { contagens, diaIso, fraseRitmo, lerEstantes, lerRitmo, naEstante, nomeEstante, type EstanteId } from './estantes';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';

const APP = 'reading';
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
  name: 'leitura.livro.procurar',
  app: APP,
  description: 'Procura livros de domínio público e textos da Wikisource.',
  params: {
    pesquisa: { type: 'string', description: 'O que procurar, por exemplo "Os Lusíadas".', required: true },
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
  name: 'leitura.livro.abrir',
  app: APP,
  description: 'Abre dentro da app o primeiro resultado para livros de domínio público e textos da Wikisource.',
  params: {
    pesquisa: { type: 'string', description: 'O que abrir, por exemplo "Os Lusíadas".', required: true },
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
  name: 'leitura.estante.listar',
  app: APP,
  description: 'Os livros nas estantes da Leitura (a ler, quero ler, lidos), com a página em que ficou e o ritmo de leitura.',
  params: {
    estante: { type: 'string', description: 'a-ler, quero ou lido. Sem estante, devolve o resumo das três.' },
  },
  risk: 'read',
  run: async (a) => {
    const [livros, ritmo] = await Promise.all([lerEstantes(), lerRitmo()]);
    const frase = fraseRitmo(ritmo, diaIso());
    const pedida = String(a.estante ?? '').trim() as EstanteId;
    if (pedida === 'a-ler' || pedida === 'quero' || pedida === 'lido') {
      const l = naEstante(livros, pedida).slice(0, 20);
      if (!l.length) return ok(`A estante ${nomeEstante(pedida)} está vazia.`, { livros: [] });
      return ok(`${nomeEstante(pedida)}: ${l.map((x) => (x.total && pedida === 'a-ler' ? `${x.title} (página ${(x.pagina ?? 0) + 1} de ${x.total})` : x.title)).join('; ')}.`, {
        livros: l.map((x) => ({ titulo: x.title, autor: x.author ?? null, pagina: x.pagina ?? null, total: x.total ?? null, open: { module: APP, screen: 'book', params: { id: Number(x.key.slice(2)), title: x.title } } })),
      });
    }
    const c = contagens(livros);
    return ok(`${c['a-ler']} a ler, ${c.quero} para ler e ${c.lido} lidos.${frase ? ` ${frase}.` : ''}`, { contagens: c, ritmo: frase || null, open: { module: APP, screen: 'estantes', params: {} } });
  },
});
