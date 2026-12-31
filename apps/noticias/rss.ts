/*
 * Notícias: funções puras (sem React Native), testadas em __tests__/noticias.test.ts.
 * Leitura de RSS e Atom, descodificação de texto, classificação por secções,
 * agrupamento da mesma notícia em várias fontes, ordenação "Para si" e modo de leitura.
 */
import { interestScore } from '@nothing/services/aiText';
import { fold } from '@nothing/core/texto';

export type SectionId = 'para-si' | 'angola' | 'portugal' | 'lusofonia' | 'mundo' | 'desporto' | 'economia' | 'tecnologia' | 'ia' | 'cultura';
export type Topic = Exclude<SectionId, 'para-si'>;

export type Item = {
  id: string;
  title: string;
  source: string;
  sourceId: string;
  url: string;
  at?: string;
  image?: string;
  summary?: string;
  sections: Topic[];
  /** Língua da fonte; as fontes de IA em inglês são traduzidas no telefone. */
  lang?: 'pt' | 'en';
};

export type Cluster = { id: string; lead: Item; others: Item[]; sections: Topic[]; at?: string };

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'para-si', label: 'Para si' },
  { id: 'angola', label: 'Angola' },
  { id: 'portugal', label: 'Portugal' },
  { id: 'lusofonia', label: 'Lusofonia' },
  { id: 'mundo', label: 'Mundo' },
  { id: 'desporto', label: 'Desporto' },
  { id: 'economia', label: 'Economia' },
  { id: 'tecnologia', label: 'Tecnologia' },
  { id: 'ia', label: 'IA' },
  { id: 'cultura', label: 'Cultura' },
];
export const TOPICS = SECTIONS.filter((s) => s.id !== 'para-si').map((s) => s.id as Topic);
export const sectionLabel = (id: string) => SECTIONS.find((s) => s.id === id)?.label ?? id;

/* ---------- texto ---------- */

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', ndash: '-', mdash: '-', laquo: '"', raquo: '"',
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', sbquo: "'", bdquo: '"', ordm: 'º', ordf: 'ª', euro: '€', middot: ',', bull: ',', deg: 'º',
  aacute: 'á', agrave: 'à', acirc: 'â', atilde: 'ã', auml: 'ä', eacute: 'é', egrave: 'è', ecirc: 'ê', iacute: 'í', igrave: 'ì', oacute: 'ó', ograve: 'ò', ocirc: 'ô', otilde: 'õ', ouml: 'ö', uacute: 'ú', ugrave: 'ù', uuml: 'ü', ccedil: 'ç', ntilde: 'ñ',
  Aacute: 'Á', Agrave: 'À', Acirc: 'Â', Atilde: 'Ã', Eacute: 'É', Ecirc: 'Ê', Iacute: 'Í', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Uacute: 'Ú', Ccedil: 'Ç', Ntilde: 'Ñ',
  copy: '©', reg: '®', trade: '™', shy: '', zwj: '', zwnj: '', thinsp: ' ', ensp: ' ', emsp: ' ',
};

const safeCode = (n: number) => (Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');

/** Descodifica entidades HTML (também duplas, como &amp;amp;) e troca travessões, aspas angulares e ponto médio por sinais simples. */
export function decode(s: string): string {
  let out = s;
  for (let i = 0; i < 2 && /&(#x?[0-9a-f]+|[a-z]+);/i.test(out); i++) {
    out = out
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCode(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => safeCode(Number(d)))
      .replace(/&([a-z]+);/gi, (m, n) => (n in NAMED ? NAMED[n] : m));
  }
  return out
    .replace(/[\u2014\u2013\u2012\u2015]/g, '-')
    .replace(/[\u00AB\u00BB\u2039\u203A]/g, '"')
    .replace(/[\u00B7\u2022]/g, ',')
    .replace(/[\u200B\uFEFF]/g, '');
}

export const unCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

/** Texto simples a partir de HTML (ou de CDATA escapado, como no Record). */
export function textOf(html: string): string {
  let s = unCdata(html);
  // CDATA ou HTML escapados dentro do XML: descodifica primeiro e volta a limpar.
  if (/&lt;(!\[CDATA\[|\/?[a-z])/i.test(s)) s = unCdata(decode(s));
  s = s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return decode(s).replace(/\s+/g, ' ').trim();
}

function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? unCdata(m[1]).trim() : '';
}
function tags(block: string, name: string): string[] {
  const out: string[] = [];
  for (const m of block.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi'))) out.push(unCdata(m[1]).trim());
  return out;
}
const attr = (re: RegExp, s: string) => { const m = s.match(re); return m ? decode(m[1]).trim() : undefined; };

/** Endereço de imagem utilizável: absoluto, em https, sem espaços. */
export function cleanImage(u: string | undefined, base?: string): string | undefined {
  if (!u) return undefined;
  let s = decode(u).trim().replace(/\s+/g, '');
  if (s.startsWith('//')) s = `https:${s}`;
  else if (s.startsWith('/') && base) { const o = originOf(base); if (o) s = o + s; }
  if (!/^https?:\/\//i.test(s)) return undefined;
  if (/\.(svg|gif)(\?|$)/i.test(s) || /favicon|logo|placeholder|default\.png|pixel|spacer|1x1/i.test(s)) return undefined;
  return s.replace(/^http:\/\//i, 'https://');
}

const originOf = (u: string) => { const m = u.match(/^(https?:\/\/[^/?#]+)/i); return m ? m[1] : null; };

function imageOf(block: string, link: string): string | undefined {
  const cands = [
    attr(/<media:content[^>]*?url="([^"]+)"[^>]*?(?:medium="image"|type="image)/i, block),
    attr(/<media:content[^>]*?(?:medium="image"|type="image[^"]*")[^>]*?url="([^"]+)"/i, block),
    attr(/<media:content[^>]*?url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i, block),
    attr(/<media:thumbnail[^>]*?url="([^"]+)"/i, block),
    attr(/<enclosure[^>]*?url="([^"]+)"[^>]*?type="image/i, block),
    attr(/<enclosure[^>]*?type="image[^"]*"[^>]*?url="([^"]+)"/i, block),
    attr(/<enclosure[^>]*?url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i, block),
  ];
  for (const c of cands) { const v = cleanImage(c, link); if (v) return v; }
  const html = decode(unCdata(tag(block, 'content:encoded') || tag(block, 'description') || tag(block, 'content') || tag(block, 'summary')));
  for (const m of html.matchAll(/<img[^>]*?\s(?:data-src|src)\s*=\s*["']([^"']+)["']/gi)) { const v = cleanImage(m[1], link); if (v) return v; }
  return undefined;
}

export function toIso(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = new Date(s.trim().replace(/\s+Z$/, ' GMT')).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

/** Endereço normalizado para comparar duplicados (sem parâmetros de campanha, sem barra final, sem www). */
export function normalizeUrl(u: string): string {
  return u.trim().replace(/^http:\/\//i, 'https://').replace(/#.*$/, '')
    .replace(/[?&](utm_[a-z]+|fbclid|gclid|ref|xtor)=[^&]*/gi, '').replace(/\?$/, '')
    .replace(/^https:\/\/www\./i, 'https://').replace(/\/+$/, '').toLowerCase();
}

/* ---------- fontes e secções ---------- */

export type Source = {
  id: string;
  name: string;
  url: string;
  /** Secção de origem: onde as notícias desta fonte entram sempre (salvo indicação de Mundo ou Lusofonia). */
  home: Topic;
  site: string;
  /** Língua do feed (por omissão, português). */
  lang?: 'pt' | 'en';
  /** Peso da fonte na relevância da secção IA (fontes primárias dos laboratórios pesam mais). */
  weight?: number;
};

/** Normaliza para comparar palavras: minúsculas, sem acentos. */
export { fold };

const TOPIC_WORDS: Record<'desporto' | 'economia' | 'tecnologia' | 'cultura' | 'mundo', string[]> = {
  desporto: ['desporto', 'desportos', 'futebol', 'modalidades', 'basquetebol', 'andebol', 'hoquei', 'atletismo', 'tenis', 'ciclismo', 'formula 1', 'girabola', 'liga dos campeoes', 'i liga', 'mundial', 'can', 'benfica', 'sporting', 'fc porto', 'petro de luanda', '1o de agosto', 'selecao nacional', 'palancas negras', 'jogos olimpicos', 'judo', 'motores'],
  economia: ['economia', 'empresas', 'mercados', 'financas', 'negocios', 'bolsa', 'banca', 'bancos', 'petroleo', 'energia', 'emprego', 'impostos', 'orcamento', 'inflacao', 'kwanza', 'investimento', 'imobiliario', 'sapo economia', 'dinheiro', 'agricultura', 'comercio'],
  tecnologia: ['tecnologia', 'tecnologias', 'tek', 'ciencia', 'inteligencia artificial', 'ia', 'internet', 'digital', 'telecomunicacoes', 'smartphones', 'smartphone', 'apps', 'aplicacoes', 'software', 'informatica', 'startups', 'startup', 'ciberseguranca', 'espaco', 'videojogos', 'android', 'apple', 'google', 'microsoft'],
  cultura: ['cultura', 'musica', 'cinema', 'livros', 'literatura', 'artes', 'arte', 'teatro', 'exposicoes', 'exposicao', 'concertos', 'concerto', 'discos', 'festival', 'festivais', 'televisao', 'series', 'danca', 'patrimonio', 'ipsilon', 'semba', 'kizomba', 'carnaval', 'museu'],
  mundo: ['mundo', 'internacional', 'guerra da ucrania', 'ucrania', 'russia', 'medio oriente', 'israel', 'gaza', 'irao', 'estados unidos', 'eua', 'europa', 'uniao europeia', 'china', 'africa', 'franca', 'alemanha', 'reino unido', 'espanha', 'onu', 'nato', 'trump', 'america latina'],
};
// Inteligência artificial: palavras em minúsculas sem acentos (títulos, categorias e caminho do endereço).
const AI_WORDS = ['inteligencia artificial', 'ia generativa', 'agentes de ia', 'chatgpt', 'openai', 'anthropic', 'claude', 'gemini', 'deepmind',
  'copilot', 'llm', 'llms', 'modelo de linguagem', 'modelos de linguagem', 'machine learning', 'aprendizagem automatica', 'aprendizado de maquina',
  'redes neuronais', 'redes neurais', 'artificial intelligence', 'generative ai', 'large language model', 'hugging face', 'mistral ai', 'deepseek',
  'llama', 'qwen', 'grok', 'xai', 'midjourney', 'stable diffusion', 'sora', 'nvidia blackwell', 'ai act'];
// "IA" e "AI" só em maiúsculas: em português "ia" também é o verbo ir ("ele ia").
const AI_CAPS = /(^|[^A-Za-z0-9])(IA|AI)(?=$|[^A-Za-z0-9])/;
const LUSO_WORDS = ['mocambique', 'cabo verde', 'cabo-verde', 'guine-bissau', 'guine bissau', 'sao tome', 'timor', 'brasil', 'brasileiro', 'brasileira', 'cplp', 'lusofon', 'lusofona', 'lusofono', 'macau'];
const ANGOLA_WORDS = ['angola', 'angolano', 'angolana', 'angolanos', 'luanda', 'benguela', 'huambo', 'huila', 'cabinda', 'lubango', 'malanje', 'uige', 'cunene', 'kwanza'];

/** Expressão de palavra inteira: "ia" não apanha "dia", "can" não apanha "cancro". */
const wordRe = (words: string[]) => new RegExp(`(^|[^a-z0-9])(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^a-z0-9])`);
const RE = {
  desporto: wordRe(TOPIC_WORDS.desporto),
  economia: wordRe(TOPIC_WORDS.economia),
  tecnologia: wordRe(TOPIC_WORDS.tecnologia),
  cultura: wordRe(TOPIC_WORDS.cultura),
  mundo: wordRe(TOPIC_WORDS.mundo),
  luso: wordRe(LUSO_WORDS),
  angola: wordRe(ANGOLA_WORDS),
  ia: wordRe(AI_WORDS),
};

/** A notícia é sobre inteligência artificial? */
export function isAi(title: string, url = '', categories: string[] = []): boolean {
  return AI_CAPS.test(title) || RE.ia.test(fold(`${title} | ${categories.join(' | ')} | ${pathWords(url)}`));
}

/** Partes do caminho do endereço, como palavras (por exemplo /noticias/desporto/ dá "noticias desporto"). */
const pathWords = (url: string) => fold(url.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '').split('/').slice(0, 4).join(' ').replace(/[-_]/g, ' '));

/**
 * Secções de uma notícia: a secção de origem da fonte, mais as que as categorias do RSS
 * e o caminho do endereço indicam. Angola e Lusofonia também se detectam no título.
 */
export function classify(src: Pick<Source, 'home'>, title: string, url: string, categories: string[] = []): Topic[] {
  const cats = fold(categories.join(' | '));
  const path = pathWords(url);
  const head = fold(title);
  const topical = `${cats} | ${path}`;
  const out = new Set<Topic>();
  for (const t of ['desporto', 'economia', 'tecnologia', 'cultura'] as const) if (RE[t].test(topical)) out.add(t);
  const angolaSignal = RE.angola.test(cats) || RE.angola.test(head);
  const lusoSignal = RE.luso.test(cats) || RE.luso.test(head);
  // Nas fontes de um só país, o título também conta para perceber que a notícia é de fora.
  const worldSignal = RE.mundo.test(topical) || (src.home !== 'portugal' && RE.mundo.test(head));
  let region: Topic | null = null;
  if (angolaSignal) region = 'angola';
  else if (lusoSignal) region = 'lusofonia';
  else if (worldSignal) region = 'mundo';
  else if (src.home === 'angola' || src.home === 'portugal' || src.home === 'lusofonia' || src.home === 'mundo') region = src.home;
  if (region) out.add(region);
  if (src.home === 'desporto' || src.home === 'economia' || src.home === 'tecnologia' || src.home === 'cultura' || src.home === 'ia') out.add(src.home);
  if (isAi(title, url, categories)) { out.add('ia'); out.add('tecnologia'); }
  if (!out.size) out.add(src.home);
  return TOPICS.filter((t) => out.has(t));
}

/* ---------- RSS e Atom ---------- */

/** Leitura de RSS 2.0, RSS 1.0 (RDF) e Atom com expressões regulares, tolerante a XML imperfeito. */
export function parseFeed(xml: string, src: Source): Item[] {
  if (typeof xml !== 'string' || !xml) return [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const out: Item[] = [];
  for (const b of blocks) {
    try {
      let title = textOf(tag(b, 'title'));
      // A RTP põe a hora antes do título ("07h Urgências...").
      title = title.replace(/^\d{1,2}h(\d{2})?\s+(?=\S)/, '');
      const link = (textOf(tag(b, 'link')) || attr(/<link[^>]*?rel="alternate"[^>]*?href="([^"]+)"/i, b) || attr(/<link[^>]*?href="([^"]+)"/i, b) || textOf(tag(b, 'guid'))).replace(/\s+-?$/, '').trim();
      if (!title || !/^https?:\/\//i.test(link)) continue;
      const url = link.replace(/^http:\/\//i, 'https://');
      let summary = textOf(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content'));
      if (summary.length > 280) summary = `${summary.slice(0, 277).replace(/\s+\S*$/, '')}...`;
      if (fold(summary).startsWith(fold(title).slice(0, 40)) && summary.length < title.length + 20) summary = '';
      const at = toIso(tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'published') || tag(b, 'updated'));
      const cats = tags(b, 'category').map(textOf).concat([...b.matchAll(/<category[^>]*?term="([^"]+)"/gi)].map((m) => decode(m[1])));
      out.push({
        id: `${src.id}|${normalizeUrl(url)}`,
        title,
        source: src.name,
        sourceId: src.id,
        url,
        at,
        image: imageOf(b, url),
        summary: summary || undefined,
        sections: classify(src, title, url, cats),
        ...(src.lang === 'en' ? { lang: 'en' as const } : {}),
      });
    } catch {
      // Um item estragado não deita fora o resto do feed.
    }
  }
  return out;
}

/** Junta listas de várias fontes: sem duplicados (mesmo endereço ou mesmo título na mesma fonte), mais recentes primeiro. */
export function mergeItems(lists: Item[][], opts: { maxAgeDays?: number; now?: number; max?: number } = {}): Item[] {
  const now = opts.now ?? Date.now();
  const maxAge = (opts.maxAgeDays ?? 7) * 864e5;
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const it of lists.flat()) {
    if (!it || typeof it.title !== 'string' || typeof it.url !== 'string') continue;
    const k1 = normalizeUrl(it.url);
    const k2 = `${it.sourceId}|${fold(it.title)}`;
    if (seen.has(k1) || seen.has(k2)) continue;
    const t = it.at ? Date.parse(it.at) : NaN;
    if (Number.isFinite(t) && now - t > maxAge) continue;
    // Datas no futuro (fuso errado na fonte) contam como agora.
    const fixed = Number.isFinite(t) && t > now + 36e5 ? { ...it, at: new Date(now).toISOString() } : it;
    seen.add(k1); seen.add(k2);
    out.push(fixed);
  }
  out.sort((a, b) => (b.at ? Date.parse(b.at) : 0) - (a.at ? Date.parse(a.at) : 0));
  return out.slice(0, opts.max ?? 500);
}

/* ---------- agrupamento da mesma notícia ---------- */

const STOP = new Set(('a o as os um uma uns umas de da do das dos em no na nos nas por para pelo pela pelos pelas com sem sob sobre e ou que se ao aos à às '
  + 'é foi são ser está estão há mais menos muito já não sim seu sua seus suas este esta isto esse essa isso diz dizem após até entre como quando onde contra '
  + 'ano anos dia dias hoje ontem amanhã novo nova vai vão pode podem tem têm').split(' ').map(fold));

/** Palavras significativas de um título (sem acentos, sem palavras vazias, raízes curtas). */
const tokenMemo = new Map<string, string[]>();
export function titleTokens(title: string): string[] {
  const hit = tokenMemo.get(title);
  if (hit) return hit;
  const out = computeTokens(title);
  if (tokenMemo.size > 3000) tokenMemo.clear();
  tokenMemo.set(title, out);
  return out;
}
function computeTokens(title: string): string[] {
  return [...new Set(fold(title).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => (w.length > 5 ? w.slice(0, 6) : w)))];
}

/** Semelhança entre dois títulos (0 a 1): sobreposição de palavras significativas sobre o título mais curto, temperada pelo Jaccard. */
export function similarity(a: string, b: string): number {
  const A = titleTokens(a), B = titleTokens(b);
  if (!A.length || !B.length) return 0;
  const setB = new Set(B);
  const common = A.filter((w) => setB.has(w)).length;
  const overlap = common / Math.min(A.length, B.length);
  const jac = common / (A.length + B.length - common);
  return common < 2 ? 0 : overlap * 0.6 + jac * 0.4;
}

export const SAME_STORY = 0.5;

/** Agrupa a mesma notícia em fontes diferentes. A notícia principal é a mais recente com imagem, se houver. */
export function clusterItems(items: Item[], threshold = SAME_STORY, windowHours = 48): Cluster[] {
  const groups: Item[][] = [];
  // Índice de palavras: só se comparam grupos que partilham pelo menos uma palavra significativa.
  const index = new Map<string, number[]>();
  for (const it of items) {
    const t = it.at ? Date.parse(it.at) : NaN;
    const toks = titleTokens(it.title);
    const cands = new Set<number>();
    for (const w of toks) for (const gi of index.get(w) ?? []) cands.add(gi);
    let best = -1, bestScore = 0;
    for (const gi of cands) {
      const g = groups[gi];
      if (g.some((x) => x.sourceId === it.sourceId)) continue;
      const t0 = g[0].at ? Date.parse(g[0].at) : NaN;
      if (Number.isFinite(t) && Number.isFinite(t0) && Math.abs(t - t0) > windowHours * 36e5) continue;
      const sc = similarity(g[0].title, it.title);
      if (sc >= threshold && sc > bestScore) { best = gi; bestScore = sc; }
    }
    if (best >= 0) groups[best].push(it);
    else {
      groups.push([it]);
      const gi = groups.length - 1;
      for (const w of toks) { const l = index.get(w); if (l) l.push(gi); else index.set(w, [gi]); }
    }
  }
  return groups.map((g) => {
    const lead = g.find((x) => x.image) ?? g[0];
    const sections = TOPICS.filter((t) => g.some((x) => x.sections.includes(t)));
    return { id: lead.id, lead, others: g.filter((x) => x !== lead), sections, at: g[0].at };
  });
}

/* ---------- Para si ---------- */

export type Affinity = Partial<Record<Topic, number>>;

/** Junta uma leitura às afinidades, com esquecimento lento (as leituras antigas pesam menos). */
export function bumpAffinity(a: Affinity, sections: Topic[], decay = 0.97): Affinity {
  const out: Affinity = {};
  for (const t of TOPICS) { const v = (a[t] ?? 0) * decay; if (v > 0.01) out[t] = Math.round(v * 1000) / 1000; }
  const share = sections.length ? 1 / sections.length : 0;
  for (const s of sections) out[s] = Math.round(((out[s] ?? 0) + share) * 1000) / 1000;
  return out;
}

/** Peso de 0 a 1 de cada secção, a partir das leituras. Sem histórico, Angola vem primeiro. */
export function affinityShares(a: Affinity): Record<Topic, number> {
  const total = TOPICS.reduce((n, t) => n + (a[t] ?? 0), 0);
  const out = {} as Record<Topic, number>;
  for (const t of TOPICS) out[t] = total > 0 ? (a[t] ?? 0) / total : t === 'angola' ? 0.3 : t === 'mundo' || t === 'portugal' ? 0.15 : 0.08;
  return out;
}

/** Secções mais lidas, por ordem. */
export function topSections(a: Affinity, n = 3): Topic[] {
  const s = affinityShares(a);
  return [...TOPICS].sort((x, y) => s[y] - s[x]).slice(0, n);
}

/**
 * Ordem "Para si": recência (meia-vida de 8 horas), multiplicada pelo interesse nas secções
 * da notícia, com bónus quando várias fontes a dão. Notícias já lidas descem.
 */
export function rankForYou(clusters: Cluster[], a: Affinity, read: Set<string> = new Set(), now = Date.now(), interests: Record<string, number> = {}): Cluster[] {
  const shares = affinityShares(a);
  const score = (c: Cluster) => {
    const t = c.at ? Date.parse(c.at) : NaN;
    const hours = Number.isFinite(t) ? Math.max(0, (now - t) / 36e5) : 24;
    const recency = Math.pow(0.5, hours / 8);
    const interest = c.sections.reduce((m, s) => Math.max(m, shares[s] ?? 0), 0);
    const coverage = Math.min(3, c.others.length) * 0.12;
    const seen = [c.lead, ...c.others].some((x) => read.has(normalizeUrl(x.url))) ? 0.2 : 1;
    // Aprendizagem contínua: temas dos títulos que a pessoa costuma abrir (com esquecimento).
    const learned = interestScore(c.lead.title, interests);
    return (recency * (1 + 2.5 * interest + 1.5 * learned) + coverage + (c.lead.image ? 0.05 : 0)) * seen;
  };
  return clusters.map((c) => [c, score(c)] as const).sort((x, y) => y[1] - x[1]).map(([c]) => c);
}

/* ---------- relevância na secção IA ---------- */

// Acontecimentos que mais pesam: modelos novos, lançamentos, regulação, segurança, investimento e investigação.
const AI_IMPORTANT = ['lanca', 'lancou', 'lancamento', 'apresenta', 'novo modelo', 'novos modelos', 'launch', 'launches', 'releases', 'release',
  'introducing', 'announces', 'unveils', 'new model', 'open source', 'codigo aberto', 'open weights', 'gpt', 'claude', 'gemini', 'llama', 'qwen',
  'deepseek', 'mistral', 'grok', 'regulacao', 'regulamento', 'ai act', 'lei', 'regulation', 'safety', 'seguranca', 'investimento', 'investment',
  'funding', 'aquisicao', 'acquisition', 'benchmark', 'research', 'investigacao', 'paper', 'agentes', 'agents', 'reasoning', 'raciocinio'];

/**
 * Pontuação das notícias de IA: peso da fonte (laboratórios e revistas de referência), importância do assunto,
 * quantas fontes dão a mesma notícia, actualidade (metade a cada 36 horas) e os interesses aprendidos.
 */
export function aiRelevance(c: Cluster, weights: Record<string, number>, now = Date.now(), interests: Record<string, number> = {}, read: Set<string> = new Set()): number {
  const all = [c.lead, ...c.others];
  const source = Math.max(...all.map((x) => weights[x.sourceId] ?? 0.5));
  const words = fold(all.map((x) => x.title).join(' | '));
  let important = 0;
  for (const w of AI_IMPORTANT) if (wordRe([w]).test(words)) important += 0.15;
  important = Math.min(0.6, important);
  const coverage = Math.min(4, new Set(all.map((x) => x.sourceId)).size - 1) * 0.2;
  const t = c.at ? Date.parse(c.at) : NaN;
  const hours = Number.isFinite(t) ? Math.max(0, (now - t) / 36e5) : 48;
  const recency = Math.pow(0.5, hours / 36);
  const learned = interestScore(all.map((x) => x.title).join(' '), interests);
  const seen = all.some((x) => read.has(normalizeUrl(x.url))) ? 0.35 : 1;
  return (source + important + coverage + learned) * (0.25 + 0.75 * recency) * seen;
}

/** Notícias de IA pela relevância. */
export function rankAi(clusters: Cluster[], weights: Record<string, number>, now = Date.now(), interests: Record<string, number> = {}, read: Set<string> = new Set()): Cluster[] {
  return clusters.map((c) => [c, aiRelevance(c, weights, now, interests, read)] as const).sort((x, y) => y[1] - x[1]).map(([c]) => c);
}

/** Notícias relacionadas: títulos parecidos (mas não a mesma notícia), ou da mesma secção. */
export function related(target: Pick<Item, 'title' | 'url' | 'sections'>, pool: Item[], n = 4): Item[] {
  const self = normalizeUrl(target.url);
  const scored = pool
    .filter((x) => normalizeUrl(x.url) !== self)
    .map((x) => {
      const s = similarity(target.title, x.title);
      const same = x.sections.some((t) => target.sections.includes(t)) ? 0.1 : 0;
      return { x, s: s >= SAME_STORY ? -1 : s + same };
    })
    .filter((r) => r.s > 0.1);
  scored.sort((a, b) => b.s - a.s);
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const r of scored) {
    const k = titleTokens(r.x.title).slice(0, 4).join(' ');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r.x);
    if (out.length >= n) break;
  }
  return out;
}

/* ---------- tempo ---------- */

export function timeAgo(iso: string | undefined | number, now = Date.now()): string {
  if (iso === undefined || iso === '') return '';
  const t = typeof iso === 'number' ? iso : new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  if (m < 1440) return `há ${Math.round(m / 60)} h`;
  const d = Math.round(m / 1440);
  return d === 1 ? 'há 1 dia' : `há ${d} dias`;
}

export function fullDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Minutos de leitura a 200 palavras por minuto (mínimo 1). */
export function readingMinutes(paragraphs: string[]): number {
  const words = paragraphs.reduce((n, p) => n + (p.trim() ? p.trim().split(/\s+/).length : 0), 0);
  return Math.max(1, Math.round(words / 200));
}

/* ---------- codificação ---------- */

const CP1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x2c6, 0x89: 0x2030, 0x8a: 0x160, 0x8b: 0x2039, 0x8c: 0x152, 0x8e: 0x17d,
  0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x2dc, 0x99: 0x2122, 0x9a: 0x161, 0x9b: 0x203a, 0x9c: 0x153, 0x9e: 0x17e, 0x9f: 0x178,
};

/** Descodifica UTF-8 à mão; devolve o texto e quantas sequências estavam inválidas. */
export function utf8(bytes: Uint8Array): { text: string; bad: number } {
  let out = '', bad = 0, i = 0;
  const parts: string[] = [];
  while (i < bytes.length) {
    const b = bytes[i];
    let cp = -1, n = 0;
    if (b < 0x80) { cp = b; n = 1; }
    else if (b >= 0xc2 && b < 0xe0) n = 2;
    else if (b >= 0xe0 && b < 0xf0) n = 3;
    else if (b >= 0xf0 && b < 0xf5) n = 4;
    if (n > 1) {
      if (i + n > bytes.length) { cp = -1; n = 1; }
      else {
        cp = b & (0xff >> (n + 1));
        for (let k = 1; k < n; k++) {
          const c = bytes[i + k];
          if ((c & 0xc0) !== 0x80) { cp = -1; break; }
          cp = (cp << 6) | (c & 0x3f);
        }
        if (cp < 0) n = 1;
      }
    }
    if (cp < 0) { bad++; out += '\uFFFD'; i += 1; }
    else { out += String.fromCodePoint(cp); i += n; }
    if (out.length > 4096) { parts.push(out); out = ''; }
  }
  parts.push(out);
  return { text: parts.join(''), bad };
}

/** Windows-1252 (e ISO-8859-1, que é um subconjunto na prática). */
export function cp1252(bytes: Uint8Array): string {
  const parts: string[] = [];
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    out += String.fromCharCode(CP1252[b] ?? b);
    if (out.length > 4096) { parts.push(out); out = ''; }
  }
  parts.push(out);
  return parts.join('');
}

/** Codificação declarada no cabeçalho HTTP, na declaração XML ou na meta charset. */
export function charsetOf(contentType: string | null | undefined, head: string): string | null {
  const fromHeader = contentType?.match(/charset=["']?([\w-]+)/i)?.[1];
  const fromDoc = head.match(/<\?xml[^>]*encoding=["']([\w-]+)["']/i)?.[1] ?? head.match(/<meta[^>]*charset=["']?([\w-]+)/i)?.[1];
  const c = (fromHeader ?? fromDoc)?.toLowerCase();
  return c ?? null;
}

/**
 * Bytes para texto: respeita a codificação declarada; se diz UTF-8 mas os bytes não o são
 * (caso comum de sites antigos), usa Windows-1252 para não aparecerem sinais estragados.
 */
export function decodeBytes(bytes: Uint8Array, contentType?: string | null): string {
  let head = '';
  for (let i = 0; i < Math.min(bytes.length, 2048); i++) head += String.fromCharCode(bytes[i]);
  const cs = charsetOf(contentType, head);
  if (cs && /^(iso-8859-1|iso-8859-15|latin1|windows-1252|cp1252|us-ascii)$/.test(cs)) return cp1252(bytes);
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  const u = utf8(start ? bytes.subarray(start) : bytes);
  if (u.bad > 0 && u.bad > bytes.length / 2000) return cp1252(bytes);
  return u.text;
}

/** Corrige texto que foi lido como Latin-1 sendo UTF-8 ("Ã©" em vez de "é"). */
export function fixMojibake(s: string): string {
  if (!/Ã[\u0080-\u00BF]|Â[\u00A0-\u00BF]/.test(s)) return s;
  const bytes: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (c > 0xff) {
      const back = Object.entries(CP1252).find(([, v]) => v === c);
      if (!back) return s;
      bytes.push(Number(back[0]));
    } else bytes.push(c);
  }
  const u = utf8(Uint8Array.from(bytes));
  return u.bad ? s : u.text;
}

/* ---------- modo de leitura ---------- */

const BOILERPLATE = /cookies|subscrev|assine|assinatura|newsletter|todos os direitos|publicidade|inicie sess|leia também|leia mais|siga-nos|partilhe|descarregue a app|clique aqui|whatsapp|telegram|receba as notícias|faça login|registe-se/i;

function jsonLdBody(html: string): string[] {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = m[1].trim();
    let data: unknown;
    try { data = JSON.parse(raw); } catch { continue; }
    const stack: unknown[] = [data];
    while (stack.length) {
      const v = stack.pop();
      if (Array.isArray(v)) { stack.push(...v); continue; }
      if (!v || typeof v !== 'object') continue;
      const o = v as Record<string, unknown>;
      if (typeof o.articleBody === 'string' && o.articleBody.length > 300) {
        const body = o.articleBody.includes('<') ? o.articleBody.replace(/<\/p>|<br\s*\/?>/gi, '\n') : o.articleBody;
        const paras = body.split(/\n{1,}|\r\n/).map((p) => textOf(p)).filter((p) => p.length > 40);
        if (paras.length >= 2) return paras;
        // Corpo num só bloco: divide em frases agrupadas de cerca de 400 caracteres.
        const text = textOf(body);
        const out: string[] = [];
        let cur = '';
        for (const s of text.split(/(?<=[.!?])\s+/)) { cur = cur ? `${cur} ${s}` : s; if (cur.length > 400) { out.push(cur); cur = ''; } }
        if (cur) out.push(cur);
        if (out.length) return out;
      }
      if (o['@graph']) stack.push(o['@graph']);
    }
  }
  return [];
}

/**
 * Texto do artigo: corpo em JSON-LD (articleBody) se existir; senão, os parágrafos do
 * maior <article> ou bloco articleBody; senão, os parágrafos de toda a página.
 */
export function extractParagraphs(html: string): string[] {
  if (typeof html !== 'string' || !html) return [];
  const ld = jsonLdBody(html);
  if (ld.length >= 2) return ld.map(fixMojibake);
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(nav|footer|aside|form|figcaption|header|noscript|button)[\s\S]*?<\/\1>/gi, '');
  const paras = (block: string) => {
    const out: string[] = [];
    for (const m of block.matchAll(/<(p|h2|h3|li)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
      const isHead = m[1].toLowerCase() !== 'p';
      const t = fixMojibake(textOf(m[2]));
      if (isHead ? t.length < 12 || t.length > 140 || m[1].toLowerCase() === 'li' : t.length <= 60) continue;
      if (t.length < 220 && BOILERPLATE.test(t)) continue;
      if (out[out.length - 1] !== t && !out.includes(t)) out.push(t);
    }
    // Tira títulos soltos no fim (sem texto depois).
    while (out.length && out[out.length - 1].length <= 140 && !/[.!?"]$/.test(out[out.length - 1])) out.pop();
    return out;
  };
  const size = (ps: string[]) => ps.reduce((n, p) => n + p.length, 0);
  const blocks = [
    ...(body.match(/<article[\s\S]*?<\/article>/gi) ?? []),
    ...(body.match(/<div[^>]*(?:itemprop=["']articleBody["']|class=["'][^"']*(?:article-body|entry-content|post-content|article__body|story-body|texto|corpo)[^"']*["'])[\s\S]*?<\/div>\s*<\/div>/gi) ?? []),
  ];
  const best = blocks.map(paras).sort((a, b) => size(b) - size(a))[0] ?? [];
  if (best.length >= 2 && size(best) > 400) return best;
  return paras(body);
}

/** Imagem de partilha da página (og:image ou twitter:image). */
export function ogImage(html: string, base?: string): string | undefined {
  const m = html.match(/<meta[^>]*(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*content=["']([^"']+)["']/i)
    ?? html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i);
  return cleanImage(m?.[1], base);
}

/* ---------- resumo ---------- */

/** Até três pontos a partir da resposta do modelo, sem marcas de lista nem travessões. */
export function parseBullets(text: string, max = 3): string[] {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-*•\u2022\u2013\u2014]|\d+[.)])\s*/, '').replace(/\*\*/g, '').replace(/[\u2014\u2013]/g, ',').trim())
    .filter((l) => l.length > 8 && !/^(resumo|aqui est|pontos)/i.test(l))
    .slice(0, max);
}

/**
 * Linha de estado do topo das Notícias: quando actualizou, quantas novas, e as fontes que falharam.
 * As fontes em falha só aparecem quando há notícias; sem nenhuma, o estado de erro já o diz e não se repete.
 */
export function linhaEstado(s: { loading: boolean; offline: boolean; at?: number | null; failed: unknown[]; items: unknown[] }, novas: number, now = Date.now()): string {
  if (s.loading && !s.items.length) return 'A recolher notícias';
  if (!s.items.length) return '';
  const parts: string[] = [];
  if (s.offline && s.at) parts.push(`Sem ligação: versão guardada ${timeAgo(s.at, now)}`);
  else if (s.at) parts.push(`Actualizado ${timeAgo(s.at, now)}`);
  if (novas > 0) parts.push(`${novas} ${novas === 1 ? 'nova' : 'novas'} desde a última visita`);
  if (s.failed.length && !s.offline) parts.push(`${s.failed.length} ${s.failed.length === 1 ? 'fonte não respondeu' : 'fontes não responderam'}`);
  return parts.join('. ');
}
