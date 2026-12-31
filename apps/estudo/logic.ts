/*
 * Estudo: funções puras (sem React Native nem rede), testadas em __tests__/estudo.test.ts.
 * Leitura das respostas do OpenAlex, do arXiv, da Europe PMC e da Wikipédia, junção e remoção de
 * duplicados, ordenação, repetição espaçada (SM-2) e criação de cartões a partir de textos.
 */
import { extractiveSummary, fold, interestScore, terms } from '@nothing/services/aiText';

export type SourceId = 'openalex' | 'arxiv' | 'europepmc';
export const SOURCE_LABEL: Record<SourceId, string> = { openalex: 'OpenAlex', arxiv: 'arXiv', europepmc: 'Europe PMC' };

export type Paper = {
  /** Identificador estável: doi:, arxiv:, pmid: ou t: (título normalizado). */
  key: string;
  title: string;
  authors: string[];
  year?: number;
  /** Data de publicação AAAA-MM-DD, quando a fonte a dá. */
  date?: string;
  venue?: string;
  doi?: string;
  arxivId?: string;
  pmid?: string;
  abstract?: string;
  /** Acesso aberto (texto completo gratuito). */
  oa: boolean;
  pdfUrl?: string;
  /** Página do artigo (editora, arXiv, Europe PMC ou doi.org). */
  url?: string;
  citations?: number;
  sources: SourceId[];
  /** Temas e palavras-chave dados pela fonte. */
  keywords: string[];
};

export type SortMode = 'relevancia' | 'recentes' | 'citados';
export const SORT_LABEL: Record<SortMode, string> = { relevancia: 'Relevância', recentes: 'Mais recentes', citados: 'Mais citados' };

/* ---------- texto ---------- */

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', ndash: '-', mdash: '-', laquo: '"', raquo: '"', middot: ',' };

/** Descodifica entidades HTML e troca travessões, aspas angulares e ponto médio por sinais simples. */
export function decodeEntities(s: string): string {
  let out = s;
  for (let i = 0; i < 2 && /&(#x?[0-9a-f]+|[a-z]+);/i.test(out); i++) {
    out = out
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCode(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => safeCode(Number(d)))
      .replace(/&([a-z]+);/gi, (m, n) => (n in ENT ? ENT[n] : m));
  }
  return out.replace(/[\u2012\u2013\u2014\u2015]/g, '-').replace(/[\u00ab\u00bb]/g, '"').replace(/\u00b7/g, ',');
}
const safeCode = (n: number) => (Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');

/** Texto limpo: sem etiquetas HTML, XML ou JATS, sem CDATA, com espaços normais. */
export function cleanText(s: string | null | undefined): string {
  if (!s) return '';
  const noCdata = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return decodeEntities(noCdata.replace(/<\/(p|h\d|div|li|sec|jats:p|jats:sec|title)>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Resumo de artigo limpo: sem o rótulo "Abstract" no início. */
export function cleanAbstract(s: string | null | undefined): string {
  return cleanText(s).replace(/^(abstract|summary|resumo|background)\s*[:.]?\s+/i, '').trim();
}

/**
 * O OpenAlex não dá o resumo em texto: dá um índice invertido (palavra para posições).
 * Esta função repõe o texto pela ordem das posições.
 */
export function rebuildAbstract(inv: Record<string, number[]> | null | undefined): string {
  if (!inv || typeof inv !== 'object') return '';
  const words: string[] = [];
  let count = 0;
  for (const [word, positions] of Object.entries(inv)) {
    if (!Array.isArray(positions)) continue;
    for (const p of positions) {
      if (!Number.isInteger(p) || p < 0 || p > 20000) continue;
      words[p] = word;
      count++;
    }
  }
  if (!count) return '';
  return cleanAbstract(words.filter((w) => w !== undefined).join(' '));
}

/** Título normalizado para comparar (sem acentos, pontuação nem maiúsculas). */
export const normTitle = (t: string) => fold(cleanText(t)).replace(/[^a-z0-9]+/g, ' ').trim();

/** DOI em minúsculas, sem prefixo https://doi.org/ nem doi:. */
export function normDoi(d: string | null | undefined): string | undefined {
  if (!d) return undefined;
  const m = /(10\.\d{4,9}\/\S+)/i.exec(d.trim());
  return m ? m[1].replace(/[.,;]+$/, '').toLowerCase() : undefined;
}

/** Identificador do arXiv sem versão (2401.01234 ou hep-th/9901001). */
export function arxivIdOf(s: string | null | undefined): string | undefined {
  if (!s) return undefined;
  const t = s.trim();
  const m = /(?:arxiv\.org\/(?:abs|pdf)\/|arxiv[.:])?(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?(?:\.pdf)?$/i.exec(t);
  return m ? m[1].toLowerCase() : undefined;
}

const httpUrl = (u: unknown): string | undefined => (typeof u === 'string' && /^https?:\/\/\S+$/i.test(u.trim()) ? u.trim() : undefined);

function keyOf(p: Pick<Paper, 'doi' | 'arxivId' | 'pmid' | 'title'>): string {
  if (p.doi) return `doi:${p.doi}`;
  if (p.arxivId) return `arxiv:${p.arxivId}`;
  if (p.pmid) return `pmid:${p.pmid}`;
  return `t:${normTitle(p.title).slice(0, 120)}`;
}

/** Completa os campos derivados (chave, arXiv a partir do DOI 10.48550). */
export function finishPaper(p: Omit<Paper, 'key'> & { key?: string }): Paper {
  const doi = normDoi(p.doi);
  const fromDoi = doi && /^10\.48550\/arxiv\./.test(doi) ? arxivIdOf(doi.replace(/^10\.48550\/arxiv\./, '')) : undefined;
  const arxivId = p.arxivId ?? fromDoi;
  const out: Paper = { ...p, doi, arxivId, key: '' };
  out.key = keyOf(out);
  return out;
}

/* ---------- endereços das fontes ---------- */

const enc = encodeURIComponent;

/** Data AAAA-MM-DD a n dias de outra (aritmética em UTC, sem fuso). */
export function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map((x) => parseInt(x, 10));
  const t = Date.UTC(y || 1970, (m || 1) - 1, d || 1) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}
export const daysBetweenIso = (a: string, b: string) => {
  const t = (iso: string) => { const [y, m, d] = iso.split('-').map((x) => parseInt(x, 10)); return Date.UTC(y || 1970, (m || 1) - 1, d || 1); };
  return Math.round((t(b) - t(a)) / 86_400_000);
};

const OPENALEX_FIELDS = 'id,doi,title,display_name,publication_year,publication_date,authorships,primary_location,best_oa_location,open_access,cited_by_count,abstract_inverted_index,keywords,primary_topic';

/** Pesquisa no OpenAlex (sem chave, sem email: o pedido não leva dados da pessoa). */
export function openAlexUrl(q: string, o: { oa?: boolean; n?: number; sort?: SortMode; since?: string } = {}): string {
  const filters = [o.oa ? 'open_access.is_oa:true' : '', o.since ? `from_publication_date:${o.since}` : ''].filter(Boolean).join(',');
  const sort = o.sort === 'citados' ? 'cited_by_count:desc' : o.sort === 'recentes' ? 'publication_date:desc' : '';
  return `https://api.openalex.org/works?search=${enc(q.trim())}&per_page=${o.n ?? 20}${filters ? `&filter=${enc(filters)}` : ''}${sort ? `&sort=${enc(sort)}` : ''}&select=${OPENALEX_FIELDS}`;
}

/** Palavras da pesquisa para o arXiv (letras, números e hífen; no máximo 6). */
export function arxivTerms(q: string): string[] {
  return q.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).map((w) => w.replace(/^-+|-+$/g, '')).filter((w) => w.length >= 2).slice(0, 6);
}

/** Pesquisa no arXiv (API Atom). null se a pesquisa não tiver palavras válidas. */
export function arxivUrl(q: string, o: { n?: number; recent?: boolean } = {}): string | null {
  const t = arxivTerms(q);
  if (!t.length) return null;
  const query = t.map((w) => `all:${enc(w)}`).join('+AND+');
  return `https://export.arxiv.org/api/query?search_query=${query}&start=0&max_results=${o.n ?? 15}&sortBy=${o.recent ? 'submittedDate' : 'relevance'}&sortOrder=descending`;
}

/** Pesquisa na Europe PMC (biomedicina), com resumos (resultType=core). */
export function europePmcUrl(q: string, o: { oa?: boolean; n?: number; sort?: SortMode } = {}): string {
  const query = o.oa ? `(${q.trim()}) AND OPEN_ACCESS:y` : q.trim();
  const sort = o.sort === 'citados' ? 'CITED desc' : o.sort === 'recentes' ? 'P_PDATE_D desc' : '';
  return `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(query)}&format=json&resultType=core&pageSize=${o.n ?? 15}${sort ? `&sort=${enc(sort)}` : ''}`;
}

export const wikiSearchUrl = (q: string) => `https://pt.wikipedia.org/w/rest.php/v1/search/page?q=${enc(q.trim())}&limit=1`;
export const wikiSummaryUrl = (key: string) => `https://pt.wikipedia.org/api/rest_v1/page/summary/${enc(key.replace(/ /g, '_'))}`;

/* ---------- leitura das respostas ---------- */

/** Resposta do OpenAlex (/works) para artigos. */
export function parseOpenAlex(json: any): Paper[] {
  const list: any[] = Array.isArray(json?.results) ? json.results : [];
  const out: Paper[] = [];
  for (const w of list) {
    const title = cleanText(w?.title ?? w?.display_name);
    if (!title) continue;
    const loc = w?.primary_location ?? {};
    const best = w?.best_oa_location ?? {};
    const oa = !!w?.open_access?.is_oa;
    const authors = (Array.isArray(w?.authorships) ? w.authorships : [])
      .map((a: any) => cleanText(a?.author?.display_name ?? a?.raw_author_name)).filter(Boolean);
    const doi = normDoi(w?.doi);
    const keywords = [
      ...(Array.isArray(w?.keywords) ? w.keywords.map((k: any) => cleanText(k?.display_name)) : []),
      cleanText(w?.primary_topic?.display_name),
    ].filter(Boolean).slice(0, 6);
    const date = typeof w?.publication_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.publication_date) ? w.publication_date : undefined;
    out.push(finishPaper({
      title,
      authors,
      year: Number.isInteger(w?.publication_year) ? w.publication_year : date ? Number(date.slice(0, 4)) : undefined,
      date,
      venue: cleanText(loc?.source?.display_name) || undefined,
      doi,
      abstract: rebuildAbstract(w?.abstract_inverted_index) || undefined,
      oa,
      pdfUrl: oa ? httpUrl(best?.pdf_url) ?? httpUrl(loc?.pdf_url) : undefined,
      url: httpUrl(best?.landing_page_url) ?? httpUrl(loc?.landing_page_url) ?? (doi ? `https://doi.org/${doi}` : httpUrl(w?.open_access?.oa_url)),
      citations: Number.isFinite(w?.cited_by_count) ? Number(w.cited_by_count) : undefined,
      sources: ['openalex'],
      keywords,
    }));
  }
  return out;
}

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? m[1] : '';
};

/** Categorias do arXiv mais comuns, em português. */
export const ARXIV_CATEGORY: Record<string, string> = {
  'cs.AI': 'inteligência artificial', 'cs.LG': 'aprendizagem automática', 'cs.CL': 'linguagem natural', 'cs.CV': 'visão computacional',
  'cs.RO': 'robótica', 'cs.CR': 'segurança informática', 'cs.NE': 'redes neuronais', 'stat.ML': 'aprendizagem automática',
  'quant-ph': 'física quântica', 'gr-qc': 'relatividade geral', 'hep-th': 'física de partículas', 'hep-ph': 'física de partículas',
  'astro-ph': 'astrofísica', 'cond-mat': 'matéria condensada', 'math': 'matemática', 'q-bio': 'biologia quantitativa',
  'econ': 'economia', 'eess': 'engenharia electrotécnica', 'physics': 'física', 'stat': 'estatística', 'cs': 'informática', 'nlin': 'sistemas não lineares',
};
export function arxivCategoryLabel(code: string): string | undefined {
  if (ARXIV_CATEGORY[code]) return ARXIV_CATEGORY[code];
  const head = code.split(/[.]/)[0];
  return ARXIV_CATEGORY[head] ?? ARXIV_CATEGORY[head.split('-')[0]];
}

/** Resposta Atom da API do arXiv. Ignora as entradas de erro. */
export function parseArxiv(xml: string): Paper[] {
  if (typeof xml !== 'string') return [];
  const out: Paper[] = [];
  for (const m of xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)) {
    const e = m[1];
    const idRaw = cleanText(tag(e, 'id'));
    if (/arxiv\.org\/api\/errors/i.test(idRaw)) continue;
    const arxivId = arxivIdOf(idRaw);
    const title = cleanText(tag(e, 'title'));
    if (!arxivId || !title) continue;
    const authors = [...e.matchAll(/<author(?:\s[^>]*)?>\s*<name>([\s\S]*?)<\/name>/gi)].map((a) => cleanText(a[1])).filter(Boolean);
    const published = cleanText(tag(e, 'published'));
    const date = /^\d{4}-\d{2}-\d{2}/.test(published) ? published.slice(0, 10) : undefined;
    const cats = [...e.matchAll(/<category[^>]*\bterm="([^"]+)"/gi)].map((c) => c[1]);
    const keywords = [...new Set(cats.map(arxivCategoryLabel).filter((x): x is string => !!x))].slice(0, 4);
    const journal = cleanText(tag(e, 'arxiv:journal_ref'));
    out.push(finishPaper({
      title,
      authors,
      year: date ? Number(date.slice(0, 4)) : undefined,
      date,
      venue: journal || 'arXiv',
      doi: normDoi(cleanText(tag(e, 'arxiv:doi'))),
      arxivId,
      abstract: cleanAbstract(tag(e, 'summary')) || undefined,
      oa: true,
      pdfUrl: `https://arxiv.org/pdf/${arxivId}`,
      url: `https://arxiv.org/abs/${arxivId}`,
      sources: ['arxiv'],
      keywords,
    }));
  }
  return out;
}

/** Resposta JSON da Europe PMC (resultType=core). */
export function parseEuropePmc(json: any): Paper[] {
  const list: any[] = Array.isArray(json?.resultList?.result) ? json.resultList.result : [];
  const out: Paper[] = [];
  for (const r of list) {
    const title = cleanText(r?.title).replace(/\.$/, '');
    if (!title) continue;
    const urls: any[] = Array.isArray(r?.fullTextUrlList?.fullTextUrl) ? r.fullTextUrlList.fullTextUrl : [];
    const free = urls.filter((u) => /open access|free/i.test(String(u?.availability ?? '')));
    const pdf = free.find((u) => /pdf/i.test(String(u?.documentStyle ?? '')));
    const html = free.find((u) => /html/i.test(String(u?.documentStyle ?? '')));
    const pmcid = typeof r?.pmcid === 'string' && /^PMC\d+$/.test(r.pmcid) ? r.pmcid : undefined;
    const oa = r?.isOpenAccess === 'Y' || !!pmcid || free.length > 0;
    const authors = typeof r?.authorString === 'string'
      ? r.authorString.replace(/\.$/, '').split(/,\s*/).map((a: string) => cleanText(a)).filter(Boolean)
      : (Array.isArray(r?.authorList?.author) ? r.authorList.author.map((a: any) => cleanText(a?.fullName)).filter(Boolean) : []);
    const year = Number(r?.pubYear);
    const date = typeof r?.firstPublicationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.firstPublicationDate) ? r.firstPublicationDate : undefined;
    const pmid = typeof r?.pmid === 'string' && /^\d+$/.test(r.pmid) ? r.pmid : undefined;
    const kw = Array.isArray(r?.keywordList?.keyword) ? r.keywordList.keyword.map((k: any) => cleanText(String(k))) : [];
    const page = pmcid ? `https://europepmc.org/article/PMC/${pmcid}` : pmid ? `https://europepmc.org/article/MED/${pmid}` : undefined;
    out.push(finishPaper({
      title,
      authors,
      year: Number.isInteger(year) && year > 1500 ? year : undefined,
      date,
      venue: cleanText(r?.journalInfo?.journal?.title ?? r?.journalTitle ?? r?.bookOrReportDetails?.publisher) || undefined,
      doi: normDoi(r?.doi),
      pmid,
      abstract: cleanAbstract(r?.abstractText) || undefined,
      oa,
      pdfUrl: httpUrl(pdf?.url),
      url: httpUrl(html?.url) ?? page ?? (r?.doi ? `https://doi.org/${normDoi(r.doi)}` : undefined),
      citations: Number.isFinite(Number(r?.citedByCount)) ? Number(r.citedByCount) : undefined,
      sources: ['europepmc'],
      keywords: kw.filter(Boolean).slice(0, 6),
    }));
  }
  return out;
}

export type WikiSummary = { title: string; extract: string; url: string };
/** Primeira página da pesquisa da Wikipédia (rest.php/v1/search/page). */
export function parseWikiSearch(json: any): string | null {
  const p = Array.isArray(json?.pages) ? json.pages[0] : null;
  return p && typeof p.key === 'string' && p.key ? p.key : null;
}
/** Resumo de uma página da Wikipédia. null para páginas de desambiguação ou vazias. */
export function parseWikiSummary(json: any): WikiSummary | null {
  if (!json || json.type === 'disambiguation') return null;
  const extract = cleanText(json.extract);
  const title = cleanText(json.title);
  if (!extract || !title) return null;
  const url = httpUrl(json?.content_urls?.mobile?.page) ?? httpUrl(json?.content_urls?.desktop?.page) ?? `https://pt.wikipedia.org/wiki/${enc(title.replace(/ /g, '_'))}`;
  return { title, extract, url };
}

/* ---------- junção e ordenação ---------- */

function identities(p: Paper): string[] {
  const ids: string[] = [];
  if (p.doi) ids.push(`doi:${p.doi}`);
  if (p.arxivId) ids.push(`arxiv:${p.arxivId}`);
  if (p.pmid) ids.push(`pmid:${p.pmid}`);
  const t = normTitle(p.title);
  if (t.length >= 20) ids.push(`t:${t}`);
  return ids;
}

function mergeTwo(a: Paper, b: Paper): Paper {
  const longer = (x?: string, y?: string) => ((y?.length ?? 0) > (x?.length ?? 0) ? y : x);
  return finishPaper({
    ...a,
    title: a.title || b.title,
    authors: a.authors.length >= b.authors.length ? a.authors : b.authors,
    year: a.year ?? b.year,
    date: a.date ?? b.date,
    venue: a.venue && a.venue !== 'arXiv' ? a.venue : b.venue ?? a.venue,
    doi: a.doi ?? b.doi,
    arxivId: a.arxivId ?? b.arxivId,
    pmid: a.pmid ?? b.pmid,
    abstract: longer(a.abstract, b.abstract),
    oa: a.oa || b.oa,
    pdfUrl: a.pdfUrl ?? b.pdfUrl,
    url: a.url ?? b.url,
    citations: Math.max(a.citations ?? -1, b.citations ?? -1) >= 0 ? Math.max(a.citations ?? 0, b.citations ?? 0) : undefined,
    sources: [...new Set([...a.sources, ...b.sources])],
    keywords: [...new Set([...a.keywords, ...b.keywords])].slice(0, 8),
  });
}

/** Junta listas de várias fontes e remove duplicados (mesmo DOI, arXiv, PubMed ou título). Mantém a ordem da primeira ocorrência. */
export function mergePapers(lists: Paper[][]): Paper[] {
  const out: Paper[] = [];
  const index = new Map<string, number>();
  for (const list of lists) {
    for (const p of list) {
      const ids = identities(p);
      const at = ids.map((i) => index.get(i)).find((i) => i !== undefined);
      if (at === undefined) {
        out.push(p);
        for (const i of ids) index.set(i, out.length - 1);
      } else {
        out[at] = mergeTwo(out[at], p);
        for (const i of identities(out[at])) index.set(i, at);
      }
    }
  }
  return out;
}

/** Fracção das palavras da pesquisa presentes num texto (0 a 1). */
export function queryMatch(q: string, text: string): number {
  const qs = [...new Set(terms(q))];
  if (!qs.length) return 0;
  const ws = new Set(terms(text));
  return qs.filter((w) => ws.has(w) || [...ws].some((x) => x.length > 4 && (x.startsWith(w) || w.startsWith(x)))).length / qs.length;
}

/** Pontuação de um artigo: pesquisa, citações, actualidade, acesso aberto, resumo disponível e interesses aprendidos. */
export function scorePaper(p: Paper, q: string, interests: Record<string, number> = {}, nowYear = new Date().getFullYear()): number {
  const rel = q ? queryMatch(q, p.title) * 2 + queryMatch(q, `${p.abstract ?? ''} ${p.keywords.join(' ')}`) : 0;
  const cites = Math.log10((p.citations ?? 0) + 1) * 0.25;
  const age = p.year ? Math.max(0, nowYear - p.year) : 10;
  const fresh = age <= 1 ? 0.4 : age <= 3 ? 0.25 : age <= 8 ? 0.1 : 0;
  const learned = interestScore(`${p.title} ${p.keywords.join(' ')}`, interests) * 0.8;
  return rel + cites + fresh + (p.oa ? 0.15 : 0) + (p.abstract ? 0.2 : 0) + learned;
}

const dateOf = (p: Paper) => p.date ?? (p.year ? `${p.year}-01-01` : '0000');

/** Ordena os resultados pelo modo escolhido. */
export function rankPapers(list: Paper[], q: string, mode: SortMode = 'relevancia', interests: Record<string, number> = {}, nowYear?: number): Paper[] {
  const arr = [...list];
  if (mode === 'recentes') return arr.sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || (b.citations ?? 0) - (a.citations ?? 0));
  if (mode === 'citados') return arr.sort((a, b) => (b.citations ?? -1) - (a.citations ?? -1) || dateOf(b).localeCompare(dateOf(a)));
  const s = new Map(arr.map((p) => [p.key, scorePaper(p, q, interests, nowYear)]));
  return arr.sort((a, b) => (s.get(b.key) ?? 0) - (s.get(a.key) ?? 0));
}

/** "Para si": artigos novos dos temas, ordenados pelos interesses aprendidos e pela actualidade; sem os já guardados. */
export function rankForYou(list: Paper[], interests: Record<string, number>, saved: Set<string> = new Set(), nowYear?: number): Paper[] {
  return rankPapers(list.filter((p) => !saved.has(p.key) && !!p.abstract), '', 'relevancia', interests, nowYear);
}

/* ---------- temas ---------- */

export const MAX_TOPICS = 20;
export const normTopic = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, 60);

/** Acrescenta um tema (sem duplicados, ignorando acentos e maiúsculas). */
export function addTopic(list: string[], t: string): string[] {
  const v = normTopic(t);
  if (v.length < 2 || list.some((x) => fold(x) === fold(v))) return list;
  return [...list, v].slice(-MAX_TOPICS);
}

/** Pesquisas sugeridas: os temas da pessoa primeiro, depois os interesses aprendidos que ainda não estão lá. */
export function suggestSearches(topics: string[], learned: string[], n = 6): string[] {
  const out: string[] = [];
  for (const t of [...topics, ...learned]) {
    const v = normTopic(t);
    if (v.length >= 2 && !out.some((x) => fold(x) === fold(v))) out.push(v);
    if (out.length >= n) break;
  }
  return out;
}

/* ---------- apresentação ---------- */

/** "Ana Silva, Rui Costa e outros". */
export function formatAuthors(a: string[], max = 3): string {
  const list = a.filter(Boolean);
  if (!list.length) return 'Autores não indicados';
  if (list.length <= max) return list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
  return `${list.slice(0, max).join(', ')} e outros`;
}

/** Número com espaço nos milhares (1 234 567). */
export const fmtCount = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export const citationsLabel = (n?: number) => (n === undefined ? '' : n === 1 ? '1 citação' : `${fmtCount(n)} citações`);

/** Linha de detalhes: ano, revista e citações. */
export function paperMeta(p: Paper): string {
  return [p.year ? String(p.year) : '', p.venue ?? '', citationsLabel(p.citations)].filter(Boolean).join(', ');
}

/* ---------- repetição espaçada (SM-2) ---------- */

export type Card = {
  id: string;
  front: string;
  back: string;
  paperKey?: string;
  /** Factor de facilidade (mínimo 1,3). */
  ef: number;
  /** Intervalo actual em dias. */
  interval: number;
  /** Respostas certas seguidas. */
  reps: number;
  lapses: number;
  /** Data da próxima revisão (AAAA-MM-DD). */
  due: string;
  createdAt: number;
};

/** Nota da resposta: 1 não sabia, 3 difícil, 4 bem, 5 fácil (escala 0 a 5 do SM-2). */
export type Grade = 0 | 1 | 2 | 3 | 4 | 5;
export const GRADES: { grade: Grade; label: string }[] = [
  { grade: 1, label: 'Não sabia' },
  { grade: 3, label: 'Difícil' },
  { grade: 4, label: 'Bem' },
  { grade: 5, label: 'Fácil' },
];

export function newCard(id: string, front: string, back: string, today: string, paperKey?: string, now = Date.now()): Card {
  return { id, front: front.trim(), back: back.trim(), paperKey, ef: 2.5, interval: 0, reps: 0, lapses: 0, due: today, createdAt: now };
}

/**
 * SM-2 (Wozniak, 1987). Resposta abaixo de 3: recomeça e volta a aparecer hoje; certa: 1 dia, 6 dias,
 * depois o intervalo anterior vezes o factor de facilidade. O factor ajusta-se em cada resposta.
 */
export function schedule(card: Card, grade: Grade, today: string): Card {
  const q = Math.max(0, Math.min(5, grade));
  const ef = Math.max(1.3, Math.round((card.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))) * 1000) / 1000);
  if (q < 3) return { ...card, ef, reps: 0, interval: 1, lapses: card.lapses + 1, due: today };
  const reps = card.reps + 1;
  const interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.max(card.interval + 1, Math.round(card.interval * ef));
  return { ...card, ef, reps, interval, due: addDaysIso(today, interval) };
}

/** Intervalo que cada resposta daria (para mostrar nos botões). */
export const previewInterval = (card: Card, grade: Grade, today: string) => daysBetweenIso(today, schedule(card, grade, today).due);

/** Cartões para rever hoje (atrasados primeiro, depois novos). */
export function dueCards(cards: Card[], today: string): Card[] {
  return cards.filter((c) => c.due <= today).sort((a, b) => a.due.localeCompare(b.due) || a.reps - b.reps || a.createdAt - b.createdAt);
}

/** "hoje", "amanhã", "3 dias", "2 semanas", "1 mês". */
export function intervalLabel(days: number): string {
  if (days <= 0) return 'hoje';
  if (days === 1) return 'amanhã';
  if (days < 14) return `${days} dias`;
  if (days < 60) { const w = Math.round(days / 7); return `${w} semanas`; }
  if (days < 365) { const m = Math.round(days / 30); return m === 1 ? '1 mês' : `${m} meses`; }
  const y = Math.round(days / 365);
  return y === 1 ? '1 ano' : `${y} anos`;
}

/** Dia local AAAA-MM-DD de um instante. */
export function localDayIso(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Dias seguidos com pelo menos uma revisão, até hoje. Hoje ainda sem revisões não quebra a série
 * (conta a partir de ontem), para a pessoa ver o que perde se não rever.
 */
export function reviewStreak(times: number[], now = Date.now()): number {
  const days = new Set(times.filter((t) => Number.isFinite(t)).map(localDayIso));
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  if (!days.has(localDayIso(d.getTime()))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(localDayIso(d.getTime()))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const streakLabel = (n: number) => (n >= 2 ? `${n} dias seguidos a rever` : '');

export const dueCountLabel = (n: number) => (n === 0 ? 'Nada para rever hoje' : n === 1 ? '1 cartão para rever hoje' : `${n} cartões para rever hoje`);

/* ---------- cartões a partir de textos ---------- */

export type QuizLike = { pergunta: string; opcoes: string[]; certa: number; porque: string };

/** Cartões a partir das perguntas do teste: frente com a pergunta, verso com a resposta certa e o porquê. */
export function quizToCards(items: QuizLike[]): { front: string; back: string }[] {
  return items
    .filter((q) => q && typeof q.pergunta === 'string' && Array.isArray(q.opcoes) && q.certa >= 0 && q.certa < q.opcoes.length)
    .map((q) => ({ front: q.pergunta.trim(), back: [q.opcoes[q.certa].trim(), q.porque?.trim()].filter(Boolean).join('. ').replace(/\.\./g, '.') }));
}

/**
 * Cartões de lacuna a partir de um texto (explicação, resumo ou resumo do artigo), sem modelo:
 * nas frases mais importantes, esconde a palavra mais longa e significativa.
 */
export function clozeCards(text: string, n = 4, title = ''): { front: string; back: string }[] {
  const out: { front: string; back: string }[] = [];
  const used = new Set<string>();
  for (const s of extractiveSummary(text, n + 2, title)) {
    const words = s.match(/[\p{L}][\p{L}\p{N}-]{5,}/gu) ?? [];
    const pick = words
      .filter((w) => terms(w).length === 1 && !used.has(fold(w)))
      .sort((a, b) => b.length - a.length)[0];
    if (!pick) continue;
    used.add(fold(pick));
    const front = s.replace(new RegExp(`(^|[^\\p{L}])${pick.replace(/[-]/g, '\\-')}(?=[^\\p{L}]|$)`, 'u'), '$1_____');
    if (front === s) continue;
    out.push({ front: `Complete: ${front}`, back: pick });
    if (out.length >= n) break;
  }
  return out;
}

/** O texto que se estuda num artigo: título, palavras-chave e resumo. */
export const studyText = (p: Paper, abstract = p.abstract ?? '') => [p.title, p.keywords.length ? `Palavras-chave: ${p.keywords.join(', ')}.` : '', abstract].filter(Boolean).join('\n\n');

/** Temas a aprender de um artigo (palavras-chave da fonte; até 4). */
export const paperTopics = (p: Paper) => p.keywords.map((k) => k.toLowerCase()).filter((k) => k.length >= 3).slice(0, 4);

/** Valida um artigo lido da base ou dos parâmetros da navegação. */
export function asPaper(x: any): Paper | null {
  if (!x || typeof x !== 'object' || typeof x.title !== 'string' || !x.title.trim()) return null;
  return finishPaper({
    title: x.title,
    authors: Array.isArray(x.authors) ? x.authors.filter((a: unknown) => typeof a === 'string') : [],
    year: Number.isInteger(x.year) ? x.year : undefined,
    date: typeof x.date === 'string' ? x.date : undefined,
    venue: typeof x.venue === 'string' ? x.venue : undefined,
    doi: typeof x.doi === 'string' ? x.doi : undefined,
    arxivId: typeof x.arxivId === 'string' ? x.arxivId : undefined,
    pmid: typeof x.pmid === 'string' ? x.pmid : undefined,
    abstract: typeof x.abstract === 'string' ? x.abstract : undefined,
    oa: !!x.oa,
    pdfUrl: httpUrl(x.pdfUrl),
    url: httpUrl(x.url),
    citations: Number.isFinite(x.citations) ? x.citations : undefined,
    sources: Array.isArray(x.sources) ? x.sources.filter((s: unknown): s is SourceId => s === 'openalex' || s === 'arxiv' || s === 'europepmc') : [],
    keywords: Array.isArray(x.keywords) ? x.keywords.filter((k: unknown) => typeof k === 'string') : [],
  });
}

/** Procura na biblioteca (título, autores, revista, notas). */
export function matchesLibrary(p: Paper, note: string, q: string): boolean {
  const qs = terms(q);
  if (!qs.length) return true;
  const hay = new Set(terms(`${p.title} ${p.authors.join(' ')} ${p.venue ?? ''} ${p.keywords.join(' ')} ${note}`));
  return qs.every((w) => hay.has(w) || [...hay].some((h) => h.startsWith(w)));
}
