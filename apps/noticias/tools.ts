// Ferramentas do FDAIE nas Notícias: principais notícias, notícias de IA, procurar e ler um artigo para resumir.
// Usam o armazenamento das Notícias (store.ts) e as regras de ordenação da app (rss.ts). Só leitura.
import { getModule } from '@nothing/core/registry';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { SOURCE_WEIGHTS } from './feeds';
import { clusterItems, extractParagraphs, rankAi, rankForYou, sectionLabel, timeAgo, TOPICS, type Cluster, type Item, type Topic } from './rss';
import { fetchText, getNews, initNews, refreshNews } from './store';

const APP = 'news';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const MAX_TEXT = 6000;
/** Espera pela promessa no máximo ms milissegundos (devolve null se o tempo acabar) e limpa o temporizador. */
async function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<null>((res) => { timer = setTimeout(() => res(null), ms); })]);
  } finally { if (timer) clearTimeout(timer); }
}

const openOf = (i: Item) => ({ module: APP, screen: 'article', params: { item: i } });
const brief = (c: Cluster) => ({ titulo: c.lead.title, fonte: c.lead.source, quando: timeAgo(c.lead.at), url: c.lead.url, resumo: c.lead.lang === 'en' ? null : c.lead.summary ?? null, outrasFontes: c.others.length, open: openOf(c.lead) });

/** Lista actual: abre a cópia do telefone e tenta actualizar sem esperar mais de 12 segundos. */
async function items(): Promise<Item[]> {
  await initNews();
  await within(refreshNews().catch(() => {}), 12000);
  return getNews().items;
}

function lines(list: Cluster[]) {
  return list.map((c, i) => `${i + 1}. ${c.lead.title} (${c.lead.source})`).join('; ');
}

registerTool({
  name: 'noticias.principais.listar',
  app: APP,
  description: 'Principais notícias do momento, ordenadas para a pessoa, ou de uma secção (Angola, mundo, desporto e outras).',
  params: {
    seccao: { type: 'string', description: 'Secção, por omissão as escolhidas para a pessoa.', enum: TOPICS as string[] },
    limite: { type: 'number', description: 'Quantas notícias (1 a 15, por omissão 6).' },
  },
  risk: 'read',
  run: async (a) => {
    let all: Item[];
    try { all = await items(); } catch { return fail('As Notícias não abriram. Tente de novo.'); }
    if (!all.length) return fail(getNews().error ?? 'Ainda não há notícias. Verifique a ligação à Internet.');
    const n = Math.max(1, Math.min(15, Math.round(Number(a.limite) || 6)));
    const section = a.seccao as Topic | undefined;
    const pool = section ? all.filter((i) => i.sections.includes(section)) : all;
    const s = getNews();
    const ranked = rankForYou(clusterItems(pool.slice(0, 200)), s.affinity, new Set(s.read)).slice(0, n);
    if (!ranked.length) return ok(`Sem notícias recentes em ${sectionLabel(section ?? '')}.`, { noticias: [] });
    return ok(`${section ? sectionLabel(section) : 'Principais notícias'}: ${lines(ranked)}.`, { noticias: ranked.map(brief), offline: s.offline });
  },
});

registerTool({
  name: 'noticias.ia.listar',
  app: APP,
  description: 'Notícias de inteligência artificial mais relevantes do momento.',
  params: {
    limite: { type: 'number', description: 'Quantas notícias (1 a 15, por omissão 6).' },
  },
  risk: 'read',
  run: async (a) => {
    let all: Item[];
    try { all = await items(); } catch { return fail('As Notícias não abriram. Tente de novo.'); }
    const n = Math.max(1, Math.min(15, Math.round(Number(a.limite) || 6)));
    const ranked = rankAi(clusterItems(all.filter((i) => i.sections.includes('ia')).slice(0, 200)), SOURCE_WEIGHTS, Date.now(), {}, new Set(getNews().read)).slice(0, n);
    if (!ranked.length) return ok('Sem notícias de IA recentes.', { noticias: [] });
    return ok(`Notícias de IA: ${lines(ranked)}.`, { noticias: ranked.map(brief) });
  },
});

registerTool({
  name: 'noticias.noticia.procurar',
  app: APP,
  description: 'Procura notícias recentes por palavras.',
  params: {
    pesquisa: { type: 'string', description: 'Palavras a procurar.', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o que procurar.');
    const search = getModule(APP)?.search;
    if (!search) return fail('A pesquisa das Notícias não está disponível.');
    try { await items(); } catch {}
    const r = await search(q).catch(() => []);
    if (!r.length) return ok(`Nenhuma notícia recente com "${q}".`, { noticias: [] });
    return ok(`${r.length} notícia${r.length === 1 ? '' : 's'}: ${r.map((x) => x.title).join('; ')}.`, {
      noticias: r.map((x) => ({ titulo: x.title, detalhe: x.subtitle ?? null, url: (x.params?.item as Item | undefined)?.url ?? null, open: { module: x.moduleId, screen: x.screen, params: x.params ?? {} } })),
    });
  },
});

registerTool({
  name: 'noticias.artigo.ler',
  app: APP,
  description: 'Lê o texto de um artigo pelo endereço, para o resumir. Devolve o texto, não abre o ecrã.',
  params: {
    url: { type: 'string', description: 'Endereço do artigo (de noticias.principais.listar ou noticias.noticia.procurar).', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const url = String(a.url ?? '').trim();
    if (!/^https?:\/\//i.test(url)) return fail('O endereço tem de começar por http:// ou https://.');
    let paragraphs: string[];
    try { paragraphs = extractParagraphs(await fetchText(url, 20000)); } catch { return fail('Não consegui abrir o artigo. O site pode estar indisponível.'); }
    if (!paragraphs.length) return fail('O artigo não tem texto que se possa ler aqui. Abra-o no ecrã do artigo.');
    let text = '';
    for (const p of paragraphs) { if (text.length + p.length > MAX_TEXT) break; text += `${p}\n`; }
    const known = getNews().items.find((i) => i.url === url);
    const head = known ? `${known.title} (${known.source}).` : 'Artigo.';
    return ok(`${head} ${paragraphs.slice(0, 2).join(' ').slice(0, 600)}`, { titulo: known?.title ?? null, texto: text.trim(), cortado: text.length < paragraphs.join('\n').length, ...(known ? { open: openOf(known) } : {}) });
  },
});

registerTool({
  name: 'noticias.guardados.listar',
  app: APP,
  description: 'Os artigos que a pessoa guardou para ler depois, do mais recente para o mais antigo.',
  params: {},
  risk: 'read',
  run: async () => {
    await initNews();
    const saved = getNews().saved.slice(0, 15);
    if (!saved.length) return ok('Não há artigos guardados. Num artigo, toque em Guardar.', { artigos: [] });
    return ok(`${saved.length} guardados: ${saved.map((x) => `${x.title} (${x.source})`).join('; ')}.`, {
      artigos: saved.map((x) => ({ titulo: x.title, fonte: x.source, quando: x.at ? timeAgo(x.at) : null, open: { module: APP, screen: 'article', params: { item: x } } })),
    });
  },
});
