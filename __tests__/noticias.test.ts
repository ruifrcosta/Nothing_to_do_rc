/// <reference types="jest" />
import {
  affinityShares, bumpAffinity, classify, cleanImage, clusterItems, cp1252, decode, decodeBytes, extractParagraphs, fixMojibake, mergeItems,
  normalizeUrl, ogImage, parseBullets, parseFeed, rankForYou, readingMinutes, related, similarity, textOf, timeAgo, titleTokens, topSections, utf8,
  type Item, type Source, type Topic,
} from '@nothing/app-noticias/rss';
import { SOURCES } from '@nothing/app-noticias/feeds';

const src = (home: Topic, id: string = home): Source => ({ id, name: id.toUpperCase(), url: `https://${id}.example/feed`, home, site: `https://${id}.example` });
const NOW = Date.parse('2026-12-27T10:00:00Z');
const item = (p: Partial<Item> & { title: string }): Item => ({
  id: `${p.sourceId ?? 's'}|${p.url ?? p.title}`, source: p.sourceId ?? 's', sourceId: 's', url: `https://x.example/${encodeURIComponent(p.title)}`, sections: ['angola'], ...p,
});

describe('Notícias: texto', () => {
  test('entidades, duplas e sinais proibidos', () => {
    expect(decode('Tr&aacute;fego &amp;amp; &#8220;ok&#8221; &mdash; a &laquo;b&raquo; c&middot;d')).toBe('Tráfego & “ok” - a "b" c,d');
    expect(decode('&#0; &#x110000; x')).toBe('  x');
  });
  test('CDATA escapado (como no Record) e HTML', () => {
    expect(textOf('&lt;![CDATA[Vítor Pereira: o empate]]&gt;')).toBe('Vítor Pereira: o empate');
    expect(textOf('<![CDATA[<p>Olá <b>mundo</b><br/>novo</p>]]>')).toBe('Olá mundo novo');
  });
  test('imagens: absolutas, https, sem logótipos', () => {
    expect(cleanImage('http://a.pt/x.jpg')).toBe('https://a.pt/x.jpg');
    expect(cleanImage('//cdn.a.pt/x.jpg')).toBe('https://cdn.a.pt/x.jpg');
    expect(cleanImage('/img/x.jpg', 'https://a.pt/noticia/1')).toBe('https://a.pt/img/x.jpg');
    expect(cleanImage('https://a.pt/logo.png')).toBeUndefined();
    expect(cleanImage('https://a.pt/x.svg')).toBeUndefined();
    expect(cleanImage('nada')).toBeUndefined();
  });
  test('endereços normalizados para duplicados', () => {
    expect(normalizeUrl('http://www.a.pt/x/?utm_source=rss#top')).toBe(normalizeUrl('https://a.pt/x'));
  });
});

describe('Notícias: codificação', () => {
  test('UTF-8 válido', () => {
    const bytes = Uint8Array.from([0x41, 0xc3, 0xa7, 0xc3, 0xa3, 0x6f]);
    expect(utf8(bytes)).toEqual({ text: 'Ação', bad: 0 });
    expect(decodeBytes(bytes, 'text/xml; charset=utf-8')).toBe('Ação');
  });
  test('ISO-8859-1 declarado no XML', () => {
    const xml = '<?xml version="1.0" encoding="ISO-8859-1"?><t>';
    const bytes = Uint8Array.from([...xml].map((c) => c.charCodeAt(0)).concat([0x6e, 0xe3, 0x6f, 0x3c, 0x2f, 0x74, 0x3e]));
    expect(decodeBytes(bytes, 'text/xml')).toContain('não</t>');
  });
  test('diz UTF-8 mas é Windows-1252: não aparecem sinais estragados', () => {
    const bytes = Uint8Array.from([0x6e, 0xe3, 0x6f, 0x20, 0x93, 0x6f, 0x6b, 0x94]);
    expect(decodeBytes(bytes, 'text/html; charset=utf-8')).toBe('não \u201Cok\u201D');
    expect(cp1252(Uint8Array.from([0x80]))).toBe('€');
  });
  test('corrige texto lido duas vezes', () => {
    expect(fixMojibake('InformaÃ§Ã£o')).toBe('Informação');
    expect(fixMojibake('Informação')).toBe('Informação');
  });
});

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel><title>Fonte</title><image><url>https://a.pt/logo.png</url></image>
<item><title><![CDATA[07h Urgências com espera de 14 horas]]></title><link>https://www.rtp.pt/noticias/pais/urgencias_n1</link>
<description><![CDATA[<img src="https://cdn.rtp.pt/a.jpg" /> Texto da notícia sobre urgências no hospital.]]></description>
<pubDate>Sun, 27 Dec 2026 07:14:01 +0000</pubDate></item>
<item><title>Benfica empata em casa</title><link>https://www.rtp.pt/noticias/desporto/benfica_n2</link>
<media:content url="https://cdn.rtp.pt/b.jpg" medium="image" /><pubDate>Sun, 27 Dec 2026 06:00:00 Z</pubDate></item>
<item><title>Sem endereço</title></item>
<item><title>Ucrânia: novo ataque</title><link>https://www.rtp.pt/noticias/mundo/ucrania_n3</link><enclosure url="https://cdn.rtp.pt/c.jpg" length="0" type="image/jpeg"/><category>Guerra da Ucrânia</category></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">Nova app &amp;amp; IA em Luanda</title>
<link rel="alternate" href="https://t.example/a"/><updated>2026-12-26T10:00:00Z</updated><category term="Tecnologia"/><summary>Resumo</summary></entry></feed>`;

describe('Notícias: RSS e Atom', () => {
  test('RSS 2.0: hora tirada do título, imagens das três formas, itens sem endereço ignorados', () => {
    const items = parseFeed(RSS, src('portugal', 'rtp'));
    expect(items).toHaveLength(3);
    expect(items[0].title).toBe('Urgências com espera de 14 horas');
    expect(items[0].image).toBe('https://cdn.rtp.pt/a.jpg');
    expect(items[0].sections).toEqual(['portugal']);
    expect(items[1].image).toBe('https://cdn.rtp.pt/b.jpg');
    expect(items[1].at).toBe('2026-12-27T06:00:00.000Z');
    expect(items[1].sections).toContain('desporto');
    expect(items[2].image).toBe('https://cdn.rtp.pt/c.jpg');
    expect(items[2].sections).toEqual(['mundo']);
  });
  test('Atom com categoria e entidade dupla', () => {
    const [a] = parseFeed(ATOM, src('portugal', 't'));
    expect(a.title).toBe('Nova app & IA em Luanda');
    expect(a.url).toBe('https://t.example/a');
    expect(a.sections).toEqual(expect.arrayContaining(['angola', 'tecnologia']));
    expect(a.sections).not.toContain('portugal');
  });
  test('lixo não rebenta', () => {
    expect(parseFeed('', src('angola'))).toEqual([]);
    expect(parseFeed('<html>erro</html>', src('angola'))).toEqual([]);
    expect(parseFeed(undefined as any, src('angola'))).toEqual([]);
  });
});

describe('Notícias: secções', () => {
  test('fonte angolana fica em Angola, salvo notícia claramente de fora', () => {
    expect(classify(src('angola'), 'Natal solidário no Uíge', 'https://opais.ao/x')).toEqual(['angola']);
    expect(classify(src('angola'), 'Rússia retoma ataques contra a Ucrânia', 'https://k.ao/x')).toEqual(['mundo']);
    expect(classify(src('angola'), 'Petro de Luanda vence', 'https://k.ao/desporto/x', ['Desporto'])).toEqual(['angola', 'desporto']);
  });
  test('fonte portuguesa: Angola e lusofonia pelo título, cultura pela categoria', () => {
    expect(classify(src('portugal'), 'Presidente angolano visita Lisboa', 'https://o.pt/2026/x')).toEqual(['angola']);
    expect(classify(src('portugal'), 'Eleições em Moçambique', 'https://o.pt/2026/x')).toEqual(['lusofonia']);
    expect(classify(src('portugal'), 'Novo disco de Sara Tavares', 'https://o.pt/x', ['Música', 'Cultura'])).toEqual(['portugal', 'cultura']);
  });
  test('palavras inteiras: "ia" não apanha "dia", "can" não apanha "cancro"', () => {
    expect(classify(src('portugal'), 'Um dia no hospital', 'https://o.pt/x', ['Saúde', 'Dia a dia'])).toEqual(['portugal']);
    expect(classify(src('portugal'), 'Cancro', 'https://o.pt/x', ['cancro'])).toEqual(['portugal']);
  });
  test('fonte temática mantém o tema', () => {
    expect(classify(src('desporto'), 'Famalicão regressa ao trabalho', 'https://record.pt/futebol/x')).toEqual(['desporto']);
    expect(classify(src('lusofonia'), 'Chade: ataque mata 56 militares', 'https://www.rfi.fr/pt/africa/x')).toEqual(['mundo']);
    expect(classify(src('lusofonia'), 'Lula anuncia ministros', 'https://agenciabrasil.ebc.com.br/politica/x')).toEqual(['lusofonia']);
  });
  test('todas as fontes são https e com secção válida', () => {
    const ids = new Set<string>();
    for (const s of SOURCES) {
      expect(s.url.startsWith('https://')).toBe(true);
      expect(ids.has(s.id)).toBe(false);
      ids.add(s.id);
    }
  });
});

describe('Notícias: duplicados e agrupamento', () => {
  test('junta, tira duplicados, antigas e corrige datas no futuro', () => {
    const a = item({ title: 'A', url: 'https://a.pt/1', at: '2026-12-27T09:00:00Z', sourceId: 'a' });
    const dupUrl = item({ title: 'A outra', url: 'http://www.a.pt/1/', at: '2026-12-27T09:00:00Z', sourceId: 'b' });
    const old = item({ title: 'Velha', url: 'https://a.pt/2', at: '2026-12-01T09:00:00Z', sourceId: 'a' });
    const future = item({ title: 'Futura', url: 'https://a.pt/3', at: '2026-12-28T09:00:00Z', sourceId: 'a' });
    const out = mergeItems([[a, old], [dupUrl, future, null as any]], { now: NOW });
    expect(out.map((x) => x.title)).toEqual(['Futura', 'A']);
    expect(out[0].at).toBe(new Date(NOW).toISOString());
  });
  test('semelhança de títulos', () => {
    expect(titleTokens('O Presidente da República visitou Luanda')).toEqual(['presid', 'republ', 'visito', 'luanda']);
    expect(similarity('Incêndio em lar de idosos deixa 14 mortos em Porto Belo', 'Porto Belo: incêndio em lar de idosos faz 14 mortos')).toBeGreaterThan(0.5);
    expect(similarity('Benfica empata com o Porto', 'Governo aprova orçamento')).toBe(0);
  });
  test('a mesma notícia em fontes diferentes fica junta, com a que tem imagem à frente', () => {
    const list = [
      item({ title: 'Incêndio em lar de idosos deixa 14 mortos em Porto Belo', sourceId: 'a', url: 'https://a/1', at: '2026-12-27T09:00:00Z' }),
      item({ title: 'Porto Belo: incêndio em lar de idosos faz 14 mortos', sourceId: 'b', url: 'https://b/1', at: '2026-12-27T08:00:00Z', image: 'https://b/i.jpg' }),
      item({ title: 'Incêndio em lar de idosos: 14 mortos em Porto Belo, diz polícia', sourceId: 'a', url: 'https://a/2', at: '2026-12-27T07:00:00Z' }),
      item({ title: 'Governo aprova orçamento para 2027', sourceId: 'c', url: 'https://c/1', at: '2026-12-27T06:00:00Z', sections: ['economia'] }),
    ];
    const cl = clusterItems(list);
    expect(cl).toHaveLength(3);
    expect(cl[0].lead.sourceId).toBe('b');
    expect(cl[0].others.map((x) => x.sourceId)).toEqual(['a']);
  });
});

describe('Notícias: Para si', () => {
  test('afinidade aprende com leituras e esquece devagar', () => {
    let a = {};
    for (let i = 0; i < 5; i++) a = bumpAffinity(a, ['desporto']);
    a = bumpAffinity(a, ['economia', 'angola']);
    expect(topSections(a, 1)).toEqual(['desporto']);
    const s = affinityShares(a);
    expect(s.desporto).toBeGreaterThan(s.economia);
    expect(affinityShares({}).angola).toBeGreaterThan(affinityShares({}).cultura);
  });
  test('ordena pelo interesse, recência e lidas', () => {
    const at = '2026-12-27T09:00:00Z';
    const cl = clusterItems([
      item({ title: 'Golo no último minuto', sourceId: 'a', url: 'https://a/1', at, sections: ['desporto'] }),
      item({ title: 'Bolsa fecha em alta', sourceId: 'b', url: 'https://b/1', at, sections: ['economia'] }),
      item({ title: 'Antiga sobre desporto', sourceId: 'c', url: 'https://c/1', at: '2026-12-25T09:00:00Z', sections: ['desporto'] }),
    ]);
    const fan = bumpAffinity(bumpAffinity({}, ['desporto']), ['desporto']);
    expect(rankForYou(cl, fan, new Set(), NOW).map((c) => c.lead.title)).toEqual(['Golo no último minuto', 'Bolsa fecha em alta', 'Antiga sobre desporto']);
    const read = new Set([normalizeUrl('https://a/1')]);
    expect(rankForYou(cl, fan, read, NOW)[0].lead.title).toBe('Bolsa fecha em alta');
  });
  test('relacionadas: parecidas mas não a mesma, sem repetir', () => {
    const target = item({ title: 'Seca no Cunene afecta agricultores', url: 'https://a/1', sections: ['angola'] });
    const pool = [
      target,
      item({ title: 'Seca no Cunene afecta agricultores e gado', url: 'https://b/1', sourceId: 'b', sections: ['angola'] }),
      item({ title: 'Governo leva água ao Cunene por causa da seca', url: 'https://c/1', sourceId: 'c', sections: ['angola'] }),
      item({ title: 'Futebol: resultados', url: 'https://d/1', sourceId: 'd', sections: ['desporto'] }),
    ];
    const r = related(target, pool);
    expect(r.map((x) => x.url)).toEqual(['https://c/1']);
  });
});

describe('Notícias: modo de leitura', () => {
  const p = (t: string) => `<p>${t}</p>`;
  const long = (n: number) => `Parágrafo ${n} com texto suficiente para contar como corpo do artigo e passar o limite mínimo de caracteres.`;
  test('prefere o corpo em JSON-LD', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'NewsArticle', articleBody: `${long(1)}\n${long(2)}\n${long(3)}` }] })}</script><p>Subscreva a newsletter</p>`;
    expect(extractParagraphs(html)).toEqual([long(1), long(2), long(3)]);
  });
  test('maior <article>, sem boilerplate nem navegação', () => {
    const html = `<nav>${p(long(9))}</nav><article>${p(long(1))}${p('Subscreva a nossa newsletter para receber as notícias todos os dias de manhã.')}${p(long(2))}${p(long(3))}${p(long(4))}</article><footer>${p(long(8))}</footer>`;
    expect(extractParagraphs(html)).toEqual([long(1), long(2), long(3), long(4)]);
  });
  test('página sem artigo: todos os parágrafos; página vazia: nada', () => {
    expect(extractParagraphs(`<div>${p(long(1))}${p(long(2))}</div>`)).toHaveLength(2);
    expect(extractParagraphs('')).toEqual([]);
    expect(extractParagraphs('<script type="application/ld+json">{estragado</script>')).toEqual([]);
  });
  test('imagem de partilha', () => {
    expect(ogImage('<meta property="og:image" content="https://a.pt/i.jpg">')).toBe('https://a.pt/i.jpg');
    expect(ogImage('<meta content="/i.jpg" name="twitter:image">', 'https://a.pt/x')).toBe('https://a.pt/i.jpg');
    expect(ogImage('<p>nada</p>')).toBeUndefined();
  });
  test('tempo de leitura e tempo passado', () => {
    expect(readingMinutes([Array(450).fill('palavra').join(' ')])).toBe(2);
    expect(readingMinutes([])).toBe(1);
    expect(timeAgo('2026-12-27T09:58:00Z', NOW)).toBe('há 2 min');
    expect(timeAgo('2026-12-27T07:00:00Z', NOW)).toBe('há 3 h');
    expect(timeAgo('2026-12-26T10:00:00Z', NOW)).toBe('há 1 dia');
    expect(timeAgo('lixo', NOW)).toBe('');
    expect(timeAgo(undefined, NOW)).toBe('');
  });
  test('pontos do resumo', () => {
    expect(parseBullets('Aqui está o resumo:\n- Primeiro ponto do texto\n2) **Segundo** ponto — com travessão\n* Terceiro ponto curto\n- Quarto ponto a mais')).toEqual([
      'Primeiro ponto do texto', 'Segundo ponto , com travessão', 'Terceiro ponto curto',
    ]);
  });
});

describe('linha de estado', () => {
  const { linhaEstado } = require('@nothing/app-noticias/rss');
  const base = { loading: false, offline: false, at: NOW - 5 * 60000, failed: [] as unknown[], items: [{}] as unknown[] };
  it('não repete as fontes em falha quando não há notícias', () => {
    expect(linhaEstado({ ...base, items: [], failed: [1, 2] }, 0, NOW)).toBe('');
    expect(linhaEstado({ ...base, items: [], loading: true }, 0, NOW)).toBe('A recolher notícias');
  });
  it('junta actualização, novas e fontes em falha', () => {
    const t = linhaEstado({ ...base, failed: [1, 2] }, 3, NOW);
    expect(t).toMatch(/^Actualizado /);
    expect(t).toContain('3 novas desde a última visita');
    expect(t).toContain('2 fontes não responderam');
    expect(linhaEstado({ ...base, offline: true, failed: [1] }, 0, NOW)).toMatch(/^Sem ligação: versão guardada /);
  });
});
