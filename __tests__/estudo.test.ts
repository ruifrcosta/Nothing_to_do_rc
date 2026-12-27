/// <reference types="jest" />
import {
  addDaysIso, addTopic, arxivCategoryLabel, arxivIdOf, arxivTerms, arxivUrl, asPaper, cleanAbstract, cleanText, clozeCards, citationsLabel,
  daysBetweenIso, decodeEntities, dueCards, dueCountLabel, europePmcUrl, finishPaper, fmtCount, formatAuthors, intervalLabel, matchesLibrary,
  mergePapers, newCard, normDoi, normTitle, openAlexUrl, paperMeta, paperTopics, parseArxiv, parseEuropePmc, parseOpenAlex, parseWikiSearch,
  parseWikiSummary, previewInterval, queryMatch, quizToCards, rankForYou, rankPapers, rebuildAbstract, schedule, studyText, suggestSearches,
  wikiSearchUrl, wikiSummaryUrl, type Card, type Paper,
} from '../apps/estudo/logic';

const paper = (p: Partial<Paper> & { title: string }): Paper => finishPaper({ authors: [], oa: false, sources: ['openalex'], keywords: [], ...p });

describe('Estudo: texto', () => {
  test('entidades, travessões, aspas angulares e ponto médio', () => {
    expect(decodeEntities('a &amp;amp; b &mdash; c &laquo;d&raquo; e&middot;f')).toBe('a & b - c "d" e,f');
    expect(decodeEntities('1\u20135 \u2014 x')).toBe('1-5 - x');
  });
  test('etiquetas JATS, HTML e CDATA', () => {
    expect(cleanText('<jats:p>Olá <jats:italic>mundo</jats:italic></jats:p><jats:p>novo</jats:p>')).toBe('Olá mundo novo');
    expect(cleanText('<![CDATA[<b>x</b>]]>')).toBe('x');
    expect(cleanText(null)).toBe('');
  });
  test('resumo sem o rótulo inicial', () => {
    expect(cleanAbstract('<h4>Abstract</h4><p>We study cells.</p>')).toBe('We study cells.');
    expect(cleanAbstract('ABSTRACT: Results show X.')).toBe('Results show X.');
    expect(cleanAbstract('Abstraction layers matter.')).toBe('Abstraction layers matter.');
  });
});

describe('Estudo: índice invertido do OpenAlex', () => {
  test('repõe a ordem das palavras', () => {
    expect(rebuildAbstract({ Despite: [0], growing: [1], interest: [2], in: [3, 6], AI: [4], used: [5], medicine: [7] })).toBe('Despite growing interest in AI used in medicine');
  });
  test('posições em falta, inválidas e índice vazio', () => {
    expect(rebuildAbstract({ a: [0], c: [2] })).toBe('a c');
    expect(rebuildAbstract({ a: [-1, 1.5], b: [0] } as any)).toBe('b');
    expect(rebuildAbstract(null)).toBe('');
    expect(rebuildAbstract({})).toBe('');
  });
  test('tira o rótulo Abstract que algumas editoras deixam no índice', () => {
    expect(rebuildAbstract({ Abstract: [0], Cells: [1], divide: [2] })).toBe('Cells divide');
  });
});

describe('Estudo: identificadores', () => {
  test('DOI normalizado', () => {
    expect(normDoi('https://doi.org/10.1038/S41586-020-2649-2')).toBe('10.1038/s41586-020-2649-2');
    expect(normDoi('doi:10.1000/xyz.')).toBe('10.1000/xyz');
    expect(normDoi('sem doi')).toBeUndefined();
    expect(normDoi(null)).toBeUndefined();
  });
  test('arXiv novo e antigo, sem versão', () => {
    expect(arxivIdOf('http://arxiv.org/abs/2401.01234v2')).toBe('2401.01234');
    expect(arxivIdOf('https://arxiv.org/pdf/2401.01234v1.pdf')).toBe('2401.01234');
    expect(arxivIdOf('http://arxiv.org/abs/hep-th/9901001v1')).toBe('hep-th/9901001');
    expect(arxivIdOf('math.GT/0309136')).toBe('math.gt/0309136');
    expect(arxivIdOf('')).toBeUndefined();
  });
  test('chave: DOI, depois arXiv (também pelo DOI 10.48550), PubMed e título', () => {
    expect(paper({ title: 'X', doi: 'https://doi.org/10.1000/A' }).key).toBe('doi:10.1000/a');
    const ax = paper({ title: 'X', doi: '10.48550/arXiv.2401.01234' });
    expect(ax.arxivId).toBe('2401.01234');
    expect(paper({ title: 'X', pmid: '123' }).key).toBe('pmid:123');
    expect(paper({ title: 'Deep Learning: a Review!' }).key).toBe('t:deep learning a review');
    expect(normTitle('Ação  e  Reacção')).toBe('acao e reaccao');
  });
});

describe('Estudo: endereços', () => {
  test('OpenAlex sem email nem chave, com filtros e ordem', () => {
    const u = openAlexUrl('malária em Angola', { oa: true, n: 10, sort: 'citados', since: '2026-01-01' });
    expect(u).toContain('https://api.openalex.org/works?search=mal%C3%A1ria%20em%20Angola');
    expect(u).toContain('per_page=10');
    expect(decodeURIComponent(u)).toContain('filter=open_access.is_oa:true,from_publication_date:2026-01-01');
    expect(decodeURIComponent(u)).toContain('sort=cited_by_count:desc');
    expect(u).toContain('abstract_inverted_index');
    expect(u).not.toMatch(/mailto|email|api_key/);
    expect(openAlexUrl('x')).not.toContain('sort=');
    expect(openAlexUrl('x')).not.toContain('filter=');
  });
  test('arXiv com termos válidos e ordem por data', () => {
    expect(arxivTerms('redes "neuronais" (profundas) & IA!')).toEqual(['redes', 'neuronais', 'profundas', 'IA']);
    expect(arxivUrl('quantum computing', { recent: true, n: 5 })).toBe('https://export.arxiv.org/api/query?search_query=all:quantum+AND+all:computing&start=0&max_results=5&sortBy=submittedDate&sortOrder=descending');
    expect(arxivUrl('!!!')).toBeNull();
  });
  test('Europe PMC em JSON com resumos e filtro de acesso aberto', () => {
    const u = decodeURIComponent(europePmcUrl('malaria', { oa: true, sort: 'recentes' }));
    expect(u).toContain('query=(malaria) AND OPEN_ACCESS:y');
    expect(u).toContain('format=json');
    expect(u).toContain('resultType=core');
    expect(u).toContain('sort=P_PDATE_D desc');
  });
  test('Wikipédia em português', () => {
    expect(wikiSearchUrl('fotossíntese')).toBe('https://pt.wikipedia.org/w/rest.php/v1/search/page?q=fotoss%C3%ADntese&limit=1');
    expect(wikiSummaryUrl('Célula animal')).toBe('https://pt.wikipedia.org/api/rest_v1/page/summary/C%C3%A9lula_animal');
  });
});

const OPENALEX = {
  meta: { count: 2 },
  results: [
    {
      id: 'https://openalex.org/W1', doi: 'https://doi.org/10.1000/ABC', title: 'Malaria vaccines in <i>Africa</i>', display_name: 'Malaria vaccines in Africa',
      publication_year: 2025, publication_date: '2025-03-04',
      authorships: [{ author: { display_name: 'Ana Silva' } }, { author: { display_name: 'Rui Costa' } }],
      primary_location: { source: { display_name: 'The Lancet' }, landing_page_url: 'https://lancet.example/1', pdf_url: null },
      best_oa_location: { pdf_url: 'https://repo.example/1.pdf', landing_page_url: 'https://repo.example/1' },
      open_access: { is_oa: true, oa_url: 'https://repo.example/1.pdf' },
      cited_by_count: 1234,
      abstract_inverted_index: { Vaccines: [0], reduce: [1], malaria: [2] },
      keywords: [{ display_name: 'Malaria' }, { display_name: 'Vaccine' }],
      primary_topic: { display_name: 'Malaria Research and Control' },
    },
    { id: 'https://openalex.org/W2', doi: null, title: null, display_name: '' },
    {
      id: 'https://openalex.org/W3', doi: null, title: 'Closed paper', publication_year: 2010,
      authorships: [], primary_location: { landing_page_url: 'http://pub.example/3', pdf_url: 'https://pub.example/3.pdf' },
      open_access: { is_oa: false }, cited_by_count: 0, abstract_inverted_index: null,
    },
  ],
};

describe('Estudo: OpenAlex', () => {
  const list = parseOpenAlex(OPENALEX);
  test('lê os campos e ignora obras sem título', () => {
    expect(list).toHaveLength(2);
    const p = list[0];
    expect(p).toMatchObject({
      key: 'doi:10.1000/abc', title: 'Malaria vaccines in Africa', authors: ['Ana Silva', 'Rui Costa'], year: 2025, date: '2025-03-04', venue: 'The Lancet',
      abstract: 'Vaccines reduce malaria', oa: true, pdfUrl: 'https://repo.example/1.pdf', url: 'https://repo.example/1', citations: 1234, sources: ['openalex'],
    });
    expect(p.keywords).toEqual(['Malaria', 'Vaccine', 'Malaria Research and Control']);
  });
  test('sem acesso aberto não há PDF, mesmo que a fonte indique um', () => {
    expect(list[1].oa).toBe(false);
    expect(list[1].pdfUrl).toBeUndefined();
    expect(list[1].abstract).toBeUndefined();
    expect(list[1].url).toBe('http://pub.example/3');
  });
  test('respostas inválidas', () => {
    expect(parseOpenAlex(null)).toEqual([]);
    expect(parseOpenAlex({ results: 'x' })).toEqual([]);
  });
});

const ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
  <title type="html">ArXiv Query</title>
  <entry>
    <id>http://arxiv.org/abs/2401.01234v2</id>
    <updated>2024-01-05T00:00:00Z</updated>
    <published>2024-01-03T18:00:00Z</published>
    <title>Attention Is
      All You Need &amp; More</title>
    <summary>  We propose a new
      architecture.  </summary>
    <author><name>A. Vaswani</name></author>
    <author><name>N. Shazeer</name><arxiv:affiliation>Google</arxiv:affiliation></author>
    <arxiv:doi xmlns:arxiv="http://arxiv.org/schemas/atom">10.1000/attn</arxiv:doi>
    <arxiv:journal_ref xmlns:arxiv="http://arxiv.org/schemas/atom">NeurIPS 2017</arxiv:journal_ref>
    <link href="http://arxiv.org/abs/2401.01234v2" rel="alternate" type="text/html"/>
    <link title="pdf" href="http://arxiv.org/pdf/2401.01234v2" rel="related" type="application/pdf"/>
    <arxiv:primary_category xmlns:arxiv="http://arxiv.org/schemas/atom" term="cs.CL" scheme="http://arxiv.org/schemas/atom"/>
    <category term="cs.CL" scheme="http://arxiv.org/schemas/atom"/>
    <category term="cs.LG" scheme="http://arxiv.org/schemas/atom"/>
    <category term="stat.ML" scheme="http://arxiv.org/schemas/atom"/>
  </entry>
  <entry>
    <id>http://arxiv.org/api/errors#incorrect_id_format_for_1234</id>
    <title>Error</title>
    <summary>incorrect id format for 1234</summary>
  </entry>
  <entry>
    <id>http://arxiv.org/abs/hep-th/9901001v1</id>
    <published>1999-01-01T00:00:00Z</published>
    <title>Old style</title>
    <summary>Strings.</summary>
    <category term="hep-th" scheme="x"/>
  </entry>
</feed>`;

describe('Estudo: arXiv', () => {
  const list = parseArxiv(ATOM);
  test('lê as entradas e ignora as de erro', () => {
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      key: 'doi:10.1000/attn', arxivId: '2401.01234', title: 'Attention Is All You Need & More', abstract: 'We propose a new architecture.',
      authors: ['A. Vaswani', 'N. Shazeer'], year: 2024, date: '2024-01-03', venue: 'NeurIPS 2017', oa: true,
      pdfUrl: 'https://arxiv.org/pdf/2401.01234', url: 'https://arxiv.org/abs/2401.01234', sources: ['arxiv'],
    });
    expect(list[0].keywords).toEqual(['linguagem natural', 'aprendizagem automática']);
  });
  test('identificador antigo e revista por omissão', () => {
    expect(list[1]).toMatchObject({ key: 'arxiv:hep-th/9901001', venue: 'arXiv', keywords: ['física de partículas'] });
  });
  test('categorias', () => {
    expect(arxivCategoryLabel('astro-ph.GA')).toBe('astrofísica');
    expect(arxivCategoryLabel('math.AG')).toBe('matemática');
    expect(arxivCategoryLabel('zzz')).toBeUndefined();
  });
  test('texto inválido', () => {
    expect(parseArxiv('')).toEqual([]);
    expect(parseArxiv(undefined as any)).toEqual([]);
  });
});

const EPMC = {
  hitCount: 2,
  resultList: {
    result: [
      {
        id: '3', source: 'MED', pmid: '3', pmcid: 'PMC9', doi: '10.1000/ABC', title: 'Malaria vaccines in Africa.',
        authorString: 'Silva A, Costa R, Neto B.', journalInfo: { journal: { title: 'Malaria Journal' } }, pubYear: '2025',
        firstPublicationDate: '2025-03-01', abstractText: '<h4>Background</h4>Vaccines reduce malaria in children across many regions of Africa.',
        isOpenAccess: 'Y', citedByCount: 1300,
        fullTextUrlList: { fullTextUrl: [
          { availability: 'Subscription required', documentStyle: 'doi', url: 'https://doi.org/10.1000/abc' },
          { availability: 'Open access', documentStyle: 'pdf', site: 'Europe_PMC', url: 'https://europepmc.org/articles/PMC9?pdf=render' },
          { availability: 'Open access', documentStyle: 'html', site: 'Europe_PMC', url: 'https://europepmc.org/articles/PMC9' },
        ] },
        keywordList: { keyword: ['malaria', 'vaccine'] },
      },
      { id: '4', source: 'MED', pmid: '4', title: 'Closed study', authorString: 'X Y.', pubYear: '2019', isOpenAccess: 'N' },
      { id: '5', title: '' },
    ],
  },
};

describe('Estudo: Europe PMC', () => {
  const list = parseEuropePmc(EPMC);
  test('lê os campos, o PDF de acesso aberto e as palavras-chave', () => {
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      key: 'doi:10.1000/abc', title: 'Malaria vaccines in Africa', authors: ['Silva A', 'Costa R', 'Neto B'], year: 2025, venue: 'Malaria Journal',
      oa: true, pdfUrl: 'https://europepmc.org/articles/PMC9?pdf=render', url: 'https://europepmc.org/articles/PMC9', citations: 1300, keywords: ['malaria', 'vaccine'],
    });
    expect(list[0].abstract).toBe('Vaccines reduce malaria in children across many regions of Africa.');
  });
  test('artigo fechado aponta para a página da Europe PMC', () => {
    expect(list[1]).toMatchObject({ key: 'pmid:4', oa: false, url: 'https://europepmc.org/article/MED/4' });
    expect(list[1].pdfUrl).toBeUndefined();
  });
  test('resposta inválida', () => expect(parseEuropePmc({})).toEqual([]));
});

describe('Estudo: Wikipédia', () => {
  test('pesquisa e resumo', () => {
    expect(parseWikiSearch({ pages: [{ key: 'Fotossíntese', title: 'Fotossíntese' }] })).toBe('Fotossíntese');
    expect(parseWikiSearch({ pages: [] })).toBeNull();
    expect(parseWikiSummary({ type: 'standard', title: 'Fotossíntese', extract: 'A fotossíntese é um processo.', content_urls: { mobile: { page: 'https://pt.m.wikipedia.org/wiki/Fotoss%C3%ADntese' } } }))
      .toEqual({ title: 'Fotossíntese', extract: 'A fotossíntese é um processo.', url: 'https://pt.m.wikipedia.org/wiki/Fotoss%C3%ADntese' });
    expect(parseWikiSummary({ type: 'disambiguation', title: 'X', extract: 'Y' })).toBeNull();
    expect(parseWikiSummary({ type: 'standard', title: 'Célula', extract: 'Unidade.' })?.url).toBe('https://pt.wikipedia.org/wiki/C%C3%A9lula');
  });
});

describe('Estudo: junção sem duplicados', () => {
  test('o mesmo artigo nas três fontes fica um só, com o melhor de cada uma', () => {
    const merged = mergePapers([parseOpenAlex(OPENALEX), parseArxiv(ATOM), parseEuropePmc(EPMC)]);
    const malaria = merged.filter((p) => p.doi === '10.1000/abc');
    expect(malaria).toHaveLength(1);
    expect(malaria[0].sources).toEqual(['openalex', 'europepmc']);
    expect(malaria[0].citations).toBe(1300);
    expect(malaria[0].abstract).toBe('Vaccines reduce malaria in children across many regions of Africa.');
    expect(malaria[0].pmid).toBe('3');
    expect(malaria[0].pdfUrl).toBe('https://repo.example/1.pdf');
    expect(merged).toHaveLength(5);
  });
  test('título igual sem DOI, e arXiv igual pelo DOI 10.48550', () => {
    const a = paper({ title: 'A Very Long Title About Graph Neural Networks', sources: ['openalex'] });
    const b = paper({ title: 'A very long title about graph neural networks.', sources: ['arxiv'], oa: true, pdfUrl: 'https://arxiv.org/pdf/1' });
    const c = paper({ title: 'Outro', doi: '10.48550/arxiv.2401.01234' });
    const d = paper({ title: 'Outro título', arxivId: '2401.01234', sources: ['arxiv'] });
    const m = mergePapers([[a, c], [b, d]]);
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({ oa: true, pdfUrl: 'https://arxiv.org/pdf/1', sources: ['openalex', 'arxiv'] });
    expect(m[1].sources).toEqual(['openalex', 'arxiv']);
  });
  test('títulos curtos iguais não se juntam sem identificador', () => {
    expect(mergePapers([[paper({ title: 'Editorial' })], [paper({ title: 'Editorial', sources: ['arxiv'] })]])).toHaveLength(2);
    expect(mergePapers([[paper({ title: 'Editorial', doi: '10.1000/a' })], [paper({ title: 'Editorial', doi: '10.1000/b' })]])).toHaveLength(2);
    expect(mergePapers([[paper({ title: 'Editorial', doi: '10.1000/a' })], [paper({ title: 'Editorial', doi: 'https://doi.org/10.1000/A' })]])).toHaveLength(1);
  });
});

describe('Estudo: ordenação', () => {
  const now = 2026;
  const a = paper({ title: 'Malaria vaccines in children', year: 2025, citations: 10, abstract: 'x', keywords: ['malaria'] });
  const b = paper({ title: 'Quantum chemistry methods', year: 2015, citations: 5000, abstract: 'malaria appears once' });
  const c = paper({ title: 'Malaria history', year: 1990, citations: 50, date: '1990-05-01' });
  test('relevância pela pesquisa', () => {
    expect(rankPapers([b, c, a], 'malaria vaccines', 'relevancia', {}, now).map((p) => p.title)[0]).toBe('Malaria vaccines in children');
    expect(queryMatch('malaria vaccine', 'Malaria vaccines work')).toBe(1);
    expect(queryMatch('', 'x')).toBe(0);
  });
  test('mais recentes e mais citados', () => {
    expect(rankPapers([c, a, b], '', 'recentes').map((p) => p.year)).toEqual([2025, 2015, 1990]);
    expect(rankPapers([c, a, b], '', 'citados').map((p) => p.citations)).toEqual([5000, 50, 10]);
  });
  test('interesses aprendidos sobem os artigos no Para si; guardados e sem resumo ficam de fora', () => {
    const d = paper({ title: 'Solar cells efficiency', year: 2026, abstract: 'y' });
    const ranked = rankForYou([d, a, c], { malaria: 3 }, new Set(), now);
    expect(ranked.map((p) => p.title)).toEqual(['Malaria vaccines in children', 'Solar cells efficiency']);
    expect(rankForYou([d, a], { malaria: 3 }, new Set([a.key]), now).map((p) => p.title)).toEqual(['Solar cells efficiency']);
  });
});

describe('Estudo: temas e sugestões', () => {
  test('sem duplicados nem temas vazios', () => {
    expect(addTopic(['Genética'], 'genetica')).toEqual(['Genética']);
    expect(addTopic(['Genética'], '  energia   solar ')).toEqual(['Genética', 'energia solar']);
    expect(addTopic([], 'x')).toEqual([]);
    const full = Array.from({ length: 20 }, (_, i) => `tema ${i}`);
    expect(addTopic(full, 'novo')).toHaveLength(20);
  });
  test('temas primeiro, depois interesses', () => {
    expect(suggestSearches(['Genética', 'cálculo'], ['genetica', 'malaria', 'ia'], 3)).toEqual(['Genética', 'cálculo', 'malaria']);
  });
});

describe('Estudo: apresentação', () => {
  test('autores', () => {
    expect(formatAuthors([])).toBe('Autores não indicados');
    expect(formatAuthors(['Ana'])).toBe('Ana');
    expect(formatAuthors(['Ana', 'Rui'])).toBe('Ana e Rui');
    expect(formatAuthors(['A', 'B', 'C'])).toBe('A, B e C');
    expect(formatAuthors(['A', 'B', 'C', 'D'], 2)).toBe('A, B e outros');
  });
  test('números e citações', () => {
    expect(fmtCount(1234567)).toBe('1 234 567');
    expect(citationsLabel(1)).toBe('1 citação');
    expect(citationsLabel(2500)).toBe('2 500 citações');
    expect(citationsLabel(undefined)).toBe('');
    expect(paperMeta(paper({ title: 'x', year: 2020, venue: 'Nature', citations: 3 }))).toBe('2020, Nature, 3 citações');
  });
  test('texto de estudo e temas do artigo', () => {
    const p = paper({ title: 'T', keywords: ['Malaria', 'AI'], abstract: 'A.' });
    expect(studyText(p)).toBe('T\n\nPalavras-chave: Malaria, AI.\n\nA.');
    expect(paperTopics(p)).toEqual(['malaria']);
  });
});

describe('Estudo: datas', () => {
  test('somar dias atravessa meses e anos bissextos', () => {
    expect(addDaysIso('2026-12-27', 6)).toBe('2027-01-02');
    expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetweenIso('2026-12-27', '2027-01-02')).toBe(6);
  });
  test('intervalos em palavras', () => {
    expect(intervalLabel(0)).toBe('hoje');
    expect(intervalLabel(1)).toBe('amanhã');
    expect(intervalLabel(6)).toBe('6 dias');
    expect(intervalLabel(21)).toBe('3 semanas');
    expect(intervalLabel(30)).toBe('4 semanas');
    expect(intervalLabel(65)).toBe('2 meses');
    expect(intervalLabel(400)).toBe('1 ano');
    expect(dueCountLabel(0)).toBe('Nada para rever hoje');
    expect(dueCountLabel(1)).toBe('1 cartão para rever hoje');
    expect(dueCountLabel(3)).toBe('3 cartões para rever hoje');
  });
});

describe('Estudo: repetição espaçada (SM-2)', () => {
  const T0 = '2026-12-27';
  const base = (): Card => newCard('c1', ' Frente ', ' Verso ', T0, 'doi:10.1/a', 1);
  test('cartão novo para hoje, com texto limpo', () => {
    expect(base()).toMatchObject({ front: 'Frente', back: 'Verso', ef: 2.5, interval: 0, reps: 0, lapses: 0, due: T0 });
  });
  test('sequência de respostas certas: 1 dia, 6 dias, depois intervalo vezes facilidade', () => {
    let c = schedule(base(), 4, T0);
    expect(c).toMatchObject({ reps: 1, interval: 1, due: '2026-12-28', ef: 2.5 });
    c = schedule(c, 4, '2026-12-28');
    expect(c).toMatchObject({ reps: 2, interval: 6, due: '2027-01-03' });
    c = schedule(c, 4, '2027-01-03');
    expect(c).toMatchObject({ reps: 3, interval: 15, due: '2027-01-18' });
  });
  test('fácil aumenta a facilidade; difícil diminui', () => {
    expect(schedule(base(), 5, T0).ef).toBeCloseTo(2.6);
    expect(schedule(base(), 3, T0).ef).toBeCloseTo(2.36);
  });
  test('errar recomeça, conta a falha e volta hoje; a facilidade nunca desce de 1,3', () => {
    let c = schedule(schedule(schedule(base(), 4, T0), 4, '2026-12-28'), 4, '2027-01-03');
    c = schedule(c, 1, '2027-01-18');
    expect(c).toMatchObject({ reps: 0, interval: 1, lapses: 1, due: '2027-01-18' });
    let d = base();
    for (let i = 0; i < 20; i++) d = schedule(d, 0, T0);
    expect(d.ef).toBe(1.3);
    expect(d.lapses).toBe(20);
  });
  test('intervalo crescente mesmo com facilidade mínima', () => {
    let c: Card = { ...base(), ef: 1.3, reps: 5, interval: 2 };
    c = schedule(c, 3, T0);
    expect(c.interval).toBeGreaterThan(2);
  });
  test('pré-visualização para os botões', () => {
    expect(previewInterval(base(), 1, T0)).toBe(0);
    expect(previewInterval(base(), 4, T0)).toBe(1);
    const mature: Card = { ...base(), reps: 2, interval: 6 };
    expect(previewInterval(mature, 5, T0)).toBe(16);
  });
  test('fila de hoje: atrasados primeiro, depois novos; futuros ficam de fora', () => {
    const cards: Card[] = [
      { ...base(), id: 'novo', due: T0, reps: 0, createdAt: 5 },
      { ...base(), id: 'futuro', due: '2027-01-01' },
      { ...base(), id: 'atrasado', due: '2026-12-20', reps: 3 },
      { ...base(), id: 'hoje', due: T0, reps: 2, createdAt: 1 },
    ];
    expect(dueCards(cards, T0).map((c) => c.id)).toEqual(['atrasado', 'novo', 'hoje']);
  });
});

describe('Estudo: cartões a partir de textos', () => {
  test('do teste: pergunta e resposta certa com o porquê', () => {
    expect(quizToCards([
      { pergunta: 'Capital de Angola?', opcoes: ['Luanda', 'Benguela', 'Huambo'], certa: 0, porque: 'É a capital desde 1975.' },
      { pergunta: 'Inválida', opcoes: ['a'], certa: 3, porque: '' },
    ])).toEqual([{ front: 'Capital de Angola?', back: 'Luanda. É a capital desde 1975.' }]);
  });
  test('de lacuna: esconde a palavra mais significativa de cada frase importante', () => {
    const text = 'A fotossíntese converte energia luminosa em energia química nas plantas verdes. '
      + 'Os cloroplastos contêm clorofila, que absorve sobretudo a luz vermelha e azul. '
      + 'O oxigénio libertado vem da decomposição da água durante a fase luminosa.';
    const cards = clozeCards(text, 3, 'Fotossíntese');
    expect(cards.length).toBeGreaterThanOrEqual(2);
    for (const c of cards) {
      expect(c.front.startsWith('Complete: ')).toBe(true);
      expect(c.front).toContain('_____');
      expect(c.front).not.toContain(c.back);
    }
    expect(new Set(cards.map((c) => c.back)).size).toBe(cards.length);
    expect(clozeCards('')).toEqual([]);
  });
});

describe('Estudo: validação e biblioteca', () => {
  test('artigo dos parâmetros ou da base', () => {
    expect(asPaper(null)).toBeNull();
    expect(asPaper({ title: '  ' })).toBeNull();
    const p = asPaper({ title: 'X', doi: '10.1000/A', authors: ['A', 3], sources: ['arxiv', 'outra'], pdfUrl: 'javascript:alert(1)', url: 'https://x.example', citations: 'muitas' });
    expect(p).toMatchObject({ key: 'doi:10.1000/a', authors: ['A'], sources: ['arxiv'], url: 'https://x.example', oa: false, keywords: [] });
    expect(p?.pdfUrl).toBeUndefined();
    expect(p?.citations).toBeUndefined();
  });
  test('procura por título, autor, revista e notas', () => {
    const p = paper({ title: 'Malaria vaccines', authors: ['Ana Silva'], venue: 'Lancet' });
    expect(matchesLibrary(p, '', 'malaria')).toBe(true);
    expect(matchesLibrary(p, '', 'silva lancet')).toBe(true);
    expect(matchesLibrary(p, 'rever capítulo dois', 'capítulo')).toBe(true);
    expect(matchesLibrary(p, '', 'quantum')).toBe(false);
    expect(matchesLibrary(p, '', '')).toBe(true);
  });
});
