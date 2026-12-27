import type { Source } from './rss';

/*
 * Feeds RSS oficiais, em português, confirmados a 27/12/2026 (resposta válida e notícias de 26 ou 27/12).
 * Sem feed oficial confirmado, e por isso fora: Jornal de Angola, ANGOP, Novo Jornal, Expansão,
 * Rádio Nacional de Angola, Valor Económico (não respondeu), Nova Gazeta (parado desde 2024), DW África.
 * As secções Cultura e Tecnologia também se enchem com as categorias e endereços das fontes gerais
 * (RTP, Observador, Expresso, Jornal Económico).
 */
export const SOURCES: Source[] = [
  // Angola
  { id: 'opais', name: 'O País', url: 'https://www.opais.ao/feed/', home: 'angola', site: 'https://opais.co.ao' },
  { id: 'noticiasangola', name: 'Notícias de Angola', url: 'https://noticiasdeangola.co.ao/feed/', home: 'angola', site: 'https://noticiasdeangola.co.ao' },
  { id: 'kianda', name: 'Correio da Kianda', url: 'https://correiokianda.info/feed/', home: 'angola', site: 'https://correiokianda.info' },
  // Portugal (as categorias e o caminho do endereço levam cada notícia também a Mundo, Desporto, Economia ou Cultura)
  { id: 'rtp', name: 'RTP Notícias', url: 'https://www.rtp.pt/noticias/rss', home: 'portugal', site: 'https://www.rtp.pt/noticias' },
  { id: 'observador', name: 'Observador', url: 'https://observador.pt/feed/', home: 'portugal', site: 'https://observador.pt' },
  { id: 'expresso', name: 'Expresso', url: 'https://feeds.feedburner.com/expresso-geral', home: 'portugal', site: 'https://expresso.pt' },
  { id: 'publico', name: 'Público', url: 'https://feeds.feedburner.com/PublicoRSS', home: 'portugal', site: 'https://www.publico.pt' },
  // Lusofonia e mundo
  { id: 'rfi', name: 'RFI Português', url: 'https://www.rfi.fr/pt/%C3%A1frica/rss', home: 'lusofonia', site: 'https://www.rfi.fr/pt' },
  { id: 'agenciabrasil', name: 'Agência Brasil', url: 'https://agenciabrasil.ebc.com.br/feed/ultimasnoticias/feed.xml', home: 'lusofonia', site: 'https://agenciabrasil.ebc.com.br' },
  { id: 'bbc', name: 'BBC News Brasil', url: 'https://feeds.bbci.co.uk/portuguese/rss.xml', home: 'mundo', site: 'https://www.bbc.com/portuguese' },
  // Temas
  { id: 'record', name: 'Record', url: 'https://www.record.pt/rss/', home: 'desporto', site: 'https://www.record.pt' },
  { id: 'negocios', name: 'Jornal de Negócios', url: 'https://www.jornaldenegocios.pt/rss', home: 'economia', site: 'https://www.jornaldenegocios.pt' },
  { id: 'je', name: 'Jornal Económico', url: 'https://jornaleconomico.sapo.pt/feed/', home: 'economia', site: 'https://jornaleconomico.sapo.pt' },
  { id: 'pplware', name: 'Pplware', url: 'https://pplware.sapo.pt/feed/', home: 'tecnologia', site: 'https://pplware.sapo.pt' },
];

export const sourceById = (id: string) => SOURCES.find((s) => s.id === id);
