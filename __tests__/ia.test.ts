import { extractiveSummary, interestMap, interestScore, sentences, topicsOf } from '@nothing/services/aiText';
import { aiRelevance, classify, isAi, rankAi, type Cluster, type Item } from '@nothing/app-noticias/rss';

const item = (over: Partial<Item>): Item => ({ id: over.url ?? 'x', title: 't', source: 's', sourceId: 's', url: 'https://x.pt/a', sections: ['ia'], ...over });
const cluster = (lead: Item, others: Item[] = []): Cluster => ({ id: lead.id, lead, others, sections: ['ia'], at: lead.at });

describe('serviço de IA (sem modelo)', () => {
  const text = 'A OpenAI lançou um novo modelo de linguagem. O modelo responde mais depressa e erra menos. ' +
    'A empresa diz que o modelo foi treinado com dados públicos e licenciados. Os preços baixam para os programadores. ' +
    'Em Luanda, o tempo vai estar quente durante a semana.';
  it('divide frases sem cortar abreviaturas', () => {
    expect(sentences('O Dr. Silva chegou ontem à cidade de Luanda. Depois saiu para o Lubango ao fim da tarde.')).toHaveLength(2);
  });
  it('resumo por extracção fica com as frases centrais e na ordem original', () => {
    const r = extractiveSummary(text, 2, 'Novo modelo da OpenAI');
    expect(r).toHaveLength(2);
    expect(r.join(' ')).toMatch(/modelo/);
    expect(r.join(' ')).not.toMatch(/Luanda/);
  });
  it('interesses esquecem com o tempo e temas saltados reduzem', () => {
    const now = Date.now();
    const m = interestMap([{ at: now, topic: 'robotica', weight: 1 }, { at: now - 63 * 86400000, topic: 'futebol', weight: 1 }, { at: now, topic: 'cripto', weight: -0.6 }], now);
    expect(m.robotica).toBeCloseTo(1);
    expect(m.futebol).toBeCloseTo(0.125, 2);
    expect(interestScore('Robótica em Angola', m)).toBeGreaterThan(interestScore('Futebol em Angola', m));
    expect(interestScore('Cripto sobe', m)).toBe(0);
  });
  it('temas de um título', () => {
    expect(topicsOf('Novo modelo de linguagem da Anthropic chega a Angola', 3)).toContain('linguagem');
  });
});

describe('notícias de IA', () => {
  it('detecta IA sem confundir com o verbo ir', () => {
    expect(isAi('Governo aposta na IA para a saúde')).toBe(true);
    expect(isAi('Anthropic apresenta novo Claude')).toBe(true);
    expect(isAi('Ele ia para casa quando choveu')).toBe(false);
    expect(isAi('OpenAI releases a new reasoning model')).toBe(true);
  });
  it('classifica fontes gerais com notícias de IA também em IA e Tecnologia', () => {
    const t = classify({ home: 'portugal' }, 'Inteligência artificial: Bruxelas aprova regras', 'https://x.pt/a');
    expect(t).toEqual(expect.arrayContaining(['ia', 'tecnologia']));
  });
  it('ordena por fonte, importância, cobertura e actualidade', () => {
    const now = Date.parse('2026-12-27T12:00:00Z');
    const lab = cluster(item({ title: 'OpenAI launches a new open weights model', sourceId: 'openai', url: 'https://openai.com/a', at: '2026-12-27T08:00:00Z' }),
      [item({ title: 'OpenAI lança modelo aberto', sourceId: 'pplware', url: 'https://pplware.sapo.pt/a', at: '2026-12-27T09:00:00Z' })]);
    const old = cluster(item({ title: 'Opinião sobre robots', sourceId: 'pplware', url: 'https://pplware.sapo.pt/b', at: '2026-12-20T08:00:00Z' }));
    const w = { openai: 1, pplware: 0.6 };
    expect(aiRelevance(lab, w, now)).toBeGreaterThan(aiRelevance(old, w, now));
    expect(rankAi([old, lab], w, now)[0]).toBe(lab);
    // Já lida desce.
    expect(aiRelevance(lab, w, now, {}, new Set(['https://openai.com/a']))).toBeLessThan(aiRelevance(lab, w, now));
  });
});
