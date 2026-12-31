// Ferramentas do FDAIE no Estudo: procurar artigos científicos abertos (OpenAlex, arXiv, Europe PMC) e
// explicar um termo com a definição da Wikipédia em português. Só leitura.
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { searchPapers, wikiDefinition } from './api';
import { dueCards, dueCountLabel, formatAuthors, rankPapers, streakLabel, type Paper } from './logic';
import { getCards, reviewStreakDays, reviewedToday, today } from './store';

const APP = 'study';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });

const brief = (p: Paper) => ({
  titulo: p.title, autores: formatAuthors(p.authors), ano: p.year ?? null, revista: p.venue ?? null, acessoAberto: p.oa,
  resumo: p.abstract ? p.abstract.slice(0, 500) : null, open: { module: APP, screen: 'artigo', params: { paper: p } },
});

registerTool({
  name: 'estudo.artigo.procurar',
  app: APP,
  description: 'Procura artigos científicos de acesso aberto sobre um tema. Termos em inglês dão mais resultados.',
  params: {
    pesquisa: { type: 'string', description: 'Tema ou palavras-chave.', required: true },
    recentes: { type: 'boolean', description: 'Ordenar pelos mais recentes em vez da relevância.' },
    soAbertos: { type: 'boolean', description: 'Só artigos com texto completo gratuito.' },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o tema.');
    const sort = a.recentes ? 'recentes' : 'relevancia';
    let out: Awaited<ReturnType<typeof searchPapers>>;
    try { out = await searchPapers(q, { oa: !!a.soAbertos, sort }); } catch (e) {
      return fail(e instanceof Error && /[ãõçáéíóú]/i.test(e.message) ? e.message : 'Nenhuma fonte científica respondeu. Verifique a ligação à Internet.');
    }
    const list = rankPapers(out.papers, q, sort).slice(0, 8);
    if (!list.length) return ok(`Nenhum artigo sobre "${q}".`, { artigos: [] });
    const failed = out.failed.length ? ` Sem resposta de: ${out.failed.join(', ')}.` : '';
    return ok(`${list.length} artigos: ${list.map((p) => `${p.title}${p.year ? ` (${p.year})` : ''}`).join('; ')}.${failed}`, { artigos: list.map(brief) });
  },
});

registerTool({
  name: 'estudo.termo.explicar',
  app: APP,
  description: 'Explica um termo ou conceito com o resumo da Wikipédia em português.',
  params: {
    termo: { type: 'string', description: 'Termo ou conceito, por exemplo "fotossíntese".', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.termo ?? '').trim();
    if (!q) return fail('Indique o termo.');
    let w: Awaited<ReturnType<typeof wikiDefinition>>;
    try { w = await wikiDefinition(q); } catch { return fail('A Wikipédia não respondeu. Verifique a ligação à Internet.'); }
    if (!w || !w.extract) return fail(`Não encontrei uma definição clara para "${q}".`);
    return ok(`${w.title}: ${w.extract.slice(0, 1200)} (Wikipédia, CC BY-SA)`, { titulo: w.title, texto: w.extract, url: w.url });
  },
});

registerTool({
  name: 'estudo.cartoes.ver',
  app: APP,
  description: 'Quantos cartões de estudo há para rever hoje, quantos já foram revistos e os dias seguidos a rever. Abre a revisão.',
  params: {},
  risk: 'read',
  run: async () => {
    const [cards, feitos, serie] = await Promise.all([getCards().catch(() => []), reviewedToday().catch(() => 0), reviewStreakDays().catch(() => 0)]);
    if (!cards.length) return ok('Ainda não há cartões. Crie-os à mão ou a partir de um artigo no Estudo.', { cartoes: 0, open: { module: APP, screen: 'cartao', params: {} } });
    const due = dueCards(cards, today());
    const partes = [dueCountLabel(due.length), feitos ? `${feitos} revistos hoje` : '', streakLabel(serie)].filter(Boolean);
    return ok(`${partes.join('. ')}.`, {
      cartoes: cards.length, paraRever: due.length, revistosHoje: feitos, diasSeguidos: serie,
      open: { module: APP, screen: due.length ? 'rever' : 'cartoes', params: {} },
    });
  },
});
